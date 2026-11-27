import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

export const AGENT_SUBSCRIPTION_MANAGER_LINE_EVENTS = new Set([
  'agent_application_admin', 'agent_payment_proof_admin',
]);
export const AGENT_SUBSCRIPTION_APPROVAL_LINE_EVENT = 'agent_subscription_approved' as const;
export const AGENT_SUBSCRIPTION_LINE_EVENTS = new Set([...Array.from(AGENT_SUBSCRIPTION_MANAGER_LINE_EVENTS), AGENT_SUBSCRIPTION_APPROVAL_LINE_EVENT]);
export const AGENT_SUBSCRIPTION_MANAGER_LINK = '/admin/agent-subscriptions';
export const AGENT_SUBSCRIPTION_CUSTOMER_LINK = '/dashboard/agent-subscription';

export type AgentSubscriptionManagerNotificationPayload = {
  purchaseId: number;
  userId: number;
  kind: 'APPLICATION' | 'PAYMENT_PROOF';
  eventId?: number;
  revision: number;
  annualMoneyCents: number;
  paymentMethod?: 'BANK_TRANSFER' | 'POINTS';
};
export type AgentSubscriptionApprovalNotificationPayload = Omit<AgentSubscriptionManagerNotificationPayload, 'kind' | 'eventId' | 'paymentMethod'> & {
  kind: 'APPROVED'; eventId: number; paymentMethod: 'BANK_TRANSFER' | 'POINTS';
  period: { purchaseId: number; startAt: string; endAt: string };
};
/** Deliberately accepts the caller's transaction, never a database factory. */
export interface AgentSubscriptionNotificationTransaction {
  execute(statement: SQL): Promise<{ rows: Record<string, unknown>[] }>;
}

/** The subscription backend is admin-role-only. Agent capability, delegated
 * assignments or an owner email do not grant its admin review permission. */
export const activeAgentNotificationManagerPredicate = sql`u.role = 'admin'`;

function fail(reason: string): never { throw new Error(`AGENT_MANAGER_NOTIFICATION_${reason}`); }
function integer(value: number, min: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= 2147483647;
}
function decode(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}
function object(value: unknown): Record<string, unknown> | null {
  const decoded = decode(value);
  return decoded && typeof decoded === 'object' && !Array.isArray(decoded)
    ? decoded as Record<string, unknown> : null;
}

/**
 * Durable application-native outbox producer; MUST be awaited inside the main
 * purchase/proof transaction, after a genuine mutation, not a receipt/status read.
 *
 * notification_outbox has no business-key column. Use the already-existing
 * system_settings UNIQUE(settingKey) receipt convention used by agent config,
 * without changing notification schema or LINE configuration. A uniqueness
 * conflict waits for the original TX; replay then reads its immutable receipt.
 * All outcomes (including disabled/no manager) persist a receipt and skipped log.
 * Missing schema, uncertain RETURNING, or an inconsistent replay throw, rolling
 * back the main operation. There is no provider call, nested TX or detached work.
 */
export async function enqueueAgentSubscriptionManagerNotification(
  dbtx: AgentSubscriptionNotificationTransaction,
  payload: AgentSubscriptionManagerNotificationPayload,
  produced?: (notificationIds: number[]) => void,
): Promise<void> {
  return enqueueAgentSubscriptionNotification(dbtx, payload, produced);
}
export async function enqueueAgentSubscriptionApprovalNotification(
  dbtx: AgentSubscriptionNotificationTransaction,
  payload: AgentSubscriptionApprovalNotificationPayload,
  produced?: (notificationIds: number[]) => void,
): Promise<void> {
  return enqueueAgentSubscriptionNotification(dbtx, payload, produced);
}
async function enqueueAgentSubscriptionNotification(
  dbtx: AgentSubscriptionNotificationTransaction,
  payload: AgentSubscriptionManagerNotificationPayload | AgentSubscriptionApprovalNotificationPayload,
  produced?: (notificationIds: number[]) => void,
): Promise<void> {
  if (!integer(payload.purchaseId, 1) || !integer(payload.userId, 1) ||
      !integer(payload.revision, 0) || !Number.isSafeInteger(payload.annualMoneyCents) ||
      payload.annualMoneyCents <= 0 || !['APPLICATION', 'PAYMENT_PROOF', 'APPROVED'].includes(payload.kind) ||
      (payload.eventId !== undefined && !integer(payload.eventId, 1)) ||
      (payload.paymentMethod !== undefined && !['BANK_TRANSFER', 'POINTS'].includes(payload.paymentMethod))) fail('INPUT_INVALID');
  const method = payload.paymentMethod ?? 'BANK_TRANSFER';
  // A points reservation must never be represented as a bank/image proof event.
  if (payload.kind === 'PAYMENT_PROOF' && (method !== 'BANK_TRANSFER' || !integer(payload.eventId ?? 0, 1) || payload.revision < 1)) fail('REAL_BANK_PROOF_REQUIRED');

  const approval = payload.kind === 'APPROVED';
  if (approval && (!integer(payload.eventId, 1) || payload.revision < 1 || payload.period?.purchaseId !== payload.purchaseId ||
      !Number.isFinite(Date.parse(payload.period.startAt)) || !Number.isFinite(Date.parse(payload.period.endAt)) ||
      Date.parse(payload.period.endAt) <= Date.parse(payload.period.startAt))) fail('APPROVED_PERIOD_REQUIRED');
  const event = approval ? AGENT_SUBSCRIPTION_APPROVAL_LINE_EVENT : payload.kind === 'APPLICATION' ? 'agent_application_admin' : 'agent_payment_proof_admin';
  // Application is once per purchase; a real replacement proof is once per
  // committed purchase revision, not per HTTP attempt or provider retry.
  const semanticKey = `${payload.purchaseId}:${payload.userId}:${payload.kind}:${payload.kind === 'APPLICATION' ? 'once' : payload.revision}`;
  const receiptKey = `agent_subscription_line_${createHash('sha256').update(semanticKey).digest('hex')}`;
  const normalized = { purchaseId: payload.purchaseId, userId: payload.userId, kind: payload.kind,
    eventId: payload.eventId ?? null, revision: payload.revision, annualMoneyCents: payload.annualMoneyCents, paymentMethod: method,
    ...(approval ? { period: { purchaseId: payload.period.purchaseId, startAt: payload.period.startAt, endAt: payload.period.endAt } } : {}) };
  const fingerprint = createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  const query = async (statement: SQL) => {
    const result = await dbtx.execute(statement);
    if (!result || !Array.isArray(result.rows)) fail('PERSISTENCE_UNKNOWN');
    return result.rows;
  };
  const reserved = await query(sql`INSERT INTO system_settings ("settingKey", value, category, "settingType", "updatedAt")
    VALUES (${receiptKey}, ${JSON.stringify({ version: 1, fingerprint, complete: false })}::json,
      'agent_subscription_notification_receipt', 'json', now())
    ON CONFLICT ("settingKey") DO NOTHING RETURNING "settingKey"`);
  if (reserved.length === 0) {
    const prior = await query(sql`SELECT value FROM system_settings WHERE "settingKey" = ${receiptKey} FOR SHARE`);
    const receipt = prior.length === 1 ? object(prior[0].value) : null;
    if (!receipt || receipt.version !== 1 || receipt.fingerprint !== fingerprint || receipt.complete !== true || !Array.isArray(receipt.recipients)) fail('REPLAY_OR_COMMIT_UNKNOWN');
    // In particular, do NOT recreate an UNKNOWN/SENT/SKIPPED outbox row, nor
    // resnapshot newly added administrators on an already-confirmed operation.
    return;
  }
  if (reserved.length !== 1 || reserved[0].settingKey !== receiptKey) fail('PERSISTENCE_UNKNOWN');

  const settings = await query(sql`SELECT value FROM system_settings WHERE "settingKey" = 'line_push_settings' FOR SHARE`);
  const storedSettings = settings.length === 1 ? object(settings[0].value) : null;
  // New customer approval defaults on; explicit false (and malformed overrides) stay off.
  const enabled = approval ? storedSettings === null && settings.length === 0 || !!storedSettings && (storedSettings[event] === undefined || storedSettings[event] === true)
    : storedSettings?.[event] === true;
  const templates = await query(sql`SELECT "isEnabled" FROM line_push_templates WHERE event = ${event} FOR SHARE`);
  const templateEnabled = templates.length === 0 || templates.length === 1 && templates[0].isEnabled === true;
  const members = approval ? [] : await query(sql`SELECT "memberNo" FROM users WHERE id = ${payload.userId} FOR SHARE`);
  if (!approval && members.length !== 1) fail('MEMBER_UNAVAILABLE');
  // Only a bounded system-issued membership identifier is allowed into a push.
  const memberNo = typeof members[0]?.memberNo === 'string' && /^[A-Za-z0-9_-]{1,16}$/.test(members[0].memberNo)
    ? members[0].memberNo : `會員#${payload.userId}`;
  const title = approval ? '星星老闆資格已核准' : payload.kind === 'APPLICATION' ? '星星老闆年費申請（管理員）' : '星星老闆銀行費用憑證待審（管理員）';
  const actionUrl = `${approval ? AGENT_SUBSCRIPTION_CUSTOMER_LINK : AGENT_SUBSCRIPTION_MANAGER_LINK}?purchaseId=${payload.purchaseId}`;
  const money = (payload.annualMoneyCents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const date = (value: string) => new Date(value).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
  const message = approval
    ? `【小跑豬家具專線】${title}\n申請編號：${payload.purchaseId}\n核准事件：${payload.eventId}\n付款方式：${method === 'POINTS' ? '會員積分全額折抵' : '銀行轉帳'}\n資格期間開始：${date(payload.period.startAt)}\n資格期間結束：${date(payload.period.endAt)}（不含，台灣時間）\n請登入會員中心查看資格期間；不會自動續扣，此通知不代表實名審核通過。`
    : `【小跑豬家具專線】${title}\n申請編號：${payload.purchaseId}\n會員編號：${memberNo}\n年費：NT$${money}\n付款方式：${method === 'POINTS' ? '會員積分全額折抵' : '銀行轉帳'}\n請登入管理後台審核；此通知不代表核款或資格已開通。`;
  const managers = await query(approval ? sql`SELECT u.id, u."lineUserId", u."notificationPrefs"
    FROM users u WHERE u.id = ${payload.userId} AND u."isActive" = true
    AND u."lineUserId" IS NOT NULL AND length(trim(u."lineUserId")) > 0 FOR SHARE OF u` : sql`SELECT u.id, u."lineUserId", u."notificationPrefs"
    FROM users u WHERE u."isActive" = true AND ${activeAgentNotificationManagerPredicate}
    AND u."lineUserId" IS NOT NULL AND length(trim(u."lineUserId")) > 0 ORDER BY u.id FOR SHARE OF u`);
  const recipients: Record<string, unknown>[] = [];
  const seen = new Set<number>();
  for (const manager of managers) {
    const id = Number(manager.id);
    if (!integer(id, 1) || seen.has(id) || approval && id !== payload.userId || typeof manager.lineUserId !== 'string' || !manager.lineUserId.trim() || manager.lineUserId.length > 128) fail('RECIPIENT_SNAPSHOT_INVALID');
    seen.add(id);
    const preferenceEnabled = object(manager.notificationPrefs)?.line !== false;
    const reason = !enabled ? 'LINE_EVENT_OR_TEMPLATE_DISABLED' : !templateEnabled ? 'LINE_EVENT_OR_TEMPLATE_DISABLED'
      : !preferenceEnabled ? 'LINE_CURRENT_OWNER_BINDING_OR_PREFERENCE_INVALID' : null;
    const notifications = await query(sql`INSERT INTO notifications ("userId", title, message, type, link)
      VALUES (${id}, ${title}, ${message}, ${approval ? 'agent_subscription' : 'agent_subscription_admin'}, ${actionUrl}) RETURNING id`);
    const notificationId = Number(notifications[0]?.id);
    if (notifications.length !== 1 || !integer(notificationId, 1)) fail('PERSISTENCE_UNKNOWN');
    const jobs = await query(sql`INSERT INTO notification_outbox ("notificationId", "userId", "lineUserId", event, message, "actionUrl", status, "lastError")
      VALUES (${notificationId}, ${id}, ${manager.lineUserId}, ${event}, ${message}, ${actionUrl}, ${reason ? 'SKIPPED' : 'PENDING'}, ${reason})
      ON CONFLICT ("notificationId") DO NOTHING RETURNING id`);
    const outboxId = Number(jobs[0]?.id);
    if (jobs.length !== 1 || !integer(outboxId, 1)) fail('PERSISTENCE_UNKNOWN');
    recipients.push({ userId: id, lineUserId: manager.lineUserId, notificationId, outboxId, status: reason ? 'SKIPPED' : 'PENDING' });
    if (reason) await query(sql`INSERT INTO line_push_logs (event, "lineUserId", "userId", message, status, "errorMessage")
      VALUES (${event}, ${manager.lineUserId}, ${id}, ${message}, 'disabled', ${reason}) RETURNING id`).then(rows => { if (rows.length !== 1) fail('PERSISTENCE_UNKNOWN'); });
  }
  const outcome = recipients.length === 0 ? approval ? 'NO_ACTIVE_BOUND_CUSTOMER' : 'NO_ACTIVE_BOUND_MANAGER' : !enabled || !templateEnabled ? 'LINE_EVENT_OR_TEMPLATE_DISABLED' : 'RECIPIENT_SNAPSHOT_RECORDED';
  if (recipients.length === 0) {
    const rows = await query(sql`INSERT INTO line_push_logs (event, "userId", message, status, "errorMessage")
      VALUES (${event}, ${payload.userId}, ${message}, 'disabled', ${outcome}) RETURNING id`);
    if (rows.length !== 1) fail('PERSISTENCE_UNKNOWN');
  }
  const receipt = { version: 1, fingerprint, complete: true, event, purchaseId: payload.purchaseId,
    ownerId: payload.userId, revision: payload.revision, eventId: payload.eventId ?? null, outcome, recipients,
    ...(approval ? { period: normalized.period, paymentMethod: method } : {}) };
  const completed = await query(sql`UPDATE system_settings SET value = ${JSON.stringify(receipt)}::json, "updatedAt" = now()
    WHERE "settingKey" = ${receiptKey} AND value->>'fingerprint' = ${fingerprint} AND value->>'complete' = 'false'
    RETURNING value`);
  const saved = completed.length === 1 ? object(completed[0].value) : null;
  if (!saved || saved.complete !== true || saved.fingerprint !== fingerprint || JSON.stringify(saved.recipients) !== JSON.stringify(recipients)) fail('PERSISTENCE_UNKNOWN');
  // IDs are returned only for genuinely new PENDING work, never producer replay.
  produced?.(recipients.filter(r => r.status === 'PENDING').map(r => Number(r.notificationId)));
}
