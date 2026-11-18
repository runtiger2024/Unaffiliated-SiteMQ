import { getLoginUrl } from "@/const";
import { trpc } from "@/lib/trpc";
import { TRPCClientError } from "@trpc/client";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { broadcastWebSessionReset, getWebSession, isCurrentWebSession, observeWebSessionAccount, resetWebSession, subscribeWebSession } from "@/lib/v402W0/session";

type UseAuthOptions = {
  redirectOnUnauthenticated?: boolean;
  redirectPath?: string;
};

export function useAuth(options?: UseAuthOptions) {
  const { redirectOnUnauthenticated = false, redirectPath = getLoginUrl() } =
    options ?? {};
  const utils = trpc.useUtils();

  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const logoutMutation = trpc.auth.logout.useMutation({
    retry: false,
  });

  const logout = useCallback(async () => {
    const clearing = resetWebSession();
    const expected = getWebSession();
    broadcastWebSessionReset();
    utils.auth.me.setData(undefined, null);
    try {
      await utils.auth.me.cancel();
      await clearing;
      await logoutMutation.mutateAsync();
    } catch (error: unknown) {
      if (
        error instanceof TRPCClientError &&
        error.data?.code === "UNAUTHORIZED"
      ) {
        return;
      }
      throw error;
    } finally {
      if (isCurrentWebSession(expected)) {
        utils.auth.me.setData(undefined, null);
        await utils.auth.me.invalidate();
      }
    }
  }, [logoutMutation, utils]);

  const sessionScope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  useEffect(() => {
    if (!meQuery.isLoading && !logoutMutation.isPending) observeWebSessionAccount(meQuery.error ? null : meQuery.data?.id);
  }, [meQuery.data?.id, meQuery.error, meQuery.isLoading, logoutMutation.isPending]);

  const state = useMemo(() => {
    const confirmedAccount = !!meQuery.data && sessionScope.accountId === meQuery.data.id;
    return {
      user: meQuery.error || logoutMutation.isPending || !confirmedAccount ? null : meQuery.data ?? null,
      loading: meQuery.isLoading || logoutMutation.isPending || (!meQuery.error && !!meQuery.data && !confirmedAccount),
      error: meQuery.error ?? logoutMutation.error ?? null,
      isAuthenticated: !meQuery.error && !logoutMutation.isPending && confirmedAccount,
    };
  }, [
    meQuery.data,
    meQuery.error,
    meQuery.isLoading,
    logoutMutation.error,
    logoutMutation.isPending,
    sessionScope,
  ]);

  useEffect(() => {
    if (!redirectOnUnauthenticated) return;
    if (state.loading) return;
    if (state.user) return;
    if (typeof window === "undefined") return;
    if (window.location.pathname === redirectPath) return;

    window.location.href = redirectPath
  }, [
    redirectOnUnauthenticated,
    redirectPath,
    logoutMutation.isPending,
    meQuery.isLoading,
    state.user,
    state.loading,
  ]);

  return {
    ...state,
    sessionScope,
    isCurrentSession: isCurrentWebSession,
    refresh: () => meQuery.refetch(),
    logout,
  };
}
