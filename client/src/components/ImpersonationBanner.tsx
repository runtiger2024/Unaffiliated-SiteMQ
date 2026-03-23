import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { UserCog, ArrowLeft } from "lucide-react";
import { useState, useEffect } from "react";
import { trpc } from "@/lib/trpc";

/**
 * Shows a banner when an admin is impersonating a user.
 * Detects impersonation by checking for the impersonate_admin_id cookie.
 */
export function ImpersonationBanner() {
  const { user } = useAuth();
  const [isImpersonating, setIsImpersonating] = useState(false);

  useEffect(() => {
    // Check for impersonation cookie (httpOnly: false so JS can read it)
    const cookies = document.cookie.split("; ").reduce((acc, c) => {
      const [k, ...rest] = c.split("=");
      if (k) acc[k] = rest.join("=");
      return acc;
    }, {} as Record<string, string>);
    setIsImpersonating(!!cookies["impersonate_admin_id"]);
  }, [user]);

  const stopMutation = trpc.impersonate.stop.useMutation({
    onSuccess: () => {
      // Force full page reload to pick up new admin session cookie
      window.location.href = "/admin/users";
    },
    onError: (err) => {
      console.error("Stop impersonation failed:", err.message);
      // Fallback: clear cookie manually and redirect
      document.cookie = "impersonate_admin_id=; max-age=0; path=/";
      window.location.href = "/admin/users";
    },
  });

  if (!isImpersonating) return null;

  return (
    <div className="fixed top-0 left-0 right-0 z-[9999] bg-amber-500 text-amber-950 px-4 py-2 flex items-center justify-center gap-3 text-sm font-medium shadow-lg">
      <UserCog className="h-4 w-4" />
      <span>
        您正在以 <strong>{user?.name || user?.email || "用戶"}</strong> 的身份操作（模擬登入中）
      </span>
      <Button
        size="sm"
        variant="outline"
        className="h-7 bg-amber-600/20 border-amber-700/30 text-amber-950 hover:bg-amber-600/40"
        onClick={() => stopMutation.mutate()}
        disabled={stopMutation.isPending}
      >
        <ArrowLeft className="h-3.5 w-3.5 mr-1" />
        {stopMutation.isPending ? "返回中..." : "返回管理員"}
      </Button>
    </div>
  );
}
