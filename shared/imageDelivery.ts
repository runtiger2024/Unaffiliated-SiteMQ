export const imageDeliverySizes = { thumb: 256, preview: 768, large: 1600 } as const;
export type ImageDeliveryTier = keyof typeof imageDeliverySizes | "original";
export interface ImageDelivery { sourceUrl: string; deliveryUrl: string; tier: ImageDeliveryTier; derived: boolean }
/** Empty allowlist is deliberately passthrough. Unknown/signed/query/transformed URLs are never rewritten. */
export function imageDelivery(sourceUrl: string, tier: ImageDeliveryTier, allowedClouds: readonly string[] = []): ImageDelivery {
  const original = { sourceUrl, deliveryUrl: sourceUrl, tier, derived: false };
  if (tier === "original" || !(tier in imageDeliverySizes)) return original;
  try {
    const u = new URL(sourceUrl);
    if (u.protocol !== "https:" || u.hostname !== "res.cloudinary.com" || u.port || u.username || u.password || u.search || u.hash || sourceUrl !== u.href) return original;
    const match = /^\/([A-Za-z0-9_-]+)\/image\/upload\/(v[1-9]\d*)\/([A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.(?:jpg|jpeg|png|webp|gif|avif))$/.exec(u.pathname);
    if (!match || !allowedClouds.includes(match[1])) return original;
    const size = imageDeliverySizes[tier];
    return { sourceUrl, deliveryUrl: `https://res.cloudinary.com/${match[1]}/image/upload/c_limit,w_${size},h_${size}/${match[2]}/${match[3]}`, tier, derived: true };
  } catch { return original; }
}
export function imageDeliveryFallback(delivery: ImageDelivery, failedUrl: string): string | null { return delivery.derived && failedUrl === delivery.deliveryUrl ? delivery.sourceUrl : null; }
