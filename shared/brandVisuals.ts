/** Decorative brand assets only; no rates, orders, or feature eligibility are encoded here. */
export const BRAND_ASSETS = {
  logo: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/lRjGyaAgInoggXOp.png",
  homeHero: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/bjvLxvolgJzuLsEL.webp",
  emptyParcel: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/IWHrsIwZqmmVsxUi.webp",
  guide: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/PfeCfaehWkqUxdOA.webp",
  announcement: "https://files.manuscdn.com/user_upload_by_module/session_file/310519663310428667/OpWbXQUYmGZthpwi.webp",
} as const;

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
