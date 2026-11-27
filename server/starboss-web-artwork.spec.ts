import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { FeatureDecoration, FeatureHero, FeatureEmpty, STARBOSS_ARTWORK } from "../client/src/components/brand/FeatureArtwork";
import { ReadNotice, RewardSummary, SubscriptionHeader } from "../client/src/components/agentSubscription/Presentation";
import type { FeatureArtworkName } from "../client/src/components/brand/FeatureArtwork";
function markup(component: React.ReactElement) { return renderToStaticMarkup(component); }
describe("batch01 new decorative assets and live reusable UI", () => {
  it.each(Object.entries(STARBOSS_ARTWORK))("%s uses exact approved transparent source without mockup data", (name, path) => {
    const html = markup(React.createElement(FeatureDecoration, { name: name as FeatureArtworkName }));
    expect(html).toContain(`src="${path}"`); expect(html).toContain('alt=""'); expect(html).toContain('aria-hidden="true"');
    expect(html).not.toMatch(/<button|<input|<svg|DEMO|NT\$|QR|mockup/);
  });
  it("live title/status/action are actual DOM children independent of art", () => {
    const html = markup(React.createElement(FeatureHero, { title: "合成頁名", description: "資格待確認", artwork: "invite" }, React.createElement("button", { disabled: true }, "原操作")));
    expect(html).toContain("<h1>合成頁名</h1>"); expect(html).toContain("<p>資格待確認</p>"); expect(html).toContain('<button disabled="">原操作</button>');
  });
  it("empty state and admin copy never imply successful review", () => {
    const html = markup(React.createElement(FeatureEmpty, { artwork: "triptych", children: React.createElement("p", null, "沒有案件") }));
    expect(html).toContain("private_review_triptych_ff24a294.webp"); expect(html).toContain("沒有案件"); expect(html).not.toContain("已核准");
    expect(markup(React.createElement(SubscriptionHeader, { admin: true, redesigned: true }))).toContain("人工核對工作台");
  });
  it("notices safely contain real actions without nested p hydration errors", () => {
    const html = markup(React.createElement(ReadNotice, { children: React.createElement("button", null, "查原收據") }));
    expect(html).toContain('role="status"'); expect(html).toContain("<button>查原收據</button>"); expect(html).not.toMatch(/<p(?:\s|>)/);
  });
  it("unknown compact summary keeps three unknown values and an accessible rule accordion", () => {
    const html = markup(React.createElement(RewardSummary, { status: null, compact: true }));
    expect(html.match(/待確認<\/dd>/g)).toHaveLength(3); expect(html).not.toContain(">0 點<");
    expect(html).toContain("<details>"); expect(html).toContain("完整來源、資格與到期規則");
    expect(html).toContain("到期保點"); expect(html).toContain("運費折抵上限 20%");
  });
  it("CSS contract supports phone stacking, 44px controls, safe-area and visible focus", () => {
    const css = readFileSync(new URL("../client/src/components/brand/FeatureArtwork.css", import.meta.url), "utf8");
    expect(css).toContain("min-height: 44px"); expect(css).toContain("min-width: 44px"); expect(css).toContain("white-space: normal");
    expect(css).toContain("env(safe-area-inset-bottom)"); expect(css).toContain(":focus-visible"); expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("grid-template-columns: 1fr"); expect(css).toContain("overflow-wrap: anywhere"); expect(css).not.toContain("object-fit: cover");
  });
});
