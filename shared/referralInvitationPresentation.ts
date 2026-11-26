/** Presentation-only validation; never creates balances or referral evidence. */
export function validatedInvitationLink(value: unknown, code: string, origin: string): string | null {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(code)) return null;
  try {
    const base = new URL(origin), url = new URL(value);
    if (!['https:', 'http:'].includes(base.protocol) || url.origin !== base.origin || url.protocol !== base.protocol || url.username || url.password || url.pathname !== '/' || url.hash || url.searchParams.get('ref') !== code || Array.from(url.searchParams.keys()).some(key => key !== 'ref') || url.searchParams.getAll('ref').length !== 1) return null;
    return url.href;
  } catch { return null; }
}
export function invitationPointsLabel(value: unknown): string {
  if (typeof value !== 'number' && typeof value !== 'string' || typeof value === 'string' && !/^\d+(?:\.\d+)?$/.test(value)) return '待確認';
  const qty = Math.floor(Number(value));
  return Number.isSafeInteger(qty) && qty >= 0 ? qty.toLocaleString('zh-TW') : '待確認';
}
