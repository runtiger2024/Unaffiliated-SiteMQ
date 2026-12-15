import { useEffect, useRef, useState } from "react";
import type { CreateTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { BusinessMembershipRouter } from "../../../server/routers/businessMembership";
import type { MembershipApplication } from "../../../shared/businessMembership";
import type {
  MembershipLifecycleReceipt,
  MembershipLifecycleList,
} from "../../../shared/businessMembershipLifecycle";
import {
  disableMembershipSchema,
  requestMembershipRefundSchema,
  reviewMembershipRefundSchema,
  recordMembershipBankEvidenceSchema,
  completeMembershipRefundSchema,
} from "../../../shared/businessMembershipLifecycle";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { formatMoneyCents } from "@/lib/money";
import { useCoinAdminPullRefresh } from "./CoinOperationsAdmin";
const api = (
  trpc as unknown as {
    businessMembership: CreateTRPCReact<BusinessMembershipRouter, unknown>;
  }
).businessMembership;
type Kind = MembershipLifecycleReceipt["kind"];
type Pending = { accountId: number; kind: Kind; operationKey: string };
const stateLabels = {
  ACTIVE: "有效",
  EXPIRING: "即將到期（30天內）",
  EXPIRED: "已到期",
  DISABLED: "商業權益已停用",
  PENDING: "申請／尚未生效",
};
export function BusinessMembershipLifecycleAdmin({
  accountId,
  onInspect,
  beforeOperation,
  pullBlocked,
  pullBlockedRef,
}: {
  accountId: number;
  onInspect: (a: MembershipApplication) => void;
  beforeOperation: () => Promise<void>;
  pullBlocked?: () => boolean;
  pullBlockedRef?: { current: (() => boolean) | null };
}) {
  const scope = useRef(getWebSession()),
    alive = useRef(true),
    lock = useRef(false),
    pendingRef = useRef<Pending | null>(null);
  const current = () =>
    alive.current &&
    isCurrentWebSession(scope.current) &&
    scope.current.accountId === accountId;
  const storageKey = `runpiggy_membership_lifecycle_receipt_v1_${accountId}`;
  const bankStorageKey = storageKey + "_bank";
  const bankPendingRef = useRef<Pending | null>(null);
  const [bankPending, setBankPending] = useState<Pending | null>(null);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState<"ALL" | keyof typeof stateLabels>("ALL"),
    [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<
      MembershipLifecycleList["items"][number] | null
    >(null),
    [reason, setReason] = useState(""),
    [evidence, setEvidence] = useState(""),
    [bankReference, setBankReference] = useState(""),
    [statement, setStatement] = useState(""),
    [settledAt, setSettledAt] = useState("");
  const [pending, setPending] = useState<Pending | null>(null),
    [loaded, setLoaded] = useState(false),
    [storageFailed, setStorageFailed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const list = api.adminLifecycle.useQuery(
    { search, state: filter, offset, limit: 25 },
    { retry: false, refetchOnWindowFocus: false }
  );
  const disable = api.disable.useMutation({ retry: false }),
    request = api.adminRequestRefund.useMutation({ retry: false }),
    review = api.reviewRefund.useMutation({ retry: false }),
    bank = api.recordRefundBankEvidence.useMutation({ retry: false }),
    complete = api.completeRefund.useMutation({ retry: false }),
    reconcileComplete = api.reconcileRefund.useMutation({ retry: false });
  const receipt = api.lifecycleReceipt.useQuery(
    {
      kind: pending?.kind ?? "DISABLE",
      operationKey: pending?.operationKey ?? "not_a_real_operation_key",
    },
    { enabled: false, retry: false }
  );
  const bankReceipt = api.lifecycleReceipt.useQuery(
    {
      kind: "BANK_EVIDENCE",
      operationKey: bankPending?.operationKey ?? "not_a_real_operation_key",
    },
    { enabled: false, retry: false }
  );
  useEffect(() => {
    alive.current = true;
    try {
      const bankRaw = sessionStorage.getItem(bankStorageKey);
      if (bankRaw) {
        const b = JSON.parse(bankRaw);
        if (
          b.accountId !== accountId ||
          b.kind !== "BANK_EVIDENCE" ||
          !/^[-A-Za-z0-9_]{16,128}$/.test(b.operationKey)
        )
          throw new Error();
        bankPendingRef.current = b;
        setBankPending(b);
      }
      const raw = sessionStorage.getItem(storageKey);
      if (raw) {
        const p = JSON.parse(raw);
        if (
          p.accountId !== accountId ||
          ![
            "DISABLE",
            "REFUND_REQUEST",
            "REFUND_REVIEW",
            "BANK_EVIDENCE",
            "REFUND_COMPLETE",
          ].includes(p.kind) ||
          !/^[-A-Za-z0-9_]{16,128}$/.test(p.operationKey)
        )
          throw new Error();
        pendingRef.current = p;
        setPending(p);
      }
    } catch {
      setStorageFailed(true);
      setError("原操作鎖無法確認，停止寫入，請聯繫客服。");
    } finally {
      setLoaded(true);
    }
    return () => {
      alive.current = false;
    };
  }, [accountId, storageKey]);
  function accept(p: Pending, r: MembershipLifecycleReceipt) {
    if (!current() || pendingRef.current?.operationKey !== p.operationKey)
      return;
    if (r.kind !== p.kind || r.operationKey !== p.operationKey) {
      setError("原操作收據不符，保留操作鎖並停止寫入");
      return;
    }
    const selected = selectedRef.current;
    const resultApplicationId =
      r.result?.application?.id ?? r.result?.refund?.applicationId;
    const matches = selected?.application.id === resultApplicationId;
    if (
      r.kind !== p.kind ||
      r.operationKey !== p.operationKey ||
      r.state !== "CONFIRMED"
    ) {
      if (r.result?.refund && selected && matches) {
        setSelected({ ...selected, refund: r.result.refund });
        if (r.result.refund.completionOperation)
          setBankReference(r.result.refund.completionOperation.bankReference);
      }
      setMessage("原操作仍為 UNKNOWN／銀行證據待確認，禁止更換識別重送。");
      return;
    }
    sessionStorage.removeItem(storageKey);
    if (sessionStorage.getItem(storageKey)) throw new Error("原操作鎖無法清除");
    pendingRef.current = null;
    setPending(null);
    setMessage(
      r.result?.refund?.state === "COMPLETED"
        ? "原銀行退款證據已確認；僅停用商業權益，不更改會員帳號或歷史交易。"
        : "原操作收據已確認"
    );
    if (r.result?.application && selected && matches)
      setSelected({
        ...selected,
        application: r.result.application,
        refund: r.result.refund ?? selected.refund,
      });
    else if (r.result?.refund && selected && matches)
      setSelected({ ...selected, refund: r.result.refund });
    void list.refetch();
  }
  const blocked =
    busy ||
    !!pending ||
    !!bankPending ||
    !loaded ||
    storageFailed ||
    !!list.error ||
    list.isFetching ||
    !list.data;
  async function run(kind: Kind, decision?: "APPROVE" | "REJECT") {
    if (
      blocked ||
      pendingRef.current ||
      lock.current ||
      !selected ||
      !current()
    )
      return;
    if (
      (kind === "DISABLE" ||
        kind === "REFUND_REQUEST" ||
        kind === "REFUND_REVIEW" ||
        kind === "BANK_EVIDENCE") &&
      reason.trim().length < 8
    ) {
      setError("請填寫至少8字原因／核對說明");
      return;
    }
    if (
      kind === "DISABLE" &&
      !window.confirm(
        "僅停用此期商業權益；不停用會員帳號、不自動退費、不回收歷史已合法使用幣。確認？"
      )
    )
      return;
    const p: Pending = { accountId, kind, operationKey: crypto.randomUUID() },
      a = selected.application,
      r = selected.refund;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await beforeOperation();
      if (!current()) return;
      const base = {
        operationKey: p.operationKey,
        applicationId: a.id,
        expectedVersion: a.version,
        reason,
      };
      if (kind === "DISABLE") disableMembershipSchema.parse(base);
      else if (kind === "REFUND_REQUEST")
        requestMembershipRefundSchema.parse({
          ...base,
          evidenceReference: evidence,
        });
      else {
        if (!r) throw new Error("缺少原退費申請");
        if (kind === "REFUND_REVIEW")
          reviewMembershipRefundSchema.parse({
            operationKey: p.operationKey,
            refundId: r.id,
            expectedVersion: r.version,
            decision: decision!,
            reason,
          });
        else if (kind === "BANK_EVIDENCE")
          recordMembershipBankEvidenceSchema.parse({
            operationKey: p.operationKey,
            refundId: r.id,
            bankReference,
            originalBankReference: r.source.bankReference,
            amountCents: r.amountCents,
            accountLast5: r.source.accountLast5,
            statementSha256: statement,
            settledAt,
            reason,
          });
        else
          completeMembershipRefundSchema.parse({
            operationKey: p.operationKey,
            refundId: r.id,
            expectedVersion: r.version,
            bankReference,
          });
      }
      if (sessionStorage.getItem(storageKey))
        throw new Error("已有原操作待確認，請查原收據");
      sessionStorage.setItem(storageKey, JSON.stringify(p));
      if (sessionStorage.getItem(storageKey) !== JSON.stringify(p))
        throw new Error("操作鎖保存失敗，未送出");
      pendingRef.current = p;
      setPending(p);
      let result: MembershipLifecycleReceipt;
      if (kind === "DISABLE")
        result = await disable.mutateAsync({
          operationKey: p.operationKey,
          applicationId: a.id,
          expectedVersion: a.version,
          reason,
        });
      else if (kind === "REFUND_REQUEST")
        result = await request.mutateAsync({
          operationKey: p.operationKey,
          applicationId: a.id,
          expectedVersion: a.version,
          reason,
          evidenceReference: evidence,
        });
      else if (kind === "REFUND_REVIEW") {
        if (!r) throw new Error("缺少原退費申請");
        result = await review.mutateAsync({
          operationKey: p.operationKey,
          refundId: r.id,
          expectedVersion: r.version,
          decision: decision!,
          reason,
        });
      } else if (kind === "BANK_EVIDENCE") {
        if (!r) throw new Error("缺少原退費申請");
        result = await bank.mutateAsync({
          operationKey: p.operationKey,
          refundId: r.id,
          bankReference,
          originalBankReference: r.source.bankReference,
          amountCents: r.amountCents,
          accountLast5: r.source.accountLast5,
          statementSha256: statement,
          settledAt: new Date(settledAt).toISOString(),
          reason,
        });
      } else {
        if (!r) throw new Error("缺少原退費申請");
        result = await complete.mutateAsync({
          operationKey: p.operationKey,
          refundId: r.id,
          expectedVersion: r.version,
          bankReference,
        });
      }
      accept(p, result);
    } catch (e) {
      if (current())
        setError(e instanceof Error ? e.message : "結果待確認，請查原操作收據");
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function acceptBankReceipt(
    p: Pending,
    result: MembershipLifecycleReceipt
  ) {
    if (!current() || bankPendingRef.current?.operationKey !== p.operationKey)
      return;
    if (
      result.kind !== "BANK_EVIDENCE" ||
      result.operationKey !== p.operationKey ||
      result.state !== "CONFIRMED"
    ) {
      setMessage("原銀行證據登錄結果待確認，僅查原證據收據，不得重送。");
      return;
    }
    sessionStorage.removeItem(bankStorageKey);
    if (sessionStorage.getItem(bankStorageKey))
      throw new Error("原銀行證據操作鎖無法清除");
    bankPendingRef.current = null;
    setBankPending(null);
    setMessage("原待確認退款的銀行證據已保存，請查原退款操作收據完成核實。");
  }
  async function reconcileBankEvidence() {
    if (!bankPending || lock.current || !current()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await beforeOperation();
      if (!current()) return;
      const result = await bankReceipt.refetch();
      if (result.error) throw result.error;
      if (result.data) await acceptBankReceipt(bankPending, result.data);
    } catch (e) {
      if (current()) setError(String(e));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function savePendingBankEvidence() {
    if (
      !pending ||
      pending.kind !== "REFUND_COMPLETE" ||
      !selected?.refund ||
      selected.refund.completionOperation?.operationKey !==
        pending.operationKey ||
      lock.current ||
      !current() ||
      storageFailed ||
      bankPendingRef.current ||
      list.error ||
      list.isFetching
    )
      return;
    const p = pending,
      r = selected.refund;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await beforeOperation();
      if (!current()) return;
      recordMembershipBankEvidenceSchema.parse({
        operationKey: p.operationKey + "_bank",
        refundId: r.id,
        bankReference,
        originalBankReference: r.source.bankReference,
        amountCents: r.amountCents,
        accountLast5: r.source.accountLast5,
        statementSha256: statement,
        settledAt,
        reason,
      });
      const b: Pending = {
        accountId,
        kind: "BANK_EVIDENCE",
        operationKey: p.operationKey + "_bank",
      };
      if (sessionStorage.getItem(bankStorageKey))
        throw new Error("已有原銀行證據待確認");
      sessionStorage.setItem(bankStorageKey, JSON.stringify(b));
      if (sessionStorage.getItem(bankStorageKey) !== JSON.stringify(b))
        throw new Error("原銀行證據操作鎖無法保存，未送出");
      bankPendingRef.current = b;
      setBankPending(b);
      const result = await bank.mutateAsync({
        operationKey: b.operationKey,
        refundId: r.id,
        bankReference,
        originalBankReference: r.source.bankReference,
        amountCents: r.amountCents,
        accountLast5: r.source.accountLast5,
        statementSha256: statement,
        settledAt: new Date(settledAt).toISOString(),
        reason,
      });
      await acceptBankReceipt(b, result);
    } catch (e) {
      if (current()) setError(String(e));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function reconcile() {
    if (!pending || lock.current || !current()) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await beforeOperation();
      if (!current()) return;
      const r =
        pending.kind === "REFUND_COMPLETE"
          ? await reconcileComplete.mutateAsync({
              operationKey: pending.operationKey,
            })
          : await (async () => {
              const result = await receipt.refetch();
              if (result.error) throw result.error;
              return result.data;
            })();
      if (r) accept(pending, r);
    } catch (e) {
      if (current()) setError(String(e));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  const a = selected?.application,
    r = selected?.refund;
  // The bubbled Card and section read different queries; each original hook
  // awaits its own burst. Share only the busy guard, never receipt authority.
  const ownPullBlocked = () => busy || lock.current || !loaded || !current() || list.isFetching;
  if (pullBlockedRef) pullBlockedRef.current = ownPullBlocked;
  useEffect(() => () => {
    if (pullBlockedRef) pullBlockedRef.current = null;
  }, [pullBlockedRef]);
  const pull = useCoinAdminPullRefresh(async () => {
    if (ownPullBlocked() || pullBlocked?.()) return;
    const result = await list.refetch();
    if (result?.error) throw result.error;
  }, ownPullBlocked() || !!pullBlocked?.());
  return (
    <section
      {...pull.handlers}
      className="min-w-0 space-y-4 border rounded p-3 sm:p-4 [overflow-wrap:anywhere] [&_button]:max-w-full [&_button]:h-auto [&_button]:shrink [&_input]:min-w-0 [&_textarea]:min-w-0"
      aria-label="商業會員生命週期管理"
    >
      <h3 className="text-xl font-bold">商業會員生效／到期與必要例外退費</h3>
      <p>
        可信服務端時間：{list.data?.serverNow ?? "讀取中"}
        ；起日含、迄日不含。即將到期為30天內。本頁沒有批量變更、自動續扣或到期自動退款。
      </p>
      <p>
        停用僅停商業優惠，不停一般會員帳號；既有付款、報價收據與歷史幣不回改。開通後原則不接受任意退費，但依法解除／終止／退款或未依約提供服務之權利保留。
      </p>
      <div className="flex gap-3 flex-wrap">
        <Label className="block w-full min-w-0">
          搜尋會員編號／申請ID／期別
          <Input
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setOffset(0);
              setSelected(null);
            }}
          />
        </Label>
        <Label className="block w-full min-w-0">
          權益名單
          <select
            className="block w-full min-w-0 max-w-full min-h-11 border rounded p-2"
            value={filter}
            onChange={e => {
              setFilter(e.target.value as typeof filter);
              setOffset(0);
              setSelected(null);
            }}
          >
            <option value="ALL">全部</option>
            {Object.entries(stateLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Label>
      </div>
      {list.error ? (
        <p role="alert">名單讀取失敗，停止寫入：{list.error.message}</p>
      ) : null}
      {list.data?.items.map(item => (
        <article
          key={item.application.id}
          className="border rounded p-3 space-y-2"
        >
          <p>
            會員 #{item.application.accountId} · {stateLabels[item.state]} · v
            {item.application.version}
          </p>
          <p>
            期別：{item.application.snapshot.revision ?? "歷史未設定"}；
            {item.application.startsAt ?? "未生效"} ～{" "}
            {item.application.endsAt ?? "未生效"}
          </p>
          <p>
            原申請 {item.application.id}；退費：{item.refund?.state ?? "無申請"}
          </p>
          <Button
            variant="outline"
            disabled={busy || !!list.error || list.isFetching || !loaded}
            onClick={() => {
              setSelected(item);
              setReason("");
              setEvidence("");
              setBankReference(
                item.refund?.completionOperation?.bankReference ?? ""
              );
              setStatement("");
              setSettledAt("");
            }}
          >
            檢視此期／單筆受控操作
          </Button>
          <Button variant="outline" onClick={() => onInspect(item.application)}>
            檢視原條款與核款快照
          </Button>
        </article>
      ))}
      <p>符合 {list.data?.total ?? 0} 筆；每頁25筆</p>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          disabled={!offset || busy}
          onClick={() => setOffset(Math.max(0, offset - 25))}
        >
          上一頁
        </Button>
        <Button
          variant="outline"
          disabled={!list.data || offset + 25 >= list.data.total || busy}
          onClick={() => setOffset(offset + 25)}
        >
          下一頁
        </Button>
      </div>
      {a ? (
        <section className="border rounded p-4 space-y-3">
          <h4>
            單筆會員 #{a.accountId}／{a.snapshot.revision}／v{a.version}
          </h4>
          <p>
            原期間 {a.startsAt ?? "未開通"} ～ {a.endsAt ?? "未開通"}；原已核款{" "}
            NT${formatMoneyCents(a.review?.confirmedAmountCents ?? 0)}。
            此流程僅原人工銀行年費，不可借用物流／商城付款或小豬幣。
          </p>
          <Label className="block">
            停用／例外退費／審核與銀行核對原因
            <Textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              disabled={
                pending?.kind === "REFUND_COMPLETE"
                  ? busy || storageFailed || !!list.error || list.isFetching
                  : blocked
              }
            />
          </Label>
          <Label className="block">
            原來源申請或證據參照
            <Input
              value={evidence}
              onChange={e => setEvidence(e.target.value)}
              disabled={blocked}
            />
          </Label>
          <div className="flex gap-3 flex-wrap">
            <Button
              disabled={blocked || a.status !== "APPROVED"}
              onClick={() => void run("DISABLE")}
            >
              僅停用此期商業權益
            </Button>
            <Button
              variant="outline"
              disabled={
                blocked ||
                !!r ||
                !["APPROVED", "DISABLED"].includes(a.status) ||
                evidence.trim().length < 8
              }
              onClick={() => void run("REFUND_REQUEST")}
            >
              登錄原來源必要例外退費申請
            </Button>
          </div>
          {r ? (
            <>
              <p>
                退費 {r.id} · {r.state} · v{r.version} · 原年費 {r.amountCents}{" "}
                分
              </p>
              <p>
                原來源 {r.source.bankReference}；原因 {r.reason}；證據{" "}
                {r.evidenceReference}。審核核准不代表銀行已退款。
              </p>
              <div className="flex gap-3">
                <Button
                  disabled={blocked || r.state !== "REQUESTED"}
                  onClick={() => void run("REFUND_REVIEW", "APPROVE")}
                >
                  核准必要例外（未退款）
                </Button>
                <Button
                  variant="outline"
                  disabled={blocked || r.state !== "REQUESTED"}
                  onClick={() => void run("REFUND_REVIEW", "REJECT")}
                >
                  拒絕此申請並留原因
                </Button>
              </div>
              {r.state === "APPROVED" ? (
                <>
                  <Label className="block">
                    實際銀行退款唯一流水
                    <Input
                      value={bankReference}
                      disabled={busy || pending?.kind === "REFUND_COMPLETE"}
                      onChange={e => setBankReference(e.target.value)}
                    />
                  </Label>
                  <Label className="block">
                    原銀行退款對帳檔 SHA256（64位小寫）
                    <Input
                      value={statement}
                      disabled={busy}
                      onChange={e => setStatement(e.target.value)}
                    />
                  </Label>
                  <Label className="block">
                    銀行實際完成時間（含時區，如 2026-12-15T09:00:00+08:00）
                    <Input
                      value={settledAt}
                      disabled={busy}
                      onChange={e => setSettledAt(e.target.value)}
                    />
                  </Label>
                  <p>
                    僅人工核對原銀行已完成且精確 {r.amountCents} 分、原末五碼{" "}
                    {r.source.accountLast5} 的證據後登錄。缺權威保持
                    UNKNOWN；不會發出任何銀行付款指令。
                  </p>
                  <div className="flex gap-3 flex-wrap">
                    <Button
                      variant="outline"
                      disabled={
                        (pending?.kind === "REFUND_COMPLETE"
                          ? r.completionOperation?.operationKey !==
                              pending.operationKey ||
                            busy ||
                            !loaded ||
                            storageFailed ||
                            !!list.error ||
                            list.isFetching
                          : blocked) ||
                        !/^[a-f0-9]{64}$/.test(statement) ||
                        bankReference.length < 8 ||
                        !Number.isFinite(Date.parse(settledAt)) ||
                        reason.trim().length < 8 ||
                        !!bankPending
                      }
                      onClick={() =>
                        void (pending?.kind === "REFUND_COMPLETE"
                          ? savePendingBankEvidence()
                          : run("BANK_EVIDENCE"))
                      }
                    >
                      保存已核對銀行證據（不代表完成）
                    </Button>
                    <Button
                      disabled={blocked || bankReference.length < 8}
                      onClick={() => void run("REFUND_COMPLETE")}
                    >
                      依原銀行證據確認完成／無證據待確認
                    </Button>
                  </div>
                </>
              ) : null}
              {r.completion ? (
                <p>
                  原銀行退款已核實完成：{r.completion.bankReference}；實際時間{" "}
                  {r.completion.settledAt}；證據 {r.completion.statementSha256}
                </p>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}
      {pending ? (
        <div role="status">
          原 {pending.kind} 操作待確認：{pending.operationKey}
          。不得更換識別重送。
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void reconcile()}
          >
            查原操作收據／原退款證據
          </Button>
        </div>
      ) : null}
      {bankPending ? (
        <div role="status">
          原銀行證據登錄待確認：{bankPending.operationKey}。不得更換識別重送。
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void reconcileBankEvidence()}
          >
            查原銀行證據登錄收據
          </Button>
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </section>
  );
}
