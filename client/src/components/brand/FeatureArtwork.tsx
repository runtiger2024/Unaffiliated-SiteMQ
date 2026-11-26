import type { ReactNode } from 'react';
import { useState } from 'react';
import { BRAND_ASSETS, type BrandAssetName } from '@shared/brandVisuals';
import { BrandArtwork } from './BrandArtwork';
import './FeatureArtwork.css';

const rewardNames = ['agentBadge', 'rewardLeaderboard', 'rewardTrophy', 'inviteBanner'] as const;
export function FeatureDecoration({ name = 'logo' }: { name?: BrandAssetName }) {
  const [failed, setFailed] = useState(false);
  if ((rewardNames as readonly string[]).includes(name)) return <BrandArtwork name={name as typeof rewardNames[number]} />;
  return <span className="feature-decoration" aria-hidden="true" data-feature-art={name}>
    {failed ? <span>小跑豬</span> : <img src={BRAND_ASSETS[name]} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
  </span>;
}
export function FeatureHero({ title, description, artwork = 'logo', children }: { title: string; description?: string; artwork?: BrandAssetName; children?: ReactNode }) {
  return <header className={`feature-hero ${artwork === 'inviteBanner' ? 'feature-hero--banner' : ''}`}>
    <FeatureDecoration name={artwork} />
    <div className="feature-hero-copy"><p className="feature-eyebrow">小跑豬・好友同行</p><h1>{title}</h1>{description && <p>{description}</p>}{children}</div>
  </header>;
}
export function FeatureEmpty({ children }: { children: ReactNode }) {
  return <div className="feature-empty"><FeatureDecoration name="emptyParcel" /><div>{children}</div></div>;
}
