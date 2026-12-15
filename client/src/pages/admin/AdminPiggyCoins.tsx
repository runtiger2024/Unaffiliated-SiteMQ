import { useEffect, useRef, useState } from "react";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { useAuth } from "@/_core/hooks/useAuth";
import { useQueryClient } from "@tanstack/react-query";
import { getWebSession, isCurrentWebSession } from "@/lib/v402W0/session";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  coinPolicy,
  policyDraft,
  policyStatus,
  taiwanDateTime,
  wholeCoinRules,
  type CoinPolicyKind,
  type CoinRulesView,
  type PolicySetting,
} from "@/lib/adminPolicyControls";
import { toast } from "sonner";
import { CoinProgramAdmin } from "@/components/CoinProgramAdmin";
import { CoinManualAdjustmentAdmin } from "@/components/CoinManualAdjustmentAdmin";
import {
  CoinReadAdmin,
  CoinActivityAllocationAdmin,
  useCoinAdminPullRefresh,
} from "@/components/CoinOperationsAdmin";
import {
  saveActivityDraft,
  saveCatalogDraft,
  type CoinActivitySetting,
  type CoinCatalogSetting,
} from "@/lib/coinAdminForms";

type CandidateTask = {
  id: string;
  activityId: string;
  status: string;
  url: string | null;
  evidence: string;
  periodsPaid: number;
  periods: number;
  nextDueAt: string | null;
  phrase?: string | null;
  wordCount?: number | null;
  durationSeconds?: number | null;
};
type Operation =
  | "adminReview"
  | "adminVerifyDue"
  | "adminSaveRules"
  | "adminAllocateActivity";
type Pending = { requestId: string; kind: Operation; accountId: number };
export const coinAdminStorageKey = (id: number) =>
  `runpiggy_coin_admin_receipt_v1_${id}`;
const policies: [CoinPolicyKind, string][] = [
  ["master", "小豬幣基本功能"],
  ["newcomerVouchers", "新會員免費券"],
  ["dailyRewards", "日常回饋"],
];
export default function AdminPiggyCoins() {
  const auth = useAuth();
  return (
    <AdminDashboardLayout>
      {auth.user?.role === "admin" ? (
        <AdminPiggyCoinsContent
          key={`${auth.user.id}:${auth.sessionScope.epoch}`}
          accountId={auth.user.id}
          auth={auth}
        />
      ) : (
        <p role="alert">請以管理員身分登入後操作。</p>
      )}
    </AdminDashboardLayout>
  );
}
function PolicyControls({
  kind,
  title,
  saved,
  disabled,
  onSave,
}: {
  kind: CoinPolicyKind;
  title: string;
  saved: PolicySetting;
  disabled: boolean;
  onSave: (kind: CoinPolicyKind, enabled: boolean, date: string) => void;
}) {
  const [enabled, setEnabled] = useState(saved.enabled),
    [date, setDate] = useState(() => taiwanDateTime(saved.effectiveAt)),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (!dirty) {
      setEnabled(saved.enabled);
      setDate(taiwanDateTime(saved.effectiveAt));
    }
  }, [saved.enabled, saved.effectiveAt, dirty]);
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">
        {title} · {policyStatus(saved)}
      </h3>
      <p className="text-sm">
        已保存生效時間（台灣）：
        {taiwanDateTime(saved.effectiveAt).replace("T", " ") || "未設定"}
      </p>
      <label className="flex items-center gap-3 min-h-11">
        <input
          id={`coin-${kind}-enabled`}
          type="checkbox"
          checked={enabled}
          disabled={disabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            setDirty(true);
          }}
        />
        {title}啟用
      </label>
      <label
        className="block text-sm font-medium"
        htmlFor={`coin-${kind}-date`}
      >
        {title}生效時間（台灣 UTC+08:00）
      </label>
      <Input
        id={`coin-${kind}-date`}
        type="datetime-local"
        step="0.001"
        value={date}
        disabled={disabled || !!saved.effectiveAt}
        onChange={(e) => {
          setDate(e.target.value);
          setDirty(true);
        }}
      />
      {saved.effectiveAt && (
        <p className="text-sm text-muted-foreground">
          首次生效時間已固定，僅可切換啟用狀態。
        </p>
      )}
      {kind === "newcomerVouchers" && (
        <p className="text-sm">
          註冊免費取得 5 張各 NT$100 的券，每單限用 1
          張；無使用期限、無最低消費門檻。適用集運及商城。
        </p>
      )}
      {kind === "ambassador" && (
        <p className="text-sm">
          免費申請，不需商業會員資格或消費達標。首發固定 10,000 幣、1 期；
          作品須為至少 500 字文章或至少 180 秒影片，由管理員人工核實後發放。
          支援痞客邦、YouTube、TikTok、小紅書，不含 Facebook、Instagram。
          開關僅控制新申請，不取消已受理申請、已核准資格或歷史獎勵；不受日常回饋及新會員免費券開關影響。
        </p>
      )}
      {kind === "dailyRewards" && (
        <p className="text-sm">
          固定規則：一般自用 0%、商業自用 0.5%；一般推薦 0.5%、高階推薦
          1%。前三單上限分別為 200／300／500 幣及 400／600／1,000 幣。原基本運費
          3% 固定預留；取較優、不相乘。日常推薦固定
          0.5%／1%，不疊乘會員推薦倍率。以上比例與上限不可調整。
        </p>
      )}
      <Button disabled={disabled} onClick={() => onSave(kind, enabled, date)}>
        保存{title}
      </Button>
    </section>
  );
}
function AdminPiggyCoinsContent({
  accountId,
  auth,
}: {
  accountId: number;
  auth: ReturnType<typeof useAuth>;
}) {
  const api = (trpc as any).piggyCoins;
  const [taskGroup, setTaskGroup] = useState(() => typeof window !== "undefined" && window.location.hash === "#ambassador" ? "ambassador" : "activities");
  const tasks = api.task.useQuery(
    { admin: true, ...(taskGroup === "ambassador" ? {activityId: "ambassador_launch"} : {}) },
    { retry: false, refetchOnWindowFocus: false }
  );
  const rules = api.rules.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shop = api.shop.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [evidence, setEvidence] = useState("");
  const [config, setConfig] = useState("");
  const [pending, setPending] = useState<Pending | null>(null),
    [loadingPending, setLoadingPending] = useState(true),
    [lockFailed, setLockFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const [checkedReceipt, setCheckedReceipt] = useState<any>(null);
  const receipt = api.task.useQuery(
    { requestId: pending?.requestId || "not-requested" },
    { enabled: false, retry: false },
  );
  const review = api.adminReview.useMutation({ retry: false });
  const verify = api.adminVerifyDue.useMutation({ retry: false });
  const save = api.adminSaveRules.useMutation({ retry: false });
  const allocate = api.adminAllocateActivity.useMutation({ retry: false });
  const [allocation, setAllocation] = useState<any>(null);
  const scope = useRef(getWebSession()),
    alive = useRef(true),
    lock = useRef(false),
    pendingRef = useRef<Pending | null>(null),
    authRef = useRef(auth),
    restoreId = useRef<string | null>(null),
    queryClient = useQueryClient();
  authRef.current = auth;
  const current = () =>
    alive.current &&
    isCurrentWebSession(scope.current) &&
    scope.current.accountId === accountId &&
    authRef.current.user?.id === accountId &&
    authRef.current.user?.role === "admin" &&
    !authRef.current.error;
  useEffect(() => {
    alive.current = true;
    try {
      const raw = sessionStorage.getItem(coinAdminStorageKey(accountId));
      if (raw) {
        const p = JSON.parse(raw);
        if (
          p.accountId !== accountId ||
          ![
            "adminReview",
            "adminVerifyDue",
            "adminSaveRules",
            "adminAllocateActivity",
          ].includes(p.kind) ||
          typeof p.requestId !== "string" ||
          !/^[A-Za-z0-9_:./-]{8,128}$/.test(p.requestId) ||
          Object.keys(p).some(
            (k) => !["requestId", "kind", "accountId"].includes(k),
          )
        )
          throw Error("原操作鎖格式異常");
        pendingRef.current = p;
        restoreId.current = p.requestId;
        setPending(p);
      }
    } catch {
      setLockFailed(true);
      toast.error("原操作鎖無法確認，請聯繫客服，不得重送");
    } finally {
      setLoadingPending(false);
    }
    return () => {
      alive.current = false;
      const filter = {
        predicate: (q: { queryKey: readonly unknown[] }) => {
          const head = q.queryKey[0];
          return (Array.isArray(head) ? head[0] : head) === "piggyCoins";
        },
      };
      void queryClient.cancelQueries(filter);
      queryClient.removeQueries(filter);
    };
  }, [accountId, queryClient]);
  async function freshAdmin() {
    if (!current()) throw Error("登入狀態已變更");
    const fresh = await authRef.current.refresh();
    if (
      !current() ||
      fresh.error ||
      fresh.data?.id !== accountId ||
      fresh.data?.role !== "admin"
    )
      throw Error("請重新確認管理員登入狀態");
  }
  function persist(p: Pending) {
    const raw = JSON.stringify(p);
    if (sessionStorage.getItem(coinAdminStorageKey(accountId)))
      throw Error("已有原請求待查核，請重新讀取並查原收據");
    sessionStorage.setItem(coinAdminStorageKey(accountId), raw);
    if (sessionStorage.getItem(coinAdminStorageKey(accountId)) !== raw)
      throw Error("原請求識別無法保存，尚未送出");
    pendingRef.current = p;
    setPending(p);
    setCheckedReceipt(null);
  }
  function validReceipt(r: any, p: Pending) {
    return (
      r?.state === "CONFIRMED" &&
      typeof r.receiptId === "string" &&
      r.receiptId.length > 0 &&
      (!r.requestId || r.requestId === p.requestId) &&
      (!r.operation || r.operation === p.kind) &&
      (p.kind !== "adminSaveRules" || Number.isSafeInteger(r.revision)) &&
      (p.kind !== "adminAllocateActivity" ||
        (Number.isSafeInteger(r.snapshot?.userId) &&
          r.snapshot.userId > 0 &&
          typeof r.snapshot?.commitmentKey === "string" &&
          typeof r.basisReceiptId === "string" &&
          [r.costCents, r.usedCents, r.capCents].every(
            (n) => Number.isSafeInteger(n) && n >= 0,
          ) &&
          r.usedCents <= r.capCents))
    );
  }
  function unlock(p: Pending, r: any) {
    if (
      !current() ||
      pendingRef.current?.requestId !== p.requestId ||
      !validReceipt(r, p)
    )
      return;
    sessionStorage.removeItem(coinAdminStorageKey(accountId));
    if (sessionStorage.getItem(coinAdminStorageKey(accountId)))
      throw Error("原操作鎖未清除");
    if (p.kind === "adminAllocateActivity") setAllocation(r);
    pendingRef.current = null;
    setPending(null);
    setCheckedReceipt(null);
    toast.success(`已確認收據 ${r.receiptId}`);
    void tasks.refetch();
    void rules.refetch();
    void shop.refetch();
  }
  async function acknowledge() {
    const p = pendingRef.current,
      data = checkedReceipt;
    if (!p || lock.current || !current() || data?.state !== "CONFIRMED") return;
    lock.current = true;
    setBusy(true);
    try {
      await freshAdmin();
      if (current()) unlock(p, data.receipt);
    } catch (e) {
      if (current()) toast.error((e as Error).message);
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function reconcile() {
    const p = pendingRef.current;
    if (!p || lock.current || !current()) return;
    lock.current = true;
    setBusy(true);
    try {
      await freshAdmin();
      if (!current()) return;
      const result = await receipt.refetch();
      if (current() && pendingRef.current?.requestId === p.requestId) {
        if (result.error) throw result.error;
        const data = result.data;
        if (data?.state === "CONFIRMED" && validReceipt(data.receipt, p))
          setCheckedReceipt(data);
        else {
          setCheckedReceipt({ state: "UNKNOWN" });
          toast.error("原請求尚未確認，請稍後查詢；不得重送");
        }
      }
    } catch (e) {
      if (current()) toast.error((e as Error).message);
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  useEffect(() => {
    if (!loadingPending && pending && restoreId.current === pending.requestId) {
      restoreId.current = null;
      void reconcile();
    }
  }, [loadingPending, pending]);
  async function run(operation: Operation, prepare: () => Promise<any> | any) {
    if (
      lock.current ||
      pendingRef.current ||
      loadingPending ||
      lockFailed ||
      !current()
    )
      return;
    lock.current = true;
    setBusy(true);
    let p: Pending | null = null;
    try {
      await freshAdmin();
      const payload = await prepare();
      if (!current()) return;
      p = {
        requestId: `admin-coins:${crypto.randomUUID()}`,
        kind: operation,
        accountId,
      };
      persist(p);
      const result = await {
        adminReview: review,
        adminVerifyDue: verify,
        adminSaveRules: save,
        adminAllocateActivity: allocate,
      }[operation].mutateAsync({ ...payload, requestId: p.requestId });
      if (!current()) return;
      if (!validReceipt(result, p)) throw Error("結果未確認");
      unlock(p, result);
    } catch (e) {
      if (current()) {
        toast.error(
          `${(e as Error).message}${p && pendingRef.current ? "；請查詢原請求收據" : "，尚未送出"}`,
        );
      }
    } finally {
      lock.current = false;
      if (current()) setBusy(false);
    }
  }
  async function latestRules(): Promise<CoinRulesView> {
    const r = await rules.refetch();
    if (
      !current() ||
      r.error ||
      !r.data ||
      !Number.isSafeInteger(r.data.revision)
    )
      throw Error("設定讀取失敗，請重新讀取");
    return r.data;
  }
  function savePolicy(kind: CoinPolicyKind, enabled: boolean, date: string) {
    void run("adminSaveRules", async () => {
      const latest = await latestRules();
      const next = policyDraft(coinPolicy(latest, kind), enabled, date);
      return kind === "master"
        ? { ...wholeCoinRules(latest), ...next }
        : { ...wholeCoinRules(latest), [kind]: next };
    });
  }
  function saveActivity(
    a: CoinActivitySetting,
    revision: number,
    creating: boolean,
  ) {
    void run("adminSaveRules", async () =>
      saveActivityDraft(await latestRules(), revision, a, creating),
    );
  }
  function saveCatalog(
    c: CoinCatalogSetting,
    money: string,
    percent: string,
    revision: number,
    creating: boolean,
  ) {
    void run("adminSaveRules", async () => {
      const latest = await latestRules(),
        catalog = await shop.refetch();
      if (!current() || catalog.error || !Array.isArray(catalog.data?.items))
        throw Error("兌換目錄讀取失敗，請重新讀取");
      return saveCatalogDraft(
        latest,
        revision,
        c,
        money,
        percent,
        catalog.data.items,
        creating,
      );
    });
  }
  const rows: CandidateTask[] = (tasks.error || tasks.isFetching ? [] : (tasks.data?.items ?? [])).filter((row: CandidateTask) => taskGroup === "ambassador" ? row.activityId === "ambassador_launch" : row.activityId !== "ambassador_launch");
  const disabled =
    busy ||
    !!pending ||
    loadingPending ||
    lockFailed ||
    review.isPending ||
    verify.isPending ||
    save.isPending ||
    allocate.isPending ||
    !!auth.error ||
    !current();
  const pull = useCoinAdminPullRefresh(async () => {
    const results = await Promise.allSettled([
      rules.refetch(), shop.refetch(), tasks.refetch(),
    ]);
    if (results.some(result => result.status === "rejected" || result.value?.error))
      throw Error("資料讀取未確認");
  }, disabled || rules.isFetching || shop.isFetching || tasks.isFetching);
  return (
    <div {...pull.handlers} className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      <header>
        <h1 className="text-2xl font-bold">小豬幣管理</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          10 幣折 NT$1，僅供折抵；不與既有積分或可提款餘額合併。
        </p>
      </header>
      <CoinManualAdjustmentAdmin />
      <Card id="ambassador">
        <CardHeader><CardTitle>推廣大使申請設定</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {rules.data ? <PolicyControls
            key={`ambassador:${rules.data.revision}`}
            kind="ambassador" title="推廣大使申請"
            saved={coinPolicy(rules.data, "ambassador")}
            disabled={disabled || rules.isFetching || !!rules.error}
            onSave={savePolicy}
          /> : <p>設定讀取中…</p>}
          <Button variant="outline" onClick={() => setTaskGroup("ambassador")}>推廣大使申請審核</Button>
        </CardContent>
      </Card>
      <Card id="coin-application-review">
        <CardHeader>
          <CardTitle>{taskGroup === "ambassador" ? "推廣大使申請審核" : "人工核實後發放"}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setTaskGroup("activities")}>一般活動核實</Button>
            <Button variant="outline" onClick={() => setTaskGroup("ambassador")}>推廣大使申請審核</Button>
          </div>
          {taskGroup === "ambassador" ? <p className="text-sm">確認本人原創作品、公開網址及文章字數或影片秒數，記錄人工核實證據後才可核准首發 10,000 幣。申請提交本身不發幣。</p> : <p className="text-sm">
            Threads
            每篇1000幣×3期、小紅書1000幣×6期。每月須重新人工核實有效才發一期，不自動監測社群貼文。刪文只停後續，不追扣已發。
          </p>}
          <label className="block text-sm font-medium" htmlFor="coin-evidence">
            管理核實證據／理由（所有核實必填）
          </label>
          <Textarea
            id="coin-evidence"
            value={evidence}
            onChange={(e) => setEvidence(e.target.value)}
            placeholder="請記錄人工查驗時間、內容與證據"
          />
          {tasks.isLoading && <p>讀取中…</p>}
          {tasks.error && (
            <p role="alert" className="text-red-700">
              {tasks.error.message}
            </p>
          )}
          {rows.length === 0 &&
            !tasks.isLoading &&
            !tasks.isFetching &&
            !tasks.error &&
            tasks.data && (
              <p className="text-muted-foreground">目前沒有任務資料。</p>
            )}
          {rows.map((row) => (
            <section key={row.id} className="rounded-xl border p-4 space-y-2">
              <div className="font-semibold">
                {row.activityId} · {row.status}
              </div>
              <p className="text-sm break-all">{row.id}</p>
              {row.activityId === "ambassador_launch" && <p className="text-sm">專屬口令：{row.phrase ?? "—"} · 文章字數：{row.wordCount ?? "—"} · 影片秒數：{row.durationSeconds ?? "—"}</p>}
              {row.url && (
                <a
                  href={row.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline text-sm break-all"
                >
                  人工開啟核實原貼文
                </a>
              )}
              <p className="text-sm whitespace-pre-wrap">{row.evidence}</p>
              <p className="text-sm">
                已發 {row.periodsPaid}/{row.periods} 期 · 下期{" "}
                {row.nextDueAt ?? "—"}
              </p>
              <div className="flex flex-wrap gap-2">
                {row.status === "PENDING" && (
                  <>
                    <Button
                      disabled={
                        disabled ||
                        !!tasks.error ||
                        tasks.isFetching ||
                        evidence.trim().length < 3
                      }
                      onClick={() =>
                        void run("adminReview", () => ({
                          submissionId: row.id,
                          decision: "APPROVE",
                          evidence,
                        }))
                      }
                    >
                      核實通過／發首期
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        disabled ||
                        !!tasks.error ||
                        tasks.isFetching ||
                        evidence.trim().length < 3
                      }
                      onClick={() =>
                        void run("adminReview", () => ({
                          submissionId: row.id,
                          decision: "REJECT",
                          evidence,
                        }))
                      }
                    >
                      拒絕
                    </Button>
                  </>
                )}
                {row.status === "ACTIVE" && (
                  <>
                    <Button
                      disabled={
                        disabled ||
                        !!tasks.error ||
                        tasks.isFetching ||
                        evidence.trim().length < 3 ||
                        !row.nextDueAt ||
                        Date.parse(row.nextDueAt) > Date.now()
                      }
                      onClick={() =>
                        void run("adminVerifyDue", () => ({
                          submissionId: row.id,
                          valid: true,
                          evidence,
                        }))
                      }
                    >
                      本期重新核實並發放
                    </Button>
                    <Button
                      variant="outline"
                      disabled={
                        disabled ||
                        !!tasks.error ||
                        tasks.isFetching ||
                        evidence.trim().length < 3
                      }
                      onClick={() =>
                        void run("adminVerifyDue", () => ({
                          submissionId: row.id,
                          valid: false,
                          evidence,
                        }))
                      }
                    >
                      已刪文／停止後續
                    </Button>
                  </>
                )}
              </div>
            </section>
          ))}
        </CardContent>
      </Card>
      <CoinActivityAllocationAdmin
        activities={(rules.data?.activities ?? []) as CoinActivitySetting[]}
        disabled={disabled || rules.isFetching || !!rules.error || !rules.data}
        evidence={evidence}
        allocation={allocation}
        onAllocate={(prepare) => void run("adminAllocateActivity", prepare)}
      />
      {pending && (
        <Card className="border-amber-500">
          <CardHeader>
            <CardTitle>結果待查核，禁止自動重送</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="break-all text-sm">{pending.requestId}</p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void reconcile()}
            >
              查詢原請求收據
            </Button>
            <p className="text-sm">
              {checkedReceipt?.state ?? "UNKNOWN"}；查無收據不等於操作失敗。
            </p>
            {checkedReceipt?.state === "CONFIRMED" && (
              <Button disabled={busy} onClick={() => void acknowledge()}>
                已核對確認收據，解除操作鎖
              </Button>
            )}
            <pre className="text-xs overflow-auto">
              {checkedReceipt ? JSON.stringify(checkedReceipt, null, 2) : ""}
            </pre>
          </CardContent>
        </Card>
      )}
      {lockFailed && (
        <p role="alert">原操作鎖無法確認，請聯繫客服，不得重送。</p>
      )}
      {rules.data && shop.data && !rules.error && !shop.error && (
        <CoinProgramAdmin
          key={`program:${rules.data.revision}`}
          revision={rules.data.revision}
          activities={rules.data.activities}
          items={shop.data.items}
          disabled={disabled || rules.isFetching || shop.isFetching}
          onActivity={saveActivity}
          onCatalog={saveCatalog}
        />
      )}
      {shop.error && <p role="alert">兌換目錄讀取失敗，請重新讀取。</p>}
      <CoinReadAdmin />
      <Card>
        <CardHeader>
          <CardTitle>版本化規則與兌換目錄</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm">
            目前版本 {rules.data?.revision ?? "—"} ·{" "}
            {rules.data
              ? policyStatus(coinPolicy(rules.data, "master"))
              : "讀取中"}
            。首次生效時間不可變更，關閉不撤銷已核准來源。活動須保留人工核實。
          </p>
          <Button
            variant="outline"
            disabled={disabled || !rules.data || shop.isLoading || !!shop.error}
            onClick={() =>
              setConfig(
                JSON.stringify(
                  {
                    ...wholeCoinRules(rules.data),
                    shop: shop.data?.items ?? [],
                  },
                  null,
                  2,
                ),
              )
            }
          >
            載入目前設定到編輯器
          </Button>
          <label htmlFor="coin-config" className="block text-sm font-medium">
            進階設定 JSON（活動與兌換目錄）
          </label>
          <Textarea
            id="coin-config"
            value={config}
            onChange={(e) => setConfig(e.target.value)}
            className="min-h-80 font-mono text-xs"
          />
          <Button
            disabled={disabled || !config.trim() || !rules.data}
            onClick={() => {
              try {
                const input = JSON.parse(config);
                void run("adminSaveRules", async () => {
                  const latest = await latestRules();
                  if (input.expectedRevision !== latest.revision)
                    throw Error("設定版本已更新，請重新載入後編輯");
                  if ("requestId" in input)
                    throw Error("請勿在設定中填寫請求識別");
                  const merged = { ...wholeCoinRules(latest), ...input };
                  for (const kind of [
                    "master",
                    "newcomerVouchers",
                    "dailyRewards",
                    ...(merged.ambassador ? ["ambassador" as const] : []),
                  ] as const) {
                    const p = kind === "master" ? merged : merged[kind];
                    const checked = policyDraft(
                      coinPolicy(latest, kind),
                      p.enabled,
                      taiwanDateTime(p.effectiveAt),
                    );
                    if (kind === "master") Object.assign(merged, checked);
                    else merged[kind] = checked;
                  }
                  return merged;
                });
              } catch {
                toast.error("JSON 格式錯誤");
              }
            }}
          >
            保存規則
          </Button>
          <p className="text-sm">
            暱稱、許願與延倉兌換尚未開放。原免費客服不收幣。券與商業優惠只取較優，不重複疊加。
          </p>
          {rules.error && (
            <p role="alert">設定讀取失敗：{rules.error.message}</p>
          )}
          <p className="text-sm">
            以下設定可獨立保存，不需填寫
            JSON；每次使用最新版本，保留其他設定。未配置的方案預設關閉。小豬幣基本功能控制原活動、兌換與推薦；新會員免費券、日常回饋及推廣大使申請獨立啟用，不受此開關影響。
          </p>
          {rules.data &&
            policies.map(([kind, title]) => (
              <PolicyControls
                key={`${kind}:${rules.data.revision}`}
                kind={kind}
                title={title}
                saved={coinPolicy(rules.data, kind)}
                disabled={disabled || rules.isFetching || !!rules.error}
                onSave={savePolicy}
              />
            ))}
        </CardContent>
      </Card>
    </div>
  );
}
