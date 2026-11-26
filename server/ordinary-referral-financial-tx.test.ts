import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { defaultRewardConfig } from "../shared/agentRewards";
import { pointsHash } from "./services/shipmentPointsMath";
import { proofPayloadHash } from "./services/paymentProofHistory";
const b = vi.hoisted(() => ({ qualified: false, capture: vi.fn() }));
vi.mock("./services/rewardReferralBinding", () => ({ readQualifiedRewardReferralBinding: async () => b.qualified ? { evidenceReference: "ORIGINAL_B_BINDING" } : null }));
vi.mock("./services/agentRewardBusinessBridge", async () => ({ ...await vi.importActual("./services/agentRewardBusinessBridge"), captureShipmentAgentRewardPayment: (...args: unknown[]) => b.capture(...args) }));
import { captureShipmentReferralRewardPayment, releaseShipmentOrdinaryReferralReward, expireShipmentOrdinaryReferralReward } from "./services/ordinaryReferralRewardBusinessBridge";
import { ordinaryReferralPolicy, ordinaryConfiguredPoints, reserveOrdinaryPoints, taipeiReferralMonth } from "./services/ordinaryReferralPolicy";
const policyStart = "2026-01-01T00:00:00.000Z", at = new Date("2026-01-31T15:59:59.000Z");
function fixture(opts: { cap?: unknown; points?: unknown; missingColumn?: boolean; off?: boolean; legacyBinding?: boolean; provider?: boolean } = {}) {
  b.qualified = false; b.capture.mockReset(); b.capture.mockResolvedValue({ state: "OFF" });
  const flags: Record<string, unknown> = { pointsEnabled: true, agentRewardsSchemaVersion: 1, agentRewardFinancialStageApproved: true, agentRewardBusinessBridgeApproved: true };
  if (opts.off) flags.pointsEnabled = false;
  const member = { enableReferral: true, pointsPerShipment: opts.points ?? 10, maxMonthlyReferralPoints: opts.cap ?? 0 };
  const draft = { ...defaultRewardConfig(), policyStartsAt: policyStart };
  let state = { rewards: [] as any[], events: [] as any[], wallets: [{ id: 1, userId: 1, points: "8.99", balance: "88.00" }] as any[], ledgers: [] as any[] };
  const queries: { sql: string; params: unknown[] }[] = [];
  let failOn = "", corrupt = "", tail = Promise.resolve();
  const binding = (customerId: number) => opts.legacyBinding ? null : { version: 1, ownerId: 1, customerId, relationKey: `ordinary_${customerId}`, referredAt: "2026-01-02T00:00:00.000Z", evidenceReference: `ORIGINAL_ORDINARY_REFERRAL_BINDING:ordinary_${customerId}`, newCustomer: true, policyStartsAt: policyStart, policyRevision: 1, originalOrdinaryEarningApproved: true };
  const shipment = (id = 11): any => ({ id, userId: id + 100, revision: 1, totalCost: 1000, pointsUsed: 0, pointsDiscount: 0, paymentSurcharge: 0, status: "PENDING", deliveredAt: null, completedAt: null, breakdownJson: { agentRewardFinancialSplit: { version: 1, origin: "ORIGINAL_SERVER_PRICING", mainShippingMoneyCents: 100000, excludedMoneyCents: 0, totalMoneyCents: 100000 } } });
  const payment = (s: any, time: Date) => ({ id: s.id + 200, relatedId: s.id, relatedType: "shipment", userId: s.userId, status: "paid", amount: "1000.00", paymentDate: time, refundAmount: null, paymentGateway: opts.provider ? "ecpay" : null, ecpayTradeNo: opts.provider ? "trade" : null });
  const transact = async <T>(s: any, time: Date, work: (tx: any) => Promise<T>): Promise<T> => {
    const previous = tail; let unlock!: () => void; tail = new Promise<void>(r => { unlock = r; }); await previous;
    const d = structuredClone(state), dialect = new PgDialect();
    const tx = { execute: async (raw: Parameters<PgDialect["sqlToQuery"]>[0]) => {
      const q = dialect.sqlToQuery(raw), text = q.sql, p = q.params; queries.push(q);
      if (failOn && text.includes(failOn)) throw Error("SYNTHETIC_WRITE_FAIL");
      if (text.includes("pg_advisory")) return { rows: [] };
      if (text.includes('SELECT "referrerId"')) return { rows: [{ referrerId: 1 }] };
      if (text.includes("FROM pg_attribute")) return { rows: [{ ordinary_binding_column: !opts.missingColumn }] };
      if (text.includes("FROM public.system_settings")) return { rows: [{ key: "feature_config", value: flags }, { key: "member_config", value: member }, { key: "agent_rewards_draft", value: draft }] };
      if (text.includes("to_regclass")) return { rows: [{ marker: "marker" }] };
      if (text.includes("SELECT version")) return { rows: [{ version: 1 }] };
      if (text.includes('AS snapshot FROM users')) return { rows: [{ snapshot: binding(s.userId) }] };
      if (text.includes('FROM payment_proof_events')) {
        const pay = payment(s, time);
        return { rows: [{ id: s.id + 300, shipmentId: s.id, eventType: "APPROVED", actorUserId: opts.provider ? null : 99, operationKey: opts.provider ? `service:provider_paid:${pay.id}` : "manual_review_original", requestHash: corrupt === "proof" ? null : opts.provider ? proofPayloadHash({ type: "APPROVED", paymentId: pay.id, evidence: { kind: "verified_provider", providerTradeNo: "trade", amount: "1000.00" } }) : pointsHash("manual"), createdAt: time }] };
      }
      if (text.includes("FROM payments")) return { rows: [{ ...payment(s, time), ...(corrupt === "owner" ? { userId: 999 } : {}) }] };
      if (text.includes("COALESCE(SUM")) {
        const start = p[2] as Date, end = p[3] as Date;
        return { rows: [{ used: String(d.rewards.filter(r => ["pending", "credited"].includes(r.status) && r.createdAt >= start && r.createdAt < end).reduce((n, r) => n + Number(r.points), 0)) }] };
      }
      if (text.includes("INSERT INTO referral_rewards")) {
        const r = { id: d.rewards.length + 1, referrerId: p[0], referredId: p[1], rewardType: "shipment", points: p[2], relatedShipmentId: p[3], status: "pending", createdAt: p[4], creditedAt: null }; d.rewards.push(r); return { rows: [r] };
      }
      if (text.includes("SELECT * FROM referral_rewards")) return { rows: d.rewards.filter(r => r.id === p[0] && r.relatedShipmentId === p[1]) };
      if (text.includes("UPDATE referral_rewards")) {
        const credited = text.includes("status='credited'"), id = credited ? p[1] : p[0]; const r = d.rewards.find(r => r.id === id && r.status === "pending");
        if (!r) return { rows: [] }; r.status = credited ? "credited" : "expired"; if (credited) r.creditedAt = p[0]; return { rows: [r] };
      }
      if (text.includes("INSERT INTO shipment_status_events")) {
        const e = { id: d.events.length + 1, shipmentId: p[0], userId: p[1], status: p[2], actorUserId: p[4], action: p[5], dedupeKey: p[6], shipmentRevision: p[7], createdAt: p[8], metadata: JSON.parse(String(p[9])) };
        if (d.events.some(v => v.shipmentId === e.shipmentId && v.dedupeKey === e.dedupeKey)) throw Error("UNIQUE_VIOLATION"); d.events.push(e); return { rows: [e] };
      }
      if (text.includes("FROM shipment_status_events")) {
        if (text.includes("WHERE id=")) return { rows: [{ id: p[0], shipmentId: s.id, userId: s.userId, actorUserId: 99, source: "shipment_completion", action: "CONFIRM_COMPLETE", shipmentRevision: s.revision, createdAt: time }] };
        return { rows: d.events.filter(e => e.shipmentId === p[0] && e.dedupeKey === p[1]) };
      }
      if (text.includes("INSERT INTO wallets")) return { rows: [] };
      if (text.includes("SELECT * FROM wallets")) return { rows: d.wallets.filter(w => w.userId === p[0]) };
      if (text.includes("UPDATE wallets")) {
        const w = d.wallets.find(w => w.id === p[2] && w.userId === p[3] && w.points === p[4] && w.balance === p[5]); if (!w) return { rows: [] }; w.points = p[0]; return { rows: [{ ...w, ...(corrupt === "cash" ? { balance: "0" } : {}) }] };
      }
      if (text.includes("INSERT INTO transactions")) {
        const l = { id: d.ledgers.length + 1, walletId: p[0], type: "POINTS_EARN", amount: 0, pointsChange: p[1], relatedType: "ordinary_referral", relatedId: p[2], status: "COMPLETED" }; d.ledgers.push(l); return { rows: [{ ...l, ...(corrupt === "ledger" ? { pointsChange: 0 } : {}) }] };
      }
      throw Error(`UNMODELED_FAKE_PG_SQL:${text}`);
    } };
    try { const result = await work(tx); if (failOn === "COMMIT") throw Error("SYNTHETIC_COMMIT_FAIL"); state = d; return result; } finally { unlock(); }
  };
  const capture = (s = shipment(), time = at) => transact(s, time, tx => captureShipmentReferralRewardPayment(tx, s, { paymentId: s.id + 200, proofEventId: s.id + 300, occurredAt: time, actorId: opts.provider ? null : 99, originalReceipt: "CONFIRMED" }));
  const release = (s = shipment()) => { const completed = { ...s, revision: 2, status: "DELIVERED", completedAt: at, deliveredAt: at }; return transact(completed, at, tx => releaseShipmentOrdinaryReferralReward(tx, completed, { completionEventId: 700, actorId: 99, at })); };
  const expire = (s = shipment(), kind = "payment_refund") => transact(s, at, tx => expireShipmentOrdinaryReferralReward(tx, s, { evidenceReference: `CONFIRMED:${kind}:original`, at, actorId: null }));
  return { capture, release, expire, shipment, state: () => structuredClone(state), queries, flags, member, fail: (v: string) => { failOn = v; }, corrupt: (v: string) => { corrupt = v; } };
}
describe("ordinary referral parent TX: parameterized fake PostgreSQL, zero network/DB/provider", () => {
  it("only captures pending, no wallet/ledger, fixed receipt replays after OFF and changed amount", async () => {
    const f = fixture(); expect(await f.capture()).toMatchObject({ state: "CAPTURED_PENDING", decision: { branch: "ORDINARY_CONSUME_ONLY", points: 10 } });
    expect(f.state().wallets[0].points).toBe("8.99"); expect(f.state().ledgers).toEqual([]);
    f.flags.pointsEnabled = false; f.member.pointsPerShipment = 80;
    expect(await f.capture()).toMatchObject({ state: "REPLAYED" }); expect(f.state().rewards).toHaveLength(1);
  });
  it.each([{ missingColumn: true }, { off: true }, { legacyBinding: true }, { points: 0 }])("%j fails closed with permanent NONE and never backfills", async options => {
    const f = fixture(options); expect(await f.capture()).toMatchObject({ decision: { branch: "NONE" } }); f.flags.pointsEnabled = true;
    expect(await f.capture()).toMatchObject({ state: "REPLAYED" }); expect(f.state().rewards).toEqual([]);
  });
  it.each(["proof", "owner"])("bad %s cannot grant ordinary fallback or receipt", async corrupt => {
    const f = fixture(); f.corrupt(corrupt); await expect(f.capture()).rejects.toThrow(); expect(f.state().rewards).toEqual([]); expect(f.state().events).toEqual([]);
  });
  it("B qualified OFF or B zero owns branch without ordinary fallback", async () => {
    for (const result of [{ state: "OFF" }, { state: "CAPTURED_PENDING", source: { id: "B0", issuedPointQty: 0 } }]) {
      const f = fixture(); b.qualified = true; b.capture.mockResolvedValue(result);
      expect(await f.capture()).toMatchObject({ decision: { branch: "B", points: 0 } }); expect(f.state().rewards).toEqual([]); expect(b.capture).toHaveBeenCalledTimes(1);
    }
  });
  it("provider system identity uses exact canonical original proof hash", async () => {
    const f = fixture({ provider: true }); expect(await f.capture()).toMatchObject({ decision: { branch: "ORDINARY_CONSUME_ONLY" } });
  });
  it("owner cap across customers is reserved pending + credited under owner advisory lock", async () => {
    const f = fixture({ cap: 15 }); await Promise.all([f.capture(f.shipment(11)), f.capture(f.shipment(12))]);
    expect(f.state().rewards.map(r => r.points)).toEqual(["10", "5"]); await f.release(f.shipment(11)); await f.capture(f.shipment(13));
    expect(f.state().rewards).toHaveLength(2); expect(f.queries.find(q => q.sql.includes("COALESCE(SUM"))?.sql).toContain("r.status IN ('pending','credited')");
    expect(f.queries.find(q => q.sql.includes("pg_advisory"))?.sql).toContain("170725,1");
  });
  it("cap 0 unlimited differs from positive fraction floor0; Taipei month uses half-open bounds", async () => {
    expect(reserveOrdinaryPoints(10, { enabled: false, points: 0 }, 999)).toBe(10); const f = fixture({ cap: "0.99" }); await f.capture(); expect(f.state().rewards).toEqual([]);
    expect(taipeiReferralMonth(at)).toEqual({ start: new Date("2025-12-31T16:00:00.000Z"), end: new Date("2026-01-31T16:00:00.000Z") });
    const g = fixture({ cap: 10 }); await g.capture(); await g.capture(g.shipment(12), new Date("2026-01-31T16:00:00.000Z")); expect(g.state().rewards).toHaveLength(2);
  });
  it("true completion releases once in same TX preserving 8.99 residue and cash; OFF maintenance stays on", async () => {
    const f = fixture(); await f.capture(); f.flags.pointsEnabled = false; expect(await f.release()).toMatchObject({ state: "RELEASED", points: 10 }); expect(await f.release()).toMatchObject({ state: "REPLAYED" });
    expect(f.state().wallets[0]).toMatchObject({ points: "18.990000000000", balance: "88.00" }); expect(f.state().ledgers).toHaveLength(1); expect(f.state().rewards[0].status).toBe("credited");
  });
  it.each(["UPDATE wallets", "INSERT INTO transactions", "UPDATE referral_rewards", "INSERT INTO shipment_status_events", "COMMIT"])("failure %s rolls back wallet + ledger + credited + release event", async failure => {
    const f = fixture(); await f.capture(); const before = f.state(); f.fail(failure); await expect(f.release()).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it.each(["cash", "ledger"])("wrong %s readback rolls back all release writes", async corrupt => {
    const f = fixture(); await f.capture(); const before = f.state(); f.corrupt(corrupt); await expect(f.release()).rejects.toThrow(); expect(f.state()).toEqual(before);
  });
  it.each(["payment_refund_full", "payment_refund_partial", "shipment_cancel"])("%s expires pending with OFF, frees cap, cannot recapture same order", async kind => {
    const f = fixture({ cap: 10 }); await f.capture(); f.flags.pointsEnabled = false; expect(await f.expire(undefined, kind)).toMatchObject({ state: "EXPIRED" }); expect(await f.expire(undefined, kind)).toMatchObject({ state: "REPLAYED" });
    f.flags.pointsEnabled = true; await f.capture(f.shipment(12)); expect(f.state().rewards.map(r => r.status)).toEqual(["expired", "pending"]); expect(await f.capture()).toMatchObject({ state: "REPLAYED" }); expect(f.state().ledgers).toEqual([]);
  });
  it("ordinary policy uses only actual flat points/cap; signup and commissionBps cannot become defaults", () => {
    const flags = { pointsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardBusinessBridgeApproved: true, agentRewardsSchemaVersion: 1 };
    const p = ordinaryReferralPolicy({ enableReferral: true, pointsPerShipment: "9.99", maxMonthlyReferralPoints: "0.99", monthlyMaxPoints: 99, referrerPoints: 100 }, flags, { ...defaultRewardConfig(), policyStartsAt: policyStart, commissionBps: 800 }, true);
    expect(p).toMatchObject({ ready: true, points: 9, cap: { enabled: true, points: 0 } });
    expect(ordinaryReferralPolicy({ enableReferral: true, pointsPerShipment: "-0.2" }, flags, { ...defaultRewardConfig(), policyStartsAt: policyStart }, true).ready).toBe(false);
  });
  it("public ordinary config preserves unknown null versus explicitly stored zero without touching legacy display math", () => {
    for (const value of [undefined, null, "bad", "-0.2", NaN, Infinity]) expect(ordinaryConfiguredPoints(value)).toBeNull();
    for (const value of [0, "0", "0.00"]) expect(ordinaryConfiguredPoints(value)).toBe(0);
    expect(ordinaryConfiguredPoints("9.99")).toBe(9);
    expect(ordinaryReferralPolicy({}, {}, {}, false)).toMatchObject({ configuredPoints: null, configuredCap: null, ready: false });
  });
});
