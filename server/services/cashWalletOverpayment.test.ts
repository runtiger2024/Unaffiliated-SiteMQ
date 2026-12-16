import { describe, expect, it, beforeAll, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type {
  Shipment,
  Payment,
  BankTransfer,
  ShipmentStatusEvent,
} from "../../drizzle/schema";
import {
  resolvedOrderReceivable,
  overpaymentChineseError,
} from "./cashWalletOverpayment";
import {
  decodeCashAttachment,
  putCashAttachment,
  verifyCashAttachment,
} from "./cashWalletAttachment";
import { ENV } from "../_core/env";
import { DEFAULT_RATE_CONFIG, normalizeRateConfig } from "./pricing";
import {
  createSeaSettlementContext,
  calculateConfirmedSeaSettlement,
} from "./seaExpressSettlement";
import {
  creditResolvedOverpaymentInputSchema,
  previewResolvedOverpaymentInputSchema,
} from "../../shared/cashWalletOverpayment";
const shipment = (extra = {}) =>
  ({
    id: 8,
    userId: 1,
    shipmentNo: "SYNTHETIC-8",
    revision: 4,
    status: "PENDING_PAYMENT",
    paymentMethod: "TRANSFER",
    totalCost: "60.25",
    pointsUsed: "0",
    pointsDiscount: "0",
    invoiceNumber: null,
    invoiceDate: null,
    invoiceStatus: null,
    breakdownJson: {
      mode: "ordinary",
      packages: [{ id: 1 }],
      finalTotal: "60.25",
    },
    ...extra,
  }) as unknown as Shipment;
const payment = (extra = {}) =>
  ({
    id: 9,
    userId: 1,
    relatedType: "shipment",
    relatedId: 8,
    merchantTradeNo: "TRANSFER-SYNTHETIC-8",
    amount: "100.00",
    status: "pending",
    paymentMethod: "transfer",
    paymentGateway: "transfer",
    refundAmount: "0",
    ...extra,
  }) as Payment;
const transfer = (extra = {}) =>
  ({
    id: 10,
    userId: 1,
    paymentId: 9,
    amount: "100",
    status: "pending",
    ...extra,
  }) as BankTransfer;
const event = (extra = {}) =>
  ({
    id: 1,
    shipmentId: 8,
    userId: 1,
    source: "shipment_create",
    action: "STATUS_CHANGE",
    status: "PENDING_PAYMENT",
    shipmentRevision: 1,
    metadata: null,
    ...extra,
  }) as ShipmentStatusEvent;
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]);
beforeAll(() => {
  ENV.cookieSecret = "synthetic-cash-attachment-secret-32bytes-long";
});
describe("resolved overpayment exact current-state domain", () => {
  it("allows a persisted lower current receivable without claiming original fully paid", () => {
    expect(
      resolvedOrderReceivable(shipment(), payment(), transfer(), [event()], [])
    ).toBe("6025");
  });
  it("allows exact zero only after persisted cancellation transition", () => {
    expect(
      resolvedOrderReceivable(
        shipment({ status: "CANCELLED" }),
        payment(),
        transfer(),
        [
          event({
            status: "CANCELLED",
            source: "admin_cancel",
            shipmentRevision: 4,
          }),
        ],
        []
      )
    ).toBe("0");
    expect(() =>
      resolvedOrderReceivable(
        shipment({ status: "CANCELLED" }),
        payment(),
        transfer(),
        [],
        []
      )
    ).toThrow("取消完成");
    expect(() =>
      resolvedOrderReceivable(
        shipment({ totalCost: "0" }),
        payment(),
        transfer(),
        [event()],
        []
      )
    ).toThrow("核定應收");
  });
  it("blocks cancellation and original invoice unknown rather than assuming zero", () => {
    expect(() =>
      resolvedOrderReceivable(
        shipment(),
        payment(),
        transfer(),
        [
          event({
            action: "SHIPMENT_CANCEL_V1",
            metadata: {
              shipmentCancellationV1: {
                version: 1,
                requestKey: "cancel",
                state: "VOID_PENDING",
              },
            },
          }),
        ],
        []
      )
    ).toThrow("取消或發票核對");
    expect(() =>
      resolvedOrderReceivable(
        shipment({ invoiceNumber: "UNKNOWN" }),
        payment(),
        transfer(),
        [event()],
        []
      )
    ).toThrow("發票結果待確認");
  });
  it("blocks unknown refunds, foreign owners and external provider identities", () => {
    expect(() =>
      resolvedOrderReceivable(
        shipment(),
        payment({
          ecpayResponse: {
            piggyRefundV1: { version: 1, intents: [{ state: "UNKNOWN" }] },
          },
        }),
        transfer(),
        [event()],
        []
      )
    ).toThrow();
    expect(() =>
      resolvedOrderReceivable(
        shipment(),
        payment(),
        transfer({ userId: 2 }),
        [event()],
        []
      )
    ).toThrow("所屬不一致");
    expect(() =>
      resolvedOrderReceivable(
        shipment(),
        payment({ newebpayTradeNo: "real-provider" }),
        transfer(),
        [event()],
        []
      )
    ).toThrow("外部金流");
  });
  it("rejects unmeasured sea pricing and imprecise decimal values", () => {
    expect(() =>
      resolvedOrderReceivable(
        shipment({
          breakdownJson: {
            mode: "sea_express",
            requiresFinalPackingMeasurement: true,
          },
        }),
        payment(),
        transfer(),
        [event()],
        []
      )
    ).toThrow();
    expect(() =>
      resolvedOrderReceivable(
        shipment({ totalCost: "60.25001" }),
        payment(),
        transfer(),
        [event()],
        []
      )
    ).toThrow();
  });
  it("new input has only sourced identity and rejects hand-filled engineering identities/consent", () => {
    const input = {
      sourceId: 10,
      sourceToken: "a".repeat(64),
      receivedCents: "10001",
      reason: "合併後差額",
      attachmentToken: "b".repeat(50),
      adminReconciled: true,
    };
    expect(previewResolvedOverpaymentInputSchema.parse(input)).toEqual(input);
    expect(
      previewResolvedOverpaymentInputSchema.safeParse({
        ...input,
        customerConsentReference: "claimed",
      }).success
    ).toBe(false);
    expect(
      previewResolvedOverpaymentInputSchema.safeParse({ ...input, userId: 123 })
        .success
    ).toBe(false);
    expect(
      creditResolvedOverpaymentInputSchema.safeParse({
        ...input,
        operationKey: randomUUID(),
        confirmationToken: "c".repeat(64),
      }).success
    ).toBe(true);
    expect(
      creditResolvedOverpaymentInputSchema.safeParse({
        ...input,
        operationKey: "old-opaque-id",
        confirmationToken: "c".repeat(64),
      }).success
    ).toBe(false);
  });
  it("never exposes engineering errors or raw SQL", () => {
    for (const raw of [
      "CASH_FULL_ADMIN_REQUIRED",
      "CASH_SOURCE_ALREADY_CREDITED",
      "SQL password=secret",
      "REFUND_JOURNAL_MALFORMED",
    ]) {
      const message = overpaymentChineseError(new Error(raw)).message;
      expect(message).toMatch(/[\u3400-\u9fff]/);
      expect(message).not.toContain(raw);
      expect(message).not.toContain("secret");
    }
  });
});
describe("trusted sea conversion allocation", () => {
  it("uses confirmed measured sea receivable rather than original paid-all assumption", () => {
    const packages = [
      {
        id: 1,
        trackingNumber: "SYNTHETIC-1",
        productName: "合成",
        billingCategory: "express",
        arrivedBoxesJson: [{ boxNumber: 1, type: "express", weight: 4 }],
      },
    ];
    const rates = normalizeRateConfig({
      ...DEFAULT_RATE_CONFIG,
      categories: {
        ...DEFAULT_RATE_CONFIG.categories,
        express: {
          name: "海快",
          description: "",
          pricingMode: "sea_express",
          weightRate: 52,
          volumeRate: 52,
        },
      },
      seaExpress: { ...DEFAULT_RATE_CONFIG.seaExpress, minimumCharge: 0 },
    });
    const c = createSeaSettlementContext(packages as any, rates, 0, 1)!;
    const measured = calculateConfirmedSeaSettlement(c, [
      {
        id: "A",
        packingUnit: "final_packed_unit",
        measurementStatus: "measured",
        length: 30,
        width: 30,
        height: 30,
        weight: 4,
        sources: [{ packageId: 1, sourceBoxNumber: 1 }],
      },
    ]);
    const s = shipment({
      warehouseId: 1,
      packageCount: 1,
      totalCost: measured.totalCost,
      totalWeight: measured.totalActualWeight,
      totalCbm: measured.totalCbm,
      totalCai: measured.totalVolumetricCai,
      breakdownJson: JSON.parse(
        JSON.stringify({
          ...measured.breakdown,
          warehouseSnapshot: {
            id: 1,
            code: "TEST",
            name: "合成倉",
            recipient: "TEST",
            phone: "TEST",
            postalCode: "",
            address: "TEST",
          },
          packingVerification: {
            source: "warehouse_admin",
            actorUserId: 2,
            warehouseId: 1,
            measuredAt: "2026-12-16T00:00:00.000Z",
            note: "合成實測",
            confirmedRevision: 2,
          },
        })
      ),
    });
    const due = resolvedOrderReceivable(
      s,
      payment({ amount: "1000.00" }),
      transfer({ amount: "1000.00" }),
      [event()],
      []
    );
    expect(BigInt(due)).toBeGreaterThan(BigInt(0));
    expect(BigInt(due)).toBeLessThan(BigInt(100000));
  });
});
describe("private evidence upload boundary", () => {
  it("stores real bytes privately and returns no public url", async () => {
    const put = vi.fn(async (key: string) => ({ key }));
    const input = {
      sourceId: 10,
      sourceToken: "a".repeat(64),
      fileName: "憑證.png",
      mimeType: "image/png" as const,
      base64: png.toString("base64"),
    };
    const result = await putCashAttachment(input, 2, { put, read: vi.fn() });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0][0]).toMatch(
      /^cash-overpayment\/2\/[a-f0-9-]{36}$/
    );
    expect(result).not.toHaveProperty("url");
    const token = verifyCashAttachment(result.attachmentToken, 2, 10);
    expect(token.byteLength).toBe(png.length);
    expect(() => verifyCashAttachment(result.attachmentToken, 3, 10)).toThrow(
      "轉帳憑證無效"
    );
    expect(() => verifyCashAttachment(result.attachmentToken, 2, 11)).toThrow(
      "轉帳憑證無效"
    );
    expect(() =>
      verifyCashAttachment(result.attachmentToken.replace(/^./, "x"), 2, 10)
    ).toThrow("轉帳憑證無效");
  });
  it("rejects fake image, SVG/html, bad base64 and oversized payload before provider", () => {
    expect(() =>
      decodeCashAttachment({
        fileName: "x.png",
        mimeType: "image/png",
        base64: Buffer.from("<svg/>").toString("base64"),
      })
    ).toThrow();
    expect(() =>
      decodeCashAttachment({
        fileName: "../x.png",
        mimeType: "image/png",
        base64: png.toString("base64"),
      })
    ).toThrow();
    expect(() =>
      decodeCashAttachment({
        fileName: "x.png",
        mimeType: "image/png",
        base64: "%%%",
      })
    ).toThrow();
    expect(() =>
      decodeCashAttachment({
        fileName: "x.pdf",
        mimeType: "application/pdf",
        base64: Buffer.alloc(10 * 1024 * 1024 + 1).toString("base64"),
      })
    ).toThrow();
  });
});
