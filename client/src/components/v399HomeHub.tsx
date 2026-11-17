import { useEffect, useRef, useState } from "react";
import { Calculator, ClipboardPlus, Package, Truck, ShoppingBag, MessageCircle } from "lucide-react";
import { BRAND_PALETTE } from "@shared/brandVisuals";
import { trpc } from "@/lib/trpc";
import { loadHomeMemberMetrics } from "@/lib/homeMemberMetrics";

export type HomeMetric = { value: number | null; status: string };
export type HomeMetrics = { pendingInfo: HomeMetric; readyToShip: HomeMetric };
export const homeMetricText = (metric: HomeMetric) => metric.status === "ready" && typeof metric.value === "number" && Number.isSafeInteger(metric.value) && metric.value >= 0 ? metric.value.toLocaleString("zh-TW") : "待更新";

export function HomeServiceHub({ mallEnabled, onMemberAction, onCalculate, onMall }: { mallEnabled: boolean; onMemberAction: (route: string) => void; onCalculate: () => void; onMall: () => void }) {
  const actions = [
    { label: "包裹預報", icon: ClipboardPlus, color: BRAND_PALETTE.blue, background: BRAND_PALETTE.blueTint, action: () => onMemberAction("/dashboard/packages?prealert=1") },
    { label: "我的包裹", icon: Package, color: BRAND_PALETTE.orange, background: BRAND_PALETTE.orangeTint, action: () => onMemberAction("/dashboard/packages") },
    { label: "運費試算", icon: Calculator, color: BRAND_PALETTE.violet, background: BRAND_PALETTE.violetTint, action: onCalculate },
    { label: "我的集運", icon: Truck, color: BRAND_PALETTE.green, background: BRAND_PALETTE.greenTint, action: () => onMemberAction("/dashboard/shipments") },
    { label: "採購商城", icon: ShoppingBag, color: BRAND_PALETTE.ink, background: BRAND_PALETTE.cream, action: onMall, disabled: !mallEnabled },
  ];
  return <section aria-label="常用服務" className="rounded-2xl border bg-white p-3 sm:p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {actions.filter(item => !item.disabled).map(({ label, icon: Icon, color, background, action }) => <button key={label} type="button" aria-label={label} onClick={action} className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color, background }}><Icon aria-hidden="true" className="h-6 w-6" /></span><span>{label}</span></button>)}
      <a aria-label="聯絡客服" href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer" className="flex min-h-24 min-w-0 flex-col items-center justify-center gap-2 rounded-xl px-1 py-3 text-sm font-bold hover:bg-slate-50 focus-visible:ring-2 focus-visible:ring-blue-500"><span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ color: BRAND_PALETTE.blue, background: BRAND_PALETTE.creamSoft }}><MessageCircle aria-hidden="true" className="h-6 w-6" /></span><span>聯絡客服</span></a>
    </div>
  </section>;
}

export function HomeMemberPanel({ accountId, onNavigate }: { accountId: number | null; onNavigate: (route: string) => void }) {
  const utils = trpc.useUtils();
  const currentScope = useRef(accountId); currentScope.current = accountId;
  const [retry, setRetry] = useState(0);
  const [data, setData] = useState<{ scope: number; metrics: HomeMetrics; unread: HomeMetric } | null>(null);
  useEffect(() => {
    if (accountId === null) return;
    let active = true;
    setData(null);
    const stale: HomeMetric = { value: null, status: "error" };
    void Promise.all([
      loadHomeMemberMetrics((input) => utils.packages.list.fetch(input, { staleTime: 0 })).catch((): HomeMetrics => ({ pendingInfo: stale, readyToShip: stale })),
      utils.client.notifications.unreadCount.query().then((value): HomeMetric => ({ value: value.unreadCount, status: "ready" })).catch(() => stale),
    ]).then(([metrics, unread]) => { if (active && currentScope.current === accountId) setData({ scope: accountId, metrics, unread }); });
    return () => { active = false; };
  }, [accountId, retry, utils]);
  if (accountId === null) return null;
  const current = data?.scope === accountId ? data : null;
  const fallback: HomeMetric = { value: null, status: "loading" };
  const cards = [
    { label: "待補件", metric: current?.metrics.pendingInfo ?? fallback, route: "/dashboard/packages" },
    { label: "可集運", metric: current?.metrics.readyToShip ?? fallback, route: "/dashboard/shipments?create=1" },
    { label: "未讀通知", metric: current?.unread ?? fallback, route: "/dashboard/notifications" },
  ];
  return <section aria-label="會員待辦" className="rounded-2xl border bg-white p-4" style={{ borderColor: BRAND_PALETTE.border }}>
    <div className="grid grid-cols-3 gap-2">{cards.map(card => <button type="button" key={card.label} onClick={() => onNavigate(card.route)} className="min-h-24 rounded-xl px-2 py-3 text-center hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500"><span className="block text-sm text-muted-foreground">{card.label}</span><span className="mt-2 block text-xl font-black sm:text-2xl" style={{ color: BRAND_PALETTE.blue }}>{homeMetricText(card.metric)}</span></button>)}</div>
    {cards.some(card => card.metric.status !== "ready") ? <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>資料待更新，請稍後重試。</span><button type="button" className="min-h-12 px-3 font-bold text-primary" onClick={() => setRetry(value => value + 1)}>更新待辦</button></div> : <p className="mt-2 text-xs text-muted-foreground">集運前仍須核對包裹狀態與倉庫。</p>}
  </section>;
}
