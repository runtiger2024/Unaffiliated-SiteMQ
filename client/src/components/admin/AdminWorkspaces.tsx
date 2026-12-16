import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type AdminWorkSection = { id: string; label: string; content: ReactNode };

export function AdminWorkSections({ sections, initial, active, onSelect, beforeSelect, disabled = false, label = "選擇工作", children }: {
  sections: readonly AdminWorkSection[];
  initial?: string;
  active?: string;
  onSelect?: (id: string) => void;
  beforeSelect?: (next: string, current: string) => boolean;
  disabled?: boolean;
  label?: string;
  children?: ReactNode;
}) {
  const [selected, setSelected] = useState(initial ?? sections[0]?.id ?? "");
  const current = active ?? selected;
  const prefix = useId();
  return <div className="min-w-0 space-y-4" data-admin-workspace>
    <nav className="relative flex flex-wrap gap-2 rounded-lg border bg-background p-3" aria-label={label}>
      {sections.map(section => <Button key={section.id} id={`${prefix}-${section.id}-tab`} type="button" variant={current === section.id ? "default" : "outline"} className="min-h-11 max-w-full whitespace-normal text-left" aria-pressed={current === section.id} aria-controls={`${prefix}-${section.id}-panel`} disabled={disabled} onClick={() => {
        if (section.id === current || disabled || beforeSelect?.(section.id, current) === false) return;
        if (active === undefined) setSelected(section.id);
        onSelect?.(section.id);
      }}>{section.label}</Button>)}
    </nav>
    {children}
    {sections.map(section => <section key={section.id} id={`${prefix}-${section.id}-panel`} aria-labelledby={`${prefix}-${section.id}-tab`} hidden={current !== section.id} inert={current !== section.id ? true : undefined} className="min-w-0 space-y-4" data-admin-work-panel={section.id}>{section.content}</section>)}
  </div>;
}

export function AdminActionBar({ children, status }: { children: ReactNode; status?: ReactNode }) {
  return <div className="sticky bottom-0 z-10 space-y-2 rounded-lg border bg-background p-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
    {status ? <div role="status" aria-live="polite" className="text-sm">{status}</div> : null}
    <div className="flex flex-wrap items-center gap-2">{children}</div>
  </div>;
}

export function useAdminLeaveGuard(dirty: boolean, blocked = false) {
  const current = useRef({ dirty, blocked });
  current.current = { dirty, blocked };
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!current.current.dirty && !current.current.blocked) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, []);
  return () => {
    if (current.current.blocked) return false;
    return !current.current.dirty || window.confirm("尚有未儲存內容，確定離開？");
  };
}

export function AdminRecordShell({ title, summary, children, actions, onBack, dirty = false, blocked = false, backLabel = "返回清單" }: {
  title: ReactNode;
  summary?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  onBack: () => void;
  dirty?: boolean;
  blocked?: boolean;
  backLabel?: string;
}) {
  const canLeave = useAdminLeaveGuard(dirty, blocked);
  return <section className="min-w-0 space-y-4" data-admin-record>
    <header className="relative space-y-3 rounded-lg border bg-background p-4">
      <Button type="button" variant="outline" className="min-h-11 whitespace-normal" disabled={blocked} onClick={() => { if (canLeave()) onBack(); }}>{backLabel}</Button>
      <h2 className="break-words text-xl font-semibold">{title}</h2>
      {summary ? <div className="break-words text-sm text-muted-foreground">{summary}</div> : null}
      {blocked ? <p role="alert" className="text-sm">操作尚未完成或結果待確認，請先核對原紀錄。</p> : null}
    </header>
    <div className="min-w-0 space-y-4">{children}</div>
    {actions ? <AdminActionBar>{actions}</AdminActionBar> : null}
  </section>;
}

export function AdminRuleHelp({ title = "使用說明", children }: { title?: string; children: ReactNode }) {
  return <details className="rounded-lg border p-3 text-sm">
    <summary className="cursor-pointer font-medium">？ {title}</summary>
    <div className="mt-3 space-y-2 whitespace-pre-wrap leading-relaxed">{children}</div>
  </details>;
}

export type AdminSettingEntry = { id: string; label: string; group: string; description?: string };

export function AdminSettingsIndex({ entries, onSelect }: { entries: readonly AdminSettingEntry[]; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const groups = [...new Set(entries.map(entry => entry.group))];
  const needle = query.trim().toLocaleLowerCase();
  const matches = entries.filter(entry => (!group || entry.group === group) && (!needle || `${entry.label} ${entry.description ?? ""} ${entry.group}`.toLocaleLowerCase().includes(needle)));
  return <section className="min-w-0 space-y-4" aria-label="設定分類與搜尋">
    <Input aria-label="搜尋設定" placeholder="搜尋設定名稱" value={query} onChange={event => setQuery(event.target.value)} className="min-h-11" />
    <nav aria-label="設定分類" className="flex flex-wrap gap-2">
      {["", ...groups].map(value => <Button key={value} type="button" variant={group === value ? "default" : "outline"} aria-pressed={group === value} className="min-h-11 whitespace-normal" onClick={() => setGroup(value)}>{value || "全部設定"}</Button>)}
    </nav>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {matches.map(entry => <Button key={entry.id} type="button" variant="outline" className="h-auto min-h-16 min-w-0 flex-col items-start whitespace-normal p-4 text-left" onClick={() => onSelect(entry.id)}>
        <span className="font-medium">{entry.label}</span>
        <span className="text-xs font-normal text-muted-foreground">{entry.group}{entry.description ? ` · ${entry.description}` : ""}</span>
      </Button>)}
    </div>
    {matches.length === 0 ? <p className="text-sm text-muted-foreground">沒有符合的設定。</p> : null}
  </section>;
}
