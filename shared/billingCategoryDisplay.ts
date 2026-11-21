/** Presentation only: keyed by the exact category ID, never by rate, name, order or member level. */
export type BillingCategoryTone = { background: string; border: string; text: string; dot: string };
const known: Record<string, BillingCategoryTone> = {
  general: { background: '#EFF6FF', border: '#93C5FD', text: '#1E40AF', dot: '#1D4ED8' },
  special_a: { background: '#FFFBEB', border: '#FCD34D', text: '#92400E', dot: '#B45309' },
  special_b: { background: '#FAF5FF', border: '#D8B4FE', text: '#6B21A8', dot: '#7E22CE' },
  special_c: { background: '#FFF1F2', border: '#FDA4AF', text: '#9F1239', dot: '#BE123C' },
  furniture: { background: '#ECFDF5', border: '#6EE7B7', text: '#065F46', dot: '#047857' },
  express: { background: '#ECFEFF', border: '#67E8F9', text: '#155E75', dot: '#0E7490' },
  sea_express: { background: '#FFF7ED', border: '#FDBA74', text: '#9A3412', dot: '#C2410C' },
};
const unknown: BillingCategoryTone = { background: '#F8FAFC', border: '#CBD5E1', text: '#334155', dot: '#475569' };
function hexFromHsl(hue: number, saturation: number, lightness: number): string {
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
}
/** Unknown dynamic categories have deterministic, readable colors without expanding billing categories. */
export function billingCategoryTone(key: string): BillingCategoryTone {
  if (typeof key !== 'string' || !key.trim()) return { ...unknown };
  if (Object.prototype.hasOwnProperty.call(known, key)) return { ...known[key] };
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  const hue = hash % 360;
  return {
    background: hexFromHsl(hue, 0.65, 0.96),
    border: hexFromHsl(hue, 0.45, 0.68),
    text: hexFromHsl(hue, 0.60, 0.24),
    dot: hexFromHsl(hue, 0.60, 0.32),
  };
}
