import { describe, expect, it, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { packagePhotoCandidates, warehousePhotoCandidates, nextPhotoCandidate, httpProductUrl } from "../client/src/lib/packagePhotoDisplay";
import { shipmentTimelineDisplay, shipmentDisplayLabel, shipmentDisplayIcon } from "../client/src/lib/shipmentTimelineDisplay";
import { PackagePhotoGroups } from "../client/src/components/PackagePhoto";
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
  const packages = readFileSync("client/src/pages/dashboard/Packages.tsx", "utf8");
  const shipments = readFileSync("client/src/pages/dashboard/Shipments.tsx", "utf8");
  it("prealert intent opens original dialog and clears only its param", () => { expect(packages).toContain('url.searchParams.get("prealert") !== "1"'); expect(packages).toContain('url.searchParams.delete("prealert")'); expect(packages).toContain('window.history.replaceState(window.history.state'); expect(packages).toContain('<PrealertSteps />'); expect(packages).toContain('<MeasurementGuide />'); });
  it("error/filter empty states distinct and true detail photos/links mounted", () => { expect(packages).toContain('isError ? ('); expect(packages).toContain('目前篩選沒有符合的包裹'); expect(packages).toContain('<PackagePhotoGroups item={viewPkg} />'); expect(shipments).toContain('<PackagePhotoGroups item={pkg} />'); expect(shipments).toContain('httpProductUrl(pkg.productUrl)'); });
  it("V398 pending payment and V397 receipt gate preserved", () => { expect(shipments).toContain('s.status === "PENDING_PAYMENT" && !readPackingSnapshot(s.breakdownJson)?.pending'); expect(shipments).toContain('!readPackingSnapshot(detail.breakdownJson)?.pending && detail.ecpayInfo'); expect(shipments).toContain('MemberShipmentCompletion key={detail.id}'); expect(shipments).not.toContain('stepNum <='); });
  it("existing full PDF multi-page and print remain unchanged", () => { for (const text of ['const handleDownloadFeePdf = async () =>', 'ref={pdfContentRef}', 'while (renderedHeight < imageHeight)', 'pdf.addPage()', 'pdf.save(`${detail.shipmentNo}-費用明細.pdf`)', 'onClick={handlePrintPdf}', 'packingSnapshotHtml(detail.breakdownJson']) expect(shipments).toContain(text); });
});
