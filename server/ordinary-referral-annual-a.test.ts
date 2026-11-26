import { describe, it, expect } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { createAnnualPointsSql } from "./services/annualPointsSql";
import { allocateAnnualPoints, projectAnnualMemberPoints, annualSourceIdentity } from "./services/annualPoints";
import type { RewardSource } from "../shared/agentRewards";
import { defaultAgentConfig, type AgentPurchase } from "../shared/agentSubscription";
const start = "2026-01-01T00:00:00.000Z";
function source(eligibility: "ELIGIBLE_COMMISSION" | "CONSUME_ONLY", points = 3600): RewardSource {
  return { id: `source_${eligibility}`, ownerId: 1, customerKey: "customer", customerMask: "***", transactionMask: "***", relationKey: "original", orderKey: `order_${eligibility}`, paymentEventId: "original_paid", earnedAt: start, eligiblePeriod: eligibility === "ELIGIBLE_COMMISSION" ? { purchaseId: 1, startAt: start, endAt: "2027-01-01T00:00:00.000Z" } : null, eligibility, policyRevision: 1, commissionBps: 100, pointValueMoneyCents: 100, paidMainShippingMoneyCents: points * 10000, refundedMainShippingMoneyCents: 0, issuedPointQty: points, netEarnedPointQty: points, reversedPointQty: 0, recoveryDuePointQty: 0, pendingPointQty: 0, availablePointQty: points, reservedPointQty: 0, consumedPointQty: 0, paidPointQty: 0, deliveryEventId: "delivery", deliveredAt: "2026-02-01T00:00:00.000Z", releasedAt: "2026-02-02T00:00:00.000Z", observationMs: 0 };
}
function sqlFixture(legacy = false) {
  const config = defaultAgentConfig().config;
  const purchase: AgentPurchase = { id: 7, userId: 1, revision: legacy ? 1 : 0, status: legacy ? "SUBMITTED" : "AWAITING_PROOF", snapshot: { planCode: "YEARLY", months: 12, moneyCents: 360000, currency: "TWD", configRevision: 1, termsVersion: config.termsVersion, termsText: config.termsText, minimumPoints: 1000, commissionBps: 100, settlementPolicy: "B_ELIGIBLE_SOURCES", cashEligibilityPolicy: "NOT_READY" }, createdAt: start, submittedAt: legacy ? start : null, reviewedAt: null, proofEventId: legacy ? 9 : null, customerReason: null, period: null, ...(legacy ? { payment: { method: "POINTS" as const, status: "RESERVED" as const, points: 3600 } } : {}) };
  const s = source("ELIGIBLE_COMMISSION", 3600);
  const wallet = { id: 1, userId: 1, points: legacy ? "0.25" : "9999.25", balance: "88.00" };
  const flags: Record<string, unknown> = { pointsEnabled: !legacy, agentRewardsEnabled: !legacy, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true, agentAnnualPointsApproved: !legacy };
  const ledger: any[] = [], queries: any[] = [];
  const journal: any = legacy ? { id: 100, walletId: 1, amount: 0, pointsChange: -3600, status: "PENDING" } : null;
  const dialect = new PgDialect();
  const helper = createAnnualPointsSql(async raw => {
    const q = dialect.sqlToQuery(raw), text = q.sql, p = q.params; queries.push(q);
    if (text.includes("FROM pg_constraint")) return [{ definition: "CHECK (kind IN ('RESERVE','CONSUME','RETURN'))" }];
    if (text.includes("to_regclass")) return [{ marker: "marker", sources: "sources", ledger: "ledger", facts: "facts", invitations: "invitations", spends: "spends", returns: "returns", periods: "periods" }];
    if (text.includes("SELECT version")) return [{ version: 1 }];
    if (text.includes('SELECT id, "isActive"')) return [{ id: 1, isActive: true }];
    if (text.includes("FROM wallets")) return [wallet];
    if (text.includes("FROM agent_reward_sources")) return [{ id: s.id, owner_id: s.ownerId, dto: structuredClone(s) }];
    if (text.includes('SELECT "pointsChange"')) return journal?.status === "PENDING" ? [{ pointsChange: journal.pointsChange }] : [];
    if (text.includes("UPDATE agent_reward_sources")) { Object.assign(s, JSON.parse(String(p[0]))); return [{ dto: structuredClone(s) }]; }
    if (text.includes("INSERT INTO agent_reward_ledger")) { ledger.push(q); return [{ id: p[0] }]; }
    if (text.includes("SELECT detail, purchase_revision")) return [{ purchase_revision: 0, detail: { paymentMethod: "POINTS", priceSnapshot: purchase.snapshot, reservation: { version: 1, purchaseId: 7, ownerId: 1, points: 3600, ordinaryPoints: 3600, ordinaryLedgerId: 100, walletId: 1, allocations: [] } } }];
    if (text.includes("SELECT id, amount")) return [journal];
    if (text.includes("UPDATE wallets")) { wallet.points = String(p[0]); return [wallet]; }
    if (text.includes("INSERT INTO transactions")) return [{ id: 101, amount: 0, pointsChange: p[1] }];
    if (text.includes("UPDATE transactions")) { journal.status = p[0]; return [{ id: 100 }]; }
    throw Error(`UNMODELED_FAKE_SQL:${text}`);
  }, async key => key === "feature_config" ? flags : { enableReferral: true });
  return { helper, purchase, wallet, s, queries, journal, ledger };
}
describe("A shipping-only ordinary/history vs new annual B source, offline only", () => {
  it("ordinary/history and CONSUME_ONLY cannot reserve annual points", () => {
    expect(() => allocateAnnualPoints(9999, [source("CONSUME_ONLY")], 3600)).toThrow("不足");
    expect(allocateAnnualPoints(9999, [source("ELIGIBLE_COMMISSION"), source("CONSUME_ONLY")], 3600)).toEqual({ ordinaryPoints: 0, allocations: [{ sourceId: "source_ELIGIBLE_COMMISSION", points: 3600, identityHash: annualSourceIdentity(source("ELIGIBLE_COMMISSION")) }] });
    expect(projectAnnualMemberPoints(9999, 0, [source("ELIGIBLE_COMMISSION", 1000), source("CONSUME_ONLY", 2000)])).toMatchObject({ ordinaryAvailablePoints: 9999, agentRewardAvailablePoints: 3000, availablePoints: 1000 });
  });
  it("SQL new reserve keeps 3600 B path and leaves old wallet untouched even ordinary sharing true", async () => {
    const f = sqlFixture(); expect(await f.helper.reserve(f.purchase, start)).toMatchObject({ points: 3600, ordinaryPoints: 0, ordinaryLedgerId: null, walletId: null });
    expect(f.wallet).toMatchObject({ points: "9999.25", balance: "88.00" }); expect(f.s).toMatchObject({ availablePointQty: 0, reservedPointQty: 3600 });
    expect(f.queries.some(q => /UPDATE wallets|INSERT INTO transactions/.test(q.sql))).toBe(false);
  });
  it.each(["APPROVE", "REJECT"] as const)("already accepted legacy reservation %s maintains exact source despite NEW flags OFF", async decision => {
    const f = sqlFixture(true); await f.helper.settle(f.purchase, decision, start);
    expect(f.wallet.balance).toBe("88.00"); expect(f.wallet.points).toBe(decision === "REJECT" ? "3600.250000000000" : "0.25"); expect(f.journal.status).toBe(decision === "REJECT" ? "CANCELLED" : "COMPLETED");
  });
});
