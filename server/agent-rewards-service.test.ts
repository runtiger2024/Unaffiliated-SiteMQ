import { describe, it, expect } from "vitest";
import { createAgentRewardsService, rankBounds } from "./services/agentRewards";
import { createMemoryAgentRewardsStore } from "./services/agentRewardsMemory";
import * as D from "../shared/agentRewards";
const admin = { id: 99, role: "ADMIN" as const },
  member = { id: 1, role: "MEMBER" as const },
  other = { id: 2, role: "MEMBER" as const };
const key = (k: string) => `synthetic-operation-${k}`;
function safetySnapshot(
  ownerId: number,
  gross: number
): D.WithdrawalSafetySnapshot {
  const reviewedAt = "2026-01-01T00:00:00.000Z",
    subject = `subject-${ownerId}`;
  return {
    identity: {
      reviewId: "id-review",
      ownerId,
      verifiedSubjectKey: subject,
      purchaserSubjectKey: subject,
      applicantSubjectKey: subject,
      documentIds: ["private-doc"],
      revision: 1,
      status: "APPROVED",
      reviewedBy: 99,
      reviewedAt,
      expiresAt: null,
    },
    bank: {
      reviewId: "bank-review",
      ownerId,
      verifiedSubjectKey: subject,
      accountHolderSubjectKey: subject,
      bankAccountToken: `bank-token-${ownerId}`,
      bankAccountMask: "***678",
      bankCode: "SYNTHETIC",
      revision: 1,
      status: "APPROVED",
      reviewedBy: 99,
      reviewedAt,
      expiresAt: null,
    },
    tax: {
      reviewId: "tax-review",
      ownerId,
      classification: "SYNTHETIC_REVIEWED_CLASS",
      policyVersion: "synthetic-tax-v1",
      revision: 1,
      reviewedBy: 99,
      reviewedAt,
      grossMoneyCents: gross,
      withholdingMoneyCents: 100,
      otherDeductionMoneyCents: 0,
      netMoneyCents: gross - 100,
      explicitRateBps: null,
      calculationArtifactId: "synthetic-manual-tax",
    },
  };
}
function fixture() {
  const memory = createMemoryAgentRewardsStore();
  let time = "2026-02-10T00:00:00.000Z";
  memory.configure(s => {
    s.stage = { enabled: true, financialApproved: true, schemaVersion: 1 };
    Object.assign(s.stage, { masterEnabled: true, withdrawalEnabled: true, leaderboardEntryEnabled: true, subscriptionReady: true });
    s.ready = true;
    s.config = {
      ...D.defaultRewardConfig(),
      policyStartsAt: "2026-01-01T00:00:00.000Z",
      observationMs: 0,
      leaderboardEnabled: true,
    };
    s.periods = [
      {
        ownerId: 1,
        purchaseId: 1,
        startAt: "2026-01-01T00:00:00.000Z",
        endAt: "2026-02-01T00:00:00.000Z",
      },
      {
        ownerId: 1,
        purchaseId: 2,
        startAt: "2026-02-05T00:00:00.000Z",
        endAt: "2026-03-05T00:00:00.000Z",
      },
      {
        ownerId: 2,
        purchaseId: 3,
        startAt: "2026-01-01T00:00:00.000Z",
        endAt: "2026-03-01T00:00:00.000Z",
      },
    ];
  });
  const payments = new Map<string, D.TrustedPaymentEvent>(),
    deliveries = new Map<string, D.TrustedDeliveryEvent>(),
    refunds = new Map<string, D.TrustedRefundEvent>(),
    artifacts = new Map<string, D.ManualBankArtifact>();
  let safetyFailure = false,
    mismatch = false;
  const safety: D.RewardSafetyProvider = {
    async verifyForWithdrawal(id, gross) {
      if (safetyFailure) throw new Error("SYNTHETIC_NO_TAX_CONFIG");
      const s = safetySnapshot(id, gross);
      if (mismatch) s.bank.accountHolderSubjectKey = "not-the-purchaser";
      return s;
    },
    async assertStillValid() {
      if (safetyFailure) throw new Error("SYNTHETIC_REVOKED_REVIEW");
    },
  };
  const events: D.TrustedRewardEvents = {
    async payment(id) {
      const e = payments.get(id);
      if (!e) throw new Error("UNKNOWN_EVENT");
      return e;
    },
    async delivery(id) {
      const e = deliveries.get(id);
      if (!e) throw new Error("UNKNOWN_EVENT");
      return e;
    },
    async refund(id) {
      const e = refunds.get(id);
      if (!e) throw new Error("UNKNOWN_EVENT");
      return e;
    },
    async assertConsume(order, owner, qty) {
      if (!order.startsWith("shipping-") || owner !== 1 || qty < 1)
        throw new Error("UNTRUSTED_CONSUME");
    },
  };
  const deps = {
    clock: () => new Date(time),
    safety,
    events,
    bankArtifacts: {
      async resolve(id: string) {
        const a = artifacts.get(id);
        if (!a) throw new Error("NO_ARTIFACT");
        return a;
      },
    },
  };
  const service = createAgentRewardsService(memory.store, deps);
  async function earn(
    id: string,
    at = "2026-01-15T00:00:00.000Z",
    cents = 10000000,
    ownerId = 1,
    reliable = true
  ) {
    const event: D.TrustedPaymentEvent = {
      eventId: `pay-${id}`,
      orderKey: `order-${id}`,
      occurredAt: at,
      kind: "MAIN_SHIPPING_CONFIRMED",
      paidMainShippingMoneyCents: cents,
      directInvitation: {
        ownerId,
        customerId: 10 + ownerId,
        customerKey: `opaque-customer-${ownerId}`,
        customerMask: "客戶 A***",
        transactionMask: "交易 ***123",
        relationKey: `relation-${ownerId}`,
        bindingEvidence: {
          ownerId, customerId: 10 + ownerId, relationKey: `relation-${ownerId}`,
          referredAt: at, evidenceReference: `synthetic-original-binding-${id}`, newCustomer: true,
          eligiblePeriod: (() => {
            const p = memory.state().periods.find(p => p.ownerId === ownerId && p.startAt <= at && at < p.endAt);
            return p ? { purchaseId: p.purchaseId, startAt: p.startAt, endAt: p.endAt } : { purchaseId: 1, startAt: "2026-01-01T00:00:00.000Z", endAt: "2026-02-01T00:00:00.000Z" };
          })(),
        },
      },
      subscriptionEvidenceReliable: reliable,
    };
    payments.set(event.eventId, event);
    return (
      await service.adminRecordPayment(admin, {
        operationKey: key(`pay-${id}`),
        eventId: event.eventId,
      })
    ).result;
  }
  async function release(
    s: D.RewardSource,
    at = "2026-02-06T00:00:00.000Z",
    suffix = ""
  ) {
    const e = {
      eventId: `delivery-${s.orderKey}`,
      orderKey: s.orderKey,
      occurredAt: at,
      kind: "DELIVERED" as const,
    };
    deliveries.set(e.eventId, e);
    return (
      await service.adminRelease(admin, {
        operationKey: key(`release-${s.id}${suffix}`),
        sourceId: s.id,
        deliveryEventId: e.eventId,
      })
    ).result;
  }
  async function refund(s: D.RewardSource, cumulative: number, suffix: string) {
    const e = {
      eventId: `refund-${suffix}`,
      orderKey: s.orderKey,
      occurredAt: time,
      kind: "MAIN_SHIPPING_REFUNDED" as const,
      cumulativeRefundedMainShippingMoneyCents: cumulative,
    };
    refunds.set(e.eventId, e);
    return (
      await service.adminRecordRefund(admin, {
        operationKey: key(`refund-${suffix}`),
        eventId: e.eventId,
      })
    ).result;
  }
  async function bank(
    c: D.WithdrawalCaseDTO,
    outcome: "PAID" | "FAILED" | "UNKNOWN",
    id: string,
    reference = "UNIQUE-SYNTHETIC-BANK"
  ) {
    const full = memory.state().cases.find(x => x.id === c.id)!;
    artifacts.set(id, {
      artifactId: id,
      sha256: "a".repeat(64),
      reviewedBy: 99,
      reviewedAt: time,
      caseId: c.id,
      bankAccountToken: full.safety.bank.bankAccountToken,
      bankReference: reference,
      grossMoneyCents: c.grossMoneyCents,
      withholdingMoneyCents: c.withholdingMoneyCents,
      otherDeductionMoneyCents: c.otherDeductionMoneyCents,
      netMoneyCents: c.netMoneyCents,
      outcome,
    });
    return (
      await service.adminRecordBankResult(admin, {
        operationKey: key(id),
        caseId: c.id,
        expectedRevision: c.revision,
        artifactId: id,
      })
    ).result;
  }
  async function apply(qty = 1000, suffix = "apply") {
    return (
      await service.applyWithdrawal(member, {
        operationKey: key(suffix),
        pointQty: qty,
      })
    ).result;
  }
  async function approve(c: D.WithdrawalCaseDTO) {
    return (
      await service.adminReviewWithdrawal(admin, {
        operationKey: key(`approve-${c.id}`),
        caseId: c.id,
        expectedRevision: c.revision,
        decision: "APPROVE",
      })
    ).result;
  }
  return {
    service,
    memory,
    deps,
    earn,
    release,
    refund,
    bank,
    apply,
    approve,
    payments,
    artifacts,
    time: (v: string) => {
      time = v;
    },
    safetyFailure: () => {
      safetyFailure = true;
    },
    mismatch: () => {
      mismatch = true;
    },
  };
}
describe("independent agent reward service synthetic only", () => {
  it.each([false, 'true', undefined])('master %j with all prep conditions cannot create earnings, spend or withdrawal', async master => {
    const f = fixture(); await f.release(await f.earn('master-existing'));
    f.memory.configure(s => { Object.assign(s.stage, { masterEnabled: master }); });
    const before = f.memory.state();
    await expect(f.earn('master-off-new')).rejects.toThrow('主開關');
    await expect(f.apply(1000, 'master-off-withdraw')).rejects.toThrow('主開關');
    await expect(f.service.consumeShipping(member, { operationKey: key('master-off-consume'), orderKey: 'shipping-master-off', pointQty: 1 })).rejects.toThrow('主開關');
    expect(f.memory.state()).toEqual(before);
    const status = await f.service.getMyStatus(member); expect(status.canWithdraw).toBe(false); expect(status.balances?.availablePointQty).toBe(1000);
    expect((await f.service.getMyContributions(member)).rows).toHaveLength(1);
    expect((await f.service.getLeaderboard(member, { period: 'YEARLY', year: 2026, index: 1 })).state).toBe('DISABLED');
  });
  it('master OFF preserves source release/refund, accepted expired review/batch/bank and confirmed replay without new writes', async () => {
    const f = fixture(); const pending = await f.earn('pending-off'); const accepted = await f.earn('accepted-off');
    await f.release(accepted); let c = await f.apply(1000, 'accepted-off');
    f.memory.configure(s => { Object.assign(s.stage, { masterEnabled: false, withdrawalEnabled: false, leaderboardEntryEnabled: false }); });
    f.time('2026-03-05T00:00:00.000Z');
    expect((await f.release(pending)).availablePointQty).toBe(1000);
    expect((await f.refund(pending, 10000000, 'off-full')).availablePointQty).toBe(0);
    const beforeReplay = f.memory.state(); expect(await f.apply(1000, 'accepted-off')).toEqual(c); expect(f.memory.state()).toEqual(beforeReplay);
    c = await f.approve(c); await f.service.adminExportBatch(admin, { operationKey: key('off-batch'), caseIds: [c.id] });
    c = (await f.service.getMyWithdrawals(member)).rows!.find(v => v.id === c.id)!;
    c = await f.bank(c, 'UNKNOWN', 'off-bank-unknown'); expect(c.status).toBe('UNKNOWN');
    await expect(f.bank(c, 'PAID', 'off-bank-wrong-ref', 'WRONG-NEW-REF')).rejects.toThrow('reference');
    c = await f.bank(c, 'PAID', 'off-bank-paid'); expect(c.status).toBe('PAID');
    expect(f.memory.state().sources.find(v => v.id === accepted.id)?.paidPointQty).toBe(1000);
  });
  it('master OFF refund of accepted reserve restores only original bucket after manual RETURN; readiness is not waived', async () => {
    const f=fixture(); const source=await f.earn('off-return'); await f.release(source); const c=await f.apply();
    f.memory.configure(s=>{ Object.assign(s.stage,{masterEnabled:false,withdrawalEnabled:false}); });
    await f.refund(source,10000000,'off-reserved-refund');
    await f.service.adminReviewWithdrawal(admin,{operationKey:key('off-return'),caseId:c.id,expectedRevision:1,decision:'RETURN',reason:'原退款已核對'});
    expect(f.memory.state().sources[0]).toMatchObject({availablePointQty:0,reservedPointQty:0,recoveryDuePointQty:0});
    f.memory.configure(s=>{s.stage.financialApproved=false;});
    const before=f.memory.state(); await expect(f.refund(source,10000000,'financial-still-off')).rejects.toThrow('金融stage'); expect(f.memory.state()).toEqual(before);
  });
  it("defaults deny writes, unknown balances and missing providers never fake available", async () => {
    const m = createMemoryAgentRewardsStore(),
      s = createAgentRewardsService(m.store);
    expect((await s.getMyStatus(member)).balances).toBeNull();
    expect((await s.getMyContributions(member)).rows).toBeNull();
    await expect(
      s.applyWithdrawal(member, {
        operationKey: key("disabled"),
        pointQty: 1000,
      })
    ).rejects.toThrow();
    expect(
      (
        await s.getOperationReceipt(member, {
          operationKey: key("disabled"),
          kind: "WITHDRAW",
        })
      ).state
    ).toBe("UNKNOWN");
  });
  it("fixes end boundary/gap forever; delayed release uses original event qualification", async () => {
    const f = fixture();
    const before = await f.earn("before", "2026-01-31T23:59:59.999Z");
    await expect(f.earn("end", "2026-02-01T00:00:00.000Z")).rejects.toThrow("星星老闆");
    await expect(f.earn("gap", "2026-02-04T23:59:59.999Z")).rejects.toThrow("星星老闆");
    const renewed = await f.earn("renewed", "2026-02-05T00:00:00.000Z");
    await expect(f.earn("unknown", "2026-01-15T00:00:00.000Z", 10000000, 1, false)).rejects.toThrow("證據");
    expect(before.eligibility).toBe("ELIGIBLE_COMMISSION");
    expect(f.memory.state().sources).toHaveLength(2);
    expect(f.memory.state().sources.every(s => s.eligibility === "ELIGIBLE_COMMISSION")).toBe(true);
    expect((await f.release(before)).availablePointQty).toBe(1000);
    expect(renewed.eligibility).toBe("ELIGIBLE_COMMISSION");
    await f.release(renewed);
    expect(
      (await f.service.getMyStatus(member)).balances?.withdrawablePointQty
    ).toBe(2000);
    await expect(
      f.service.applyWithdrawal(member, {
        operationKey: key("cannot-cash-gap"),
        pointQty: 2001,
      })
    ).rejects.toThrow();
  });
  it("historical or untrusted events cannot credit, integer unit floors independently of subscription money", async () => {
    const f = fixture();
    await expect(f.earn("old", "2025-12-31T23:59:59.999Z")).rejects.toThrow();
    const s = await f.earn("floor", undefined, 9999999);
    expect(s.netEarnedPointQty).toBe(999);
    await expect(f.earn("float", undefined, 9900.5)).rejects.toThrow();
    await expect(
      f.service.adminRecordPayment(member, {
        operationKey: key("forged"),
        eventId: "pay-floor",
      })
    ).rejects.toThrow();
    expect(f.memory.state().sources).toHaveLength(1);
  });
  it("unknown observation interval remains pending, configured observation enforces exact release", async () => {
    const f = fixture();
    f.memory.configure(s => {
      s.config.observationMs = null;
    });
    const s = await f.earn("unknown-observation");
    expect((await f.release(s)).pendingPointQty).toBe(1000);
    f.memory.configure(s => {
      s.config.observationMs = 1000;
    });
    const s2 = await f.earn("known-observation");
    f.time("2026-02-06T00:00:00.999Z");
    expect(
      (await f.release(s2, "2026-02-06T00:00:00.000Z")).availablePointQty
    ).toBe(0);
    f.time("2026-02-06T00:00:01.000Z");
    expect(
      (await f.release(s2, "2026-02-06T00:00:00.000Z", "-retry"))
        .availablePointQty
    ).toBe(1000);
  });
  it("cumulative net basis recalculates floor difference, cannot repeat or lower refund", async () => {
    const f = fixture();
    const s = await f.earn("refund-floor", undefined, 9999999);
    await f.release(s);
    expect((await f.refund(s, 1, "r1")).netEarnedPointQty).toBe(999);
    expect((await f.refund(s, 9999, "r2")).netEarnedPointQty).toBe(999);
    expect((await f.refund(s, 10000, "r3")).netEarnedPointQty).toBe(998);
    expect(f.memory.state().sources[0].reversedPointQty).toBe(1);
    await expect(f.refund(s, 9999, "backwards")).rejects.toThrow();
  });
  it("safety not configured, mismatched purchaser/bank, missing tax and threshold deny atomically", async () => {
    const f = fixture();
    await f.release(await f.earn("safety"));
    await expect(f.apply(999)).rejects.toThrow();
    const noSafety = createAgentRewardsService(f.memory.store, {
      events: f.deps.events,
      clock: f.deps.clock,
    });
    await expect(
      noSafety.applyWithdrawal(member, {
        operationKey: key("no-provider"),
        pointQty: 1000,
      })
    ).rejects.toThrow();
    f.mismatch();
    await expect(f.apply()).rejects.toThrow();
    expect(f.memory.state().cases).toHaveLength(0);
    expect(f.memory.state().sources[0].reservedPointQty).toBe(0);
  });
  it("reserve+case same TX, prevents double use/concurrent overspend and restores after review return", async () => {
    const f = fixture();
    await f.release(await f.earn("reserve"));
    const results = await Promise.allSettled([
      f.apply(1000, "race-a"),
      f.apply(1000, "race-b"),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const c = f.memory.state().cases[0];
    await expect(
      f.service.consumeShipping(member, {
        operationKey: key("consume-frozen"),
        orderKey: "shipping-1",
        pointQty: 1,
      })
    ).rejects.toThrow();
    f.time("2026-03-05T00:00:00.000Z");
    await expect(f.apply(1000, "expired-new")).rejects.toThrow();
    const returned = await f.service.adminReviewWithdrawal(admin, {
      operationKey: key("return"),
      caseId: c.id,
      expectedRevision: 0,
      decision: "RETURN",
      reason: "需重新核對",
    });
    expect(returned.result.status).toBe("RETURNED");
    expect(f.memory.state().sources[0].availablePointQty).toBe(1000);
    expect(
      (await f.service.getMyStatus(member)).balances?.withdrawablePointQty
    ).toBe(1000);
    expect((await f.service.getMyStatus(member)).canWithdraw).toBe(false);
  });
  it("expiry preserves accepted case, recon CSV not execution, UNKNOWN preserves reserve and forbids new ref", async () => {
    const f = fixture();
    await f.release(await f.earn("bank"));
    let c = await f.apply();
    f.time("2026-03-05T00:00:00.000Z");
    c = await f.approve(c);
    const batch = (
      await f.service.adminExportBatch(admin, {
        operationKey: key("batch"),
        caseIds: [c.id],
      })
    ).result;
    expect(batch.executableBankFile).toBe(false);
    expect(batch.csv).not.toContain("bank-token");
    c = (await f.service.getMyWithdrawals(member)).rows![0];
    c = await f.bank(c, "UNKNOWN", "artifact-unknown");
    expect(f.memory.state().sources[0].reservedPointQty).toBe(1000);
    await expect(
      f.bank(c, "PAID", "artifact-new-ref", "NEW-PAYMENT-REF")
    ).rejects.toThrow();
    await expect(
      f.service.adminReviewWithdrawal(admin, {
        operationKey: key("unknown-return"),
        caseId: c.id,
        expectedRevision: c.revision,
        decision: "RETURN",
        reason: "不可當未知為失敗",
      })
    ).rejects.toThrow();
    c = await f.bank(c, "PAID", "artifact-paid");
    expect(c.status).toBe("PAID");
    expect(f.memory.state().sources[0].paidPointQty).toBe(1000);
    expect(
      JSON.stringify((await f.service.getMyWithdrawals(member)).rows)
    ).not.toMatch(/subject-|bank-token|private-doc/);
  });
  it("refund of reserved amount holds case and return cancels recovery without creating spendable points", async () => {
    const f = fixture();
    const s = await f.earn("reserved-refund");
    await f.release(s);
    const c = await f.apply();
    await f.refund(s, 10000000, "reserved-full");
    expect(f.memory.state().cases[0].status).toBe("HOLD");
    expect(f.memory.state().sources[0].recoveryDuePointQty).toBe(1000);
    await expect(f.approve({ ...c, revision: 1 })).rejects.toThrow();
    await f.service.adminReviewWithdrawal(admin, {
      operationKey: key("hold-return"),
      caseId: c.id,
      expectedRevision: 1,
      decision: "RETURN",
      reason: "來源已全部退款",
    });
    expect(f.memory.state().sources[0].availablePointQty).toBe(0);
    expect(f.memory.state().sources[0].recoveryDuePointQty).toBe(0);
  });
  it("receipt failure/commit failure rolls back and restored service resolves original receipt", async () => {
    const f = fixture();
    await f.release(await f.earn("rollback"));
    f.memory.setFailReceipt(true);
    await expect(f.apply()).rejects.toThrow("RECEIPT");
    expect(f.memory.state().cases).toHaveLength(0);
    f.memory.setFailReceipt(false);
    f.memory.setFailCommit(true);
    await expect(f.apply()).rejects.toThrow("COMMIT");
    expect(f.memory.state().sources[0].reservedPointQty).toBe(0);
    f.memory.setFailCommit(false);
    const c = await f.apply();
    const restored = createAgentRewardsService(f.memory.store, f.deps);
    expect(
      (
        await restored.getOperationReceipt(member, {
          operationKey: key("apply"),
          kind: "WITHDRAW",
        })
      ).state
    ).toBe("CONFIRMED");
    expect(
      (
        await restored.applyWithdrawal(member, {
          operationKey: key("apply"),
          pointQty: 1000,
        })
      ).result
    ).toEqual(c);
    expect(f.memory.state().cases).toHaveLength(1);
  });
  it("contribution only returns own invitation ledger with masks, opaque customer filters and Taipei month", async () => {
    const f = fixture();
    await f.earn("own", "2026-01-31T15:59:59.999Z");
    await f.earn("other", undefined, 10000000, 2);
    await f.earn("feb", "2026-01-31T16:00:00.000Z");
    const page = await f.service.getMyContributions(member, {
      year: 2026,
      month: 1,
      limit: 1,
    });
    expect(page.rows).toHaveLength(1);
    expect(page.rows![0].customerKey).toBe("opaque-customer-1");
    const otherKey = await f.service.getMyContributions(member, {
      customerKey: "opaque-customer-2",
    });
    expect(otherKey.rows).toEqual([]);
    expect(JSON.stringify(page)).not.toMatch(
      /ownerId|customerId|orderKey|relationKey/
    );
    expect((await f.service.getMyContributions(other)).rows).toHaveLength(1);
  });
  it("Taipei month/quarter/year boundaries exact, ranking earned not balances and pending/gap excluded", async () => {
    const f = fixture();
    expect(rankBounds("MONTHLY", 2026, 2)).toEqual({
      startAt: "2026-01-31T16:00:00.000Z",
      endAt: "2026-02-28T16:00:00.000Z",
    });
    expect(rankBounds("QUARTERLY", 2026, 1).endAt).toBe(
      "2026-03-31T16:00:00.000Z"
    );
    expect(rankBounds("YEARLY", 2026, 1).endAt).toBe(
      "2026-12-31T16:00:00.000Z"
    );
    const own = await f.earn("rank-own"),
      theirs = await f.earn("rank-other", undefined, 10000000, 2);
    await f.release(own);
    await f.release(theirs);
    await f.earn("rank-pending");
    await expect(f.earn("rank-gap", "2026-02-01T00:00:00.000Z")).rejects.toThrow();
    await f.service.saveLeaderboardPreference(member, {
      operationKey: key("optin-own"),
      optedIn: true,
    });
    await f.service.saveLeaderboardPreference(other, {
      operationKey: key("optin-other"),
      optedIn: true,
    });
    const query = {
      period: "MONTHLY" as const,
      year: 2026,
      index: 1,
      limit: 1,
    };
    let rank = await f.service.getLeaderboard(member, query);
    expect(rank.rows[0].rank).toBe(1);
    expect(rank.myRank?.netEarnedPointQty).toBe(1000);
    const next = await f.service.getLeaderboard(member, {
      ...query,
      cursor: rank.nextCursor!,
    });
    expect(next.rows[0].rank).toBe(1);
    expect(next.rows[0].agentKey).not.toBe(rank.rows[0].agentKey);
    await f.service.consumeShipping(member, {
      operationKey: key("consume-rank"),
      orderKey: "shipping-123",
      pointQty: 1000,
    });
    expect(
      (await f.service.getLeaderboard(member, query)).myRank?.netEarnedPointQty
    ).toBe(1000);
    await f.refund(own, 10000, "rank-refund");
    rank = await f.service.getLeaderboard(member, query);
    expect(rank.myRank?.netEarnedPointQty).toBe(999);
    expect(rank.myRank?.rank).toBe(2);
    expect(JSON.stringify(rank.rows)).not.toMatch(
      /ownerId|availablePointQty|bank|subject/
    );
  });
  it("empty is honest, nonoptin hidden, disabled no rank, strict API ownership", async () => {
    const f = fixture(),
      query = { period: "YEARLY" as const, year: 2026, index: 1 };
    expect((await f.service.getLeaderboard(member, query)).rows).toEqual([]);
    await f.release(await f.earn("hidden"));
    const hidden = await f.service.getLeaderboard(member, query);
    expect(hidden.rows).toEqual([]);
    expect(hidden.myRank?.optedIn).toBe(false);
    f.memory.configure(s => {
      s.config.leaderboardEnabled = false;
    });
    expect((await f.service.getLeaderboard(member, query)).state).toBe(
      "DISABLED"
    );
    await expect(
      f.service.getMyContributions(member, { ownerId: 2 } as never)
    ).rejects.toThrow();
    await expect(
      f.service.getOperationReceipt(member, {
        operationKey: key("admin"),
        kind: "BANK_RESULT",
      })
    ).rejects.toThrow();
    await expect(
      f.service.getLeaderboard(member, { ...query, index: 2 })
    ).rejects.toThrow();
  });
  it("same shipping order cannot consume again under a new operation key", async () => {
    const f = fixture(); await f.release(await f.earn("consume-once", undefined, 20000000));
    await f.service.consumeShipping(member, { operationKey: key("consume-first"), orderKey: "shipping-once", pointQty: 1000 });
    await expect(f.service.consumeShipping(member, { operationKey: key("consume-new-key"), orderKey: "shipping-once", pointQty: 1000 })).rejects.toThrow("DUP_CONSUMPTION");
    expect(f.memory.state().sources[0].availablePointQty).toBe(1000);
  });
  it("UNKNOWN plus refund still cannot release reserve by review; only original bank artifact FAILED resolves", async () => {
    const f = fixture(); const source = await f.earn("unknown-refund"); await f.release(source); let c = await f.approve(await f.apply());
    await f.service.adminExportBatch(admin, { operationKey: key("unknown-refund-batch"), caseIds: [c.id] });
    c = (await f.service.getMyWithdrawals(member)).rows![0]; c = await f.bank(c, "UNKNOWN", "unknown-refund-artifact");
    await f.refund(source, 10000000, "unknown-all"); c = (await f.service.getMyWithdrawals(member)).rows![0];
    expect(c.status).toBe("UNKNOWN");
    await expect(f.service.adminReviewWithdrawal(admin, { operationKey: key("bad-unknown-return"), caseId: c.id, expectedRevision: c.revision, decision: "RETURN", reason: "結果仍未知" })).rejects.toThrow();
    c = await f.bank(c, "FAILED", "unknown-refund-failed"); expect(c.status).toBe("RETURNED");
    expect(f.memory.state().sources[0].availablePointQty).toBe(0); expect(f.memory.state().sources[0].reservedPointQty).toBe(0);
  });
  it("unique bank reference cannot pay two cases; paid refund records recovery without erasing history", async () => {
    const f = fixture(); const s = await f.earn("paid-first", "2026-01-14T00:00:00.000Z"); await f.release(s); await f.release(await f.earn("paid-second"));
    const first = await f.approve(await f.apply(1000, "first")), second = await f.approve(await f.apply(1000, "second"));
    await f.service.adminExportBatch(admin, { operationKey: key("two-cases-batch"), caseIds: [first.id, second.id] });
    const cases = (await f.service.getMyWithdrawals(member)).rows!; await f.bank(cases.find(c => c.id === first.id)!, "PAID", "first-paid");
    await expect(f.bank(cases.find(c => c.id === second.id)!, "PAID", "second-paid")).rejects.toThrow("DUP_BANK_REFERENCE");
    expect(f.memory.state().cases.find(c => c.id === second.id)!.status).toBe("APPROVED");
    await f.refund(s, 10000000, "paid-full");
    const source = f.memory.state().sources.find(x => x.id === s.id)!; expect(source.netEarnedPointQty).toBe(0); expect(source.paidPointQty).toBe(1000); expect(source.recoveryDuePointQty).toBe(1000);
    await expect(f.apply(1000, "recovery-hold-new")).rejects.toThrow();
  });
});
