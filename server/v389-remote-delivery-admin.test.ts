import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import {
  buildRemoteAreaUpdate, createAdminSavedDetectionGuard, initializeRemoteAreaEditor,
  inspectRemoteAreaDraft, parseRemoteAreaZipCodes,
} from "../client/src/pages/admin/remoteDeliveryAdminAdapter";
import { normalizeRemoteDeliveryConfig, type RemoteDeliveryZone } from "../shared/remoteDeliveryConfig";

const hooks = vi.hoisted(() => ({
  remoteQuery: { data: undefined as unknown, isLoading: false, isSuccess: false, isError: true,
    isFetching: false, dataUpdatedAt: 0, error: { message: "讀取失敗" }, refetch: vi.fn() },
  update: vi.fn(), detect: vi.fn(), invalidateConfig: vi.fn(), invalidateRemote: vi.fn(),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ calculator: {
    config: { invalidate: hooks.invalidateConfig },
    getRemoteAreaConfig: { invalidate: hooks.invalidateRemote },
  } }),
  calculator: {
    config: { useQuery: () => ({ data: { rates: undefined, remoteAreas: { "2000": ["錯誤舊來源"] } }, isLoading: false }) },
    getRemoteAreaConfig: { useQuery: () => hooks.remoteQuery },
    updateRemoteAreaConfig: { useMutation: () => ({ mutate: hooks.update, isPending: false }) },
    detectRemoteArea: { useMutation: () => ({ mutateAsync: hooks.detect }) },
    updateSeaFreightRates: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
    updateSeaExpressRates: { useMutation: () => ({ mutate: vi.fn(), isPending: false }) },
  },
} }));
import AdminRates from "../client/src/pages/admin/AdminRates";

const zone = (overrides: Partial<RemoteDeliveryZone> = {}): RemoteDeliveryZone => ({
  id: "existing-2000", label: "竹南／偏遠群組", fee: 2000, level: "remote_1",
  zipCodes: ["350", "228"], areas: ["竹南鎮", "貢寮區"], ...overrides,
});
const canonical = (zones = [zone()], warnings: ReturnType<typeof normalizeRemoteDeliveryConfig>["warnings"] = []) => ({
  version: 2 as const, zones, warnings, revision: "revision-original",
});
const source = fs.readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/admin/AdminRates.tsx"), "utf8");
const remoteSaveButton = (html: string) => html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)
  ?.find(button => button.includes("儲存地區"));

beforeEach(() => {
  vi.clearAllMocks();
  // This repository's Vitest transform uses classic JSX for actual TSX components.
  vi.stubGlobal("React", React);
  Object.assign(hooks.remoteQuery, { data: undefined, isLoading: false, isSuccess: false,
    isError: true, isFetching: false, dataUpdatedAt: 0, error: { message: "讀取失敗" } });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe("V389 remote admin canonical adapter", () => {
  it("round-trips identity, labels, per-area names, ZIPs, prices and revision without fee-key merging", () => {
    const input = canonical([
      zone(),
      zone({ id: "same-fee-other", label: "陽明山／梨山", zipCodes: [], areas: ["陽明山", "梨山"] }),
    ]);
    const snapshot = initializeRemoteAreaEditor(input);
    expect(snapshot.items.map(item => item.name)).toEqual(input.zones.map(item => item.label));
    const payload = buildRemoteAreaUpdate(snapshot.items, snapshot.revision, true);
    expect(payload).toEqual({ zones: input.zones, expectedRevision: "revision-original" });
    expect(payload.zones[1].areas).toEqual(["陽明山", "梨山"]);
    expect(payload.zones[1].areas).not.toContain("陽明山／梨山");
    expect(payload.zones[1].zipCodes).toEqual([]);
    // The editor receives owned arrays, not mutable references to the query cache.
    snapshot.items[0].areas.push("新地名");
    expect(input.zones[0].areas).toEqual(["竹南鎮", "貢寮區"]);
  });

  it("takes canonical returned revision after each save, not the editor's earlier revision", () => {
    const first = initializeRemoteAreaEditor(canonical());
    const returned = { ...canonical(), revision: "revision-after-save" };
    const next = initializeRemoteAreaEditor(returned);
    expect(buildRemoteAreaUpdate(next.items, next.revision, true).expectedRevision).toBe("revision-after-save");
    expect(first.revision).toBe("revision-original");
    expect(buildRemoteAreaUpdate(next.items, undefined, true)).not.toHaveProperty("expectedRevision");
  });

  it("preserves all seven nonzero empty-ZIP groups and warns instead of changing them to normal", () => {
    const fees = [1800, 2500, 3000, 4000, 4500, 5000, 7000];
    const config = canonical(fees.map(fee => zone({ id: `paid-${fee}`, label: `收費${fee}`,
      fee, zipCodes: [], areas: [fee === 4500 ? "花蓮全區" : `待確認範圍${fee}`] })));
    const snapshot = initializeRemoteAreaEditor(config);
    const payload = buildRemoteAreaUpdate(snapshot.items, snapshot.revision, true);
    expect(payload.zones).toEqual(config.zones);
    expect(payload.zones.every(item => item.level !== "normal")).toBe(true);
    const status = inspectRemoteAreaDraft(snapshot.items);
    expect(status.error).toBeNull();
    expect(status.warnings.filter(warning => warning.code === "manual_only")).toHaveLength(7);
  });

  it("shows legacy 228 dedup warning while keeping core-normalized unique ZIPs saveable", () => {
    const normalized = normalizeRemoteDeliveryConfig({ zones: [zone({ zipCodes: ["350", "228", "228"] })] }, { "2000": ["竹南鎮", "貢寮區"] });
    const snapshot = initializeRemoteAreaEditor({ ...normalized, revision: "legacy-revision" });
    expect(snapshot.items[0].zipCodes).toEqual(["350", "228"]);
    expect(snapshot.warnings.some(warning => warning.code === "duplicate_zip" && warning.message.includes("228"))).toBe(true);
    expect(() => buildRemoteAreaUpdate(snapshot.items, snapshot.revision, true)).not.toThrow();
  });

  it.each([undefined, null, {}, { zones: [zone()] }, { version: 2, zones: [zone()], warnings: [], revision: 2 },
    canonical([zone({ areas: undefined as unknown as string[] })]),
    canonical([zone({ fee: NaN })]), canonical([zone({ zipCodes: undefined as unknown as string[] })]),
  ])("rejects incomplete successful-load payload %j rather than initializing defaults", raw => {
    expect(() => initializeRemoteAreaEditor(raw)).toThrow();
  });

  it("cannot save even valid draft values unless unified load succeeded", () => {
    const snapshot = initializeRemoteAreaEditor(canonical());
    expect(() => buildRemoteAreaUpdate(snapshot.items, snapshot.revision, false)).toThrow("尚未成功載入");
    expect(() => buildRemoteAreaUpdate([], undefined, true)).toThrow();
  });

  it("does not silently drop malformed ZIP tokens during editing", () => {
    expect(parseRemoteAreaZipCodes("350，228 abc 35012\n999、228")).toEqual(["350", "228", "abc", "35012", "999", "228"]);
    expect(parseRemoteAreaZipCodes(" \n ， 、 ")).toEqual([]);
  });

  it.each([
    [zone({ zipCodes: ["350", "350"] })],
    [zone(), zone({ id: "cross", zipCodes: ["350"] })],
    [zone(), zone({ zipCodes: [] })],
    [zone({ zipCodes: ["abc"] })],
    [zone({ zipCodes: ["35012"] })],
    [zone({ zipCodes: ["999"] })],
    [zone({ fee: -1 })], [zone({ fee: NaN })], [zone({ fee: Infinity })],
    [zone({ label: "" })], [zone({ areas: [] })], [zone({ level: "normal", fee: 2000 })],
  ].map(zones => ({ zones })))("rejects duplicate IDs/ZIPs, bad format or unknown ZIP, invalid fee and names: %j", ({ zones }) => {
    const items = zones.map(({ label, ...rest }) => ({ ...rest, name: label }));
    expect(() => buildRemoteAreaUpdate(items, "revision", true)).toThrow();
    expect(inspectRemoteAreaDraft(items).error).toBeTruthy();
  });
});

describe("V389 admin saved-address response guard", () => {
  it("discards old success, error and finally after A→B, clear, save/reload and unmount", async () => {
    const guard = createAdminSavedDetectionGuard();
    const first = guard.begin();
    const second = guard.begin();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.invalidate();
    expect(guard.isCurrent(second)).toBe(false);
    let resolve!: (value: string) => void;
    const response = new Promise<string>(done => { resolve = done; });
    const stale = guard.begin();
    const accepted: string[] = [];
    const request = response.then(result => { if (guard.isCurrent(stale)) accepted.push(result); })
      .finally(() => { if (guard.isCurrent(stale)) accepted.push("finally"); });
    guard.invalidate();
    resolve("old success");
    await request;
    expect(accepted).toEqual([]);
    const failed = guard.begin();
    const error = Promise.reject(new Error("old failure")).catch(() => {
      if (guard.isCurrent(failed)) accepted.push("error");
    });
    guard.invalidate();
    await error;
    expect(accepted).toEqual([]);
  });
});

describe("V389 actual admin SSR + source wiring", () => {
  it("failed load clearly blocks saves, displays disclaimer and saved-settings test boundary, never shows legacy defaults", () => {
    const html = renderToStaticMarkup(createElement(AdminRates));
    expect(html).toContain("偏遠地區設定載入失敗，禁止保存");
    expect(html).toContain("不會使用預設值覆蓋已儲存設定");
    expect(html).toContain("地址判別測試（已儲存設定）");
    expect(html).toContain("不套用本頁尚未儲存的草稿");
    expect(html).toContain("偏遠地區派送費僅供參考，實際費用依客服提供為準");
    expect(html).not.toContain("錯誤舊來源");
    expect(remoteSaveButton(html)).toContain('disabled=""');
    expect(hooks.update).not.toHaveBeenCalled();
  });

  it("loading canonical config cannot expose defaults to saving", () => {
    Object.assign(hooks.remoteQuery, { isLoading: true, isError: false });
    const html = renderToStaticMarkup(createElement(AdminRates));
    expect(html).toContain("正在載入完整地區設定");
    expect(html).toContain("載入成功前不能編輯或保存");
    expect(html).not.toContain("錯誤舊來源");
    expect(remoteSaveButton(html)).toContain('disabled=""');
    expect(hooks.update).not.toHaveBeenCalled();
  });

  it("wires only canonical initialization, one atomic remote write, returned revision and both invalidations", () => {
    expect(source.match(/getRemoteAreaConfig\.useQuery\(/g)).toHaveLength(1);
    expect(source.match(/updateRemoteAreaMutation\.mutate\(/g)).toHaveLength(1);
    expect(source).not.toMatch(/settings\.upsert|key:\s*["']remote_areas|key:\s*["']remote_area_zipcodes|configData\?\.remoteAreas/);
    expect(source).toContain("buildRemoteAreaUpdate(remoteAreas, remoteSnapshot?.revision, remoteReady)");
    expect(source).toContain("applyRemoteSnapshot({ ...result.config, revision: result.revision })");
    expect(source).toContain("utils.calculator.config.invalidate()");
    expect(source).toContain("utils.calculator.getRemoteAreaConfig.invalidate()");
    expect(source).toContain('error.data?.code === "CONFLICT"');
    expect(source).toContain("設定版本衝突");
    expect(source.match(/toast\.success\("偏遠地區設定已儲存"\)/g)).toHaveLength(1);
    expect(source).toContain("{warning.message}");
    expect(source).toContain("item.areas.join");
    expect(source).toContain("item.fee > 0 && item.zipCodes.length === 0");
    expect(source.match(/if \(!testGuard\.current\.isCurrent\(token\)\) return;/g)).toHaveLength(2);
    expect(source).toContain("if (testGuard.current.isCurrent(token)) setTestDetecting(false)");
    expect(source).toContain("isRemoteResultUsable(testResult)");
  });
});
