import { z } from "zod";
/** Whitelist syntax before URL parsing: URL normalisation must not erase an explicit port/userinfo/backslash. */
export function canonicalYouTubeUrl(value: string): string | null {
  if (typeof value !== "string" || value.length > 2048 || value.trim() !== value || /[\s\\\u0000-\u001f\u007f]/.test(value)) return null;
  if (!/^https:\/\/(?:youtube\.com|www\.youtube\.com|youtu\.be)\//.test(value)) return null;
  try {
    const u = new URL(value);
    if (u.username || u.password || u.port || u.hash) return null;
    let id: string;
    if (u.hostname === "youtu.be") {
      if (u.search || !/^\/[A-Za-z0-9_-]{11}$/.test(u.pathname)) return null;
      id = u.pathname.slice(1);
    } else {
      if (u.pathname !== "/watch" || !/^\?v=[A-Za-z0-9_-]{11}$/.test(u.search)) return null;
      id = u.searchParams.get("v") ?? "";
    }
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
  } catch { return null; }
}
export const youtubeUrlSchema = z.string().refine(v => canonicalYouTubeUrl(v) !== null, "請使用安全的YouTube影片連結").transform(v => canonicalYouTubeUrl(v)!);
