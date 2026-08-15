import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const amegoSource = readFileSync(resolve(__dirname, "../server/services/amego.ts"), "utf-8");
const financeSource = readFileSync(resolve(__dirname, "../server/routers/admin/finance.ts"), "utf-8");
const settingsSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminInvoiceSettings.tsx"), "utf-8");

describe("V95：Amego 發票 API 與自動開立設定可靠性", () => {
  it("依官方規格使用表單編碼、MD5 簽名與 10 位數時間戳記", () => {
    expect(amegoSource).toContain('"Content-Type": "application/x-www-form-urlencoded"');
    expect(amegoSource).toContain('createHash("md5").update(signSource, "utf8").digest("hex")');
    expect(amegoSource).toContain("dataString + time + appKey");
    expect(amegoSource).toContain('formData.append("invoice", companyBan)');
  });

  it("透過官方 /json/time 計算短期快取的時間偏移，無法同步時安全退回本機時間", () => {
    expect(amegoSource).toContain('const AMEGO_TIME_CACHE_MS = 5 * 60 * 1000');
    expect(amegoSource).toContain('fetch(`${AMEGO_API_BASE}/json/time`');
    expect(amegoSource).toContain("amegoTimeOffsetMs = serverTime.timestamp * 1000 - now");
    expect(amegoSource).toContain("改用本機時間");
  });

  it("發票列表以官方 endpoint 與 snake_case 參數封裝，並僅開放管理員受限查詢", () => {
    expect(amegoSource).toContain('amegoRequest("/json/invoice_list"');
    expect(amegoSource).toContain("date_select: input.dateSelect");
    expect(amegoSource).toContain("date_start: input.dateStart");
    expect(financeSource).toContain("amegoList: adminProcedure");
    expect(financeSource).toContain('z.string().regex(/^\\d{8}$/, "開始日期須為 YYYYMMDD")');
    expect(financeSource).toContain("z.number().int().min(20).max(500).default(20)");
  });

  it("發票自動開立開關儲存後跳過一次伺服器設定覆寫，保留管理員剛選擇的狀態", () => {
    expect(settingsSource).toContain("const skipNextEffect = useRef(false)");
    expect(settingsSource).toContain("if (skipNextEffect.current) {");
    expect(settingsSource).toContain("skipNextEffect.current = false");
    expect(settingsSource).toContain("skipNextEffect.current = true");
    expect(settingsSource).toContain("utils.admin.settings.list.invalidate()");
  });

  it("管理端認證說明與官方表單簽名規格一致，不再誤導為 HTTP Header 認證", () => {
    expect(settingsSource).toContain("application/x-www-form-urlencoded");
    expect(settingsSource).toContain("md5(data + time + App Key)");
    expect(settingsSource).not.toContain("需在 HTTP Header 中帶入");
    expect(settingsSource).not.toContain("HTTP Header");
  });
});
