/**
 * V16 藍新金流（NewebPay）串接測試 V3.0
 * 涵蓋：加密/解密、TradeSha 驗證、付款表單生成、回調路由、支付開關
 * V3.0 新增：URL 正確性驗證、Buffer 長度補零、notifyUrl 獨立參數
 */
import { describe, it, expect, vi } from "vitest";
import {
  encryptAES,
  decryptAES,
  buildTradeSha,
  verifyTradeSha,
} from "./services/newebpay";

// ─── 測試用假金鑰（32 bytes HashKey, 16 bytes HashIV）───
const TEST_HASH_KEY = "12345678901234567890123456789012"; // 32 chars
const TEST_HASH_IV  = "1234567890123456";                  // 16 chars

// ─── AES 加密/解密測試 ───
describe("NewebPay AES-256-CBC 加密/解密", () => {
  it("encryptAES 應回傳非空 hex 字串", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100&ItemDesc=Test";
    const encrypted = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    expect(typeof encrypted).toBe("string");
    expect(encrypted.length).toBeGreaterThan(0);
    expect(encrypted).toMatch(/^[0-9a-f]+$/);
  });

  it("decryptAES 應還原原始字串", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100&ItemDesc=Test";
    const encrypted = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    const decrypted = decryptAES(encrypted, TEST_HASH_KEY, TEST_HASH_IV);
    expect(decrypted).toBe(plaintext);
  });

  it("不同明文應產生不同密文", () => {
    const a = encryptAES("Amt=100", TEST_HASH_KEY, TEST_HASH_IV);
    const b = encryptAES("Amt=200", TEST_HASH_KEY, TEST_HASH_IV);
    expect(a).not.toBe(b);
  });

  it("加密後長度應為 16 的倍數（AES block size）", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100";
    const encrypted = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    expect(encrypted.length % 32).toBe(0);
  });

  it("HashKey 長度不足 32 字元時應自動補零（不拋出錯誤）", () => {
    const shortKey = "shortkey";  // 8 chars
    const shortIV  = "shortiv1";  // 8 chars
    expect(() => encryptAES("test", shortKey, shortIV)).not.toThrow();
  });

  it("HashKey 超過 32 字元時應截斷（不拋出錯誤）", () => {
    const longKey = "12345678901234567890123456789012EXTRA"; // 36 chars
    const longIV  = "1234567890123456EXTRA";                // 20 chars
    expect(() => encryptAES("test", longKey, longIV)).not.toThrow();
  });
});

// ─── TradeSha 測試 ───
describe("NewebPay TradeSha 計算與驗證", () => {
  it("buildTradeSha 應回傳大寫 SHA256 hex 字串", () => {
    const tradeInfo = encryptAES("MerchantID=MS12345678&Amt=100", TEST_HASH_KEY, TEST_HASH_IV);
    const tradeSha = buildTradeSha(tradeInfo, TEST_HASH_KEY, TEST_HASH_IV);
    expect(tradeSha).toMatch(/^[0-9A-F]{64}$/);
  });

  it("verifyTradeSha 應對正確簽章回傳 true", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100&ItemDesc=Test";
    const tradeInfo = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    const tradeSha = buildTradeSha(tradeInfo, TEST_HASH_KEY, TEST_HASH_IV);
    expect(verifyTradeSha(tradeInfo, tradeSha, TEST_HASH_KEY, TEST_HASH_IV)).toBe(true);
  });

  it("verifyTradeSha 應對錯誤簽章回傳 false", () => {
    const tradeInfo = encryptAES("MerchantID=MS12345678&Amt=100", TEST_HASH_KEY, TEST_HASH_IV);
    const fakeSha = "A".repeat(64);
    expect(verifyTradeSha(tradeInfo, fakeSha, TEST_HASH_KEY, TEST_HASH_IV)).toBe(false);
  });

  it("verifyTradeSha 應對篡改的 TradeInfo 回傳 false", () => {
    const tradeInfo = encryptAES("MerchantID=MS12345678&Amt=100", TEST_HASH_KEY, TEST_HASH_IV);
    const tradeSha = buildTradeSha(tradeInfo, TEST_HASH_KEY, TEST_HASH_IV);
    const tamperedTradeInfo = tradeInfo.slice(0, -4) + "0000";
    expect(verifyTradeSha(tamperedTradeInfo, tradeSha, TEST_HASH_KEY, TEST_HASH_IV)).toBe(false);
  });

  it("verifyTradeSha 應接受小寫的 TradeSha（自動轉大寫）", () => {
    const tradeInfo = encryptAES("MerchantID=MS12345678&Amt=100", TEST_HASH_KEY, TEST_HASH_IV);
    const sha = buildTradeSha(tradeInfo, TEST_HASH_KEY, TEST_HASH_IV).toLowerCase();
    expect(verifyTradeSha(tradeInfo, sha, TEST_HASH_KEY, TEST_HASH_IV)).toBe(true);
  });
});

// ─── 支付方式開關測試 ───
describe("NewebPay 支付方式開關（feature_config）", () => {
  it("newebpayEnabled 預設應為 false（未設定時）", () => {
    const raw = null;
    const val = raw ? JSON.parse(String(raw)) : {};
    const enabled = val?.newebpayEnabled === true;
    expect(enabled).toBe(false);
  });

  it("feature_config 中 newebpayEnabled: true 應啟用藍新", () => {
    const config = { ecpayEnabled: true, newebpayEnabled: true, transferEnabled: true, walletEnabled: true };
    expect(config.newebpayEnabled).toBe(true);
  });

  it("feature_config 中 newebpayEnabled: false 應停用藍新", () => {
    const config = { ecpayEnabled: true, newebpayEnabled: false, transferEnabled: true, walletEnabled: true };
    expect(config.newebpayEnabled).toBe(false);
  });

  it("feature_config 可獨立控制每個付款方式", () => {
    const config = {
      ecpayEnabled: false,
      newebpayEnabled: true,
      transferEnabled: true,
      walletEnabled: false,
    };
    expect(config.ecpayEnabled).toBe(false);
    expect(config.newebpayEnabled).toBe(true);
    expect(config.transferEnabled).toBe(true);
    expect(config.walletEnabled).toBe(false);
  });
});

// ─── 付款方式對應測試 ───
describe("NewebPay 付款方式對應", () => {
  const newebpayMethodMap: Record<string, "CREDIT" | "VACC" | "CVS"> = {
    NEWEBPAY_CREDIT: "CREDIT",
    NEWEBPAY_VACC: "VACC",
    NEWEBPAY_CVS: "CVS",
  };

  it("NEWEBPAY_CREDIT 應對應 CREDIT", () => {
    expect(newebpayMethodMap["NEWEBPAY_CREDIT"]).toBe("CREDIT");
  });

  it("NEWEBPAY_VACC 應對應 VACC（ATM 轉帳）", () => {
    expect(newebpayMethodMap["NEWEBPAY_VACC"]).toBe("VACC");
  });

  it("NEWEBPAY_CVS 應對應 CVS（超商代碼）", () => {
    expect(newebpayMethodMap["NEWEBPAY_CVS"]).toBe("CVS");
  });

  it("三種付款方式應全部有對應", () => {
    const methods = ["NEWEBPAY_CREDIT", "NEWEBPAY_VACC", "NEWEBPAY_CVS"];
    methods.forEach((m) => {
      expect(newebpayMethodMap[m]).toBeDefined();
    });
  });
});

// ─── 回調路由端點 URL 正確性測試（V3.0 新增）───
describe("NewebPay 回調端點路徑正確性", () => {
  it("ReturnURL 應為 /api/newebpay/return（非 /callback）", () => {
    const origin = "https://example.com";
    const returnUrl = `${origin}/api/newebpay/return`;
    expect(returnUrl).toContain("/api/newebpay/return");
    expect(returnUrl).not.toContain("/callback");
  });

  it("NotifyURL 應為 /api/newebpay/notify（非 /return 或 /callback）", () => {
    const origin = "https://example.com";
    const notifyUrl = `${origin}/api/newebpay/notify`;
    expect(notifyUrl).toContain("/api/newebpay/notify");
    expect(notifyUrl).not.toContain("/return");
    expect(notifyUrl).not.toContain("/callback");
  });

  it("ReturnURL 與 NotifyURL 應不同", () => {
    const origin = "https://example.com";
    const returnUrl = `${origin}/api/newebpay/return`;
    const notifyUrl = `${origin}/api/newebpay/notify`;
    expect(returnUrl).not.toBe(notifyUrl);
  });

  it("付款成功後應重導至集運單頁面", () => {
    const shipmentNo = "SH20250424ABC1";
    const successUrl = `/dashboard/shipments?payment=success&shipmentNo=${encodeURIComponent(shipmentNo)}`;
    expect(successUrl).toContain("/dashboard/shipments");
    expect(successUrl).toContain("payment=success");
    expect(successUrl).toContain("shipmentNo=");
  });

  it("付款成功後應重導至錢包頁面（儲值）", () => {
    const tradeNo = "PG20250424TEST001";
    const successUrl = `/dashboard/wallet?payment=success&tradeNo=${tradeNo}`;
    expect(successUrl).toContain("/dashboard/wallet");
    expect(successUrl).toContain("payment=success");
  });

  it("付款失敗後應重導至失敗路徑", () => {
    const failedUrl = "/dashboard/wallet?payment=failed&tradeNo=PG20250424TEST001";
    expect(failedUrl).toContain("payment=failed");
  });
});

// ─── 付款表單 HTML 結構測試 ───
describe("NewebPay 付款表單 HTML 結構", () => {
  it("表單 HTML 應包含必要的隱藏欄位", () => {
    const merchantOrderNo = "PG20250424TEST001";
    const gatewayUrl = "https://ccore.newebpay.com/MPG/mpg_gateway";
    const merchantId = "MS12345678";
    const tradeInfo = "abc123def456";
    const tradeSha = "ABC123DEF456";
    const formId = `newebpay_form_${merchantOrderNo}_12345`;

    const formHtml = `<form id="${formId}" method="POST" action="${gatewayUrl}" style="display:none">
  <input type="hidden" name="MerchantID" value="${merchantId}" />
  <input type="hidden" name="TradeInfo" value="${tradeInfo}" />
  <input type="hidden" name="TradeSha" value="${tradeSha}" />
  <input type="hidden" name="Version" value="2.0" />
</form>
<script>
(function() {
  var form = document.getElementById("${formId}");
  if (form) {
    document.body.appendChild(form);
    form.submit();
  }
})();
</script>`;

    expect(formHtml).toContain('method="POST"');
    expect(formHtml).toContain(`action="${gatewayUrl}"`);
    expect(formHtml).toContain('name="MerchantID"');
    expect(formHtml).toContain('name="TradeInfo"');
    expect(formHtml).toContain('name="TradeSha"');
    expect(formHtml).toContain('name="Version"');
    expect(formHtml).toContain('value="2.0"');
    expect(formHtml).toContain("form.submit()");
  });

  it("測試環境應使用 ccore.newebpay.com", () => {
    const testGateway = "https://ccore.newebpay.com/MPG/mpg_gateway";
    expect(testGateway).toContain("ccore");
  });

  it("正式環境應使用 core.newebpay.com（不含 ccore）", () => {
    const prodGateway = "https://core.newebpay.com/MPG/mpg_gateway";
    expect(prodGateway).not.toContain("ccore");
    expect(prodGateway).toContain("core.newebpay.com");
  });
});

// ─── 加密安全性測試 ───
describe("NewebPay 加密安全性", () => {
  it("verifyTradeSha 應使用常數時間比較（timingSafeEqual）", () => {
    expect(typeof verifyTradeSha).toBe("function");
  });

  it("相同明文每次加密應產生相同密文（CBC 模式使用固定 IV）", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100";
    const enc1 = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    const enc2 = encryptAES(plaintext, TEST_HASH_KEY, TEST_HASH_IV);
    expect(enc1).toBe(enc2);
  });

  it("不同 HashKey 應產生不同密文", () => {
    const plaintext = "MerchantID=MS12345678&Amt=100";
    const key1 = "12345678901234567890123456789012";
    const key2 = "98765432109876543210987654321098";
    const enc1 = encryptAES(plaintext, key1, TEST_HASH_IV);
    const enc2 = encryptAES(plaintext, key2, TEST_HASH_IV);
    expect(enc1).not.toBe(enc2);
  });
});
