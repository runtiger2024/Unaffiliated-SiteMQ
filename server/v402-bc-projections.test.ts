import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import type { SQLInputValue } from "node:sqlite";
import { PgDialect } from "drizzle-orm/pg-core";
import { sql, and, eq } from "drizzle-orm";
import { shipments } from "../drizzle/schema";
import { shipmentListOrderBy } from "./services/shipmentListQuery";
import { parseShipmentListHttpQuery, shipmentListQuerySchema, shipmentListSorts } from "../shared/shipmentListQuery";
import { shipmentFreshness } from "../shared/shipmentFreshness";
import { readShipmentFreshness } from "./services/shipmentFreshness";
import { customerFeeSummary, estimateFeeSummary, savedMoney } from "../shared/customerFeeSummary";
import { estimateFeeDocument, shipmentFeeDocument, customerFeeDocumentHtml } from "../shared/customerFeeDocument";
import { customerShipmentEvent, validateShipmentPublicReason, shipmentCustomerGuidance } from "../shared/shipmentCustomerGuidance";
import { buildMemberWarehouseCard, serializeSelectedFields, warehouseRecipientForMember } from "../shared/memberWarehouseShare";
import { imageDelivery } from "../shared/imageDelivery";
import { normalizeStoredHomeAnnouncement, toPublicHomeAnnouncement } from "./services/homeAnnouncement";
import { validateHomeAnnouncementSetting, normalizeHomeAnnouncement, shouldShowHomeAnnouncement, createHomeAnnouncementSnooze, homeAnnouncementConfirmation, HOME_ANNOUNCEMENT_SNOOZE_MS } from "../shared/homeAnnouncement";
import { skuVisualWrite, skuVisualSummary } from "../shared/mallSkuVisuals";
import { customerPricingRules } from "./services/customerPricingRules";
import { normalizeRateConfig } from "./services/pricing";
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as typeof import("node:sqlite");
const at = "2026-11-17T12:00:00.000Z", earlier = "2026-11-17T11:00:00.000Z";
beforeEach(() => { const forbidden = () => { throw new Error("V402_BC_NETWORK_FORBIDDEN"); }; vi.spyOn(net.Socket.prototype, "connect").mockImplementation(forbidden); vi.spyOn(http, "request").mockImplementation(forbidden); vi.spyOn(https, "request").mockImplementation(forbidden); vi.stubGlobal("fetch", forbidden); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe("BC pure public projections", () => {
  it("real SKU omissions preserve/null clear, never infer swatch", () => {
    expect(skuVisualWrite({ color: "紅" }, { color: "紅", swatchHex: "#ABCDEF", appearanceSummary: "真摘要" })).toEqual({ swatchHex: "#ABCDEF", appearanceSummary: "真摘要" });
    expect(skuVisualWrite({ color: "", swatchHex: null, appearanceSummary: null })).toEqual({ swatchHex: null, appearanceSummary: null });
    expect(() => skuVisualWrite({ color: "", swatchHex: "#ABCDEF" })).toThrow();
    const s = { id: 1, productId: 1, color: "胡桃木", size: "", style: "", imageUrl: null };
    expect(skuVisualSummary(s).swatchHex).toBeNull(); expect(skuVisualSummary(s, { ...s, id: 2, productId: 2, color: "紅" }).changedFields).toEqual([]);
  });
  it("last event must match current state; updatedAt and financial events never advance it", () => {
    const s = { id: 1, userId: 10, status: "SHIPPED", revision: 3, updatedAt: at };
    const e = { id: 1, shipmentId: 1, userId: 10, status: "SHIPPED", action: "STATUS_CHANGE", createdAt: earlier, shipmentRevision: 3 };
    expect(shipmentFreshness(s, [e, { ...e, id: 2, action: "PAYMENT_APPROVED", createdAt: at }], at).logisticsLastChangedAt).toBe(earlier);
    for (const bad of [{ ...e, id: 2, status: "PROCESSING", createdAt: at }, { ...e, shipmentRevision: 4 }, { ...e, createdAt: "2026-11-18T00:00:00Z" }, { ...e, createdAt: "2026-11-17 11:00:00" }]) expect(shipmentFreshness(s, [e, bad], at).logisticsLastChangedAt).toBeNull();
    expect(shipmentFreshness(s, [{ ...e, userId: 11 }], at).logisticsLastChangedAt).toBeNull();
  });
  it("completed time remains separate from delivered time", () => {
    const s = { id: 1, userId: 10, status: "DELIVERED", revision: 3, deliveredAt: earlier, completedAt: at };
    expect(shipmentFreshness(s, [], at)).toMatchObject({ logisticsLastChangedAt: at, logisticsLastChangeKind: "CONFIRM_COMPLETE" }); expect(s.deliveredAt).toBe(earlier);
    expect(shipmentFreshness({ ...s, status: "AWAITING_REVIEW" }, [], at).logisticsLastChangedAt).toBeNull();
  });
  it("batched page reader is bounded, owner-paired, and necessary read failure propagates", async () => {
    const orderBy = vi.fn().mockResolvedValue([{ id: 1, shipmentId: 1, userId: 11, status: "SHIPPED", action: "STATUS_CHANGE", createdAt: earlier }]);
    const reader = { select: vi.fn(() => ({ from: () => ({ where: () => ({ orderBy }) }) })) };
    const result = await readShipmentFreshness(reader, [{ id: 1, userId: 10, status: "SHIPPED", revision: 2 }], () => new Date(at));
    expect(result.data[0].logisticsLastChangedAt).toBeNull(); expect(result.dataReadAt).toBe(at); expect(reader.select).toHaveBeenCalledTimes(1);
    orderBy.mockRejectedValue(new Error("ISOLATED_EVENT_READ_FAILURE")); await expect(readShipmentFreshness(reader, [{ id: 1, userId: 10, status: "SHIPPED" }])).rejects.toThrow("ISOLATED_EVENT_READ_FAILURE");
  });
  it("fee rows de-duplicate existing minimum/discount/service, null is not zero", () => {
    const s = customerFeeSummary({ phase: "recorded", total: "115.00", breakdown: { subtotal: 100, minChargeDiff: 20, surcharges: [{ name: "低消補足", amount: 20, reason: "SECRET" }, { name: "會員等級優惠", amount: -10 }, { name: "附加服務：內部SECRET", amount: 5 }], levelInfo: { savedAmount: 10 } } });
    expect(s.rows.map(r => r.amount)).toEqual([100, 20, 5, -10]); expect(s.total).toBe(115); expect(s.reconciliation).toBe("matched"); expect(JSON.stringify(s)).not.toContain("SECRET");
    expect(customerFeeSummary({ phase: "recorded", total: 0 }).total).toBe(0); expect(customerFeeSummary({ phase: "recorded", total: null }).total).toBeNull();
    expect(savedMoney("")).toBeNull(); expect(savedMoney("1e3")).toBeNull();
    const mismatch = customerFeeSummary({ phase: "recorded", total: 123, breakdown: { subtotal: 100 } }); expect(mismatch.total).toBe(123); expect(mismatch.rows).toHaveLength(1); expect(mismatch.reconciliation).toBe("mismatch");
    expect(customerFeeSummary({ phase: "packing_required", total: 900, breakdown: { subtotal: 900 } })).toMatchObject({ total: null, rows: [] });
  });
  it("estimate summary reads returned amounts; saved document dates never become export dates", () => {
    expect(estimateFeeSummary({ totalFreight: 100, finalFreight: 200, totalDeliveryFee: 100, remoteFee: 20, finalTotal: 320, mode: "sea_express" }).rows.map(r => r.amount)).toEqual([100, 100, 100, 20]);
    const meta = estimateFeeDocument(7, earlier); expect(meta.quotedAt).toBe(earlier); expect(shipmentFeeDocument("FS001").checkStatus).toBe("unknown");
    const summary = customerFeeSummary({ phase: "recorded", total: 123, breakdown: { subtotal: 123 } });
    const html = customerFeeDocumentHtml({ ...summary, notice: "<script>SECRET</script>" }, meta, at);
    expect(html).toContain(earlier); expect(html).toContain(at); expect(html).toContain("&lt;script&gt;"); expect(html).not.toContain("<script>");
  });
  it("reasons require explicit appropriate code, no internal-note fallback", () => {
    expect(() => validateShipmentPublicReason("CUSTOMS_RANDOM_INSPECTION", "SHIPPED")).toThrow();
    const e = customerShipmentEvent({ id: 1, status: "CUSTOMS_INSPECTION", action: "STATUS_CHANGE", createdAt: earlier, metadata: { publicReasonCode: "CUSTOMS_RANDOM_INSPECTION", note: "SECRET" } });
    expect(e.publicReason).toContain("抽查"); expect(JSON.stringify(e)).not.toContain("SECRET");
    expect(customerShipmentEvent({ id: 1, status: "CUSTOMS_INSPECTION", action: "STATUS_CHANGE", createdAt: at, metadata: { reason: "SECRET" } }).publicReason).toBeNull();
    expect(shipmentCustomerGuidance({ status: "PENDING_PAYMENT", packingRequired: true }).action).toBe("NONE");
    expect(shipmentCustomerGuidance({ status: "AWAITING_REVIEW" }).memberInstruction).not.toContain("憑證已送出");
  });
  it("member warehouse sharing uses brand plus current member number and excludes private fields", () => {
    const w = { id: 3, code: "A", name: "正式倉", recipient: "正式收件人", phone: "00123", postalCode: "", address: "公開地址", isDefault: true, note: "SECRET" };
    expect(warehouseRecipientForMember(w.recipient, "RP009")).toBe("小跑豬+RP009");
    const card = buildMemberWarehouseCard({ memberNo: "RP009", warehouse: w }); expect(card.canExport).toBe(true);
    expect(serializeSelectedFields(card, ["address", "memberNo", "postalCode", "recipient"])).toBe("會員編號：RP009\n收件人：小跑豬+RP009\n地址：公開地址");
    expect(JSON.stringify(card)).not.toContain("SECRET"); expect(buildMemberWarehouseCard({ memberNo: null, warehouse: w }).values.recipient).toBeNull();
  });
  it("Cloudinary only derives confirmed unsigned versioned same file", () => {
    const url = "https://res.cloudinary.com/confirmed/image/upload/v123/a/item.jpg";
    expect(imageDelivery(url, "thumb", ["confirmed"])).toMatchObject({ derived: true, deliveryUrl: "https://res.cloudinary.com/confirmed/image/upload/c_limit,w_256,h_256/v123/a/item.jpg" });
    for (const unknown of [url + "?sig=x", url.replace("v123/", "s--signed--/v123/"), url.replace("v123/", "w_300/v123/"), url.replace("v123/", ""), url.replace("confirmed", "other"), "https://example.com/item.jpg"]) expect(imageDelivery(unknown, "large", ["confirmed"]).deliveryUrl).toBe(unknown);
    expect(imageDelivery(url, "preview").derived).toBe(false);
  });
  it("announcement schedule and ordinary defaults preserve original V399 content hash/snooze", () => {
    const raw = { enabled: true, text: "", color: "info", imageUrl: "", schemaVersion: 2, title: "公告", summary: "摘要", body: [{ type: "paragraph", runs: [{ text: "既有內容", size: 16, bold: false, color: "neutral" }] }], imageAlt: "", imageCaption: "", imageFallbackText: "" };
    const base = normalizeStoredHomeAnnouncement(raw); const { enabled, ...canonical } = validateHomeAnnouncementSetting(raw);
    expect(base.contentVersion).toBe(createHash("sha256").update(JSON.stringify(canonical)).digest("hex"));
    const ordinary = normalizeStoredHomeAnnouncement({ ...raw, importance: "general", confirmationPolicy: "dismiss", startsAt: earlier, endsAt: "2026-11-18T00:00:00Z" }); expect(ordinary.contentVersion).toBe(base.contentVersion);
    expect(toPublicHomeAnnouncement({ ...raw, startsAt: at }, new Date(earlier)).enabled).toBe(false);
    expect(toPublicHomeAnnouncement({ ...raw, startsAt: at }, new Date(at)).enabled).toBe(true);
    expect(toPublicHomeAnnouncement({ ...raw, endsAt: at }, new Date(at)).enabled).toBe(false);
    expect(() => validateHomeAnnouncementSetting({ ...raw, startsAt: "2026-02-30T00:00:00Z" })).toThrow();
    expect(() => validateHomeAnnouncementSetting({ ...raw, startsAt: at, endsAt: earlier })).toThrow();
    const announcement = normalizeHomeAnnouncement(base, Date.parse(at))!; const snooze = createHomeAnnouncementSnooze(announcement, Date.parse(at));
    expect(shouldShowHomeAnnouncement(announcement, snooze, Date.parse(at))).toBe(false);
    const important = normalizeHomeAnnouncement(normalizeStoredHomeAnnouncement({ ...raw, importance: "important", confirmationPolicy: "acknowledge" }), Date.parse(at))!;
    const importantSnooze = createHomeAnnouncementSnooze(important, Date.parse(at));
    expect(importantSnooze).toEqual({ version: important.version, until: Date.parse(at) + HOME_ANNOUNCEMENT_SNOOZE_MS });
    expect(shouldShowHomeAnnouncement(important, importantSnooze, Date.parse(at))).toBe(false);
    expect(shouldShowHomeAnnouncement(important, importantSnooze, importantSnooze.until)).toBe(true);
    expect(shouldShowHomeAnnouncement(important, { ...importantSnooze, version: "old-content" }, Date.parse(at))).toBe(true);
    expect(homeAnnouncementConfirmation(important)).toMatchObject({ blocksPublicFunctions: false, blocksAccountFunctions: false, recordsMemberReceipt: false, canSnooze: true, requiresAcknowledgement: false, marksAsRead: false });
  });
  it("sea rules copy is fully dynamic, includes custom one-cai divisor", () => {
    const result = customerPricingRules(normalizeRateConfig({ seaExpress: { volumeDivisor: 9000, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, maxPackedWeight: 30, caiVolumeDivisor: 9000, transferBoardThresholdCai: 20, minimumCharge: 321 }, categories: { custom: { name: "自訂", weightRate: 66, volumeRate: 0, pricingMode: "sea_express", seaExpress: { volumeDivisor: 7000, caiVolumeDivisor: 9000 } } } }));
    expect(result.seaExpress).toMatchObject({ volumeDivisor: 9000, caiVolumeDivisor: 9000, maxPackedWeight: 30, minWeightForFreeDelivery: 10, underweightDeliveryFee: 100, minimumCharge: 321 });
    expect(result.categories.find(c => c.key === "custom")?.seaExpress?.volumeDivisor).toBe(7000);
  });
});
describe("BC full-query DB sorting", () => {
  it.each(shipmentListSorts)("orders 61 own records before paging under %s", sort => {
    const db = new DatabaseSync(":memory:"); db.exec('CREATE TABLE shipments(id INTEGER, "userId" INTEGER, "createdAt" TEXT, "updatedAt" TEXT, status TEXT)');
    const statuses = ["PENDING_PAYMENT", "AWAITING_REVIEW", "PENDING", "OCEAN_EXPRESS", "PROCESSING", "CUSTOMS_INSPECTION", "SHIPPED", "DELIVERED", "RETURNED", "CANCELLED", "UNKNOWN"];
    for (let i = 1; i <= 122; i++) db.prepare('INSERT INTO shipments VALUES(?,?,?,?,?)').run(i, i <= 61 ? 10 : 11, String(i % 5).padStart(3, "0"), String((123-i) % 7).padStart(3, "0"), statuses[i % statuses.length]);
    const ordering = sql.join(shipmentListOrderBy(sort), sql`, `);
    const dialect = new PgDialect(); const base = sql`SELECT * FROM ${shipments} WHERE ${eq(shipments.userId, 10)} ORDER BY ${ordering}`;
    const q = dialect.sqlToQuery(base); const query = q.sql.replace(/\$(\d+)/g, "?$1");
    const bindings: Record<string, SQLInputValue> = Object.fromEntries(q.params.map((p, i) => {
      if (p !== null && typeof p !== "string" && typeof p !== "number" && typeof p !== "bigint" && !(p instanceof Uint8Array)) throw new Error("BC_UNSUPPORTED_SQL_BINDING");
      return [String(i+1), p];
    }));
    const all = db.prepare(query).all(bindings); const paged: unknown[] = [];
    for (let page = 0; page < 4; page++) paged.push(...db.prepare(query + ` LIMIT 20 OFFSET ${page*20}`).all(bindings));
    expect(paged).toEqual(all); expect(all).toHaveLength(61); expect(new Set(all.map(r => r.id)).size).toBe(61); expect(all.every(r => r.userId === 10)).toBe(true);
    if (sort === "created_desc") expect(all[0].createdAt).toBe("004"); if (sort === "progress_asc") expect(all[0].status).toBe("PENDING_PAYMENT");
    db.close();
  });
  it("REST and tRPC reject invalid page/limit/sort/arrays", () => {
    expect(parseShipmentListHttpQuery({ page: "2", limit: "20", sort: "created_asc" }).sort).toBe("created_asc");
    for (const input of [{ page: "1.5" }, { limit: "101" }, { sort: ["created_asc", "created_desc"] }, { sort: "id; DROP TABLE" }]) expect(() => parseShipmentListHttpQuery(input)).toThrow();
    expect(() => shipmentListQuerySchema.parse({ page: 1.5 })).toThrow();
  });
});
