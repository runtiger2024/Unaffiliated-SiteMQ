import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";
import { FeatureDecoration, FeatureHero, STARBOSS_ARTWORK } from "../client/src/components/brand/FeatureArtwork";
import type { FeatureArtworkName } from "../client/src/components/brand/FeatureArtwork";

const css = postcss.parse(readFileSync(new URL("../client/src/components/brand/FeatureArtwork.css", import.meta.url), "utf8"));
function declarations(selector: string, media?: string) {
  const values: Record<string, string> = {};
  css.walkRules(selector, rule => {
    const parent = rule.parent;
    const scope = parent?.type === "atrule" && parent.name === "media" ? parent.params : undefined;
    if (scope !== media) return;
    rule.walkDecls(decl => { values[decl.prop] = decl.value; });
  });
  return values;
}

describe("Web artwork bounded display contract (not a browser layout test)", () => {
  it("existing invitation source is 1024 square but SSR reserves only 112 square", () => {
    // Read only the original PNG header; no image download, screenshot or new asset.
    const source = readFileSync(new URL("../../assets/provided/core/invite_friends_mascot.png", import.meta.url));
    expect(source.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
    expect(source.toString("ascii", 12, 16)).toBe("IHDR");
    expect([source.readUInt32BE(16), source.readUInt32BE(20)]).toEqual([1024, 1024]);
    const html = renderToStaticMarkup(React.createElement(FeatureDecoration, { name: "inviteBanner" }));
    const img = html.match(/<img\b[^>]*>/)?.[0];
    expect(img).toContain(`src="${STARBOSS_ARTWORK.invite}"`);
    expect(img).toContain('width="112"');
    expect(img).toContain('height="112"');
    expect(img).toContain('alt=""');
    expect(html).toContain('aria-hidden="true"');
    expect(img).not.toMatch(/(?:width|height)="1024"/);
  });

  it.each(Object.keys(STARBOSS_ARTWORK))("%s keeps both HTML dimensions independently of CSS", name => {
    const html = renderToStaticMarkup(React.createElement(FeatureDecoration, { name: name as FeatureArtworkName }));
    const img = html.match(/<img\b[^>]*>/)?.[0];
    expect(img).toContain('width="112"');
    expect(img).toContain('height="112"');
  });

  it("frame has explicit two-axis sizing, no flex growth or stretching, and image contains rather than crops", () => {
    expect(declarations(".feature-decoration")).toMatchObject({
      "--feature-art-size": "112px", flex: "0 0 var(--feature-art-size)",
      width: "var(--feature-art-size)", height: "var(--feature-art-size)",
      "max-width": "100%", "min-width": "0", "align-self": "center",
    });
    expect(declarations(".feature-decoration img")).toMatchObject({
      display: "block", width: "100%", height: "100%", "max-width": "100%", "object-fit": "contain",
    });
    expect(declarations(".feature-hero--admin .feature-decoration")["--feature-art-size"]).toBe("72px");
    expect(declarations(".feature-page .feature-empty .feature-decoration")["--feature-art-size"]).toBe("88px");
    expect(declarations(".invitation-card-top .feature-decoration")["--feature-art-size"]).toBe("100px");
  });

  it("invitation title can wrap or move the fixed art to a new line without constraining code/actions", () => {
    expect(declarations(".invitation-card-top")["flex-wrap"]).toBe("wrap");
    expect(declarations(".invitation-card-top > :first-child")).toMatchObject({
      flex: "1 1 160px", "min-width": "0", "overflow-wrap": "anywhere",
    });
    expect(declarations(".invitation-code")["overflow-wrap"]).toBe("anywhere");
    expect(declarations(".invitation-actions")["grid-template-columns"]).toBe("repeat(2, minmax(0, 1fr))");
    expect(declarations(".starboss-workspace.feature-page :is(button, [role='button'], a)")).toMatchObject({
      "max-width": "100%", "white-space": "normal", height: "auto", "min-height": "44px",
    });
  });

  it.each([360, 390, 430])("%ipx uses phone single-column actions and bounded responsive hero art", viewport => {
    // CSS contract only: exact media declarations are checked, not synthetic browser geometry.
    expect(viewport).toBeLessThanOrEqual(767);
    expect(declarations(".starboss-workspace .invitation-actions", "(max-width: 767px)")["grid-template-columns"]).toBe("minmax(0, 1fr)");
    const scope = viewport <= 420 ? "(max-width: 420px)" : "(max-width: 767px)";
    expect(declarations(".starboss-workspace .feature-hero > .feature-decoration", scope)["--feature-art-size"])
      .toBe(viewport <= 420 ? "64px" : "80px");
    expect(declarations(".invitation-card-top .feature-decoration")["--feature-art-size"]).toBe("100px");
  });

  it("live long title and action remain real independent SSR children, not embedded in art", () => {
    const title = "大字模式下仍可自然換行的邀請標題";
    const html = renderToStaticMarkup(React.createElement(FeatureHero, { title, artwork: "invite" }, React.createElement("button", null, "複製會員編號")));
    expect(html).toContain(`<h1>${title}</h1>`);
    expect(html).toContain("<button>複製會員編號</button>");
    expect(html.indexOf("</button>")).toBeLessThan(html.indexOf('class="feature-decoration"'));
  });
});
