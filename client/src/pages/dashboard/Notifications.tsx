import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell, Loader2, CheckCheck, Package, Truck, ShoppingBag, Receipt, ChevronDown } from "lucide-react";
import { useState } from "react";
import { PaginationBar } from "@/components/StatusBadge";
import { useLocation } from "wouter";
import { notificationDestination } from "@/lib/notificationDestination";
import { notificationDisplay, notificationDateLabel, isSecondaryNotification } from "@/lib/notificationDisplay";

export default function Notifications() {
  return <UserDashboardLayout><NotificationsContent /></UserDashboardLayout>;
}

function NotificationsContent() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [showSecondary, setShowSecondary] = useState(false);
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [interactionError, setInteractionError] = useState<string | null>(null);
  const { data, isLoading, isError, error, refetch } = trpc.notifications.list.useQuery({ page, limit: 20 });

  const markReadMutation = trpc.notifications.markRead.useMutation({
    onSuccess: async () => {
      await utils.notifications.list.invalidate();
      await utils.notifications.badgeCounts.invalidate();
      await utils.notifications.unreadCount.invalidate();
    },
  });

  const markAllReadMutation = trpc.notifications.markAllRead.useMutation({
    onSuccess: () => {
      // Invalidate both list and badge counts so sidebar red dot clears
      utils.notifications.list.invalidate();
      utils.notifications.badgeCounts.invalidate();
      utils.notifications.unreadCount.invalidate();
    },
    onError: () => setInteractionError("無法更新通知狀態，請稍後再試。"),
  });

  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;
  const hasSecondary = items.some(isSecondaryNotification);
  const displayedItems = showSecondary ? items : items.filter((item) => !isSecondaryNotification(item));
  const openNotification = async (notification: { id: number; isRead: boolean; link?: string | null }) => {
    if (markReadMutation.isPending || markAllReadMutation.isPending) return;
    setInteractionError(null);
    try {
      if (!notification.isRead) await markReadMutation.mutateAsync({ id: notification.id });
      const destination = notificationDestination(notification.link);
      if (destination) navigate(destination);
    } catch {
      setInteractionError("無法更新通知狀態，請稍後再試。");
    }
  };

  return (
    <div className="space-y-5 [&_button]:min-h-12 [&_button]:text-base sm:[&_button]:min-h-9 sm:[&_button]:text-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">通知中心</h1>
          <p className="text-base sm:text-sm text-muted-foreground" role="status">{isError ? "未讀狀態待更新" : isLoading || data?.unread === undefined ? "正在確認未讀通知…" : `您有 ${data.unread} 則未讀通知`}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => markAllReadMutation.mutate()}
          disabled={markAllReadMutation.isPending}
        >
          {markAllReadMutation.isPending
            ? <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            : <CheckCheck className="h-4 w-4 mr-1" />
          }
          全部已讀
        </Button>
      </div>
      {interactionError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-base sm:text-sm text-red-700">{interactionError}</p>}

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : isError ? (
        <div className="text-center py-20 space-y-3">
          <Bell className="h-12 w-12 text-destructive/40 mx-auto" />
          <p className="text-base sm:text-sm text-muted-foreground">暫時無法載入通知，請重新載入。</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>重新載入</Button>
        </div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {hasSecondary && <Button variant="outline" className="w-full justify-between" aria-expanded={showSecondary} onClick={() => setShowSecondary(!showSecondary)}>{showSecondary ? "收起已讀服務通知" : "展開已讀服務通知"}<ChevronDown className="h-4 w-4" /></Button>}
          {displayedItems.map((n) => {
            const display = notificationDisplay(n.type);
            const Icon = { package: Package, truck: Truck, "shopping-bag": ShoppingBag, receipt: Receipt, bell: Bell }[display.icon];
            return <Card
              key={n.id}
              role="button"
              tabIndex={0}
              aria-label={`${n.title}，${n.isRead ? "已讀" : "未讀"}`}
              aria-disabled={markReadMutation.isPending || markAllReadMutation.isPending}
              className={`min-h-12 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${!n.isRead ? "border-primary/30 bg-primary/5" : ""}`}
              onClick={() => openNotification(n)}
              onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); void openNotification(n); } }}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className="h-10 w-10 rounded-xl shrink-0 flex items-center justify-center" style={{ color: display.color, backgroundColor: display.background }}><Icon className="h-5 w-5" aria-hidden="true" /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-2"><span className="rounded-full px-2 py-1 text-base sm:text-xs font-medium" style={{ color: display.color, backgroundColor: display.background }}>{display.label}</span><span className="flex items-center gap-1.5 text-base sm:text-xs text-muted-foreground">{!n.isRead && <span className="h-2 w-2 rounded-full bg-red-500" aria-hidden="true" />}{n.isRead ? "已讀" : "未讀"}</span></div>
                    <p className="font-medium text-base">{n.title}</p>
                    <p className="text-base sm:text-sm text-muted-foreground mt-1 whitespace-pre-wrap break-words">{n.message}</p>
                    {notificationDestination(n.link) && <p className="text-base sm:text-xs text-primary font-medium mt-2">查看相關紀錄</p>}
                    <p className="text-base sm:text-xs text-muted-foreground mt-2">{notificationDateLabel(n.createdAt)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>;
          })}
          <PaginationBar page={page} total={total} limit={20} onPageChange={setPage} />
        </div>
      ) : (
        <div className="text-center py-20">
          <Bell className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
          <p className="text-muted-foreground">暫無通知</p>
        </div>
      )}
    </div>
  );
}
