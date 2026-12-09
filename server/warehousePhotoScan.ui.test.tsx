import React from "react";
import * as runtime from "react/jsx-runtime";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { createPhotoScanController } from "../client/src/components/warehousePhotoScan/controller";
import { decodePhotoRaster, inspectPhoto } from "../client/src/lib/warehousePhotoScan";
import { IntakeFeedback } from "../client/src/components/warehousePhotoScan/IntakeFeedback";
const fixtures = "/home/ubuntu/reports/app-complete-20261125-1810/tests/scan06/";
function hooksFixture() {
  const slots: any[] = []; let cursor = 0; const effects: (() => void)[] = [];
  const useState = (initial: any) => { const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof initial === "function" ? initial() : initial }; return [slots[i].value, (value: any) => { slots[i].value = typeof value === "function" ? value(slots[i].value) : value; }]; };
  const useRef = (initial: any) => useState(() => ({ current: initial }))[0];
  const useEffect = (effect: () => any, deps: any[]) => { const ref = useRef(null); if (!ref.current || deps.some((d, i) => !Object.is(d, ref.current.deps[i]))) { const prior = ref.current; ref.current = { deps }; const next = ref.current; effects.push(() => { prior?.cleanup?.(); next.cleanup = effect(); }); } };
  const walk = (node: any): any[] => Array.isArray(node) ? node.flatMap(walk) : !React.isValidElement(node) ? [] : typeof node.type === "function" ? walk((node.type as any)(node.props)) : [node, ...walk((node.props as any).children)];
  return { hooks: { ...React, useState, useRef, useEffect }, render(component: any, props: any) { cursor = 0; const nodes = walk(component(props)); effects.splice(0).forEach(f => f()); return nodes; } };
}
function mount() {
  const committedAt = "2026-12-09T01:00:00.000Z";
  const fixture = hooksFixture(), receive = vi.fn(async (_input: any) => ({ success: true, packageId: 9, warehouseId: 7, shelfLocation: null, committedAt, message: "合成真API介面回應" })), lookup = vi.fn(async ({ trackingNo }: any) => ({ found: true, message: "已找到", pkg: { id: 9, trackingNumber: trackingNo, status: "IN_TRANSIT", warehouseId: 7, shipmentId: null, shelfLocation: null, productName: "合成商品", quantity: 1, userName: "合成會員", userMemberNo: "QA9" } })), invalidate = vi.fn(), onStart = vi.fn();
  const snapshotInput = { packageId: 9, warehouseId: 7, committedAt };
  const cancel = vi.fn(async (input: any) => { expect(input).toEqual(snapshotInput); });
  const snapshot = vi.fn(async (input: any, options: any) => {
    expect(input).toEqual(snapshotInput); expect(options).toEqual({ staleTime: 0 });
    expect(cancel).toHaveBeenCalledWith(input);
    return { id: 9, warehouseId: 7, status: "RECEIVED", shelfLocation: null, shipmentId: null, sourceConfirmed: true, updatedAt: new Date(committedAt) };
  });
  const scopedLookup = async (input: any, options: any) => {
    expect(input.warehouseId).toBe(props.warehouses.selectedWarehouseId); expect(options).toEqual({ staleTime: 0 });
    return lookup({ trackingNo: input.trackingNo });
  };
  const imports: Record<string, any> = {
    react: fixture.hooks, "react/jsx-runtime": runtime, "lucide-react": { ImagePlus: "i", Loader2: "i" },
    "@/components/ui/button": { Button: "button" }, "@/components/ui/card": { Card: "article", CardContent: "div", CardHeader: "div", CardTitle: "h3" },
    "@/pages/admin/v402WA/core": { useWACurrent: () => () => true },
    "./IntakeFeedback": { IntakeFeedback },
    "sonner": { toast: { success: vi.fn() } },
    "@/pages/admin/warehouse-intake-mobile.css": {}, // This VM renders nodes, not stylesheets.
    "@/lib/trpc": { trpc: { useUtils: () => ({ warehouse: { scanLookup: { fetch: scopedLookup }, intakeSnapshot: { cancel, fetch: snapshot }, todayHistory: { invalidate } } }), warehouse: { scanIn: { useMutation: () => ({ mutateAsync: receive }) } } } },
    "./controller": { createPhotoScanController: (deps: any) => createPhotoScanController({ ...deps, scan: async (file: File) => ({ metadata: inspectPhoto(new Uint8Array(await file.arrayBuffer()), file.type, file.name), ...decodePhotoRaster({ ...JSON.parse(readFileSync(fixtures + file.name + ".json", "utf8")), data: new Uint8ClampedArray(readFileSync(fixtures + file.name + ".rgba")) }) }) }) },
  };
  const module = { exports: {} as any };
  const source = readFileSync(new URL("../client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx", import.meta.url), "utf8");
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText,
    { module, exports: module.exports, require: (id: string) => { if (!(id in imports)) throw new Error("UNEXPECTED_UI_IMPORT:" + id); return imports[id]; }, console, fetch: () => { throw new Error("NETWORK_FORBIDDEN"); } });
  const props = { warehouses: { ready: true, warehouseIds: [7, 8], selectedWarehouseId: 7 }, onStart };
  let nodes: any[] = []; const render = () => { nodes = fixture.render(module.exports.WarehousePhotoScan, props); };
  const text = (node: any): string => node == null || typeof node === "boolean" ? "" : Array.isArray(node) ? node.map(text).join("") : React.isValidElement(node) ? text((node.props as any).children) : String(node);
  const button = (label: string) => { const node = nodes.find(n => n.type === "button" && text(n) === label); if (!node) throw new Error("MISSING_BUTTON:" + label); return node; };
  const flush = async () => { for (let i = 0; i < 10; i++) { await Promise.resolve(); render(); } };
  const click = async (label: string) => { const n = button(label); if (n.props.disabled) throw new Error("DISABLED_BUTTON"); n.props.onClick(); await flush(); };
  render();
  return { props, receive, lookup, onStart, invalidate, text: () => nodes.map(text).join(""), button, flush, click,
    nodes: () => nodes,
    async file(name: string) { const file = { name, type: "image/png", arrayBuffer: async () => Uint8Array.from(readFileSync(fixtures + name)).buffer }; nodes.find(n => n.type === "input" && n.props.type === "file").props.onChange({ target: { files: [file], value: name } }); await flush(); },
    async check() { const n = nodes.find(n => n.type === "input" && n.props.type === "checkbox"); if (n.props.disabled) throw new Error("DISABLED_CHECKBOX"); n.props.onChange({ target: { checked: true } }); await flush(); },
  };
}
describe("warehouse actual photo component synthetic UI", () => {
  it("renders no capture/upload entry, actual multiple decoded candidates, blocks until human checkbox+confirmation", async () => {
    const h = mount(); const input = h.nodes().find(n => n.type === "input" && n.props.type === "file"); expect(input.props.capture).toBeUndefined(); expect(h.text()).toContain("照片僅於本機記憶體處理");
    await h.file("multi-qr.png"); expect(h.onStart).toHaveBeenCalledTimes(1); expect(h.lookup).not.toHaveBeenCalled(); expect(h.receive).not.toHaveBeenCalled();
    await h.click("SF123456789012 · QR_CODE · 選此碼查詢"); expect(h.lookup).toHaveBeenCalledWith({ trackingNo: "SF123456789012" }); expect(h.text()).toContain("原歸戶會員：合成會員"); expect(h.button("人工確認此包裹入庫").props.disabled).toBe(true);
    await h.check(); await h.click("人工確認此包裹入庫"); expect(h.receive).toHaveBeenCalledWith({ packageId: 9, warehouseId: 7 }); expect(h.receive).toHaveBeenCalledTimes(1); expect(h.invalidate).toHaveBeenCalledTimes(1); expect(h.text()).toContain("已入庫，貨架位置未填（本次省略，未改寫原位置）"); expect(h.text()).not.toContain("合成真API介面回應");
  });
  it("real no-code fixture shows manual query and still no receive", async () => {
    const h = mount(); await h.file("blank.png"); expect(h.text()).toContain("人工輸入單號"); expect(h.lookup).not.toHaveBeenCalled(); const field = h.nodes().find(n => n.props.id === "photo-manual-tracking"); field.props.onChange({ target: { value: "SF123456789012" } }); await h.flush(); await h.click("人工單號查詢（不入庫）"); expect(h.lookup).toHaveBeenCalledTimes(1); expect(h.receive).not.toHaveBeenCalled();
  });
  it("changing actual warehouse UI context removes checkbox consent and blocks cross-warehouse", async () => {
    const h = mount(); await h.file("qr.png"); await h.click("SF123456789012 · QR_CODE · 選此碼查詢"); await h.check(); h.props.warehouses.selectedWarehouseId = 8; await h.flush(); expect(h.text()).toContain("禁止跨倉"); expect(h.button("人工確認此包裹入庫").props.disabled).toBe(true); expect(h.receive).not.toHaveBeenCalled();
  });
});
