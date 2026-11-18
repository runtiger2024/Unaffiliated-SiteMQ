import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createRWFSourceFixture as createSourceFixture } from "./RWF-test-helper";
const h = vi.hoisted(() => ({ fixture: null as any, account: { id: 11, openId: "fixture-a" } as any, authOptions: null as any }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(), useState: (value: unknown) => h.fixture.useState(value), useRef: (value: unknown) => h.fixture.useRef(value), useEffect: (fn: any, deps: any) => h.fixture.useEffect(fn, deps), useSyncExternalStore: (subscribe: any, snapshot: any) => h.fixture.useSyncExternalStore(subscribe, snapshot) }));
vi.mock("../client/src/lib/trpc", () => ({ trpc: { auth: { me: { useQuery: (_input: unknown, options: unknown) => { h.authOptions = options; return { data: h.account }; } } } } }));
// JSX source fixtures do not simulate the DOM: inspect actual Radix keyboard/focus contracts below.
vi.mock("../client/src/components/ui/dialog", () => ({ Dialog: "Dialog", DialogClose: "DialogClose", DialogContent: "DialogContent", DialogDescription: "DialogDescription", DialogTitle: "DialogTitle", DialogTrigger: "DialogTrigger" }));
import { PackagePhoto, PackagePhotoGroups } from "../client/src/components/PackagePhoto";
import { packagePhotoCandidates, photoCandidates, warehousePhotoCandidates } from "../client/src/lib/packagePhotoDisplay";
import { BRAND_ASSETS } from "../shared/brandVisuals";
const rows = packagePhotoCandidates({ productImages: ["https://example.invalid/p1", "https://example.invalid/p2"], warehouseImages: ["https://example.invalid/original"], warehouseThumbnails: ["https://example.invalid/thumb"] });
let props: any;
const render = (): any[] => h.fixture.render(<PackagePhoto {...props} />);
const node = (tree: any[], type: string) => tree.find(n => n.type === type);
function open(): { tree: any[]; stopPropagation: ReturnType<typeof vi.fn> } { let tree = render(); const stopPropagation = vi.fn(); node(tree, "button").props.onClick({ stopPropagation }); node(tree, "Dialog").props.onOpenChange(true); tree = render(); return { tree, stopPropagation }; }
const zoom = (tree: any[]) => tree.find(n => n.type === "img" && n.props.className.includes("object-contain") && n.props.onLoad);
beforeEach(() => { h.fixture = createSourceFixture(); h.account = { id: 11, openId: "fixture-a" }; props = { candidates: rows, expandable: true }; });

describe("V400 web package photo lightbox (offline source fixtures)", () => {
  it("the list enables expandable only on actual package photos", () => {
    const source = readFileSync(new URL("../client/src/pages/dashboard/Packages.tsx", import.meta.url), "utf8");
    expect(source).toMatch(/<PackagePhoto\s+candidates=\{packagePhotoCandidates\(pkg\)\}\s+expandable\s*\/>/);
    expect(source).toContain('<PackagePhoto candidates={[]} className="w-48 mx-auto" />');
  });
  it("list click opens actual contain source without anchor navigation or selection bubbling", () => {
    const { tree, stopPropagation } = open(); expect(stopPropagation).toHaveBeenCalledOnce();
    expect(zoom(tree).props.src).toBe(rows[0].uri); expect(zoom(tree).props.className).toContain("object-contain");
    expect(tree.some(n => n.type === "a")).toBe(false); expect(node(tree, "DialogContent")).toBeDefined();
    expect(h.authOptions).toEqual({ enabled: false });
  });
  it("shows loader then full image on successful load", () => {
    let { tree } = open(); expect(tree.some(n => n.props.role === "status")).toBe(true); zoom(tree).props.onLoad();
    tree = render(); expect(tree.some(n => n.props.role === "status")).toBe(false); expect(zoom(tree).props.className).not.toContain("opacity-0");
  });
  it("failure retains close and retries exactly the same file, never another kind", () => {
    let { tree } = open(); zoom(tree).props.onError(); tree = render(); expect(tree.some(n => n.props.role === "alert")).toBe(true);
    expect(zoom(tree)).toBeUndefined(); const close = tree.find(n => n.props["aria-label"] === "關閉照片返回包裹"); expect(close).toBeDefined();
    tree.find(n => n.type === "button" && n.props.children === "重新載入照片").props.onClick(); tree = render();
    expect(zoom(tree).props.src).toBe(rows[0].uri); expect(tree.some(n => n.props.role === "status")).toBe(true);
  });
  it("close/unmount then reopen resets a prior error", () => {
    let { tree } = open(); zoom(tree).props.onError(); node(render(), "Dialog").props.onOpenChange(false);
    expect(node(render(), "DialogContent")).toBeUndefined(); tree = open().tree; expect(zoom(tree).props.src).toBe(rows[0].uri);
  });
  it("native button keyboard activation and pointer/keyboard propagation isolation", () => {
    const tree = render(); const button = node(tree, "button"); expect(button.props.type).toBe("button");
    expect(button.props.className).toContain("focus-visible:ring-2"); const stopPropagation = vi.fn();
    button.props.onKeyDown({ key: "Enter", stopPropagation }); button.props.onKeyDown({ key: " ", stopPropagation }); button.props.onPointerDown({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(3); expect(node(tree, "DialogTrigger").props.asChild).toBe(true);
  });
  it("portal backdrop click/key cannot select a card and pointer tracking remains intact for one-click dismissal", () => {
    const tree = open().tree; const stopPropagation = vi.fn(); const figure = node(tree, "figure");
    figure.props.onClick({ stopPropagation }); figure.props.onKeyDown({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(2); expect(figure.props.onPointerDown).toBeUndefined();
    expect(node(tree, "DialogContent").props.onPointerDown).toBeUndefined();
  });
  it("retains real Radix modal Tab loop, focus return, Escape and outside dismissal contracts", () => {
    const require = createRequire(import.meta.url); const dialog = readFileSync(require.resolve("@radix-ui/react-dialog"), "utf8");
    const radixRequire = createRequire(require.resolve("@radix-ui/react-dialog"));
    const dismiss = readFileSync(radixRequire.resolve("@radix-ui/react-dismissable-layer"), "utf8");
    expect(dialog).toContain("trapFocus: context.open"); expect(dialog).toContain("loop: true"); expect(dialog).toContain("context.triggerRef.current?.focus()");
    expect(dismiss).toContain("onEscapeKeyDown"); expect(dismiss).toContain("onPointerDownOutside"); expect(dialog).toContain("onDismiss: () => context.onOpenChange(false)");
    const tree = open().tree; const stopPropagation = vi.fn(); node(tree, "DialogContent").props.onEscapeKeyDown({ stopPropagation }); expect(stopPropagation).toHaveBeenCalledOnce();
    expect(node(tree, "DialogContent").props.onCloseAutoFocus).toBeUndefined(); expect(node(tree, "DialogContent").props.onInteractOutside).toBeUndefined();
  });
  it("all failed candidates preserve illustration and disable lightbox without removing fallback cases", () => {
    for (const row of rows) { const tree = render(); expect(node(tree, "img").props.src).toBe(row.uri); node(tree, "img").props.onError(); }
    let tree = render(); expect(node(tree, "img").props.src).toBe(BRAND_ASSETS.emptyParcel); expect(tree.find(n => n.type === "button" && n.props["aria-label"]?.startsWith("放大"))).toBeUndefined();
    node(tree, "img").props.onError(); tree = render(); expect(node(tree, "img")).toBeUndefined(); expect(node(tree, "figcaption").props.children).toBe("照片暫時無法載入");
  });
  it("empty and explicitly nonexpandable photos never offer a click target", () => {
    props.candidates = []; expect(node(render(), "button")).toBeUndefined(); props.candidates = rows; props.expandable = false; expect(node(render(), "button")).toBeUndefined();
  });
  it("warehouse original precedes unpaired thumbnail and thumbnail source/caption stay explicit", () => {
    props.candidates = warehousePhotoCandidates({ warehouseImages: ["https://example.invalid/original"], warehouseThumbnails: ["https://example.invalid/thumb"] });
    let tree = open().tree; expect(zoom(tree).props.src).toBe(props.candidates[0].uri); node(tree, "Dialog").props.onOpenChange(false); node(render(), "img").props.onError();
    tree = open().tree; expect(zoom(tree).props.src).toBe("https://example.invalid/thumb"); expect(node(tree, "DialogTitle").props.children).toBe("倉庫入庫縮圖"); expect(node(tree, "DialogDescription").props.children).toContain("入庫縮圖");
  });
  it("product and warehouse groups never share candidate classification", () => {
    const item = { productImages: ["https://example.invalid/p"], warehouseImages: ["https://example.invalid/w"], warehouseThumbnails: ["https://example.invalid/t"] };
    const tree = h.fixture.render(<PackagePhotoGroups item={item} />); expect(tree.filter((n: any) => n.type === "section").map((n: any) => n.props["aria-label"])).toEqual(["商品照片", "倉庫入庫照片"]);
    expect(tree.filter((n: any) => n.type === "figcaption").map((n: any) => n.props.children)).toEqual(["商品照片", "倉庫入庫照片", "倉庫入庫縮圖"]);
  });
  it("candidate, kind, caption, order, and expandable changes immediately close old image", () => {
    for (const next of [photoCandidates(["https://example.invalid/new"], "product"), [{ ...rows[0], kind: "warehouse", caption: "倉庫入庫照片" }], [{ ...rows[0], caption: "不同說明" }], [...rows].reverse()]) {
      open(); props.candidates = next; expect(node(render(), "DialogContent")).toBeUndefined();
    }
    open(); props.expandable = false; expect(node(render(), "DialogContent")).toBeUndefined();
  });
  it("account change or logout closes even identical URL; return cannot resurrect zoom or errors", () => {
    open(); h.account = { id: 22, openId: "fixture-b" }; expect(node(render(), "DialogContent")).toBeUndefined();
    let tree = open().tree; zoom(tree).props.onError(); h.account = null; expect(node(render(), "DialogContent")).toBeUndefined();
    h.account = { id: 11, openId: "fixture-a" }; tree = open().tree; expect(zoom(tree).props.src).toBe(rows[0].uri);
  });
  it("candidate reset clears failures and group identity change clears surviving photo zoom", () => {
    node(render(), "img").props.onError(); props.candidates = photoCandidates(["https://example.invalid/reset"], "product"); expect(node(render(), "img").props.src).toBe("https://example.invalid/reset");
    const item: any = { id: 1, productImages: ["https://example.invalid/same"] }; const groupRender = () => h.fixture.render(<PackagePhotoGroups item={item} />);
    node(groupRender(), "Dialog").props.onOpenChange(true); expect(node(groupRender(), "DialogContent")).toBeDefined(); item.id = 2; expect(node(groupRender(), "DialogContent")).toBeUndefined();
  });
});
