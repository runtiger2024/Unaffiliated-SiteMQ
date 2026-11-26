import type { AgentPurchase, AgentPeriod, AgentConfigVersion } from "../../shared/agentSubscription";
import { defaultAgentConfig } from "../../shared/agentSubscription";
import type { RewardSource } from "../../shared/agentRewards";
import type { AgentSubscriptionStore, AgentSubscriptionTransaction, AgentActor, StoredAgentReceipt, AgentManagerNotification } from "./agentSubscription";
import type { AgentStage } from "./agentSubscriptionRules";
import { annualPointsFail as fail, annualRequiredPoints, ordinaryIntegerPoints, allocateAnnualPoints, transitionAnnualSource, validateAnnualReservation, projectAnnualMemberPoints, pointsBalanceAfterReturn, type AnnualPointsReservation } from "./annualPoints";
import { pointsBalanceAfterDebit, pointsHash } from "./shipmentPointsMath";

export interface AnnualMemoryState {
  config: AgentConfigVersion; stage: AgentStage; ready: boolean; pointsEnabled: boolean; rewardsKnown: boolean; annualApproved: boolean;
  purchases: AgentPurchase[]; periods: Array<AgentPeriod & { userId: number }>; sources: RewardSource[];
  wallets: Array<{ id: number; userId: number; points: string; balance: string }>;
  receipts: Record<string, StoredAgentReceipt>;
  events: Array<{ id: number; purchaseId: number; userId: number; actor: AgentActor; revision: number; kind: string; detail: Record<string, unknown>; now: string }>;
  journal: Array<{ id: number; walletId: number; purchaseId: number; type: string; pointsChange: number; amount: 0; status: string }>;
  rewardLedger: Array<{ sourceId: string; purchaseId: number; kind: string; points: number }>;
  notifications: AgentManagerNotification[];
}
/** Test-only state, no DB, provider, scheduler or production fallback. Transactions are serialized
 * so Promise.all duplicate approvals/applications exercise the same safety contract as PG. */
export function createAnnualPointsMemoryStore(seed: Partial<AnnualMemoryState> = {}) {
  const config = defaultAgentConfig(); config.revision = 1; config.config.enabled = true; config.config.plans.YEARLY.enabled = true; config.config.termsVersion = "annual-test-v1";
  let state: AnnualMemoryState = { config, stage: { subscriptionsEnabled: true, financialStageApproved: true, schemaDeclaredVersion: 1 }, ready: true,
    pointsEnabled: true, rewardsKnown: true, annualApproved: true, purchases: [], periods: [], sources: [], wallets: [{ id: 1, userId: 1, points: "3600.125", balance: "88.00" }],
    receipts: {}, events: [], journal: [], rewardLedger: [], notifications: [], ...structuredClone(seed) };
  let tail: Promise<unknown> = Promise.resolve();
  let failure: "receipt" | "notification" | "period" | "commit" | null = null;
  const store: AgentSubscriptionStore = {
    async transaction<T>(work: (tx: AgentSubscriptionTransaction) => Promise<T>): Promise<T> {
      const run = tail.then(async () => {
        const d = structuredClone(state), key = (a: AgentActor, kind: string, k: string) => `${a.id}:${a.role}:${kind}:${k}`;
        const userSources = (userId: number) => d.sources.filter(s => s.ownerId === userId);
        const wallet = (userId: number) => d.wallets.find(w => w.userId === userId);
        const spendReady = () => { if (!d.annualApproved || !d.pointsEnabled || !d.rewardsKnown) fail("年費積分金融 stage 未核准"); };
        function sourceTransition(userId: number, p: AgentPurchase, allocations: AnnualPointsReservation["allocations"], action: "RESERVE" | "CONSUME" | "RETURN") {
          for (const a of allocations) { const index = d.sources.findIndex(s => s.id === a.sourceId && s.ownerId === userId); if (index < 0) fail("原來源缺失");
            d.sources[index] = transitionAnnualSource(d.sources[index], a, userId, action);
            d.rewardLedger.push({ sourceId: a.sourceId, purchaseId: p.id, kind: action, points: a.points });
          }
        }
        const tx: AgentSubscriptionTransaction = {
          async authenticate(a) { if (a.role === "ADMIN" && a.id !== 99) fail("會員權限不符"); },
          async readStage() { return d.stage; }, async readConfig() { return d.config; }, async writeConfig(c) { d.config = structuredClone(c); }, async schemaReady() { return d.ready; },
          async readReceipt(a, kind, k) { return d.receipts[key(a, kind, k)] ?? null; }, async saveReceipt(a, kind, k, r) { if (failure === "receipt") fail("synthetic receipt rollback"); d.receipts[key(a, kind, k)] = structuredClone(r); },
          async listPeriods(id) { return d.periods.filter(p => p.userId === id).map(({ userId: _, ...p }) => structuredClone(p)); },
          async hasApprovedPeriod(id) { return d.periods.some(period => { const p = d.purchases.find(p => p.id === period.purchaseId); const { userId: _, ...wire } = period; return p?.userId === id && p.status === "APPROVED" && pointsHash(p.period) === pointsHash(wire) && d.events.some(e => e.purchaseId === p.id && e.kind === "APPROVED" && e.actor.role === "ADMIN"); }); },
          async hasPendingAnnualPurchase(id, excludeId) { return d.purchases.some(p => p.userId === id && p.id !== excludeId && p.snapshot.planCode === "YEARLY" && ["AWAITING_PROOF", "SUBMITTED"].includes(p.status)); },
          async getPurchase(id) { return structuredClone(d.purchases.find(p => p.id === id) ?? null); },
          async listPurchases(id, input) { return d.purchases.filter(p => (id === null || p.userId === id) && (!input.beforeId || p.id < input.beforeId) && (!input.status || p.status === input.status)).sort((a,b) => b.id-a.id).slice(0,input.limit).map(p => structuredClone(p)); },
          async insertPurchase(userId, snapshot, now) { const p: AgentPurchase = { id: Math.max(0, ...d.purchases.map(p => p.id)) + 1, userId, revision: 0, status: "AWAITING_PROOF", snapshot: structuredClone(snapshot), createdAt: now, submittedAt: null, reviewedAt: null, proofEventId: null, customerReason: null, period: null }; d.purchases.push(p); return structuredClone(p); },
          async savePurchase(p, revision) { const i = d.purchases.findIndex(x => x.id === p.id && x.userId === p.userId && x.revision === revision); if (i < 0) fail("revision CAS"); d.purchases[i] = structuredClone(p); return structuredClone(p); },
          async assertPaymentProof(url) { if (!url.startsWith("https://res.cloudinary.com/synthetic/image/upload/")) fail("image required"); },
          async getCurrentProof(p) { const e = d.events.find(e => e.id === p.proofEventId && e.purchaseId === p.id && e.userId === p.userId && e.actor.id === p.userId && e.kind === "SUBMITTED" && e.revision === p.revision - 1); const ref = e?.detail.proofRef as { kind: "PAYMENT_IMAGE"; url: string } | undefined; if (!e || ref?.kind !== "PAYMENT_IMAGE") return null; return { purchaseId: p.id, ownerId: p.userId, purchaseRevision: p.revision, proofEventId: e.id, submittedAt: e.now, proofRef: ref }; },
          async appendEvent(p, actor, kind, _key, detail, now) { const id = d.events.length + 1; d.events.push({ id, purchaseId: p.id, userId: p.userId, actor: structuredClone(actor), revision: p.revision, kind, detail: structuredClone(detail), now }); return id; },
          async insertPeriod(p, userId) { if (failure === "period" || d.periods.some(x => x.purchaseId === p.purchaseId)) fail("synthetic period rollback"); d.periods.push({ ...p, userId }); },
          async enqueueManagerNotification(payload) { d.notifications.push(structuredClone(payload)); if (failure === "notification") fail("synthetic notification rollback"); },
          async annualPointsProjection(userId) { const w = wallet(userId), frozen = d.journal.filter(j => j.walletId === w?.id && j.type === "POINTS_REDEEM" && j.status === "PENDING").reduce((n,j) => n-j.pointsChange, 0); const s = userSources(userId);
            return { balances: projectAnnualMemberPoints(d.pointsEnabled && w ? ordinaryIntegerPoints(w.points) : null, frozen, d.rewardsKnown ? s : null), canSpend: d.annualApproved && d.pointsEnabled && d.rewardsKnown && !s.some(s => s.recoveryDuePointQty || (s.availablePointQty > 0 && s.pointValueMoneyCents !== 100)) }; },
          async reserveAnnualPoints(p) { spendReady(); const points = annualRequiredPoints(p.snapshot.moneyCents), w = wallet(p.userId); const a = allocateAnnualPoints(w ? ordinaryIntegerPoints(w.points) : 0, userSources(p.userId), points); let ledgerId: number | null = null;
            if (a.ordinaryPoints) { if (!w) fail("wallet missing"); w!.points = pointsBalanceAfterDebit(w!.points, `${a.ordinaryPoints}.00`); ledgerId = d.journal.length + 1; d.journal.push({ id: ledgerId, walletId: w!.id, purchaseId: p.id, type: "POINTS_REDEEM", amount: 0, pointsChange: -a.ordinaryPoints, status: "PENDING" }); }
            sourceTransition(p.userId,p,a.allocations,"RESERVE");
            return validateAnnualReservation({ version: 1, purchaseId: p.id, ownerId: p.userId, points, walletId: a.ordinaryPoints ? w!.id : null, ordinaryPoints: a.ordinaryPoints, ordinaryLedgerId: ledgerId, allocations: a.allocations }, p.id,p.userId,points); },
          async settleAnnualPoints(p, decision) { spendReady();
            const e = d.events.find(e => e.id === p.proofEventId && e.purchaseId === p.id && e.actor.id === p.userId && e.userId === p.userId && e.revision === p.revision - 1 && e.kind === "SUBMITTED");
            if (!e || e.detail.paymentMethod !== "POINTS" || pointsHash(e.detail.priceSnapshot) !== pointsHash(p.snapshot) || p.payment?.status !== "RESERVED") fail("genuine points event required");
            const r = validateAnnualReservation(e!.detail.reservation,p.id,p.userId,annualRequiredPoints(p.snapshot.moneyCents)); const w = wallet(p.userId);
            if (decision === "APPROVE" && userSources(p.userId).some(s => s.recoveryDuePointQty)) fail("source recovery hold");
            if (r.ordinaryPoints) { const j = d.journal.find(j => j.id === r.ordinaryLedgerId && j.walletId === r.walletId && j.purchaseId === p.id); if (!w || w.id !== r.walletId || !j || j.status !== "PENDING" || j.pointsChange !== -r.ordinaryPoints || j.amount !== 0) fail("original reserve journal required");
              if (decision === "REJECT") { w!.points = pointsBalanceAfterReturn(w!.points, r.ordinaryPoints); d.journal.push({ id: d.journal.length+1, walletId: w!.id, purchaseId: p.id, type: "POINTS_EARN", amount: 0, pointsChange: r.ordinaryPoints, status: "COMPLETED" }); }
              j!.status = decision === "APPROVE" ? "COMPLETED" : "CANCELLED";
            }
            for (const a of r.allocations) { const ledger = d.rewardLedger.filter(l => l.sourceId === a.sourceId && l.purchaseId === p.id && l.kind === "RESERVE"); if (ledger.length !== 1 || ledger[0].points !== a.points) fail("原始來源 reserve ledger missing"); }
            sourceTransition(p.userId,p,r.allocations,decision === "APPROVE" ? "CONSUME" : "RETURN");
          },
        };
        const result = await work(tx); if (failure === "commit") fail("synthetic commit rollback"); state = d; return result;
      });
      tail = run.catch(() => {}); return run;
    },
  };
  return { store, state: () => state, failAt(value: typeof failure) { failure = value; } };
}
