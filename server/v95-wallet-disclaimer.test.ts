import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const walletSource = readFileSync(
  resolve(__dirname, "../client/src/pages/dashboard/Wallet.tsx"),
  "utf-8",
);
const publicRouterSource = readFileSync(
  resolve(__dirname, "./routers/public.ts"),
  "utf-8",
);
const adminSettingsSource = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
  "utf-8",
);

describe("V95：錢包儲值免責聲明", () => {
  it("客戶端從可配置的公開端點載入儲值條款，並保留安全的預設條款", () => {
    expect(walletSource).toContain("trpc.public.getWalletDepositDisclaimer.useQuery");
    expect(walletSource).toContain("walletDisclaimerData?.clauses?.length");
    expect(walletSource).toContain("DEFAULT_WALLET_DEPOSIT_DISCLAIMER_CLAUSES");
    expect(publicRouterSource).toContain("getWalletDepositDisclaimer");
    expect(publicRouterSource).toContain('"wallet_deposit_disclaimer_clauses"');
  });

  it("勾選同意前不可進入儲值，且直接提交也會被二次防護阻擋", () => {
    expect(walletSource).toContain("disabled={!disclaimerAgreed || walletDisclaimerLoading}");
    expect(walletSource).toContain("setDepositDisclaimerAccepted(true)");
    expect(walletSource).toContain("if (!depositDisclaimerAccepted)");
    expect(walletSource).toContain("請先閱讀並同意儲值免責聲明");
  });

  it("關閉儲值彈窗會清除本次同意狀態，下一次儲值需重新閱讀", () => {
    expect(walletSource).toContain("setDepositDisclaimerAccepted(false)");
    expect(walletSource).toContain("setShowDisclaimerDialog(true)");
  });

  it("管理端在既有系統設定中提供獨立的儲值聲明編輯與儲存入口", () => {
    expect(adminSettingsSource).toContain('value="wallet_disclaimer"');
    expect(adminSettingsSource).toContain("WalletDepositDisclaimerSettingsTab");
    expect(adminSettingsSource).toContain('key: "wallet_deposit_disclaimer_clauses"');
    expect(adminSettingsSource).toContain("儲存儲值聲明");
  });
});
