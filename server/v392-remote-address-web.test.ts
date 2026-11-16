import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { REMOTE_DELIVERY_DISCLAIMER, type RemoteDeliveryOption } from "../shared/remoteDeliveryConfig";
import { RemoteDeliveryControls } from "../client/src/components/RemoteDeliveryControls";
import { resolveDeliveryDecision, readPublicRemoteConfig } from "../client/src/lib/remoteDeliveryUi";
const manual = (pending = false): RemoteDeliveryOption => ({ id: "rule:new-road", zoneId: "2000", areaName: "新北市新店區安祥路", label: "新北市新店區安祥路", fee: 2000, level: "remote_1", ruleId: "new-road", requiresConfirmation: pending, note: "僅本路，非全新店區" });
const automatic = { fee: 0, resolutionStatus: "matched", requiresConfirmation: false, label: "一般地區" };
beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());
describe("V392 網站細地址選擇與起價提醒", () => {
 it("待確認手選不因自動零費結果變成可試算", () => { const option=manual(true); const decision=resolveDeliveryDecision([option],option.id,automatic); expect(decision).toMatchObject({ status:"unknown",fee:null }); expect(decision.label).toContain("新北市新店區安祥路"); expect(decision.label).toContain("需由客服確認"); expect(decision.label).not.toContain(option.note); });
 it("已確認道路手選優先，保持原參考價", () => { const option=manual(); expect(resolveDeliveryDecision([option],option.id,automatic)).toMatchObject({ status:"ready",source:"manual",fee:2000 }); });
 it("明確一般零仍可選擇", () => { const option: RemoteDeliveryOption = { id:"normal",zoneId:"normal",areaName:"一般地區（自行確認）",label:"一般地區（自行確認）",fee:0,level:"normal" }; expect(resolveDeliveryDecision([option],option.id,automatic)).toMatchObject({ status:"ready",fee:0 }); });
 it("SSR顯示起價、細範圍與全文提醒", () => { const option=manual(); const html=renderToStaticMarkup(createElement(RemoteDeliveryControls,{id:"fine-address",options:[option],manualId:option.id,onManualChange:vi.fn(),onRestoreAuto:vi.fn(),decision:resolveDeliveryDecision([option],option.id,automatic)})); expect(html).toContain("方起"); expect(html).toContain("新北市新店區安祥路"); expect(html).not.toContain(option.note); expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER); expect(html).toContain("手動選擇優先"); });
 it("SSR對未確認範圍明確說明而非展示已採用費率", () => { const option=manual(true); const html=renderToStaticMarkup(createElement(RemoteDeliveryControls,{id:"pending-address",options:[option],manualId:option.id,onManualChange:vi.fn(),decision:resolveDeliveryDecision([option],option.id,automatic)})); expect(html).not.toContain("採用手動選擇"); expect(html).toContain("新北市新店區安祥路"); expect(html).toContain("需由客服確認"); expect(html).not.toContain(option.note); expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER); });
 it("公開讀取仍完整保留道路規則與能力標記", () => { const config=readPublicRemoteConfig({remoteDeliveryConfig:{version:2,warnings:[],addressRuleSupport:1,zones:[{id:"2000",label:"新店特定道路",fee:2000,level:"remote_1",zipCodes:[],areas:["安祥路"],addressRules:[{id:"new-road",label:"安祥路",county:"新北市",district:"新店區",zipCodes:["231"],scopeType:"road",matchTerms:["安祥路"]}]}]}}); expect(config?.zones[0].addressRules).toHaveLength(1); expect((config as any)?.addressRuleSupport).toBe(1); });
});
