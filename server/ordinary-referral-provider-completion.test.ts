import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
const seam = vi.hoisted(() => ({ warehouse: vi.fn(), capture: vi.fn(), protection: vi.fn() }));
vi.mock("./db", () => ({}));
vi.mock("./services/warehouseCompletion", () => ({ captureWarehouseOriginalProviderPaidTx: (...a: unknown[]) => seam.warehouse(...a) }));
vi.mock("./services/ordinaryReferralRewardBusinessBridge", () => ({ captureShipmentReferralRewardPayment: (...a: unknown[]) => seam.capture(...a), releaseShipmentOrdinaryReferralReward: vi.fn() }));
vi.mock("./services/transportProtectionOriginalBridge", () => ({ captureOriginalProtectionPayment: (...a: unknown[]) => seam.protection(...a) }));
import { captureTrustedOriginalProviderPaidTx } from "./services/originalProviderPayment";
import { hasFullOriginalShipmentPayment } from "./services/shipmentCompletion";
import { proofPayloadHash } from "./services/paymentProofHistory";
const at = new Date("2026-01-10T00:00:00.000Z");
const shipment: any = { id: 11, userId: 8, totalCost: 1000, paymentSurcharge: "0", breakdownJson: {} };
const payment: any = { id: 5, relatedId: 11, relatedType: "shipment", userId: 8, amount: "1000.00", status: "paid", paymentDate: at, refundAmount: null, paymentGateway: "ecpay", paymentMethod: "credit_card", ecpayTradeNo: "trade", merchantTradeNo: "merchant" };
const identity = { gateway: "ecpay" as const, merchantTradeNo: "merchant", providerTradeNo: "trade", amount: "1000.00" };
const proof: any = { id: 9, shipmentId: 11, eventType: "APPROVED", actorUserId: null, createdAt: at, operationKey: "service:provider_paid:5", requestHash: proofPayloadHash({ type: "APPROVED", paymentId: 5, evidence: { kind: "verified_provider", providerTradeNo: "trade", amount: "1000.00" } }) };
describe("canonical provider original paid and completion evidence offline, no provider or DB", () => {
  it.each([
    { transition: undefined, created: true, originalApproval: true },
    { transition: false, created: true, originalApproval: true },
    { transition: true, created: false, originalApproval: true },
    { transition: true, created: true, originalApproval: false },
  ])("%j cannot backfill referral earning", async opts => {
    seam.capture.mockClear(); seam.warehouse.mockResolvedValue({ created: opts.created, originalApproval: opts.originalApproval, proofEvent: proof });
    await captureTrustedOriginalProviderPaidTx({} as never, shipment, payment, identity, opts.transition === undefined ? undefined : { newPendingToPaid: opts.transition }); expect(seam.capture).not.toHaveBeenCalled();
  });
  it("true locked pending→paid + new original proof calls orchestrator exactly once same TX", async () => {
    const tx = {}; seam.capture.mockClear(); seam.warehouse.mockResolvedValue({ created: true, originalApproval: true, proofEvent: proof });
    await captureTrustedOriginalProviderPaidTx(tx as never, shipment, payment, identity, { newPendingToPaid: true });
    expect(seam.capture).toHaveBeenCalledTimes(1);
    expect(seam.capture).toHaveBeenCalledWith(tx, shipment, { paymentId: 5, proofEventId: 9, occurredAt: at, actorId: null, originalReceipt: "CONFIRMED" });
  });
  it.each(["ecpay", "newebpay", "sinopac"])("%s true original proof can complete, missing/mismatched/replayed paid-only cannot", gateway => {
    const p = { ...payment, paymentGateway: gateway, newebpayTradeNo: "trade", sinopacPayToken: "trade" };
    expect(hasFullOriginalShipmentPayment(shipment, [p], [proof])).toBe(true);
    expect(hasFullOriginalShipmentPayment(shipment, [p], [])).toBe(false);
    for (const bad of [{ actorUserId: 9 }, { shipmentId: 999 }, { requestHash: "fake" }, { createdAt: new Date(at.getTime() + 1) }, { operationKey: "client:paid" }]) expect(hasFullOriginalShipmentPayment(shipment, [p], [{ ...proof, ...bad }])).toBe(false);
    expect(hasFullOriginalShipmentPayment(shipment, [{ ...p, refundAmount: "1.00" }], [proof])).toBe(false);
  });
  it("real writers use exclusive bridge; DELIVERED legacy status and generic reward insert stay stopped", () => {
    for (const file of ["shipmentProofApproval.ts", "seaExpressFinancialGuard.ts"]) {
      const code = readFileSync(new URL(`./services/${file}`, import.meta.url), "utf8"); expect(code).toContain("captureShipmentReferralRewardPayment("); expect(code).not.toContain("await captureShipmentAgentRewardPayment(");
    }
    const db = readFileSync(new URL("./db.ts", import.meta.url), "utf8"); expect(db).toContain('newPendingToPaid:p.status==="pending"&&!p.paymentDate');
    expect(db).toContain("TRUSTED_STAR_BOSS_REFERRAL_SOURCE_REQUIRED");
    const admin = readFileSync(new URL("./routers/admin/shipments.ts", import.meta.url), "utf8"); expect(admin).not.toContain("releaseShipmentOrdinaryReferralReward(");
  });
});
