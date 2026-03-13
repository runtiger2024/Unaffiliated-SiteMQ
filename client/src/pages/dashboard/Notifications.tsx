import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Bell, Loader2, CheckCheck } from "lucide-react";
import { useState, useEffect, useRef } from "react";

export default function Notifications() {
  return <UserDashboardLayout><NotificationsContent /></UserDashboardLayout>;
}

function NotificationsContent() {
  const [page, setPage] = useState(1);
  const utils = trpc.useUtils();
  const autoMarkFiredRef = useRef(false);

  const { data, isLoading } = trpc.notifications.list.useQuery({ page, limit: 20 });

  const markReadMutation = trpc.notifications.markRead.useMutation({
    onSuccess: () => utils.notifications.list.invalidate(),
  });

  const markAllReadMutation = trpc.notifications.markAllRead.useMutation({
    onSuccess: () => {
      // Invalidate both list and badge counts so sidebar red dot clears
      utils.notifications.list.invalidate();
      utils.notifications.badgeCounts.invalidate();
    },
  });

  // Auto mark all as read silently when entering the notifications page
  useEffect(() => {
    if (autoMarkFiredRef.current) return;
    autoMarkFiredRef.current = true;
    // Small delay to let the list load first
    const timer = setTimeout(() => {
      markAllReadMutation.mutate();
    }, 600);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = (data as any)?.data ?? [];
  const total = (data as any)?.total ?? 0;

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

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : items.length > 0 ? (
        <div className="space-y-3">
          {items.map((n: any) => (
            <Card
              key={n.id}
              className={`cursor-pointer transition-colors ${!n.isRead ? "border-primary/30 bg-primary/5" : ""}`}
              onClick={() => { if (!n.isRead) markReadMutation.mutate({ id: n.id }); }}
            >
              <CardContent className="p-4">
                <div className="flex items-start gap-3">
                  <div className={`h-2 w-2 rounded-full mt-2 shrink-0 ${!n.isRead ? "bg-primary" : "bg-transparent"}`} />
                  <div className="flex-1">
                    <p className="font-medium text-sm">{n.title}</p>
                    <p className="text-sm text-muted-foreground mt-1">{n.message}</p>
                    <p className="text-xs text-muted-foreground mt-2">
                      {new Date(n.createdAt).toLocaleString("zh-TW")}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
          {total > 20 && (
            <div className="flex justify-center gap-2 pt-4">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>上一頁</Button>
              <span className="text-sm text-muted-foreground self-center">第 {page} 頁</span>
              <Button variant="outline" size="sm" disabled={items.length < 20} onClick={() => setPage(p => p + 1)}>下一頁</Button>
            </div>
          )}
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
