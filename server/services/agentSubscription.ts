import { TRPCError } from "@trpc/server";
import { createHash } from "node:crypto";
import { currentAgentProofInput, type CurrentAgentProof } from "../../shared/agentSubscription";
import { agentConfigSchema, adminSaveAgentConfigInput, createAgentPurchaseInput, submitAgentProofInput, reviewAgentPurchaseInput,
  agentPurchaseListInput, agentOperationReceiptInput,
  type AgentConfigVersion, type AgentConfigInput, type AgentPurchaseInput, type AgentProofInput, type AgentReviewInput,
  type AgentPurchase, type AgentPeriod, type AgentPlanSnapshot, type AgentCapabilities, type AgentPlansDTO,
  type AgentStatusDTO, type AgentAdminConfigDTO, type AgentListInput, type AgentPurchaseListDTO,
  type AgentWriteReceipt, type AgentOperationReceiptDTO, type MemberPointsDTO, type AgentRenewalDTO } from "../../shared/agentSubscription";
import { assertStage, stageBlockers, agentPeriodState, cashCapabilityBlockers, grantAgentPeriod, type AgentStage } from "./agentSubscriptionRules";
import type { AgentSubscriptionApprovalNotificationPayload } from "./agentSubscriptionNotifications";

export interface AgentActor { id: number; role: "MEMBER" | "ADMIN" }
export type AgentOperationKind = "CONFIG" | "PURCHASE" | "PROOF" | "REVIEW";
export interface StoredAgentReceipt { requestHash: string; result: unknown }
export interface AgentManagerNotification { purchaseId: number; userId: number; kind: "APPLICATION" | "PAYMENT_PROOF"; eventId?: number; revision: number; annualMoneyCents: number; paymentMethod?: "BANK_TRANSFER" | "POINTS" }
export interface AgentSubscriptionTransaction {
  enqueueManagerNotification?(payload: AgentManagerNotification): Promise<void>;
  enqueueApprovalNotification?(payload: AgentSubscriptionApprovalNotificationPayload): Promise<void>;
  annualPointsProjection?(userId: number): Promise<{ balances: MemberPointsDTO; canSpend: boolean }>;
  reserveAnnualPoints?(purchase: AgentPurchase, now: string): Promise<import("./annualPoints").AnnualPointsReservation>;
  settleAnnualPoints?(purchase: AgentPurchase, decision: "APPROVE" | "REJECT", now: string): Promise<void>;
  hasApprovedPeriod?(userId: number): Promise<boolean>;
  hasPendingAnnualPurchase?(userId: number, excludeId?: number): Promise<boolean>;
  pendingCounts?(): Promise<{ applications: number; proofs: number; total: number }>;
  authenticate(actor: AgentActor): Promise<void>;
  readStage(): Promise<AgentStage>;
  readConfig(): Promise<AgentConfigVersion>;
  writeConfig(config: AgentConfigVersion): Promise<void>;
  schemaReady(): Promise<boolean>;
  readReceipt(actor: AgentActor, kind: AgentOperationKind, key: string): Promise<StoredAgentReceipt | null>;
  saveReceipt(actor: AgentActor, kind: AgentOperationKind, key: string, receipt: StoredAgentReceipt): Promise<void>;
  listPeriods(userId: number): Promise<AgentPeriod[]>;
  getPurchase(id: number): Promise<AgentPurchase | null>;
  listPurchases(userId: number | null, input: Required<Pick<AgentListInput, "limit">> & AgentListInput): Promise<AgentPurchase[]>;
  insertPurchase(userId: number, snapshot: AgentPlanSnapshot, now: string): Promise<AgentPurchase>;
  savePurchase(purchase: AgentPurchase, expectedRevision: number): Promise<AgentPurchase>;
  assertPaymentProof(url: string): Promise<void>;
  getCurrentProof(purchase: AgentPurchase): Promise<CurrentAgentProof | null>;
  appendEvent(purchase: AgentPurchase, actor: AgentActor, kind: "SUBMITTED" | "APPROVED" | "REJECTED", key: string, detail: Record<string, unknown>, now: string): Promise<number>;
  insertPeriod(period: AgentPeriod, userId: number): Promise<void>;
}
export interface AgentSubscriptionStore { transaction<T>(work: (tx: AgentSubscriptionTransaction) => Promise<T>): Promise<T> }
function fail(message: string, code: "FORBIDDEN" | "CONFLICT" | "PRECONDITION_FAILED" | "NOT_FOUND" = "CONFLICT"): never { throw new TRPCError({ code, message }); }
function assertActor(actor: AgentActor, admin = false) {
  if (!Number.isSafeInteger(actor.id) || actor.id < 1 || !["MEMBER", "ADMIN"].includes(actor.role) || admin && actor.role !== "ADMIN") fail("此帳號沒有訂閱管理權限", "FORBIDDEN");
}
function hash(value: unknown): string {
  function canonical(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(canonical);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).filter(([, x]) => x !== undefined).map(([k, x]) => [k, canonical(x)]));
    return v;
  }
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}
const unavailable = () => fail("訂閱資料結構尚未完成，這次操作沒有建立訂單或資格", "PRECONDITION_FAILED");
export function createAgentSubscriptionService(store: AgentSubscriptionStore, clock: () => Date = () => new Date()) {
  const now = () => clock().toISOString();
  async function read<T>(actor: AgentActor, work: (tx: AgentSubscriptionTransaction) => Promise<T>, admin = false) {
    assertActor(actor, admin);
    return store.transaction(async tx => { await tx.authenticate(actor); return work(tx); });
  }
  async function mutate<T>(actor: AgentActor, kind: AgentOperationKind, input: { operationKey: string }, work: (tx: AgentSubscriptionTransaction) => Promise<T>, admin = false): Promise<AgentWriteReceipt<T>> {
    return read(actor, async tx => {
      // CONFIG receipts use existing system_settings and do not require new tables.
      if (kind !== "CONFIG" && !await tx.schemaReady()) unavailable();
      const canonicalInput = { ...input } as Record<string, unknown>;
      if (canonicalInput.paymentMethod === "BANK_TRANSFER") delete canonicalInput.paymentMethod;
      const requestHash = hash(canonicalInput);
      const prior = await tx.readReceipt(actor, kind, input.operationKey);
      if (prior) { if (prior.requestHash !== requestHash) fail("同一操作的內容已不同，請查看原操作結果"); return { state: "CONFIRMED", operationKey: input.operationKey, result: prior.result as T }; }
      const result = await work(tx);
      await tx.saveReceipt(actor, kind, input.operationKey, { requestHash, result });
      return { state: "CONFIRMED", operationKey: input.operationKey, result };
    }, admin);
  }
  function capabilities(stage: AgentStage, version: AgentConfigVersion, active = false): AgentCapabilities {
    const blockers = [...stageBlockers(stage), ...(!version.config.enabled ? ["CONFIG_DISABLED" as const] : []), ...cashCapabilityBlockers(version.config, active, null)];
    return { canPurchase: !stageBlockers(stage).length && version.config.enabled && version.config.settlementPolicy === "B_ELIGIBLE_SOURCES", canSubmitProof: !stageBlockers(stage).length, canWithdraw: false, blockers };
  }
  async function checkedCapabilities(tx: AgentSubscriptionTransaction, stage: AgentStage, config: AgentConfigVersion): Promise<AgentCapabilities> {
    const c = capabilities(stage, config);
    if (stage.schemaDeclaredVersion === 1 && !await tx.schemaReady()) { c.canPurchase = false; c.canSubmitProof = false; if (!c.blockers.includes("SCHEMA_NOT_APPLIED")) c.blockers.push("SCHEMA_NOT_APPLIED"); }
    return c;
  }
  async function ownedPurchase(tx: AgentSubscriptionTransaction, actor: AgentActor, id: number, reviewing = false): Promise<AgentPurchase> {
    const p = await tx.getPurchase(id);
    if (!p || !(reviewing && actor.role === "ADMIN") && p.userId !== actor.id) fail("找不到這筆訂閱訂單", "NOT_FOUND");
    return p;
  }
  async function wasApproved(tx: AgentSubscriptionTransaction, userId: number): Promise<boolean> {
    if (tx.hasApprovedPeriod) return tx.hasApprovedPeriod(userId);
    for (const period of await tx.listPeriods(userId)) {
      const p = await tx.getPurchase(period.purchaseId);
      if (p?.userId === userId && p.status === "APPROVED" && p.period && hash(p.period) === hash(period)) return true;
    }
    return false;
  }
  const unknownPoints = (): MemberPointsDTO => ({ availablePoints: null, frozenPoints: null, withdrawablePoints: null, ordinaryAvailablePoints: null, agentRewardAvailablePoints: null, sources: null });
  async function renewal(tx: AgentSubscriptionTransaction, userId: number, ready: boolean, caps: AgentCapabilities, config: AgentConfigVersion, projection?: { balances: MemberPointsDTO; canSpend: boolean }): Promise<AgentRenewalDTO> {
    const price = config.config.plans.YEARLY.moneyCents ?? 360000;
    const valid = Number.isSafeInteger(price) && price > 0 && price % 100 === 0;
    const isRenewal = ready && await wasApproved(tx, userId);
    const p = projection ?? (tx.annualPointsProjection ? await tx.annualPointsProjection(userId) : { balances: unknownPoints(), canSpend: false });
    return { isRenewal, availablePoints: p.balances.availablePoints, requiredPoints: valid ? price / 100 : 3600,
      canUsePoints: valid && isRenewal && caps.canPurchase && config.config.plans.YEARLY.enabled && p.canSpend && p.balances.availablePoints !== null && p.balances.availablePoints >= price / 100 && !await pending(tx, userId) };
  }
  async function pending(tx: AgentSubscriptionTransaction, userId: number, excludeId?: number): Promise<boolean> {
    if (tx.hasPendingAnnualPurchase) return tx.hasPendingAnnualPurchase(userId, excludeId);
    let beforeId: number | undefined;
    for (;;) { const list = await tx.listPurchases(userId, { limit: 100, beforeId });
      if (list.some(p => p.id !== excludeId && p.snapshot.planCode === "YEARLY" && ["AWAITING_PROOF", "SUBMITTED"].includes(p.status))) return true;
      if (list.length < 100) return false; beforeId = list[list.length - 1].id;
    }
  }
  return {
    async getPlans(actor: AgentActor): Promise<AgentPlansDTO> { return read(actor, async tx => {
      const config = await tx.readConfig(), stage = await tx.readStage(), caps = await checkedCapabilities(tx, stage, config);
      return { configRevision: config.revision, termsVersion: config.config.termsVersion, termsText: config.config.termsText, currency: "TWD",
        plans: caps.canPurchase && config.config.plans.YEARLY.enabled && config.config.plans.YEARLY.moneyCents !== null ? [{ code: "YEARLY", months: 12, moneyCents: config.config.plans.YEARLY.moneyCents }] : [],
        renewal: await renewal(tx, actor.id, stage.schemaDeclaredVersion === 1 && await tx.schemaReady(), caps, config),
        capabilities: caps, message: caps.canPurchase ? "年費12個台北曆月；首次全額轉帳，續年可足額積分折抵。人工核准才開通，不自動續扣。" : "星星老闆訂閱尚未開放，現在不會收取訂閱費。" };
    }); },
    async getMyStatus(actor: AgentActor): Promise<AgentStatusDTO> { return read(actor, async tx => {
      const config = await tx.readConfig(), stage = await tx.readStage(), checkedAt = now();
      // A declared schema permits reading vested periods while acquisition flags are off.
      // No declared schema -> never query any new table.
      const ready = stage.schemaDeclaredVersion === 1 && await tx.schemaReady();
      const periods = ready ? await tx.listPeriods(actor.id) : null;
      const state = periods ? agentPeriodState(periods, checkedAt) : { state: "UNAVAILABLE" as const, activePeriod: null };
      const caps = capabilities(stage, config, state.state === "ACTIVE");
      if (!ready && !caps.blockers.includes("SCHEMA_NOT_APPLIED")) caps.blockers.push("SCHEMA_NOT_APPLIED");
      if (!ready) { caps.canPurchase = false; caps.canSubmitProof = false; }
      const projection = tx.annualPointsProjection ? await tx.annualPointsProjection(actor.id) : { balances: unknownPoints(), canSpend: false };
      return { businessCapability: "AGENT_SUBSCRIPTION", ...state, periods, checkedAt, timeZone: "Asia/Taipei", configRevision: config.revision,
        minimumPoints: config.config.minimumPoints, settlementPolicy: config.config.settlementPolicy,
        rewardPoints: projection.balances, memberPoints: projection.balances, renewal: await renewal(tx, actor.id, ready, caps, config, projection), capabilities: caps,
        message: "會員積分分來源合併顯示；舊點與活動點不可提領，運費原20%上限不變。足额積分僅供年度續期；人工核准與實名審核不同。" };
    }); },
    async adminGetConfig(actor: AgentActor): Promise<AgentAdminConfigDTO> { return read(actor, async tx => ({ ...await tx.readConfig(), stage: await tx.readStage(), draftOnly: true,
      message: "僅保存方案草稿；啟用仍須通過獨立金融 stage 與資料結構審核，這裡不會變更功能開關。" }), true); },
    async adminSaveConfig(actor: AgentActor, raw: AgentConfigInput) { const input = adminSaveAgentConfigInput.parse(raw); return mutate(actor, "CONFIG", input, async tx => {
      const current = await tx.readConfig();
      if (input.expectedRevision !== current.revision) fail("設定已更新，請重新讀取後再保存");
      if (input.config.enabled) assertStage(await tx.readStage());
      if (input.config.enabled && !await tx.schemaReady()) unavailable();
      if ((input.config.termsText !== current.config.termsText || hash(input.config.plans) !== hash(current.config.plans) || input.config.minimumPoints !== current.config.minimumPoints || input.config.commissionBps !== current.config.commissionBps || input.config.settlementPolicy !== current.config.settlementPolicy || input.config.cashEligibilityPolicy !== current.config.cashEligibilityPolicy) && input.config.termsVersion === current.config.termsVersion)
        fail("價格、條款或回饋規則已變更，請使用新的條款版本");
      const version = { revision: current.revision + 1, config: agentConfigSchema.parse(input.config) };
      await tx.writeConfig(version); return version;
    }, true); },
    async createPurchase(actor: AgentActor, raw: AgentPurchaseInput) { const input = createAgentPurchaseInput.parse(raw); return mutate(actor, "PURCHASE", input, async tx => {
      assertStage(await tx.readStage()); const version = await tx.readConfig(), c = version.config, p = c.plans[input.planCode];
      if (input.planCode !== "YEARLY") fail("月／季方案僅保留歷史，新的申請只接受12個曆月年費", "PRECONDITION_FAILED");
      if (c.settlementPolicy !== "B_ELIGIBLE_SOURCES") fail("回饋來源規則尚未同步，請由管理員更新條款版本後再開放", "PRECONDITION_FAILED");
      if (!c.enabled || !p.enabled || p.moneyCents === null) fail("這個訂閱方案尚未開放，沒有建立訂單", "PRECONDITION_FAILED");
      if (version.revision !== input.expectedRevision || p.moneyCents !== input.expectedMoneyCents || c.termsVersion !== input.acceptedTermsVersion) fail("方案價格或條款已更新，請重新確認");
      if (await pending(tx, actor.id)) fail("已有年費申請待處理，請查看原訂單，不要重複申請或預留");
      const method = input.paymentMethod ?? "BANK_TRANSFER";
      if (method === "POINTS" && !await wasApproved(tx, actor.id)) fail("首次星星老闆申請必須全額銀行轉帳並上傳憑證", "PRECONDITION_FAILED");
      if (method === "POINTS" && !tx.reserveAnnualPoints) fail("年費積分金融 stage 尚未完成", "PRECONDITION_FAILED");
      const at = now();
      let purchase = await tx.insertPurchase(actor.id, { planCode: "YEARLY", months: 12, moneyCents: p.moneyCents, currency: "TWD", configRevision: version.revision,
        termsVersion: c.termsVersion, termsText: c.termsText, minimumPoints: c.minimumPoints, commissionBps: c.commissionBps, settlementPolicy: c.settlementPolicy, cashEligibilityPolicy: c.cashEligibilityPolicy }, at);
      if (method === "POINTS") {
        const reservation = await tx.reserveAnnualPoints!(purchase, at);
        const proofEventId = await tx.appendEvent(purchase, actor, "SUBMITTED", input.operationKey, { paymentMethod: "POINTS", reservation, priceSnapshot: purchase.snapshot }, at);
        purchase = await tx.savePurchase({ ...purchase, revision: 1, status: "SUBMITTED", submittedAt: at, proofEventId,
          payment: { method: "POINTS", points: reservation.points, status: "RESERVED" } }, purchase.revision);
      } else {
        purchase = await tx.savePurchase({ ...purchase, payment: { method: "BANK_TRANSFER", points: 0, status: "NONE" } }, purchase.revision);
      }
      await tx.enqueueManagerNotification?.({ purchaseId: purchase.id, userId: purchase.userId, kind: "APPLICATION", revision: purchase.revision, annualMoneyCents: purchase.snapshot.moneyCents, paymentMethod: method });
      return purchase;
    }); },
    async getMyPurchases(actor: AgentActor, raw: AgentListInput = {}): Promise<AgentPurchaseListDTO> { const input = agentPurchaseListInput.parse(raw); return read(actor, async tx => {
      const stage = await tx.readStage(), config = await tx.readConfig(), caps = await checkedCapabilities(tx, stage, config);
      const ready = stage.schemaDeclaredVersion === 1 && await tx.schemaReady();
      const purchases = ready ? await tx.listPurchases(actor.id, input) : null;
      return { purchases, nextBeforeId: purchases && purchases.length === input.limit ? purchases[purchases.length - 1].id : null, capabilities: caps };
    }); },
    async submitProof(actor: AgentActor, raw: AgentProofInput) { const input = submitAgentProofInput.parse(raw); return mutate(actor, "PROOF", input, async tx => {
      assertStage(await tx.readStage()); const p = await ownedPurchase(tx, actor, input.purchaseId);
      if (p.payment?.method === "POINTS") fail("積分申請使用真實預留證據，不可提交銀行圖片");
      if (p.revision !== input.expectedRevision || !["AWAITING_PROOF", "REJECTED"].includes(p.status)) fail("憑證狀態已更新，請重新讀取訂單");
      if (p.snapshot.planCode === "YEARLY" && await pending(tx, p.userId, p.id)) fail("已有其他年費申請待處理，請先查看原訂單");
      await tx.assertPaymentProof(input.proofRef.url); const at = now();
      const proofEventId = await tx.appendEvent(p, actor, "SUBMITTED", input.operationKey, { proofRef: input.proofRef, priceSnapshot: p.snapshot }, at);
      const saved = await tx.savePurchase({ ...p, status: "SUBMITTED", revision: p.revision + 1, submittedAt: at, reviewedAt: null, customerReason: null, proofEventId }, p.revision);
      await tx.enqueueManagerNotification?.({ purchaseId: saved.id, userId: saved.userId, kind: "PAYMENT_PROOF", eventId: proofEventId, revision: saved.revision, annualMoneyCents: saved.snapshot.moneyCents, paymentMethod: "BANK_TRANSFER" });
      return saved;
    }); },
    async adminListPurchases(actor: AgentActor, raw: AgentListInput = {}): Promise<AgentPurchase[]> { const input = agentPurchaseListInput.parse(raw); return read(actor, async tx => {
      if ((await tx.readStage()).schemaDeclaredVersion !== 1 || !await tx.schemaReady()) unavailable();
      return tx.listPurchases(null, input);
    }, true); },
    async adminPendingCount(actor: AgentActor): Promise<{ applications: number; proofs: number; total: number }> { return read(actor, async tx => {
      if ((await tx.readStage()).schemaDeclaredVersion !== 1 || !await tx.schemaReady()) unavailable();
      if (tx.pendingCounts) return tx.pendingCounts();
      let applications = 0, proofs = 0, beforeId: number | undefined;
      for (;;) { const list = await tx.listPurchases(null, { limit: 100, beforeId });
        applications += list.filter(p => p.status === "AWAITING_PROOF").length; proofs += list.filter(p => p.status === "SUBMITTED").length;
        if (list.length < 100) break; beforeId = list[list.length - 1].id;
      }
      return { applications, proofs, total: applications + proofs };
    }, true); },
    async adminGetCurrentProof(actor: AgentActor, raw: { purchaseId: number; expectedRevision: number; expectedProofEventId: number }): Promise<CurrentAgentProof> {
      const input = currentAgentProofInput.parse(raw); return read(actor, async tx => {
        if ((await tx.readStage()).schemaDeclaredVersion !== 1 || !await tx.schemaReady()) unavailable();
        const p = await ownedPurchase(tx, actor, input.purchaseId, true);
        if (p.revision !== input.expectedRevision || p.proofEventId !== input.expectedProofEventId || p.status !== "SUBMITTED") fail("憑證已更新，請重新讀取");
        if (p.payment?.method === "POINTS") fail("積分申請沒有銀行圖片，請審閱真實積分預留", "PRECONDITION_FAILED");
        const proof = await tx.getCurrentProof(p);
        if (!proof || proof.purchaseId !== p.id || proof.ownerId !== p.userId || proof.purchaseRevision !== p.revision || proof.proofEventId !== p.proofEventId) fail("當輪憑證證據無法確認", "PRECONDITION_FAILED");
        return proof;
      }, true);
    },
    async adminReviewPurchase(actor: AgentActor, raw: AgentReviewInput) { const input = reviewAgentPurchaseInput.parse(raw); return mutate(actor, "REVIEW", input, async tx => {
      const p = await ownedPurchase(tx, actor, input.purchaseId, true);
      const stage = await tx.readStage();
      // An accepted POINTS reservation remains maintainable after the NEW UI master shuts down.
      // This is not permission to accept new points purchases or bypass financial/schema approval.
      assertStage(p.payment?.method === "POINTS" ? { ...stage, subscriptionsEnabled: true } : stage);
      if (p.status !== "SUBMITTED" || p.revision !== input.expectedRevision || p.proofEventId !== input.expectedProofEventId || p.period) fail("核款資料已更新或已處理，請重新讀取");
      const method = p.payment?.method ?? "BANK_TRANSFER";
      if ((input.paymentMethod ?? "BANK_TRANSFER") !== method) fail("審核付款方式與原訂單不符");
      const at = now(); let period: AgentPeriod | null = null;
      if (method === "POINTS") {
        if (!tx.settleAnnualPoints || p.snapshot.planCode !== "YEARLY" || p.snapshot.months !== 12) fail("積分預留證據尚未接通", "PRECONDITION_FAILED");
        await tx.settleAnnualPoints(p, input.decision, at);
      } else {
        const proof = await tx.getCurrentProof(p);
        if (!proof || proof.purchaseId !== p.id || proof.ownerId !== p.userId || proof.purchaseRevision !== p.revision || proof.proofEventId !== p.proofEventId) fail("當輪憑證證據無法確認", "PRECONDITION_FAILED");
        if (input.decision === "APPROVE" && input.receivedMoneyCents !== p.snapshot.moneyCents) fail("必須確認訂單快照的全額入帳，不能部分核准");
      }
      if (input.decision === "APPROVE") {
        period = grantAgentPeriod(p.id, at, await tx.listPeriods(p.userId), p.snapshot.months);
        await tx.insertPeriod(period, p.userId);
      }
      const reviewEventId = await tx.appendEvent(p, actor, input.decision === "APPROVE" ? "APPROVED" : "REJECTED", input.operationKey,
        { expectedRevision: p.revision, proofEventId: p.proofEventId, priceSnapshot: p.snapshot, paymentMethod: method, receivedMoneyCents: input.receivedMoneyCents ?? null, bankReference: input.bankReference ?? null, customerReason: input.customerReason ?? null, period }, at);
      const saved = await tx.savePurchase({ ...p, revision: p.revision + 1, status: input.decision === "APPROVE" ? "APPROVED" : "REJECTED", reviewedAt: at,
        customerReason: input.decision === "REJECT" ? input.customerReason! : null, period,
        ...(method === "POINTS" ? { payment: { method, points: p.payment!.points, status: input.decision === "APPROVE" ? "CONSUMED" as const : "RELEASED" as const } } : {}) }, p.revision);
      if (input.decision === "APPROVE" && period) await tx.enqueueApprovalNotification?.({ purchaseId: saved.id, userId: saved.userId,
        kind: "APPROVED", eventId: reviewEventId, revision: saved.revision, annualMoneyCents: saved.snapshot.moneyCents, paymentMethod: method, period });
      return saved;
    }, true); },
    async getOperationReceipt(actor: AgentActor, raw: { operationKey: string; kind: AgentOperationKind }): Promise<AgentOperationReceiptDTO> {
      const input = agentOperationReceiptInput.parse(raw); return read(actor, async tx => {
        if ((input.kind === "CONFIG" || input.kind === "REVIEW") && actor.role !== "ADMIN") fail("此帳號沒有訂閱管理權限", "FORBIDDEN");
        const ready = input.kind === "CONFIG" || (await tx.readStage()).schemaDeclaredVersion === 1 && await tx.schemaReady();
        const receipt = ready ? await tx.readReceipt(actor, input.kind, input.operationKey) : null;
        return receipt ? { state: "CONFIRMED", operationKey: input.operationKey, result: receipt.result } :
          { state: "UNKNOWN", operationKey: input.operationKey, retryAllowed: false, message: "尚無法確認原操作結果，請保留原操作識別並稍後查詢，不要重新送出或再次轉帳。" };
      });
    },
  };
}
export type AgentSubscriptionService = ReturnType<typeof createAgentSubscriptionService>;
