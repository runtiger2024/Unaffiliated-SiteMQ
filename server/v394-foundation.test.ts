import { describe, expect, it, vi } from "vitest";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as db from "../drizzle/schema";
import {
  twdToCents, centsToTwd, sumTwd, multiplyTwd, twdAmountSchema, normalizeMallInvoice, invoiceSchema,
  mallInputs, mallAdminInputs, productSaveSchema, availableSkuQuantity, skuCombinationKey, paymentExpiry,
  fulfillmentGroupKey, isTrustedHttpsUrl, canCancelWithoutReview, canExpireOrder, assertCanFulfill,
  assertCanRestock, assertPaymentReviewable, assertCanSubmitProof, assertQuoteAcceptable, toUtcIso,
  assertCanCompleteGroup, assertCanReviewReturn, assertCanRecordRefund, assertCanIssueMallInvoice,
  reserveSkuInventory, releaseSkuInventory,
} from "../shared/mall";
import { assertSameWarehouse, assertWarehouseCanDeactivate, assertRevision, warehouseInputs, publicWarehouse } from "../shared/warehouse";
import { validateV394MigrationAuthorization, parseLegacyWarehouseInfo, applyV394Migration } from "../scripts/apply-v394-migration.mjs";

const sku = { skuCode: "TEST-SKU", color: "blue", size: "M", style: "", warehousePrice: "10.10", directPrice: "20.20", saleMode: "IN_STOCK" as const, stockOnHand: 10, preorderLimit: null, leadTimeDays: null };
const product = { name: "測試用商品", description: "純測試文字", imageUrls: ["https://images.example.com/a.png"], warehouseId: 1, skus: [sku] };
const cancelInput = { status: "OPEN" as const, payments: [{ status: "PENDING" as const, proofUrl: null }], invoiceStatus: "NONE" as const, hasFulfilledItems: false };
const fulfillInput = { orderStatus: "OPEN" as const, basePaymentStatus: "APPROVED" as const, groupStatus: "PENDING" as const, deliveryMode: "DIRECT_TW" as const, extraChargeStatus: "UNCONFIRMED" as const, quote: null, quoteRevision: 0, extraPaymentStatus: null };
const quote = { amount: "0.00", status: "ACCEPTED" as const, acceptedAt: "2026-11-16T00:00:00.000Z", revision: 1 };
const now = new Date("2026-11-16T00:00:00.000Z");

describe("V394 exact TWD decimal strings", () => {
  it.each([["0", 0], ["0.1", 10], ["10.01", 1001], ["999999999999.99", 99999999999999], ["90071992547409.91", Number.MAX_SAFE_INTEGER]])("parses %s without floating rounding", (value, expected) => expect(twdToCents(value)).toBe(expected));
  it.each(["", " 1", "01", "1.", ".1", "-1", "+1", "1e3", "1,000", "1.001", "NaN", "Infinity", "90071992547409.92"])("rejects unsafe amount %s", v => expect(() => twdToCents(v)).toThrow());
  it("rejects non-string input and unsafe cent arithmetic", () => {
    expect(() => twdToCents(1 as unknown as string)).toThrow();
    expect(() => centsToTwd(0.5)).toThrow(); expect(() => centsToTwd(-1)).toThrow();
    expect(() => multiplyTwd("90071992547409.91", 2)).toThrow();
    expect(() => sumTwd(["90071992547409.91", "0.01"])).toThrow();
    expect(() => multiplyTwd("1.00", 1.1)).toThrow();
  });
  it("sums and multiplies exact decimal cents", () => {
    expect(sumTwd(["0.1", "0.2", "99.99"])).toBe("100.29");
    expect(multiplyTwd("10.10", 3)).toBe("30.30"); expect(centsToTwd(1)).toBe("0.01");
    expect(twdAmountSchema.parse("1.2")).toBe("1.20");
    expect(twdAmountSchema.safeParse("1000000000000.00").success).toBe(false);
  });
});

describe("V394 product / checkout validation", () => {
  it("retains current personal/company invoice rules", () => {
    expect(normalizeMallInvoice({})).toEqual({ taxId: "", invoiceTitle: "", email: "", type: "PERSONAL" });
    expect(normalizeMallInvoice({ taxId: " 12345678 ", invoiceTitle: " 測試公司 " }).type).toBe("COMPANY");
    for (const input of [{ taxId: "1234567", invoiceTitle: "測試公司" }, { invoiceTitle: "測試公司" }, { taxId: "12345678" }, { email: "not-email" }]) expect(invoiceSchema.safeParse(input).success).toBe(false);
  });
  it("validates full SKU prices, bounded preorder and normalized combination uniqueness", () => {
    expect(productSaveSchema.safeParse(product).success).toBe(true);
    expect(productSaveSchema.safeParse({ ...product, id: 1 }).success).toBe(false);
    expect(productSaveSchema.safeParse({ ...product, skus: [{ ...sku, warehousePrice: "0" }] }).success).toBe(false);
    expect(productSaveSchema.safeParse({ ...product, skus: [{ ...sku, saleMode: "PREORDER" }] }).success).toBe(false);
    expect(productSaveSchema.safeParse({ ...product, skus: [{ ...sku, saleMode: "PREORDER", preorderLimit: 5, leadTimeDays: 30 }] }).success).toBe(true);
    expect(productSaveSchema.safeParse({ ...product, skus: [sku, { ...sku, skuCode: "OTHER", color: " blue " }] }).success).toBe(false);
    expect(skuCombinationKey({ color: "Ａ", size: "M", style: "" })).toBe(skuCombinationKey({ color: "A", size: "M", style: "" }));
    expect(productSaveSchema.safeParse({ ...product, isActive: true, imageUrls: [] }).success).toBe(false);
  });
  it("does not trust client totals or allow empty cart mutations", () => {
    expect(mallInputs.updateCart.safeParse({ id: 1 }).success).toBe(false);
    expect(mallInputs.removeCart.safeParse({ ids: [1, 1] }).success).toBe(false);
    expect(mallInputs.addCart.safeParse({ skuId: 1, quantity: 0, deliveryMode: "WAREHOUSE" }).success).toBe(false);
    const checkout = { cartItemIds: [1], idempotencyKey: "v394-test-key", recipient: { name: "測試會員", phone: "0000000000", address: "測試地址" }, invoice: {} };
    expect(mallInputs.checkout.safeParse(checkout).success).toBe(true);
    expect(mallInputs.checkout.safeParse({ ...checkout, amount: "0.00" }).success).toBe(false);
    expect(mallInputs.submitPaymentProof.safeParse({ orderId: 1, paymentId: 2, proofUrl: "https://images.example.com/test.png", bankLastFive: "12345" }).success).toBe(true);
    expect(mallAdminInputs.reviewPayment.safeParse({ paymentId: 1, approved: false }).success).toBe(false);
    expect(mallAdminInputs.quoteExtraCharge.safeParse({ groupId: 1, amount: "0", description: "客服已確認無附加費" }).success).toBe(true);
  });
  it.each(["http://images.example.com/a", "javascript:alert(1)", "https://localhost/a", "https://127.0.0.1/a", "https://[::1]/a", "https://user:pass@example.com/a", "https://example.com:444/a", "https://test.local/a"])("rejects unsafe URL %s", url => expect(isTrustedHttpsUrl(url)).toBe(false));
  it("supports exact configured storage hosts", () => {
    expect(isTrustedHttpsUrl("https://images.example.com/a", ["images.example.com"])).toBe(true);
    expect(isTrustedHttpsUrl("https://evil.images.example.com/a", ["images.example.com"])).toBe(false);
  });
});

describe("V394 inventory and transactional-state pure guards", () => {
  it("does not invent unlimited preorder or permit oversold stock", () => {
    const stock = { saleMode: "IN_STOCK" as const, stockOnHand: 5, stockReserved: 3, preorderLimit: null, preorderReserved: 0 };
    expect(availableSkuQuantity(stock)).toBe(2);
    expect(() => availableSkuQuantity({ ...stock, stockReserved: 6 })).toThrow();
    expect(() => availableSkuQuantity({ ...stock, saleMode: "PREORDER" })).toThrow();
    expect(availableSkuQuantity({ ...stock, saleMode: "PREORDER", preorderLimit: 3, preorderReserved: 3 })).toBe(0);
  });
  it("separates warehouses/modes/preorder delivery batches", () => {
    const group = { warehouseId: 1, deliveryMode: "WAREHOUSE" as const, saleMode: "IN_STOCK" as const };
    expect(fulfillmentGroupKey(group)).not.toBe(fulfillmentGroupKey({ ...group, warehouseId: 2 }));
    expect(fulfillmentGroupKey(group)).not.toBe(fulfillmentGroupKey({ ...group, deliveryMode: "DIRECT_TW" }));
    expect(fulfillmentGroupKey({ ...group, saleMode: "PREORDER", leadTimeDays: 30 })).not.toBe(fulfillmentGroupKey({ ...group, saleMode: "PREORDER", leadTimeDays: 60 }));
  });
  it("null payment window never enables automatic expiry", () => {
    expect(paymentExpiry(now, null)).toBeNull(); expect(() => paymentExpiry(now, 0)).toThrow();
    expect(paymentExpiry(now, 1)?.toISOString()).toBe("2026-11-16T01:00:00.000Z");
    expect(canExpireOrder({ ...cancelInput, expiresAt: null }, now)).toBe(false);
    expect(canExpireOrder({ ...cancelInput, expiresAt: now }, now)).toBe(true);
    expect(canExpireOrder({ ...cancelInput, expiresAt: now, payments: [{ status: "REVIEWING", proofUrl: "proof" }] }, now)).toBe(false);
  });
  it("blocks direct cancellation after proof, invoice or fulfillment", () => {
    expect(canCancelWithoutReview(cancelInput)).toBe(true);
    expect(canCancelWithoutReview({ ...cancelInput, payments: [] })).toBe(false);
    expect(canCancelWithoutReview({ ...cancelInput, payments: [{ status: "REJECTED", proofUrl: "proof" }] })).toBe(false);
    expect(canCancelWithoutReview({ ...cancelInput, invoiceStatus: "ISSUING" })).toBe(false);
    expect(canCancelWithoutReview({ ...cancelInput, hasFulfilledItems: true })).toBe(false);
  });
  it("requires base payment approval even for warehouse shipping", () => {
    expect(() => assertCanFulfill({ ...fulfillInput, deliveryMode: "WAREHOUSE", basePaymentStatus: "REVIEWING" })).toThrow();
    expect(() => assertCanFulfill({ ...fulfillInput, deliveryMode: "WAREHOUSE" })).not.toThrow();
    expect(() => assertCanFulfill({ ...fulfillInput, deliveryMode: "WAREHOUSE", groupStatus: "COMPLETED" })).toThrow();
  });
  it("never treats unknown extra fees as zero, requires current accepted zero quote", () => {
    expect(() => assertCanFulfill(fulfillInput)).toThrow();
    expect(() => assertCanFulfill({ ...fulfillInput, quote, quoteRevision: 1, extraChargeStatus: "ACCEPTED" })).not.toThrow();
    expect(() => assertCanFulfill({ ...fulfillInput, quote: { ...quote, status: "QUOTED" }, quoteRevision: 1, extraChargeStatus: "ACCEPTED" })).toThrow();
    expect(() => assertCanFulfill({ ...fulfillInput, quote, quoteRevision: 2, extraChargeStatus: "ACCEPTED" })).toThrow();
  });
  it("requires full extra-payment approval for nonzero accepted quote", () => {
    const input = { ...fulfillInput, quote: { ...quote, amount: "25.00" }, quoteRevision: 1, extraChargeStatus: "PAID" as const };
    expect(() => assertCanFulfill(input)).toThrow();
    expect(() => assertCanFulfill({ ...input, extraPaymentStatus: "APPROVED" })).not.toThrow();
    expect(() => assertCanFulfill({ ...input, extraPaymentStatus: "REVIEWING" })).toThrow();
  });
  it("rejects replayed reviews, stale quotes, expired proof and unsafe restocking", () => {
    expect(() => assertPaymentReviewable({ status: "APPROVED", proofUrl: "proof" })).toThrow();
    expect(() => assertPaymentReviewable({ status: "REVIEWING", proofUrl: null })).toThrow();
    expect(() => assertPaymentReviewable({ status: "REVIEWING", proofUrl: "proof" })).not.toThrow();
    expect(() => assertCanSubmitProof({ status: "OPEN", expiresAt: now.toISOString() }, { status: "PENDING" }, now)).toThrow();
    expect(() => assertCanSubmitProof({ status: "OPEN", expiresAt: null }, { status: "PENDING" }, now)).not.toThrow();
    expect(() => assertQuoteAcceptable({ status: "SUPERSEDED", revision: 1 }, 1)).toThrow();
    const item = { fulfilledAt: now.toISOString(), receivedBackAt: null, restockedAt: null, reservationReleasedAt: null };
    expect(() => assertCanRestock(item)).toThrow();
    expect(() => assertCanRestock({ ...item, receivedBackAt: now.toISOString() })).not.toThrow();
    expect(() => assertCanRestock({ ...item, receivedBackAt: now.toISOString(), restockedAt: now.toISOString() })).toThrow();
  });
  it("serializes explicit timezone as UTC and rejects ambiguous dates", () => {
    expect(toUtcIso("2026-11-16T08:00:00+08:00")).toBe(now.toISOString());
    expect(() => toUtcIso("2026-11-16T08:00:00")).toThrow(); expect(() => toUtcIso(new Date("invalid"))).toThrow();
  });
  it("guards partial fulfillment completion, manual refund and invoice issuance", () => {
    expect(() => assertCanCompleteGroup({ orderStatus: "OPEN", groupStatus: "PARTIALLY_FULFILLED", itemCount: 2, fulfilledItemCount: 1 })).toThrow();
    expect(() => assertCanCompleteGroup({ orderStatus: "OPEN", groupStatus: "FULFILLED", itemCount: 2, fulfilledItemCount: 2 })).not.toThrow();
    expect(() => assertCanReviewReturn("REQUESTED")).not.toThrow();
    expect(() => assertCanReviewReturn("APPROVED", 1)).not.toThrow();
    expect(() => assertCanReviewReturn("REFUNDED", 1)).toThrow();
    const refund = { returnStatus: "APPROVED" as const, amount: "100.00", approvedPaidAmount: "100.00", existingRefundedAmount: null, bankReference: null };
    expect(() => assertCanRecordRefund(refund)).not.toThrow();
    expect(() => assertCanRecordRefund({ ...refund, amount: "100.01" })).toThrow();
    expect(() => assertCanRecordRefund({ ...refund, existingRefundedAmount: "100.00" })).toThrow();
    const invoice = { orderStatus: "OPEN" as const, basePaymentStatus: "APPROVED" as const, invoiceStatus: "NONE" as const, hasOpenReturn: false };
    expect(() => assertCanIssueMallInvoice(invoice)).not.toThrow();
    expect(() => assertCanIssueMallInvoice({ ...invoice, invoiceStatus: "ISSUING" })).toThrow();
    expect(() => assertCanIssueMallInvoice({ ...invoice, hasOpenReturn: true })).toThrow();
  });
  it("plans exact reserve/release without mutating original locked row", () => {
    const inventory = { stockOnHand: 5, stockReserved: 1, preorderLimit: 3, preorderReserved: 0 };
    const reserved = reserveSkuInventory(inventory, "IN_STOCK", 2);
    expect(reserved.stockReserved).toBe(3); expect(inventory.stockReserved).toBe(1);
    expect(releaseSkuInventory(reserved, "IN_STOCK", 2)).toEqual(inventory);
    expect(() => reserveSkuInventory(inventory, "IN_STOCK", 5)).toThrow();
    expect(() => releaseSkuInventory(inventory, "IN_STOCK", 2)).toThrow();
    expect(reserveSkuInventory(inventory, "PREORDER", 3).preorderReserved).toBe(3);
    expect(() => reserveSkuInventory(inventory, "PREORDER", 4)).toThrow();
  });
});

describe("V394 warehouses", () => {
  it("all-legacy stays legacy; mixed/new warehouses reject instead of default backfill", () => {
    expect(assertSameWarehouse([null, undefined])).toBeNull(); expect(assertSameWarehouse([1, 1])).toBe(1);
    expect(() => assertSameWarehouse([null, 1])).toThrow(); expect(() => assertSameWarehouse([1, 2])).toThrow(); expect(() => assertSameWarehouse([])).toThrow();
  });
  it("checks revision and all open work before deactivation", () => {
    expect(() => assertRevision(2, 1)).toThrow(); expect(() => assertRevision(1, 1)).not.toThrow();
    const clear = { isDefault: false, activeProducts: 0, openOrders: 0, openPackages: 0 };
    expect(() => assertWarehouseCanDeactivate(clear)).not.toThrow();
    for (const occupied of [{ isDefault: true }, { activeProducts: 1 }, { openOrders: 1 }, { openPackages: 1 }, { openShipments: 1 }, { openOrders: -1 }]) expect(() => assertWarehouseCanDeactivate({ ...clear, ...occupied })).toThrow();
  });
  it("requires revision on edits and sanitizes public output", () => {
    const warehouse = { code: "test_1", name: "測試倉", recipient: "測試收件人", phone: "0000000000", postalCode: "", address: "測試地址" };
    expect(warehouseInputs.save.parse(warehouse).code).toBe("TEST_1");
    expect(warehouseInputs.save.safeParse({ ...warehouse, id: 1 }).success).toBe(false);
    expect(warehouseInputs.save.safeParse({ ...warehouse, id: 1, expectedRevision: 1 }).success).toBe(true);
    expect(publicWarehouse({ ...warehouse, id: 1, isDefault: false, internalNotes: "not public" } as Parameters<typeof publicWarehouse>[0])).not.toHaveProperty("internalNotes");
  });
});

describe("V394 Drizzle invariants", () => {
  it("declares all 12 tables, financial owner preservation and nullable legacy warehouse", () => {
    const tables = [db.warehouses, db.mallProducts, db.mallSkus, db.mallCartItems, db.mallOrders, db.mallOrderItems, db.mallFulfillmentGroups, db.mallPayments, db.mallExtraChargeQuotes, db.mallOrderEvents, db.mallReturns, db.mallSettings];
    expect(tables.map(t => getTableConfig(t).name)).toHaveLength(12);
    expect(db.packages.warehouseId.notNull).toBe(false); expect(db.shipments.warehouseId.notNull).toBe(false);
    for (const table of [db.mallOrders, db.mallPayments, db.mallReturns, db.mallOrderEvents]) {
      expect(table.userId.notNull).toBe(false);
      expect(getTableConfig(table).foreignKeys.some(f => f.reference().foreignTable === db.users && f.onDelete === "set null")).toBe(true);
    }
    expect(getTableConfig(db.mallCartItems).foreignKeys.some(f => f.onDelete === "cascade")).toBe(true);
  });
  it("exposes unique idempotency/base-payment/current-quote/default/stock constraints", () => {
    expect(getTableConfig(db.mallOrders).indexes.some(i => i.config.name === "mallOrders_user_idempotency_unique" && i.config.unique)).toBe(true);
    expect(getTableConfig(db.mallPayments).indexes.some(i => i.config.name === "mallPayments_base_order_unique" && i.config.where)).toBe(true);
    expect(getTableConfig(db.mallExtraChargeQuotes).indexes.some(i => i.config.name === "mallQuotes_single_current_unique" && i.config.where)).toBe(true);
    expect(getTableConfig(db.warehouses).indexes.some(i => i.config.name === "warehouses_single_default_unique" && i.config.where)).toBe(true);
    expect(getTableConfig(db.mallSkus).checks.map(c => c.name)).toContain("mallSkus_stock_check");
    expect(db.paymentRelatedTypeEnum.enumValues).toEqual(["shipment", "wallet_topup", "furniture"]);
  });
});

const approval = { V394_DATABASE_URL: "postgres://test:test@localhost/v394_test", V394_MIGRATION_APPROVAL: "I_HAVE_SEPARATE_V394_MIGRATION_AUTHORIZATION" };
const args = ["--apply", "--target=isolated", "--confirm-database=v394_test"];
describe("V394 guarded manual migration mocked transaction", () => {
  it("rejects missing authorization, implicit database fallback and production bypass", () => {
    expect(() => validateV394MigrationAuthorization([], approval)).toThrow();
    expect(() => validateV394MigrationAuthorization(args, { DATABASE_URL: approval.V394_DATABASE_URL, V394_MIGRATION_APPROVAL: approval.V394_MIGRATION_APPROVAL })).toThrow();
    expect(() => validateV394MigrationAuthorization(args, { ...approval, V394_DATABASE_URL: "postgres://test:test@remote.example.com/v394_test" })).toThrow();
    expect(() => validateV394MigrationAuthorization(["--apply", "--target=production", "--confirm-database=v394_test"], approval)).toThrow();
    expect(validateV394MigrationAuthorization(args, approval).target).toBe("isolated");
  });
  it("does not construct or connect any client without authorization", async () => {
    const factory = vi.fn(); await expect(applyV394Migration([], {}, factory)).rejects.toThrow(); expect(factory).not.toHaveBeenCalled();
  });
  it("runs authorized additive SQL inside one transaction without inserting fixtures/imports", async () => {
    const client = { connect: vi.fn(), query: vi.fn().mockResolvedValue({ rows: [] }), end: vi.fn() };
    const result = await applyV394Migration(args, approval, async () => client);
    expect(result).toMatchObject({ applied: true, importedWarehouse: false });
    expect(client.query.mock.calls[0][0]).toBe("BEGIN");
    expect(client.query.mock.calls.at(-1)?.[0]).toBe("COMMIT");
    const sql = client.query.mock.calls[2][0] as string;
    expect(sql).not.toMatch(/\bDROP\s+(TABLE|INDEX)|\bALTER\s+TYPE|\bINSERT\s+INTO|\bUPDATE\s+"packages"/i);
    expect(sql.indexOf('CREATE UNIQUE INDEX "mallOrders_id_user_unique"')).toBeLessThan(sql.indexOf('ADD CONSTRAINT "mallPayments_order_user_fk"'));
    expect(client.end).toHaveBeenCalledOnce();
  });
  it("rolls back on SQL failure and always closes client", async () => {
    const client = { connect: vi.fn(), query: vi.fn().mockResolvedValue({ rows: [] }), end: vi.fn() };
    client.query.mockImplementation(async (sql: string) => { if (sql.includes('CREATE TABLE "mall_cart_items"')) throw new Error("isolated test failure"); return { rows: [] }; });
    await expect(applyV394Migration(args, approval, async () => client)).rejects.toThrow("isolated test failure");
    expect(client.query.mock.calls.at(-1)?.[0]).toBe("ROLLBACK"); expect(client.end).toHaveBeenCalledOnce();
    expect(client.query.mock.calls.some(c => c[0] === "COMMIT")).toBe(false);
  });
  it("imports only explicit validated warehouse_info, never updates historical packages", async () => {
    expect(() => parseLegacyWarehouseInfo({ recipient: "", phone: "", address: "" })).toThrow();
    expect(() => validateV394MigrationAuthorization([...args, "--import-warehouse-info"], approval)).toThrow();
    const original = { recipient: "測試收件人", phone: "0000000000", address: "測試地址", zip: "000" };
    const client = { connect: vi.fn(), query: vi.fn().mockImplementation(async (sql: string) => ({ rows: sql.startsWith('SELECT "value"') ? [{ value: original }] : [] })), end: vi.fn() };
    const env = { ...approval, V394_WAREHOUSE_IMPORT_APPROVAL: "I_HAVE_SEPARATE_LEGACY_WAREHOUSE_IMPORT_AUTHORIZATION" };
    const result = await applyV394Migration([...args, "--import-warehouse-info", "--warehouse-code=TEST", "--warehouse-name=測試倉", "--make-default"], env, async () => client);
    expect(result.importedWarehouse).toBe(true);
    const insert = client.query.mock.calls.find(c => c[0].startsWith('INSERT INTO "warehouses"'));
    expect(insert?.[1]).toEqual(["TEST", "測試倉", original.recipient, original.phone, "000", original.address, true]);
    expect(client.query.mock.calls.filter(c => /^(INSERT|UPDATE|DELETE)\b/.test(c[0])).map(c => c[0])).toHaveLength(1);
  });
});
