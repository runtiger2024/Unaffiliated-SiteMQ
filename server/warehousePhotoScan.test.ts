import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { decodePhotoRaster, inspectPhoto, rotateRaster, scanLocalPhoto, trackingCandidate, photoLookupBlock, PHOTO_SCAN_LIMITS, type ScanRaster } from "../client/src/lib/warehousePhotoScan";
import { createPhotoScanController, type PhotoScanState, type PhotoPackage } from "../client/src/components/warehousePhotoScan/controller";
const root = "/home/ubuntu/reports/app-complete-20261125-1810/tests/scan06/";
function raster(name: string): ScanRaster { return { ...JSON.parse(readFileSync(root + name + ".json", "utf8")), data: new Uint8ClampedArray(readFileSync(root + name + ".rgba")) }; }
const fixtureFile = (name: string, type: string) => ({ name, type, size: readFileSync(root + name).length, arrayBuffer: async () => Uint8Array.from(readFileSync(root + name)).buffer }) as File;
const pkg: PhotoPackage = { id: 41, trackingNumber: "SF123456789012", status: "IN_TRANSIT", warehouseId: 7, shipmentId: null, productName: "合成貨物", quantity: 1, userName: "合成會員", userMemberNo: "QA01" };
const deferred = <T,>() => { let resolve!: (v: T) => void; return { promise: new Promise<T>(r => { resolve = r; }), resolve: (v: T) => resolve(v) }; };
const committedAt = "2026-12-09T01:00:00.000Z";
function controller(options: { receive?: () => Promise<{ success: boolean; message: string }>; lookup?: () => Promise<{ found: boolean; pkg: PhotoPackage | null; message: string }> } = {}) {
  let state: PhotoScanState, active = true, warehouses = { ready: true, warehouseIds: [7, 8], selectedWarehouseId: 7 as number | null };
  const receive = vi.fn(options.receive ?? (async () => ({ success: true, packageId: pkg.id, warehouseId: 7, committedAt, shelfLocation: null, message: "合成入庫成功" })));
  const lookup = vi.fn(options.lookup ?? (async () => ({ found: true, pkg: { ...pkg }, message: "已找到" })));
  const snapshot = vi.fn(async () => ({ ...pkg, status: "RECEIVED", shelfLocation: null, sourceConfirmed: true, updatedAt: new Date(committedAt) }));
  const completed = vi.fn();
  const c = createPhotoScanController({ current: () => active, warehouses: () => warehouses, scan: async file => ({ metadata: inspectPhoto(new Uint8Array(await file.arrayBuffer()), file.type, file.name), ...decodePhotoRaster(raster(file.name)) }), lookup, receive, snapshot, changed: value => { state = value; }, completed });
  return { c, receive, lookup, snapshot, completed, get state() { return state!; }, set active(v: boolean) { active = v; }, set warehouses(v: typeof warehouses) { warehouses = v; } };
}
describe("warehouse photo real decoders and image validation", () => {
  it.each(["qr.png", "qr.jpg", "qr.webp"])("decodes actual QR raster from %s using installed jsQR", name => {
    const result = decodePhotoRaster(raster(name)); expect(result.candidates.map(c => c.trackingNo)).toEqual([pkg.trackingNumber]);
  });
  it.each([["code128.png", "SF123456789012", "CODE_128"], ["code39.png", "YT987654321098", "CODE_39"], ["ean13.png", "5901234123457", "EAN_13"], ["ean8.png", "96385074", "EAN_8"]])("decodes independently encoded %s using installed ZXing", (name, tracking, format) => {
    expect(decodePhotoRaster(raster(name)).candidates).toContainEqual({ trackingNo: tracking, format, source: "photo" });
  });
  it("finds both actual QR fixtures, requires later explicit choice", () => { expect(decodePhotoRaster(raster("multi-qr.png")).candidates.map(c => c.trackingNo).sort()).toEqual(["SF123456789012", "YT987654321098"]); });
  it("rejects actual URL QR without opening it, and handles blank real pixels", () => {
    expect(decodePhotoRaster(raster("url.png"))).toEqual({ candidates: [], rejectedCodes: 1 });
    expect(decodePhotoRaster(raster("blank.png"))).toEqual({ candidates: [], rejectedCodes: 0 });
  });
  it("really decodes rotated code128 and EXIF-rotated stored JPEG pixels", () => {
    expect(decodePhotoRaster(rotateRaster(raster("code128.png"))).candidates[0].trackingNo).toBe(pkg.trackingNumber);
    expect(decodePhotoRaster(raster("orientation6.jpg")).candidates[0].trackingNo).toBe(pkg.trackingNumber);
  });
  it.each([["qr.png", "image/png"], ["qr.jpg", "image/jpeg"], ["qr.webp", "image/webp"]])("reads actual %s signature and dimensions", (name, mime) => { expect(inspectPhoto(readFileSync(root + name), mime, name)).toMatchObject({ mime, width: 330, height: 330 }); });
  it("reads genuine EXIF orientation 6 and source dimensions", () => { expect(inspectPhoto(readFileSync(root + "orientation6.jpg"), "image/jpeg")).toMatchObject({ orientation: 6, width: 390, height: 500 }); });
  it("rejects HEIC, MIME spoof, SVG, oversized bytes and pixel bomb before bitmap allocation", () => {
    expect(() => inspectPhoto(readFileSync(root + "qr.png"), "image/heic", "a.heic")).toThrow("HEIC");
    expect(() => inspectPhoto(readFileSync(root + "qr.png"), "image/jpeg")).toThrow("格式不符");
    expect(() => inspectPhoto(new TextEncoder().encode("<svg/>"), "image/png")).toThrow("僅支援");
    expect(() => inspectPhoto(new Uint8Array(PHOTO_SCAN_LIMITS.bytes + 1))).toThrow("10 MB");
    const bomb = Uint8Array.from(readFileSync(root + "qr.png")); new DataView(bomb.buffer).setUint32(16, 12001);
    expect(() => inspectPhoto(bomb)).toThrow("像素");
    expect(() => decodePhotoRaster({ width: 1700, height: 1, data: new Uint8ClampedArray(6800) })).toThrow("1,600");
  });
  it("rejects arbitrary text / urls / separators instead of treating every QR as logistics", () => { for (const value of ["https://example.invalid/123456", "hello", "ID:123456789", "123%456789", "張三123456789", "AB1234"]) expect(trackingCandidate(value)).toBeNull(); expect(trackingCandidate(" sf123456789012 ")).toBe(pkg.trackingNumber); });
  it("missing genuine browser bitmap API fails explicitly without skip or provider fallback", async () => { await expect(scanLocalPhoto(fixtureFile("qr.png", "image/png"))).rejects.toThrow("此瀏覽器不支援"); });
});
describe("photo controller real decode + explicit query + guarded mutation", () => {
  it("selecting multi-code image performs no lookup/mutation; choose one queries only; checkbox + confirm sends minimal existing payload once", async () => {
    const h = controller(); await h.c.selectFile(fixtureFile("multi-qr.png", "image/png"));
    expect(h.state.result?.candidates).toHaveLength(2); expect(h.lookup).not.toHaveBeenCalled(); expect(h.receive).not.toHaveBeenCalled();
    await h.c.choose(pkg.trackingNumber); expect(h.lookup).toHaveBeenCalledWith(pkg.trackingNumber); await h.c.confirm(); expect(h.receive).not.toHaveBeenCalled();
    h.c.acknowledge(true); await Promise.all([h.c.confirm(), h.c.confirm()]);
    expect(h.receive).toHaveBeenCalledTimes(1); expect(h.receive).toHaveBeenCalledWith({ packageId: 41, warehouseId: 7 });
    expect(h.snapshot).toHaveBeenCalledWith({ packageId: 41, warehouseId: 7, committedAt });
    expect(h.state.stage).toBe("done"); expect(h.completed).toHaveBeenCalledTimes(1);
    h.c.reset(); await h.c.manualLookup(pkg.trackingNumber); h.c.acknowledge(true); await h.c.confirm(); expect(h.receive).toHaveBeenCalledTimes(1); expect(h.c.block).toContain("已送出");
  });
  it("real no-code fixture leaves manual input path without auto-query or create", async () => { const h = controller(); await h.c.selectFile(fixtureFile("blank.png", "image/png")); expect(h.state.message).toContain("人工輸入"); expect(h.lookup).not.toHaveBeenCalled(); await h.c.manualLookup(pkg.trackingNumber); expect(h.state.stage).toBe("review"); expect(h.receive).not.toHaveBeenCalled(); });
  it.each([ ["RECEIVED", 7, null], ["ARRIVED", 7, null], ["IN_SHIPMENT", 7, null], ["SHIPPED", 7, null], ["IN_TRANSIT", 8, null], ["IN_TRANSIT", null, null], ["IN_TRANSIT", 7, 12] ])("blocks status %s / warehouse %s / shipment %s", async (status, warehouseId, shipmentId) => {
    const h = controller({ lookup: async () => ({ found: true, pkg: { ...pkg, status, warehouseId, shipmentId }, message: "已找到" }) }); await h.c.manualLookup(pkg.trackingNumber); h.c.acknowledge(true); await h.c.confirm(); expect(h.c.block).toBeTruthy(); expect(h.receive).not.toHaveBeenCalled();
  });
  it("rejects fuzzy match, missing package, stale/unselected warehouse and not-ready", async () => {
    const fuzzy = controller({ lookup: async () => ({ found: true, pkg: { ...pkg, trackingNumber: "OTHER123456789" }, message: "模糊" }) }); await fuzzy.c.manualLookup(pkg.trackingNumber); expect(fuzzy.c.block).toContain("模糊");
    const missing = controller({ lookup: async () => ({ found: false, pkg: null, message: "找不到" }) }); await missing.c.manualLookup(pkg.trackingNumber); expect(missing.c.block).toContain("不會建立");
    const h = controller(); await h.c.manualLookup(pkg.trackingNumber); h.warehouses = { ready: true, warehouseIds: [7, 8], selectedWarehouseId: null }; expect(h.c.block).toContain("選擇"); h.warehouses = { ready: false, warehouseIds: [7, 8], selectedWarehouseId: 7 }; expect(h.c.block).toContain("尚未完成");
  });
  it("unknown/rejected server result never claims success or retries receive", async () => { const h = controller({ receive: async () => { throw new Error("FORBIDDEN_OR_NETWORK"); } }); await h.c.manualLookup(pkg.trackingNumber); h.c.acknowledge(true); await h.c.confirm(); expect(h.state.stage).toBe("unknown"); expect(h.completed).not.toHaveBeenCalled(); await h.c.confirm(); h.c.reset(); await h.c.manualLookup(pkg.trackingNumber); h.c.acknowledge(true); await h.c.confirm(); expect(h.receive).toHaveBeenCalledTimes(1); });
  it("warehouse changes discard prior acknowledgement and block cross-warehouse", async () => { const h = controller(); await h.c.manualLookup(pkg.trackingNumber); h.c.acknowledge(true); h.warehouses = { ready: true, warehouseIds: [7, 8], selectedWarehouseId: 8 }; h.c.warehouseChanged(); expect(h.state.acknowledged).toBe(false); await h.c.confirm(); expect(h.receive).not.toHaveBeenCalled(); });
  it("ignores stale lookup and disposes account-scope callbacks", async () => {
    const first = deferred<{ found: boolean; pkg: PhotoPackage; message: string }>(); let n = 0;
    const h = controller({ lookup: async () => ++n === 1 ? first.promise : ({ found: true, pkg: { ...pkg, id: 42, trackingNumber: "YT987654321098" }, message: "new" }) });
    const old = h.c.manualLookup(pkg.trackingNumber); await h.c.manualLookup("YT987654321098"); first.resolve({ found: true, pkg, message: "old" }); await old; expect(h.state.pkg?.id).toBe(42);
    h.active = false; await h.c.manualLookup(pkg.trackingNumber); expect(h.lookup).toHaveBeenCalledTimes(2); h.c.dispose(); h.active = true; await h.c.manualLookup(pkg.trackingNumber); expect(h.lookup).toHaveBeenCalledTimes(2);
  });
  it("source does not upload photos or pass them as warehouseImages / forceIn / owner changes", () => {
    const source = readFileSync(new URL("../client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx", import.meta.url), "utf8") + readFileSync(new URL("../client/src/components/warehousePhotoScan/controller.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/uploadPhoto|warehouseImages|forceIn|photoUrl|createAndScanIn|bulkScanAndIn/);
    const page = readFileSync(new URL("../client/src/pages/admin/WarehouseScan.tsx", import.meta.url), "utf8"); expect(page).toContain("<WarehousePhotoScan"); expect(page).toContain("bulkModeRef.current = false");
  });
});
