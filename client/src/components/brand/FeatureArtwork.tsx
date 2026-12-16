import type { ReactNode } from "react";
import { useState } from "react";
import { BRAND_ASSETS, type BrandAssetName } from "@shared/brandVisuals";
import { BrandArtwork } from "./BrandArtwork";
import "./FeatureArtwork.css";

/** Pure decoration only. API values, qualification and actions stay in live JSX. */
export const STARBOSS_ARTWORK = {
  invite: "/manus-storage/invite_friends_mascot_6624cb8f.webp",
  subscription: "/manus-storage/subscription_review_72140217.webp",
  private: "/manus-storage/starboss_private_guide_c8c10e10.webp",
  ledger: "/manus-storage/reward_ledger_neutral_e47f9b48.webp",
  admin: "/manus-storage/admin_review_pig_88b1a31a.webp",
  triptych: "/manus-storage/private_review_triptych_ff24a294.webp",
} as const;
export type FeatureArtworkName = BrandAssetName | keyof typeof STARBOSS_ARTWORK;
const aliases = { inviteBanner: "invite", agentBadge: "subscription", rewardLeaderboard: "ledger" } as const;
export function FeatureDecoration({ name = "logo" }: { name?: FeatureArtworkName }) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const key = name in aliases ? aliases[name as keyof typeof aliases] : name;
  const source = key in STARBOSS_ARTWORK ? STARBOSS_ARTWORK[key as keyof typeof STARBOSS_ARTWORK] : BRAND_ASSETS[name as BrandAssetName];
  if (name === "rewardTrophy") return <BrandArtwork name={name} />;
  return <span className="feature-decoration" aria-hidden="true" data-feature-art={name} data-brand-artwork={name}>
    {failedSource !== source && <img src={source} alt="" width="112" height="112" loading="lazy" decoding="async" onError={() => setFailedSource(source)} />}
  </span>;
}
export function FeatureHero({ title, description, artwork = "logo", admin = false, children }: { title: string; description?: ReactNode; artwork?: FeatureArtworkName | null; admin?: boolean; children?: ReactNode }) {
  return <header className={`feature-hero${admin ? " feature-hero--admin" : ""}`}>
    <div className="feature-hero-copy"><p className="feature-eyebrow">小跑豬・{admin ? "人工核對工作台" : "星星老闆系列"}</p><h1>{title}</h1>{description && <p>{description}</p>}{children}</div>
    {artwork && <FeatureDecoration name={artwork} />}
  </header>;
}
export function FeatureEmpty({ children, artwork = "emptyParcel" }: { children: ReactNode; artwork?: FeatureArtworkName }) {
  return <div className="feature-empty"><FeatureDecoration name={artwork} /><div>{children}</div></div>;
}
