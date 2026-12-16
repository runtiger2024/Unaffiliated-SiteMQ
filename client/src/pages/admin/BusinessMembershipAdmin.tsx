import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import {
  displayMoneyInput,
  displayUnits,
  exactMoneyInput,
  exactUnits,
  policyDraft,
  policyStatus,
  taiwanDateTime,
  type PolicySetting,
} from "@/lib/adminPolicyControls";
import { useQueryClient } from "@tanstack/react-query";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import type { CreateTRPCReact } from "@trpc/react-query";
import type { BusinessMembershipRouter } from "../../../../server/routers/businessMembership";
import type {
  MembershipConfig,
  MembershipReceipt,
  MembershipApplication,
} from "../../../../shared/businessMembership";
import {
  emptyMembershipConfig,
  membershipConfigSchema,
  approveMembershipSchema,
} from "../../../../shared/businessMembership";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MembershipApplicationNotice } from "@/components/BusinessMembershipActions";
import { BusinessMembershipLifecycleAdmin } from "@/components/BusinessMembershipLifecycleAdmin";
import { useCoinAdminPullRefresh } from "@/components/CoinOperationsAdmin";
import { Switch } from "@/components/ui/switch";
import { AdminActionBar, AdminRecordShell, AdminRuleHelp, AdminWorkSections, useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
/** 沿用已認證的 tRPC provider，限定會員管理 API 型別。 */
const api = (
  trpc as unknown as {
    businessMembership: CreateTRPCReact<BusinessMembershipRouter, unknown>;
  }
).businessMembership;
const numericFields = [
  ["annualFeeCents", "年費（台幣元）", 0],
  ["spendingThresholdCents", "滿額門檻（台幣元）", 0],
  ["discountBps", "運費減免（%）", 2],
  ["referralMultiplierBps", "推薦倍率（倍）", 4],
  ["validityDays", "權益有效天數", 0],
  ["spendingLookbackDays", "累計回溯天數", 0],
] as const;
type MembershipDraft = MembershipConfig & { effectiveAt?: string | null };
type NumericName = (typeof numericFields)[number][0];
function rawFields(config: MembershipDraft) {
  return Object.fromEntries(
    numericFields.map(([name, , decimals]) => [
      name,
      name === "annualFeeCents" || name === "spendingThresholdCents"
        ? displayMoneyInput(config[name])
        : displayUnits(config[name], decimals),
    ])
  ) as Record<NumericName, string>;
}
function legacyConfig(draft: MembershipDraft) {
  const { effectiveAt: _, ...legacy } = draft;
  return legacy;
}
type Pending = {
  kind: "CONFIG" | "REVIEW";
  operationKey: string;
  accountId: number;
};
function key(id: number) {
  return `runpiggy_membership_admin_receipt_v1_${id}`;
}
/** 僅保存原請求識別，以便恢復待確認操作，不保存設定或個資。 */
export function BusinessMembershipAdmin({ levelSettings, levelDirty = false, levelBusy = false }: { levelSettings?: ReactNode; levelDirty?: boolean; levelBusy?: boolean }) {
  const auth = useAuth();
  return auth.user?.role === "admin" ? (
    <MembershipAdminContent
      key={`${auth.user.id}:${auth.sessionScope.epoch}`}
      accountId={auth.user.id}
      auth={auth}
      levelSettings={levelSettings}
      levelDirty={levelDirty}
      levelBusy={levelBusy}
    />
  ) : <>{levelSettings}</>;
}
function MembershipAdminContent({
  accountId,
  auth,
  levelSettings,
  levelDirty,
  levelBusy,
}: {
  accountId: number;
  auth: ReturnType<typeof useAuth>;
  levelSettings?: ReactNode;
  levelDirty: boolean;
  levelBusy: boolean;
}) {
  const config = api.adminConfig.useQuery(undefined, {
      retry: false,
      refetchOnWindowFocus: false,
    }),
    list = api.adminApplications.useQuery(undefined, {
      retry: false,
      refetchOnWindowFocus: false,
    });
  const save = api.saveConfig.useMutation({ retry: false }),
    review = api.review.useMutation({ retry: false });
  const queryClient = useQueryClient(),
    scope = useRef(getWebSession());
  const authRef = useRef(auth);
  authRef.current = auth;
  const current = () =>
    alive.current &&
    isCurrentWebSession(scope.current) &&
    scope.current.accountId === accountId &&
    authRef.current.user?.id === accountId &&
    authRef.current.user?.role === "admin" &&
    !authRef.current.error;
  async function freshAdmin() {
    if (!current()) throw Error("登入狀態已變更");
    const r = await authRef.current.refresh();
    if (
      !current() ||
      r.error ||
      r.data?.id !== accountId ||
      r.data?.role !== "admin"
    )
      throw Error("請重新確認管理員登入狀態");
  }
  const [draft, setDraft] = useState<MembershipDraft>({
      ...emptyMembershipConfig,
      effectiveAt: null,
    }),
    [version, setVersion] = useState<number | null>(null),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<Pending | null>(null),
    [loadingPending, setLoadingPending] = useState(true),
    [busy, setBusy] = useState(false),
    [lockFailed, setLockFailed] = useState(false);
  const [selected, setSelected] = useState<MembershipApplication | null>(null),
    [reference, setReference] = useState(""),
    [amount, setAmount] = useState(""),
    [note, setNote] = useState("");
  const [raw, setRaw] = useState(() => rawFields(emptyMembershipConfig)),
    [unitErrors, setUnitErrors] = useState<
      Partial<Record<NumericName, string>>
    >({}),
    [effectiveDate, setEffectiveDate] = useState("");
  const [activeWork, setActiveWork] = useState("plan");
  const [reviewDirty, setReviewDirty] = useState(false);
  const [lifecycleState, setLifecycleState] = useState({ dirty: false, busy: false, pending: false });
  useAdminLeaveGuard(dirty || reviewDirty || levelDirty || lifecycleState.dirty, busy || !!pending || levelBusy || lifecycleState.busy || lifecycleState.pending);
  const canChangeApplication = useAdminLeaveGuard(reviewDirty, busy || !!pending);
  function inspectApplication(a: MembershipApplication) {
    if (selected?.id !== a.id && !canChangeApplication()) return;
    if (selected?.id !== a.id) {
      setSelected(a);
      setAmount(String(a.snapshot.annualFeeCents ?? ""));
      setReference("");
      setNote("");
      setReviewDirty(false);
    }
    setActiveWork("applications");
  }
  const savedPolicy = useRef<PolicySetting>({
      enabled: false,
      effectiveAt: null,
    }),
    restoreKey = useRef<string | null>(null);
  const lock = useRef(false),
    alive = useRef(true),
    pendingRef = useRef<Pending | null>(null);
  const receipt = api.operationReceipt.useQuery(
    {
      kind: pending?.kind ?? "CONFIG",
      operationKey: pending?.operationKey ?? "not_a_real_operation_key",
    },
    { enabled: false, retry: false }
  );
  useEffect(() => {
    alive.current = true;
    try {
      const raw = sessionStorage.getItem(key(accountId));
      if (raw) {
        const p = JSON.parse(raw);
        if (
          p.accountId !== accountId ||
          !["CONFIG", "REVIEW"].includes(p.kind) ||
          !/^[-A-Za-z0-9_]{16,128}$/.test(p.operationKey)
        )
          throw new Error("原操作鎖格式異常");
        pendingRef.current = {
          kind: p.kind,
          operationKey: p.operationKey,
          accountId: p.accountId,
        };
        setPending({
          kind: p.kind,
          operationKey: p.operationKey,
          accountId: p.accountId,
        });
        restoreKey.current = p.operationKey;
      }
    } catch {
      setLockFailed(true);
      setError("原操作鎖無法確認，請聯繫客服，不得保存或核款");
    } finally {
      setLoadingPending(false);
    }
    return () => {
      alive.current = false;
      const filter = {
        predicate: (q: { queryKey: readonly unknown[] }) => {
          const head = q.queryKey[0];
          return (
            (Array.isArray(head) ? head[0] : head) === "businessMembership"
          );
        },
      };
      void queryClient.cancelQueries(filter);
      queryClient.removeQueries(filter);
    };
  }, [accountId]);
  useEffect(() => {
    if (config.data && version === null) {
      readBack(config.data.config, config.data.version);
    }
  }, [config.data, version]);
  function readBack(next: MembershipDraft, nextVersion: number) {
    setDraft({ ...next, effectiveAt: next.effectiveAt ?? null });
    setRaw(rawFields(next));
    setUnitErrors({});
    setEffectiveDate(taiwanDateTime(next.effectiveAt));
    savedPolicy.current = {
      enabled: next.enabled,
      effectiveAt: next.effectiveAt ?? null,
    };
    setVersion(nextVersion);
    setDirty(false);
  }
  function updateNumber(name: NumericName, value: string, decimals: number) {
    setRaw(v => ({ ...v, [name]: value }));
    setDirty(true);
    try {
      const n =
        name === "annualFeeCents" || name === "spendingThresholdCents"
          ? exactMoneyInput(value)
          : exactUnits(value, decimals);
      setUnitErrors(v => ({ ...v, [name]: undefined }));
      update(name, n);
    } catch (e) {
      setUnitErrors(v => ({ ...v, [name]: (e as Error).message }));
    }
  }
  function update<K extends keyof MembershipConfig>(
    name: K,
    value: MembershipConfig[K]
  ) {
    setDraft(v => ({ ...v, [name]: value }));
    setDirty(true);
  }
  function persist(p: Pending) {
    if (sessionStorage.getItem(key(accountId)))
      throw Error("已有原操作待確認，請重新讀取並查原收據");
    sessionStorage.setItem(key(accountId), JSON.stringify(p));
    if (sessionStorage.getItem(key(accountId)) !== JSON.stringify(p))
      throw new Error("原操作識別無法保存，尚未送出");
    pendingRef.current = p;
    setPending(p);
  }
  function complete(p: Pending, r: MembershipReceipt) {
    if (!current() || pendingRef.current?.operationKey !== p.operationKey)
      return;
    if (
      r.state !== "CONFIRMED" ||
      r.operationKey !== p.operationKey ||
      r.kind !== p.kind ||
      (p.kind === "CONFIG" &&
        (!r.result?.config || !Number.isSafeInteger(r.result.version)))
    ) {
      setNotice("原操作仍待確認，請查原收據，不得換識別重送");
      return;
    }
    sessionStorage.removeItem(key(accountId));
    if (sessionStorage.getItem(key(accountId)))
      throw new Error("原操作鎖未清除");
    pendingRef.current = null;
    setPending(null);
    setNotice("伺服器收據已確認");
    if (r.result?.config && typeof r.result.version === "number") {
      readBack(r.result.config, r.result.version);
    }
    if (r.result?.application)
      setSelected(a =>
        a?.id === r.result!.application!.id ? r.result!.application! : a
      );
    if (r.result?.application) setReviewDirty(false);
    void config.refetch();
    void list.refetch();
  }
  async function run(
    kind: "CONFIG" | "REVIEW",
    decision?: "APPROVE" | "REJECT"
  ) {
    if (
      lock.current ||
      pendingRef.current ||
      pending ||
      loadingPending ||
      lockFailed ||
      version === null ||
      config.error ||
      list.error ||
      config.isFetching ||
      list.isFetching ||
      !current()
    )
      return;
    if (kind === "REVIEW" && !window.confirm(decision === "APPROVE"
      ? `確認核款並開通會員 #${selected?.accountId} 的原快照期間？本次核對 ${amount} 分。`
      : `確認拒絕會員 #${selected?.accountId} 的本次申請並保留原因？`)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    const p: Pending = { kind, operationKey: crypto.randomUUID(), accountId };
    try {
      await freshAdmin();
      if (!current()) return;
      if (kind === "CONFIG") {
        if (Object.values(unitErrors).some(Boolean))
          throw Error("請修正金額或比例格式");
        const date = policyDraft(
          savedPolicy.current,
          draft.enabled,
          effectiveDate
        );
        const valid = {
          ...membershipConfigSchema.parse(legacyConfig(draft)),
          effectiveAt: date.effectiveAt,
        };
        persist(p);
        const r = await save.mutateAsync({
          operationKey: p.operationKey,
          expectedVersion: version,
          config: valid,
        });
        if (current()) complete(p, r);
      } else {
        if (!selected) throw new Error("請先選擇原申請");
        if (
          decision === "APPROVE" &&
          (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount)))
        )
          throw new Error("請核對銀行流水、精確整數分及原因");
        const input = approveMembershipSchema.parse({
          operationKey: p.operationKey,
          applicationId: selected.id,
          expectedVersion: selected.version,
          decision: decision!,
          bankReference: reference,
          confirmedAmountCents: decision === "REJECT" ? 0 : Number(amount),
          note,
        });
        persist(p);
        const r = await review.mutateAsync(input);
        if (current()) complete(p, r);
      }
    } catch (e) {
      if (current())
        setError(e instanceof Error ? e.message : "原操作結果待確認");
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function reconcile() {
    if (!pending || lock.current || !current()) return;
    lock.current = true;
    setBusy(true);
    try {
      await freshAdmin();
      if (!current()) return;
      const r = await receipt.refetch();
      if (r.error) throw r.error;
      if (r.data && current()) complete(pending, r.data);
    } catch (e) {
      if (current()) setError(String(e));
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  useEffect(() => {
    if (
      !loadingPending &&
      pending &&
      restoreKey.current === pending.operationKey
    ) {
      restoreKey.current = null;
      void reconcile();
    }
  }, [loadingPending, pending]);
  const disabled =
    busy ||
    !!pending ||
    loadingPending ||
    lockFailed ||
    version === null ||
    !!config.error ||
    !!list.error ||
    config.isFetching ||
    list.isFetching;
  const parsed = membershipConfigSchema.safeParse(legacyConfig(draft));
  let dateError = "";
  try {
    policyDraft(savedPolicy.current, draft.enabled, effectiveDate);
  } catch (e) {
    dateError = (e as Error).message;
  }
  const invalidUnits = Object.values(unitErrors).some(Boolean);
  const lifecyclePullBlocked = useRef<(() => boolean) | null>(null);
  const pullBlocked = () =>
    busy || lock.current || loadingPending || !current() ||
    config.isFetching || list.isFetching;
  const pull = useCoinAdminPullRefresh(async () => {
    if (pullBlocked() || lifecyclePullBlocked.current?.()) return;
    const results = await Promise.allSettled([config.refetch(), list.refetch()]);
    if (results.some(result => result.status === "rejected" || result.value?.error))
      throw Error("資料讀取未確認");
  }, pullBlocked());
  return (
    <Card {...pull.handlers} className="min-w-0 border-primary/20 [overflow-wrap:anywhere] [&_button]:max-w-full [&_button]:h-auto [&_button]:shrink [&_input]:min-w-0 [&_select]:min-w-0 [&_label]:min-w-0 [&_label]:block">
      <CardHeader>
        <CardTitle>會員等級與商業會員</CardTitle>
      </CardHeader>
      <CardContent className="min-w-0 space-y-4 text-base">
        <p><UiText id="copy.d023e6400a0f0f41f3da" fallback={"一般等級、免費推廣大使與付費商業會員獨立。空白數值代表未設定，不收費、不套舊年費。新版本不覆寫已核准權益快照。"} /></p>
        {pending ? <AdminActionBar status={`原${pending.kind === "CONFIG" ? "設定保存" : "核款審核"}操作結果待確認，禁止重送。識別：${pending.operationKey}`}>
          <Button variant="outline" disabled={busy} onClick={() => void reconcile()}>查原操作收據</Button>
        </AdminActionBar> : null}
        {error ? <p role="alert" className="text-destructive">{error}</p> : null}
        {notice ? <p role="status">{notice}</p> : null}
        {lifecycleState.pending ? <AdminActionBar status="商業會員權益或銀行退費操作結果待確認，請回原案件查詢原紀錄，不得另開申請或重送。">
          <Button variant="outline" onClick={() => setActiveWork("members")}>返回商業會員原操作</Button>
        </AdminActionBar> : null}
        {(dirty || reviewDirty || levelDirty || lifecycleState.dirty) ? <p role="status">有未儲存內容；切換工作會保留草稿。</p> : null}
        <AdminWorkSections active={activeWork} onSelect={setActiveWork}
          disabled={busy || levelBusy || lifecycleState.busy}
          label="會員管理工作" sections={[
          { id: "plan", label: "方案設定", content: <>
        <AdminRuleHelp title="方案與核款規則">
          <p className="leading-7">
            年費與滿額門檻請輸入整數元；舊有非整元金額以元分讀回（如
            101元1分），可精確保留，不四捨五入。運費減免仍可在後台調整，與普通等級取較優、不疊加；推薦倍率僅適用原小豬幣推薦政策。新版日常推薦固定
            0.5%／1%，不疊乘會員推薦倍率。折扣最多兩位、倍率最多四位小數。設定完整才能啟用；新版滿額只核對單筆基本運費，不作開通前消費資格；舊版累計資格按原設定及申請快照保留。不改歷史積分、不新增提領。
          </p>
        </AdminRuleHelp>
        {config.error ? (
          <p role="alert">設定讀取失敗：{config.error.message}</p>
        ) : null}
        <p>
          服務端設定版本：{version ?? "讀取中"}
          {dirty ? "；有未保存草稿（重新讀取不覆蓋）" : ""}
        </p>
        <Label className="block">
          方案版本
          <Input
            value={draft.revision ?? ""}
            disabled={disabled}
            placeholder="尚未設定；每次保存新版本"
            onChange={e => update("revision", e.target.value.trim() || null)}
          />
        </Label>
        <div className="grid gap-4 md:grid-cols-2">
          {numericFields.map(([name, label, decimals]) => (
            <Label key={name}>
              {label}
              <Input
                id={`membership-${name}`}
                inputMode={decimals ? "decimal" : "numeric"}
                value={raw[name]}
                disabled={
                  disabled ||
                  (name === "spendingLookbackDays" &&
                    draft.spendingBasis === "SINGLE_BASIC_FREIGHT_V2")
                }
                placeholder="尚未設定"
                onChange={e => updateNumber(name, e.target.value, decimals)}
              />
              {unitErrors[name] ? (
                <span role="alert">{unitErrors[name]}</span>
              ) : null}
            </Label>
          ))}
        </div>
        <Label className="block">
          滿額適用基礎
          <select
            className="block w-full min-h-11 border rounded p-2"
            value={draft.spendingBasis ?? ""}
            disabled={disabled}
            onChange={e => {
              const basis =
                e.target.value === "SINGLE_BASIC_FREIGHT_V2"
                  ? "SINGLE_BASIC_FREIGHT_V2"
                  : e.target.value === "DELIVERED_SHIPMENT_PAID_TOTAL_V1"
                    ? "DELIVERED_SHIPMENT_PAID_TOTAL_V1"
                    : null;
              update("spendingBasis", basis);
              if (basis === "SINGLE_BASIC_FREIGHT_V2") {
                update("spendingLookbackDays", null);
                setRaw(v => ({ ...v, spendingLookbackDays: "" }));
                setUnitErrors(v => ({ ...v, spendingLookbackDays: undefined }));
              }
            }}
          >
            <option value="">尚未設定</option>
            <option value="DELIVERED_SHIPMENT_PAID_TOTAL_V1"><UiText id="copy.1cf1766dc3c7b1091fc7" fallback={"歷史累計申請資格 V1（保留原快照）"} /></option>
            <option value="SINGLE_BASIC_FREIGHT_V2"><UiText id="copy.24f21fd3833de63463db" fallback={"單筆基本運費折扣門檻 V2（無開通前消費門檻）"} /></option>
          </select>
        </Label>
        <Label className="block">
          會員條款
          <Textarea
            value={draft.termsText ?? ""}
            disabled={disabled}
            rows={5}
            onChange={e => update("termsText", e.target.value || null)}
          />
        </Label>
        <label className="flex items-center gap-3 min-h-11">
          <Switch
            checked={draft.enabled}
            disabled={disabled}
            onCheckedChange={value => update("enabled", value)}
          /><UiText id="copy.4cf5ac1d709e9f4c046a" fallback={"啟用新申請（必須所有設定完整）"} />（草稿：{draft.enabled ? "已啟用" : "未啟用"}）</label>
        <Label className="block" htmlFor="membership-effectiveAt"><UiText id="copy.dc1acd194501c40d5f29" fallback={"方案生效時間（台灣 UTC+08:00）"} /><Input
            id="membership-effectiveAt"
            type="datetime-local"
            step="0.001"
            value={effectiveDate}
            disabled={disabled || !!savedPolicy.current.effectiveAt}
            onChange={e => {
              setEffectiveDate(e.target.value);
              setDirty(true);
            }}
          />
        </Label>
        <p>
          已保存狀態：{policyStatus(savedPolicy.current)}；生效時間（台灣）：
          {taiwanDateTime(savedPolicy.current.effectiveAt).replace("T", " ") ||
            "未設定"}<UiText id="copy.eee8247a821c592d220e" fallback={"。已有生效時間不可變更。"} /></p>
        {dateError ? <p role="alert">{dateError}</p> : null}
        {!parsed.success ? (
          <p role="alert">
            {parsed.error.issues
              .map(i => i.path.join(".") + ": " + i.message)
              .join("；")}
          </p>
        ) : null}
        <AdminActionBar status="本次只儲存商業會員方案新版本；已核准申請維持原權益快照。">
          <Button
            disabled={
              disabled || !parsed.success || invalidUnits || !!dateError
            }
            onClick={() => void run("CONFIG")}
          >
            儲存方案設定並建立新版本
          </Button>
          {pending ? (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void reconcile()}
            >
              查原操作收據
            </Button>
          ) : null}
        </AdminActionBar>
          </> },
          { id: "applications", label: "申請核款", content: <>
        <div hidden={!!selected} inert={selected ? true : undefined} className="space-y-4">
        <h3 className="text-xl font-bold pt-4"><UiText id="copy.12819b2a96e2c17e8630" fallback={"本人申請／銀行憑證核款（最近100筆）"} /></h3>
        {list.error ? (
          <p role="alert">申請列表讀取失敗：{list.error.message}</p>
        ) : null}
        {list.data?.map(a => (
          <div key={a.id} className="border rounded p-3 space-y-2">
            <p>
              會員 #{a.accountId} · {a.status} · v{a.version} ·{" "}
              {a.snapshot.revision}
            </p>
            <p>
              應核款 {a.snapshot.annualFeeCents ?? "未設定"} 分；已確認累計{" "}
              {a.spending.amountCents} 分
            </p>
            <p>
              起訖：{a.startsAt ?? "未核准"} ～ {a.endsAt ?? "未核准"}
            </p>
            <Button
              variant="outline"
              disabled={disabled}
              onClick={() => inspectApplication(a)}
            >
              檢視此申請與憑證
            </Button>
          </div>
        ))}
        {!list.isFetching && !list.error && list.data?.length === 0 ? <p>目前沒有申請紀錄。</p> : null}
        </div>
        {selected ? (
          <AdminRecordShell title={`核對會員 #${selected.accountId} · 申請 ${selected.id}`}
            summary={`${selected.status} · ${selected.snapshot.revision ?? "歷史未設定"} · v${selected.version} · ${selected.startsAt ?? "未核准"} ～ ${selected.endsAt ?? "未核准"}`}
            dirty={reviewDirty} blocked={busy || !!pending}
            onBack={() => { setSelected(null); setReviewDirty(false); }}>
          <AdminWorkSections label="申請案件內容" initial="review" sections={[
          { id: "review", label: "憑證與核款", content: <>
            <p>
              本次核對方案快照：{selected.snapshot.revision}；完整條款請選「本期權益與條款」。
            </p>
            <p>
              憑證狀態：{selected.proof?.state ?? "無"}；末五碼：
              {selected.proof?.accountLast5 ?? "無"}；時間：
              {selected.proof?.transferredAt ?? "無"}
            </p>
            {selected.proof?.url ? (
              <a
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-primary"
                href={selected.proof.url}
              ><UiText id="copy.4a83eaa1e990f50ee7b6" fallback={"開啟本人原憑證（僅人工核對，不自動判付款）"} /></a>
            ) : null}
            <Label className="block">
              銀行唯一入款流水（不得借用已付訂單）
              <Input
                value={reference}
                disabled={disabled}
                onChange={e => { setReference(e.target.value); setReviewDirty(true); }}
              />
            </Label>
            <Label className="block">
              實際核對金額（整數分）
              <Input
                value={amount}
                inputMode="numeric"
                disabled={disabled}
                onChange={e => { setAmount(e.target.value); setReviewDirty(true); }}
              />
            </Label>
            <Label className="block">
              核對說明／拒絕原因
              <Textarea
                value={note}
                disabled={disabled}
                onChange={e => { setNote(e.target.value); setReviewDirty(true); }}
              />
            </Label>
            <AdminActionBar status="核款只開通原申請快照期間；拒絕與核款各自確認。">
              <Button
                disabled={
                  disabled ||
                  !["AWAITING_PROOF", "SUBMITTED"].includes(selected.status) ||
                  selected.proof?.state === "DISPATCHING" ||
                  (Number(amount) > 0 &&
                    (selected.status !== "SUBMITTED" ||
                      selected.proof?.state !== "READY")) ||
                  Number(amount) !== selected.snapshot.annualFeeCents
                }
                onClick={() => void run("REVIEW", "APPROVE")}
              >
                核款並開通快照期間
              </Button>
              <Button
                variant="outline"
                disabled={
                  disabled ||
                  !["AWAITING_PROOF", "SUBMITTED"].includes(selected.status) ||
                  selected.proof?.state === "DISPATCHING"
                }
                onClick={() => void run("REVIEW", "REJECT")}
              >
                拒絕本次申請
              </Button>
            </AdminActionBar>
          </> },
          { id: "snapshot", label: "本期權益與條款", content: <>
            <p>年費：{selected.snapshot.annualFeeCents ?? "未設定"} 分；有效天數：{selected.snapshot.validityDays ?? "未設定"}</p>
            <p>運費減免：{selected.snapshot.discountBps ?? "未設定"} 基點；滿額門檻：{selected.snapshot.spendingThresholdCents ?? "未設定"} 分</p>
            <MembershipApplicationNotice application={selected} />
          </> },
          { id: "history", label: "原核款紀錄", content: <>
            <p>申請時間：{selected.createdAt}</p>
            {selected.review ? <><p>核對人員：#{selected.review.adminId}；核對時間：{selected.review.at}</p>
              <p>原銀行流水：{selected.review.bankReference}；原核款：{selected.review.confirmedAmountCents} 分</p>
              <p className="whitespace-pre-wrap">核對說明：{selected.review.note}</p></> : <p>尚無核款紀錄。</p>}
          </> },
          ]} />
          </AdminRecordShell>
        ) : null}
          </> },
          { id: "members", label: "商業會員名單", content:
        <BusinessMembershipLifecycleAdmin
          accountId={accountId}
          beforeOperation={freshAdmin}
          pullBlocked={pullBlocked}
          pullBlockedRef={lifecyclePullBlocked}
          onWorkspaceState={setLifecycleState}
          onInspect={inspectApplication}
        />
          },
          ...(levelSettings ? [{ id: "levels", label: "等級設定", content: levelSettings }] : []),
        ]} />
      </CardContent>
    </Card>
  );
}
