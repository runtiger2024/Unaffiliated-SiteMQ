import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { createCashWalletRouter } from "./routers/cashWallet";
import { randomUUID } from "node:crypto";
function harness() {
  const old = {
    balance: vi.fn(),
    operations: vi.fn(),
    previewShipment: vi.fn(),
    applyShipment: vi.fn(),
    operationReceipt: vi.fn(),
    previewOverpayment: vi.fn(),
    creditOverpayment: vi.fn(),
    adminOperationReceipt: vi.fn(),
  };
  const resolved = {
    resolveOverpayment: vi.fn(),
    uploadOverpaymentAttachment: vi.fn(),
    previewResolvedOverpayment: vi.fn(),
    creditResolvedOverpayment: vi.fn(),
    readOverpaymentAttachment: vi.fn(),
  };
  const setHeader = vi.fn();
  const caller = createCashWalletRouter(
    old as any,
    resolved as any
  ).createCaller({
    user: { id: 12, isActive: true, role: "admin" },
    req: {},
    res: { setHeader },
  } as any);
  return { old, resolved, setHeader, caller };
}
describe("eight-field cashWallet router", () => {
  it("injects current actor, rejects manual technical identities and marks results private", async () => {
    const h = harness();
    h.resolved.resolveOverpayment.mockResolvedValue({
      members: [],
      readAt: "now",
    });
    await h.caller.resolveOverpayment({ query: "RP-1234" });
    expect(h.resolved.resolveOverpayment).toHaveBeenCalledWith(
      { query: "RP-1234" },
      12
    );
    expect(h.setHeader).toHaveBeenCalledWith(
      "Cache-Control",
      "no-store, private"
    );
    await expect(
      h.caller.resolveOverpayment({ query: "RP-1234", userId: 5 } as any)
    ).rejects.toThrow(/[\u3400-\u9fff]/);
    expect(h.resolved.resolveOverpayment).toHaveBeenCalledTimes(1);
  });
  it("maps all new API malformed inputs and engineering errors to actionable Chinese", async () => {
    const h = harness();
    h.resolved.previewResolvedOverpayment.mockRejectedValue(
      new TRPCError({
        code: "CONFLICT",
        message: "CASH_SOURCE_ALREADY_CREDITED",
      })
    );
    const input = {
      sourceId: 1,
      sourceToken: "a".repeat(64),
      receivedCents: "100",
      reason: "核對",
      attachmentToken: "b".repeat(50),
      adminReconciled: true as const,
    };
    await expect(h.caller.previewResolvedOverpayment(input)).rejects.toThrow(
      "不可重複入帳"
    );
    await expect(
      h.caller.creditResolvedOverpayment({
        ...input,
        operationKey: "new-key",
        confirmationToken: "c".repeat(64),
      })
    ).rejects.toThrow(/[\u3400-\u9fff]/);
    expect(h.resolved.creditResolvedOverpayment).not.toHaveBeenCalled();
  });
  it("keeps old original receipt untouched and uploads separate from credit", async () => {
    const h = harness();
    h.old.adminOperationReceipt.mockResolvedValue({
      state: "UNKNOWN",
      retryAllowed: false,
      result: null,
    });
    expect(
      await h.caller.adminOperationReceipt({
        actorId: 11,
        operationKey: "legacy-original-key",
      })
    ).toMatchObject({ state: "UNKNOWN", retryAllowed: false });
    expect(h.old.adminOperationReceipt).toHaveBeenCalledWith(
      { actorId: 11, operationKey: "legacy-original-key" },
      12
    );
    h.resolved.uploadOverpaymentAttachment.mockResolvedValue({
      attachmentToken: "opaque",
      fileName: "proof.png",
    });
    await h.caller.uploadOverpaymentAttachment({
      sourceId: 1,
      sourceToken: "a".repeat(64),
      fileName: "proof.png",
      mimeType: "image/png",
      base64: "YWJjZA==",
    });
    expect(h.resolved.creditResolvedOverpayment).not.toHaveBeenCalled();
    await h.caller.readOverpaymentAttachment({ operationId: randomUUID() });
    expect(h.resolved.readOverpaymentAttachment).toHaveBeenCalledTimes(1);
  });
});
