import { describe, expect, it } from "vitest";
import { remoteSelectionForQuote } from "../client/src/lib/remoteDeliveryUi";
const config = { revision: "a".repeat(64) };
describe("V392 網頁派送選擇請求", () => {
  it("手選傳精確ID與設定版本，不傳費率為權威", () => { expect(remoteSelectionForQuote(config, { status: "ready", source: "manual", fee: 2000, label: "竹南", optionId: "2000:350" })).toEqual({ source: "manual", optionId: "2000:350", expectedRevision: config.revision }); });
  it("明確一般0仍是具ID的手選", () => { expect(remoteSelectionForQuote(config, { status: "ready", source: "manual", fee: 0, label: "一般", optionId: "normal" })?.optionId).toBe("normal"); });
  it("自動重新送出完整地址与版本", () => { expect(remoteSelectionForQuote(config, { status: "ready", source: "automatic", fee: 2000, label: "竹南" }, " 苗栗縣竹南鎮 ")).toEqual({ source: "auto", address: "苗栗縣竹南鎮", expectedRevision: config.revision }); });
  it("未知或待確認不建立可試算選擇", () => { expect(remoteSelectionForQuote(config, { status: "unknown", source: null, fee: null, label: "待客服" }, "陽明山")).toBeUndefined(); });
  it("缺少或無效版本不能假造綁定", () => { const decision = { status: "ready" as const, source: "manual" as const, fee: 0, label: "一般", optionId: "normal" }; expect(remoteSelectionForQuote(null, decision)).toBeUndefined(); expect(remoteSelectionForQuote({ revision: "old" }, decision)).toBeUndefined(); });
  it("缺地址或缺選項ID不組成錯誤API請求", () => { expect(remoteSelectionForQuote(config, { status: "ready", source: "automatic", fee: 0, label: "一般" }, " ")).toBeUndefined(); expect(remoteSelectionForQuote(config, { status: "ready", source: "manual", fee: 0, label: "一般" })).toBeUndefined(); });
});
