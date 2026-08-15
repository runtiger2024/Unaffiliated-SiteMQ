import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { isBankTransferProofMissing } from "./utils/paymentProofPolicy";

const walletRouterSource = readFileSync(
  resolve(__dirname, "./routers/wallet.ts"),
  "utf-8",
);
const walletPageSource = readFileSync(
  resolve(__dirname, "../client/src/pages/dashboard/Wallet.tsx"),
  "utf-8",
);
const shipmentsRouterSource = readFileSync(
  resolve(__dirname, "./routers/shipments.ts"),
  "utf-8",
);

describe("V95：銀行轉帳憑證必填", () => {
  it("只對銀行轉帳要求非空白憑證，線上付款流程不受此規則影響", () => {
    expect(isBankTransferProofMissing("BANK_TRANSFER")).toBe(true);
    expect(isBankTransferProofMissing("BANK_TRANSFER", "   ")).toBe(true);
    expect(isBankTransferProofMissing("BANK_TRANSFER", "aGVsbG8=")).toBe(false);
    expect(isBankTransferProofMissing("ECPAY_CREDIT")).toBe(false);
  });

  it("錢包後端在建立交易前拒絕缺少憑證的銀行轉帳請求", () => {
    expect(walletRouterSource).toContain("isBankTransferProofMissing(input.paymentMethod, input.proofImageBase64)");
    expect(walletRouterSource).toContain("銀行轉帳儲值必須上傳轉帳憑證截圖");
    expect(walletRouterSource).toContain("const wallet = await getOrCreateWallet(ctx.user.id)");
  });

  it("錢包前端即使繞過停用按鈕也會在提交函式中阻擋缺少憑證的轉帳", () => {
    expect(walletPageSource).toContain('depositMethod === "BANK_TRANSFER" && !proofFile');
    expect(walletPageSource).toContain("銀行轉帳儲值必須先上傳轉帳憑證截圖");
    expect(walletPageSource).toContain('disabled={depositMutation.isPending || ecpayDepositMutation.isPending || newebpayDepositMutation.isPending || sinopacDepositMutation.isPending || (depositMethod === "BANK_TRANSFER" && !proofPreview)}');
  });

  it("集運單仍只允許以合法 URL 憑證進入待審核狀態", () => {
    expect(shipmentsRouterSource).toContain('proofUrl: z.string().url()');
    expect(shipmentsRouterSource).toContain('paymentMethod !== "TRANSFER"');
    expect(shipmentsRouterSource).toContain("僅銀行轉帳集運單需要上傳付款憑證");
    expect(shipmentsRouterSource).toContain('status: "AWAITING_REVIEW"');
  });
});
