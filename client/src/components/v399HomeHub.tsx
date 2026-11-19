import { startTransition, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Calculator, ClipboardPlus, Package, Truck, ShoppingBag, MessageCircle, Loader2 } from "lucide-react";
import { BRAND_PALETTE } from "@shared/brandVisuals";
import { trpc } from "@/lib/trpc";
import { loadWHHomeMetrics, resolveWHHomeNextStep, type LatestHomeMetrics } from "@/lib/v402WH/homeNextStep";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { ReadFreshness } from "@/components/OperationFeedback";
import type { PreferredHomeEntry } from "@/lib/homeEntryPreferenceStore";
import { startWebHomeMetricsRefresh } from "@/lib/homeMetricsRefresh";

export type HomeMetric = { value: number | null; status: string };
export type HomeMetrics = { pendingInfo: HomeMetric; readyToShip: HomeMetric };
export const homeMetricText = (metric: HomeMetric) => metric.status === "ready" && typeof metric.value === "number" && Number.isSafeInteger(metric.value) && metric.value >= 0 ? metric.value.toLocaleString("zh-TW") : "待更新";

export function HomeServiceHub({ mallEnabled, onMemberAction, onCalculate, onMall, preferredEntry = null }: { mallEnabled: boolean; onMemberAction: (route: string) => void; onCalculate: () => void; onMall: () => void; preferredEntry?: PreferredHomeEntry }) {
  const [opening, setOpening] = useState<string | null>(null);
  const openingRef = useRef<string | null>(null);
  const timer = useRef<number | null>(null);
  const mounted = useRef(true);
  const stopFeedback = () => {
    if (timer.current !== null && typeof window !== "undefined") window.clearTimeout(timer.current);
    timer.current = null; openingRef.current = null;
    if (mounted.current) setOpening(null);
  };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; stopFeedback(); };
  }, []);
  const beginFeedback = (label: string, event?: React.MouseEvent<HTMLElement>) => {
    // Keyboard and modified-link navigation remain instantaneous and native.
    if (!event || event.detail === 0 || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return true;
    if (!mounted.current || openingRef.current === label) return false;
    stopFeedback(); openingRef.current = label;
    // Commit acknowledgement before an immediate external-store router update unmounts this hub.
    flushSync(() => setOpening(label));
    // A bounded press acknowledgement, never a fake network progress bar.
    if (typeof window !== "undefined" && typeof window.setTimeout === "function") timer.current = window.setTimeout(stopFeedback, 650);
    return true;
  };
  const activate = (label: string, action: () => void, event?: React.MouseEvent<HTMLElement>) => {
    if (!beginFeedback(label, event)) return;
    try { startTransition(action); } catch (error) { stopFeedback(); throw error; }
  };
  const actions = [
    { id: "prealert", label: "包裹預報", icon: ClipboardPlus, color: BRAND_PALETTE.blue, background: BRAND_PALETTE.blueTint, action: () => onMemberAction("/dashboard/packages?prealert=1") },
    { id: "packages", label: "我的包裹", icon: Package, color: BRAND_PALETTE.orange, background: BRAND_PALETTE.orangeTint, action: () => onMemberAction("/dashboard/packages") },
    { id: "calculator", label: "運費試算", icon: Calculator, color: BRAND_PALETTE.violet, background: BRAND_PALETTE.violetTint, action: onCalculate },
    { id: "shipments", label: "我的集運", icon: Truck, color: BRAND_PALETTE.green, background: BRAND_PALETTE.greenTint, action: () => onMemberAction("/dashboard/shipments") },
    { id: "mall", label: "採購商城", icon: ShoppingBag, color: BRAND_PALETTE.ink, background: BRAND_PALETTE.cream, action: onMall, disabled: !mallEnabled },
  ];
  return <section aria-label="常用服務" className="rounded-2xl border bg-white p-3 sm:p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {[...actions.filter(item => item.id === preferredEntry), ...actions.filter(item => item.id !== preferredEntry)].filter(item => !item.disabled).map(({ label, icon: Icon, color, background, action }) => <button key={label} type="button" aria-label={label} aria-busy={opening === label} onClick={event => activate(label, action, event)} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.97] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color, background }}>{opening === label ? <Loader2 aria-hidden="true" className="h-6 w-6 motion-safe:animate-spin" /> : <Icon aria-hidden="true" className="h-6 w-6" />}</span><span>{label}</span></button>)}
      <a aria-label="聯絡客服" aria-busy={opening === "聯絡客服"} href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer" onClick={event => { if (!beginFeedback("聯絡客服", event)) event.preventDefault(); }} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.97] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: BRAND_PALETTE.blue, background: BRAND_PALETTE.creamSoft }}>{opening === "聯絡客服" ? <Loader2 aria-hidden="true" className="h-6 w-6 motion-safe:animate-spin" /> : <MessageCircle aria-hidden="true" className="h-6 w-6" />}</span><span>聯絡客服</span></a>
    </div>
    <span role="status" aria-live="polite" className="sr-only">{opening ? `正在開啟${opening}` : ""}</span>
  </section>;
}

export function HomeMemberPanel({ accountId, onNavigate }: { accountId: number | null; onNavigate: (route: string) => void }) {
  const utils = trpc.useUtils();
  const session = useWHSession();
  const scopeKey = `${accountId}:${session.epoch}`;
  const currentScope = useRef(accountId); currentScope.current = accountId;
  const refresh = useRef<(() => Promise<void>) | null>(null);
  const [latest, setLatest] = useState<{ key: string; value: LatestHomeMetrics } | null>(null);
  const [readAt, setReadAt] = useState<{ key: string; pendingInfo: string | null; readyToShip: string | null; unread: string | null } | null>(null);
  const navLock = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [data, setData] = useState<{ scope: number; metrics: HomeMetrics; unread: HomeMetric } | null>(null);
  useEffect(() => {
    if (accountId === null || session.accountId !== accountId) return;
    let active = true;
    setData(null); setLatest(null); setReadAt(null); navLock.current = false;
    setRefreshFailed(false);
    const stale: HomeMetric = { value: null, status: "error" };
    const controller = startWebHomeMetricsRefresh(async () => {
      if (!active || currentScope.current !== accountId || !isCurrentWebSession(session)) return;
      setRefreshing(true);
      const [metrics, unread] = await Promise.all([
        // Direct authenticated reads do not share another account's query-cache promise.
        loadWHHomeMetrics((input) => utils.client.packages.list.query(input)).catch((): HomeMetrics => ({ pendingInfo: stale, readyToShip: stale })),
        utils.client.notifications.unreadCount.query().then((value): HomeMetric => Number.isSafeInteger(value.unreadCount) && value.unreadCount >= 0 ? { value: value.unreadCount, status: "ready" } : stale).catch(() => stale),
      ]);
      if (!active || currentScope.current !== accountId || !isCurrentWebSession(session)) return;
      setLatest({ key: scopeKey, value: { ...metrics, unread } });
      const now = new Date().toISOString();
      setReadAt(previous => ({ key: scopeKey, pendingInfo: metrics.pendingInfo.status === "ready" ? now : previous?.key === scopeKey ? previous.pendingInfo : null, readyToShip: metrics.readyToShip.status === "ready" ? now : previous?.key === scopeKey ? previous.readyToShip : null, unread: unread.status === "ready" ? now : previous?.key === scopeKey ? previous.unread : null }));
      const failed = [metrics.pendingInfo, metrics.readyToShip, unread].some(metric => metric.status !== "ready");
      setData(previous => {
        const prior = previous?.scope === accountId ? previous : null;
        const retain = (next: HomeMetric, old?: HomeMetric) => next.status === "ready" ? next : old?.status === "ready" ? old : next;
        return { scope: accountId, metrics: { pendingInfo: retain(metrics.pendingInfo, prior?.metrics.pendingInfo), readyToShip: retain(metrics.readyToShip, prior?.metrics.readyToShip) }, unread: retain(unread, prior?.unread) };
      });
      setRefreshFailed(failed);
      setRefreshing(false);
    });
    refresh.current = controller.refresh;
    return () => { active = false; refresh.current = null; controller.stop(); };
  }, [accountId, utils, scopeKey]);
  if (accountId === null || session.accountId !== accountId) return null;
  const current = latest?.key === scopeKey && data?.scope === accountId ? data : null;
  const next = resolveWHHomeNextStep(latest?.key === scopeKey ? latest.value : null, refreshing);
  const fallback: HomeMetric = { value: null, status: "loading" };
  const cards = [
    { label: "待補件", metric: current?.metrics.pendingInfo ?? fallback, route: "/dashboard/packages?quickFilter=pending_info", readAt: readAt?.key === scopeKey ? readAt.pendingInfo : null },
    { label: "可集運", metric: current?.metrics.readyToShip ?? fallback, route: "/dashboard/packages?quickFilter=ready_to_ship", readAt: readAt?.key === scopeKey ? readAt.readyToShip : null },
    { label: "未讀通知", metric: current?.unread ?? fallback, route: "/dashboard/notifications", readAt: readAt?.key === scopeKey ? readAt.unread : null },
  ];
  return <section aria-label="會員待辦" className="rounded-2xl border bg-white p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2">{cards.map(card => <button type="button" key={card.label} aria-label={card.label} onClick={() => { if (isCurrentWebSession(session)) onNavigate(card.route); }} className="group min-h-24 rounded-xl px-2 py-3 text-center hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"><span className="block text-sm text-muted-foreground">{card.label}</span><span className="mt-2 block text-xl font-black sm:text-2xl" style={{ color: BRAND_PALETTE.blue }}>{homeMetricText(card.metric)}</span><ReadFreshness showReadTime={false} lastFetchedAt={card.readAt} /></button>)}</div>
    {refreshFailed || cards.some(card => card.metric.status !== "ready") ? <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span role="status">{current && refreshFailed ? "資料待更新；有數字的項目顯示上次已確認數量。" : "資料待更新，請稍後重試。"}</span><button type="button" disabled={refreshing} className="min-h-12 px-3 font-bold text-primary disabled:opacity-60" onClick={() => { void refresh.current?.(); }}>{refreshing ? "更新中…" : "更新待辦"}</button></div> : <p className="mt-2 text-xs text-muted-foreground" role="status">{refreshing ? "正在更新數字，您可繼續操作。" : "集運前仍須核對包裹狀態與倉庫。"}</p>}
    <div aria-label="建議下一步" className="mt-3 border-t pt-3"><h3 className="font-bold">建議下一步</h3><p role="status">{next.text}</p><button type="button" className="min-h-12 px-3 font-bold text-primary" disabled={refreshing && !next.route} onClick={() => { if (!isCurrentWebSession(session)) return; if (next.route) { if (navLock.current) return; navLock.current = true; onNavigate(next.route); } else void refresh.current?.(); }}>{next.label}</button></div>
  </section>;
}
