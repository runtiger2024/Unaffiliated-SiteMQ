import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const settingsSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"), "utf-8");
const shipmentsSource = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminShipments.tsx"), "utf-8");

describe("V95：費用調整常用原因可配置管理", () => {
  it("管理端系統設定提供費用調整原因分頁與可配置 setting key", () => {
    expect(settingsSource).toContain('TabsTrigger value="fee_reasons"');
    expect(settingsSource).toContain("費用調整常用原因管理");
    expect(settingsSource).toContain('saveSection("fee_adjust_reasons", reasons, "shipment")');
  });

  it("原因管理可新增、刪除、還原預設並阻擋重複或空白原因", () => {
    expect(settingsSource).toContain("if (!trimmed) return");
    expect(settingsSource).toContain('if (reasons.includes(trimmed)) { toast.error("此原因已存在"); return; }');
    expect(settingsSource).toContain("setReasons(prev => [...prev, trimmed])");
    expect(settingsSource).toContain("setReasons(prev => prev.filter((_, i) => i !== idx))");
    expect(settingsSource).toContain("setReasons(DEFAULT_FEE_REASONS)");
  });

  it("集運單編輯讀取同一設定 key，並將快選原因加入費用調整備註", () => {
    expect(shipmentsSource).toContain('trpc.admin.settings.get.useQuery({ key: "fee_adjust_reasons" })');
    expect(shipmentsSource).toContain("feeAdjustPresets.map(preset");
    expect(shipmentsSource).toContain('feeAdjustNote: f.feeAdjustNote ? f.feeAdjustNote + "，" + preset : preset');
  });
});
