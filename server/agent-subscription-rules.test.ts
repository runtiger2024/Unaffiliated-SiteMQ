import { describe, it, expect } from "vitest";
import { defaultAgentConfig, agentConfigSchema, createAgentPurchaseInput, reviewAgentPurchaseInput } from "../shared/agentSubscription";
import { addTaipeiCalendarMonths, grantAgentPeriod, agentPeriodState, cashCapabilityBlockers, commissionPoints, parseAgentConfig, parseAgentStage } from "./services/agentSubscriptionRules";

describe("agent subscription: pure modern Asia/Taipei calendar rules", () => {
  it.each([
    ["2026-01-31T12:00:00.000+08:00", 1, "2026-02-28T04:00:00.000Z"],
    ["2024-01-31T12:00:00.000+08:00", 1, "2024-02-29T04:00:00.000Z"],
    ["2024-02-29T23:59:59.123+08:00", 12, "2025-02-28T15:59:59.123Z"],
    ["2026-11-30T00:00:00.000+08:00", 3, "2027-02-27T16:00:00.000Z"],
    ["2026-12-31T08:00:00.000+08:00", 1, "2027-01-31T00:00:00.000Z"],
    // UTC January 30 but Taipei January 31; must clamp the Taipei day.
    ["2026-01-30T17:01:02.003Z", 1, "2026-02-27T17:01:02.003Z"],
    ["2026-08-31T16:00:00.000Z", 3, "2026-11-30T16:00:00.000Z"],
  ] as const)("calendar %s + %s months", (input, months, output) => expect(addTaipeiCalendarMonths(input, months)).toBe(output));
  it("renews at max(now,end), including expired renewal", () => {
    const future = [{ purchaseId: 1, startAt: "2026-01-01T00:00:00.000Z", endAt: "2026-02-01T00:00:00.000Z" }];
    expect(grantAgentPeriod(2, "2026-01-15T00:00:00.000Z", future, 1).startAt).toBe(future[0].endAt);
    expect(grantAgentPeriod(2, "2026-03-15T00:00:00.000Z", future, 1).startAt).toBe("2026-03-15T00:00:00.000Z");
  });
  it("is half-open and expires on query, without a cron or role", () => {
    const p = [{ purchaseId: 1, startAt: "2026-01-01T00:00:00.000Z", endAt: "2026-02-01T00:00:00.000Z" }];
    expect(agentPeriodState(p, "2026-01-01T00:00:00.000Z").state).toBe("ACTIVE");
    expect(agentPeriodState(p, "2026-01-31T23:59:59.999Z").state).toBe("ACTIVE");
    expect(agentPeriodState(p, p[0].endAt).state).toBe("EXPIRED");
    expect(agentPeriodState([], p[0].startAt).state).toBe("INACTIVE");
    expect(agentPeriodState(p, "2025-12-01T00:00:00.000Z").state).toBe("INACTIVE");
  });
  it("rejects invalid/historical dates or unsupported intervals", () => {
    expect(() => addTaipeiCalendarMonths("bad", 1)).toThrow();
    expect(() => addTaipeiCalendarMonths("1960-01-01", 1)).toThrow();
    expect(() => addTaipeiCalendarMonths("2026-01-01", 2 as 1)).toThrow();
  });
});
describe("agent subscription: config/integer/eligibility contracts", () => {
  it("missing config is disabled draft with explicitly confirmed policy B", () => {
    for (const raw of [null, undefined]) {
      const v = parseAgentConfig(raw);
      expect(v.revision).toBe(0); expect(v.config.enabled).toBe(false);
      expect(v.config.settlementPolicy).toBe("B_ELIGIBLE_SOURCES");
      expect(v.config.plans.MONTHLY).toEqual({ enabled: false, moneyCents: 9900 });
      expect(v.config.plans.QUARTERLY.moneyCents).toBeNull(); expect(v.config.plans.YEARLY.moneyCents).toBe(360000);
    }
    for (const raw of [{}, "", "{}", { revision: 0, config: {} }]) expect(() => parseAgentConfig(raw)).toThrow();
    expect(parseAgentStage({})).toEqual({ subscriptionsEnabled: false, financialStageApproved: false, schemaDeclaredVersion: 0 });
    expect(parseAgentStage({ agentSubscriptionsEnabled: "true" }).subscriptionsEnabled).toBe(false);
  });
  it("plans are independently priced and cannot enable null price", () => {
    const c = defaultAgentConfig().config;
    c.plans.QUARTERLY.enabled = true;
    expect(agentConfigSchema.safeParse(c).success).toBe(false);
    c.plans.QUARTERLY.moneyCents = 21500; c.plans.YEARLY.moneyCents = 67800;
    expect(agentConfigSchema.parse(c).plans.QUARTERLY.moneyCents).toBe(21500);
    expect(agentConfigSchema.parse(c).plans.MONTHLY.enabled).toBe(false);
  });
  it("checks 999 vs 1000, expired, and UNDECIDED; never claims payout connected", () => {
    const c = defaultAgentConfig().config;
    expect(cashCapabilityBlockers(c, true, 999)).toContain("BELOW_MINIMUM_POINTS");
    expect(cashCapabilityBlockers(c, true, 1000)).not.toContain("BELOW_MINIMUM_POINTS");
    expect(cashCapabilityBlockers(c, true, 1000)).not.toContain("SETTLEMENT_POLICY_UNDECIDED");
    c.settlementPolicy = "UNDECIDED";
    expect(cashCapabilityBlockers(c, true, 1000)).toContain("SETTLEMENT_POLICY_UNDECIDED");
    c.settlementPolicy = "A_ALL_AVAILABLE";
    expect(cashCapabilityBlockers(c, false, 1000)).toContain("NOT_ACTIVE_AGENT");
    expect(cashCapabilityBlockers(c, true, 1000)).toContain("CASH_PAYMENT_NOT_CONNECTED");
    expect(() => cashCapabilityBlockers(c, true, 999.5)).toThrow();
  });
  it("floors commission exactly without writing wallets", () => {
    expect(commissionPoints(999, 100)).toBe(9); expect(commissionPoints(1000, 100)).toBe(10);
    expect(commissionPoints(Number.MAX_SAFE_INTEGER, 10000)).toBe(Number.MAX_SAFE_INTEGER);
    for (const n of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(() => commissionPoints(n, 100)).toThrow();
    expect(() => commissionPoints(1000, 10001)).toThrow();
  });
  it.each([9900.1, -1, "9900", Number.MAX_SAFE_INTEGER + 1])("rejects non-integer price %s", price => {
    expect(createAgentPurchaseInput.safeParse({ operationKey: "synthetic-create-01", expectedRevision: 0, planCode: "MONTHLY", expectedMoneyCents: price, acceptedTermsVersion: "v1" }).success).toBe(false);
  });
  it("requires real review attestation and a customer rejection reason", () => {
    const base = { operationKey: "synthetic-review-01", purchaseId: 1, expectedRevision: 1, expectedProofEventId: 1 };
    expect(reviewAgentPurchaseInput.safeParse({ ...base, decision: "APPROVE" }).success).toBe(false);
    expect(reviewAgentPurchaseInput.safeParse({ ...base, decision: "REJECT", customerReason: " " }).success).toBe(false);
  });
});
