import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const routerSource = readFileSync(resolve(__dirname, "../server/routers/admin/index.ts"), "utf-8");
const settingsSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"), "utf-8");

describe("V95：Cloudinary 設定頁安全契約", () => {
  it("所有 Cloudinary 設定操作均受 adminProcedure 保護，讀取端不回傳 API Secret", () => {
    const cloudinaryBlock = routerSource.match(/cloudinary: router\([\s\S]*?\n\s*\}\),\n\n\s*\/\/ ─── LINE Push Templates/)?.[0] ?? "";
    expect(cloudinaryBlock).toContain("getSettings: adminProcedure.query");
    expect(cloudinaryBlock).toContain("saveSettings: adminProcedure");
    expect(cloudinaryBlock).toContain("testConnection: adminProcedure");
    expect(cloudinaryBlock).toContain("return { cloudName: cloudNameSetting?.value ?? \"\", apiKey: apiKeySetting?.value ?? \"\" }");
    expect(cloudinaryBlock).not.toContain("apiSecret: apiSecretSetting");
  });

  it("前端不將已儲存的 Secret 回填，且以 password 欄位與安全提醒呈現", () => {
    expect(settingsSource).toContain('const [form, setForm] = useState({ cloudName: "", apiKey: "", apiSecret: "" })');
    expect(settingsSource).toContain("setForm(prev => ({ ...prev, cloudName: settings.cloudName, apiKey: settings.apiKey }))");
    expect(settingsSource).toContain('type={showSecret ? "text" : "password"}');
    expect(settingsSource).toContain("API Secret 為高度敏感資訊，儲存後不會顯示於畫面");
  });

  it("儲存操作記錄安全活動日誌但不記錄 API Key 或 Secret", () => {
    expect(routerSource).toContain('action: "UPDATE_CLOUDINARY_SETTINGS"');
    expect(routerSource).toContain('details: `cloud_name:${input.cloudName}`');
    expect(routerSource).not.toContain("details: `api_secret:");
  });
});
