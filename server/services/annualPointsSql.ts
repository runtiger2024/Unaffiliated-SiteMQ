import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { AgentPurchase, MemberPointsDTO } from "../../shared/agentSubscription";
import type { RewardSource } from "../../shared/agentRewards";
import { validateRewardSource } from "./agentRewardsStore";
import { exactPointsBalance, pointsBalanceAfterDebit, pointsHash } from "./shipmentPointsMath";
import { annualPointsFail as fail, annualInt, annualRequiredPoints, ordinaryIntegerPoints, pointsBalanceAfterReturn, allocateAnnualPoints, transitionAnnualSource, validateAnnualReservation, projectAnnualMemberPoints, type AnnualPointsReservation } from "./annualPoints";
type Row = Record<string, unknown>;
type Query = (statement: ReturnType<typeof sql>) => Promise<Row[]>;
const parse = <T>(raw: unknown): T => (typeof raw === "string" ? JSON.parse(raw) : raw) as T;
const one = (rows: Row[]): Row => rows.length === 1 ? rows[0] : fail("年費積分保存或讀回未確認，沒有成功");
export interface AnnualPointsProjection { balances: MemberPointsDTO; canSpend: boolean }
/** No new tables/kinds. Reservation is the immutable genuine SUBMITTED event detail,
 * existing wallet journal is PENDING (not a paid annual fee). Sources keep own ledger. */
export function createAnnualPointsSql(q: Query, setting: (key: string) => Promise<unknown>) {
  async function flags() { return parse<Record<string, unknown>>(await setting("feature_config")) ?? {}; }
  async function rewardSchema(): Promise<boolean> {
    const f = await flags(); if (f.agentRewardsSchemaVersion !== 1) return false;
    const tables = one(await q(sql`SELECT to_regclass('agent_rewards_schema') AS marker, to_regclass('agent_reward_sources') AS sources, to_regclass('agent_reward_ledger') AS ledger`));
    if (Object.values(tables).some(v => !v)) return false;
    const marker = (await q(sql`SELECT version FROM agent_rewards_schema WHERE id = 1`))[0];
    return marker?.version === 1;
  }
  async function spendReady(): Promise<boolean> {
    const f = await flags();
    if (f.agentAnnualPointsApproved !== true || f.pointsEnabled !== true || f.agentRewardsEnabled !== true || f.agentRewardFinancialStageApproved !== true || f.agentRewardBusinessBridgeApproved !== true || !await rewardSchema()) return false;
    const bridgeTables = one(await q(sql`SELECT to_regclass('agent_reward_trusted_events') AS facts, to_regclass('agent_reward_invitation_links') AS invitations, to_regclass('agent_reward_spend_allocations') AS spends, to_regclass('agent_reward_spend_returns') AS returns, to_regclass('agent_subscription_periods') AS periods`));
    if (Object.values(bridgeTables).some(v => !v)) return false;
    const legacy = parse<Record<string, unknown>>(await setting("member_config")) ?? {};
    if (legacy.enableReferral === true) return false;
    // Actual catalog CHECK, not a claim based only on an old candidate migration.
    const constraints = await q(sql`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid = to_regclass('agent_reward_ledger') AND contype = 'c'`);
    return constraints.some(r => typeof r.definition === "string" && r.definition.includes("kind") && ["RESERVE", "CONSUME", "RETURN"].every(k => String(r.definition).includes(`'${k}'`)));
  }
  async function owner(userId: number) {
    const r = one(await q(sql`SELECT id, "isActive" FROM users WHERE id = ${userId} FOR SHARE`));
    if (Number(r.id) !== userId || r.isActive !== true) fail("年費會員來源已變更");
  }
  async function wallet(userId: number) {
    const rows = await q(sql`SELECT id, "userId", points, balance FROM wallets WHERE "userId" = ${userId} FOR UPDATE`);
    if (rows.length > 1) fail("會員積分 wallet 身分不符");
    const r = rows[0]; if (r && Number(r.userId) !== userId) fail("會員積分 wallet 身分不符"); return r ?? null;
  }
  async function sources(userId: number): Promise<RewardSource[]> {
    const rows = await q(sql`SELECT id, owner_id, dto FROM agent_reward_sources WHERE owner_id = ${userId} ORDER BY id FOR UPDATE`);
    return rows.map(r => { const s = validateRewardSource(r.dto); if (s.id !== r.id || s.ownerId !== userId || Number(r.owner_id) !== userId) fail("回饋來源所有權不符"); return s; });
  }
  async function saveSource(before: RewardSource, after: RewardSource, kind: "RESERVE" | "CONSUME" | "RETURN", purchaseId: number, now: string, points: number) {
    const written = one(await q(sql`UPDATE agent_reward_sources SET dto = ${JSON.stringify(after)}::jsonb WHERE id = ${before.id} AND owner_id = ${before.ownerId} AND dto = ${JSON.stringify(before)}::jsonb RETURNING dto`));
    if (pointsHash(parse(written.dto)) !== pointsHash(after)) fail("回饋來源版本讀回不符");
    const ledgerId = randomUUID();
    const ledger = one(await q(sql`INSERT INTO agent_reward_ledger(id, source_id, owner_id, kind, point_qty, event_ref, occurred_at) VALUES (${ledgerId}, ${before.id}, ${before.ownerId}, ${kind}, ${points}, ${`annual_subscription_${purchaseId}`}, ${now}::timestamptz) RETURNING id`));
    if (ledger.id !== ledgerId) fail("年費回饋帳本未確認");
  }
  async function updateWallet(w: Row, userId: number, points: number, returning: boolean) {
    const expected = returning ? pointsBalanceAfterReturn(w.points, points) : pointsBalanceAfterDebit(w.points, `${points}.00`);
    const r = one(await q(sql`UPDATE wallets SET points = ${expected}::numeric, "updatedAt" = now() WHERE id = ${Number(w.id)} AND "userId" = ${userId} AND points = ${String(w.points)}::numeric RETURNING id, "userId", points, balance`));
    if (Number(r.id) !== Number(w.id) || Number(r.userId) !== userId || exactPointsBalance(r.points) !== expected || String(r.balance) !== String(w.balance)) fail("年費 wallet 精度或餘額讀回不符");
  }
  return {
    async project(userId: number): Promise<AnnualPointsProjection> {
      const f = await flags(); await owner(userId);
      const w = await wallet(userId), ordinary = f.pointsEnabled === true && w ? ordinaryIntegerPoints(w.points) : null;
      // PENDING annual reserve journals are not cash or consumed points. Never touch old rows.
      const reserved = await q(sql`SELECT "pointsChange" FROM transactions WHERE "walletId" = ${w ? Number(w.id) : null} AND "relatedType" = 'agent_subscription' AND type = 'POINTS_REDEEM' AND status = 'PENDING'`);
      const frozen = reserved.reduce((n, r) => annualInt(n + annualInt(-Number(r.pointsChange))), 0);
      const s = await rewardSchema() ? await sources(userId) : null;
      return { balances: projectAnnualMemberPoints(ordinary, frozen, s), canSpend: await spendReady() && s !== null && !s.some(x => x.recoveryDuePointQty || (x.availablePointQty > 0 && x.pointValueMoneyCents !== 100)) };
    },
    async reserve(p: AgentPurchase, now: string): Promise<AnnualPointsReservation> {
      if (p.snapshot.planCode !== "YEARLY" || p.snapshot.months !== 12 || !await spendReady()) fail("年費積分金融 stage 或新來源帳本尚未核准");
      await owner(p.userId); const w = await wallet(p.userId); const s = await sources(p.userId);
      const points = annualRequiredPoints(p.snapshot.moneyCents), allocation = allocateAnnualPoints(w ? ordinaryIntegerPoints(w.points) : 0, s, points);
      let ordinaryLedgerId: number | null = null;
      if (allocation.ordinaryPoints) {
        if (!w) fail("原 wallet 不存在");
        await updateWallet(w, p.userId, allocation.ordinaryPoints, false);
        const ledger = one(await q(sql`INSERT INTO transactions("walletId", type, amount, "pointsChange", "relatedType", "relatedId", status, description) VALUES (${Number(w.id)}, 'POINTS_REDEEM', 0, ${-allocation.ordinaryPoints}, 'agent_subscription', ${p.id}, 'PENDING', ${`代理續年申請 #${p.id}：積分預留（待審核，尚未完成年費折抵）`}) RETURNING id, amount, "pointsChange", status`));
        ordinaryLedgerId = Number(ledger.id);
        if (!Number.isSafeInteger(ordinaryLedgerId) || Number(ledger.amount) !== 0 || Number(ledger.pointsChange) !== -allocation.ordinaryPoints || ledger.status !== "PENDING") fail("年費預留 journal 未確認");
      }
      for (const a of allocation.allocations) { const before = s.find(x => x.id === a.sourceId)!; await saveSource(before, transitionAnnualSource(before, a, p.userId, "RESERVE"), "RESERVE", p.id, now, a.points); }
      return validateAnnualReservation({ version: 1, purchaseId: p.id, ownerId: p.userId, points, ordinaryPoints: allocation.ordinaryPoints, ordinaryLedgerId, walletId: allocation.ordinaryPoints ? Number(w!.id) : null, allocations: allocation.allocations }, p.id, p.userId, points);
    },
    async settle(p: AgentPurchase, decision: "APPROVE" | "REJECT", now: string): Promise<void> {
      if (!await spendReady()) fail("年費積分金融 stage 或帳本尚未核准");
      if (!p.payment || p.payment.method !== "POINTS" || p.payment.status !== "RESERVED" || p.payment.points !== annualRequiredPoints(p.snapshot.moneyCents) || p.proofEventId === null) fail("年費積分預留狀態不符");
      const event = one(await q(sql`SELECT detail, purchase_revision FROM agent_subscription_events WHERE id = ${p.proofEventId} AND purchase_id = ${p.id} AND user_id = ${p.userId} AND actor_id = ${p.userId} AND event_kind = 'SUBMITTED' AND purchase_revision = ${p.revision - 1} FOR SHARE`));
      const detail = parse<{ paymentMethod?: string; reservation?: AnnualPointsReservation; priceSnapshot?: unknown }>(event.detail);
      if (Number(event.purchase_revision) !== p.revision - 1 || detail.paymentMethod !== "POINTS" || pointsHash(detail.priceSnapshot) !== pointsHash(p.snapshot)) fail("當輪真實積分申請事件不符");
      const r = validateAnnualReservation(detail.reservation, p.id, p.userId, p.payment!.points);
      await owner(p.userId); const w = await wallet(p.userId); const s = await sources(p.userId);
      if (decision === "APPROVE" && s.some(x => x.recoveryDuePointQty)) fail("回饋退款追償中，不能核准年費");
      if (r.ordinaryPoints) {
        if (!w || Number(w.id) !== r.walletId) fail("原 wallet 所有權或身分不符");
        const journal = one(await q(sql`SELECT id, amount, "pointsChange", status FROM transactions WHERE id = ${r.ordinaryLedgerId} AND "walletId" = ${r.walletId} AND "relatedId" = ${p.id} AND "relatedType" = 'agent_subscription' AND type = 'POINTS_REDEEM' FOR UPDATE`));
        if (Number(journal.amount) !== 0 || Number(journal.pointsChange) !== -r.ordinaryPoints || journal.status !== "PENDING") fail("原年費預留 journal 不符");
        if (decision === "REJECT") {
          await updateWallet(w, p.userId, r.ordinaryPoints, true);
          const returned = one(await q(sql`INSERT INTO transactions("walletId", type, amount, "pointsChange", "relatedType", "relatedId", status, description) VALUES (${r.walletId}, 'POINTS_EARN', 0, ${r.ordinaryPoints}, 'agent_subscription', ${p.id}, 'COMPLETED', ${`代理續年申請 #${p.id}：已退回預留積分`}) RETURNING id, amount, "pointsChange"`));
          if (Number(returned.amount) !== 0 || Number(returned.pointsChange) !== r.ordinaryPoints) fail("年費返還 journal 未確認");
        }
        const updated = one(await q(sql`UPDATE transactions SET status = ${decision === "APPROVE" ? "COMPLETED" : "CANCELLED"}, description = ${`代理續年申請 #${p.id}：${decision === "APPROVE" ? "年費積分折抵完成" : "審核退回，預留積分已返還"}`}, "updatedAt" = now() WHERE id = ${r.ordinaryLedgerId} AND status = 'PENDING' RETURNING id`));
        if (Number(updated.id) !== r.ordinaryLedgerId) fail("原年費 journal CAS 失敗");
      }
      for (const a of r.allocations) {
        const reserve = one(await q(sql`SELECT source_id, owner_id, point_qty FROM agent_reward_ledger WHERE source_id = ${a.sourceId} AND owner_id = ${p.userId} AND kind = 'RESERVE' AND event_ref = ${`annual_subscription_${p.id}`} FOR SHARE`));
        if (reserve.source_id !== a.sourceId || Number(reserve.owner_id) !== p.userId || Number(reserve.point_qty) !== a.points) fail("年費來源原始預留帳本不符");
        const before = s.find(x => x.id === a.sourceId); if (!before) fail("年費原回饋來源缺失");
        const action = decision === "APPROVE" ? "CONSUME" : "RETURN";
        await saveSource(before!, transitionAnnualSource(before!, a, p.userId, action), action, p.id, now, a.points);
      }
    },
  };
}
