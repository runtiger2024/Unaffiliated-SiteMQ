/** Decorative brand assets only; no rates, orders, or feature eligibility are encoded here. */
export const BRAND_ASSETS = {
  logo: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/lRjGyaAgInoggXOp.png",
  homeHero: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/bjvLxvolgJzuLsEL.webp",
  emptyParcel: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/IWHrsIwZqmmVsxUi.webp",
  guide: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/PfeCfaehWkqUxdOA.webp",
  announcement: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/OpWbXQUYmGZthpwi.webp",
  rewardLeaderboard: "/manus-storage/reward_leaderboard_hero_v1_7a8e0301.png",
  rewardTrophy: "/manus-storage/reward_trophy_neutral_v1_edc5dfb9.png",
  agentBadge: "/manus-storage/agent_member_badge_6d5c136e.png",
  inviteBanner: "/manus-storage/invite_campaign_banner_bg_v1_6ac92d19.png",
} as const;

/** Approved original canvases: contain, never crop. N02 needs padding at its edge;
 * N03 uses a larger layout canvas because its neutral badge is central and small. */
export const REWARD_ARTWORK = {
  rewardLeaderboard: { width: 1024, height: 1024, layoutWidth: 176, padding: 8, sha256: "96616b9a17cff12d28817ba551a2864cf9f1e1f3cc8f03ba4728ff9d5e399079" },
  rewardTrophy: { width: 512, height: 512, layoutWidth: 56, padding: 8, sha256: "d7ec5b44fc62d4385450f746011765746db7b54788728556a669917f23373f0b" },
  agentBadge: { width: 1024, height: 1024, layoutWidth: 184, padding: 8, sha256: "2b4fd8f2a81b440dee4af3fc8f3e87b46eaeae592c89830d786220e176e8f32f" },
  inviteBanner: { width: 1600, height: 600, layoutWidth: "100%", padding: 8, sha256: "97f7a684a00a1aed33ce9b500900caa5b94afde8c4ff526dd4c4c741d8d4cf40" },
} as const;
export type RewardArtworkName = keyof typeof REWARD_ARTWORK;

export const BRAND_PALETTE = {
  ink: "#25354A",
  blue: "#2B6490",
  blueTint: "#EBF4FC",
  cream: "#FFF8D5",
  creamSoft: "#FFFDF3",
  yellow: "#FFD961",
  border: "#DBE6EE",
  green: "#166534",
  greenTint: "#F0FDF4",
  orange: "#A64B1E",
  orangeTint: "#FFF3E8",
  violet: "#6B458B",
  violetTint: "#F6F1FB",
  red: "#B42318",
  redTint: "#FFF1F0",
} as const;

export type BrandAssetName = keyof typeof BRAND_ASSETS;
