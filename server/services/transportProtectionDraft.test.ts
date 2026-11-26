import { describe, expect, it, vi } from "vitest";
import {
  defaultProtectionDraft, estimateProtectionLossLocally, inspectProtectionDraftAvailability,
  isLocalProtectionConsentCurrent, previewProtectionLocally, protectionDraftCapability,
  protectionFreightBasis, recordLocalProtectionConsent, requireProtectionPersistence,
  reviseProtectionDraft, submitProtectionApplicationLocally, transitionProtectionApplicationLocally,
  validateProtectionDraft, validateProtectionPreview, validateProtectionLocalApplication,
} from "./transportProtectionDraft";
import {
  TRANSPORT_PROTECTION_COPY, TRANSPORT_PROTECTION_NAME,
  type ConfirmedProtectionFreightSource, type ProtectionDraftConfig, type ProtectionDraftEdit,
  type ProtectionPriorSettlement,
} from "../../shared/transportProtectionDraft";

function configured(overrides: Partial<ProtectionDraftEdit> = {}): ProtectionDraftConfig {
  return reviseProtectionDraft(defaultProtectionDraft(), 0, {
    status: "DRAFT", rateVersion: "synthetic-rate-v2", rateBps: 200,
    minimumFeeCents: 0, maximumFeeCents: 100000, maximumLossCents: 100000,
    termsVersion: "synthetic-terms-v2", termsStatus: "DRAFT",
    termsText: "本機測試條款，僅計算主運費，不賠商品價值，不代表核准或保證賠付。", ...overrides,
  });
}
function edit(config: ProtectionDraftConfig, overrides: Partial<ProtectionDraftEdit> = {}): ProtectionDraftEdit {
  return { status: config.status, rateVersion: config.rateVersion, rateBps: config.rateBps,
    minimumFeeCents: config.minimumFeeCents, maximumFeeCents: config.maximumFeeCents,
    maximumLossCents: config.maximumLossCents, termsVersion: config.termsVersion,
    termsStatus: config.termsStatus, termsText: config.termsText, ...overrides };
}
function source(overrides: Partial<ConfirmedProtectionFreightSource> = {}): ConfirmedProtectionFreightSource {
  return { source: "CONFIRMED_PRIMARY_FREIGHT_V1", provenance: "SYNTHETIC_LOCAL", status: "CONFIRMED",
    quoteId: "synthetic-quote", shipmentId: "synthetic-shipment", quoteRevision: 3, currency: "TWD", splitConfirmed: true,
    ratedMainFreightCents: 100000, minimumTopUpCents: 0, memberMainDiscountCents: 0, pointsDiscountCents: 10000,
    excluded: { goodsValueCents: 2000000, taxesCents: 50000, deliveryRemoteCents: 50000,
      oversizeOverweightCents: 50000, otherServiceCents: 50000, paymentFeeCents: 50000 },
    finalUnits: [{ unitId: "A", ratedMainFreightCents: 40000 }, { unitId: "B", ratedMainFreightCents: 60000 }], ...overrides };
}
function prior(): ProtectionPriorSettlement[] {
  return ["A", "B"].map(unitId => ({ unitId, claimedCashCents: 0, refundedCashCents: 0, reservedCashCents: 0,
    claimedPointsValueCents: 0, refundedPointsValueCents: 0, reservedPointsValueCents: 0 }));
}
function preview() { return previewProtectionLocally(configured(), source(), "NONE"); }
const accepted = { selected: true, acknowledgedPaidNature: true, acknowledgedFreightOnly: true, acknowledgedExistingLiability: true };
const owner = { id: "local-customer", role: "CUSTOMER" as const };
const admin = { id: "local-admin", role: "ADMIN" as const };
function application() {
  const p = preview();
  return submitProtectionApplicationLocally({ preview: p, consent: recordLocalProtectionConsent(p, accepted), ownerId: owner.id,
    operationKey: "synthetic-submit-0001", customerReason: "請協助調查合成測試的遺失終包。" }, owner);
}

describe("transport protection draft isolation and non-bypassable closed capability", () => {
  it("uses an empty DB/mail/provider environment without network or application imports", () => {
    expect(process.env.NODE_ENV).toBe("test");
    for (const key of ["DATABASE_URL", "PG_TEST_URL", "SMTP_HOST", "SENDGRID_API_KEY", "BUILT_IN_FORGE_API_KEY", "LINE_CHANNEL_ACCESS_TOKEN", "CLOUDINARY_URL", "ECPAY_HASH_KEY", "NEWEBPAY_HASH_KEY"]) expect(process.env[key]).toBeUndefined();
  });
  it("defaults disabled with unknown pricing, no invented zero or free offer", () => {
    const c = defaultProtectionDraft();
    expect(c).toMatchObject({ name: "運輸遺失保障", enabled: false, status: "DRAFT", rateBps: null,
      minimumFeeCents: null, maximumFeeCents: null, maximumLossCents: null, termsStatus: "DRAFT" });
    expect(protectionDraftCapability(c)).toMatchObject({ canOffer: false, canCharge: false, canConfirmCoverage: false, canPay: false });
    expect(() => previewProtectionLocally(c, source(), "NONE")).toThrow("尚未完整設定");
  });
  it.each([
    { enabled: true }, { name: "運輸服務" }, { status: "READY" }, { termsStatus: "APPROVED" },
    { enableByRenaming: true }, { legallyApproved: true }, { insurerConfirmed: true },
    { scopeDisclosure: "商品也賠" }, { paidNatureDisclosure: "免費協助" }, { existingLiabilityDisclosure: "未買不賠" },
  ])("rejects toggle/name/approval/disclosure bypass %#", patch => {
    const raw = { ...configured(), ...patch };
    expect(() => validateProtectionDraft(raw)).toThrow();
    expect(protectionDraftCapability(raw)).toMatchObject({ canOffer: false, canCharge: false });
    expect(protectionDraftCapability(raw).blockers).toContain("CONFIG_INVALID");
  });
  it("renaming fields cannot be added through the editable management model", () => {
    expect(() => reviseProtectionDraft(configured(), 1, { ...edit(configured()), enableByRenaming: true } as ProtectionDraftEdit)).toThrow("改名或開關");
  });
  it("review requested is still draft-only, never ready or payable", () => {
    const c = configured({ status: "REVIEW_REQUESTED", termsStatus: "REVIEW_REQUESTED" });
    expect(protectionDraftCapability(c).blockers).toEqual(expect.arrayContaining(["DRAFT_ONLY", "DISABLED", "STATUS_NOT_READY", "TERMS_NOT_READY", "WRITTEN_AUTHORIZATION_NOT_INTEGRATED"]));
    expect(protectionDraftCapability(c).canOffer).toBe(false);
  });
  it("never string-coerces array or object states into a ready draft", () => {
    expect(() => validateProtectionDraft({ ...configured(), status: ["DRAFT"] })).toThrow();
    expect(() => validateProtectionDraft({ ...configured(), termsStatus: { toString: () => "DRAFT" } })).toThrow();
  });
  it("makes zero catalog/table calls without a schema declaration", async () => {
    const catalogProbe = vi.fn(() => Promise.reject(new Error("forbidden")));
    const c = await inspectProtectionDraftAvailability({ config: configured(), catalogProbe });
    expect(c.blockers).toContain("SCHEMA_NOT_DECLARED"); expect(catalogProbe).not.toHaveBeenCalled();
  });
  it("missing tables and failed probes fail closed without protection table reads", async () => {
    const missing = vi.fn(async () => ({ draftConfigTable: false, applicationsTable: false }));
    expect((await inspectProtectionDraftAvailability({ schemaDeclaredVersion: 1, catalogProbe: missing })).blockers).toContain("SCHEMA_MISSING");
    expect(missing).toHaveBeenCalledTimes(1);
    expect((await inspectProtectionDraftAvailability({ schemaDeclaredVersion: 1 })).blockers).toContain("PERSISTENCE_UNAVAILABLE");
    expect((await inspectProtectionDraftAvailability({ schemaDeclaredVersion: 1, catalogProbe: async () => { throw new Error("missing catalog"); } })).canOffer).toBe(false);
  });
  it("all tables existing and a caller approval bool still cannot enable offers", async () => {
    const capability = await inspectProtectionDraftAvailability({ schemaDeclaredVersion: 1, config: configured(),
      catalogProbe: async () => ({ draftConfigTable: true, applicationsTable: true }) });
    expect(capability).toMatchObject({ canOffer: false, canCharge: false, canConfirmCoverage: false, canPay: false });
    expect(() => requireProtectionPersistence()).toThrow("沒有存入正式資料");
  });
  it("never hides paid assumption or removes ordinary transport responsibility", () => {
    expect(TRANSPORT_PROTECTION_NAME).toBe("運輸遺失保障");
    expect(defaultProtectionDraft().termsText).toContain(TRANSPORT_PROTECTION_COPY.paidNature);
    expect(defaultProtectionDraft().existingLiabilityDisclosure).toContain("未選購不影響");
    expect(defaultProtectionDraft().scopeDisclosure).toContain("不包含商品價值");
  });
});

describe("exact main freight basis and local percentage preview", () => {
  it("uses real primary freight before points, excludes all other fees and goods", () => {
    const p = preview();
    expect(p.basis).toMatchObject({ primaryFreightCents: 100000, cashFreightCents: 90000, pointsDiscountCents: 10000 });
    expect(p.feeCents).toBe(2000);
    expect(p).toMatchObject({ kind: "LOCAL_SYNTHETIC_PREVIEW", draftOnly: true, canOffer: false, canCharge: false });
    const changedExcluded = source({ excluded: { ...source().excluded, goodsValueCents: Number.MAX_SAFE_INTEGER, taxesCents: 1 } });
    expect(previewProtectionLocally(configured(), changedExcluded, "NONE").feeCents).toBe(p.feeCents);
  });
  it("splits minimum top-up, main member discount and points in exact frozen cents", () => {
    const s = source({ minimumTopUpCents: 10001, memberMainDiscountCents: 10000, pointsDiscountCents: 10001 });
    const basis = protectionFreightBasis(s);
    expect(basis.primaryFreightCents).toBe(Number(BigInt(s.ratedMainFreightCents) + BigInt(s.minimumTopUpCents) - BigInt(s.memberMainDiscountCents)));
    const sum = (key: keyof typeof basis.units[number]) => basis.units.reduce((n, row) => n + BigInt(row[key]), 0n);
    expect(sum("minimumTopUpCents")).toBe(BigInt(s.minimumTopUpCents));
    expect(sum("memberMainDiscountCents")).toBe(BigInt(s.memberMainDiscountCents));
    expect(sum("pointsDiscountCents")).toBe(BigInt(s.pointsDiscountCents));
    expect(sum("cashFreightCents")).toBe(BigInt(basis.cashFreightCents));
    expect(sum("primaryFreightCents")).toBe(BigInt(basis.primaryFreightCents));
  });
  it("breaks equal remainder ties by ID, never incoming box order", () => {
    const s = source({ ratedMainFreightCents: 3, minimumTopUpCents: 1, pointsDiscountCents: 1,
      finalUnits: [{ unitId: "C", ratedMainFreightCents: 1 }, { unitId: "A", ratedMainFreightCents: 1 }, { unitId: "B", ratedMainFreightCents: 1 }] });
    const a = protectionFreightBasis(s), b = protectionFreightBasis({ ...s, finalUnits: [...s.finalUnits].reverse() });
    expect(a).toEqual(b); expect(a.units.find(row => row.unitId === "A")!.minimumTopUpCents).toBe(1);
    expect(a.units.find(row => row.unitId === "A")!.pointsDiscountCents).toBe(1);
  });
  it.each([null, undefined, { totalCost: 100000 }, { ...source(), splitConfirmed: false }, { ...source(), source: "AGGREGATE_TOTAL" }])("unknown source is not zero %#", raw => {
    expect(() => previewProtectionLocally(configured(), raw, "NONE")).toThrow();
  });
  it.each(["PENDING", "PACKING_REQUIRED", "DRAFT"])("unconfirmed %s never previews", status => {
    expect(() => previewProtectionLocally(configured(), { ...source(), status }, "NONE")).toThrow("尚未核定");
  });
  it("refuses operational data, unknown amount fields, and unsupported currency", () => {
    expect(() => previewProtectionLocally(configured(), { ...source(), provenance: "SERVER_CONFIRMED" }, "NONE")).toThrow("本機合成");
    expect(() => protectionFreightBasis({ ...source(), totalCost: 1 })).toThrow();
    expect(() => protectionFreightBasis({ ...source(), currency: "USD" })).toThrow();
  });
  it.each([null, undefined, -1, 1.2, NaN, Infinity, "100000", Number.MAX_SAFE_INTEGER + 1])("rejects invalid amount %# before arithmetic", ratedMainFreightCents => {
    expect(() => protectionFreightBasis({ ...source(), ratedMainFreightCents })).toThrow();
  });
  it("rejects missing/mismatched/duplicate allocations and over-redemption", () => {
    expect(() => protectionFreightBasis(source({ finalUnits: [] }))).toThrow();
    expect(() => protectionFreightBasis(source({ finalUnits: [{ unitId: "A", ratedMainFreightCents: 1 }] }))).toThrow();
    expect(() => protectionFreightBasis(source({ finalUnits: [{ unitId: "A", ratedMainFreightCents: 40000 }, { unitId: "A", ratedMainFreightCents: 60000 }] }))).toThrow();
    expect(() => protectionFreightBasis(source({ memberMainDiscountCents: 100001 }))).toThrow();
    expect(() => protectionFreightBasis(source({ pointsDiscountCents: 100001 }))).toThrow();
    expect(() => protectionFreightBasis(source({ ratedMainFreightCents: 0, minimumTopUpCents: 1, pointsDiscountCents: 0, finalUnits: [{ unitId: "A", ratedMainFreightCents: 0 }] }))).toThrow("低消分攤");
  });
  it("explicit confirmed zero is allowed and has no minimum fee", () => {
    const c = configured({ minimumFeeCents: 100, maximumFeeCents: 1000 });
    const s = source({ ratedMainFreightCents: 0, pointsDiscountCents: 0, finalUnits: [{ unitId: "A", ratedMainFreightCents: 0 }] });
    expect(previewProtectionLocally(c, s, "NONE").feeCents).toBe(0);
  });
  it.each([2499, 2500, 2501])("rounds HALF_UP_CENT with integer/BigInt at %i cents", amount => {
    const s = source({ ratedMainFreightCents: amount, pointsDiscountCents: 0, finalUnits: [{ unitId: "A", ratedMainFreightCents: amount }] });
    const p = previewProtectionLocally(configured({ rateBps: 2 }), s, "NONE");
    expect(p.feeCents).toBe(Number((BigInt(amount) * 2n + 5000n) / 10000n));
  });
  it("applies explicit fee minimum and maximum separately from loss limit", () => {
    expect(previewProtectionLocally(configured({ minimumFeeCents: 3000 }), source(), "NONE").feeCents).toBe(3000);
    expect(previewProtectionLocally(configured({ maximumFeeCents: 1000 }), source(), "NONE").feeCents).toBe(1000);
    expect(() => configured({ minimumFeeCents: 3000, maximumFeeCents: 1000 })).toThrow("最低費用");
  });
  it("uses BigInt for products above JS safe integer while preserving exact wire cents", () => {
    const amount = Number.MAX_SAFE_INTEGER;
    const s = source({ ratedMainFreightCents: amount, pointsDiscountCents: 0, finalUnits: [{ unitId: "A", ratedMainFreightCents: amount }] });
    const c = configured({ rateBps: 9999, maximumFeeCents: amount, maximumLossCents: amount });
    expect(previewProtectionLocally(c, s, "NONE").feeCents).toBe(Number((BigInt(amount) * 9999n + 5000n) / 10000n));
    expect(() => protectionFreightBasis({ ...s, minimumTopUpCents: 1 })).toThrow("超出");
  });
  it.each(["SELECTED", "PENDING_PAYMENT", "PENDING_CONFIRMATION", "CONFIRMED", "UNKNOWN", undefined])("no double protection or unknown-state fallback %s", state => {
    expect(() => previewProtectionLocally(configured(), source(), state as "NONE")).toThrow("不能重複");
  });
  it("preserves every cent in 100 deterministic uneven allocation scenarios", () => {
    for (let i = 1; i <= 100; i++) {
      const a = BigInt(i) * 177n, b = BigInt(i) * 359n + 1n, c = BigInt(i) * 919n + 3n;
      const rated = a + b + c, top = BigInt(i) * 13n, discount = rated / 7n, pts = rated / 5n;
      const basis = protectionFreightBasis(source({ ratedMainFreightCents: Number(rated), minimumTopUpCents: Number(top),
        memberMainDiscountCents: Number(discount), pointsDiscountCents: Number(pts),
        finalUnits: [{ unitId: "A", ratedMainFreightCents: Number(a) }, { unitId: "B", ratedMainFreightCents: Number(b) }, { unitId: "C", ratedMainFreightCents: Number(c) }] }));
      expect(basis.units.reduce((sum, u) => sum + BigInt(u.primaryFreightCents), 0n)).toBe(rated + top - discount);
      expect(basis.units.reduce((sum, u) => sum + BigInt(u.pointsDiscountCents), 0n)).toBe(pts);
      for (const u of basis.units) {
        expect(u.cashFreightCents).toBeGreaterThanOrEqual(0);
        expect(BigInt(u.cashFreightCents) + BigInt(u.pointsDiscountCents)).toBe(BigInt(u.primaryFreightCents));
      }
    }
  });
});

describe("versioned draft editing, snapshots and explicit fresh consent", () => {
  it("requires optimistic revision and new rate/terms versions", () => {
    const c = configured();
    expect(() => reviseProtectionDraft(c, 0, edit(c))).toThrow("已更新");
    expect(() => reviseProtectionDraft(c, c.revision, edit(c, { rateBps: 300 }))).toThrow("新的費率版本");
    expect(() => reviseProtectionDraft(c, c.revision, edit(c, { rateBps: 300, rateVersion: "v3" }))).toThrow("新的條款版本");
    expect(() => reviseProtectionDraft(c, c.revision, edit(c, { maximumLossCents: 50000 }))).toThrow("新的費率版本");
    expect(() => reviseProtectionDraft(c, c.revision, edit(c, { termsText: "另一份合成條款" }))).toThrow("新的條款版本");
  });
  it("never back-calculates history after an admin rate change", () => {
    const p = preview(), c = reviseProtectionDraft(p.config, p.config.revision,
      edit(p.config, { rateBps: 300, rateVersion: "rate-v3", termsVersion: "terms-v3" }));
    const next = previewProtectionLocally(c, source(), "NONE");
    expect(validateProtectionPreview(p).feeCents).toBe(2000); expect(next.feeCents).toBe(3000);
    expect(p.config.rateBps).toBe(200); expect(Object.isFrozen(p.config)).toBe(true);
  });
  it("does not preselect or silently carry prior consent", () => {
    const p = preview();
    expect(recordLocalProtectionConsent(p, { ...accepted, selected: false })).toBeNull();
    expect(isLocalProtectionConsentCurrent(null, p)).toBe(false);
    for (const field of ["acknowledgedPaidNature", "acknowledgedFreightOnly", "acknowledgedExistingLiability"]) {
      expect(() => recordLocalProtectionConsent(p, { ...accepted, [field]: false })).toThrow("另行確認");
    }
  });
  it("quote version, changed split, config revision and terms each invalidate old consent", () => {
    const p = preview(), consent = recordLocalProtectionConsent(p, accepted)!;
    expect(isLocalProtectionConsentCurrent(consent, p)).toBe(true);
    const changes = [source({ quoteRevision: 4 }), source({ pointsDiscountCents: 9000 }), source({ minimumTopUpCents: 1 })];
    for (const s of changes) expect(isLocalProtectionConsentCurrent(consent, previewProtectionLocally(p.config, s, "NONE"))).toBe(false);
    const c = reviseProtectionDraft(p.config, p.config.revision, edit(p.config, { status: "REVIEW_REQUESTED" }));
    expect(isLocalProtectionConsentCurrent(consent, previewProtectionLocally(c, source(), "NONE"))).toBe(false);
  });
  it("detaches and freezes source, basis and config history, detects tampered historical fee", () => {
    const raw = source(), p = previewProtectionLocally(configured(), raw, "NONE");
    expect(Object.isFrozen(p.source.finalUnits[0])).toBe(true);
    expect(() => validateProtectionPreview({ ...p, feeCents: 1 })).toThrow("快照");
    expect(() => validateProtectionPreview({ ...p, canCharge: true } as unknown as typeof p)).toThrow("快照");
    const changed = { ...raw, excluded: { ...raw.excluded, goodsValueCents: 1 } };
    expect(p.source.excluded.goodsValueCents).not.toBe(changed.excluded.goodsValueCents);
  });
});

describe("partial/full loss exact cash vs points and prior claimed/refunded allocation", () => {
  it("uses frozen confirmed unit freight, not goods value or equal box share", () => {
    const p = preview(), loss = estimateProtectionLossLocally(p, ["A"], prior());
    expect(loss).toMatchObject({ partialLoss: true, affectedPrimaryFreightCents: 40000,
      remainingCashLossCents: 36000, remainingPointsValueCents: 4000, maximumAdditionalLossCents: 40000,
      cashReviewCeilingCents: 36000, pointsValueReviewCeilingCents: 4000, canPay: false, requiresManualReview: true });
  });
  it("deducts cash and points claimed/refunded/reserved separately, including global cap usage", () => {
    const p = previewProtectionLocally(configured({ maximumLossCents: 20000 }), source(), "NONE");
    const records = prior();
    records[0] = { ...records[0], claimedCashCents: 5000, refundedCashCents: 3000, reservedCashCents: 2000,
      claimedPointsValueCents: 1000, refundedPointsValueCents: 1000, reservedPointsValueCents: 500 };
    records[1] = { ...records[1], claimedCashCents: 2000 };
    const result = estimateProtectionLossLocally(p, ["A"], records);
    const accounted = records.reduce((n, r) => n + BigInt(r.claimedCashCents) + BigInt(r.refundedCashCents) + BigInt(r.reservedCashCents) + BigInt(r.claimedPointsValueCents) + BigInt(r.refundedPointsValueCents) + BigInt(r.reservedPointsValueCents), 0n);
    expect(result.remainingCashLossCents).toBe(Number(36000n - 5000n - 3000n - 2000n));
    expect(result.remainingPointsValueCents).toBe(Number(4000n - 1000n - 1000n - 500n));
    expect(result.maximumAdditionalLossCents).toBe(Number(20000n - accounted));
    expect(BigInt(result.cashReviewCeilingCents) + BigInt(result.pointsValueReviewCeilingCents)).toBe(BigInt(result.maximumAdditionalLossCents));
  });
  it("full loss and exhausted cap never promise a payment or pay the fee", () => {
    const all = estimateProtectionLossLocally(preview(), ["A", "B"], prior());
    expect(all.partialLoss).toBe(false); expect(all.maximumAdditionalLossCents).toBe(100000);
    expect(all.maximumAdditionalLossCents).not.toBe(102000); expect(all.canPay).toBe(false);
    const p = previewProtectionLocally(configured({ maximumLossCents: 10000 }), source(), "NONE");
    const records = prior(); records[1] = { ...records[1], refundedCashCents: 10000 };
    expect(estimateProtectionLossLocally(p, ["A"], records).maximumAdditionalLossCents).toBe(0);
  });
  it.each([null, [], [prior()[0]], [prior()[0], prior()[0]]].map(records => ({ records })))("missing/duplicate prior source is not zero %#", ({ records }) => {
    expect(() => estimateProtectionLossLocally(preview(), ["A"], records)).toThrow();
  });
  it.each([[], ["A", "A"], ["foreign"], ["A-content-half"]].map(lost => ({ lost })))("unknown/fractional/duplicate loss units cannot be evenly divided %#", ({ lost }) => {
    expect(() => estimateProtectionLossLocally(preview(), lost, prior())).toThrow();
  });
  it("over-refunded or unknown cash/points evidence fails closed", () => {
    const cash = prior(); cash[0] = { ...cash[0], claimedCashCents: 36001 };
    const pts = prior(); pts[0] = { ...pts[0], refundedPointsValueCents: 4001 };
    expect(() => estimateProtectionLossLocally(preview(), ["A"], cash)).toThrow("超過原運費");
    expect(() => estimateProtectionLossLocally(preview(), ["A"], pts)).toThrow("超過原運費");
    const unknown = prior(); unknown[0] = { ...unknown[0], claimedCashCents: undefined } as unknown as ProtectionPriorSettlement;
    expect(() => estimateProtectionLossLocally(preview(), ["A"], unknown)).toThrow();
  });
  it("later rates and loss limits cannot change a historical loss estimate", () => {
    const p = preview(), historical = estimateProtectionLossLocally(p, ["A"], prior());
    const next = reviseProtectionDraft(p.config, 1, edit(p.config, { rateVersion: "v3", termsVersion: "v3", rateBps: 500, maximumLossCents: 1 }));
    expect(estimateProtectionLossLocally(p, ["A"], prior())).toEqual(historical);
    expect(estimateProtectionLossLocally(previewProtectionLocally(next, source(), "NONE"), ["A"], prior()).maximumAdditionalLossCents).toBe(1);
  });
});

describe("local synthetic application management without successful cover/payment states", () => {
  it("submission is a local state, never covered/paid or persist-confirmed", () => {
    const a = application(); expect(a).toMatchObject({ kind: "LOCAL_SYNTHETIC_APPLICATION", status: "SUBMITTED", revision: 0, canPay: false });
    expect(a.message).toContain("不代表受理實際理賠"); expect(Object.isFrozen(a.events)).toBe(true);
  });
  it("validates complete local event history, not fake success or detached revision", () => {
    const a = application(); expect(validateProtectionLocalApplication(a)).toEqual(a);
    for (const patch of [{ events: [] }, { revision: 1 }, { status: "PAID" }, { canPay: true }, { snapshotFingerprint: "invalid" },
      { events: [{ ...a.events[0], status: "REJECTED" }] }, { message: "已付款成功" }]) {
      expect(() => validateProtectionLocalApplication({ ...a, ...patch })).toThrow();
    }
  });
  it("only the owner can submit and fresh explicit consent is required", () => {
    const p = preview(), input = { preview: p, consent: recordLocalProtectionConsent(p, accepted), ownerId: owner.id,
      operationKey: "synthetic-submit-0002", customerReason: "請協助查核。" };
    expect(() => submitProtectionApplicationLocally(input, { ...owner, id: "other-user" })).toThrow("本人");
    expect(() => submitProtectionApplicationLocally(input, admin)).toThrow("本人");
    expect(() => submitProtectionApplicationLocally({ ...input, consent: null }, owner)).toThrow("已失效");
  });
  it("supports submission, supplementation, pending review and manual handling", () => {
    const a = application();
    const need = transitionProtectionApplicationLocally(a, { expectedRevision: 0, operationKey: "synthetic-admin-0001", nextStatus: "NEEDS_INFORMATION", customerReason: "請補充交接及尋件資料。" }, admin);
    const review = transitionProtectionApplicationLocally(need, { expectedRevision: 1, operationKey: "synthetic-owner-0001", nextStatus: "PENDING_REVIEW", customerReason: "已補充合成測試交接資料。" }, owner);
    const manual = transitionProtectionApplicationLocally(review, { expectedRevision: 2, operationKey: "synthetic-admin-0002", nextStatus: "MANUAL_HANDLING", customerReason: "資料有差異，需要人工確認。" }, admin);
    expect([a.status, need.status, review.status, manual.status]).toEqual(["SUBMITTED", "NEEDS_INFORMATION", "PENDING_REVIEW", "MANUAL_HANDLING"]);
    expect(manual.canPay).toBe(false); expect(manual.events).toHaveLength(4); expect(a.events).toHaveLength(1);
  });
  it("rejects stale revisions, repeated operation keys, foreign owner and customer self-approval", () => {
    const a = application();
    const input = { expectedRevision: 0, operationKey: "synthetic-admin-0001", nextStatus: "PENDING_REVIEW" as const, customerReason: "準備人工審核。" };
    expect(() => transitionProtectionApplicationLocally(a, { ...input, expectedRevision: 1 }, admin)).toThrow("已更新");
    expect(() => transitionProtectionApplicationLocally(a, { ...input, operationKey: a.events[0].operationKey }, admin)).toThrow("已使用");
    expect(() => transitionProtectionApplicationLocally(a, input, owner)).toThrow("待補件");
    const need = transitionProtectionApplicationLocally(a, { ...input, nextStatus: "NEEDS_INFORMATION" }, admin);
    expect(() => transitionProtectionApplicationLocally(need, { ...input, expectedRevision: 1, operationKey: "synthetic-owner-0009" }, { ...owner, id: "foreign-owner" })).toThrow("本人");
    expect(() => transitionProtectionApplicationLocally(need, { ...input, expectedRevision: 1 }, { ...owner, id: "foreign-owner" })).toThrow("本人");
  });
  it("rejection is terminal in this model and reasons are shown, not successful payouts", () => {
    const rejected = transitionProtectionApplicationLocally(application(), { expectedRevision: 0, operationKey: "synthetic-reject-0001", nextStatus: "REJECTED", customerReason: "本機資料不完整，請洽客服查核。" }, admin);
    expect(rejected.status).toBe("REJECTED"); expect(rejected.events.at(-1)!.customerReason).toContain("請洽客服");
    expect(() => transitionProtectionApplicationLocally(rejected, { expectedRevision: 1, operationKey: "synthetic-admin-0003", nextStatus: "PENDING_REVIEW", customerReason: "重新處理。" }, admin)).toThrow("不支援");
    for (const status of ["APPROVED", "COVERED", "PAID"]) expect(() => transitionProtectionApplicationLocally(application(), {
      expectedRevision: 0, operationKey: "synthetic-admin-0004", nextStatus: status as "PENDING_REVIEW", customerReason: "不能核准付款。" }, admin)).toThrow();
  });
  it("empty/English-only reasons and too-short operation keys are rejected", () => {
    const input = { expectedRevision: 0, operationKey: "synthetic-admin-0001", nextStatus: "PENDING_REVIEW" as const, customerReason: "準備人工審核。" };
    expect(() => transitionProtectionApplicationLocally(application(), { ...input, customerReason: "" }, admin)).toThrow("中文");
    expect(() => transitionProtectionApplicationLocally(application(), { ...input, customerReason: "Rejected" }, admin)).toThrow("中文");
    expect(() => transitionProtectionApplicationLocally(application(), { ...input, operationKey: "short" }, admin)).toThrow("識別碼");
  });
});
