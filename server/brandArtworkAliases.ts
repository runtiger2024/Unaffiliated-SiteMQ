import type { RequestHandler } from "express";

/** Only these four user-approved neutral brand PNGs are public.
 * This is NOT a generic storage proxy and must never serve private uploads. */
export const APPROVED_BRAND_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  "/manus-storage/reward_leaderboard_hero_v1_7a8e0301.png": "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/XiAcWqchTtgAGVlO.png",
  "/manus-storage/reward_trophy_neutral_v1_edc5dfb9.png": "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/BRryRFMUnQBliaHA.png",
  "/manus-storage/agent_member_badge_6d5c136e.png": "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/gPlPDcKuSKidduRS.png",
  "/manus-storage/invite_campaign_banner_bg_v1_6ac92d19.png": "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/kloEwWsgXySRHTey.png",
});
export const brandArtworkAlias: RequestHandler = (req, res, next) => {
  // Raw exact URL: no suffix, query, dynamic key, percent decoding or redirect target input.
  const requestPath = req.originalUrl;
  if (!Object.prototype.hasOwnProperty.call(APPROVED_BRAND_ALIASES, requestPath)) { next(); return; }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD"); res.status(405).end(); return;
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.redirect(302, APPROVED_BRAND_ALIASES[requestPath]);
};
