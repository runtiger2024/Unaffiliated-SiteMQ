import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ values: [] as any[], cursor: 0 }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: (initial: any) => { const i = h.cursor++; if (!(i in h.values)) h.values[i] = initial; return [h.values[i], (next: any) => { h.values[i] = typeof next === "function" ? next(h.values[i]) : next; }]; } }));
import { PackagePhoto } from "../client/src/components/PackagePhoto";
import { BRAND_ASSETS } from "../shared/brandVisuals";
import { packagePhotoCandidates } from "../client/src/lib/packagePhotoDisplay";
const candidates = packagePhotoCandidates({ productImages: ["https://example.invalid/p1", "https://example.invalid/p2"], warehouseImages: ["https://example.invalid/w"], warehouseThumbnails: ["https://example.invalid/t"] });
function nodes(node: any): any[] { if (Array.isArray(node)) return node.flatMap(nodes); if (!React.isValidElement(node)) return []; const element = node as any; return [element, ...nodes(element.props.children)]; }
const render = (rows = candidates) => { h.cursor = 0; return nodes(PackagePhoto({ candidates: rows, expandable: true })); };
beforeEach(() => { h.values = []; h.cursor = 0; });
describe("V399 logistics web real photo onError", () => {
  it("successive broken photos advance p1,p2,original,thumbnail then explicit illustration", () => {
    for (const candidate of candidates) { const tree = render(); expect(tree.find(n => n.type === "img").props.src).toBe(candidate.uri); expect(tree.find(n => n.type === "a").props.href).toBe(candidate.uri); tree.find(n => n.type === "img").props.onError(); }
    const tree = render(); expect(tree.find(n => n.type === "img").props.src).toBe(BRAND_ASSETS.emptyParcel); expect(tree.find(n => n.type === "a")).toBeUndefined(); expect(tree.find(n => n.type === "figcaption").props.children).toBe("照片暫時無法載入");
    tree.find(n => n.type === "img").props.onError(); expect(render().find(n => n.type === "img")).toBeUndefined();
  });
  it("a different parcel resets candidates and opening a photo stops selection propagation", () => { let tree = render(); tree.find(n => n.type === "img").props.onError(); const other = packagePhotoCandidates({ productImages: ["https://example.invalid/other"] }); tree = render(other); expect(tree.find(n => n.type === "img").props.src).toBe(other[0].uri); const stopPropagation = vi.fn(); tree.find(n => n.type === "a").props.onClick({ stopPropagation }); expect(stopPropagation).toHaveBeenCalledOnce(); });
});
