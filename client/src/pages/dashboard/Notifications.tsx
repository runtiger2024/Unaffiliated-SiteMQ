import { useAutomaticReconciliation } from "@/hooks/useAutomaticReconciliation";
import UserDashboardLayout from "@/components/UserDashboardLayout";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RecoverableSection } from "@/components/RecoverableSection";
import { ReadFreshness } from "@/components/OperationFeedback";
import {
  Bell,
  CheckCheck,
  Package,
  Truck,
  ShoppingBag,
  Receipt,
  ChevronDown,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation } from "wouter";
import { notificationDestination } from "@/lib/notificationDestination";
import {
  notificationDisplay,
  notificationDateLabel,
  isSecondaryNotification,
} from "@/lib/notificationDisplay";
import {
  isCurrentWebSession,
  registerWebSessionCleaner,
  type WebSession,
} from "@/lib/v402W0/session";
import {
  createNotificationController,
  type NotificationApi,
} from "./v402WN/controller";

export default function Notifications() {
  return (
    <UserDashboardLayout>
      <NotificationsContent />
    </UserDashboardLayout>
  );
}
export function NotificationsContent() {
  const { user, sessionScope } = useAuth();
  if (!user || user.id !== sessionScope.accountId)
    return <p role="status">正在確認登入狀態…</p>;
  return (
    <NotificationList
      key={`${sessionScope.accountId}:${sessionScope.epoch}`}
      scope={sessionScope}
    />
  );
}
function NotificationList({ scope }: { scope: WebSession }) {
  const utils = trpc.useUtils();
  const [, navigate] = useLocation();
  const [showSecondary, setShowSecondary] = useState(false);
  const undoFocus = useRef<HTMLButtonElement | null>(null);
  const [controller] = useState(() => {
    const api: NotificationApi = {
      list: input => utils.client.notifications.list.query(input),
      markRead: input => utils.client.notifications.markRead.mutate(input),
      markAllRead: () => utils.client.notifications.markAllRead.mutate(),
      hide: input => utils.client.notifications.hide.mutate(input),
      restore: input => utils.client.notifications.restore.mutate(input),
      visibilityStatus: input =>
        utils.client.notifications.visibilityStatus.query(input),
      refreshCounts: async () => {
        if (!isCurrentWebSession(scope)) return;
        await utils.notifications.badgeCounts.invalidate();
        if (!isCurrentWebSession(scope)) return;
        await utils.notifications.unreadCount.invalidate();
      },
    };
    return createNotificationController(scope, api, { navigate });
  });
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot
  );
  useEffect(() => {
    const unregister = registerWebSessionCleaner(() => controller.invalidate());
    void controller.first();
    const resume = () => {
      if (document.visibilityState !== "hidden") void controller.read();
    };
    window.addEventListener("focus", resume);
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.invalidate();
      unregister();
      window.removeEventListener("focus", resume);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [controller]);
  const timed = state.undos.some(entry => entry.phase === "hidden");
  useEffect(() => {
    if (!timed) return;
    const timer = window.setInterval(controller.tick, 250);
    return () => window.clearInterval(timer);
  }, [controller, timed]);
  const attemptedResults = useRef(new Set<string>());
  const unknownResults = state.undos.filter(entry =>
    ["hide_unknown", "restore_unknown"].includes(entry.phase)
  );
  useAutomaticReconciliation(
    unknownResults.length > 0,
    unknownResults
      .map(entry => `${entry.operationId}:${entry.phase}`)
      .join("|"),
    async () => {
      for (const entry of unknownResults) {
        if (!isCurrentWebSession(scope)) return;
        const identity = `${entry.operationId}:${entry.phase}`;
        if (attemptedResults.current.has(identity)) continue;
        attemptedResults.current.add(identity);
        await controller.confirm(entry.id);
      }
    },
    state.busy
  );
  const newestUndo = state.undos
    .filter(entry => entry.phase === "hidden")
    .at(-1)?.operationId;
  useEffect(() => {
    if (newestUndo) undoFocus.current?.focus();
  }, [newestUndo]);
  const hasSecondary =
    state.filter === "all" && state.rows.some(isSecondaryNotification);
  const items =
    state.filter === "all" && !showSecondary
      ? state.rows.filter(row => !isSecondaryNotification(row))
      : state.rows;
  const blocked =
    state.busy ||
    state.unknownRead ||
    ["unauthenticated", "forbidden", "not_found"].includes(
      state.readError ?? ""
    );
  return (
    <div className="space-y-5 [&_button]:min-h-12 [&_button]:text-base">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">通知中心</h1>
          <p className="text-base text-muted-foreground" role="status">
            {state.readError
              ? "未讀狀態待更新"
              : state.unread === null
                ? "正在確認未讀通知…"
                : `您有 ${state.unread} 則未讀通知`}
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => void controller.markAll()}
          disabled={blocked || !state.confirmed}
          aria-busy={state.busy}
        >
          <CheckCheck className="h-4 w-4 mr-1" aria-hidden="true" />
          全部已讀
        </Button>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="通知篩選">
        <Button
          variant={state.filter === "all" ? "default" : "outline"}
          aria-pressed={state.filter === "all"}
          disabled={blocked}
          onClick={() => controller.setFilter("all")}
        >
          全部
        </Button>
        <Button
          variant={state.filter === "unread" ? "default" : "outline"}
          aria-pressed={state.filter === "unread"}
          disabled={blocked}
          onClick={() => controller.setFilter("unread")}
        >
          未讀
        </Button>
        <Button
          variant="outline"
          disabled={state.readPending}
          onClick={() => void controller.first()}
        >
          重新整理通知
        </Button>
      </div>
      <ReadFreshness
        showReadTime={false}
        lastFetchedAt={state.lastFetchedAt}
        pending={state.readPending}
        failed={!!state.readError}
      />
      {state.feedback && (
        <p role="status" className="rounded-xl bg-muted/30 p-3">
          {state.feedback}
        </p>
      )}
      {state.interactionError && (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">
          {state.interactionError}
        </p>
      )}
      <div aria-live="polite" className="space-y-2">
        {state.undos.map(entry => (
          <div
            key={entry.operationId}
            className="flex flex-wrap items-center gap-3 rounded-xl border p-3"
            role="status"
          >
            <span className="break-words">
              {entry.title}：
              {entry.phase === "hidden"
                ? `通知已隱藏，可於 ${Math.max(0, Math.ceil(((entry.deadline ?? 0) - Date.now()) / 1000))} 秒內撤銷`
                : entry.phase === "expired"
                  ? "通知已隱藏，撤銷期限已過"
                  : "處理結果尚未確認，請查看通知或重新整理"}
            </span>
            {entry.phase === "hidden" && (
              <Button
                ref={entry.operationId === newestUndo ? undoFocus : undefined}
                variant="outline"
                aria-label={`撤銷隱藏 ${entry.title}`}
                disabled={blocked || (entry.deadline ?? 0) <= Date.now()}
                onClick={() => void controller.restore(entry.id)}
              >
                撤銷
              </Button>
            )}
            {["hide_unknown", "restore_unknown"].includes(entry.phase) && (
              <Button
                type="button"
                variant="outline"
                disabled={state.busy}
                onClick={() => void controller.read()}
              >
                查看通知
              </Button>
            )}
          </div>
        ))}
      </div>
      <RecoverableSection
        phase={state.readPhase}
        hasConfirmedData={state.confirmed}
        failureKind={state.readError}
        resourceLabel="通知"
        pending={state.readPending}
        resetKey={controller.queryKey()}
        onRetryRead={() => controller.retryRead()}
        onBack={() => navigate("/dashboard")}
      >
        <div className="space-y-3">
          {hasSecondary && (
            <Button
              variant="outline"
              className="w-full justify-between"
              aria-expanded={showSecondary}
              onClick={() => setShowSecondary(!showSecondary)}
            >
              {showSecondary ? "收起已讀服務通知" : "展開已讀服務通知"}
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {items.map(row => {
            const display = notificationDisplay(row.type);
            const Icon = {
              package: Package,
              truck: Truck,
              "shopping-bag": ShoppingBag,
              receipt: Receipt,
              bell: Bell,
            }[display.icon];
            const unresolved = state.undos.some(entry => entry.id === row.id);
            return (
              <Card
                key={row.id}
                className={`min-h-12 ${!row.isRead ? "border-primary/30 bg-primary/5" : ""}`}
              >
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div
                      className="h-10 w-10 rounded-xl shrink-0 flex items-center justify-center"
                      style={{
                        color: display.color,
                        backgroundColor: display.background,
                      }}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-2">
                        <span
                          className="rounded-full px-2 py-1 text-sm font-medium"
                          style={{
                            color: display.color,
                            backgroundColor: display.background,
                          }}
                        >
                          {display.label}
                        </span>
                        <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                          {!row.isRead && (
                            <span
                              className="h-2 w-2 rounded-full bg-red-500"
                              aria-hidden="true"
                            />
                          )}
                          {row.isRead ? "已讀" : "未讀"}
                        </span>
                      </div>
                      <h2 className="font-medium text-base">{row.title}</h2>
                      <p className="text-base text-muted-foreground mt-1 whitespace-pre-wrap break-words">
                        {row.message}
                      </p>
                      <p className="text-sm text-muted-foreground mt-2">
                        {notificationDateLabel(row.createdAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      aria-label={`查看通知 ${row.title}，${row.isRead ? "已讀" : "未讀"}`}
                      disabled={blocked || unresolved}
                      onClick={() => void controller.open(row)}
                    >
                      {notificationDestination(row.link)
                        ? "查看相關紀錄"
                        : "查看通知"}
                    </Button>
                    <Button
                      variant="outline"
                      aria-label={`刪除通知 ${row.title}`}
                      disabled={blocked || unresolved}
                      onClick={() => void controller.hide(row)}
                    >
                      <Trash2 className="h-4 w-4 mr-1" aria-hidden="true" />
                      刪除
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {state.rows.length === 0 && (
            <div className="text-center py-12">
              <Bell
                className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4"
                aria-hidden="true"
              />
              <p>
                {state.cursor
                  ? "本頁通知已更新，請返回第一頁或重新整理。"
                  : state.total === 0
                    ? state.filter === "unread"
                      ? "目前沒有未讀通知"
                      : "暫無通知"
                    : "有新通知，請重新整理查看。"}
              </p>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            符合篩選的通知共 {state.total} 則
          </p>
          <nav aria-label="通知分頁" className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={state.readPending || state.previous.length === 0}
              onClick={() => void controller.previous()}
            >
              上一頁
            </Button>
            <span className="self-center">
              第 {state.previous.length + 1} 頁
            </span>
            <Button
              variant="outline"
              disabled={state.readPending || !state.hasMore}
              onClick={() => void controller.next()}
            >
              下一頁
            </Button>
            <Button
              variant="outline"
              disabled={state.readPending}
              onClick={() => void controller.first()}
            >
              返回第一頁
            </Button>
          </nav>
        </div>
      </RecoverableSection>
    </div>
  );
}
