import { useLanguage } from "@/contexts/LanguageContext";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell, Loader2, CheckCheck } from "lucide-react";
import { useState } from "react";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDate, formatDateShort, formatCurrency } from "@/lib/format";
import { useLocation } from "wouter";
import { notificationDestination } from "@/lib/notificationDestination";

export default function Notifications() {
  return <UserDashboardLayout><NotificationsContent /></UserDashboardLayout>;
}

function NotificationsContent() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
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
  });

  const items = (data)?.data ?? [];
  const total = (data)?.total ?? 0;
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">通知中心</h1>
          <p className="text-muted-foreground">查看您的所有通知</p>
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
      {interactionError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{interactionError}</p>}

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : isError ? (
        <div className="text-center py-20 space-y-3">
          <Bell className="h-12 w-12 text-destructive/40 mx-auto" />
          <p className="text-sm text-muted-foreground">通知載入失敗：{error.message}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>重新載入</Button>
        </div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((n: any) => (
            <Card
              key={n.id}
              className={`cursor-pointer transition-colors ${!n.isRead ? "border-primary/30 bg-primary/5" : ""}`}
              onClick={() => openNotification(n)}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className={`h-2 w-2 rounded-full mt-2 shrink-0 ${!n.isRead ? "bg-primary" : "bg-transparent"}`} />
                  <div className="flex-1">
                    <p className="font-medium text-sm">{n.title}</p>
                    <p className="text-sm text-muted-foreground mt-1">{n.message}</p>
                    {notificationDestination(n.link) && <p className="text-xs text-primary font-medium mt-2">點擊查看相關紀錄</p>}
                    <p className="text-xs text-muted-foreground mt-2">
                      {formatDate(n.createdAt)}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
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
