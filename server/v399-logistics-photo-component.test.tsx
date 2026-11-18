import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRWFSourceFixture as createSourceFixture } from "./RWF-test-helper";
const h = vi.hoisted(() => ({ fixture: null as any }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: (initial: unknown) => h.fixture.useState(initial), useRef: (value: unknown) => h.fixture.useRef(value), useEffect: (fn: any, deps: any) => h.fixture.useEffect(fn, deps), useSyncExternalStore: (subscribe: any, snapshot: any) => h.fixture.useSyncExternalStore(subscribe, snapshot) }));
vi.mock("../client/src/lib/trpc", () => ({ trpc: { auth: { me: { useQuery: () => ({ data: { id: 1 } }) } } } }));
vi.mock("../client/src/components/ui/dialog", () => ({ Dialog: "Dialog", DialogClose: "DialogClose", DialogContent: "DialogContent", DialogDescription: "DialogDescription", DialogTitle: "DialogTitle", DialogTrigger: "DialogTrigger" }));
import { PackagePhoto } from "../client/src/components/PackagePhoto";
import { BRAND_ASSETS } from "../shared/brandVisuals";
import { packagePhotoCandidates } from "../client/src/lib/packagePhotoDisplay";
const candidates = packagePhotoCandidates({ productImages: ["https://example.invalid/p1", "https://example.invalid/p2"], warehouseImages: ["https://example.invalid/w"], warehouseThumbnails: ["https://example.invalid/t"] });
const render = (rows = candidates): any[] => h.fixture.render(<PackagePhoto candidates={rows} expandable />);
beforeEach(() => { h.fixture = createSourceFixture(); });
describe("V399 logistics web real photo onError", () => {
  it("successive broken photos advance p1,p2,original,thumbnail then explicit illustration", () => {
    for (const candidate of candidates) { const tree = render(); expect(tree.find(n => n.type === "img").props.src).toBe(candidate.uri); expect(tree.find(n => n.type === "button").props["aria-label"]).toBe(`放大${candidate.caption}`); tree.find(n => n.type === "img").props.onError(); }
    const tree = render(); expect(tree.find(n => n.type === "img").props.src).toBe(BRAND_ASSETS.emptyParcel); expect(tree.find(n => n.type === "button" && n.props["aria-label"]?.startsWith("放大"))).toBeUndefined(); expect(tree.find(n => n.type === "figcaption").props.children).toBe("照片暫時無法載入");
    tree.find(n => n.type === "img").props.onError(); expect(render().find(n => n.type === "img")).toBeUndefined();
  });
  it("a different parcel resets candidates and opening a photo stops selection propagation", () => { let tree = render(); tree.find(n => n.type === "img").props.onError(); const other = packagePhotoCandidates({ productImages: ["https://example.invalid/other"] }); tree = render(other); expect(tree.find(n => n.type === "img").props.src).toBe(other[0].uri); const stopPropagation = vi.fn(); tree.find(n => n.type === "button").props.onClick({ stopPropagation }); expect(stopPropagation).toHaveBeenCalledOnce(); });
});
