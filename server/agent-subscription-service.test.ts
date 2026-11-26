import { describe, it, expect } from "vitest";
import { TRPCError } from "@trpc/server";
import { defaultAgentConfig, type AgentPurchase, type AgentPeriod, type AgentConfigVersion } from "../shared/agentSubscription";
import { createAgentSubscriptionService, type AgentSubscriptionStore, type AgentSubscriptionTransaction, type AgentActor, type StoredAgentReceipt } from "./services/agentSubscription";
import type { AgentStage } from "./services/agentSubscriptionRules";
const member: AgentActor = { id: 1, role: "MEMBER" }, other: AgentActor = { id: 2, role: "MEMBER" }, admin: AgentActor = { id: 99, role: "ADMIN" };
function fixture(open = true) {
  const config = defaultAgentConfig(); config.revision = 1; config.config.enabled = open; config.config.plans.YEARLY.enabled = open; config.config.termsVersion = "v1";
  let state = { config, purchases: [] as AgentPurchase[], periods: [] as Array<AgentPeriod & { userId: number }>, receipts: {} as Record<string, StoredAgentReceipt>, events: [] as Array<Record<string, unknown>> };
  const stage: AgentStage = { subscriptionsEnabled: open, financialStageApproved: open, schemaDeclaredVersion: open ? 1 : 0 };
  let ready = open, failWrites = false, tableReads = 0, inactive = false;
  const store: AgentSubscriptionStore = {
    async transaction<T>(work: (tx: AgentSubscriptionTransaction) => Promise<T>): Promise<T> {
      const draft = structuredClone(state);
      const key = (a: AgentActor, kind: string, k: string) => `${a.id}:${a.role}:${kind}:${k}`;
      function touch() { tableReads++; if (!ready) throw new Error("MISSING_SYNTHETIC_TABLE"); }
      const tx: AgentSubscriptionTransaction = {
        async authenticate(a) { if (inactive || a.role === "ADMIN" && a.id !== 99) throw new TRPCError({ code: "FORBIDDEN" }); },
        async readStage() { return structuredClone(stage); }, async readConfig() { return structuredClone(draft.config); },
        async writeConfig(c) { if (failWrites) throw new Error("SYNTHETIC_WRITE_FAILURE"); draft.config = structuredClone(c); },
        async schemaReady() { return ready; },
        async readReceipt(a, kind, k) { if (kind !== "CONFIG") touch(); return draft.receipts[key(a, kind, k)] ?? null; },
        async saveReceipt(a, kind, k, r) { if (failWrites) throw new Error("SYNTHETIC_RECEIPT_FAILURE"); draft.receipts[key(a, kind, k)] = structuredClone(r); },
        async listPeriods(id) { touch(); return draft.periods.filter(p => p.userId === id).map(({ userId: _, ...p }) => p); },
        async getPurchase(id) { touch(); return structuredClone(draft.purchases.find(p => p.id === id) ?? null); },
        async listPurchases(id, input) { touch(); return draft.purchases.filter(p => (id === null || p.userId === id) && (!input.beforeId || p.id < input.beforeId) && (!input.status || p.status === input.status)).sort((a, b) => b.id - a.id).slice(0, input.limit).map(p => structuredClone(p)); },
        async insertPurchase(userId, snapshot, now) { touch(); const p: AgentPurchase = { id: draft.purchases.length + 1, userId, snapshot: structuredClone(snapshot), revision: 0, status: "AWAITING_PROOF", createdAt: now, submittedAt: null, reviewedAt: null, proofEventId: null, customerReason: null, period: null }; draft.purchases.push(p); return structuredClone(p); },
        async savePurchase(p, revision) { const idx = draft.purchases.findIndex(x => x.id === p.id && x.revision === revision); if (idx < 0) throw new Error("REVISION"); draft.purchases[idx] = structuredClone(p); return p; },
        async assertPaymentProof(url) { if (!url.startsWith("https://res.cloudinary.com/synthetic/image/upload/")) throw new Error("SYNTHETIC_PROOF_INVALID"); },
        async getCurrentProof(p) { const e = p.proofEventId === null ? undefined : draft.events[p.proofEventId - 1]; if (!e || e.kind !== "SUBMITTED" || e.purchaseId !== p.id || (e.actor as AgentActor).id !== p.userId) return null; return { purchaseId: p.id, ownerId: p.userId, purchaseRevision: p.revision, proofEventId: p.proofEventId!, submittedAt: String(e.now), proofRef: (e.detail as { proofRef: { kind: "PAYMENT_IMAGE"; url: string } }).proofRef }; },
        async appendEvent(p, a, kind, k, detail, now) { draft.events.push({ purchaseId: p.id, actor: a, kind, key: k, detail, now }); return draft.events.length; },
        async insertPeriod(p, userId) { if (draft.periods.some(x => x.purchaseId === p.purchaseId)) throw new Error("DOUBLE_GRANT"); draft.periods.push({ ...p, userId }); },
      };
      const value = await work(tx); if (failWrites) throw new Error("SYNTHETIC_COMMIT_FAILURE"); state = draft; return value;
    },
  };
  let date = new Date("2026-01-31T04:00:00.000Z");
  const service = createAgentSubscriptionService(store, () => date);
  return { service, stage, state: () => state, setReady(v: boolean) { ready = v; }, setFail(v: boolean) { failWrites = v; }, setInactive() { inactive = true; }, reads: () => tableReads, time(v: string) { date = new Date(v); } };
}
const create = (key = "synthetic-create-01") => ({ operationKey: key, expectedRevision: 1, planCode: "YEARLY" as const, expectedMoneyCents: 360000, acceptedTermsVersion: "v1" });
const proof = (id = 1, key = "synthetic-proof-01", revision = 0) => ({ operationKey: key, purchaseId: id, expectedRevision: revision, proofRef: { kind: "PAYMENT_IMAGE" as const, url: "https://res.cloudinary.com/synthetic/image/upload/proof.jpg" } });
const review = (key = "synthetic-review-01") => ({ operationKey: key, purchaseId: 1, expectedRevision: 1, expectedProofEventId: 1, decision: "APPROVE" as const, receivedMoneyCents: 360000, bankReference: "SYNTHETIC-BANK-01" });

describe("subscription transactional service synthetic only", () => {
  it("disabled reads do not touch new tables and never fake balances or orders", async () => {
    const f = fixture(false); const plans = await f.service.getPlans(member); expect(plans.plans).toEqual([]);
    expect((await f.service.getMyStatus(member)).rewardPoints.availablePoints).toBeNull();
    expect((await f.service.getMyPurchases(member)).purchases).toBeNull();
    expect((await f.service.getOperationReceipt(member, { operationKey: "unknown-operation-01", kind: "PURCHASE" })).state).toBe("UNKNOWN");
    expect(f.reads()).toBe(0); await expect(f.service.createPurchase(member, create())).rejects.toThrow(); expect(f.state().purchases).toEqual([]);
  });
  it("missing schema and unapproved financial stage fail closed", async () => {
    const f = fixture(); f.setReady(false); expect((await f.service.getPlans(member)).plans).toEqual([]);
    await expect(f.service.createPurchase(member, create())).rejects.toThrow(); expect(f.state().purchases).toEqual([]);
    f.setReady(true); f.stage.financialStageApproved = false; await expect(f.service.createPurchase(member, create())).rejects.toThrow();
  });
  it("saves disabled admin draft without schema but cannot enable stage or bypass role", async () => {
    const f = fixture(false), v = defaultAgentConfig();
    const input = { operationKey: "synthetic-config-01", expectedRevision: 1, config: { ...v.config, termsVersion: "v2" } };
    await expect(f.service.adminSaveConfig(member, input)).rejects.toThrow();
    const saved = await f.service.adminSaveConfig(admin, input); expect(saved.result.revision).toBe(2); expect(f.reads()).toBe(0);
    expect(await f.service.adminSaveConfig(admin, input)).toEqual(saved);
    await expect(f.service.adminSaveConfig(admin, { ...input, operationKey: "synthetic-config-02", expectedRevision: 2, config: { ...input.config, enabled: true } })).rejects.toThrow();
    expect(f.stage.subscriptionsEnabled).toBe(false);
  });
  it("stores exact version and terms; same payload replays once, changed payload conflicts", async () => {
    const f = fixture(), input = create(); const first = await f.service.createPurchase(member, input);
    expect(first.result.snapshot.configRevision).toBe(1); expect(first.result.snapshot.moneyCents).toBe(360000);
    expect(await f.service.createPurchase(member, input)).toEqual(first); expect(f.state().purchases).toHaveLength(1);
    await expect(f.service.createPurchase(member, { ...input, expectedMoneyCents: 8800 })).rejects.toThrow();
    await expect(f.service.createPurchase(member, { ...create("synthetic-create-02"), expectedRevision: 0 })).rejects.toThrow();
    await expect(f.service.createPurchase(member, { ...create("synthetic-create-03"), acceptedTermsVersion: "old" })).rejects.toThrow();
    const config = structuredClone(f.state().config.config); config.plans.YEARLY.moneyCents = 400000;
    await expect(f.service.adminSaveConfig(admin, { operationKey: "synthetic-config-01", expectedRevision: 1, config })).rejects.toThrow();
    config.termsVersion = "v2"; await f.service.adminSaveConfig(admin, { operationKey: "synthetic-config-01", expectedRevision: 1, config });
    expect(f.state().purchases[0].snapshot.moneyCents).toBe(360000); expect(f.state().purchases[0].snapshot.termsVersion).toBe("v1");
  });
  it("requires a real submitted proof event and cannot grant to unknown/unapproved", async () => {
    const f = fixture(); await f.service.createPurchase(member, create());
    await expect(f.service.adminReviewPurchase(admin, review())).rejects.toThrow();
    await expect(f.service.submitProof(other, proof())).rejects.toThrow();
    await expect(f.service.submitProof(admin, proof())).rejects.toThrow();
    await expect(f.service.submitProof(member, { ...proof(), proofRef: { kind: "PAYMENT_IMAGE", url: "https://untrusted.invalid/proof" } })).rejects.toThrow();
    await f.service.submitProof(member, proof()); expect(f.state().events).toHaveLength(1);
    expect((await f.service.getMyStatus(member)).state).toBe("INACTIVE");
    await expect(f.service.getOperationReceipt(member, { kind: "REVIEW", operationKey: "unknown-review-01" })).rejects.toThrow();
  });
  it("rejects unauthorized review, partial bank payment and stale proof/revision", async () => {
    const f = fixture(); await f.service.createPurchase(member, create()); await f.service.submitProof(member, proof());
    await expect(f.service.adminReviewPurchase(member, review())).rejects.toThrow();
    await expect(f.service.adminReviewPurchase({ id: 2, role: "ADMIN" }, review())).rejects.toThrow();
    await expect(f.service.adminReviewPurchase(admin, { ...review(), receivedMoneyCents: 359999 })).rejects.toThrow();
    await expect(f.service.adminReviewPurchase(admin, { ...review(), expectedRevision: 0 })).rejects.toThrow();
    await expect(f.service.adminReviewPurchase(admin, { ...review(), expectedProofEventId: 2 })).rejects.toThrow();
    expect(f.state().periods).toEqual([]);
  });
  it("approves once, records same transaction snapshot, and returns original receipt after mutation", async () => {
    const f = fixture(); const created = await f.service.createPurchase(member, create()); await f.service.submitProof(member, proof());
    const approved = await f.service.adminReviewPurchase(admin, review()); expect(approved.result.status).toBe("APPROVED");
    expect(approved.result.period?.endAt).toBe("2027-01-31T04:00:00.000Z");
    expect((await f.service.getMyStatus(member)).state).toBe("ACTIVE"); expect((await f.service.getMyStatus(member)).capabilities.canWithdraw).toBe(false);
    expect(await f.service.adminReviewPurchase(admin, review())).toEqual(approved); expect(f.state().periods).toHaveLength(1);
    await expect(f.service.adminReviewPurchase(admin, review("synthetic-review-02"))).rejects.toThrow();
    expect((await f.service.getOperationReceipt(member, { kind: "PURCHASE", operationKey: create().operationKey })).state).toBe("CONFIRMED");
    expect(await f.service.createPurchase(member, create())).toEqual(created); expect(created.result.status).toBe("AWAITING_PROOF");
    expect((f.state().events[1].detail as Record<string, unknown>).priceSnapshot).toEqual(created.result.snapshot);
    f.stage.subscriptionsEnabled = false; expect((await f.service.getMyStatus(member)).state).toBe("ACTIVE");
    f.time(approved.result.period!.endAt); expect((await f.service.getMyStatus(member)).state).toBe("EXPIRED");
  });
  it("rejection never grants, resubmission needs new revision and proof event", async () => {
    const f = fixture(); await f.service.createPurchase(member, create()); await f.service.submitProof(member, proof());
    await f.service.adminReviewPurchase(admin, { ...review(), decision: "REJECT", customerReason: "請補上完整的轉帳交易明細" });
    expect(f.state().periods).toEqual([]); expect((await f.service.getMyStatus(member)).state).toBe("INACTIVE");
    await expect(f.service.submitProof(member, proof(1, "synthetic-proof-02", 1))).rejects.toThrow();
    const next = await f.service.submitProof(member, proof(1, "synthetic-proof-02", 2)); expect(next.result.proofEventId).toBe(3); expect(next.result.status).toBe("SUBMITTED");
  });
  it("receipt or commit failure rolls back purchase/event/period, never confirms fake success", async () => {
    const f = fixture(); f.setFail(true); await expect(f.service.createPurchase(member, create())).rejects.toThrow(); expect(f.state().purchases).toEqual([]);
    f.setFail(false); await f.service.createPurchase(member, create()); await f.service.submitProof(member, proof());
    f.setFail(true); await expect(f.service.adminReviewPurchase(admin, review())).rejects.toThrow(); expect(f.state().periods).toEqual([]); expect(f.state().purchases[0].status).toBe("SUBMITTED");
    f.setFail(false); const unknown = await f.service.getOperationReceipt(admin, { kind: "REVIEW", operationKey: review().operationKey });
    expect(unknown).toMatchObject({ state: "UNKNOWN", retryAllowed: false });
  });
  it("currentProof is admin-only and reads current immutable event, not guessed URL", async () => {
    const f = fixture(); await f.service.createPurchase(member, create()); await f.service.submitProof(member, proof());
    const query = { purchaseId: 1, expectedRevision: 1, expectedProofEventId: 1 };
    await expect(f.service.adminGetCurrentProof(member, query)).rejects.toThrow();
    const current = await f.service.adminGetCurrentProof(admin, query);
    expect(current.ownerId).toBe(1); expect(current.proofRef).toEqual(proof().proofRef);
    await f.service.adminReviewPurchase(admin, { ...review(), decision: "REJECT", customerReason: "補完整明細" });
    await f.service.submitProof(member, proof(1, "synthetic-proof-02", 2));
    await expect(f.service.adminGetCurrentProof(admin, query)).rejects.toThrow();
    const next = await f.service.adminGetCurrentProof(admin, { purchaseId: 1, expectedRevision: 3, expectedProofEventId: 3 });
    expect(next.proofEventId).toBe(3);
    f.state().events[2].actor = other;
    await expect(f.service.adminGetCurrentProof(admin, { purchaseId: 1, expectedRevision: 3, expectedProofEventId: 3 })).rejects.toThrow();
    await expect(f.service.adminReviewPurchase(admin, { ...review("synthetic-review-02"), expectedRevision: 3, expectedProofEventId: 3 })).rejects.toThrow();
    expect(f.state().periods).toEqual([]);
  });
  it("inactive account cannot write or read", async () => {
    const f = fixture(); f.setInactive(); await expect(f.service.getPlans(member)).rejects.toThrow(); await expect(f.service.createPurchase(member, create())).rejects.toThrow();
  });
});
