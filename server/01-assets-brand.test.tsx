import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BrandArtwork } from "../client/src/components/brand/BrandArtwork";
import { SubscriptionHeader } from "../client/src/components/agentSubscription/Presentation";
import { LeaderboardRows } from "../client/src/components/agentSubscription/RewardsPresentation";
import { BRAND_ASSETS, REWARD_ARTWORK } from "../shared/brandVisuals";
import type { LeaderboardDTO } from "../shared/agentRewards";
import { readFileSync } from "node:fs";
const board = { state: "READY", startAt: 1735660800000, endAt: 1738339200000, myRank: null, rows: [
  { agentKey: "synthetic-a", rank: 1, nickname: "合成並列甲", netEarnedPointQty: 7654 },
  { agentKey: "synthetic-b", rank: 1, nickname: "合成並列乙", netEarnedPointQty: 7654 },
  { agentKey: "synthetic-c", rank: 4, nickname: "合成第四名", netEarnedPointQty: 1234 },
] } as unknown as LeaderboardDTO;
describe("01 assets approved registry and live product JSX (synthetic, not remote/device)", () => {
  it.each(Object.keys(REWARD_ARTWORK) as (keyof typeof REWARD_ARTWORK)[])("approved %s uses exact uploaded path and whole canvas", name => {
    const html = renderToStaticMarkup(<BrandArtwork name={name} />);
    expect(BRAND_ASSETS[name]).toMatch(/^\/manus-storage\/[a-z0-9_]+\.png$/);
    expect(html).toContain(`src="${BRAND_ASSETS[name]}"`);
    expect(html).toContain('alt=""'); expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("object-fit:contain"); expect(html).toContain("padding:8px");
    expect(html).not.toMatch(/preview|raw\.png|Promise|object-fit:cover/);
  });
  it("badge never grants qualification and monthly/quarterly/yearly are payment periods not VIP tiers", () => {
    const html = renderToStaticMarkup(<SubscriptionHeader />);
    expect(html).toContain(BRAND_ASSETS.agentBadge); expect(html).toContain("不是三級會員");
    expect(html).toContain("人工核准後才取得代理資格");
    expect(REWARD_ARTWORK.agentBadge.layoutWidth).toBe(184);
  });
  it("neutral trophy respects live ranks including tied ranks; amounts and nickname stay DOM text", () => {
    const html = renderToStaticMarkup(<LeaderboardRows board={board} />);
    expect(html.match(/data-brand-artwork="rewardTrophy"/g)).toHaveLength(2);
    expect(html).toContain("合成並列甲"); expect(html).toContain("合成並列乙");
    expect(html).toContain("7,654"); expect(html).toContain("第 4 名"); expect(html).toContain("1,234");
    expect(html).toContain("榜單不提供提款權");
  });
  it.each([undefined, { state: "UNAVAILABLE" }, { state: "DISABLED" }])("unknown/disabled board does not create trophy or rank", value => {
    const html = renderToStaticMarkup(<LeaderboardRows board={value as LeaderboardDTO | undefined} />);
    expect(html).not.toContain("data-brand-artwork"); expect(html).not.toContain("synthetic-a");
  });
  it("actual reward and invite pages connect new decoration without moving amounts into image", () => {
    const reward = readFileSync(new URL("../client/src/pages/dashboard/AgentRewards.tsx", import.meta.url), "utf8");
    const invite = readFileSync(new URL("../client/src/pages/dashboard/InviteCampaign.tsx", import.meta.url), "utf8");
    expect(reward).toContain('<BrandArtwork name="rewardLeaderboard" />');
    expect(invite).toContain('<BrandArtwork name="inviteBanner" />');
    expect(invite).toContain("{p.count} / {p.target}"); expect(invite).toContain("c.termsText");
  });
});
