import path from "node:path";

/**
 * Only client-side routes should receive the SPA entry document. A missing
 * versioned asset must remain a 404: returning index.html with HTTP 200 makes
 * browsers reject the module MIME type before React can mount anything.
 */
export function shouldServeSpaIndex(method: string, pathname: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (pathname.startsWith("/assets/")) return false;
  return path.posix.extname(pathname) === "";
}

/**
 * app.use("*") may consume the matched part of req.path. Use the original
 * URL so the fallback can still distinguish an old /assets/* module request.
 */
export function getRequestPathname(originalUrl: string): string {
  return new URL(originalUrl, "http://localhost").pathname;
}
