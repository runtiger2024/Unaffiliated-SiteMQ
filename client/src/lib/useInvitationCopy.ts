import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useWHRead, useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { validatedInvitationLink } from "@shared/referralInvitationPresentation";
import { toast } from "sonner";

export function useInvitationCopy(user: { id: number; memberNo?: string | null; referralCode?: string | null } | null | undefined) {
  const scope = useWHSession(), utils = trpc.useUtils();
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const code = user?.memberNo || user?.referralCode || "";
  const ready = !!scope.accountId && user?.id === scope.accountId && !!code;
  const read = useWHRead(`invitation-link:${origin}`, () => utils.client.referral.getShareLink.query({ origin }), ready);
  const slot = useMemo(() => ({ alive: false, locked: false }), [scope.accountId, scope.epoch]);
  const [copying, setCopying] = useState(false);
  useEffect(() => { slot.alive = true; setCopying(false); return () => { slot.alive = false; }; }, [slot]);
  const current = () => slot.alive && ready && isCurrentWebSession(scope);
  const link = ready && !read.pending && !read.failureKind && read.value?.code === code
    ? validatedInvitationLink(read.value.link, code, origin) : null;
  const copyText = async (value: string | null | undefined, success: string) => {
    if (!current() || slot.locked || !value) return;
    slot.locked = true; setCopying(true);
    try {
      await navigator.clipboard.writeText(value);
      if (current()) toast.success(success);
    } catch {
      if (current()) toast.error("暫時無法複製，請確認剪貼簿權限後再試一次。");
    } finally {
      slot.locked = false;
      if (current()) setCopying(false);
    }
  };
  const copyInvitation = async () => {
    if (!current() || slot.locked) return;
    if (!link) { toast.error("邀請連結待確認，請重新讀取後再試一次。"); return; }
    await copyText(link, "邀請連結已複製，可分享給好友");
  };
  return { link, copying, copyText, copyInvitation, reload: read.reload };
}
