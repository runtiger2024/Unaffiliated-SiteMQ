import { useState } from "react";
import { BRAND_ASSETS, REWARD_ARTWORK, type RewardArtworkName } from "@shared/brandVisuals";
import "./BrandArtwork.css";

/** Neutral decoration only. Live UI, never artwork, determines rank/eligibility/amounts. */
export function BrandArtwork({ name }: { name: RewardArtworkName }) {
  const src = BRAND_ASSETS[name];
  const spec = REWARD_ARTWORK[name];
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return <span className={`brand-artwork brand-artwork--${name}`} aria-hidden="true" data-brand-artwork={name}
    style={{ width: spec.layoutWidth, maxWidth: "100%", padding: spec.padding, boxSizing: "border-box", flexShrink: 0 }}>
    {failedSource === src ? <span className="brand-artwork-fallback" style={{ aspectRatio: `${spec.width} / ${spec.height}` }}>小跑豬</span> :
      <img src={src} width={spec.width} height={spec.height} alt="" decoding="async" draggable={false}
        style={{ display: "block", width: "100%", height: "auto", objectFit: "contain", aspectRatio: `${spec.width} / ${spec.height}` }}
        onError={() => setFailedSource(src)} />}
  </span>;
}
