import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safely parse a system setting value that may be:
 * - null/undefined → returns null
 * - already an object → returns as-is
 * - a JSON string → parses and returns the object
 * - an invalid JSON string → returns null
 */
export function parseSetting<T = any>(value: any): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try { return JSON.parse(value) as T; } catch { return null; }
  }
  return null;
}

/**
 * Ensure a URL has an http/https protocol prefix.
 * If the URL is missing a protocol (e.g. "item.taobao.com/..."),
 * prepend "https://" to prevent the browser from treating it as a relative path.
 * Returns empty string if the input is empty/null/undefined.
 */
export function ensureHttps(url: string | null | undefined): string {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  return `https://${url}`;
}

/**
 * Validates a URL before putting it into an image src or external href.
 * Only absolute http(s) URLs with a hostname are safe to render. Unlike
 * ensureHttps(), this deliberately rejects protocol-relative, data, blob,
 * javascript and malformed URLs rather than trying to repair them.
 */
export function getSafeHttpUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  // URL() 會寬鬆地把 https:///path 補解為 hostname=path；顯示端必須要求原始 URL
  // 在 scheme 後即明確含有 host，避免將格式錯誤的值交給 href 或 src。
  if (!/^https?:\/\/[^/?#\s]/i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || !parsed.hostname) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
