import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useEffect } from "react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type RouterOutput = inferRouterOutputs<AppRouter>;
export type UiTextSnapshot = RouterOutput["admin"]["uiText"]["list"];
export type UiTextEntry = UiTextSnapshot["entries"][number];

const refreshers = new WeakMap<
  QueryClient,
  { count: number; timer: ReturnType<typeof setInterval> }
>();
/** One timer per cache, not one timer per UiText observer. Only active, authorized queries refetch. */
function useUiTextRefresh() {
  const client = useQueryClient();
  useEffect(() => {
    let refresher = refreshers.get(client);
    if (!refresher) {
      refresher = {
        count: 0,
        timer: setInterval(() => {
          if (
            typeof document !== "undefined" &&
            document.visibilityState === "hidden"
          )
            return;
          void client
            .invalidateQueries({
              refetchType: "active",
              predicate: query => {
                const path = query.queryKey[0];
                if (!Array.isArray(path)) return false;
                const joined = path.join(".");
                return (
                  joined === "public.uiText" ||
                  joined === "admin.uiText.list" ||
                  (joined === "adminRoles.myPermissions" &&
                    !!(
                      query.queryKey[1] as { uiTextScope?: string } | undefined
                    )?.uiTextScope)
                );
              },
            })
            .catch(() => {
              /* Query error states preserve the original literal or draft. */
            });
        }, 60_000),
      };
      refreshers.set(client, refresher);
    }
    refresher.count += 1;
    return () => {
      refresher.count -= 1;
      if (refresher.count === 0) {
        clearInterval(refresher.timer);
        refreshers.delete(client);
      }
    };
  }, [client]);
}

/** Session-scoped private keys still share the tRPC path prefix for invalidation. */
export function useUiTextAccess() {
  useUiTextRefresh();
  const auth = useAuth();
  const utils = trpc.useUtils();
  const user = auth.user;
  const permissions = (user as typeof user & { permissions?: unknown })
    ?.permissions;
  const trustedPermissions =
    Array.isArray(permissions) && permissions.every(p => typeof p === "string")
      ? (permissions as string[])
      : undefined;
  const identity = JSON.stringify([
    auth.sessionScope.accountId,
    auth.sessionScope.epoch,
    user?.id,
    user?.role,
    user?.isActive,
    trustedPermissions ?? null,
    !!auth.error,
    auth.loading,
  ]);
  const ready =
    !!user &&
    user.isActive !== false &&
    !auth.error &&
    !auth.loading &&
    auth.sessionScope.accountId === user.id &&
    auth.isCurrentSession(auth.sessionScope);
  const permissionRead = useQuery({
    queryKey: [
      ["adminRoles", "myPermissions"],
      { type: "query", uiTextScope: identity },
    ],
    queryFn: ({ signal }) =>
      utils.client.adminRoles.myPermissions.query(undefined, { signal }),
    enabled: ready && user?.role !== "admin",
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    refetchOnWindowFocus: "always",
  });
  const effectivePermissions = !permissionRead.isError
    ? permissionRead.data
    : undefined;
  const canManage =
    ready &&
    (user?.role === "admin" ||
      !!effectivePermissions?.some(
        p => p === "settings" || p === "super_admin"
      ));
  const accessIdentity = JSON.stringify([
    identity,
    effectivePermissions
      ? Array.from(new Set(effectivePermissions)).sort()
      : null,
    permissionRead.isError,
  ]);
  return { ...auth, canManage, identity: accessIdentity };
}

export function useAdminUiTextRead(access: ReturnType<typeof useUiTextAccess>) {
  const utils = trpc.useUtils();
  return useQuery({
    queryKey: [
      ["admin", "uiText", "list"],
      { type: "query", uiTextScope: access.identity },
    ],
    queryFn: ({ signal }) =>
      utils.client.admin.uiText.list.query(undefined, { signal }),
    enabled: access.canManage,
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    refetchOnWindowFocus: "always",
  });
}

/** React escapes this string; never render HTML, inject wrappers, or accept mutable values. */
export function useUiTextValue({
  id,
  fallback,
  part = "body",
}: {
  id: string;
  fallback: string;
  part?: "title" | "body";
}) {
  const access = useUiTextAccess();
  const publicRead = trpc.public.uiText.useQuery(undefined, {
    retry: false,
    staleTime: 60_000,
    gcTime: 60_000,
    refetchOnWindowFocus: "always",
  });
  const privateRead = useAdminUiTextRead(access);
  // Private entries never enter the public cache. Failed reads retain the original literal.
  const publicEntry = !publicRead.isError
    ? publicRead.data?.entries.find(entry => entry.id === id)
    : undefined;
  const privateEntry =
    access.canManage && !privateRead.isError
      ? privateRead.data?.entries.find(
          entry => entry.id === id && entry.mode === "editable"
        )
      : undefined;
  const value = publicEntry?.[part] ?? privateEntry?.[part];
  return typeof value === "string" ? value : fallback;
}

export function UiText(props: {
  id: string;
  fallback: string;
  part?: "title" | "body";
}) {
  return useUiTextValue(props);
}
