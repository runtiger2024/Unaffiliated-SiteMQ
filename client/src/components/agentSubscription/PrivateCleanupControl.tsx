import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/_core/hooks/useAuth';
import { privacyReceiptInput } from '@shared/privateVerification';
import { privacyTrpc } from './privacyTrpc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Intent = { operationKey: string; limit: number };
const unknownText = '原操作結果待確認；只能查原收據，不重送、不換識別或擴大這次清理範圍。';
function validLimit(text: string): number | null {
  if (!/^\d+$/.test(text)) return null;
  const value = Number(text);
  return Number.isSafeInteger(value) && value >= 1 && value <= 25 ? value : null;
}
function storedIntent(text: string | null): Intent | null {
  if (text === null) return null;
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object') throw new Error('invalid journal');
  const row = value as Record<string, unknown>;
  if (Object.keys(row).sort().join(',') !== 'limit,operationKey' ||
      !privacyReceiptInput.safeParse({ operationKey: row.operationKey }).success ||
      typeof row.limit !== 'number' || validLimit(String(row.limit)) !== row.limit) throw new Error('invalid journal');
  return row as Intent;
}

/** Account/epoch changes unmount all local state; an unresolved owner journal is
 * retained across reloads so reconnecting cannot turn the same intent into a new key. */
export function PrivateCleanupControl() {
  const auth = useAuth();
  const scope = `${auth.user?.id ?? 'none'}:${auth.sessionScope.epoch}:${auth.user?.role ?? 'none'}`;
  const current = useRef(scope);
  current.current = auth.loading ? '' : scope;
  if (auth.loading || auth.user?.role !== 'admin') return <p role="alert"><UiText id="copy.5dbcae0102027f6008b8" fallback={"僅真管理員可人工執行文件清理。"} /></p>;
  const active = () => current.current === scope &&
    (typeof auth.isCurrentSession !== 'function' || auth.isCurrentSession(auth.sessionScope));
  return <ManualCleanup key={scope} accountId={auth.user.id} active={active} />;
}

function ManualCleanup({ accountId, active }: { accountId: number; active: () => boolean }) {
  const utils = privacyTrpc.useUtils();
  const run = privacyTrpc.privateVerification.adminRunRetentionCleanup.useMutation({ retry: false, gcTime: 0 });
  const save = privacyTrpc.privateVerification.adminConfigureCleanup.useMutation({ retry: false, gcTime: 0 });
  const status = privacyTrpc.privateVerification.adminCleanupStatus.useQuery(undefined, { retry: false, refetchOnWindowFocus: false, gcTime: 0 });
  const storageKey = `runpiggy_manual_retention_v1_${accountId}`;
  const [journal, setJournal] = useState<{ intent: Intent | null; ready: boolean }>(() => {
    try { return { intent: storedIntent(window.sessionStorage.getItem(storageKey)), ready: true }; }
    catch { return { intent: null, ready: false }; }
  });
  const [limit, setLimit] = useState('25');
  const [checked, setChecked] = useState(false);
  const [legacyChecked, setLegacyChecked] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const mutex = useRef(false), live = useRef(true), pending = useRef(journal.intent);
  const alive = () => live.current && active();
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; run.reset(); save.reset(); };
  }, []);
  const locked = busy || !!journal.intent || !journal.ready;

  function observeReceipt(receipt: Awaited<ReturnType<typeof utils.client.privateVerification.adminGetRetentionCleanupReceipt.query>>, intent: Intent) {
    if (!alive()) return;
    if (receipt?.operationKey !== intent.operationKey || receipt.state !== 'CONFIRMED' ||
        receipt.retryAllowed !== false || receipt.schedulerInstalled !== false ||
        !Number.isSafeInteger(receipt.deleted) || receipt.deleted === null || receipt.deleted < 0 ||
        receipt.failed !== 0 || receipt.deleted > intent.limit) {
      setMessage(unknownText); return;
    }
    // Removal failure must keep the original intent locked, including after reload.
    try {
      const original = storedIntent(window.sessionStorage.getItem(storageKey));
      if (!original || original.operationKey !== intent.operationKey || original.limit !== intent.limit) throw new Error('journal changed');
      window.sessionStorage.removeItem(storageKey);
      if (window.sessionStorage.getItem(storageKey) !== null) throw new Error('journal not cleared');
      pending.current = null;
      setJournal({ intent: null, ready: true });
      setChecked(false);
      setMessage(`原收據已確認：本次已刪除 ${receipt.deleted} 份逾期文件，失敗 0 份。只代表這次有限人工執行，不代表所有文件或未來已自動刪除。`);
    } catch { setMessage(unknownText); }
  }

  async function execute() {
    if (!alive() || mutex.current || pending.current || locked || !checked) return;
    const value = validLimit(limit);
    if (value === null) { setMessage('請填寫 1–25 的整數份數上限。'); return; }
    mutex.current = true; setBusy(true);
    try {
      // Re-read immediately before dispatch: restored intent always wins over a new key.
      const original = storedIntent(window.sessionStorage.getItem(storageKey));
      if (original) {
        pending.current = original; setJournal({ intent: original, ready: true }); setMessage(unknownText); return;
      }
      if (!globalThis.crypto?.randomUUID) throw new Error('key unavailable');
      const intent = { operationKey: `retention_${globalThis.crypto.randomUUID()}`, limit: value };
      privacyReceiptInput.parse({ operationKey: intent.operationKey });
      const text = JSON.stringify(intent);
      window.sessionStorage.setItem(storageKey, text);
      if (window.sessionStorage.getItem(storageKey) !== text) throw new Error('journal unavailable');
      pending.current = intent; setJournal({ intent, ready: true }); setChecked(false); setMessage('正在人工執行；不可重複按下。');
      const receipt = await run.mutateAsync(intent);
      if (alive()) observeReceipt(receipt, intent);
    } catch {
      if (alive()) {
        if (!pending.current) setJournal({ intent: null, ready: false });
        setMessage(unknownText);
      }
    } finally {
      mutex.current = false;
      if (alive()) { setBusy(false); run.reset(); }
    }
  }

  async function queryOriginal() {
    const intent = pending.current;
    if (!intent || !alive() || mutex.current) return;
    mutex.current = true; setBusy(true);
    try {
      const receipt = await utils.client.privateVerification.adminGetRetentionCleanupReceipt.query({ operationKey: intent.operationKey });
      if (alive()) observeReceipt(receipt, intent);
    } catch { if (alive()) setMessage(unknownText); }
    finally { mutex.current = false; if (alive()) setBusy(false); }
  }

  async function disableLegacy() {
    if (!alive() || mutex.current || locked || !legacyChecked || !status.data || !status.data.enabled || status.error) return;
    mutex.current = true; setBusy(true);
    try {
      await save.mutateAsync({ taskUid: status.data.taskUid, limit: status.data.limit, enabled: false });
      if (alive()) { setLegacyChecked(false); setMessage('已保存關閉既有應用控制；沒有建立新排程，也不表示已刪除文件。'); await status.refetch(); }
    } catch { if (alive()) setMessage('既有控制保存結果待確認；請重新讀取，不自動重送。'); }
    finally { mutex.current = false; if (alive()) { setBusy(false); save.reset(); } }
  }

  return <section className="space-y-3 rounded-xl border p-4">
    <h2>逾期身分與銀行文件清理</h2>
    <p><UiText id="copy.9b408bb6a0a91a6ae6b8" fallback={"依核准且已向本人告知的保存期限，由授權管理員按鍵有限人工執行。期限到期不等於已完成實體刪除；只有原收據確認後才說明本次結果，不承諾自動物理刪除。"} /></p>
    <p><UiText id="copy.c0077ee7858dbab4a6dd" fallback={"只處理逾期身分與本人銀行文件；金融、稅務與稽核紀錄不刪除。不會自動開啟既有控制或建立新排程。"} /></p>
    {!journal.ready && <p role="alert">原操作紀錄無法讀取或保存，禁止新清理；請由授權人員核對原收據。</p>}
    <fieldset disabled={locked} className="space-y-3">
      <label><UiText id="copy.8390b5dda8e6aa23cea4" fallback={"這次最多清理幾份（1–25）"} /><Input aria-label="這次最多清理幾份（1–25）" value={limit} inputMode="numeric" autoComplete="off" onChange={e => { setLimit(e.target.value); setChecked(false); }} /></label>
      <label className="block"><input aria-label="已核准這次有限人工清理" type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} /><UiText id="copy.52a956113fb054482cd9" fallback={"我已取得營運授權，核對告知期限與這次上限；金融、稅務與稽核紀錄不刪除"} /></label>
      <Button disabled={locked || !checked || validLimit(limit) === null} onClick={() => void execute()}>人工執行這次有限清理</Button>
    </fieldset>
    {journal.intent && <div aria-live="polite"><p>{unknownText}</p><p>原操作識別：{journal.intent.operationKey}；原上限：{journal.intent.limit} 份。</p><Button variant="outline" disabled={busy} onClick={() => void queryOriginal()}>只查原清理收據（不重送）</Button></div>}
    <details><summary><UiText id="copy.611dfdb8f2f0e3acdbf8" fallback={"既有應用控制（相容保留，不建立新排程）"} /></summary>
      {status.error || !status.data ? <p role="alert"><UiText id="copy.2241843abd59911d5ff0" fallback={"既有控制狀態待確認，不假裝已啟用或已關閉。"} /></p> : <>
        <p>既有應用控制：{status.data.enabled ? '已允許既有任務' : '關閉'}<UiText id="copy.fd6b70e2d15830efc674" fallback={"。外部執行尚未確認，不代表文件已刪除。"} /></p>
        {status.data.externalBlockers.length > 0 && <p><UiText id="copy.5fb5c85e50363ee6fcb5" fallback={"既有執行條件待營運人員核對；這裡不建立或驗證外部排程。"} /></p>}
        <fieldset disabled={locked || !status.data.enabled}>
          <label><input aria-label="確認關閉既有控制" type="checkbox" checked={legacyChecked} onChange={e => setLegacyChecked(e.target.checked)} />已核准關閉既有應用控制</label>
          <Button disabled={locked || !status.data.enabled || !legacyChecked} onClick={() => void disableLegacy()}><UiText id="copy.7ea2d20270aa30519146" fallback={"關閉既有控制（不建立新排程）"} /></Button>
        </fieldset>
      </>}
      <Button variant="outline" disabled={busy} onClick={() => { if (alive()) void status.refetch(); }}>重新讀取既有控制狀態</Button>
    </details>
    <p role="status">{message}</p>
  </section>;
}
