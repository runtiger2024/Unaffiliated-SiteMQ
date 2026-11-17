import { startTransition, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Calculator, ClipboardPlus, Package, Truck, ShoppingBag, MessageCircle, Loader2 } from "lucide-react";
import { BRAND_PALETTE } from "@shared/brandVisuals";
import { trpc } from "@/lib/trpc";
import { loadHomeMemberMetrics } from "@/lib/homeMemberMetrics";
import { startWebHomeMetricsRefresh } from "@/lib/homeMetricsRefresh";

export type HomeMetric = { value: number | null; status: string };
export type HomeMetrics = { pendingInfo: HomeMetric; readyToShip: HomeMetric };
export const homeMetricText = (metric: HomeMetric) => metric.status === "ready" && typeof metric.value === "number" && Number.isSafeInteger(metric.value) && metric.value >= 0 ? metric.value.toLocaleString("zh-TW") : "待更新";

export function HomeServiceHub({ mallEnabled, onMemberAction, onCalculate, onMall }: { mallEnabled: boolean; onMemberAction: (route: string) => void; onCalculate: () => void; onMall: () => void }) {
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
    { label: "包裹預報", icon: ClipboardPlus, color: BRAND_PALETTE.blue, background: BRAND_PALETTE.blueTint, action: () => onMemberAction("/dashboard/packages?prealert=1") },
    { label: "我的包裹", icon: Package, color: BRAND_PALETTE.orange, background: BRAND_PALETTE.orangeTint, action: () => onMemberAction("/dashboard/packages") },
    { label: "運費試算", icon: Calculator, color: BRAND_PALETTE.violet, background: BRAND_PALETTE.violetTint, action: onCalculate },
    { label: "我的集運", icon: Truck, color: BRAND_PALETTE.green, background: BRAND_PALETTE.greenTint, action: () => onMemberAction("/dashboard/shipments") },
    { label: "採購商城", icon: ShoppingBag, color: BRAND_PALETTE.ink, background: BRAND_PALETTE.cream, action: onMall, disabled: !mallEnabled },
  ];
  return <section aria-label="常用服務" className="rounded-2xl border bg-white p-3 sm:p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {actions.filter(item => !item.disabled).map(({ label, icon: Icon, color, background, action }) => <button key={label} type="button" aria-label={label} aria-busy={opening === label} onClick={event => activate(label, action, event)} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:active:scale-[0.97] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color, background }}>{opening === label ? <Loader2 aria-hidden="true" className="h-6 w-6 motion-safe:animate-spin" /> : <Icon aria-hidden="true" className="h-6 w-6" />}</span><span>{label}</span></button>)}
      <a aria-label="聯絡客服" aria-busy={opening === "聯絡客服"} href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer" onClick={event => { if (!beginFeedback("聯絡客服", event)) event.preventDefault(); }} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.97] hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: BRAND_PALETTE.blue, background: BRAND_PALETTE.creamSoft }}>{opening === "聯絡客服" ? <Loader2 aria-hidden="true" className="h-6 w-6 motion-safe:animate-spin" /> : <MessageCircle aria-hidden="true" className="h-6 w-6" />}</span><span>聯絡客服</span></a>
    </div>
    <span role="status" aria-live="polite" className="sr-only">{opening ? `正在開啟${opening}` : ""}</span>
  </section>;
}

export function HomeMemberPanel({ accountId, onNavigate }: { accountId: number | null; onNavigate: (route: string) => void }) {
  const utils = trpc.useUtils();
  const currentScope = useRef(accountId); currentScope.current = accountId;
  const refresh = useRef<(() => Promise<void>) | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [data, setData] = useState<{ scope: number; metrics: HomeMetrics; unread: HomeMetric } | null>(null);
  useEffect(() => {
    if (accountId === null) return;
    let active = true;
    setData(null);
    setRefreshFailed(false);
    const stale: HomeMetric = { value: null, status: "error" };
    const controller = startWebHomeMetricsRefresh(async () => {
      if (!active || currentScope.current !== accountId) return;
      setRefreshing(true);
      const [metrics, unread] = await Promise.all([
        // Direct authenticated reads do not share another account's query-cache promise.
        loadHomeMemberMetrics((input) => utils.client.packages.list.query(input)).catch((): HomeMetrics => ({ pendingInfo: stale, readyToShip: stale })),
        utils.client.notifications.unreadCount.query().then((value): HomeMetric => Number.isSafeInteger(value.unreadCount) && value.unreadCount >= 0 ? { value: value.unreadCount, status: "ready" } : stale).catch(() => stale),
      ]);
      if (!active || currentScope.current !== accountId) return;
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
  }, [accountId, utils]);
  if (accountId === null) return null;
  const current = data?.scope === accountId ? data : null;
  const fallback: HomeMetric = { value: null, status: "loading" };
  const cards = [
    { label: "待補件", metric: current?.metrics.pendingInfo ?? fallback, route: "/dashboard/packages" },
    { label: "可集運", metric: current?.metrics.readyToShip ?? fallback, route: "/dashboard/shipments?create=1" },
    { label: "未讀通知", metric: current?.unread ?? fallback, route: "/dashboard/notifications" },
  ];
  return <section aria-label="會員待辦" className="rounded-2xl border bg-white p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2">{cards.map(card => <button type="button" key={card.label} aria-label={card.label} onClick={() => onNavigate(card.route)} className="group min-h-24 rounded-xl px-2 py-3 text-center hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-[0.98]"><span className="block text-sm text-muted-foreground">{card.label}</span><span className="mt-2 block text-xl font-black sm:text-2xl" style={{ color: BRAND_PALETTE.blue }}>{homeMetricText(card.metric)}</span></button>)}</div>
    {refreshFailed || cards.some(card => card.metric.status !== "ready") ? <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span role="status">{current && refreshFailed ? "資料待更新；有數字的項目顯示上次已確認數量。" : "資料待更新，請稍後重試。"}</span><button type="button" disabled={refreshing} className="min-h-12 px-3 font-bold text-primary disabled:opacity-60" onClick={() => { void refresh.current?.(); }}>{refreshing ? "更新中…" : "更新待辦"}</button></div> : <p className="mt-2 text-xs text-muted-foreground" role="status">{refreshing ? "正在更新數字，您可繼續操作。" : "集運前仍須核對包裹狀態與倉庫。"}</p>}
  </section>;
}
