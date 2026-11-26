import { TRPCError } from "@trpc/server";
import type {
  AgentRewardsStore,
  AgentRewardsTransaction,
  RewardPreference,
  RewardStoredReceipt,
} from "./agentRewards";
import type { AgentPeriod } from "../../shared/agentSubscription";
import * as D from "../../shared/agentRewards";
import { validateRewardSource } from "./agentRewardsStore";
/** Synthetic adapter only. Production uses Postgres; no filesystem persistence claims. */
export function createMemoryAgentRewardsStore() {
  let state = {
    config: D.defaultRewardConfig(),
    stage: {
      enabled: false,
      financialApproved: false,
      schemaVersion: 0,
    } as D.RewardStage,
    ready: false,
    periods: [] as Array<AgentPeriod & { ownerId: number }>,
    sources: [] as D.RewardSource[],
    ledger: [] as D.RewardLedgerEntry[],
    cases: [] as D.WithdrawalCase[],
    preferences: [] as RewardPreference[],
    receipts: {} as Record<string, RewardStoredReceipt>,
    bankReferences: {} as Record<string, string>,
    batches: [] as D.ManualBatchDTO[],
    consumptions: [] as string[],
  };
  let tail: Promise<unknown> = Promise.resolve(),
    failCommit = false,
    failReceipt = false,
    inactive = false;
  const store: AgentRewardsStore = {
    transaction<T>(
      work: (tx: AgentRewardsTransaction) => Promise<T>
    ): Promise<T> {
      const result = tail.then(async () => {
        const d = structuredClone(state);
        const key = (a: D.RewardActor, k: string, v: string) =>
          `${a.id}:${a.role}:${k}:${v}`;
        const tx: AgentRewardsTransaction = {
          async authenticate(a) {
            if (inactive || (a.role === "ADMIN" && a.id !== 99))
              throw new TRPCError({ code: "FORBIDDEN" });
          },
          async stage() {
            return d.stage;
          },
          async schemaReady() {
            return d.ready;
          },
          async config() {
            return d.config;
          },
          async saveConfig(c) {
            d.config = structuredClone(c);
          },
          async periods(owner) {
            return d.periods
              .filter(p => p.ownerId === owner)
              .map(({ ownerId: _, ...p }) => structuredClone(p));
          },
          async sources(owner) {
            return structuredClone(
              d.sources.filter(s => owner === null || s.ownerId === owner)
            );
          },
          async saveSource(s) {
            validateRewardSource(s);
            const idx = d.sources.findIndex(x => x.id === s.id);
            if (idx < 0) {
              if (s.eligibility !== "ELIGIBLE_COMMISSION" || !s.referralBindingEvidence)
                throw new Error("SYNTHETIC_TRUSTED_REFERRAL_REQUIRED");
              if (
                d.sources.some(
                  x =>
                    x.orderKey === s.orderKey ||
                    x.paymentEventId === s.paymentEventId
                )
              )
                throw new Error("SYNTHETIC_DUP_SOURCE");
              d.sources.push(structuredClone(s));
            } else {
              if (d.sources[idx].eligibility !== s.eligibility)
                throw new Error("SYNTHETIC_IMMUTABLE");
              d.sources[idx] = structuredClone(s);
            }
          },
          async appendLedger(e) {
            if (
              d.ledger.some(
                x =>
                  x.sourceId === e.sourceId &&
                  x.kind === e.kind &&
                  x.eventRef === e.eventRef
              )
            )
              throw new Error("SYNTHETIC_DUP_EVENT");
            d.ledger.push(e);
          },
          async cases(owner) {
            return structuredClone(
              d.cases.filter(c => owner === null || c.ownerId === owner)
            );
          },
          async saveCase(c, rev) {
            const idx = d.cases.findIndex(x => x.id === c.id);
            if (rev === null) {
              if (idx >= 0) throw new Error("SYNTHETIC_DUP_CASE");
              d.cases.push(structuredClone(c));
            } else {
              if (
                idx < 0 ||
                d.cases[idx].revision !== rev ||
                c.revision !== rev + 1
              )
                throw new Error("SYNTHETIC_CAS");
              d.cases[idx] = structuredClone(c);
            }
          },
          async preferences() {
            return structuredClone(d.preferences);
          },
          async savePreference(p) {
            d.preferences = [
              ...d.preferences.filter(x => x.ownerId !== p.ownerId),
              structuredClone(p),
            ];
          },
          async receipt(a, k, v) {
            return d.receipts[key(a, k, v)] ?? null;
          },
          async saveReceipt(a, k, v, r) {
            if (failReceipt) throw new Error("SYNTHETIC_RECEIPT_FAILURE");
            d.receipts[key(a, k, v)] = structuredClone(r);
          },
          async reserveBankReference(ref, id) {
            if (
              (d.bankReferences[ref] && d.bankReferences[ref] !== id) ||
              Object.entries(d.bankReferences).some(
                ([k, v]) => v === id && k !== ref
              )
            )
              throw new Error("SYNTHETIC_DUP_BANK_REFERENCE");
            d.bankReferences[ref] = id;
          },
          async reserveShippingConsumption(orderKey) { if (d.consumptions.includes(orderKey)) throw new Error("SYNTHETIC_DUP_CONSUMPTION_ORDER"); d.consumptions.push(orderKey); },
          async saveBatch(b) {
            d.batches.push(structuredClone(b));
          },
        };
        const value = await work(tx);
        if (failCommit) throw new Error("SYNTHETIC_COMMIT_FAILURE");
        state = d;
        return value;
      });
      tail = result.catch(() => {});
      return result;
    },
  };
  return {
    store,
    state: () => structuredClone(state),
    configure: (fn: (value: typeof state) => void) => {
      fn(state);
    },
    setFailCommit: (v: boolean) => {
      failCommit = v;
    },
    setFailReceipt: (v: boolean) => {
      failReceipt = v;
    },
    setInactive: (v: boolean) => {
      inactive = v;
    },
  };
}
