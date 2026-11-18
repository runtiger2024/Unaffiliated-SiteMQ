import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { rwfdLogisticsFixture } from "./RWFD-logistics-fixture";
import { rwfdExpression } from "./RWFD-test-helper";
import * as packing from "../shared/seaExpressPacking";
import { customerFeeSummary } from "../shared/customerFeeSummary";
import { packagePhotoCandidates, warehousePhotoCandidates, nextPhotoCandidate, httpProductUrl } from "../client/src/lib/packagePhotoDisplay";
import { shipmentTimelineDisplay, shipmentDisplayLabel, shipmentDisplayIcon } from "../client/src/lib/shipmentTimelineDisplay";
import { PackagePhotoGroups } from "../client/src/components/PackagePhoto";
import { preparePdfCanvasClone } from "../client/src/lib/pdfCanvasCompat";
vi.mock("../client/src/lib/trpc", () => ({ trpc: { auth: { me: { useQuery: () => ({ data: { id: 1 } }) } } } }));
const uri = (name: string) => `https://example.invalid/${name}.jpg`;
const at = "2026-01-01T08:00:00Z";
const event = (status: string, action: string | null = "STATUS_CHANGE", createdAt = at) => ({ status, action, createdAt, source: "SECRET_RAW", reason: "ENGINEERING_RAW" });
describe("V399 logistics photos and link", () => {
  it("product then warehouse original then thumbnail; null/invalid do not count", () => {
    const input = { productImages: ["javascript:alert(1)", uri("p1"), uri("p2")], warehouseImages: [uri("w")], warehouseThumbnails: [uri("t")] };
    const stored = JSON.stringify(input); const rows = packagePhotoCandidates(input);
    expect(rows.map(row => row.kind)).toEqual(["product", "product", "warehouse", "thumbnail"]);
    const failed: string[] = []; for (const row of rows) { expect(nextPhotoCandidate(rows, failed)).toEqual(row); failed.push(row.uri); }
    expect(nextPhotoCandidate(rows, failed)).toBeNull(); expect(JSON.stringify(input)).toBe(stored);
  });
  it("empty warehouse originals do not block thumbnails; no index pairing", () => {
    expect(packagePhotoCandidates({ productImages: null, warehouseImages: [], warehouseThumbnails: [uri("t")] })[0].kind).toBe("thumbnail");
    expect(warehousePhotoCandidates({ warehouseImages: [uri("a")], warehouseThumbnails: [uri("b"), uri("c")] })).toHaveLength(3);
    expect(packagePhotoCandidates({ productImages: [], warehouseImages: null })).toEqual([]);
  });
  it.each(["javascript:alert(1)", "data:image/png;base64,abc", "file:///test", "//example.invalid/test", "https://user:secret@example.invalid"])("unsafe link rejected %s", value => expect(httpProductUrl(value)).toBeNull());
  it("HTTP(S) URL opens and groups never mix product/warehouse captions", () => {
    expect(httpProductUrl("http://example.invalid/product")).toBe("http://example.invalid/product");
    const html = renderToStaticMarkup(<PackagePhotoGroups item={{ productImages: [uri("p")], warehouseImages: [], warehouseThumbnails: [uri("t")] }} />);
    expect(html).toContain("商品照片"); expect(html).toContain("倉庫入庫縮圖"); expect(html).toContain('aria-haspopup="dialog"'); expect(html).not.toContain('target="_blank"');
    expect(html).not.toContain('href="javascript:');
  });
});
describe("V399 logistics explicit event semantics", () => {
  it("skipped customs/OCEAN stage not inferred completed", () => { const result = shipmentTimelineDisplay({ status: "SHIPPED", statusEvents: [event("PENDING"), event("PROCESSING"), event("SHIPPED")] }); expect(result.stages.find(stage => stage.status === "CUSTOMS_INSPECTION")?.recorded).toBe(false); expect(result.stages.find(stage => stage.status === "OCEAN_EXPRESS")?.recorded).toBe(false); });
  it("rollback preserves recorded inspection but marks only actual current", () => { const result = shipmentTimelineDisplay({ status: "PROCESSING", statusEvents: [event("CUSTOMS_INSPECTION"), event("PROCESSING", "STATUS_CHANGE", "2026-01-02T08:00:00Z")] }); expect(result.stages.filter(stage => stage.current).map(stage => stage.status)).toEqual(["PROCESSING"]); expect(result.stages.find(stage => stage.status === "SHIPPED")?.recorded).toBe(false); });
  it("missing action/financial/unknown event stays neutral; no raw source/reason", () => { const result = shipmentTimelineDisplay({ status: "UNKNOWN", statusEvents: [event("DELIVERED", null), event("SHIPPED", "PAYMENT_APPROVED"), event("UNKNOWN")] }); expect(result.events).toEqual([]); expect(result.stages.every(stage => !stage.recorded && !stage.current)).toBe(true); expect(JSON.stringify(result)).not.toContain("SECRET_RAW"); expect(shipmentDisplayLabel("RAW_UNKNOWN")).toBe("狀態更新中"); });
  it("confirmation does not count as new delivery; authoritative timestamps distinct", () => { const result = shipmentTimelineDisplay({ status: "DELIVERED", statusEvents: [event("DELIVERED", "CONFIRM_COMPLETE", "2026-01-02T08:00:00Z"), event("DELIVERED", "STATUS_CHANGE", "2026-01-03T08:00:00Z")], deliveredAt: at, completedAt: "2026-01-02T08:00:00Z" }); expect(result.events.map(row => row.label)).toEqual(["已送達", "已確認收貨"]); expect(result.events[0].occurredAt).toBe("2026-01-01T08:00:00.000Z"); const only = shipmentTimelineDisplay({ status: "DELIVERED", statusEvents: [event("DELIVERED", "CONFIRM_COMPLETE")] }); expect(only.stages.find(stage => stage.status === "DELIVERED")?.recorded).toBe(false); });
  it("pending icon/copy overrides payment without mutation", () => { expect(shipmentDisplayLabel("PENDING_PAYMENT", true)).toBe("海快待打包核對"); expect(shipmentDisplayIcon("PENDING_PAYMENT", true)).toBe("warehouse"); });
});
describe("V399 website integration and protected controls stay wired", () => {
  it("prealert intent opens original dialog and clears only its param", () => {
    const h = rwfdLogisticsFixture(); h.renderPackages(); const tree = h.renderPackages();
    expect(h.window.history.replaceState).toHaveBeenCalledWith({ original: true }, "", "/dashboard/packages?keep=yes#anchor");
    expect(tree.some(n => n.type === "Dialog")).toBe(true);
    expect(tree.some(n => n.type === "PrealertSteps")).toBe(true); expect(tree.some(n => n.type === "MeasurementGuide")).toBe(true);
    h.fixture.reset();
  });
  it("error/filter empty states distinct and true detail photos/links mounted", async () => {
    const h = rwfdLogisticsFixture(); h.window.location.href = "https://example.invalid/dashboard/packages";
    h.setQuery({ data: undefined, isError: true, error: new Error("RAW_SQL_INTERNAL") }); let tree = h.renderPackages();
    expect(h.text(tree)).toContain("暫時無法載入包裹"); expect(h.text(tree)).not.toContain("RAW_SQL_INTERNAL");
    h.setQuery({ data: { data: [], total: 0 }, isError: false }); tree = h.renderPackages(); tree.find(n => n.type === "button" && n.props.children === "待補件").props.onClick(); tree = h.renderPackages(); expect(h.text(tree)).toContain("目前篩選沒有符合的包裹");
    const pkg = { id: 99, userId: 11, status: "RECEIVED", shipmentId: null, productName: "真照片包裹", trackingNumber: "T99", createdAt: "2026-01-01T00:00:00Z", quantity: 1, productUrl: "https://example.invalid/product", productImages: [uri("p")] };
    h.setQuery({ data: { data: [pkg], total: 1 } }); h.setDetail(pkg); tree = h.renderPackages();
    const view = tree.find(n => n.type === "button" && n.props["aria-label"]?.includes("查看")); expect(view).toBeDefined(); view.props.onClick(); tree = h.renderPackages();
    expect(tree.some(n => n.type === "PackagePhotoGroups" && n.props.item.id === 99)).toBe(true);
    expect(tree.some(n => n.type === "a" && n.props.href === pkg.productUrl)).toBe(true);
    h.fixture.reset();
    const wizard = () => h.fixture.render(React.createElement(h.shipments.CreateShipmentWizard as React.ComponentType<{ onClose: () => void }>, { onClose: vi.fn() }));
    wizard(); for (let i = 0; i < 20; i++) await Promise.resolve(); const detailTree = wizard();
    expect(detailTree.some(n => n.type === "PackagePhotoGroups" && n.props.item.id === 99)).toBe(true);
    expect(detailTree.some(n => n.type === "a" && n.props.href === pkg.productUrl)).toBe(true);
    h.fixture.reset();
  });
  it("V398 pending payment and V397 receipt gate preserved", () => {
    const h = rwfdLogisticsFixture();
    const pending = { mode: "sea_express", settlementVersion: 398, measurementStatus: "packing_required", requiresFinalPackingMeasurement: true, finalTotal: null, seaSettlementContext: { sources: [] } };
    expect(packing.readPackingSnapshot(pending)?.pending).toBe(true);
    const tree = h.renderDetail(shipmentDetail({ breakdownJson: pending, totalCost: 999, customerFeeSummary: customerFeeSummary({ phase: "recorded", total: 999 }) }));
    const proof = tree.find(n => n.type === "ShipmentProofPanel"); expect(proof.props.packingPending).toBe(true);
    expect(h.text(tree)).toContain("費用待確認"); expect(h.text(tree)).not.toContain("LOCAL_BANK_ACCOUNT"); expect(h.text(tree)).not.toContain("NT$ 999");
    const completion = tree.find(n => n.type === "MemberShipmentCompletion"); expect(completion.props).toMatchObject({ shipmentId: 398, shipmentNo: "S398", status: "PENDING_PAYMENT" });
    h.fixture.reset();
    const historical = h.renderDetail(shipmentDetail({ totalCost: 999 })); expect(historical.find(n => n.type === "ShipmentProofPanel").props.packingPending).toBe(false); expect(h.text(historical)).toContain("999");
    h.fixture.reset();
  });
  it("existing full PDF multi-page and print remain unchanged", async () => {
    const h = rwfdLogisticsFixture(); const pages: any[] = []; const saved: string[] = []; const addImage = vi.fn(); const canvas = vi.fn(async () => ({ width: 1000, height: 5000, toDataURL: () => "data:image/png;base64,LOCAL" }));
    const detail = shipmentDetail({ totalCost: 999 }); const summary = h.components.feeSummaryForShipment(detail, false); const meta = h.components.shipmentFeeDocument("S398"); let current = true;
    const deps: any = { current: () => current, busy: { current: false }, pdfContentRef: { current: {} }, setPdfGenerating: vi.fn(), setExportedAt: vi.fn(), requestAnimationFrame: (fn: any) => fn(), html2canvas: canvas, jsPDF: class { addPage() { pages.push("page"); } addImage = addImage; save(name: string) { saved.push(name); } }, detail, toast: { success: vi.fn(), error: vi.fn() } };
    deps.preparePdfCanvasClone = preparePdfCanvasClone;
    const pdf = rwfdExpression("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx", "handleDownloadFeePdf", deps);
    await pdf(); expect(canvas).toHaveBeenCalledOnce(); expect(pages).toHaveLength(3); expect(addImage).toHaveBeenCalledTimes(4); expect(saved).toEqual(["S398-費用明細.pdf"]);
    expect(addImage.mock.calls.map(c => c[3])).toEqual([10, -267, -544, -821]);
    current = false; await pdf(); expect(saved).toHaveLength(1);
    current = true; canvas.mockImplementationOnce(async () => { current = false; return { width: 1000, height: 5000, toDataURL: () => "data:image/png;base64,LOCAL" }; }); await pdf(); expect(saved).toHaveLength(1);
    current = true; const writes: string[] = []; const win = { document: { write: (html: string) => writes.push(html), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() }; let scheduled: any;
    const print = rwfdExpression("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx", "handlePrintPdf", { current: () => current, window: { open: () => win }, toast: deps.toast, summary, meta, wsFeeHtml: h.components.wsFeeHtml, setTimeout: (fn: any) => { scheduled = fn; } });
    print(); expect(writes[0]).toContain("999"); expect(writes[0]).toContain("S398"); expect(writes[0]).not.toMatch(/快照|伺服器|版本/); scheduled(); expect(win.print).toHaveBeenCalledOnce();
    print(); current = false; scheduled(); expect(win.close).toHaveBeenCalledOnce(); expect(win.print).toHaveBeenCalledOnce(); h.fixture.reset();
  });
});
function shipmentDetail(overrides: any = {}) { return { id: 398, userId: 11, shipmentNo: "S398", status: "PENDING_PAYMENT", revision: 1, recipientName: "離線收件人", phone: "0900000000", shippingAddress: "100 台北市完整地址5樓", createdAt: "2026-01-01T00:00:00Z", paymentMethod: "TRANSFER", breakdownJson: {}, packages: [], bankInfo: { account: "LOCAL_BANK_ACCOUNT" }, ...overrides }; }
