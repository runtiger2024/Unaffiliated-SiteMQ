import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { pdfCanvasSrgb, preparePdfCanvasClone } from "../client/src/lib/pdfCanvasCompat";

// Installed 1.4.1 modules, not a mocked renderer or pdf.save substitute.
const require = createRequire(import.meta.url);
const { parseColor, asString } = require("html2canvas/dist/lib/css/types/color.js");
const { Parser } = require("html2canvas/dist/lib/css/syntax/parser.js");
const { boxShadow } = require("html2canvas/dist/lib/css/property-descriptors/box-shadow.js");
const { textShadow } = require("html2canvas/dist/lib/css/property-descriptors/text-shadow.js");
const { backgroundImage } = require("html2canvas/dist/lib/css/property-descriptors/background-image.js");
const rendererContext = {};
const parse = (value: string) => asString(parseColor(rendererContext, value));
const tokens = (value: string) => Parser.parseValues(value);
const modern = /\b(?:oklch|oklab|lch|lab|color|color-mix|hwb|light-dark)\(/i;
const stylesheet = readFileSync(new URL("../client/src/index.css", import.meta.url), "utf8");
const shippedColors = [...new Set(stylesheet.match(/oklch\([^)]*\)/g) ?? [])];

function cloneFixture(values: Record<string, string> = {}) {
  type Node = { ownerDocument: Document; style: { setProperty: ReturnType<typeof vi.fn> }; values: Record<string, string>; querySelectorAll: () => Node[]; textContent: string };
  const doc = {} as Document;
  const node = (colors: Record<string, string> = {}): Node => ({ ownerDocument: doc, style: { setProperty: vi.fn() }, values: colors, querySelectorAll: () => [], textContent: "手續費 20／本單費用 470／報價日期：未提供／核對狀態：待確認／文件產生日期" });
  const html = node({ "background-color": "oklch(0.978 0.006 260)" });
  const body = node({ "background-color": "oklch(0.225 0.022 263)" });
  const root = node(values), child = node({ "border-top-color": "oklch(0.9 0.012 262)" }), sibling = node({ color: "oklch(0.5 0 0)" });
  root.querySelectorAll = () => [child];
  const getComputedStyle = vi.fn((element: Node) => ({ getPropertyValue: (property: string) => element.values[property] ?? "" }));
  const createElement = vi.fn(() => { throw new Error("Unexpected native color fallback"); });
  Object.assign(doc, { documentElement: html, body, defaultView: { getComputedStyle }, createElement });
  return { doc, html, body, root, child, sibling, getComputedStyle, createElement, apply: () => preparePdfCanvasClone(doc, root as unknown as HTMLElement) };
}

describe("PDF clone sRGB conversion with installed html2canvas 1.4.1", () => {
  it("reproduces the three recorded failures before converting them", () => {
    for (const color of ["oklch(0.978 0.006 260)", "oklch(0.225 0.022 263)", "oklch(0.9 0.012 262)"]) {
      expect(() => parse(color)).toThrow('unsupported color function "oklch"');
      const converted = pdfCanvasSrgb(color);
      expect(converted).not.toMatch(modern);
      expect(parse(converted)).toMatch(/^rgb/);
      expect(parse(converted)).not.toBe("rgba(0,0,0,0)");
    }
  });
  it("converts every shipped OKLCH theme token for the actual renderer", () => {
    expect(shippedColors.length).toBeGreaterThan(10);
    for (const value of shippedColors) expect(() => parse(pdfCanvasSrgb(value))).not.toThrow();
  });
  it.each([
    ["oklch(1 0 0)", "rgb(255,255,255)"],
    ["oklab(0 0 0)", "rgb(0,0,0)"],
    ["oklch(0.6279553606 0.2576833077 29.233885)", "rgb(255,0,0)"],
    ["oklab(0.6279553606 0.2248630611 0.1258462985)", "rgb(255,0,0)"],
    ["oklch(100% 0% 0turn / 50%)", "rgba(255,255,255,0.5019607843137255)"],
    ["oklch(1 0 none / 0)", "rgba(255,255,255,0)"],
  ])("preserves reference sRGB channels/alpha: %s", (value, expected) => {
    expect(parse(pdfCanvasSrgb(value))).toBe(expected);
  });
  it("keeps legacy colors and URL payloads intact", () => {
    for (const value of ["#0f172a", "rgb(15, 23, 42)", "rgba(2, 3, 4, 0.5)", "transparent", 'url("data:image/svg+xml,oklch(1 0 0)")']) expect(pdfCanvasSrgb(value)).toBe(value);
  });
  it("converts multiple shadow colors and gradient stops, including nested native color-mix", () => {
    const shadow = "0px 2px 4px oklch(0.225 0.022 263 / 25%), inset 0px 0px 1px oklch(0.9 0.012 262)";
    expect(() => boxShadow.parse(rendererContext, tokens(shadow))).toThrow(/oklch/);
    expect(boxShadow.parse(rendererContext, tokens(pdfCanvasSrgb(shadow)))).toHaveLength(2);
    expect(textShadow.parse(rendererContext, tokens(pdfCanvasSrgb("oklch(0.5 0 0) 0px 1px 2px")))).toHaveLength(1);
    const native = vi.fn(() => "rgba(120, 130, 140, 0.5)");
    const gradient = "linear-gradient(90deg in oklab, oklch(0.5 0.02 260) 0%, color-mix(in oklab, oklch(0.5 0 0), color(display-p3 1 0 0)) 100%), radial-gradient(in oklch, oklch(1 0 0), oklch(0 0 0))";
    const converted = pdfCanvasSrgb(gradient, native);
    expect(converted).not.toMatch(modern);
    expect(converted).not.toMatch(/in okl/);
    expect(native).toHaveBeenCalledWith("color-mix(in oklab, oklch(0.5 0 0), color(display-p3 1 0 0))");
    const parsed = backgroundImage.parse(rendererContext, tokens(converted));
    expect(parsed).toHaveLength(2);
    expect(parsed[0].stops).toHaveLength(2);
    expect(parsed[1].stops).toHaveLength(2);
  });
  it("fails closed on an unresolvable modern color instead of silently erasing it", () => {
    expect(() => pdfCanvasSrgb("oklch(from red l c h)")).toThrow(/Unable to convert/);
    expect(() => pdfCanvasSrgb("color(display-p3 1 0 0)", () => "color(display-p3 1 0 0)")).toThrow(/Unable to convert/);
    expect(() => pdfCanvasSrgb("oklch(1 0 0")).toThrow(/Unbalanced/);
  });
});

describe("actual preparePdfCanvasClone scope and renderer properties (offline DOM contract)", () => {
  it("covers cloned html/body plus export root/descendants, never unrelated siblings or text", () => {
    const properties = ["color", "background-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color", "outline-color", "text-decoration-color", "-webkit-text-stroke-color"];
    const fixture = cloneFixture(Object.fromEntries(properties.map(property => [property, "oklch(0.9 0.012 262)"])));
    const text = fixture.root.textContent;
    fixture.apply();
    for (const node of [fixture.html, fixture.body, fixture.root, fixture.child]) {
      expect(node.style.setProperty).toHaveBeenCalled();
      for (const [, value, priority] of node.style.setProperty.mock.calls) { expect(() => parse(value)).not.toThrow(); expect(priority).toBe("important"); }
    }
    expect(fixture.root.style.setProperty.mock.calls.map(call => call[0])).toEqual(properties);
    expect(fixture.sibling.style.setProperty).not.toHaveBeenCalled();
    expect(fixture.getComputedStyle).toHaveBeenCalledTimes(4);
    expect(fixture.createElement).not.toHaveBeenCalled();
    expect(fixture.root.textContent).toBe(text);
  });
  it("snapshots inherited/currentColor values before making any cloned style mutation", () => {
    const fixture = cloneFixture({ color: "oklch(0.225 0.022 263)" });
    fixture.getComputedStyle.mockImplementation((element) => {
      for (const node of [fixture.html, fixture.body, fixture.root, fixture.child]) expect(node.style.setProperty).not.toHaveBeenCalled();
      return { getPropertyValue: (property: string) => element.values[property] ?? "" };
    });
    fixture.apply();
    expect(fixture.root.style.setProperty).toHaveBeenCalledOnce();
  });
  it("converts native Lab/P3/color-mix using only a detached cloned-document sRGB canvas", () => {
    const fixture = cloneFixture({ "outline-color": "color(display-p3 1 0 0)" });
    let fillStyle = "#000000";
    const context = { get fillStyle() { return fillStyle; }, set fillStyle(value: string) { fillStyle = value; }, clearRect: vi.fn(), fillRect: vi.fn(), getImageData: vi.fn(() => ({ data: new Uint8ClampedArray([255, 0, 0, 128]) })) };
    const getContext = vi.fn(() => context);
    Object.assign(fixture.doc, { createElement: vi.fn(() => ({ getContext })) });
    fixture.apply();
    expect(fixture.doc.createElement).toHaveBeenCalledWith("canvas");
    expect(getContext).toHaveBeenCalledWith("2d", { colorSpace: "srgb", willReadFrequently: true });
    const call = fixture.root.style.setProperty.mock.calls[0];
    expect(call[0]).toBe("outline-color");
    expect(parse(call[1])).toBe("rgba(255,0,0,0.5019607843137255)");
  });
  it("converts composite properties too, with true renderer parsers accepting the result", () => {
    const fixture = cloneFixture({ "box-shadow": "0px 1px 2px oklch(0.5 0 0)", "text-shadow": "0px 1px 2px oklch(0.5 0 0)", "background-image": "linear-gradient(oklch(1 0 0), oklch(0 0 0))", "list-style-image": "linear-gradient(oklch(1 0 0), oklch(0 0 0))" });
    fixture.apply();
    const output = Object.fromEntries(fixture.root.style.setProperty.mock.calls.map(([property, value]) => [property, value]));
    expect(boxShadow.parse(rendererContext, tokens(output["box-shadow"]))).toHaveLength(1);
    expect(textShadow.parse(rendererContext, tokens(output["text-shadow"]))).toHaveLength(1);
    expect(backgroundImage.parse(rendererContext, tokens(output["background-image"]))).toHaveLength(1);
    expect(backgroundImage.parse(rendererContext, tokens(output["list-style-image"]))).toHaveLength(1);
  });
  it("rejects the live document and foreign roots before making any writes", () => {
    const fixture = cloneFixture();
    vi.stubGlobal("document", fixture.doc);
    try { expect(fixture.apply).toThrow(/requires the cloned document/); }
    finally { vi.unstubAllGlobals(); }
    expect(() => preparePdfCanvasClone({} as Document, fixture.root as unknown as HTMLElement)).toThrow(/requires the cloned document/);
    expect(fixture.root.style.setProperty).not.toHaveBeenCalled();
  });
  it("keeps a conversion error atomic and available to the existing PDF failure toast", () => {
    const fixture = cloneFixture({ color: "oklch(from red l c h)" });
    expect(fixture.apply).toThrow();
    for (const node of [fixture.html, fixture.body, fixture.root, fixture.child]) expect(node.style.setProperty).not.toHaveBeenCalled();
  });
  it("wires only html2canvas.onclone and preserves export data/save/pagination/session/failure contracts", () => {
    const source = readFileSync(new URL("../client/src/pages/dashboard/Shipments.tsx", import.meta.url), "utf8");
    const file = ts.createSourceFile("Shipments.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const calls: ts.CallExpression[] = [];
    const visit = (node: ts.Node) => { if (ts.isCallExpression(node) && node.expression.getText(file) === "html2canvas") calls.push(node); ts.forEachChild(node, visit); };
    visit(file);
    expect(calls).toHaveLength(1);
    expect(calls[0].arguments[0].getText(file)).toBe("pdfContentRef.current");
    expect(calls[0].arguments[1].getText(file)).toContain("onclone: preparePdfCanvasClone");
    expect(source).toContain('setExportedAt(new Date())');
    expect(source).toContain('<FeeDocumentMeta meta={meta} exportedAt={exportedAt ?? undefined} /><FeeSummary summary={summary} />');
    expect(source).toContain('if (current()) { pdf.save(`${detail.shipmentNo}-費用明細.pdf`);');
    expect(source).toContain('for (let offset = 0; offset < height; offset += 277) { if (offset) pdf.addPage(); pdf.addImage(image, "PNG", 10, 10 - offset, 190, height); }');
    expect(source).toContain('catch { if (current()) toast.error("PDF 產生失敗，請改用列印明細或稍後再試。"); }');
    expect(source).toContain('alive.current && identity.current === detail.id && isCurrentWebSession(session)');
    expect(source).toContain('}); if (!current()) return;');
  });
});
