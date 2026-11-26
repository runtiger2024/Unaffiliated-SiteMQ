import { createHash } from "node:crypto";
import {
  TRANSPORT_PROTECTION_COPY, TRANSPORT_PROTECTION_NAME,
  type ConfirmedProtectionFreightSource, type ExistingProtectionState,
  type ProtectionApplicationStatus, type ProtectionBlocker, type ProtectionDraftCapability,
  type ProtectionDraftConfig, type ProtectionDraftEdit, type ProtectionFreightBasis,
  type ProtectionLocalApplication, type ProtectionLocalConsent, type ProtectionLocalLossEstimate,
  type ProtectionLocalPreview, type ProtectionPriorSettlement,
} from "../../shared/transportProtectionDraft";

export type ProtectionDraftErrorCode = "INVALID_INPUT" | "UNKNOWN_SOURCE" | "QUOTE_NOT_CONFIRMED" |
  "RULES_NOT_CONFIGURED" | "CONFLICT" | "DUPLICATE_PROTECTION" | "FORBIDDEN" |
  "SNAPSHOT_INVALID" | "PERSISTENCE_UNAVAILABLE";
export class ProtectionDraftError extends Error {
  constructor(readonly code: ProtectionDraftErrorCode, message: string) { super(message); this.name = "ProtectionDraftError"; }
}
function fail(code: ProtectionDraftErrorCode, message: string): never { throw new ProtectionDraftError(code, message); }
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("INVALID_INPUT", "草案資料格式不正確。");
  return value as Record<string, unknown>;
}
function exactKeys(row: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(row).some(key => !keys.includes(key)) || keys.some(key => !Object.hasOwn(row, key))) {
    fail("INVALID_INPUT", "草案欄位不完整或含未支援的設定，不能用改名或開關啟用收費。");
  }
}
function integer(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return fail("INVALID_INPUT", "金額及版本必須是非負安全整數；金額以新臺幣分表示。");
  return value;
}
function cents(value: unknown): bigint { return BigInt(integer(value)); }
function wire(value: bigint): number {
  if (value < BigInt(0) || value > BigInt(Number.MAX_SAFE_INTEGER)) return fail("INVALID_INPUT", "金額超出可安全表示的範圍。");
  return Number(value);
}
function token(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) return fail("INVALID_INPUT", "識別碼或版本格式不正確。");
  return value;
}
function operation(value: unknown): string {
  const result = token(value);
  if (result.length < 16) return fail("INVALID_INPUT", "請保留完整的原操作識別碼。");
  return result;
}
function reason(value: unknown): string {
  if (typeof value !== "string" || value.trim().length < 2 || value.length > 2000 || !/[\u3400-\u9fff]/.test(value)) return fail("INVALID_INPUT", "請填寫清楚的繁體中文處理說明。");
  return value.trim();
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value !== null && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, v]) => `${JSON.stringify(key)}:${stable(v)}`).join(",")}}`;
  const encoded = JSON.stringify(value);
  if (encoded === undefined) return fail("INVALID_INPUT", "草案不能包含未知欄位值。");
  return encoded;
}
function hash(value: unknown): string { return createHash("sha256").update(stable(value)).digest("hex"); }
/** Detached, deeply frozen snapshots; callers cannot mutate history through shared references. */
function snapshot<T>(value: T): T {
  const result: T = structuredClone(value);
  const freeze = (v: unknown): void => {
    if (v !== null && typeof v === "object") { for (const item of Object.values(v)) freeze(item); Object.freeze(v); }
  };
  freeze(result); return result;
}
const editKeys = ["status", "rateVersion", "rateBps", "minimumFeeCents", "maximumFeeCents", "maximumLossCents", "termsVersion", "termsStatus", "termsText"] as const;
const configKeys = ["name", "enabled", "revision", "rounding", "partialLossRule", "scopeDisclosure", "paidNatureDisclosure", "existingLiabilityDisclosure", ...editKeys] as const;
export function defaultProtectionDraft(): ProtectionDraftConfig {
  return snapshot({
    name: TRANSPORT_PROTECTION_NAME, enabled: false, status: "DRAFT", revision: 0,
    rateVersion: "draft-v1", rateBps: null, minimumFeeCents: null, maximumFeeCents: null,
    maximumLossCents: null, rounding: "HALF_UP_CENT", partialLossRule: "CONFIRMED_FINAL_UNIT_FREIGHT",
    termsVersion: "draft-terms-v1", termsStatus: "DRAFT",
    termsText: [TRANSPORT_PROTECTION_COPY.draft, TRANSPORT_PROTECTION_COPY.scope,
      TRANSPORT_PROTECTION_COPY.paidNature, TRANSPORT_PROTECTION_COPY.existingLiability].join("\n"),
    scopeDisclosure: TRANSPORT_PROTECTION_COPY.scope,
    paidNatureDisclosure: TRANSPORT_PROTECTION_COPY.paidNature,
    existingLiabilityDisclosure: TRANSPORT_PROTECTION_COPY.existingLiability,
  });
}
export function validateProtectionDraft(value: unknown): ProtectionDraftConfig {
  const row = object(value); exactKeys(row, configKeys);
  if (row.name !== TRANSPORT_PROTECTION_NAME || row.enabled !== false ||
      (row.status !== "DRAFT" && row.status !== "REVIEW_REQUESTED") ||
      (row.termsStatus !== "DRAFT" && row.termsStatus !== "REVIEW_REQUESTED") ||
      row.rounding !== "HALF_UP_CENT" || row.partialLossRule !== "CONFIRMED_FINAL_UNIT_FREIGHT" ||
      row.scopeDisclosure !== TRANSPORT_PROTECTION_COPY.scope ||
      row.paidNatureDisclosure !== TRANSPORT_PROTECTION_COPY.paidNature ||
      row.existingLiabilityDisclosure !== TRANSPORT_PROTECTION_COPY.existingLiability) {
    fail("INVALID_INPUT", "只可編輯未啟用草案，不能以名稱、布林值或狀態直接開放。");
  }
  integer(row.revision); token(row.rateVersion); token(row.termsVersion); reason(row.termsText);
  for (const field of ["rateBps", "minimumFeeCents", "maximumFeeCents", "maximumLossCents"] as const) if (row[field] !== null) integer(row[field]);
  if (row.rateBps !== null && integer(row.rateBps) > 10000) fail("INVALID_INPUT", "費率草案須在百分之零至百分之一百之間。");
  if (row.minimumFeeCents !== null && row.maximumFeeCents !== null && integer(row.minimumFeeCents) > integer(row.maximumFeeCents)) fail("INVALID_INPUT", "最低費用不能高於最高費用。");
  return snapshot(row as unknown as ProtectionDraftConfig);
}
/** Pure local edit; NOT a DB save receipt. Rate/limits change requires new rate AND terms versions. */
export function reviseProtectionDraft(current: ProtectionDraftConfig, expectedRevision: number, value: ProtectionDraftEdit): ProtectionDraftConfig {
  const before = validateProtectionDraft(current), edit = object(value); exactKeys(edit, editKeys);
  if (integer(expectedRevision) !== before.revision) fail("CONFLICT", "草案已更新，請重新載入後再編輯。");
  const next = validateProtectionDraft({ ...before, ...edit, revision: wire(cents(before.revision) + BigInt(1)) });
  const rateChanged = ["rateBps", "minimumFeeCents", "maximumFeeCents", "maximumLossCents"].some(key => object(before)[key] !== object(next)[key]);
  if (rateChanged && next.rateVersion === before.rateVersion) fail("CONFLICT", "費率或上下限變更須使用新的費率版本。");
  if ((rateChanged || next.rateVersion !== before.rateVersion || next.termsText !== before.termsText) && next.termsVersion === before.termsVersion) fail("CONFLICT", "費率、限制或條款變更須使用新的條款版本。");
  return next;
}
export function protectionDraftCapability(config: unknown = null, extra: readonly ProtectionBlocker[] = []): ProtectionDraftCapability {
  const blockers: ProtectionBlocker[] = ["DRAFT_ONLY", "DISABLED", "STATUS_NOT_READY", "TERMS_NOT_READY", "WRITTEN_AUTHORIZATION_NOT_INTEGRATED", ...extra];
  if (config === null || config === undefined) blockers.push("CONFIG_MISSING");
  else { try { validateProtectionDraft(config); } catch { blockers.push("CONFIG_INVALID"); } }
  return snapshot({ canOffer: false, canCharge: false, canConfirmCoverage: false, canPay: false,
    blockers: Array.from(new Set(blockers)), message: TRANSPORT_PROTECTION_COPY.unavailable });
}
/** Catalog-only probe contract. Never queries protection tables; no imported DB/schema/provider.
 * No schema declaration means zero adapter calls. Even a successful probe cannot enable offers. */
export async function inspectProtectionDraftAvailability(input: {
  readonly schemaDeclaredVersion?: number | null;
  readonly catalogProbe?: () => Promise<{ readonly draftConfigTable: boolean; readonly applicationsTable: boolean }>;
  readonly config?: unknown;
} = {}): Promise<ProtectionDraftCapability> {
  if (input.schemaDeclaredVersion !== 1) return protectionDraftCapability(input.config, ["SCHEMA_NOT_DECLARED"]);
  if (!input.catalogProbe) return protectionDraftCapability(input.config, ["PERSISTENCE_UNAVAILABLE"]);
  try {
    const result = await input.catalogProbe();
    return protectionDraftCapability(input.config, result.draftConfigTable === true && result.applicationsTable === true ? [] : ["SCHEMA_MISSING"]);
  } catch { return protectionDraftCapability(input.config, ["PERSISTENCE_UNAVAILABLE"]); }
}

interface Weighted { readonly unitId: string; readonly weight: bigint }
/** Largest remainder, lexical unit-id tie break. Never derive weights from goods or box count. */
function allocate(total: bigint, weighted: readonly Weighted[]): Map<string, bigint> {
  const sum = weighted.reduce((s, row) => s + row.weight, BigInt(0));
  if (total < BigInt(0) || weighted.some(row => row.weight < BigInt(0)) || (total > BigInt(0) && sum === BigInt(0))) fail("UNKNOWN_SOURCE", "運費分攤依據未確認，不能任意均分。");
  const rows = weighted.map(row => ({ ...row, share: sum === BigInt(0) ? BigInt(0) : total * row.weight / sum, residue: sum === BigInt(0) ? BigInt(0) : total * row.weight % sum }));
  let remaining = total - rows.reduce((s, row) => s + row.share, BigInt(0));
  rows.sort((a, b) => a.residue > b.residue ? -1 : a.residue < b.residue ? 1 : a.unitId < b.unitId ? -1 : a.unitId > b.unitId ? 1 : 0);
  for (const row of rows) if (remaining > BigInt(0)) { row.share += BigInt(1); remaining -= BigInt(1); }
  if (remaining !== BigInt(0)) fail("INVALID_INPUT", "分攤計算未完整對帳。");
  return new Map(rows.map(row => [row.unitId, row.share]));
}
const sourceKeys = ["source", "provenance", "status", "quoteId", "shipmentId", "quoteRevision", "currency", "splitConfirmed", "ratedMainFreightCents", "minimumTopUpCents", "memberMainDiscountCents", "pointsDiscountCents", "excluded", "finalUnits"];
const excludedKeys = ["goodsValueCents", "taxesCents", "deliveryRemoteCents", "oversizeOverweightCents", "otherServiceCents", "paymentFeeCents"];
function confirmedSource(value: unknown): ConfirmedProtectionFreightSource {
  if (value === null || value === undefined) return fail("UNKNOWN_SOURCE", TRANSPORT_PROTECTION_COPY.unknownSource);
  const row = object(value);
  if (row.source !== "CONFIRMED_PRIMARY_FREIGHT_V1" || row.splitConfirmed !== true) return fail("UNKNOWN_SOURCE", TRANSPORT_PROTECTION_COPY.unknownSource);
  if (row.status !== "CONFIRMED") return fail("QUOTE_NOT_CONFIRMED", "主運費尚未核定，請待終包及報價確認後再試算。");
  if (row.provenance !== "SYNTHETIC_LOCAL") return fail("FORBIDDEN", "此工具僅接受明確標示的本機合成展示資料，不處理正式運單。");
  exactKeys(row, sourceKeys); token(row.quoteId); token(row.shipmentId); integer(row.quoteRevision);
  if (row.currency !== "TWD") fail("INVALID_INPUT", "草案只支援新臺幣分。");
  const rated = cents(row.ratedMainFreightCents), topUp = cents(row.minimumTopUpCents), discount = cents(row.memberMainDiscountCents), points = cents(row.pointsDiscountCents);
  if (discount > rated + topUp || points > rated + topUp - discount) fail("INVALID_INPUT", "會員折扣或積分折抵超過核定主運費。");
  // Wire sums must remain exact as well as intermediate BigInt products.
  wire(rated + topUp); wire(rated + topUp - discount);
  const excluded = object(row.excluded); exactKeys(excluded, excludedKeys); for (const key of excludedKeys) cents(excluded[key]);
  if (!Array.isArray(row.finalUnits) || row.finalUnits.length === 0 || row.finalUnits.length > 200) fail("UNKNOWN_SOURCE", "需要完整核定終包的主運費分攤資料。");
  const ids = new Set<string>(); let sum = BigInt(0);
  for (const value of row.finalUnits) {
    const unit = object(value); exactKeys(unit, ["unitId", "ratedMainFreightCents"]);
    const id = token(unit.unitId); if (ids.has(id)) fail("INVALID_INPUT", "核定終包識別碼不可重複。");
    ids.add(id); sum += cents(unit.ratedMainFreightCents);
  }
  if (sum !== rated || (rated === BigInt(0) && topUp > BigInt(0))) fail("UNKNOWN_SOURCE", "主運費與終包分攤不一致或缺少低消分攤依據。");
  return snapshot(row as unknown as ConfirmedProtectionFreightSource);
}
/** B = confirmed main freight + minimum top-up - main-member discount, before points.
 * Excluded amounts are validated but NEVER included. No inference from aggregate totals. */
export function protectionFreightBasis(value: unknown): ProtectionFreightBasis {
  const source = confirmedSource(value);
  const units = [...source.finalUnits].sort((a, b) => a.unitId < b.unitId ? -1 : a.unitId > b.unitId ? 1 : 0);
  const topUp = allocate(cents(source.minimumTopUpCents), units.map(row => ({ unitId: row.unitId, weight: cents(row.ratedMainFreightCents) })));
  const gross = units.map(row => ({ unitId: row.unitId, weight: cents(row.ratedMainFreightCents) + topUp.get(row.unitId)! }));
  const discount = allocate(cents(source.memberMainDiscountCents), gross);
  const net = gross.map(row => ({ unitId: row.unitId, weight: row.weight - discount.get(row.unitId)! }));
  const points = allocate(cents(source.pointsDiscountCents), net);
  const primary = cents(source.ratedMainFreightCents) + cents(source.minimumTopUpCents) - cents(source.memberMainDiscountCents);
  return snapshot({ primaryFreightCents: wire(primary), pointsDiscountCents: source.pointsDiscountCents,
    cashFreightCents: wire(primary - cents(source.pointsDiscountCents)),
    units: units.map(row => {
      const base = cents(row.ratedMainFreightCents) + topUp.get(row.unitId)! - discount.get(row.unitId)!;
      return { ...row, minimumTopUpCents: wire(topUp.get(row.unitId)!), memberMainDiscountCents: wire(discount.get(row.unitId)!),
        primaryFreightCents: wire(base), pointsDiscountCents: wire(points.get(row.unitId)!), cashFreightCents: wire(base - points.get(row.unitId)!) };
    }),
  });
}
function configured(config: ProtectionDraftConfig): void {
  if ([config.rateBps, config.minimumFeeCents, config.maximumFeeCents, config.maximumLossCents].some(value => value === null)) fail("RULES_NOT_CONFIGURED", "費率及收費、損失上限尚未完整設定，不能當成零元試算。");
}
function fee(config: ProtectionDraftConfig, primaryCents: number): number {
  configured(config); const base = cents(primaryCents);
  if (base === BigInt(0)) return 0; // Explicit verified zero freight: no minimum charge for no freight risk.
  const rounded = (base * cents(config.rateBps) + BigInt(5000)) / BigInt(10000);
  const min = cents(config.minimumFeeCents), max = cents(config.maximumFeeCents);
  return wire(rounded < min ? min : rounded > max ? max : rounded);
}
/** Explicit known NONE required. UNKNOWN is not an unprotected shipment. */
export function previewProtectionLocally(configValue: ProtectionDraftConfig, sourceValue: unknown, existing: ExistingProtectionState): ProtectionLocalPreview {
  if (existing !== "NONE") fail("DUPLICATE_PROTECTION", "已有選擇、待確認或未知保障紀錄，不能重複試算新加購；請先人工查核原紀錄。");
  const config = validateProtectionDraft(configValue), source = confirmedSource(sourceValue);
  const basis = protectionFreightBasis(source), feeCents = fee(config, basis.primaryFreightCents);
  return snapshot({ kind: "LOCAL_SYNTHETIC_PREVIEW", draftOnly: true, canOffer: false, canCharge: false,
    config, source, basis, feeCents, fingerprint: hash({ config, source, basis, feeCents }), message: TRANSPORT_PROTECTION_COPY.draft });
}
/** Validate saved snapshot without consulting current rates. */
export function validateProtectionPreview(value: ProtectionLocalPreview): ProtectionLocalPreview {
  try {
    const expected = previewProtectionLocally(value.config, value.source, "NONE");
    if (stable(expected) !== stable(value)) throw new Error("snapshot mismatch");
    return expected;
  } catch { return fail("SNAPSHOT_INVALID", "歷史試算快照不完整或已被變更，請人工查核；不能用現行費率覆寫。"); }
}
export function recordLocalProtectionConsent(previewValue: ProtectionLocalPreview, input: {
  readonly selected: boolean; readonly acknowledgedPaidNature: boolean;
  readonly acknowledgedFreightOnly: boolean; readonly acknowledgedExistingLiability: boolean;
}): ProtectionLocalConsent | null {
  const preview = validateProtectionPreview(previewValue);
  if (input.selected === false) return null;
  if (input.selected !== true || input.acknowledgedPaidNature !== true || input.acknowledgedFreightOnly !== true || input.acknowledgedExistingLiability !== true) fail("INVALID_INPUT", "請另行確認有償承擔性質、僅限運費及既有運送責任說明，不會預選。");
  return snapshot({ kind: "LOCAL_SYNTHETIC_CONSENT", selected: true, fingerprint: preview.fingerprint,
    termsVersion: preview.config.termsVersion, draftRevision: preview.config.revision, quoteRevision: preview.source.quoteRevision,
    acknowledgedPaidNature: true, acknowledgedFreightOnly: true, acknowledgedExistingLiability: true });
}
export function isLocalProtectionConsentCurrent(consent: ProtectionLocalConsent | null, previewValue: ProtectionLocalPreview): boolean {
  const preview = validateProtectionPreview(previewValue);
  return consent !== null && consent.kind === "LOCAL_SYNTHETIC_CONSENT" && consent.selected === true &&
    consent.fingerprint === preview.fingerprint && consent.termsVersion === preview.config.termsVersion &&
    consent.draftRevision === preview.config.revision && consent.quoteRevision === preview.source.quoteRevision &&
    consent.acknowledgedPaidNature === true && consent.acknowledgedFreightOnly === true && consent.acknowledgedExistingLiability === true;
}
/** Partial loss = selected complete confirmed final units. Fractional content losses need new
 * insurer-approved allocation and are deliberately unsupported, not divided by goods value. */
export function estimateProtectionLossLocally(previewValue: ProtectionLocalPreview, lostUnitIds: readonly string[], priorValue: readonly ProtectionPriorSettlement[] | null): ProtectionLocalLossEstimate {
  const preview = validateProtectionPreview(previewValue), units = preview.basis.units;
  if (!Array.isArray(lostUnitIds) || lostUnitIds.length === 0 || lostUnitIds.length > units.length || new Set(lostUnitIds).size !== lostUnitIds.length) fail("INVALID_INPUT", "請指定不重複且已確認遺失的完整終包；終包內部分內容需另交人工確認。");
  const known = new Set(units.map(row => row.unitId));
  for (const id of lostUnitIds) if (!known.has(token(id))) fail("UNKNOWN_SOURCE", "遺失終包不在原核定運費分攤內。");
  if (!Array.isArray(priorValue) || priorValue.length !== units.length) fail("UNKNOWN_SOURCE", "既有賠付、退款或待處理紀錄未完整確認，不能當成零元。");
  const prior = new Map<string, ProtectionPriorSettlement>();
  for (const raw of priorValue) {
    const row = object(raw); exactKeys(row, ["unitId", "claimedCashCents", "refundedCashCents", "reservedCashCents", "claimedPointsValueCents", "refundedPointsValueCents", "reservedPointsValueCents"]);
    const id = token(row.unitId); if (!known.has(id) || prior.has(id)) fail("UNKNOWN_SOURCE", "既有紀錄必須逐一對應原核定終包。");
    for (const key of Object.keys(row)) if (key !== "unitId") cents(row[key]);
    prior.set(id, raw);
  }
  let globallyAccounted = BigInt(0), cash = BigInt(0), points = BigInt(0), affected = BigInt(0);
  for (const unit of units) {
    const record = prior.get(unit.unitId)!;
    const c = cents(record.claimedCashCents) + cents(record.refundedCashCents) + cents(record.reservedCashCents);
    const p = cents(record.claimedPointsValueCents) + cents(record.refundedPointsValueCents) + cents(record.reservedPointsValueCents);
    if (c > cents(unit.cashFreightCents) || p > cents(unit.pointsDiscountCents)) fail("CONFLICT", "既有賠付、退款及待處理保留超過原運費，請人工對帳。");
    globallyAccounted += c + p;
    if (lostUnitIds.includes(unit.unitId)) {
      cash += cents(unit.cashFreightCents) - c; points += cents(unit.pointsDiscountCents) - p; affected += cents(unit.primaryFreightCents);
    }
  }
  const cap = cents(preview.config.maximumLossCents), room = cap > globallyAccounted ? cap - globallyAccounted : BigInt(0);
  const remaining = cash + points, additional = remaining < room ? remaining : room;
  const split = allocate(additional, [{ unitId: "CASH", weight: cash }, { unitId: "POINTS", weight: points }]);
  return snapshot({ kind: "LOCAL_SYNTHETIC_LOSS_ESTIMATE", partialLoss: lostUnitIds.length < units.length,
    lostUnitIds: [...lostUnitIds].sort(), affectedPrimaryFreightCents: wire(affected), remainingCashLossCents: wire(cash),
    remainingPointsValueCents: wire(points), maximumAdditionalLossCents: wire(additional),
    cashReviewCeilingCents: wire(split.get("CASH")!), pointsValueReviewCeilingCents: wire(split.get("POINTS")!),
    canPay: false, requiresManualReview: true,
    message: "僅供人工審核草案參考，不含商品價值；現金運費與折抵積分分開，並非核准賠付或還點。" });
}

export interface ProtectionLocalActor { readonly id: string; readonly role: "CUSTOMER" | "ADMIN" }
export function submitProtectionApplicationLocally(input: {
  readonly preview: ProtectionLocalPreview; readonly consent: ProtectionLocalConsent | null;
  readonly ownerId: string; readonly operationKey: string; readonly customerReason: string;
}, actor: ProtectionLocalActor): ProtectionLocalApplication {
  const ownerId = token(input.ownerId), key = operation(input.operationKey);
  if (actor.role !== "CUSTOMER" || token(actor.id) !== ownerId) fail("FORBIDDEN", "只能建立本人的本機展示申請。");
  const preview = validateProtectionPreview(input.preview);
  if (!isLocalProtectionConsentCurrent(input.consent, preview)) fail("CONFLICT", TRANSPORT_PROTECTION_COPY.consentExpired);
  const customerReason = reason(input.customerReason);
  return snapshot({ kind: "LOCAL_SYNTHETIC_APPLICATION", applicationId: `local-${hash({ ownerId, key, fingerprint: preview.fingerprint }).slice(0, 32)}`,
    ownerId, revision: 0, status: "SUBMITTED", snapshotFingerprint: preview.fingerprint,
    events: [{ operationKey: key, actorId: actor.id, status: "SUBMITTED", customerReason, resultingRevision: 0 }],
    canPay: false, message: TRANSPORT_PROTECTION_COPY.application });
}
const transitions: Record<ProtectionApplicationStatus, readonly ProtectionApplicationStatus[]> = {
  SUBMITTED: ["NEEDS_INFORMATION", "PENDING_REVIEW", "REJECTED", "MANUAL_HANDLING"],
  NEEDS_INFORMATION: ["PENDING_REVIEW", "REJECTED", "MANUAL_HANDLING"],
  PENDING_REVIEW: ["NEEDS_INFORMATION", "REJECTED", "MANUAL_HANDLING"],
  REJECTED: [], MANUAL_HANDLING: ["NEEDS_INFORMATION", "PENDING_REVIEW", "REJECTED"],
};
/** Structural validation of local event history only, NOT a signature or DB receipt.
 * Future integrations must retrieve authoritative history, never trust customer input. */
export function validateProtectionLocalApplication(value: unknown): ProtectionLocalApplication {
  const row = object(value);
  exactKeys(row, ["kind", "applicationId", "ownerId", "revision", "status", "snapshotFingerprint", "events", "canPay", "message"]);
  if (row.kind !== "LOCAL_SYNTHETIC_APPLICATION" || row.canPay !== false || row.message !== TRANSPORT_PROTECTION_COPY.application ||
      typeof row.status !== "string" || !Object.hasOwn(transitions, row.status) ||
      typeof row.snapshotFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(row.snapshotFingerprint)) fail("INVALID_INPUT", "申請不是完整的本機展示草案。");
  token(row.applicationId); token(row.ownerId); const revision = integer(row.revision);
  if (!Array.isArray(row.events) || row.events.length === 0 || row.events.length !== revision + 1) fail("INVALID_INPUT", "申請版本與事件紀錄不一致。");
  const seen = new Set<string>(); let previous: ProtectionApplicationStatus | null = null;
  for (let index = 0; index < row.events.length; index++) {
    const raw: unknown = row.events[index];
    const event = object(raw); exactKeys(event, ["operationKey", "actorId", "status", "customerReason", "resultingRevision"]);
    const key = operation(event.operationKey); token(event.actorId); reason(event.customerReason);
    if (seen.has(key) || integer(event.resultingRevision) !== index || typeof event.status !== "string" || !Object.hasOwn(transitions, event.status)) fail("INVALID_INPUT", "申請事件重複或版本不完整。");
    const status = event.status as ProtectionApplicationStatus;
    if (previous === null ? status !== "SUBMITTED" || event.actorId !== row.ownerId : !transitions[previous].includes(status)) fail("INVALID_INPUT", "申請歷程含未支援的狀態變更。");
    seen.add(key); previous = status;
  }
  if (previous !== row.status) fail("INVALID_INPUT", "申請目前狀態與歷程不一致。");
  return snapshot(row as unknown as ProtectionLocalApplication);
}
export function transitionProtectionApplicationLocally(current: ProtectionLocalApplication, input: {
  readonly expectedRevision: number; readonly operationKey: string;
  readonly nextStatus: ProtectionApplicationStatus; readonly customerReason: string;
}, actor: ProtectionLocalActor): ProtectionLocalApplication {
  current = validateProtectionLocalApplication(current);
  token(actor.id); token(current.ownerId); const key = operation(input.operationKey), customerReason = reason(input.customerReason);
  if (actor.role === "CUSTOMER") {
    if (actor.id !== current.ownerId || current.status !== "NEEDS_INFORMATION" || input.nextStatus !== "PENDING_REVIEW") fail("FORBIDDEN", "只能為本人待補件申請提交補充說明。");
  } else if (actor.role !== "ADMIN") fail("FORBIDDEN", "此操作需要獨立的管理權限。");
  const old = current.events.find(event => event.operationKey === key);
  if (old) fail("CONFLICT", "此操作識別碼已使用，請保留原結果，不重複新增事件。");
  if (integer(input.expectedRevision) !== current.revision) fail("CONFLICT", "申請狀態已更新，請重新載入後再處理。");
  if (!transitions[current.status].includes(input.nextStatus)) fail("CONFLICT", "此草案不支援該狀態變更，沒有核准承保或付款狀態。");
  const revision = wire(cents(current.revision) + BigInt(1));
  return snapshot({ ...current, revision, status: input.nextStatus, events: [...current.events,
    { operationKey: key, actorId: actor.id, status: input.nextStatus, customerReason, resultingRevision: revision }] });
}
/** Retained guard for callers of the old pure-local functions without a store adapter.
 * Durable draft management below uses its separate transactional store, never this guard. */
export function requireProtectionPersistence(): never {
  return fail("PERSISTENCE_UNAVAILABLE", "保障草案尚未接可靠持久化；本機編輯及展示申請沒有存入正式資料，不能顯示儲存或申請成功。");
}

// Durable draft management boundary, separate from the retained synthetic arithmetic above.
import {
  protectionSaveInput, protectionListInput, protectionCaseInput, protectionTransitionInput,
  protectionSyntheticPreviewInput, protectionReceiptInput, protectionCaseIdInput, protectionQuoteInput,
  protectionAssessmentInput,
  type ProtectionActor, type ProtectionDocumentMetadata, type ProtectionPublicDocument,
  type ProtectionDraftCase, type ProtectionDraftCaseEvent, type ProtectionDraftAssessment,
  type ProtectionDraftView, type ProtectionQuotePreviewDTO, type ProtectionMutationReceipt,
  type ProtectionUnknownReceipt, type ProtectionOperationKind, type ProtectionSavedPreview,
} from "../../shared/transportProtectionDraft";
import type { ProtectionDraftStore, ProtectionDraftTransaction } from "./transportProtectionStore";
export interface ProtectionPrivateDocumentProvider {
  /** Resolve only authorized private metadata, no URL, byte content or provider network here. */
  resolveForOwner(documentId: string, ownerId: number): Promise<ProtectionDocumentMetadata | null>;
}
export function createProtectionDraftService(store: ProtectionDraftStore, options: {
  now?: () => Date; documents?: ProtectionPrivateDocumentProvider;
} = {}) {
  const now = () => (options.now?.() ?? new Date()).toISOString();
  function checkActor(actor: ProtectionActor, admin = false) {
    if (!Number.isSafeInteger(actor.id) || actor.id < 1 || !["ADMIN", "CUSTOMER"].includes(actor.role) || (admin && actor.role !== "ADMIN"))
      fail("FORBIDDEN", "此操作需要本人或獨立管理權限。");
  }
  async function ready(tx: ProtectionDraftTransaction, actor: ProtectionActor) {
    checkActor(actor); await tx.authenticate(actor);
    if (!await tx.schemaReady()) fail("PERSISTENCE_UNAVAILABLE", "草案資料結構尚未宣告或未安裝，未保存成功。");
  }
  async function metadata(ids: string[], ownerId: number): Promise<ProtectionPublicDocument[]> {
    if (new Set(ids).size !== ids.length) fail("INVALID_INPUT", "附件識別不可重複。");
    if (ids.length && !options.documents) fail("PERSISTENCE_UNAVAILABLE", "私有案件附件服務未配置；不接受公開網址或假文件資料。");
    return Promise.all(ids.map(async id => {
      const d = await options.documents!.resolveForOwner(id, ownerId);
      if (!d || d.documentId !== id || d.ownerId !== ownerId || d.purpose !== "TRANSPORT_CASE_DRAFT" ||
          !["image/jpeg", "image/png", "application/pdf"].includes(d.mime) || !Number.isSafeInteger(d.byteLength) || d.byteLength <= 0 ||
          !/^[a-f0-9]{64}$/.test(d.sha256) || !Number.isFinite(new Date(d.receivedAt).getTime()) ||
          !/^[A-Za-z0-9_/-]{1,256}$/.test(d.privateObjectReference) || d.privateObjectReference.includes(".."))
        fail("FORBIDDEN", "附件來源、所有人或私有保存資料未確認。");
      const { privateObjectReference: _private, ...safe } = d;
      return snapshot(safe);
    }));
  }
  async function owned(tx: ProtectionDraftTransaction, actor: ProtectionActor, id: string) {
    const c = await tx.getCase(id);
    if (!c || (actor.role !== "ADMIN" && c.ownerId !== actor.id)) fail("FORBIDDEN", "無權讀取或處理這筆草案案件。");
    return c;
  }
  async function mutate<T>(actor: ProtectionActor, kind: ProtectionOperationKind, input: { operationKey: string }, work: (tx: ProtectionDraftTransaction) => Promise<T>): Promise<ProtectionMutationReceipt<T>> {
    checkActor(actor); const requestHash = hash({ kind, input });
    return store.transaction(async tx => {
      await ready(tx, actor);
      const old = await tx.readReceipt(actor, kind, input.operationKey);
      if (old) {
        if (old.requestHash !== requestHash) fail("CONFLICT", "原操作識別已對應不同草案內容，不能改內容重送。");
        return snapshot(old.result as ProtectionMutationReceipt<T>);
      }
      const result = await work(tx);
      const receipt: ProtectionMutationReceipt<T> = { state: "CONFIRMED", kind, operationKey: input.operationKey, committedAt: now(), draftOnly: true, result };
      await tx.saveReceipt(actor, kind, input.operationKey, { requestHash, result: receipt });
      return snapshot(receipt);
    });
  }
  const service = {
    async getTermsPreview(actor: ProtectionActor): Promise<ProtectionDraftView> {
      checkActor(actor);
      try { return await store.transaction(async tx => {
        await tx.authenticate(actor);
        if (!await tx.schemaReady()) return { state: "UNAVAILABLE" as const, config: null, capability: protectionDraftCapability(null, ["SCHEMA_NOT_DECLARED"]), writtenAuthorization: "NOT_INTEGRATED" as const, providerVerification: "NOT_INTEGRATED" as const, partialContentSupport: "UNDEFINED" as const };
        const config = await tx.readConfig();
        return snapshot({ state: "READY" as const, config, capability: protectionDraftCapability(config), writtenAuthorization: "NOT_INTEGRATED" as const, providerVerification: "NOT_INTEGRATED" as const, partialContentSupport: "UNDEFINED" as const });
      }); } catch (error) {
        if (!(error instanceof ProtectionDraftError) || error.code !== "PERSISTENCE_UNAVAILABLE") throw error;
        return snapshot({ state: "UNAVAILABLE", config: null, capability: protectionDraftCapability(null, ["PERSISTENCE_UNAVAILABLE"]), writtenAuthorization: "NOT_INTEGRATED", providerVerification: "NOT_INTEGRATED", partialContentSupport: "UNDEFINED" });
      }
    },
    async adminGetConfig(actor: ProtectionActor) { checkActor(actor, true); return service.getTermsPreview(actor); },
    async adminSaveConfig(actor: ProtectionActor, raw: unknown) {
      checkActor(actor, true); const input = protectionSaveInput.parse(raw);
      return mutate(actor, "CONFIG", input, async tx => {
        const current = await tx.readConfig() ?? defaultProtectionDraft();
        const next = reviseProtectionDraft(current, input.expectedRevision, input.edit);
        await tx.writeConfig(next); return next;
      });
    },
    async getQuotePreview(actor: ProtectionActor, raw: unknown): Promise<ProtectionQuotePreviewDTO> {
      checkActor(actor); protectionQuoteInput.parse(raw);
      await store.transaction(async tx => { await ready(tx, actor); });
      // No trusted operational quote adapter/product authorization is integrated in this stage.
      // Customer amounts/totalCost are deliberately not accepted and UNKNOWN is never zero.
      return { state: "UNKNOWN", feeCents: null, preview: null, canOffer: false, canCharge: false,
        message: "正式主運費與合法商品授權尚未接入，目前只能預覽條款；未知費用不是零元，不能加購。" };
    },
    async adminCreateSyntheticPreview(actor: ProtectionActor, raw: unknown) {
      checkActor(actor, true); const input = protectionSyntheticPreviewInput.parse(raw);
      return mutate(actor, "PREVIEW", input, async tx => {
        const config = await tx.readConfig(); if (!config) fail("RULES_NOT_CONFIGURED", "請先保存費率與條款草案。");
        const preview = previewProtectionLocally(config, input.source, "NONE");
        const p: ProtectionSavedPreview = { id: `preview-${hash({ actor: actor.id, key: input.operationKey }).slice(0,32)}`, ownerId: actor.id, createdAt: now(), preview };
        await tx.insertPreview(p); return p;
      });
    },
    async submitCaseDraft(actor: ProtectionActor, raw: unknown) {
      checkActor(actor); const input = protectionCaseInput.parse(raw);
      return mutate(actor, "CASE", input, async tx => {
        const config = await tx.readConfig(); if (!config) fail("RULES_NOT_CONFIGURED", "尚無已保存條款草案，不能建立有條款快照的案件。");
        let preview: ProtectionSavedPreview | null = null;
        if (input.previewId) {
          if (actor.role !== "ADMIN") fail("FORBIDDEN", "會員案件不能附上管理員合成試算冒充正式承保。");
          preview = await tx.getPreview(input.previewId);
          if (!preview || preview.ownerId !== actor.id || preview.preview.config.revision !== config.revision) fail("CONFLICT", "合成試算不存在或版本已失效。");
        }
        const id = `case-${hash({ actor: actor.id, key: input.operationKey }).slice(0,32)}`;
        const event: ProtectionDraftCaseEvent = { id: `event-${hash({ id, revision: 0 }).slice(0,32)}`, caseId: id, revision: 0,
          actorId: actor.id, actorRole: actor.role, operationKey: input.operationKey, occurredAt: now(), kind: "SUBMITTED", status: "SUBMITTED",
          customerReason: input.customerReason, documentMetadata: await metadata(input.documentIds, actor.id), assessment: null };
        const c: ProtectionDraftCase = { kind: "PERSISTED_CASE_DRAFT", id, ownerId: actor.id, revision: 0, status: "SUBMITTED",
          reportedShipmentReference: input.reportedShipmentReference, shipmentVerified: false, termsVersion: config.termsVersion,
          termsText: config.termsText, configRevision: config.revision, previewId: preview?.id ?? null, feeCents: preview?.preview.feeCents ?? null,
          coverageState: "NOT_OFFERED", payoutState: "NOT_REQUESTED", canPay: false, assessment: null, events: [event], createdAt: event.occurredAt };
        await tx.insertCase(c); await tx.appendEvent(event); return c;
      });
    },
    async getCaseDraft(actor: ProtectionActor, raw: unknown) {
      const input = protectionCaseIdInput.parse(raw); checkActor(actor);
      return store.transaction(async tx => { await ready(tx, actor); return snapshot(await owned(tx, actor, input.caseId)); });
    },
    async getMyCases(actor: ProtectionActor, raw: unknown = { limit: 20 }) {
      checkActor(actor); const input = protectionListInput.parse(raw);
      return store.transaction(async tx => { await ready(tx, actor); return snapshot(await tx.listCases(actor.id, input.limit, input.beforeId)); });
    },
    async adminListCases(actor: ProtectionActor, raw: unknown = { limit: 20 }) {
      checkActor(actor, true); const input = protectionListInput.parse(raw);
      return store.transaction(async tx => { await ready(tx, actor); return snapshot(await tx.listCases(null, input.limit, input.beforeId)); });
    },
    async transitionCase(actor: ProtectionActor, raw: unknown) {
      checkActor(actor); const input = protectionTransitionInput.parse(raw);
      return mutate(actor, "TRANSITION", input, async tx => {
        const c = await owned(tx, actor, input.caseId);
        if (c.revision !== input.expectedRevision) fail("CONFLICT", "案件版本已更新，請重新載入。");
        if (actor.role === "CUSTOMER" && (c.status !== "NEEDS_INFORMATION" || input.nextStatus !== "PENDING_REVIEW")) fail("FORBIDDEN", "本人只能補充待補件案件，不能自審。");
        if (!transitions[c.status].includes(input.nextStatus)) fail("CONFLICT", "草案沒有承保或付款核准狀態，不能轉入該狀態。");
        const revision = c.revision + 1;
        const event: ProtectionDraftCaseEvent = { id: `event-${hash({ id:c.id, revision }).slice(0,32)}`, caseId: c.id, revision,
          actorId: actor.id, actorRole: actor.role, operationKey: input.operationKey, occurredAt: now(), kind: "TRANSITION", status: input.nextStatus,
          customerReason: input.customerReason, documentMetadata: await metadata(input.documentIds, c.ownerId), assessment: null };
        const next = { ...c, revision, status: input.nextStatus, events: [...c.events, event] };
        await tx.saveCase(next, c.revision); await tx.appendEvent(event); return next;
      });
    },
    async adminRecordDraftAssessment(actor: ProtectionActor, raw: unknown) {
      checkActor(actor, true); const input = protectionAssessmentInput.parse(raw);
      return mutate(actor, "ASSESSMENT", input, async tx => {
        const c = await owned(tx, actor, input.caseId);
        if (c.revision !== input.expectedRevision || c.status === "REJECTED") fail("CONFLICT", "案件版本已更新或已結束。");
        const p = c.previewId ? await tx.getPreview(c.previewId) : null;
        let assessment: ProtectionDraftAssessment = { scope: input.scope, state: "UNKNOWN", prior: input.prior, estimate: null, productScopeApproved: false };
        if (input.scope === "PARTIAL_CONTENT_UNKNOWN") assessment = { ...assessment, state: "UNSUPPORTED_PARTIAL_CONTENT" };
        else if (p && input.prior !== null) assessment = { ...assessment, state: "SYNTHETIC_ESTIMATE", estimate: estimateProtectionLossLocally(p.preview, input.lostUnitIds, input.prior) };
        const revision = c.revision + 1;
        const event: ProtectionDraftCaseEvent = { id: `event-${hash({ id:c.id, revision }).slice(0,32)}`, caseId: c.id, revision, actorId: actor.id,
          actorRole: actor.role, operationKey: input.operationKey, occurredAt: now(), kind: "ASSESSMENT", status: c.status,
          customerReason: input.customerReason, documentMetadata: [], assessment };
        const next = { ...c, revision, assessment, events: [...c.events, event] };
        await tx.saveCase(next, c.revision); await tx.appendEvent(event); return next;
      });
    },
    async getOperationReceipt(actor: ProtectionActor, raw: unknown): Promise<ProtectionMutationReceipt | ProtectionUnknownReceipt> {
      checkActor(actor); const input = protectionReceiptInput.parse(raw);
      if (["CONFIG", "PREVIEW", "ASSESSMENT"].includes(input.kind)) checkActor(actor, true);
      try { return await store.transaction(async tx => {
        await ready(tx, actor); const r = await tx.readReceipt(actor, input.kind, input.operationKey);
        return snapshot(r?.result ?? { state: "UNKNOWN" as const, ...input, retryAllowed: false as const, draftOnly: true as const });
      }); } catch (error) {
        if (!(error instanceof ProtectionDraftError) || error.code !== "PERSISTENCE_UNAVAILABLE") throw error;
        return { state: "UNKNOWN", ...input, retryAllowed: false, draftOnly: true };
      }
    },
  };
  return service;
}
export type ProtectionDraftService = ReturnType<typeof createProtectionDraftService>;
