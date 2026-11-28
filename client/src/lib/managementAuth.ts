import { TRPCClientError } from "@trpc/client";
import type { QueryClient } from "@tanstack/react-query";
import { UNAUTHED_ERR_MSG } from "@shared/const";
import { getLoginUrl } from "../const";
import { isPrivateWebQuery, resetWebSession } from "./v402W0/session";

export function clearPrivateAuthCache(queryClient: QueryClient) {
  const predicate = (query: { queryKey: readonly unknown[] }) => {
    const root = Array.isArray(query.queryKey[0]) ? query.queryKey[0][0] : query.queryKey[0];
    return root === "warehouseOperations" || isPrivateWebQuery(query);
  };
  const cancellation = queryClient.cancelQueries({ predicate });
  queryClient.removeQueries({ predicate });
  queryClient.getMutationCache().clear();
  return cancellation;
}

/** Remote HTTP(S) pages, including the admin WebView, share their own API/cookies.
 * Only a native bundled local origin (or non-HTTP scheme) uses the build API URL. */
export function resolveAuthApiUrl(location: Pick<Location, "protocol" | "hostname">, configured?: string, native = false) {
  const http = location.protocol === "http:" || location.protocol === "https:";
  const bundled = native && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (http && !bundled) return "/api/trpc";
  return configured ? `${configured.replace(/\/$/, "")}/api/trpc` : "/api/trpc";
}

function procedurePath(key: readonly unknown[] | undefined) {
  const head = key?.[0];
  return Array.isArray(head) ? head.join(".") : typeof head === "string" ? head : "";
}
const credentialProcedures = new Set([
  "public.login", "public.managementPasswordLogin", "public.memberPasswordLogin",
  "public.warehousePasswordLogin", "public.stagingTestLogin", "public.emailPasswordLogin",
  "public.emailDirectLogin", "public.appleAppLogin", "public.googleAppLogin",
]);

/** Credential rejection is not expiry. Admin expiry clears private state in place,
 * allowing the existing layout's password form to keep the current admin path. */
export function handleAuthUnauthorized(error: unknown, key: readonly unknown[] | undefined, queryClient: QueryClient,
  location: Pick<Location, "pathname" | "href">, clearSession = resetWebSession) {
  if (!(error instanceof TRPCClientError)) return;
  if (error.data?.code !== "UNAUTHORIZED" && error.message !== UNAUTHED_ERR_MSG) return;
  if (credentialProcedures.has(procedurePath(key))) return;
  void clearSession();
  void queryClient.cancelQueries({ queryKey: [["auth", "me"]] });
  queryClient.setQueryData([["auth", "me"], { type: "query" }], null);
  if (location.pathname === "/admin" || location.pathname.startsWith("/admin/")) return;
  location.href = getLoginUrl();
}

export const SESSION_COOKIE_UNAVAILABLE = "登入回應已收到，但此視窗未能建立登入狀態。請確認允許 Cookie 後重試；目前不會離開管理登入頁。";
export const SESSION_VERIFICATION_UNAVAILABLE = "暫時無法確認登入狀態，請稍後重試；目前不會離開管理登入頁。";

/** Read must bypass QueryClient entirely: an old cached auth.me is not proof that
 * this password response established a cookie. Current server returns no actor ID. */
export async function verifiedManagementLanding(result: { success: boolean; redirectTo: string },
  readFreshMe: () => Promise<{ id: number; isActive: boolean; email?: string | null; memberNo?: string | null; piggyId?: string | null; openId?: string } | null>, identifier: string) {
  if (!result.success || !/^\/admin(?:\/[a-z0-9-]+)*$/.test(result.redirectTo)) {
    throw new Error("管理登入回應無效，請稍後重試。");
  }
  let user;
  try { user = await readFreshMe(); }
  catch { throw new Error(SESSION_VERIFICATION_UNAVAILABLE); }
  if (!user || !Number.isSafeInteger(user.id) || user.id < 1 || !user.isActive) {
    throw new Error(SESSION_COOKIE_UNAVAILABLE);
  }
  // Same aliases as the server's existing identity lookup. If an old cookie
  // survives while the new one is blocked, do not enter as the prior account.
  const alias = identifier.trim().toLowerCase();
  if (!alias || ![user.email, user.memberNo, user.piggyId, user.openId?.startsWith("warehouse:") ? user.openId.slice(10) : null]
    .some(value => typeof value === "string" && value.trim().toLowerCase() === alias)) {
    throw new Error(SESSION_COOKIE_UNAVAILABLE);
  }
  return result.redirectTo;
}
