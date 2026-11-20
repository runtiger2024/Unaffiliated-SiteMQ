import * as RWFHelper from "./RWFH-test-helper";
import React, { act } from "react";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import * as vitest from "vitest";
import * as filter from "../client/src/lib/packageQuickFilter";
import { PACKAGE_STATUS_MAP } from "../client/src/lib/statusMaps";
const require = createRequire(import.meta.url);
// Reuse only the original HostNode/ReactQuery fixture declarations, never its test cases.
const originalHarness = readFileSync("/home/ubuntu/piggy-code-review/server/v401-package-filter-web.test.tsx", "utf8").split('describe("V401 web')[0].replace(/const require = createRequire\(import.meta.url\);/, "");
const module = { exports: {} as any };
const bridgeRequire = (id: string): any => {
  if (id === "../client/src/lib/packageQuickFilter") return filter;
  if (id === "../client/src/lib/statusMaps") return { PACKAGE_STATUS_MAP };
  if (id === "./RWFH-test-helper") return RWFHelper;
  if (id === "vitest") return vitest;
  if (["react", "node:module", "node:fs", "node:vm", "typescript", "react-dom/client", "@tanstack/react-query"].includes(id)) return require(id);
  throw new Error(`V401_P1_HARNESS_IMPORT_FORBIDDEN:${id}`);
};
runInNewContext(ts.transpileModule(originalHarness + '\nmodule.exports = { fixture, mount, tickCheckbox, makeRow };', { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText, { module, exports: module.exports, require: bridgeRequire, React, console, globalThis: globalThis, setTimeout, clearTimeout, URL, Date, Map, Set, Error, process: { env: {} } });
const { fixture, mount, tickCheckbox, makeRow } = module.exports;
const row = (id: number, warehouseId: number | null | undefined = 11, status = "RECEIVED", shipmentId: number | null = null) => ({ ...makeRow(id, status, shipmentId), warehouseId });
async function selected(f: any, rows = [row(1)], total = rows.length) {
  f.results.set("all:1", { data: rows, total });
  const h = await mount(f.Wrapper); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹"); return h;
}
async function continueDisclaimer(h: any) { await tickCheckbox(h, "pkg-disclaimer-agree"); await h.press("同意並繼續"); }
function blocked(h: any, f: any, count: number, id: number) {
  expect(h.text()).not.toContain("WIZARD:"); expect(h.text()).toContain(`已選 ${count} 個包裹`); expect(f.errors).toHaveBeenCalledWith(expect.stringContaining(`${id} 已不可集運或所屬倉庫已更新`));
}
describe("V401 Web P1 selection-time warehouse snapshots, true React/Query source, read-only", () => {
  it("original origin11/detail22/detail22 P1 fails already at first detail; retry never rebinds baseline", async () => {
    const f = fixture(); f.details.set(1, row(1, 22)); const h = await selected(f);
    await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1); expect(h.text()).not.toContain("免責聲明");
    await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1); expect(f.get.mock.calls.map((c: any) => c[0].id)).toEqual([1, 1]);
  });
  it("warehouse changes during disclaimer: both reads happen and second compares original 11", async () => {
    const f = fixture(); f.details.set(1, row(1)); const h = await selected(f); await h.press("打包回台灣 (1)"); expect(h.text()).toContain("免責聲明");
    f.details.set(1, row(1, 22)); await continueDisclaimer(h); blocked(h, f, 1, 1); expect(f.get.mock.calls.map((c: any) => c[0].id)).toEqual([1, 1]); expect(h.text()).toContain("同意並繼續");
  });
  it("overlap page2 changed row and all-select cannot overwrite already-selected warehouse11", async () => {
    const f = fixture(); f.results.set("all:2", { data: [row(1, 22), row(21, 22)], total: 22 }); f.details.set(1, row(1, 22)); f.details.set(21, row(21, 22));
    const h = await selected(f, [row(1)], 22); await h.press("下一頁"); await f.settle(h); await tickCheckbox(h, "勾選或取消本頁可集運包裹");
    await h.press("打包回台灣 (2)"); blocked(h, f, 2, 1); expect(f.get.mock.calls.map((c: any) => c[0].id)).toEqual([1, 21]);
  });
  it("offscreen changed warehouse fails whole multi-page set, never sends eligible subset", async () => {
    const f = fixture(); f.results.set("all:2", { data: [row(21)], total: 22 }); f.details.set(1, row(1, 22)); f.details.set(21, row(21));
    const h = await selected(f, [row(1)], 22); await h.press("下一頁"); await f.settle(h); await tickCheckbox(h, "勾選包裹 PKG-21");
    await h.press("打包回台灣 (2)"); blocked(h, f, 2, 1); expect(f.get.mock.calls.map((c: any) => c[0].id)).toEqual([1, 21]); expect(h.button("取消勾選包裹 1")).toBeDefined();
    await h.press("取消勾選包裹 1"); expect(h.text()).toContain("已選 1 個包裹"); await h.press("打包回台灣 (1)"); await continueDisclaimer(h); expect(h.text()).toContain("WIZARD:21");
  });
  it("cross-page warehouse change during statement retains both original snapshots and IDs", async () => {
    const f = fixture(); f.results.set("all:2", { data: [row(21)], total: 22 }); f.details.set(1, row(1)); f.details.set(21, row(21));
    const h = await selected(f, [row(1)], 22); await h.press("下一頁"); await f.settle(h); await tickCheckbox(h, "勾選包裹 PKG-21"); await h.press("打包回台灣 (2)");
    f.details.set(1, row(1, 22)); await continueDisclaimer(h); blocked(h, f, 2, 1); expect(f.get.mock.calls.map((c: any) => c[0].id)).toEqual([1, 21, 1, 21]);
  });
  it.each([null, undefined])("UNKNOWN/legacy warehouse %j -> assigned warehouse fails closed", async legacy => {
    const f = fixture(); f.details.set(1, row(1, 22)); const h = await selected(f, [{ ...row(1), warehouseId: legacy }]); await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1);
  });
  it.each([null, undefined])("unchanged UNKNOWN/nullable legacy %j is not a false warehouse change", async legacy => {
    const f = fixture(); f.details.set(1, { ...row(1), warehouseId: legacy }); const h = await selected(f, [{ ...row(1), warehouseId: legacy }]);
    await h.press("待補件"); await f.settle(h); expect(h.text()).toContain("已選 1 個包裹"); await h.press("打包回台灣 (1)"); await continueDisclaimer(h); expect(h.text()).toContain("WIZARD:1");
  });
  it("known warehouse -> nullable legacy is a binding change", async () => {
    const f = fixture(); f.details.set(1, row(1, null)); const h = await selected(f); await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1);
  });
  it("fresh detail failure preserves every hidden selection and retry uses original snapshot", async () => {
    const f = fixture(); f.details.set(1, new Error("OFFLINE_DETAIL")); f.details.set(2, row(2)); const h = await selected(f, [row(1), row(2)]); await h.press("待補件"); await f.settle(h);
    await h.press("打包回台灣 (2)"); expect(h.text()).not.toContain("WIZARD:"); expect(h.text()).toContain("已選 2 個包裹"); expect(f.errors).toHaveBeenCalledWith(expect.stringContaining("尚未提交")); expect(h.button("取消勾選包裹 1")).toBeDefined();
    f.details.set(1, row(1, 22)); await h.press("打包回台灣 (2)"); blocked(h, f, 2, 1);
  });
  it("second fresh detail error preserves selection and never opens wizard", async () => {
    const f = fixture(); f.details.set(1, row(1)); const h = await selected(f); await h.press("打包回台灣 (1)"); f.details.set(1, new Error("OFFLINE_SECOND_DETAIL")); await continueDisclaimer(h);
    expect(h.text()).not.toContain("WIZARD:"); expect(h.text()).toContain("已選 1 個包裹"); expect(f.errors).toHaveBeenCalledWith(expect.stringContaining("尚未提交"));
  });
  it("wizard cancel retains selection-time binding; changed detail cannot be accepted on next attempt", async () => {
    const f = fixture(); f.details.set(1, row(1)); const h = await selected(f); await h.press("打包回台灣 (1)"); await continueDisclaimer(h); expect(h.text()).toContain("WIZARD:1"); await h.press("取消集運精靈");
    expect(h.text()).toContain("已選 1 個包裹"); f.details.set(1, row(1, 22)); await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1);
  });
  it("only explicit deselection/reselection captures latest list warehouse, not an incidental page overlap", async () => {
    const f = fixture(); f.results.set("all:2", { data: [row(1, 22)], total: 21 }); f.details.set(1, row(1, 22)); const h = await selected(f, [row(1)], 21); await h.press("下一頁"); await f.settle(h);
    await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1); await tickCheckbox(h, "勾選包裹 PKG-1", false); await tickCheckbox(h, "勾選包裹 PKG-1"); await h.press("打包回台灣 (1)"); await continueDisclaimer(h); expect(h.text()).toContain("WIZARD:1");
  });
  it("cancel statement invalidates late second detail and retains warehouse snapshot", async () => {
    const f = fixture(); f.details.set(1, row(1)); const h = await selected(f); await h.press("打包回台灣 (1)"); await tickCheckbox(h, "pkg-disclaimer-agree");
    let resolve!: (v: any) => void; f.details.set(1, new Promise(r => { resolve = r; })); let pending!: Promise<void>; await h.flush(() => { pending = h.button("同意並繼續").onClick(); });
    await h.press("取消"); resolve(row(1)); await act(async () => { await pending; }); expect(h.text()).not.toContain("WIZARD:"); expect(h.text()).toContain("已選 1 個包裹");
    f.details.set(1, row(1, 22)); await h.press("打包回台灣 (1)"); blocked(h, f, 1, 1);
  });
});
describe("V401 P1 public ID/warehouse snapshot helper seam", () => {
  it("captures no user/private fields and keeps origin independent of row mutation", () => {
    const source = { ...row(1), userId: 999, privateCost: "FORBIDDEN" }; const snapshot = filter.snapshotPackageShipmentSelection(source); source.warehouseId = 22;
    expect(snapshot).toEqual({ id: 1, warehouseId: 11 }); expect(filter.invalidShipmentSelection([1], [source], [snapshot])).toEqual([1]);
  });
  it("missing/wrong snapshot or detail cannot establish fresh expected warehouse", () => {
    expect(filter.invalidShipmentSelection([1], [row(1)], [])).toEqual([1]); expect(filter.invalidShipmentSelection([1], [row(1)], [{ id: 2, warehouseId: 11 }])).toEqual([1]); expect(filter.invalidShipmentSelection([1], [null], [{ id: 1, warehouseId: 11 }])).toEqual([1]);
  });
  it("even unchanged warehouse still checks latest shipment/status and ID", () => {
    const snapshot = [{ id: 1, warehouseId: 11 }]; for (const detail of [row(1, 11, "SHIPPED"), row(1, 11, "RECEIVED", 88), row(2)]) expect(filter.invalidShipmentSelection([1], [detail], snapshot)).toEqual([1]);
  });
});
