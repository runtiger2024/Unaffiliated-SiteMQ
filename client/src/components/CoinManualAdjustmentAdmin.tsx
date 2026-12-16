import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCoinAdminPullRefresh } from "@/components/CoinOperationsAdmin";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import {
  adjustmentReasonNote,
  useCoinWorkspaceState,
  type CoinWorkspaceState,
} from "@/components/admin/workspace-14-state";
import { taiwanDateTime } from "@/lib/adminPolicyControls";
import { coinKindLabel } from "@/lib/coinAdminForms";
import {
  adjustmentDraft,
  adjustmentMemberLabel,
  coinAdjustmentStorageKey,
  definiteAdjustmentInputRejection,
  definiteAdjustmentRollback,
  parsePendingAdjustment,
  validAdjustmentAccount,
  validAdjustmentMember,
  validAdjustmentReceipt,
  type AdjustmentAccount,
  type AdjustmentMember,
  type AdjustmentReceipt,
  type PendingAdjustment,
} from "@/lib/coinAdminAdjustment";

const readOptions = { retry: false as const, staleTime: 0 };
type Preview = {
  actor: AdjustmentMember;
  user: AdjustmentMember;
  deltaCoins: number;
  expectedBalanceCoins: number;
  balanceCoins: number;
  note: string;
};
type AccountView = {
  key: string;
  data?: AdjustmentAccount;
  error?: string;
  loading?: boolean;
};
const member = (u: {
  id: number;
  memberNo?: string | null;
  name?: string | null;
}): AdjustmentMember => ({
  id: u.id,
  memberNo: u.memberNo ?? null,
  name: u.name ?? null,
});
const sameMember = (a: AdjustmentMember, b: AdjustmentMember) =>
  a.id === b.id && a.memberNo === b.memberNo && a.name === b.name;
const message = (e: unknown) => {
  const text = e instanceof Error ? e.message : "";
  // Do not expose transport, SQL, JSON or technical guard messages to members of the admin UI.
  if (
    /^(幣數須為正整數|幣數超出安全範圍|調整備註必填|扣減後不可為負數|會員／操作人／餘額已更新)/.test(
      text
    )
  )
    return text;
  return "資料尚未確認，請查詢原操作紀錄或稍後再試";
};
const signed = (n: number) => `${n > 0 ? "+" : ""}${n}`;
const when = (v: unknown) =>
  typeof v === "string"
    ? taiwanDateTime(v).replace("T", " ") || "時間待確認"
    : "時間待確認";

/** Same role gate as the original page; the API remains the authority for full, active administration. */
export function CoinManualAdjustmentAdmin({
  onState,
}: { onState?: (state: CoinWorkspaceState) => void } = {}) {
  const auth = useAuth();
  const scope = useWHSession();
  if (
    auth.loading ||
    auth.error ||
    auth.user?.role !== "admin" ||
    auth.user.isActive === false ||
    scope.accountId !== auth.user.id
  )
    return null;
  return (
    <AdjustmentContent
      key={`${scope.accountId}:${scope.epoch}`}
      auth={auth}
      scope={scope}
      actorId={auth.user.id}
      onState={onState}
    />
  );
}
function AdjustmentContent({
  auth,
  scope,
  actorId,
  onState,
}: {
  auth: ReturnType<typeof useAuth>;
  scope: ReturnType<typeof useWHSession>;
  actorId: number;
  onState?: (state: CoinWorkspaceState) => void;
}) {
  const utils = (trpc.useUtils() as any).piggyCoins;
  const mutation = (trpc as any).piggyCoins.adminAdjust.useMutation({
    retry: false,
  });
  const authRef = useRef(auth);
  authRef.current = auth;
  const alive = useRef(false),
    flight = useRef(false),
    pendingRef = useRef<PendingAdjustment | null>(null);
  const [ready, setReady] = useState(false),
    [lockFailed, setLockFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const [search, setSearch] = useState(""),
    [searched, setSearched] = useState("");
  const [matches, setMatches] = useState<AdjustmentMember[]>([]),
    [searchBusy, setSearchBusy] = useState(false),
    [searchError, setSearchError] = useState("");
  const searchRef = useRef(""),
    searchTicket = useRef(0);
  const [selected, setSelected] = useState<AdjustmentMember | null>(null),
    selectedRef = useRef<AdjustmentMember | null>(null);
  const selectionRevision = useRef(0);
  const [month, setMonth] = useState(""),
    [kind, setKind] = useState<"all" | "ADMIN_ADJUST">("all"),
    [page, setPage] = useState(1);
  const pageSize = 20,
    monthValid = !month || /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const queryKey = JSON.stringify([selected?.id, month, kind, page, pageSize]);
  const queryRef = useRef(queryKey);
  queryRef.current = queryKey;
  const accountTicket = useRef(0),
    [accountView, setAccountView] = useState<AccountView>({ key: "" });
  const [reason, setReason] = useState("");
  const [dirty, setDirty] = useState(false);
  const [amount, setAmount] = useState(""),
    [direction, setDirection] = useState<"plus" | "minus">("plus"),
    [note, setNote] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null),
    previewRef = useRef<Preview | null>(null);
  const [pending, setPending] = useState<PendingAdjustment | null>(null),
    [notice, setNotice] = useState("");
  const [confirmed, setConfirmed] = useState<{
    pending: PendingAdjustment;
    receipt: AdjustmentReceipt;
  } | null>(null);
  const current = () =>
    alive.current &&
    isCurrentWebSession(scope) &&
    authRef.current.isCurrentSession(scope) &&
    scope.accountId === actorId &&
    authRef.current.sessionScope.accountId === actorId &&
    authRef.current.sessionScope.epoch === scope.epoch &&
    authRef.current.user?.id === actorId &&
    authRef.current.user.role === "admin" &&
    authRef.current.user.isActive !== false &&
    !authRef.current.error &&
    !authRef.current.loading;
  const resetPreview = () => {
    previewRef.current = null;
    setPreview(null);
  };
  const choose = (u: AdjustmentMember | null) => {
    selectedRef.current = u;
    selectionRevision.current++;
    accountTicket.current++;
    setSelected(u);
    setPage(1);
    setAccountView({ key: "" });
    resetPreview();
    setConfirmed(null);
  };
  async function freshAdmin() {
    if (!current()) throw Error("登入狀態已變更，尚未送出");
    const result = await authRef.current.refresh();
    if (
      !current() ||
      result.error ||
      result.isError ||
      result.data?.id !== actorId ||
      result.data?.role !== "admin" ||
      result.data?.isActive !== true
    )
      throw Error("有效管理員身分未確認，尚未送出");
    return member(result.data);
  }
  function accountInput(userId: number) {
    return {
      userId,
      ...(month ? { month } : {}),
      ...(kind !== "all" ? { kind } : {}),
      page,
      pageSize,
    };
  }
  async function loadAccount() {
    const u = selectedRef.current,
      key = queryRef.current,
      ticket = ++accountTicket.current;
    if (!u || !monthValid || !current()) return;
    setAccountView({ key, loading: true });
    try {
      const data = await utils.adminAccount.fetch(
        accountInput(u.id),
        readOptions
      );
      if (
        !current() ||
        ticket !== accountTicket.current ||
        key !== queryRef.current ||
        selectedRef.current?.id !== u.id
      )
        return;
      if (!validAdjustmentAccount(data, u.id, page, pageSize))
        throw Error("會員餘額／流水格式未確認");
      setAccountView({ key, data });
    } catch (e) {
      if (
        current() &&
        ticket === accountTicket.current &&
        key === queryRef.current
      )
        setAccountView({
          key,
          error: `${message(e)}；讀取失敗不代表零餘額或沒有流水`,
        });
      throw e;
    }
  }
  async function latest(userId: number) {
    const data = await utils.adminAccount.fetch(
      { userId, page: 1, pageSize },
      readOptions
    );
    if (!current() || selectedRef.current?.id !== userId)
      throw Error("會員或登入狀態已變更，尚未送出");
    if (!validAdjustmentAccount(data, userId, 1, pageSize))
      throw Error("最新可信餘額未確認，不得視為零");
    return data as AdjustmentAccount;
  }
  function savePending(p: PendingAdjustment) {
    const key = coinAdjustmentStorageKey(actorId),
      raw = JSON.stringify(p);
    parsePendingAdjustment(raw, actorId);
    // The lock is synchronous and precedes the request. Another tab's pending record also blocks sending.
    if (window.localStorage.getItem(key) !== null)
      throw Error("已有原請求待查核，請重新開頁查詢，不得重送");
    window.localStorage.setItem(key, raw);
    if (window.localStorage.getItem(key) !== raw)
      throw Error("操作紀錄保存或讀回失敗，尚未送出");
    pendingRef.current = p;
    setPending(p);
    setConfirmed(null);
  }
  function clearPending(p: PendingAdjustment) {
    const key = coinAdjustmentStorageKey(actorId);
    if (window.localStorage.getItem(key) !== JSON.stringify(p))
      throw Error("操作紀錄內容已變更，不得解除");
    window.localStorage.removeItem(key);
    if (window.localStorage.getItem(key) !== null)
      throw Error("操作紀錄清除未確認");
    pendingRef.current = null;
    setPending(null);
  }
  async function accept(p: PendingAdjustment, receipt: unknown) {
    if (
      !current() ||
      pendingRef.current?.payload.requestId !== p.payload.requestId ||
      !validAdjustmentReceipt(receipt, p)
    )
      throw Error("收據內容未完全符合原請求，仍待查核");
    // Only an exact confirmed receipt may unlock; balance refresh is read-only and never inferred from a lost response.
    clearPending(p);
    resetPreview();
    if (selectedRef.current?.id === p.user.id)
      setConfirmed({ pending: p, receipt });
    setDirty(false);
    setNotice("小豬幣已調整，備註已記錄");
    await loadAccount();
  }
  async function reconcile() {
    const p = pendingRef.current;
    if (!p || flight.current || !current()) return;
    flight.current = true;
    setBusy(true);
    try {
      await freshAdmin();
      if (!current()) return;
      const result = await utils.task.fetch(
        { requestId: p.payload.requestId },
        readOptions
      );
      if (
        !current() ||
        pendingRef.current?.payload.requestId !== p.payload.requestId
      )
        return;
      if (
        result?.state !== "CONFIRMED" ||
        !validAdjustmentReceipt(result.receipt, p)
      )
        throw Error("UNKNOWN／原收據尚未完全確認；查無不代表失敗，不得重送");
      await accept(p, result.receipt);
    } catch (e) {
      if (current()) setNotice(message(e));
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  }
  useEffect(() => {
    alive.current = true;
    try {
      const raw = window.localStorage.getItem(
        coinAdjustmentStorageKey(actorId)
      );
      if (raw !== null) {
        const p = parsePendingAdjustment(raw, actorId);
        pendingRef.current = p;
        setPending(p);
        choose(p.user);
        setNote(p.payload.note);
        setAmount(String(Math.abs(p.payload.deltaCoins)));
        setDirection(p.payload.deltaCoins > 0 ? "plus" : "minus");
        setNotice("已載入原操作紀錄，請查詢調整結果。");
      }
    } catch (e) {
      setLockFailed(true);
      setNotice(`${message(e)}；請保留操作紀錄並聯繫管理員`);
    }
    setReady(true);
    if (pendingRef.current) void reconcile();
    const storage = (e: StorageEvent) => {
      if (e.key === coinAdjustmentStorageKey(actorId) && current()) {
        setLockFailed(true);
        resetPreview();
        setNotice("另一頁已更新操作紀錄，請重新開頁查詢調整結果。");
      }
    };
    window.addEventListener("storage", storage);
    return () => {
      alive.current = false;
      accountTicket.current++;
      searchTicket.current++;
      window.removeEventListener("storage", storage);
    };
  }, [actorId, scope.epoch]);
  useEffect(() => {
    if (selected && monthValid) void loadAccount().catch(() => {});
  }, [queryKey, monthValid]);

  async function findMembers() {
    const term = searchRef.current.trim(),
      ticket = ++searchTicket.current;
    if (!current() || term.length < 1 || term.length > 80) {
      setSearchError("請輸入 1 至 80 字會員編號或姓名");
      return;
    }
    setMatches([]);
    setSearched("");
    setSearchError("");
    setSearchBusy(true);
    choose(null);
    try {
      const data = await utils.adminAccounts.fetch(
        { search: term, limit: 20 },
        readOptions
      );
      if (
        !current() ||
        ticket !== searchTicket.current ||
        searchRef.current.trim() !== term
      )
        return;
      if (
        !Array.isArray(data?.items) ||
        data.items.length > 20 ||
        !data.items.every(validAdjustmentMember)
      )
        throw Error("會員搜尋格式未確認");
      setMatches(data.items);
      setSearched(term);
    } catch (e) {
      if (current() && ticket === searchTicket.current)
        setSearchError(`會員搜尋失敗：${message(e)}`);
    } finally {
      if (current() && ticket === searchTicket.current) setSearchBusy(false);
    }
  }
  async function prepare() {
    const u = selectedRef.current,
      revision = selectionRevision.current;
    if (
      !u ||
      flight.current ||
      pendingRef.current ||
      !ready ||
      lockFailed ||
      !current()
    )
      return;
    flight.current = true;
    setBusy(true);
    setNotice("");
    resetPreview();
    try {
      const actor = await freshAdmin(),
        data = await latest(u.id);
      if (
        !current() ||
        selectedRef.current?.id !== u.id ||
        selectionRevision.current !== revision
      )
        return;
      const draft = adjustmentDraft(
        amount,
        direction,
        adjustmentReasonNote(reason, note),
        data.balanceCoins
      );
      const next = { actor, user: data.user, ...draft };
      previewRef.current = next;
      setPreview(next);
    } catch (e) {
      if (current()) setNotice(`${message(e)}；尚未送出`);
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  }
  async function submit() {
    const v = previewRef.current;
    if (
      !v ||
      flight.current ||
      pendingRef.current ||
      !ready ||
      lockFailed ||
      !current() ||
      selectedRef.current?.id !== v.user.id
    )
      return;
    flight.current = true;
    setBusy(true);
    setNotice("");
    let p: PendingAdjustment | null = null,
      sent = false;
    try {
      const actor = await freshAdmin(),
        data = await latest(v.user.id);
      if (!current() || previewRef.current !== v) return;
      if (
        !sameMember(actor, v.actor) ||
        !sameMember(data.user, v.user) ||
        data.balanceCoins !== v.expectedBalanceCoins
      ) {
        resetPreview();
        throw Error("會員／操作人／餘額已更新，請重新核對摘要");
      }
      p = {
        version: 1,
        actor,
        user: data.user,
        unit: "COIN_V1",
        payload: {
          requestId: `admin-adjust:${crypto.randomUUID()}`,
          userId: data.user.id,
          deltaCoins: v.deltaCoins,
          expectedBalanceCoins: data.balanceCoins,
          note: v.note,
        },
      };
      try {
        savePending(p);
      } catch (e) {
        setLockFailed(true);
        throw e;
      }
      if (!current()) return;
      sent = true;
      const result = await mutation.mutateAsync(p.payload);
      if (!current()) return;
      await accept(p, result);
    } catch (e) {
      if (!current()) return;
      if (
        sent &&
        p &&
        pendingRef.current &&
        (definiteAdjustmentInputRejection(e) || definiteAdjustmentRollback(e))
      ) {
        try {
          clearPending(p);
          resetPreview();
          setNotice(
            definiteAdjustmentRollback(e)
              ? `${(e as { message: string }).message}；本次未調整，請重新預覽`
              : "輸入資料不符，尚未送出，請修改後重新預覽"
          );
          if (selectedRef.current?.id === p.user.id) await loadAccount();
        } catch (storageError) {
          setLockFailed(true);
          setNotice(message(storageError));
        }
      } else
        setNotice(
          sent && pendingRef.current
            ? "調整結果尚未確認，請查詢原操作紀錄"
            : sent
              ? "小豬幣已調整，請下拉查詢最新餘額"
              : `${message(e)}；尚未送出`
        );
    } finally {
      flight.current = false;
      if (current()) setBusy(false);
    }
  }
  const blocked =
    busy ||
    !!pending ||
    !ready ||
    lockFailed ||
    mutation.isPending ||
    !current();
  useCoinWorkspaceState(onState, dirty, blocked, busy);
  const canLeave = useAdminLeaveGuard(dirty, busy || !!pending || lockFailed);
  const view =
    accountView.key === queryKey && current() && monthValid
      ? accountView
      : undefined;
  const account = view?.data;
  const pull = useCoinAdminPullRefresh(
    async () => {
      if (pendingRef.current) await reconcile();
      else await loadAccount();
    },
    busy || !ready || !monthValid || !!view?.loading || !current()
  );
  let draftValid = false;
  try {
    if (account) {
      adjustmentDraft(
        amount,
        direction,
        adjustmentReasonNote(reason, note),
        account.balanceCoins
      );
      draftValid = true;
    }
  } catch {
    /* show validation through the read-only preview action */
  }
  const filters = (change: () => void) => {
    selectionRevision.current++;
    accountTicket.current++;
    setAccountView({ key: "" });
    change();
    setPage(1);
  };
  return (
    <Card id="coin-manual-adjustment" {...pull.handlers}>
      <CardHeader>
        <CardTitle>客戶小豬幣管理</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          hidden={!!selected}
          inert={selected ? true : undefined}
          className="space-y-3"
        >
          <p className="text-sm">
            <UiText
              id="copy.86fb7aae0f1009545b4a"
              fallback={
                "搜尋會員後，可增加或扣減小豬幣，不影響現金錢包與舊積分。"
              }
            />
          </p>
          <label
            htmlFor="coin-adjust-search"
            className="block text-sm font-medium"
          >
            會員編號（RP）或姓名
          </label>
          <Input
            id="coin-adjust-search"
            aria-label="會員編號（RP）或姓名"
            maxLength={80}
            value={search}
            disabled={blocked}
            onChange={e => {
              searchRef.current = e.target.value;
              setSearch(e.target.value);
              searchTicket.current++;
              setSearchBusy(false);
              setMatches([]);
              setSearched("");
              setSearchError("");
              choose(null);
            }}
          />
          <Button
            variant="outline"
            disabled={
              blocked ||
              searchBusy ||
              !search.trim() ||
              search.trim().length > 80 ||
              !current()
            }
            onClick={() => void findMembers()}
          >
            搜尋會員
          </Button>
          {searchBusy && <p>會員搜尋中…</p>}
          {searchError && <p role="alert">{searchError}</p>}
          {!!searched && !matches.length && <p>此搜尋沒有符合會員。</p>}
          {searched === search.trim() &&
            matches.map(u => (
              <Button
                key={u.id}
                variant="outline"
                disabled={blocked}
                onClick={() => {
                  if (canLeave()) choose(u);
                }}
              >
                選定 {adjustmentMemberLabel(u)}
              </Button>
            ))}
        </div>
        {selected && (
          <AdminRecordShell
            title="手動調整小豬幣"
            summary={`已選定會員：${adjustmentMemberLabel(selected)}`}
            onBack={() => {
              choose(null);
              setAmount("");
              setReason("");
              setNote("");
              setDirty(false);
            }}
            dirty={dirty}
            blocked={busy || !!pending || lockFailed}
          >
            <AdminWorkSections
              initial="adjustment"
              label="選擇會員小豬幣工作"
              disabled={busy}
              sections={[
                {
                  id: "adjustment",
                  label: "調整與確認",
                  content: (
                    <div className="space-y-3">
                      <p>已選定會員：{adjustmentMemberLabel(selected)}</p>
                      {view?.error ? (
                        <p role="alert">{view.error}</p>
                      ) : !account ? (
                        <p>會員資料讀取中…</p>
                      ) : (
                        <p>小豬幣餘額：{account.balanceCoins} 幣</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant={direction === "plus" ? "default" : "outline"}
                          disabled={blocked}
                          onClick={() => {
                            setDirty(true);
                            setDirection("plus");
                            resetPreview();
                          }}
                        >
                          增加小豬幣
                        </Button>
                        <Button
                          variant={
                            direction === "minus" ? "default" : "outline"
                          }
                          disabled={blocked}
                          onClick={() => {
                            setDirty(true);
                            setDirection("minus");
                            resetPreview();
                          }}
                        >
                          扣減小豬幣
                        </Button>
                      </div>
                      <label
                        htmlFor="coin-adjust-amount"
                        className="block text-sm font-medium"
                      >
                        調整幣數（正整數）
                      </label>
                      <Input
                        id="coin-adjust-amount"
                        aria-label="調整幣數（正整數）"
                        inputMode="numeric"
                        value={amount}
                        disabled={blocked}
                        onChange={e => {
                          setDirty(true);
                          setAmount(e.target.value);
                          resetPreview();
                        }}
                      />
                      <label
                        htmlFor="coin-adjust-reason"
                        className="block text-sm font-medium"
                      >
                        調整原因（必填）
                      </label>
                      <Input
                        id="coin-adjust-reason"
                        value={reason}
                        disabled={blocked}
                        onChange={event => {
                          setDirty(true);
                          setReason(event.target.value);
                          resetPreview();
                        }}
                        placeholder="請填寫本次增減原因"
                      />
                      <label
                        htmlFor="coin-adjust-note"
                        className="block text-sm font-medium"
                      >
                        <UiText
                          id="copy.0a8bf43b80670d708bf3"
                          fallback={"調整備註（必填 1 至 1000 字）"}
                        />
                      </label>
                      <Textarea
                        id="coin-adjust-note"
                        aria-label="調整備註"
                        required
                        minLength={1}
                        maxLength={1000}
                        value={note}
                        disabled={blocked}
                        onChange={e => {
                          setDirty(true);
                          setNote(e.target.value);
                          resetPreview();
                        }}
                      />
                      <AdminActionBar
                        status={
                          notice || "先預覽會員、操作人與餘額，再確認調整。"
                        }
                      >
                        <Button
                          disabled={blocked || !account || !!view?.loading}
                          onClick={() => void prepare()}
                        >
                          預覽調整
                        </Button>
                      </AdminActionBar>
                      {!draftValid && account && (
                        <p className="text-sm">
                          <UiText
                            id="copy.6260f9343d36529666cd"
                            fallback={
                              "幣數須為正整數、不可為零或小數，備註必填；扣減後不可為負。"
                            }
                          />
                        </p>
                      )}
                      {preview && !pending && (
                        <section
                          className="rounded-xl border p-4 space-y-2"
                          aria-label="調整確認摘要"
                        >
                          <h3 className="font-semibold">確認調整內容</h3>
                          <p>會員：{adjustmentMemberLabel(preview.user)}</p>
                          <p>
                            調整前 {preview.expectedBalanceCoins} 幣 → 調整後{" "}
                            {preview.balanceCoins} 幣；變化{" "}
                            {signed(preview.deltaCoins)} 幣
                          </p>
                          <p className="whitespace-pre-wrap">
                            備註：{preview.note}
                          </p>
                          <p>操作人：{adjustmentMemberLabel(preview.actor)}</p>
                          <AdminActionBar>
                            <Button
                              disabled={blocked}
                              onClick={() => void submit()}
                            >
                              確認調整
                            </Button>
                          </AdminActionBar>
                        </section>
                      )}
                      {confirmed?.pending.user.id === selected.id && (
                        <section
                          className="rounded-xl border p-4 space-y-2"
                          aria-label="調整完成紀錄"
                        >
                          <h3 className="font-semibold">調整完成紀錄</h3>
                          <p>
                            會員：
                            {adjustmentMemberLabel(confirmed.pending.user)}
                          </p>
                          <p>
                            調整前 {confirmed.receipt.balanceBeforeCoins} 幣 →
                            調整後 {confirmed.receipt.balanceCoins} 幣；變化{" "}
                            {signed(confirmed.receipt.deltaCoins)} 幣
                          </p>
                          <p className="whitespace-pre-wrap">
                            備註：{confirmed.receipt.note}
                          </p>
                          <p>
                            操作人：
                            {adjustmentMemberLabel(confirmed.pending.actor)}
                          </p>
                          <p className="break-all text-sm">
                            交易編號 {confirmed.receipt.receiptId} · 流水{" "}
                            {confirmed.receipt.ledgerId}
                          </p>
                        </section>
                      )}
                    </div>
                  ),
                },
                {
                  id: "history",
                  label: "會員流水紀錄",
                  content: (
                    <div className="space-y-3">
                      <label
                        htmlFor="coin-adjust-month"
                        className="block text-sm font-medium"
                      >
                        客戶流水月份（台灣）
                      </label>
                      <Input
                        id="coin-adjust-month"
                        aria-label="客戶流水月份（台灣）"
                        type="month"
                        value={month}
                        onChange={e => filters(() => setMonth(e.target.value))}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant={kind === "all" ? "default" : "outline"}
                          onClick={() => filters(() => setKind("all"))}
                        >
                          全部客戶流水
                        </Button>
                        <Button
                          variant={
                            kind === "ADMIN_ADJUST" ? "default" : "outline"
                          }
                          onClick={() => filters(() => setKind("ADMIN_ADJUST"))}
                        >
                          管理員調整記錄
                        </Button>
                      </div>
                      {!monthValid && <p role="alert">請輸入有效月份。</p>}
                      {account && (
                        <>
                          <p>
                            客戶流水第 {account.page} 頁 · 每頁{" "}
                            {account.pageSize} 筆 · 共 {account.total} 筆
                          </p>
                          {!account.items.length && <p>此篩選沒有流水記錄。</p>}
                          {account.items.map(row => (
                            <section
                              key={row.id}
                              className="rounded-xl border p-4 space-y-2"
                            >
                              <p>
                                {coinKindLabel(row.kind)} ·{" "}
                                {when(row.createdAt)}
                              </p>
                              <p>
                                變化 {signed(row.deltaCoins)} 幣 · 調整前{" "}
                                {typeof row.metadata?.balanceBeforeCoins ===
                                "number"
                                  ? row.metadata.balanceBeforeCoins
                                  : "未記錄"}{" "}
                                幣 → 調整後 {row.balanceCoins} 幣
                              </p>
                              <p>
                                操作人：
                                {typeof row.metadata?.operatorMemberNo ===
                                "string"
                                  ? row.metadata.operatorMemberNo
                                  : "未記錄"}{" "}
                                ·{" "}
                                {typeof row.metadata?.operatorName === "string"
                                  ? row.metadata.operatorName
                                  : "未記錄"}{" "}
                                · #
                                {typeof row.metadata?.operatorId === "number"
                                  ? row.metadata.operatorId
                                  : "未記錄"}
                              </p>
                              <p className="whitespace-pre-wrap">
                                備註：
                                {typeof row.metadata?.note === "string"
                                  ? row.metadata.note
                                  : "未記錄"}
                              </p>
                              <p className="break-all text-sm">流水 {row.id}</p>
                            </section>
                          ))}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="outline"
                              disabled={page <= 1 || !!view?.loading}
                              onClick={() => {
                                accountTicket.current++;
                                setAccountView({ key: "" });
                                setPage(n => n - 1);
                              }}
                            >
                              上一頁客戶流水
                            </Button>
                            <Button
                              variant="outline"
                              disabled={
                                page * pageSize >= account.total ||
                                !!view?.loading
                              }
                              onClick={() => {
                                accountTicket.current++;
                                setAccountView({ key: "" });
                                setPage(n => n + 1);
                              }}
                            >
                              下一頁客戶流水
                            </Button>
                          </div>
                        </>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </AdminRecordShell>
        )}
        {pending && (
          <section
            className="rounded-xl border border-amber-500 p-4 space-y-2"
            aria-label="原調整待查核"
          >
            <h3 className="font-semibold">調整結果待確認</h3>
            <p>原會員：{adjustmentMemberLabel(pending.user)}</p>
            <p>
              調整前 {pending.payload.expectedBalanceCoins} 幣 → 預期調整後{" "}
              {pending.payload.expectedBalanceCoins +
                pending.payload.deltaCoins}{" "}
              幣；變化 {signed(pending.payload.deltaCoins)} 幣
            </p>
            <p className="whitespace-pre-wrap">
              原備註：{pending.payload.note}
            </p>
            <p>原操作人：{adjustmentMemberLabel(pending.actor)}</p>
            <p className="break-all text-sm">
              交易編號 {pending.payload.requestId}
            </p>
            <p className="text-sm">請查詢原操作結果，勿重複送出。</p>
            <Button
              variant="outline"
              disabled={busy || !current()}
              onClick={() => void reconcile()}
            >
              查詢調整結果
            </Button>
          </section>
        )}
        {lockFailed && (
          <p role="alert">
            <UiText
              id="copy.9ffb4f6a29ed5151c042"
              fallback={"操作紀錄未確認，暫時無法送出，請聯繫管理員。"}
            />
          </p>
        )}
        {notice && (
          <p role="status" className="whitespace-pre-wrap">
            {notice}
          </p>
        )}
        <p role="status" className="text-sm" aria-live="polite">
          {pull.refreshing ? "資料更新中…" : "在頁面頂端下拉可更新資料。"}
        </p>
      </CardContent>
    </Card>
  );
}
