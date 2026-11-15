import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import {
  applyRemoteAreaEdit, assertAddressRuleSaveSupported, buildRemoteAreaUpdate,
  createAddressRuleDrafts, createEmptyAddressRuleDraft, formatAdminRemotePrice,
  initializeRemoteAreaEditor, inspectRemoteAreaDraft, updateAddressRuleDraft,
  type AdminRemoteAddressRule, type AdminRemoteAreaItem, type AdminRemoteDeliveryZone,
} from "../client/src/pages/admin/remoteAddressRulesAdmin";

const hooks = vi.hoisted(() => ({ update: vi.fn(), detect: vi.fn() }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ calculator: { config: { invalidate: vi.fn() }, getRemoteAreaConfig: { invalidate: vi.fn() } } }),
  calculator: {
    config: { useQuery: () => ({ data: { rates: undefined }, isLoading: false }) },
    getRemoteAreaConfig: { useQuery: () => ({ data: undefined, isLoading: false, isSuccess: false, isError: true,
      isFetching: false, dataUpdatedAt: 0, error: { message: "讀取失敗" }, refetch: vi.fn() }) },
    updateRemoteAreaConfig: { useMutation: () => ({ mutate: hooks.update, isPending: false }) },
    detectRemoteArea: { useMutation: () => ({ mutateAsync: hooks.detect }) },
    updateSeaFreightRates: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    updateSeaExpressRates: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
  },
} }));
import AdminRates, { RemoteAddressRuleEditor } from "../client/src/pages/admin/AdminRates";

const rule = (overrides: Partial<AdminRemoteAddressRule> = {}): AdminRemoteAddressRule => ({
  id: "yangming-beito", label: "北投陽明山", scopeType: "landmark", county: "臺北市", district: "北投區",
  zipCodes: ["112"], matchTerms: ["陽明山"], ...overrides,
});
const zone = (overrides: Partial<AdminRemoteDeliveryZone> = {}): AdminRemoteDeliveryZone => ({
  id: "remote-fine", label: "已核對細範圍", level: "remote_1", fee: 4500, zipCodes: [], areas: ["陽明山"],
  addressRules: [rule()], ...overrides,
});
const canonical = (zones = [zone()], addressRuleSupport: unknown = 1) => ({
  version: 2, zones, warnings: [], revision: "a".repeat(64), ...(addressRuleSupport === undefined ? {} : { addressRuleSupport }),
});
const source = fs.readFileSync(new URL("../client/src/pages/admin/AdminRates.tsx", import.meta.url), "utf8");
const item = (input = zone()): AdminRemoteAreaItem => {
  const { label, ...rest } = input;
  return { ...rest, name: label };
};

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("React", React); });
afterEach(() => { vi.unstubAllGlobals(); });

/** Walk the prop-driven repeater's element tree to execute real controlled handlers. */
function nodes(element: unknown): ReactElement<Record<string, any>>[] {
  if (!React.isValidElement(element)) return [];
  const node = element as ReactElement<Record<string, any>>;
  return [node, ...React.Children.toArray(node.props.children).flatMap(nodes)];
}

describe("V392 admin lossless address rules", () => {
  it("round-trips every scope, optional field, same-fee identity and expected revision", () => {
    const input = canonical([zone({ addressRules: [
      rule(), rule({ id: "road", label: "已核對道路", scopeType: "road", matchTerms: ["中山路"], requiresConfirmation: false, note: "" }),
      rule({ id: "village", label: "已核對村里", scopeType: "village", matchTerms: ["湖山里"], requiresConfirmation: true, note: "邊界待客服核對" }),
      rule({ id: "district", label: "已核對行政區", scopeType: "district", matchTerms: [] }),
    ] }), zone({ id: "same-price", addressRules: [], areas: ["其他手選範圍"] })]);
    const snapshot = initializeRemoteAreaEditor(input);
    expect(snapshot.addressRuleSupport).toBe(1);
    const payload = buildRemoteAreaUpdate(snapshot.items, snapshot.revision, true);
    expect(payload).toEqual({ zones: input.zones, expectedRevision: "a".repeat(64) });
    expect(payload.zones[0].addressRules![0]).not.toHaveProperty("requiresConfirmation");
    expect(payload.zones[0].addressRules![0]).not.toHaveProperty("note");
    expect(payload.zones[0].addressRules![1]).toMatchObject({ requiresConfirmation: false, note: "" });
    snapshot.items[0].addressRules![0].zipCodes.push("111");
    snapshot.items[0].addressRules![0].matchTerms.push("測試地名");
    expect(input.zones[0].addressRules![0].zipCodes).toEqual(["112"]);
    expect(input.zones[0].addressRules![0].matchTerms).toEqual(["陽明山"]);
  });

  it("editing name, legacy areas, broad ZIP or fee leaves rules and optional fields untouched", () => {
    const existing = item(zone({ addressRules: [rule({ requiresConfirmation: true, note: "來源已核對；邊界未決" })] }));
    const { addressRules: _rules, ...fields } = existing;
    const drafts = createAddressRuleDrafts(existing.addressRules);
    // Untouched draft text must not be reparsed or replace preserved rules.
    drafts[0].rule.note = "should not overwrite";
    const edited = applyRemoteAreaEdit(existing, { ...fields, name: "新標籤", fee: 4600, areas: ["新手選地名"], zipCodes: ["553"] }, drafts, false);
    expect(edited.addressRules).toEqual(existing.addressRules);
    expect(edited.addressRules).not.toBe(existing.addressRules);
    const saved = buildRemoteAreaUpdate([edited], "revision-new", true);
    expect(saved.zones[0]).toMatchObject({ label: "新標籤", fee: 4600, areas: ["新手選地名"], zipCodes: ["553"], addressRules: existing.addressRules });
    expect(saved.expectedRevision).toBe("revision-new");
  });

  it("absent addressRules stays absent, explicit [] stays [], and rule-only empty-area zones survive", () => {
    const noRules = zone({ addressRules: undefined });
    delete noRules.addressRules;
    const snapshot = initializeRemoteAreaEditor(canonical([noRules, zone({ id: "empty", addressRules: [] }), zone({ id: "rules-only", areas: [] })]));
    const payload = buildRemoteAreaUpdate(snapshot.items, undefined, true);
    expect(payload.zones[0]).not.toHaveProperty("addressRules");
    expect(payload.zones[1].addressRules).toEqual([]);
    expect(payload.zones[2].areas).toEqual([]);
    expect(payload.zones[2].addressRules).toEqual([rule()]);
    expect(payload).not.toHaveProperty("expectedRevision");
  });

  it("adding, editing and deleting a rule affects only its own draft and sends explicit [] for delete-all", () => {
    const existing = item(zone({ addressRules: [rule({ requiresConfirmation: false }), rule({ id: "other", label: "其他細規則", note: "保留來源" })] }));
    const drafts = createAddressRuleDrafts(existing.addressRules);
    drafts[0] = updateAddressRuleDraft(drafts[0], "label", "已更名");
    drafts[0] = updateAddressRuleDraft(drafts[0], "note", "新来源");
    drafts[0] = updateAddressRuleDraft(drafts[0], "requiresConfirmation", true);
    const updated = applyRemoteAreaEdit(existing, existing, drafts, true);
    expect(updated.addressRules![0]).toMatchObject({ label: "已更名", note: "新来源", requiresConfirmation: true });
    expect(updated.addressRules![1]).toEqual(existing.addressRules![1]);
    expect(existing.addressRules![0].label).toBe("北投陽明山");
    const one = applyRemoteAreaEdit(updated, updated, createAddressRuleDrafts(updated.addressRules).slice(1), true);
    expect(one.addressRules).toEqual([existing.addressRules![1]]);
    const none = applyRemoteAreaEdit(one, one, [], true);
    expect(buildRemoteAreaUpdate([none], undefined, true).zones[0].addressRules).toEqual([]);
  });

  it("never promotes fine-rule ZIPs to broad coverage, including shared 424/300/251 rules", () => {
    const rules = [
      rule({ id: "lishan", label: "梨山", county: "臺中市", district: "和平區", zipCodes: ["424"], matchTerms: ["梨山"] }),
      rule({ id: "heping", label: "和平已核對地名", county: "臺中市", district: "和平區", zipCodes: ["424"], matchTerms: ["谷關"] }),
      rule({ id: "xiangshan", label: "香山", scopeType: "district", county: "新竹市", district: "香山區", zipCodes: ["300"], matchTerms: [] }),
      rule({ id: "zhuwei", label: "竹圍", county: "新北市", district: "淡水區", zipCodes: ["251"], matchTerms: ["竹圍"] }),
    ];
    const input = canonical([zone({ addressRules: rules }), zone({ id: "other-fee", fee: 1800, addressRules: [rule({ ...rules[0], id: "lishan-pending", requiresConfirmation: true })] })]);
    const saved = buildRemoteAreaUpdate(initializeRemoteAreaEditor(input).items, undefined, true);
    expect(saved.zones.map(z => z.zipCodes)).toEqual([[], []]);
    expect(saved.zones[0].addressRules!.map(r => r.zipCodes)).toEqual([["424"], ["424"], ["300"], ["251"]]);
  });

  it("literal multiword terms remain intact and malformed ZIP text is never silently dropped", () => {
    const draft = createAddressRuleDrafts([rule()])[0];
    const terms = updateAddressRuleDraft(draft, "matchTermsText", "陽明山，竹圍 地名\n其他地標");
    expect(terms.rule.matchTerms).toEqual(["陽明山", "竹圍 地名", "其他地標"]);
    const zips = updateAddressRuleDraft(terms, "zipCodesText", "112，abc 112123\n999");
    expect(zips.rule.zipCodes).toEqual(["112", "abc", "112123", "999"]);
    expect(() => buildRemoteAreaUpdate([applyRemoteAreaEdit(item(), item(), [zips], true)], undefined, true)).toThrow();
    expect(draft.rule.zipCodes).toEqual(["112"]);
  });

  it("new empty rule is pending without guessed county, district, postcodes, terms or price", () => {
    const draft = createEmptyAddressRuleDraft("new-rule");
    expect(draft.rule).toEqual({ id: "new-rule", label: "", scopeType: "landmark", county: "", district: "", zipCodes: [], matchTerms: [], requiresConfirmation: true });
    expect(draft.rule).not.toHaveProperty("fee");
    expect(() => buildRemoteAreaUpdate([applyRemoteAreaEdit(item(), item(), [draft], true)], undefined, true)).toThrow();
  });

  it("pending zero-price rules display warnings and do not lose confirmation on save/reload", () => {
    const input = canonical([zone({ fee: 0, addressRules: [rule({ requiresConfirmation: true, note: "邊界待確認" })] })]);
    const first = initializeRemoteAreaEditor(input);
    expect(inspectRemoteAreaDraft(first.items).warnings.some(w => w.code === "address_rule_confirmation")).toBe(true);
    const payload = buildRemoteAreaUpdate(first.items, first.revision, true);
    const next = initializeRemoteAreaEditor({ ...input, zones: payload.zones, revision: "b".repeat(64) });
    expect(next.items[0].addressRules![0].requiresConfirmation).toBe(true);
    expect(buildRemoteAreaUpdate(next.items, next.revision, true).expectedRevision).toBe("b".repeat(64));
  });

  it.each([
    { id: "" }, { label: "" }, { county: "" }, { district: "" }, { county: "新北市" }, { district: "士林區" },
    { zipCodes: [] }, { zipCodes: ["111"] }, { zipCodes: ["112", "112"] }, { zipCodes: ["112000"] }, { zipCodes: ["999"] },
    { scopeType: "other" }, { matchTerms: [] }, { matchTerms: ["陽明.*"] }, { matchTerms: [""] },
    { requiresConfirmation: "true" }, { note: 123 }, { note: "來源\u0000" }, { fee: 1800 },
  ])("rejects malformed/incomplete fine rules %j before any save", overrides => {
    const bad = zone({ addressRules: [rule(overrides as Partial<AdminRemoteAddressRule>)] });
    expect(() => initializeRemoteAreaEditor(canonical([bad]))).toThrow();
    expect(() => buildRemoteAreaUpdate([item(bad)], undefined, true)).toThrow();
    expect(inspectRemoteAreaDraft([item(bad)]).error).toBeTruthy();
  });

  it("requires unique rule IDs across zones and retains broad-zone duplicate ZIP rejection", () => {
    expect(() => buildRemoteAreaUpdate([item(), item(zone({ id: "other" }))], undefined, true)).toThrow("ID");
    expect(() => buildRemoteAreaUpdate([item(zone({ zipCodes: ["112"] })), item(zone({ id: "other", zipCodes: ["112"], addressRules: [] }))], undefined, true)).toThrow();
    expect(() => buildRemoteAreaUpdate([item()], undefined, false)).toThrow("尚未成功載入");
  });
});

describe("V392 admin server capability and rule editor", () => {
  it.each([undefined, 0, 2, "1", true])("does not pretend capability %j supports rule saves or deleted rule zones", capability => {
    const snapshot = initializeRemoteAreaEditor({ ...canonical(), addressRuleSupport: capability });
    expect(snapshot.addressRuleSupport).toBeUndefined();
    expect(() => assertAddressRuleSaveSupported(snapshot.items, snapshot)).toThrow("尚未支援");
    expect(() => assertAddressRuleSaveSupported([], snapshot)).toThrow("尚未支援");
  });

  it("permits rules only on explicit capability 1 and leaves legacy no-rule atomic saves available", () => {
    const supported = initializeRemoteAreaEditor(canonical());
    expect(() => assertAddressRuleSaveSupported(supported.items, supported)).not.toThrow();
    const legacy = initializeRemoteAreaEditor({ ...canonical([zone({ addressRules: undefined })]), addressRuleSupport: undefined });
    expect(() => assertAddressRuleSaveSupported(legacy.items, legacy)).not.toThrow();
  });

  it("renders every dedicated field, inherited per-CBM starting price, pending state and delete control", () => {
    const html = renderToStaticMarkup(createElement(RemoteAddressRuleEditor, { drafts: createAddressRuleDrafts([rule({ requiresConfirmation: true, note: "表單來源" })]), fee: 4500, disabled: false, supported: true, onChange: vi.fn() }));
    for (const text of ["詳細地址規則（1 個）", "NT$4,500／方起", "規則 ID", "規則標籤", "縣市", "鄉鎮市區", "範圍類型", "規則三碼郵碼", "字面比對詞", "需客服確認", "來源／備註", "刪除規則", "絕不加入全區郵碼涵蓋"]) expect(html).toContain(text);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
    expect(html).toContain('for="address-rule-0-id"');
    expect(html).toContain('value="臺北市"');
    expect(html).not.toContain('type="number"');
  });

  it.each([{ supported: false, disabled: false }, { supported: true, disabled: true }])("disables add/edit/delete while unsupported or loading %j", flags => {
    const html = renderToStaticMarkup(createElement(RemoteAddressRuleEditor, { drafts: createAddressRuleDrafts([rule()]), fee: 0, ...flags, onChange: vi.fn() }));
    expect(html).toMatch(/<fieldset[^>]*disabled=""/);
    expect(html.match(/<button[^>]*disabled=""[^>]*>[\s\S]*?新增詳細規則/)).toBeTruthy();
    if (!flags.supported) expect(html).toContain("伺服器尚未支援詳細地址規則");
  });

  it("real repeater controlled handlers add/delete and change only the selected rule", () => {
    const initial = createAddressRuleDrafts([rule(), rule({ id: "other", label: "其他規則", note: "來源保留" })]);
    const onChange = vi.fn();
    const tree = RemoteAddressRuleEditor({ drafts: initial, fee: 4500, disabled: false, supported: true, onChange });
    const all = nodes(tree);
    all.find(n => n.props.id === "address-rule-0-label")!.props.onChange({ target: { value: "新標籤" } });
    expect(onChange.mock.lastCall![0][0].rule.label).toBe("新標籤");
    expect(onChange.mock.lastCall![0][1]).toEqual(initial[1]);
    all.find(n => n.props.id === "address-rule-0-confirmation")!.props.onChange({ target: { checked: true } });
    expect(onChange.mock.lastCall![0][0].rule.requiresConfirmation).toBe(true);
    expect(onChange.mock.lastCall![0][1].rule).not.toHaveProperty("requiresConfirmation");
    all.find(n => n.props["aria-label"] === "刪除詳細規則 1")!.props.onClick();
    expect(onChange.mock.lastCall![0]).toEqual([initial[1]]);
    all.find(n => n.props.onClick && n.props["aria-label"] === undefined)!.props.onClick();
    expect(onChange.mock.lastCall![0]).toHaveLength(3);
    expect(onChange.mock.lastCall![0][2].rule.requiresConfirmation).toBe(true);
    expect(initial[0].rule.label).toBe("北投陽明山");
  });

  it("formats all fee displays as per-CBM starting prices including pending zero", () => {
    expect(formatAdminRemotePrice(0)).toBe("NT$0／方起");
    expect(formatAdminRemotePrice(1800)).toBe("NT$1,800／方起");
    expect(formatAdminRemotePrice(4500)).toBe("NT$4,500／方起");
  });

  it("page still guards incomplete loads, uses one acknowledged atomic save and preserves the exact reminder", () => {
    const html = renderToStaticMarkup(createElement(AdminRates));
    expect(html).toContain("偏遠地區設定載入失敗，禁止保存");
    expect(html).toContain("偏遠地區派送費僅供參考，實際費用依客服提供為準");
    expect(hooks.update).not.toHaveBeenCalled();
    expect(source.match(/updateRemoteAreaMutation\.mutate\(/g)).toHaveLength(1);
    expect(source).toContain("assertAddressRuleSaveSupported(remoteAreas, remoteSnapshot)");
    expect(source).toContain("acknowledgeAddressRules: true");
    expect(source).toContain("buildRemoteAreaUpdate(remoteAreas, remoteSnapshot?.revision, remoteReady)");
    expect(source).toContain("createAddressRuleDrafts(item.addressRules)");
    expect(source).toContain("applyRemoteAreaEdit(existing,");
    expect(source).toContain("addressRulesChanged && !addressRulesSupported");
    expect(source).toContain("formatAdminRemotePrice(item.fee)");
    expect(source).toContain("個詳細規則");
    expect(source).not.toMatch(/settings\.upsert|key:\s*["']remote_areas|key:\s*["']remote_area_zipcodes/);
  });
});
