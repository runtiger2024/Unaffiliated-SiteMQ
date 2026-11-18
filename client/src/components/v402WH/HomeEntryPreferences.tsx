import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { HOME_ENTRY_PREFERENCE_KEY, homeEntryPreferenceStore, type PreferredHomeEntry } from '@/lib/homeEntryPreferenceStore';
import { isCurrentWebSession } from '@/lib/v402W0/session';
import { useWHSession } from '@/lib/v402WH/useWHRead';
export function HomeEntryPreferences({ children }: { children: (entry: PreferredHomeEntry) => React.ReactNode }) {
  const scope = useWHSession(); const key = `${scope.accountId}:${scope.epoch}`;
  const [state, setState] = useState<{ key: string; entry: PreferredHomeEntry; draft: PreferredHomeEntry; editing: boolean; message: string }>({ key: '', entry: null, draft: null, editing: false, message: '' });
  const [busy, setBusy] = useState(false); const flight = useRef(false); const alive = useRef(true); const generation = useRef(0);
  useEffect(() => { alive.current = true; const turn = ++generation.current; flight.current = false; setBusy(false); setState({ key, entry: null, draft: null, editing: false, message: '' });
    const load = async () => { if (scope.accountId === null) return; try { const entry = await homeEntryPreferenceStore.read(scope); if (alive.current && turn === generation.current && isCurrentWebSession(scope)) setState({ key, entry, draft: entry, editing: false, message: '' }); } catch { if (alive.current && turn === generation.current && isCurrentWebSession(scope)) setState(s => ({ ...s, message: '入口偏好暫時無法讀取，您仍可使用所有入口。' })); } };
    void load(); const storage = (event: StorageEvent) => { if (event.key === HOME_ENTRY_PREFERENCE_KEY) { setState({ key, entry: null, draft: null, editing: false, message: '' }); void load(); } };
    window.addEventListener('storage', storage); return () => { alive.current = false; generation.current++; window.removeEventListener('storage', storage); };
  }, [key]);
  const current = state.key === key ? state : { key, entry: null, draft: null, editing: false, message: '' };
  const save = async (entry: PreferredHomeEntry) => { if (!isCurrentWebSession(scope) || !alive.current || flight.current) return; flight.current = true; setBusy(true); const turn = generation.current;
    try { await homeEntryPreferenceStore.save(entry, scope); if (alive.current && turn === generation.current && isCurrentWebSession(scope)) setState({ key, entry, draft: entry, editing: false, message: '已保存常用入口。' }); }
    catch { if (alive.current && turn === generation.current && isCurrentWebSession(scope)) setState(s => ({ ...s, message: '暫時無法保存，請稍後再試。' })); }
    finally { if (alive.current && turn === generation.current && isCurrentWebSession(scope)) { flight.current = false; setBusy(false); } }
  };
  return <>{children(current.entry)}{scope.accountId !== null && <section aria-label="首頁入口偏好" className="rounded-xl border bg-white p-3 space-y-2"><p className="text-sm">僅記住此裝置；登出後清除。不會隱藏其他入口。</p>{current.editing ? <><fieldset disabled={busy}><legend>選擇常用入口</legend>{([[null, '維持原順序'], ['prealert', '包裹預報'], ['packages', '我的包裹'], ['shipments', '我的集運']] as const).map(([entry, label]) => <label key={label} className="inline-flex min-h-12 items-center gap-2 mr-4"><input type="radio" name="home-entry" checked={current.draft === entry} onChange={() => { if (isCurrentWebSession(scope)) setState(s => ({ ...s, draft: entry })); }} />{label}</label>)}</fieldset><Button busy={busy} onClick={() => void save(current.draft)}>保存常用入口</Button><Button variant="outline" disabled={busy} onClick={() => setState(s => ({ ...s, draft: s.entry, editing: false }))}>取消</Button><Button variant="outline" disabled={busy} onClick={() => void save(null)}>恢復原順序</Button></> : <Button variant="outline" onClick={() => setState(s => ({ ...s, editing: true, draft: s.entry }))}>設定常用入口</Button>}<p role="status" aria-live="polite">{current.message}</p></section>}</>;
}
