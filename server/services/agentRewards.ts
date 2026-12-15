import { TRPCError } from "@trpc/server";
import { createHash, randomUUID } from "node:crypto";
import * as D from "../../shared/agentRewards";
import type { AgentPeriod } from "../../shared/agentSubscription";
import { agentPeriodState } from "./agentSubscriptionRules";
import { qualifiedReferralPayment } from "./rewardReferralEligibility";
export interface RewardPreference {
  ownerId: number;
  optedIn: boolean;
  nickname: string;
  agentKey: string;
}
export interface RewardStoredReceipt {
  hash: string;
  result: unknown;
}
export interface AgentRewardsTransaction {
  authenticate(actor: D.RewardActor): Promise<void>;
  stage(): Promise<D.RewardStage & { masterEnabled?: boolean; withdrawalEnabled?: boolean; leaderboardEntryEnabled?: boolean; subscriptionReady?: boolean }>;
  schemaReady(): Promise<boolean>;
  config(): Promise<D.RewardConfig>;
  saveConfig(config: D.RewardConfig): Promise<void>;
  periods(ownerId: number): Promise<AgentPeriod[]>;
  sources(ownerId: number | null): Promise<D.RewardSource[]>;
  saveSource(source: D.RewardSource): Promise<void>;
  appendLedger(entry: D.RewardLedgerEntry): Promise<void>;
  cases(ownerId: number | null): Promise<D.WithdrawalCase[]>;
  saveCase(
    value: D.WithdrawalCase,
    expectedRevision: number | null
  ): Promise<void>;
  preferences(): Promise<RewardPreference[]>;
  savePreference(value: RewardPreference): Promise<void>;
  receipt(
    actor: D.RewardActor,
    kind: D.RewardOperationKind,
    key: string
  ): Promise<RewardStoredReceipt | null>;
  saveReceipt(
    actor: D.RewardActor,
    kind: D.RewardOperationKind,
    key: string,
    value: RewardStoredReceipt
  ): Promise<void>;
  reserveBankReference(
    reference: string,
    caseId: string,
    artifactId: string
  ): Promise<void>;
  reserveShippingConsumption(orderKey: string, ownerId: number, pointQty: number): Promise<void>;
  saveBatch(
    batch: D.ManualBatchDTO,
    actorId: number,
    at: string
  ): Promise<void>;
}
export interface AgentRewardsStore {
  transaction<T>(work: (tx: AgentRewardsTransaction) => Promise<T>): Promise<T>;
}
export interface AgentRewardsDependencies {
  events?: D.TrustedRewardEvents;
  safety?: D.RewardSafetyProvider;
  bankArtifacts?: D.ManualBankArtifactProvider;
  clock?: () => Date;
}
function error(
  message: string,
  code:
    | "PRECONDITION_FAILED"
    | "CONFLICT"
    | "FORBIDDEN"
    | "NOT_FOUND" = "PRECONDITION_FAILED"
): never {
  throw new TRPCError({ code, message });
}
function exact(v: number): number {
  if (!Number.isSafeInteger(v) || v < 0) error("金融單位必須為安全非負整數");
  return v;
}
function sum(values: number[]): number {
  return exact(values.reduce((s, v) => s + exact(v), 0));
}
function multiply(a: number, b: number): number {
  const v = BigInt(exact(a)) * BigInt(exact(b));
  if (v > BigInt(Number.MAX_SAFE_INTEGER)) error("金融金額超出安全範圍");
  return Number(v);
}
function points(cents: number, bps: number, unit: number): number {
  exact(cents);
  exact(bps);
  exact(unit);
  if (!unit || bps > 10000) error("回饋配置無效");
  return Number((BigInt(cents) * BigInt(bps)) / (BigInt(10000) * BigInt(unit)));
}
function date(v: string): number {
  if (!/^\d{4}-\d\d-\d\dT/.test(v)) error("缺可信UTC事件時間");
  const n = Date.parse(v);
  if (!Number.isFinite(n)) error("缺可信事件時間");
  return n;
}
function hash(v: unknown): string {
  const canonical = (x: unknown): unknown =>
    Array.isArray(x)
      ? x.map(canonical)
      : x && typeof x === "object"
        ? Object.fromEntries(
            Object.entries(x)
              .filter(([, y]) => y !== undefined)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, y]) => [k, canonical(y)])
          )
        : x;
  return createHash("sha256")
    .update(JSON.stringify(canonical(v)))
    .digest("hex");
}
function actorCheck(a: D.RewardActor, admin: boolean) {
  if (
    !Number.isSafeInteger(a.id) ||
    a.id < 1 ||
    !["MEMBER", "ADMIN"].includes(a.role) ||
    (admin && a.role !== "ADMIN")
  )
    error("沒有金融管理權限", "FORBIDDEN");
}
export function rankBounds(
  period: D.RankPeriod,
  year: number,
  index: number
): { startAt: string; endAt: string } {
  D.leaderboardInput.parse({ period, year, index });
  const month =
    period === "MONTHLY"
      ? index - 1
      : period === "QUARTERLY"
        ? (index - 1) * 3
        : 0;
  const duration = period === "MONTHLY" ? 1 : period === "QUARTERLY" ? 3 : 12;
  return {
    startAt: new Date(Date.UTC(year, month, 1) - 28800000).toISOString(),
    endAt: new Date(
      Date.UTC(year, month + duration, 1) - 28800000
    ).toISOString(),
  };
}
export function withdrawalDTO(c: D.WithdrawalCase): D.WithdrawalCaseDTO {
  return {
    id: c.id,
    revision: c.revision,
    pointQty: c.pointQty,
    grossMoneyCents: c.grossMoneyCents,
    withholdingMoneyCents: c.safety.tax.withholdingMoneyCents,
    otherDeductionMoneyCents: c.safety.tax.otherDeductionMoneyCents,
    netMoneyCents: c.safety.tax.netMoneyCents,
    bankAccountMask: c.safety.bank.bankAccountMask,
    status: c.status,
    reason: c.reason,
    createdAt: c.createdAt,
    reviewedAt: c.reviewedAt,
    bankReference: c.bankReference,
    batchId: c.batchId,
  };
}
function safetyCheck(
  s: D.WithdrawalSafetySnapshot,
  ownerId: number,
  gross: number,
  at: string
) {
  const { identity: i, bank: b, tax: t } = s;
  const subjects = [
    i.verifiedSubjectKey,
    i.purchaserSubjectKey,
    i.applicantSubjectKey,
    b.verifiedSubjectKey,
    b.accountHolderSubjectKey,
  ];
  if (
    [i.ownerId, b.ownerId, t.ownerId].some(id => id !== ownerId) ||
    subjects.some(k => !k || k !== subjects[0]) ||
    i.status !== "APPROVED" ||
    b.status !== "APPROVED" ||
    !i.documentIds.length ||
    !b.bankAccountToken ||
    !b.bankCode ||
    !b.bankAccountMask ||
    !i.reviewId ||
    !b.reviewId ||
    !t.reviewId ||
    !t.classification ||
    !t.policyVersion ||
    !t.calculationArtifactId ||
    !i.reviewedBy ||
    !b.reviewedBy ||
    !t.reviewedBy
  )
    error("本人身份、購買人、申請人、戶名或稅務覆核證據不完整");
  [i.revision, b.revision, t.revision].forEach(exact);
  [i.reviewedAt, b.reviewedAt, t.reviewedAt].forEach(v => {
    if (date(v) > date(at)) error("覆核時間無效");
  });
  if ([i.expiresAt, b.expiresAt].some(v => v !== null && date(v) <= date(at)))
    error("身分或本人銀行覆核已到期");
  if (t.explicitRateBps !== null && exact(t.explicitRateBps) > 10000)
    error("稅務配置無效");
  if (
    t.grossMoneyCents !== gross ||
    sum([
      t.withholdingMoneyCents,
      t.otherDeductionMoneyCents,
      t.netMoneyCents,
    ]) !== gross
  )
    error("稅務全額對帳不符");
}
function balances(sources: D.RewardSource[]): D.RewardBalances {
  const amount = (k: keyof D.RewardSource) =>
    sum(sources.map(s => Number(s[k])));
  return {
    pendingPointQty: amount("pendingPointQty"),
    availablePointQty: amount("availablePointQty"),
    withdrawablePointQty: sum(
      sources
        .filter(s => s.eligibility === "ELIGIBLE_COMMISSION")
        .map(s => s.availablePointQty)
    ),
    consumeOnlyPointQty: sum(
      sources
        .filter(s => s.eligibility === "CONSUME_ONLY")
        .map(s => s.availablePointQty)
    ),
    reservedPointQty: amount("reservedPointQty"),
    consumedPointQty: amount("consumedPointQty"),
    paidPointQty: amount("paidPointQty"),
    reversedPointQty: amount("reversedPointQty"),
    recoveryDuePointQty: amount("recoveryDuePointQty"),
  };
}
export function createAgentRewardsService(
  store: AgentRewardsStore,
  deps: AgentRewardsDependencies = {}
) {
  const now = () => (deps.clock?.() ?? new Date()).toISOString();
  async function read<T>(
    a: D.RewardActor,
    work: (tx: AgentRewardsTransaction) => Promise<T>,
    admin = false
  ): Promise<T> {
    actorCheck(a, admin);
    return store.transaction(async tx => {
      await tx.authenticate(a);
      return work(tx);
    });
  }
  async function ready(
    tx: AgentRewardsTransaction,
    purpose: "READ" | "MAINTENANCE" | "NEW" = "READ",
    kind?: D.RewardOperationKind
  ): Promise<boolean> {
    const stage = await tx.stage();
    const schema = stage.schemaVersion === 1 && (await tx.schemaReady());
    if (purpose !== "READ" && (!schema || !stage.enabled || !stage.financialApproved))
      error("金融stage或資料結構尚未核准");
    if (purpose === "NEW" && (stage.masterEnabled !== true || stage.subscriptionReady !== true ||
      (kind === "WITHDRAW" && stage.withdrawalEnabled !== true) ||
      (kind === "PREFERENCE" && stage.leaderboardEntryEnabled !== true)))
      error("星星老闆主開關或此新操作入口尚未開放；原案件及來源維護保留");
    return schema;
  }
  async function mutate<T>(
    a: D.RewardActor,
    kind: D.RewardOperationKind,
    input: { operationKey: string },
    work: (tx: AgentRewardsTransaction) => Promise<T>,
    admin = false,
    draftConfig = false
  ): Promise<D.RewardWriteReceipt<T>> {
    return read(
      a,
      async tx => {
        if (!draftConfig && !(await ready(tx))) error("金融stage或資料結構尚未核准");
        const h = hash(input),
          old = await tx.receipt(a, kind, input.operationKey);
        if (old) {
          if (old.hash !== h) error("操作識別內容不同，請查原收據", "CONFLICT");
          return {
            state: "CONFIRMED",
            operationKey: input.operationKey,
            result: old.result as T,
          };
        }
        // Replay never writes. Only genuinely new intake/earning/spending is stopped by the UI
        // master; accepted release/refund/review/bank cases retain every original safety gate.
        if (!draftConfig) await ready(tx,
          ["PAYMENT", "CONSUME", "WITHDRAW", "PREFERENCE"].includes(kind) ? "NEW" : "MAINTENANCE", kind);
        const result = await work(tx);
        await tx.saveReceipt(a, kind, input.operationKey, { hash: h, result });
        return { state: "CONFIRMED", operationKey: input.operationKey, result };
      },
      admin
    );
  }
  function events() {
    if (!deps.events) error("可信核款／配送／退款adapter未配置");
    return deps.events;
  }
  function safety() {
    if (!deps.safety) error("私有身分、本人銀行及稅務provider尚未配置");
    return deps.safety;
  }
  async function ledger(
    tx: AgentRewardsTransaction,
    source: D.RewardSource,
    kind: D.RewardLedgerEntry["kind"],
    qty: number,
    eventRef: string
  ) {
    await tx.appendLedger({
      id: randomUUID(),
      sourceId: source.id,
      ownerId: source.ownerId,
      kind,
      pointQty: exact(qty),
      eventRef,
      at: now(),
    });
  }
  async function getCase(
    tx: AgentRewardsTransaction,
    id: string,
    revision: number
  ) {
    const c = (await tx.cases(null)).find(c => c.id === id);
    if (!c) error("找不到提款案件", "NOT_FOUND");
    if (c.revision !== revision) error("案件已更新", "CONFLICT");
    return c;
  }
  async function returnReserve(
    tx: AgentRewardsTransaction,
    c: D.WithdrawalCase,
    ref: string
  ) {
    const sources = await tx.sources(c.ownerId);
    for (const a of c.allocations) {
      const s = sources.find(s => s.id === a.sourceId);
      if (!s || s.reservedPointQty < a.pointQty) error("凍結來源無法對帳");
      s.reservedPointQty -= a.pointQty;
      const recovery = Math.min(a.pointQty, s.recoveryDuePointQty);
      s.recoveryDuePointQty -= recovery;
      s.availablePointQty = sum([s.availablePointQty, a.pointQty - recovery]);
      await tx.saveSource(s);
      await ledger(tx, s, "RETURN", a.pointQty, ref);
    }
  }
  return {
    async adminGetConfig(a: D.RewardActor) {
      return read(
        a,
        async tx => ({
          config: await tx.config(),
          stage: await tx.stage(),
          draftOnly: true as const,
        }),
        true
      );
    },
    async adminSaveConfig(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardConfigInput>
    ) {
      const input = D.rewardConfigInput.parse(raw);
      return mutate(
        a,
        "CONFIG",
        input,
        async tx => {
          const old = await tx.config();
          if (old.revision !== input.expectedRevision)
            error("設定已更新", "CONFLICT");
          const config = D.rewardConfigSchema.parse({
            ...input.config,
            revision: old.revision + 1,
          });
          await tx.saveConfig(config);
          return config;
        },
        true,
        true
      );
    },
    async getMyStatus(a: D.RewardActor): Promise<D.RewardStatusDTO> {
      return read(a, async tx => {
        const checkedAt = now(),
          config = await tx.config(),
          stage = await tx.stage();
        if (!(await ready(tx)))
          return {
            state: "UNAVAILABLE",
            balances: null,
            activePeriod: null,
            canWithdraw: false,
            minimumPointQty: config.minimumPointQty,
            blockers: ["SCHEMA_NOT_APPLIED"],
            checkedAt,
          };
        const originalSources = await tx.sources(a.id);
        const sourceGroups = (["ELIGIBLE_COMMISSION", "CONSUME_ONLY"] as const).map(source => ({source, availablePoints: sum(originalSources.filter(s => s.eligibility === source).map(s => s.availablePointQty)), frozenPoints: sum(originalSources.filter(s => s.eligibility === source).map(s => s.reservedPointQty))}));
        const b = balances(originalSources),
          p = agentPeriodState(await tx.periods(a.id), checkedAt).activePeriod;
        const blockers: string[] = [];
        if (stage.masterEnabled !== true) blockers.push("SUBSCRIPTIONS_DISABLED");
        if (stage.withdrawalEnabled !== true) blockers.push("WITHDRAWAL_ENTRY_DISABLED");
        if (stage.subscriptionReady !== true) blockers.push("SUBSCRIPTION_STAGE_NOT_APPROVED");
        if (!stage.enabled || !stage.financialApproved)
          blockers.push("FINANCIAL_STAGE_NOT_APPROVED");
        if (!p) blockers.push("NOT_ACTIVE_AGENT");
        if (b.withdrawablePointQty < config.minimumPointQty)
          blockers.push("BELOW_MINIMUM_POINTS");
        if (b.recoveryDuePointQty) blockers.push("REFUND_RECOVERY_HOLD");
        if (!deps.safety)
          blockers.push("PRIVATE_IDENTITY_BANK_TAX_NOT_CONFIGURED");
        else if (!blockers.length) {
          try {
            safetyCheck(
              await deps.safety.verifyForWithdrawal(
                a.id,
                multiply(b.withdrawablePointQty, config.pointValueMoneyCents),
                checkedAt
              ),
              a.id,
              multiply(b.withdrawablePointQty, config.pointValueMoneyCents),
              checkedAt
            );
          } catch {
            blockers.push("IDENTITY_BANK_TAX_REVIEW_REQUIRED");
          }
        }
        return {
          state: "READY",
          balances: b,
          sourceGroups,
          activePeriod: p,
          canWithdraw: blockers.length === 0,
          minimumPointQty: config.minimumPointQty,
          blockers,
          checkedAt,
        };
      });
    },
    async adminRecordPayment(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardEventInput>
    ) {
      const input = D.rewardEventInput.parse(raw);
      return mutate(
        a,
        "PAYMENT",
        input,
        async tx => {
          const e = await events().payment(input.eventId),
            config = await tx.config();
          if (
            e.eventId !== input.eventId ||
            e.kind !== "MAIN_SHIPPING_CONFIRMED" ||
            !e.orderKey ||
            !config.policyStartsAt ||
            date(e.occurredAt) < date(config.policyStartsAt) ||
            date(e.occurredAt) > date(now())
          )
            error("只允許新政策後可信主運費核款事件");
          const r = e.directInvitation;
          if (
            !r ||
            !Number.isSafeInteger(r.ownerId) ||
            !Number.isSafeInteger(r.customerId) ||
            r.ownerId < 1 ||
            r.customerId < 1 ||
            r.ownerId === r.customerId ||
            !r.relationKey ||
            !r.customerKey ||
            !r.customerMask ||
            !r.transactionMask
          )
            error("缺可信單層直推關係");
          const existing = (await tx.sources(null)).find(
            s => s.orderKey === e.orderKey
          );
          if (existing) {
            if (existing.paymentEventId !== e.eventId)
              error("同單核款已入帳，不可重複", "CONFLICT");
            return existing;
          }
          const periods = await tx.periods(r.ownerId);
          const qualification = qualifiedReferralPayment(e, periods, config.policyStartsAt);
          if (!qualification)
            error("僅星星老闆有效期間內推薦的新用戶及核定主運費可產生新回饋；缺原推薦資格證據不可補發");
          const period = qualification.period;
          const qty = points(
            e.paidMainShippingMoneyCents,
            config.commissionBps,
            config.pointValueMoneyCents
          );
          const s: D.RewardSource = {
            id: randomUUID(),
            ownerId: r.ownerId,
            customerKey: r.customerKey,
            customerMask: r.customerMask,
            transactionMask: r.transactionMask,
            relationKey: r.relationKey,
            orderKey: e.orderKey,
            paymentEventId: e.eventId,
            earnedAt: e.occurredAt,
            eligiblePeriod: period,
            eligibility: "ELIGIBLE_COMMISSION",
            referralBindingEvidence: qualification.binding,
            policyRevision: config.revision,
            commissionBps: config.commissionBps,
            pointValueMoneyCents: config.pointValueMoneyCents,
            paidMainShippingMoneyCents: exact(e.paidMainShippingMoneyCents),
            refundedMainShippingMoneyCents: 0,
            issuedPointQty: qty,
            netEarnedPointQty: qty,
            reversedPointQty: 0,
            recoveryDuePointQty: 0,
            pendingPointQty: qty,
            availablePointQty: 0,
            reservedPointQty: 0,
            consumedPointQty: 0,
            paidPointQty: 0,
            deliveryEventId: null,
            deliveredAt: null,
            releasedAt: null,
            observationMs: config.observationMs,
          };
          await tx.saveSource(s);
          await ledger(tx, s, "EARN", qty, e.eventId);
          return s;
        },
        true
      );
    },
    async adminRelease(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardReleaseInput>
    ) {
      const input = D.rewardReleaseInput.parse(raw);
      return mutate(
        a,
        "RELEASE",
        input,
        async tx => {
          const s = (await tx.sources(null)).find(s => s.id === input.sourceId);
          if (!s) error("來源不存在", "NOT_FOUND");
          const e = await events().delivery(input.deliveryEventId);
          if (
            e.eventId !== input.deliveryEventId ||
            e.kind !== "DELIVERED" ||
            e.orderKey !== s.orderKey ||
            date(e.occurredAt) < date(s.earnedAt) ||
            date(e.occurredAt) > date(now())
          )
            error("配送證據不符");
          if (s.releasedAt) {
            if (s.deliveryEventId !== e.eventId)
              error("配送事件不同", "CONFLICT");
            return s;
          }
          s.deliveryEventId = e.eventId;
          s.deliveredAt = e.occurredAt;
          if (
            s.observationMs === null ||
            date(now()) - date(e.occurredAt) < s.observationMs
          ) {
            await tx.saveSource(s);
            return s;
          }
          const qty = s.pendingPointQty;
          s.pendingPointQty = 0;
          s.availablePointQty = sum([s.availablePointQty, qty]);
          s.releasedAt = now();
          await tx.saveSource(s);
          await ledger(tx, s, "RELEASE", qty, e.eventId);
          return s;
        },
        true
      );
    },
    async adminRecordRefund(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardEventInput>
    ) {
      const input = D.rewardEventInput.parse(raw);
      return mutate(
        a,
        "REFUND",
        input,
        async tx => {
          const e = await events().refund(input.eventId);
          const s = (await tx.sources(null)).find(
            s => s.orderKey === e.orderKey
          );
          if (
            !s ||
            e.eventId !== input.eventId ||
            e.kind !== "MAIN_SHIPPING_REFUNDED" ||
            date(e.occurredAt) < date(s.earnedAt) ||
            date(e.occurredAt) > date(now())
          )
            error("退款事件缺可信來源");
          const refunded = exact(e.cumulativeRefundedMainShippingMoneyCents);
          if (
            refunded < s.refundedMainShippingMoneyCents ||
            refunded > s.paidMainShippingMoneyCents
          )
            error("累計退款不符", "CONFLICT");
          const net = points(
              s.paidMainShippingMoneyCents - refunded,
              s.commissionBps,
              s.pointValueMoneyCents
            ),
            delta = s.netEarnedPointQty - net;
          let remainder = delta;
          for (const k of ["pendingPointQty", "availablePointQty"] as const) {
            const q = Math.min(s[k], remainder);
            s[k] -= q;
            remainder -= q;
          }
          s.recoveryDuePointQty = sum([s.recoveryDuePointQty, remainder]);
          s.refundedMainShippingMoneyCents = refunded;
          s.netEarnedPointQty = net;
          s.reversedPointQty = sum([s.reversedPointQty, delta]);
          await tx.saveSource(s);
          await ledger(tx, s, "REFUND", delta, e.eventId);
          if (remainder)
            for (const c of await tx.cases(s.ownerId)) {
              if (
                c.allocations.some(v => v.sourceId === s.id) &&
                ["RESERVED", "APPROVED", "UNKNOWN"].includes(c.status)
              ) {
                const rev = c.revision;
                if (c.status !== "UNKNOWN") c.status = "HOLD";
                c.reason =
                  "來源退款沖銷，須先對帳不可付款；未知銀行結果仍不得重付或釋放";
                c.revision++;
                await tx.saveCase(c, rev);
              }
            }
          return s;
        },
        true
      );
    },
    async consumeShipping(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardConsumeInput>
    ) {
      const input = D.rewardConsumeInput.parse(raw);
      return mutate(a, "CONSUME", input, async tx => {
        await events().assertConsume(input.orderKey, a.id, input.pointQty);
        await tx.reserveShippingConsumption(input.orderKey, a.id, input.pointQty);
        const sources = (await tx.sources(a.id)).sort(
          (a, b) =>
            (a.eligibility === "CONSUME_ONLY" ? 0 : 1) -
              (b.eligibility === "CONSUME_ONLY" ? 0 : 1) ||
            a.earnedAt.localeCompare(b.earnedAt) ||
            a.id.localeCompare(b.id)
        );
        if (
          sources.some(s => s.recoveryDuePointQty) ||
          balances(sources).availablePointQty < input.pointQty
        )
          error("可折抵來源不足或需退款對帳");
        let left = input.pointQty;
        const allocations = [];
        for (const s of sources) {
          const q = Math.min(left, s.availablePointQty);
          if (!q) continue;
          s.availablePointQty -= q;
          s.consumedPointQty = sum([s.consumedPointQty, q]);
          left -= q;
          await tx.saveSource(s);
          await ledger(tx, s, "CONSUME", q, input.orderKey);
          allocations.push({ sourceId: s.id, pointQty: q });
        }
        return {
          pointQty: input.pointQty,
          orderKey: input.orderKey,
          allocations,
        };
      });
    },
    async applyWithdrawal(
      a: D.RewardActor,
      raw: zInput<typeof D.withdrawalApplyInput>
    ) {
      const input = D.withdrawalApplyInput.parse(raw);
      return mutate(a, "WITHDRAW", input, async tx => {
        const config = await tx.config();
        if (!agentPeriodState(await tx.periods(a.id), now()).activePeriod)
          error("訂閱到期不能新申請；既受理案件與既得來源保留");
        if (input.pointQty < config.minimumPointQty) error("未達提領門檻");
        const all = await tx.sources(a.id);
        if (all.some(s => s.recoveryDuePointQty))
          error("退款需對帳，暫停新申請");
        const sources = all
          .filter(
            s =>
              s.eligibility === "ELIGIBLE_COMMISSION" &&
              s.releasedAt &&
              s.pointValueMoneyCents === config.pointValueMoneyCents
          )
          .sort(
            (a, b) =>
              a.earnedAt.localeCompare(b.earnedAt) || a.id.localeCompare(b.id)
          );
        if (sum(sources.map(s => s.availablePointQty)) < input.pointQty)
          error("可提領來源不足，斷訂／舊點不可提領");
        const gross = multiply(input.pointQty, config.pointValueMoneyCents),
          snapshot = await safety().verifyForWithdrawal(a.id, gross, now());
        safetyCheck(snapshot, a.id, gross, now());
        let left = input.pointQty;
        const allocations = [];
        const id = randomUUID();
        for (const s of sources) {
          const q = Math.min(left, s.availablePointQty);
          if (!q) continue;
          s.availablePointQty -= q;
          s.reservedPointQty = sum([s.reservedPointQty, q]);
          left -= q;
          allocations.push({ sourceId: s.id, pointQty: q });
          await tx.saveSource(s);
          await ledger(tx, s, "RESERVE", q, id);
        }
        const c: D.WithdrawalCase = {
          id,
          ownerId: a.id,
          revision: 0,
          pointQty: input.pointQty,
          grossMoneyCents: gross,
          safety: snapshot,
          allocations,
          status: "RESERVED",
          reason: null,
          createdAt: now(),
          reviewedAt: null,
          bankReference: null,
          artifactId: null,
          batchId: null,
        };
        await tx.saveCase(c, null);
        return withdrawalDTO(c);
      });
    },
    async adminReviewWithdrawal(
      a: D.RewardActor,
      raw: zInput<typeof D.withdrawalReviewInput>
    ) {
      const input = D.withdrawalReviewInput.parse(raw);
      return mutate(
        a,
        "REVIEW",
        input,
        async tx => {
          const c = await getCase(tx, input.caseId, input.expectedRevision);
          if (!["RESERVED", "HOLD"].includes(c.status))
            error("案件不能重審或未知付款不可釋放", "CONFLICT");
          if (input.decision === "APPROVE") {
            if (
              c.status === "HOLD" ||
              (await tx.sources(c.ownerId)).some(s => s.recoveryDuePointQty)
            )
              error("來源沖銷需對帳");
            await safety().assertStillValid(c.safety, now());
            safetyCheck(c.safety, c.ownerId, c.grossMoneyCents, now());
            c.status = "APPROVED";
          } else {
            await returnReserve(tx, c, c.id);
            c.status = "RETURNED";
          }
          c.reason = input.reason ?? null;
          c.reviewedAt = now();
          c.revision++;
          await tx.saveCase(c, input.expectedRevision);
          return withdrawalDTO(c);
        },
        true
      );
    },
    async adminExportBatch(
      a: D.RewardActor,
      raw: zInput<typeof D.withdrawalBatchInput>
    ) {
      const input = D.withdrawalBatchInput.parse(raw);
      return mutate(
        a,
        "BATCH",
        input,
        async tx => {
          if (new Set(input.caseIds).size !== input.caseIds.length)
            error("批次案件重複");
          const all = await tx.cases(null),
            batchId = randomUUID();
          const selected: D.WithdrawalCase[] = [];
          for (const id of input.caseIds) {
            const c = all.find(c => c.id === id);
            if (!c || c.status !== "APPROVED" || c.batchId)
              error("僅可匯出尚未匯出且核准的案件", "CONFLICT");
            await safety().assertStillValid(c.safety, now());
            safetyCheck(c.safety, c.ownerId, c.grossMoneyCents, now());
            const rev = c.revision;
            c.batchId = batchId;
            c.revision++;
            await tx.saveCase(c, rev);
            selected.push(c);
          }
          const quote = (v: unknown) =>
            '"' +
            String(v)
              .replace(/^[=+@-]/, "'$&")
              .replace(/"/g, '""') +
            '"';
          const csv =
            [
              [
                "batchId",
                "caseId",
                "bankAccountMask",
                "pointQty",
                "grossMoneyCents",
                "withholdingMoneyCents",
                "otherDeductionMoneyCents",
                "netMoneyCents",
              ],
              ...selected.map(c => [
                batchId,
                c.id,
                c.safety.bank.bankAccountMask,
                c.pointQty,
                c.grossMoneyCents,
                c.safety.tax.withholdingMoneyCents,
                c.safety.tax.otherDeductionMoneyCents,
                c.safety.tax.netMoneyCents,
              ]),
            ]
              .map(row => row.map(quote).join(","))
              .join("\r\n") + "\r\n";
          const result: D.ManualBatchDTO = {
            batchId,
            caseIds: input.caseIds,
            format: "RECONCILIATION_CSV_ONLY",
            csv,
            executableBankFile: false,
            message:
              "僅供人工對帳，缺銀行正式格式，不能上傳作為付款執行檔；此匯出不代表付款",
          };
          await tx.saveBatch(result, a.id, now());
          return result;
        },
        true
      );
    },
    async adminRecordBankResult(
      a: D.RewardActor,
      raw: zInput<typeof D.withdrawalResultInput>
    ) {
      const input = D.withdrawalResultInput.parse(raw);
      return mutate(
        a,
        "BANK_RESULT",
        input,
        async tx => {
          const c = await getCase(tx, input.caseId, input.expectedRevision);
          if (!["APPROVED", "UNKNOWN", "HOLD"].includes(c.status) || !c.batchId)
            error("未核准匯出或已結案，不能回寫", "CONFLICT");
          if (!deps.bankArtifacts) error("人工銀行結果artifact provider未配置");
          const artifact = await deps.bankArtifacts.resolve(input.artifactId);
          if (
            artifact.artifactId !== input.artifactId ||
            artifact.caseId !== c.id ||
            artifact.bankAccountToken !== c.safety.bank.bankAccountToken ||
            !/^[a-fA-F0-9]{64}$/.test(artifact.sha256) ||
            !artifact.reviewedBy ||
            !artifact.bankReference ||
            date(artifact.reviewedAt) > date(now()) ||
            artifact.grossMoneyCents !== c.grossMoneyCents ||
            artifact.withholdingMoneyCents !==
              c.safety.tax.withholdingMoneyCents ||
            artifact.otherDeductionMoneyCents !==
              c.safety.tax.otherDeductionMoneyCents ||
            artifact.netMoneyCents !== c.safety.tax.netMoneyCents ||
            !["PAID", "FAILED", "UNKNOWN"].includes(artifact.outcome)
          )
            error("銀行結果artifact與全額對帳不符");
          if (c.bankReference && c.bankReference !== artifact.bankReference)
            error("未知案件必須核對原銀行reference，禁止新付款", "CONFLICT");
          await tx.reserveBankReference(
            artifact.bankReference,
            c.id,
            artifact.artifactId
          );
          c.bankReference = artifact.bankReference;
          c.artifactId = artifact.artifactId;
          if (artifact.outcome === "UNKNOWN") {
            c.status = "UNKNOWN";
            c.reason = "原匯款結果未知，保留凍結，不可重付";
          } else if (artifact.outcome === "FAILED") {
            await returnReserve(tx, c, artifact.artifactId);
            c.status = "RETURNED";
            c.reason = "人工銀行結果確認失敗，釋放剩餘可用來源";
          } else {
            if (
              c.status === "HOLD" ||
              (await tx.sources(c.ownerId)).some(s => s.recoveryDuePointQty)
            )
              error("退款風控案件不能標記付款");
            await safety().assertStillValid(c.safety, now());
            safetyCheck(c.safety, c.ownerId, c.grossMoneyCents, now());
            const sources = await tx.sources(c.ownerId);
            for (const alloc of c.allocations) {
              const s = sources.find(s => s.id === alloc.sourceId);
              if (
                !s ||
                s.eligibility !== "ELIGIBLE_COMMISSION" ||
                s.reservedPointQty < alloc.pointQty
              )
                error("凍結來源無法全額對帳");
              s.reservedPointQty -= alloc.pointQty;
              s.paidPointQty = sum([s.paidPointQty, alloc.pointQty]);
              await tx.saveSource(s);
              await ledger(tx, s, "PAID", alloc.pointQty, artifact.artifactId);
            }
            c.status = "PAID";
            c.reason = null;
          }
          c.reviewedAt = now();
          c.revision++;
          await tx.saveCase(c, input.expectedRevision);
          return withdrawalDTO(c);
        },
        true
      );
    },
    async getMyWithdrawals(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardListInput> = {}
    ) {
      const input = D.rewardListInput.parse(raw);
      return read(a, async tx => {
        if (!(await ready(tx)))
          return {
            state: "UNAVAILABLE" as const,
            rows: null,
            nextCursor: null,
          };
        const rows = (await tx.cases(a.id))
          .sort((a, b) => a.id.localeCompare(b.id))
          .filter(c => !input.cursor || c.id > input.cursor)
          .slice(0, input.limit);
        return {
          state: "READY" as const,
          rows: rows.map(withdrawalDTO),
          nextCursor:
            rows.length === input.limit ? rows[rows.length - 1].id : null,
        };
      });
    },
    async adminListWithdrawals(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardListInput> = {}
    ) {
      const input = D.rewardListInput.parse(raw);
      return read(
        a,
        async tx => {
          if (!(await ready(tx))) error("提款資料結構未配置");
          const rows = (await tx.cases(null))
            .sort((a, b) => a.id.localeCompare(b.id))
            .filter(c => !input.cursor || c.id > input.cursor)
            .slice(0, input.limit);
          return {
            rows: rows.map(withdrawalDTO),
            nextCursor:
              rows.length === input.limit ? rows[rows.length - 1].id : null,
          };
        },
        true
      );
    },
    async getMyContributions(
      a: D.RewardActor,
      raw: zInput<typeof D.contributionInput> = {}
    ): Promise<D.ContributionPageDTO> {
      const input = D.contributionInput.parse(raw);
      return read(a, async tx => {
        if (!(await ready(tx)))
          return {
            state: "UNAVAILABLE",
            rows: null,
            nextCursor: null,
            timeZone: "Asia/Taipei",
          };
        const bounds =
          input.year && input.month
            ? rankBounds("MONTHLY", input.year, input.month)
            : null;
        const selected = (await tx.sources(a.id))
          .filter(
            s =>
              (!input.customerKey || s.customerKey === input.customerKey) &&
              (!input.cursor || s.id > input.cursor) &&
              (!bounds ||
                (date(s.earnedAt) >= date(bounds.startAt) &&
                  date(s.earnedAt) < date(bounds.endAt)))
          )
          .sort((a, b) => a.id.localeCompare(b.id))
          .slice(0, input.limit);
        const rows = selected.map(s => ({
          sourceId: s.id,
          customerKey: s.customerKey,
          customerMask: s.customerMask,
          transactionMask: s.transactionMask,
          earnedAt: s.earnedAt,
          eligibility: s.eligibility,
          consumeOnly: s.eligibility === "CONSUME_ONLY",
          netEarnedPointQty: s.netEarnedPointQty,
          pendingPointQty: s.pendingPointQty,
          availablePointQty: s.availablePointQty,
          reservedPointQty: s.reservedPointQty,
          consumedPointQty: s.consumedPointQty,
          paidPointQty: s.paidPointQty,
          reversedPointQty: s.reversedPointQty,
          recoveryDuePointQty: s.recoveryDuePointQty,
          releasedAt: s.releasedAt,
        }));
        return {
          state: "READY",
          rows,
          nextCursor:
            rows.length === input.limit ? rows[rows.length - 1].sourceId : null,
          timeZone: "Asia/Taipei",
        };
      });
    },
    async getMyLeaderboardPreference(a: D.RewardActor) {
      return read(a, async tx => {
        if (!(await ready(tx)))
          return { state: "UNAVAILABLE" as const, preference: null };
        const p = (await tx.preferences()).find(p => p.ownerId === a.id);
        return {
          state: "READY" as const,
          preference: {
            optedIn: p?.optedIn ?? false,
            nickname: p?.nickname ?? "",
          },
        };
      });
    },
    async saveLeaderboardPreference(
      a: D.RewardActor,
      raw: zInput<typeof D.leaderboardPreferenceInput>
    ) {
      const input = D.leaderboardPreferenceInput.parse(raw);
      return mutate(a, "PREFERENCE", input, async tx => {
        const prior = (await tx.preferences()).find(p => p.ownerId === a.id);
        const p = {
          ownerId: a.id,
          optedIn: input.optedIn,
          nickname: input.nickname || prior?.nickname || "",
          agentKey: prior?.agentKey ?? randomUUID(),
        };
        await tx.savePreference(p);
        return { optedIn: p.optedIn, nickname: p.nickname };
      });
    },
    async getLeaderboard(
      a: D.RewardActor,
      raw: zInput<typeof D.leaderboardInput>
    ): Promise<D.LeaderboardDTO> {
      const input = D.leaderboardInput.parse(raw);
      return read(a, async tx => {
        const bounds = rankBounds(input.period, input.year, input.index),
          base = {
            period: input.period,
            year: input.year,
            index: input.index,
            ...bounds,
            timeZone: "Asia/Taipei" as const,
            includesLatestReversals: true as const,
          };
        if (!(await ready(tx)))
          return {
            ...base,
            state: "UNAVAILABLE",
            rows: [],
            myRank: null,
            nextCursor: null,
          };
        const stage = await tx.stage();
        if (stage.masterEnabled !== true || stage.leaderboardEntryEnabled !== true || !(await tx.config()).leaderboardEnabled)
          return {
            ...base,
            state: "DISABLED",
            rows: [],
            myRank: null,
            nextCursor: null,
          };
        const sources = await tx.sources(null),
          prefs = await tx.preferences();
        const totals = new Map<number, number>();
        for (const s of sources)
          if (
            s.eligibility === "ELIGIBLE_COMMISSION" &&
            s.releasedAt &&
            date(s.earnedAt) >= date(bounds.startAt) &&
            date(s.earnedAt) < date(bounds.endAt)
          )
            totals.set(
              s.ownerId,
              sum([totals.get(s.ownerId) ?? 0, s.netEarnedPointQty])
            );
        const publicRows = prefs
          .filter(p => p.optedIn && (totals.get(p.ownerId) ?? 0) > 0)
          .map(p => ({
            agentKey: p.agentKey,
            nickname: p.nickname || `代理-${p.agentKey.slice(0, 8)}`,
            netEarnedPointQty: totals.get(p.ownerId)!,
            ownerId: p.ownerId,
          }))
          .sort(
            (a, b) =>
              b.netEarnedPointQty - a.netEarnedPointQty ||
              a.agentKey.localeCompare(b.agentKey)
          );
        const ranked = publicRows.map((p, i) => ({
          ...p,
          rank:
            1 +
            publicRows.filter(q => q.netEarnedPointQty > p.netEarnedPointQty)
              .length,
        }));
        const pageSignature = hash(
          ranked.map(r => [r.agentKey, r.netEarnedPointQty])
        ).slice(0, 24);
        let start = 0;
        if (input.cursor) {
          const split = input.cursor.indexOf("_");
          if (split < 0 || input.cursor.slice(0, split) !== pageSignature)
            error("榜單已更新沖銷或參榜偏好，請重新查詢", "CONFLICT");
          const cursorKey = input.cursor.slice(split + 1);
          const pos = ranked.findIndex(r => r.agentKey === cursorKey);
          if (pos < 0) error("榜單分頁已變更，請重新查詢", "CONFLICT");
          start = pos + 1;
        }
        const page = ranked.slice(start, start + input.limit),
          qty = totals.get(a.id);
        const myPref = prefs.find(p => p.ownerId === a.id);
        const myRank =
          qty && qty > 0
            ? {
                rank: 1 + ranked.filter(r => r.netEarnedPointQty > qty).length,
                netEarnedPointQty: qty,
                optedIn: myPref?.optedIn ?? false,
              }
            : null;
        return {
          ...base,
          state: "READY",
          rows: page.map(({ ownerId: _, ...p }) => p),
          myRank,
          nextCursor:
            start + page.length < ranked.length
              ? `${pageSignature}_${page[page.length - 1].agentKey}`
              : null,
        };
      });
    },
    async getOperationReceipt(
      a: D.RewardActor,
      raw: zInput<typeof D.rewardReceiptInput>
    ): Promise<D.RewardReceiptDTO> {
      const input = D.rewardReceiptInput.parse(raw);
      const admin = !["CONSUME", "WITHDRAW", "PREFERENCE"].includes(input.kind);
      return read(
        a,
        async tx => {
          const r =
            input.kind === "CONFIG" || (await ready(tx))
              ? await tx.receipt(a, input.kind, input.operationKey)
              : null;
          return r
            ? {
                state: "CONFIRMED",
                operationKey: input.operationKey,
                result: r.result,
              }
            : {
                state: "UNKNOWN",
                operationKey: input.operationKey,
                retryAllowed: false,
                message: "原結果未知，保留原識別查詢，不重發／重扣／重付",
              };
        },
        admin
      );
    },
  };
}
type zInput<T extends import("zod").ZodType> = import("zod").input<T>;
export type AgentRewardsService = ReturnType<typeof createAgentRewardsService>;
