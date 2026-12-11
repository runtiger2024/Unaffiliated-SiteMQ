import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableName } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { defaultRewardConfig } from "../../shared/agentRewards";
import { createMemoryAgentRewardsStore } from "./agentRewardsMemory";
import { cashShipmentFingerprint } from "./cashWalletMath";
const seam = vi.hoisted(() => ({ qualified: false, store: null as any, fact: null as any, selection: null as any, freight: null as any, protection: vi.fn(), claim: vi.fn() }));
// ONLY composition adapters are mocked. Original ledger reader and both evidence validators are real.
vi.mock("./cashWallet", async () => await import("./cashWalletFunding"));
vi.mock("./rewardReferralBinding", () => ({ readQualifiedRewardReferralBinding: async () => seam.qualified ? {
  ownerId: 1, customerId: 8, relationKey: "original_binding", referredAt: "2026-01-10T00:00:00.000Z", newCustomer: true,
  evidenceReference: "ORIGINAL_REFERRAL_BINDING:synthetic", eligiblePeriod: { purchaseId: 1, startAt: "2026-01-01T00:00:00.000Z", endAt: "2027-01-01T00:00:00.000Z" },
} : null }));
vi.mock("./agentRewardsStore", async () => ({ ...await vi.importActual("./agentRewardsStore"), createPostgresAgentRewardsStore: () => seam.store }));
vi.mock("./agentRewardsEvents", async () => ({ ...await vi.importActual("./agentRewardsEvents"), createPostgresTrustedAgentRewardEvents: () => ({ payment: async () => ({ ...seam.fact,
  directInvitation: { ownerId: 1, customerId: 8, customerKey: "opaque", customerMask: "customer***", transactionMask: "trade***", relationKey: seam.fact.bindingEvidence.relationKey, bindingEvidence: seam.fact.bindingEvidence } }) }) }));
vi.mock("./transportProtectionCandidateStore", () => ({ protectionCandidateTransaction: async () => ({ readState: async () => ({ selections: [seam.selection] }) }) }));
vi.mock("./transportProtectionCandidate", () => ({ recordProtectionFinancialEvent: (...a: unknown[]) => seam.protection(...a), protectionServiceLine: vi.fn() }));
vi.mock("./transportProtectionFreightSnapshot", () => ({ protectionFreightFromOriginalShipment: () => seam.freight }));
vi.mock("./privateVerificationClaims", () => ({ appendTrustedVerificationClaimFact: (...a: unknown[]) => seam.claim(...a) }));
import { captureFullCashOriginalHooks, readFullCashOriginalHookAuthority, type FullCashOriginalHookPayment } from "./cashFundingHooks";
import { captureShipmentAgentRewardPayment, captureShipmentPrivateClaimPurchase } from "./agentRewardBusinessBridge";
import { captureShipmentReferralRewardPayment } from "./ordinaryReferralRewardBusinessBridge";
import { captureOriginalProtectionPayment } from "./transportProtectionOriginalBridge";
const at = new Date("2026-01-15T00:00:00.000Z"), operationId = "02cda173-6202-4b32-9aa5-a677ca7c9e40", requestHash = "a".repeat(64);
function fixture(options: { b?: boolean; points?: boolean; protection?: boolean; private?: boolean; systemReceipt?: boolean } = {}) {
  seam.qualified = !!options.b;
  const memory = createMemoryAgentRewardsStore(); memory.configure(s => {
    s.ready = true; s.stage = { enabled: true, financialApproved: true, schemaVersion: 1 };
    Object.assign(s.stage, { masterEnabled: true, withdrawalEnabled: true, leaderboardEntryEnabled: true, subscriptionReady: true });
    s.config = { ...defaultRewardConfig(), policyStartsAt: "2026-01-01T00:00:00.000Z", observationMs: 0 };
    s.periods = [{ ownerId: 1, purchaseId: 1, startAt: "2026-01-01T00:00:00.000Z", endAt: "2027-01-01T00:00:00.000Z" }];
  }); seam.store = memory.store;
  const flags = { pointsEnabled: options.points !== false, agentSubscriptionEnabled: true, agentSubscriptionFinancialStageApproved: true, agentSubscriptionSchemaVersion: 1,
    agentRewardsEnabled: true, agentRewardFinancialStageApproved: true, agentRewardsSchemaVersion: 1, agentRewardBusinessBridgeApproved: true, privateVerificationSourceAnchorApproved: options.private !== false };
  const draft = { ...defaultRewardConfig(), policyStartsAt: "2026-01-01T00:00:00.000Z", observationMs: 0 };
  const row: any = { id: 11, userId: 8, shipmentNo: "SYNTH11", revision: 2, status: "PENDING", paymentMethod: "TRANSFER", transactionId: null, paymentProof: null,
    totalCost: 1000, paymentSurcharge: 0, pointsUsed: 0, pointsDiscount: 0, breakdownJson: {
      agentRewardFinancialSplit: { version: 1, origin: "ORIGINAL_SERVER_PRICING", mainShippingMoneyCents: 100000, excludedMoneyCents: 0, totalMoneyCents: 100000 },
      ...(options.protection ? { transportProtectionCandidateSelectionId: "selection_1", packingVerification: { confirmedRevision: 1 } } : {}),
    } };
  const payment: any = { id: 5, userId: 8, relatedType: "shipment", relatedId: 11, paymentMethod: "transfer", merchantTradeNo: "TRANSFER-SYNTH11", amount: "1000.00", status: "paid", paymentDate: at, refundAmount: null };
  const evidence = { version: 1, operationId, requestHash, shipmentId: 11, userId: 8, actorId: 8, walletId: 3, paymentId: 5, feeCents: "100000", cashCents: "100000", transferCents: "0", mode: "CASH_FULL",
    balanceBeforeCents: "200000", balanceAfterCents: "100000", shipmentFingerprint: cashShipmentFingerprint(row), appliedRevision: 2, paidAt: at.toISOString(), appliedAt: at.toISOString() };
  const operation: any = { id: operationId, kind: "SHIPMENT_APPLY", userId: 8, walletId: 3, actorId: 8, shipmentId: 11, paymentId: 5, operationKey: "synthetic_apply_11", requestHash,
    amountCents: 100000n, balanceBeforeCents: 200000n, balanceAfterCents: 100000n, sourceKey: null, reversesOperationId: null, legacyTransactionId: null, evidence,
    result: { operationId, operationKey: "synthetic_apply_11", shipmentId: 11, paymentId: 5, revision: 2, feeCents: "100000", cashAppliedCents: "100000", remainingTransferCents: "0", balanceAfterCents: "100000", mode: "CASH_FULL", paymentState: "PAID", shipmentStatus: "PENDING", paidAt: at.toISOString(), eventId: 20, replayed: false }, createdAt: at };
  const cashEvent: any = { id: 20, shipmentId: 11, userId: 8, actorUserId: 8, action: "SHIPMENT_CASH_PAID", source: "cash_wallet", status: "PENDING", shipmentRevision: 2, dedupeKey: `cash_paid_${operationId}`, createdAt: at, metadata: structuredClone(evidence) };
  let state: any = { events: [cashEvent], operations: [operation], payments: [payment], rewards: [] };
  const input: FullCashOriginalHookPayment = { kind: "CASH_FULL", paymentId: 5, proofEventId: null, occurredAt: at, actorId: null, originalReceipt: "CONFIRMED", cashOperationId: operationId, cashRequestHash: requestHash };
  const queries: string[] = []; let failOn = "";
  seam.freight = { shipmentId: "shipment_11", ownerId: 8, sourceEventId: "packing_1", units: [{ unitId: "A", cashFreightCents: 100000 }] };
  seam.selection = { id: "selection_1", ownerId: 8, shipmentId: "shipment_11", freight: seam.freight };
  const txFor = (d: any): any => ({
    select() { let table = "", condition: any; const chain: any = {
      from(t: any) { table = getTableName(t); return chain; }, where(c: any) { condition = c; return chain; }, orderBy() { return chain; }, for() { return chain; },
      then(resolve: any, reject: any) { let result: any[]; if (table === "payments") result = d.payments; else if (table === "cash_wallet_operations") result = d.operations; else if (table === "shipment_status_events") result = d.events;
        else if (table === "users") result = [{ referrerId: 1 }]; else if (table === "system_settings") { const key = new PgDialect().sqlToQuery(condition).params[0]; result = [{ value: key === "feature_config" ? flags : draft }]; }
        else throw Error(`UNMODELED_SELECT:${table}`); return Promise.resolve(result).then(resolve, reject); },
    }; return chain; },
    async execute(raw: any) { const q = new PgDialect().sqlToQuery(raw), s = q.sql, p = q.params; queries.push(s); if (failOn && s.includes(failOn)) throw Error("SYNTHETIC_HOOK_FAILURE");
      if (s.includes("pg_advisory")) return { rows: [] };
      if (s.includes('SELECT "referrerId"')) return { rows: [{ referrerId: 1 }] };
      if (s.includes("FROM pg_attribute")) return { rows: [{ ordinary_binding_column: true }] };
      if (s.includes("FROM public.system_settings")) return { rows: [{ key: "feature_config", value: flags }, { key: "member_config", value: { enableReferral: true, pointsPerShipment: 10, maxMonthlyReferralPoints: 0 } }, { key: "agent_rewards_draft", value: draft }] };
      if (s.includes("FROM agent_reward_system_receipts") || s.includes("INSERT INTO agent_reward_system_receipts")) return { rows: [] };
      if (s.includes("system_receipts")) return { rows: [{ system_receipts: options.systemReceipt === false ? null : "ready" }] };
      if (s.includes("to_regclass")) return { rows: [{ marker: "ready", sources: "ready", ledger: "ready", facts: "ready", invitations: "ready", spends: "ready", returns: "ready", periods: "ready", anchors: "ready" }] };
      if (s.includes("SELECT version")) return { rows: [{ version: 1 }] };
      if (s.includes('AS snapshot FROM users')) return { rows: [{ snapshot: { version: 1, ownerId: 1, customerId: 8, relationKey: "ordinary_8", referredAt: "2026-01-02T00:00:00.000Z", evidenceReference: "ORIGINAL_ORDINARY_REFERRAL_BINDING:ordinary_8", newCustomer: true, policyStartsAt: "2026-01-01T00:00:00.000Z", policyRevision: 1, originalOrdinaryEarningApproved: true } }] };
      if (s.includes("FROM payments")) return { rows: d.payments };
      if (s.includes("COALESCE(SUM")) return { rows: [{ used: "0" }] };
      if (s.includes("INSERT INTO referral_rewards")) { const r = { id: 1, referrerId: p[0], referredId: p[1], rewardType: "shipment", points: p[2], relatedShipmentId: p[3], status: "pending", createdAt: p[4] }; d.rewards.push(r); return { rows: [r] }; }
      if (s.includes("INSERT INTO shipment_status_events")) { const cash = s.includes("CASH_PRIVATE_PURCHASE_ANCHORED"); const e = cash ? { id: 22, shipmentId: p[0], userId: p[1], source: "private_purchase", action: "CASH_PRIVATE_PURCHASE_ANCHORED", dedupeKey: "private_purchase_cash_v1", shipmentRevision: p[4], createdAt: p[5], metadata: JSON.parse(String(p[6])) } : { id: 21, shipmentId: p[0], userId: p[1], source: "referral_reward", action: p[5], dedupeKey: p[6], shipmentRevision: p[7], createdAt: p[8], metadata: JSON.parse(String(p[9])) }; d.events.push(e); return { rows: [e] }; }
      if (s.includes("FROM shipment_status_events")) { if (s.includes("packing")) return { rows: [{ id: 1 }] }; const key = s.includes("private_purchase_cash_v1") ? "private_purchase_cash_v1" : p[1]; return { rows: d.events.filter((e: any) => e.dedupeKey === key) }; }
      if (s.includes("FROM private_verification_purchase_anchors")) return { rows: [] };
      if (s.includes("FROM private_verification_entities")) return { rows: [{ owner_id: 8, dto: { claimReference: "claim_1", purchaseReference: "shipment_11", ownerId: 8 } }] };
      if (s.includes("SELECT customer_key") || s.includes("SELECT owner_id,customer_id,relation_key")) return { rows: [] };
      if (s.includes("INSERT INTO agent_reward_invitation_links")) return { rows: [{ order_key: p[0] }] };
      if (s.includes("INSERT INTO agent_reward_trusted_events")) { seam.fact = JSON.parse(String(p[5])); return { rows: [{ event_id: p[0] }] }; }
      throw Error(`UNMODELED_SQL:${s}`);
    },
  });
  async function transact(work: (tx: any) => Promise<any>) { const d = structuredClone(state); const result = await work(txFor(d)); state = d; return result; }
  return { row, input, queries, memory, state: () => state, flags, mutate: (work: (s: any) => void) => work(state), fail: (s: string) => { failOn = s; },
    authority: (patch: any = {}) => transact(tx => readFullCashOriginalHookAuthority(tx, row, { ...input, ...patch })),
    capture: () => transact(tx => captureFullCashOriginalHooks(tx, row, 5, operationId, requestHash, at)),
    referral: (patch: any = {}) => transact(tx => captureShipmentReferralRewardPayment(tx, row, { ...input, ...patch })),
    agent: () => transact(tx => captureShipmentAgentRewardPayment(tx, row, input)),
    claim: (provider: any) => transact(tx => captureShipmentPrivateClaimPurchase(tx, row, "case_1", { fingerprint: () => "verified_subject" } as any, provider)),
  };
}
beforeEach(() => { seam.fact = null; seam.protection.mockReset(); seam.protection.mockImplementation(async (_tx, _id, adapter) => ({ state: "CONFIRMED", evidence: await adapter.resolve() })); seam.claim.mockReset(); });
describe("CASH_FULL canonical hooks, synthetic parent TX + real original cash validators; no DB/provider IO", () => {
  it("reads original ledger + paid payment + original event and writes ordinary pending decision + private cash anchor without fake proof", async () => {
    const f = fixture(); expect(await f.capture()).toMatchObject({ referral: { state: "CAPTURED_PENDING", decision: { proofEventId: null, cashOperationId: operationId, points: 10 } }, privatePurchase: { state: "PENDING_AUTHORITATIVE_SOURCE_PROOF" }, protection: { state: "OFF" } });
    expect(f.state().rewards).toHaveLength(1); expect(f.state().events.find((e: any) => e.source === "private_purchase").metadata).toMatchObject({ kind: "CASH_FULL", proofEventId: null, cashOperationId: operationId });
    expect(f.queries.some(s => /payment_proof_events|INSERT INTO private_verification_purchase_anchors|UPDATE wallets|transactions/.test(s))).toBe(false);
    expect(await f.capture()).toMatchObject({ referral: { state: "REPLAYED" } }); expect(f.state().rewards).toHaveLength(1);
  });
  it.each(["ledger_missing", "amount", "balance", "owner", "hash", "event_missing", "event_hash", "event_time", "revision", "paid_time", "refund", "multi_payment", "release"])('tampered %s never produces hook writes, even flags OFF', async field => {
    const f = fixture({ points: false, private: false }); f.mutate(s => { const a=s.operations[0], e=s.events[0], p=s.payments[0];
      if(field==="ledger_missing")s.operations=[];if(field==="amount")a.amountCents=99999n;if(field==="balance")a.balanceAfterCents=1n;if(field==="owner")a.userId=99;if(field==="hash")a.requestHash="b".repeat(64);if(field==="event_missing")s.events=[];if(field==="event_hash")e.metadata.requestHash="b".repeat(64);if(field==="event_time")e.createdAt=new Date(0);if(field==="revision")e.shipmentRevision=3;if(field==="paid_time")p.paymentDate=new Date(0);if(field==="refund")p.refundAmount="0.01";if(field==="multi_payment")s.payments.push({...p,id:6});if(field==="release")s.operations.push({...a,kind:"SHIPMENT_RELEASE",id:"bad",reversesOperationId:a.id});
    }); const before=structuredClone(f.state());await expect(f.capture()).rejects.toThrow();expect(f.state()).toEqual(before);
  });
  it.each([{ cashOperationId: "11111111-1111-4111-8111-111111111111" }, { cashRequestHash: "b".repeat(64) }, { proofEventId: 20 }, { actorId: 99 }, { occurredAt: new Date(0) }])("callback locator %j is never authority", async patch => { const f=fixture();await expect(f.authority(patch)).rejects.toThrow(); });
  it("qualified B uses original reward service with UUID event/evidence, never ordinary fallback", async () => {
    const f=fixture({b:true});const result=await f.capture();expect(result.referral.decision).toMatchObject({branch:"B",proofEventId:null,cashOperationId:operationId});expect(f.state().rewards).toEqual([]);expect(f.memory.state().sources).toHaveLength(1);
    expect(seam.fact.eventId).toBe(`shipment_cash_paid_${operationId}`);expect(seam.fact.evidenceReference).toContain(`cash_wallet_operations:${operationId}`);expect(seam.fact.evidenceReference).not.toContain("payment_proof_events");
  });
  it("B system receipt schema missing propagates; no ordinary fallback", async () => {const f=fixture({b:true,systemReceipt:false});await expect(f.capture()).rejects.toThrow("REWARD_SYSTEM_RECEIPT_SCHEMA_REQUIRED");expect(f.state().rewards).toEqual([]);expect(f.state().events).toHaveLength(1);});
  it("protection preserves frozen units and uses operation UUID source",async()=>{const f=fixture({protection:true});const r=await f.capture();expect(r.protection.evidence).toMatchObject({sourceEventId:`protection_freight_cash_${operationId}`,paymentEventId:`protection_freight_cash_${operationId}`,units:[{unitId:"A",cashCents:100000}],serviceFeeCents:0});});
  it("unselected protection still OFF without accessing cash/new schemas",async()=>{const tx={execute:()=>{throw Error("NO_SCHEMA_IO");}};expect(await captureOriginalProtectionPayment(tx as any,{breakdownJson:{}} as any,5,fixture().input)).toEqual({state:"OFF"});});
  it.each(["INSERT INTO referral_rewards", "INSERT INTO shipment_status_events", "CASH_PRIVATE_PURCHASE_ANCHORED"])('hook failure %s propagates and discards staged parent writes',async failure=>{const f=fixture();f.fail(failure);await expect(f.capture()).rejects.toThrow("SYNTHETIC_HOOK_FAILURE");expect(f.state().events).toHaveLength(1);expect(f.state().rewards).toEqual([]);});
  it("protection failure does not get swallowed after referral/private writes",async()=>{const f=fixture({protection:true});seam.protection.mockRejectedValue(Error("PROTECTION_HOOK_FAILURE"));await expect(f.capture()).rejects.toThrow("PROTECTION_HOOK_FAILURE");expect(f.state().events).toHaveLength(1);expect(f.state().rewards).toEqual([]);});
  it("private source proof requires real cash locator AND provider-attested matching subjects",async()=>{const f=fixture();await f.capture();const provider={resolve:vi.fn(async(_tx,b)=>({...b,claimant:{country:"TW",identityNumber:"SYNTH12345",fullName:"Synthetic"},purchaser:{country:"TW",identityNumber:"SYNTH12345",fullName:"Synthetic"},verifiedSubjectKey:"verified_subject",verifiedAt:at.toISOString(),termsVersion:"v1",evidenceReference:"CONFIRMED:synthetic_subject_registry"}))};expect(await f.claim(provider)).toEqual({state:"SOURCE_PROOF_CAPTURED"});expect(provider.resolve.mock.calls[0][1]).toMatchObject({kind:"CASH_FULL",proofEventId:null,cashOperationId:operationId,cashRequestHash:requestHash});expect(seam.claim).toHaveBeenCalledTimes(1);});
  it("private identity provider cannot substitute integer proof or cash operation",async()=>{const f=fixture();await f.capture();await expect(f.claim({resolve:async(_tx:any,b:any)=>({...b,kind:"ORIGINAL_TRANSFER",proofEventId:20,claimant:{country:"TW",identityNumber:"SYNTH12345",fullName:"Synthetic"},purchaser:{country:"TW",identityNumber:"SYNTH12345",fullName:"Synthetic"},verifiedSubjectKey:"verified_subject",verifiedAt:at.toISOString(),evidenceReference:"CONFIRMED:synthetic"})})).rejects.toThrow("PRIVATE_AUTHORITATIVE_SUBJECT_MISMATCH");expect(seam.claim).not.toHaveBeenCalled();});
  it("CASH_FULL referral replay still re-reads original funding rather than trusting old decision",async()=>{const f=fixture();await f.capture();f.mutate(s=>s.events[0].metadata.requestHash="b".repeat(64));await expect(f.referral()).rejects.toThrow();expect(f.state().rewards).toHaveLength(1);});
});
