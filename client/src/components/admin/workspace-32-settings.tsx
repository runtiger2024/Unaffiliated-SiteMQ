import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AdminSettingsIndex, AdminRecordShell } from "./AdminWorkspaces";
import { ADMIN_SETTINGS_TABS } from "@/lib/adminContentNavigation";

export const SETTINGS32_ENTRIES = [
  { id: "company", label: "公司資訊", group: "公司與收款", description: "公司資料與網站網址分別儲存", scope: "公司資訊與網站網址各自保存，不互相覆寫。" },
  { id: "warehouse", label: "倉庫設定", group: "公司與收款", description: "會員寄件用的倉庫資訊", scope: "只保存會員寄件用倉庫資訊；倉庫作業與授權不變。" },
  { id: "bank", label: "銀行帳戶", group: "公司與收款", description: "銀行轉帳的收款資訊", scope: "只保存收款銀行帳戶，不變更付款開放狀態。" },
  { id: "member", label: "會員設定", group: "會員與交易", description: "會員與原推薦設定", scope: "只保存本項會員設定；不改會員年費、期限或原回饋規則。" },
  { id: "features", label: "功能設定", group: "會員與交易", description: "付款與會員功能是否開放", scope: "一般功能與會員新功能各自保存；金流連線、會員設定與獎勵規則不在本項保存。" },
  { id: "wallet_disclaimer", label: "儲值聲明", group: "會員與交易", description: "原錢包儲值聲明內容", scope: "只保存原儲值聲明文字，不開放提款或新增儲值流程。" },
  { id: "fee_reasons", label: "費用調整原因", group: "會員與交易", description: "費用調整的快選文字", scope: "只保存費用調整原因清單，不變更已成立訂單或費率。" },
  { id: "payment_api", label: "付款服務連線", group: "會員與交易", description: "綠界／藍新唯一維護頁與豐收款設定", scope: "綠界與藍新連線到金流渠道設定維護；本項只保存豐收款原設定。付款開放仍在功能設定。" },
  { id: "announcement", label: "公告管理", group: "內容與通知", description: "首頁公告內容與預覽", scope: "只保存首頁公告與其啟用狀態，保留原公告格式及核對方式。" },
  { id: "logistics_tutorial", label: "物流教學", group: "內容與通知", description: "網站與 App 共用教學內容", scope: "只保存物流教學內容與段落順序，不改預報與入庫規則。" },
  { id: "disclaimer", label: "免責聲明", group: "內容與通知", description: "集運前的責任說明", scope: "只保存原免責聲明條款，不改舊單同意紀錄。" },
  { id: "push_templates", label: "LINE 推播模板", group: "內容與通知", description: "原事件通知文字；通知開關仍在 LINE 管理", scope: "一次保存選中的事件模板；LINE 連線、通知開關、排程與群發仍在原入口。" },
  { id: "ranking", label: "榜單核對", group: "內容與通知", description: "唯讀查閱原帳本排行", scope: "唯讀核對原榜單，不發放獎勵、不調整會員資格。", readonly: true },
  { id: "procurement", label: "傢俱代購（歷史封存）", group: "內容與通知", description: "僅查閱原設定與歷史入口", scope: "歷史封存，只供查閱；不重新開放傢俱代購。", readonly: true },
  { id: "smtp", label: "Email 設定", group: "郵件與圖片服務", description: "郵件連線與原測試寄信", scope: "只保存 SMTP 連線設定；測試寄信需另外明確操作。" },
  { id: "cloudinary", label: "Cloudinary", group: "郵件與圖片服務", description: "圖片上傳連線", scope: "只保存圖片上傳連線設定；連線測試需另外明確操作。" },
] as const;

export function readSettings32Hash(hash: string): string {
  const id = hash.startsWith("#") ? hash.slice(1) : hash;
  return (ADMIN_SETTINGS_TABS as readonly string[]).includes(id) ? id : "";
}
export function settings32CanLeave(dirty: boolean, blocked: boolean, confirm: () => boolean): boolean {
  return !blocked && (!dirty || confirm());
}
export function settings32Snapshot(value: unknown): string {
  return JSON.stringify(value, (_key, current) => current && typeof current === "object" && !Array.isArray(current)
    ? Object.fromEntries(Object.keys(current).sort().map(key => [key, current[key]])) : current);
}
export type Settings32State = { dirty: boolean; blocked: boolean; message: string };
type Registry = Record<string, Settings32State>;
const Settings32Context = createContext<{
  active: string; visited: ReadonlySet<string>; states: Registry;
  select: (id: string) => void;
  report: (key: string, state: Settings32State | null) => void;
} | null>(null);
function useSettings32() {
  const context = useContext(Settings32Context);
  if (!context) throw new Error("缺少設定工作區");
  return context;
}
export function Workspace32Provider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(() => readSettings32Hash(typeof window === "undefined" ? "" : window.location.hash));
  const [visited, setVisited] = useState(() => new Set(active ? [active] : []));
  const [states, setStates] = useState<Registry>({});
  const current = useRef({ active, states });
  current.current = { active, states };
  const report = useCallback((key: string, state: Settings32State | null) => setStates(previous => {
    if (!state) { if (!(key in previous)) return previous; const next = { ...previous }; delete next[key]; return next; }
    const old = previous[key];
    if (old?.dirty === state.dirty && old.blocked === state.blocked && old.message === state.message) return previous;
    return { ...previous, [key]: state };
  }), []);
  const canLeave = () => {
    const rows = Object.entries(current.current.states).filter(([key]) => key.split(":")[0] === current.current.active).map(([, value]) => value);
    return settings32CanLeave(rows.some(value => value.dirty), rows.some(value => value.blocked), () => window.confirm("尚有未儲存內容，確定離開？草稿會保留在本頁。"));
  };
  const apply = (id: string) => { setActive(id); if (id) setVisited(previous => new Set([...previous, id])); };
  const select = (id: string) => {
    const next = readSettings32Hash(id);
    if (next === current.current.active || !canLeave()) return;
    window.history.pushState(null, "", window.location.pathname + window.location.search + (next ? "#" + next : ""));
    apply(next);
  };
  useEffect(() => {
    const sync = () => {
      const next = readSettings32Hash(window.location.hash);
      if (next === current.current.active) return;
      if (!canLeave()) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search + (current.current.active ? "#" + current.current.active : ""));
        return;
      }
      apply(next);
    };
    const unload = (event: BeforeUnloadEvent) => {
      if (!Object.values(current.current.states).some(value => value.dirty || value.blocked)) return;
      event.preventDefault(); event.returnValue = "";
    };
    window.addEventListener("hashchange", sync); window.addEventListener("popstate", sync); window.addEventListener("beforeunload", unload);
    return () => { window.removeEventListener("hashchange", sync); window.removeEventListener("popstate", sync); window.removeEventListener("beforeunload", unload); };
  }, []);
  return <Settings32Context.Provider value={{ active, visited, states, select, report }}>{children}</Settings32Context.Provider>;
}
export function Workspace32Index() {
  const context = useSettings32();
  return <div hidden={!!context.active} inert={context.active ? true : undefined}>
    <AdminSettingsIndex entries={SETTINGS32_ENTRIES} onSelect={context.select} />
  </div>;
}
export function Workspace32Panel({ id, children }: { id: string; children: ReactNode }) {
  const context = useSettings32();
  if (!context.visited.has(id)) return null;
  const entry = SETTINGS32_ENTRIES.find(value => value.id === id);
  const rows = Object.entries(context.states).filter(([key]) => key.split(":")[0] === id).map(([, value]) => value);
  const blocked = rows.some(value => value.blocked);
  const dirty = rows.some(value => value.dirty);
  return <section hidden={context.active !== id} inert={context.active !== id ? true : undefined} data-setting-workspace={id} className="min-w-0">
    <AdminRecordShell title={entry?.label ?? id} summary={<><p>{entry?.scope}</p><p role="status">{blocked ? "操作中或結果待確認，請先核對原紀錄。" : entry && "readonly" in entry ? "僅供查閱，沒有保存動作。" : dirty ? "本項有未儲存草稿；選擇其他設定不會清除草稿。" : "本項目前沒有未儲存變更。"}</p>{rows.map((value, index) => value.message ? <p role="status" key={index}>{value.message}</p> : null)}</>} onBack={() => context.select("")} blocked={blocked} backLabel="返回設定索引">
      {children}
    </AdminRecordShell>
  </section>;
}

/** Each original writer reports its own draft and result; no DOM or generic save handler. */
export function useWorkspace32Draft(id: string, value: unknown, ready: boolean, blocked = false, message = "", slot = "draft") {
  const { report, visited } = useSettings32();
  const baseline = useRef<string | null>(null);
  const [, redraw] = useState(0);
  const snapshot = settings32Snapshot(value);
  useEffect(() => { if (ready && baseline.current === null) { baseline.current = snapshot; redraw(version => version + 1); } }, [ready, snapshot]);
  const dirty = baseline.current !== null && baseline.current !== snapshot;
  const key = id + ":" + slot;
  useEffect(() => { report(key, visited.has(id) ? { dirty, blocked, message } : null); }, [report, key, id, visited, dirty, blocked, message]);
  useEffect(() => () => report(key, null), [report, key]);
  const markSaved = (saved: unknown = value) => { baseline.current = settings32Snapshot(saved); redraw(version => version + 1); };
  return { dirty, markSaved };
}
