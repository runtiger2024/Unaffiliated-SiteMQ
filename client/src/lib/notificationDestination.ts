const LOCAL_BASE = "https://run-piggy.com";

/** Relative member destinations only; no auth/admin URLs or external navigation. */
export function notificationDestination(link?: string | null): string | null {
  const candidate = link?.trim() ?? "";
  if (!candidate.startsWith("/") || candidate.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(candidate)) return null;
  const rawPath = candidate.split(/[?#]/, 1)[0];
  if (/\/(?:\.|%2e){1,2}(?:\/|$)/i.test(rawPath) || /%2f|%5c/i.test(rawPath)) return null;
  try {
    const url = new URL(candidate, LOCAL_BASE);
    if (url.origin !== LOCAL_BASE) return null;
    const mallOrder = /^\/mall\/orders\/[1-9]\d*$/.test(url.pathname) && Number.isSafeInteger(Number(url.pathname.split("/").pop()));
    if (!url.pathname.startsWith("/dashboard/") && url.pathname !== "/mall/orders" && !mallOrder) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch { return null; }
}
