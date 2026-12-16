import { coinReviewGroupFromHash } from "@/lib/coinAdminReview";
import { UiText } from "@/components/UiText";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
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
import { Switch } from "@/components/ui/switch";
import {
  AdminActionBar,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import { CoinReviewWorkspace } from "@/components/admin/workspace-14-review";
import {
  coinWorkFromHash,
  coinWorkPath,
  EMPTY_COIN_WORK_STATE,
  useCoinWorkspaceState,
  type CoinWorkId,
  type CoinWorkspaceState,
} from "@/components/admin/workspace-14-state";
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
import { coinStatusLabel } from "@/lib/coinAdminForms";
import { coinPromotionActivityTitle } from "@shared/coinPromotionActivities";
import {
  coinReviewEvidenceValid,
  coinReviewPayload,
  isCoinReviewTask,
  type CoinReviewGroup,
  type CoinReviewTask,
} from "@/lib/coinAdminReview";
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
      {auth.user?.role === "admin" &&
      auth.user.isActive !== false &&
      !auth.loading &&
      !auth.error ? (
        <AdminPiggyCoinsContent
          key={`${auth.user.id}:${auth.sessionScope.epoch}`}
          accountId={auth.user.id}
          auth={auth}
        />
      ) : (
        <p role="alert">
          <UiText
            id="copy.10a95f4d208cf04115f5"
            fallback={"請以管理員身分登入後操作。"}
          />
        </p>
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
  onState,
}: {
  kind: CoinPolicyKind;
  title: string;
  saved: PolicySetting;
  disabled: boolean;
  onSave: (
    kind: CoinPolicyKind,
    enabled: boolean,
    date: string
  ) => Promise<boolean>;
  onState?: (state: CoinWorkspaceState) => void;
}) {
  const [enabled, setEnabled] = useState(saved.enabled),
    [date, setDate] = useState(() => taiwanDateTime(saved.effectiveAt)),
    [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (
      dirty &&
      enabled === saved.enabled &&
      date === taiwanDateTime(saved.effectiveAt)
    )
      setDirty(false);
    if (!dirty) {
      setEnabled(saved.enabled);
      setDate(taiwanDateTime(saved.effectiveAt));
    }
  }, [saved.enabled, saved.effectiveAt, dirty, enabled, date]);
  useCoinWorkspaceState(onState, dirty, disabled);
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">
        {title} · {policyStatus(saved)}
      </h3>
      <p className="text-sm">
        <UiText
          id="copy.f6580eaf50f483d495b6"
          fallback={"已保存生效時間（台灣）："}
        />
        {taiwanDateTime(saved.effectiveAt).replace("T", " ") || "未設定"}
      </p>
      <label className="flex items-center gap-3 min-h-11">
        <Switch
          id={`coin-${kind}-enabled`}
          checked={enabled}
          disabled={disabled}
          onCheckedChange={value => {
            setEnabled(value);
            setDirty(true);
          }}
        />
        {title} · {enabled ? "已啟用" : "未啟用"}（本次設定）
      </label>
      <label
        className="block text-sm font-medium"
        htmlFor={`coin-${kind}-date`}
      >
        {title}
        <UiText
          id="copy.407edd51ff56c62ecd93"
          fallback={"生效時間（台灣 UTC+08:00）"}
        />
      </label>
      <Input
        id={`coin-${kind}-date`}
        type="datetime-local"
        step="0.001"
        value={date}
        disabled={disabled || !!saved.effectiveAt}
        onChange={e => {
          setDate(e.target.value);
          setDirty(true);
        }}
      />
      {saved.effectiveAt && (
        <p className="text-sm text-muted-foreground">
          <UiText
            id="copy.c4f95aa14b2f908a09f5"
            fallback={"首次生效時間已固定，僅可切換啟用狀態。"}
          />
        </p>
      )}
      <AdminRuleHelp title={`${title}規則`}>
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
            1%。前三單上限分別為 200／300／500 幣及 400／600／1,000
            幣。原基本運費 3% 固定預留；取較優、不相乘。日常推薦固定
            0.5%／1%，不疊乘會員推薦倍率。以上比例與上限不可調整。
          </p>
        )}
      </AdminRuleHelp>
      <AdminActionBar status="僅保存本項開關與首次生效時間；其他設定保持原值。">
        <Button
          disabled={disabled}
          onClick={() => {
            void onSave(kind, enabled, date).then(saved => {
              if (saved) setDirty(false);
            });
          }}
        >
          保存{title}
        </Button>
      </AdminActionBar>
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
  const [, navigate] = useLocation();
  const [taskGroup, setTaskGroup] = useState<CoinReviewGroup>(() =>
    typeof window !== "undefined"
      ? (coinReviewGroupFromHash(window.location.hash) ?? "activities")
      : "activities"
  );
  const [work, setWork] = useState<CoinWorkId>(() =>
    typeof window !== "undefined"
      ? (coinWorkFromHash(window.location.hash) ?? "activities")
      : "activities"
  );
  const [selectedTasks, setSelectedTasks] = useState<
    Record<CoinReviewGroup, CoinReviewTask | null>
  >({ activities: null, ambassador: null });
  const selectedTask = selectedTasks[taskGroup];
  const setSelectedTask = (row: CoinReviewTask | null) =>
    setSelectedTasks(previous => ({ ...previous, [groupRef.current]: row }));
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, string>>({});
  const selectedTaskRef = useRef(selectedTask);
  selectedTaskRef.current = selectedTask;
  const [childStates, setChildStates] = useState<
    Record<string, CoinWorkspaceState>
  >({});
  const stateFor = useCallback(
    (id: string) => (state: CoinWorkspaceState) =>
      setChildStates(previous => ({ ...previous, [id]: state })),
    []
  );
  const manualState = useCallback(
    (state: CoinWorkspaceState) =>
      setChildStates(previous => ({ ...previous, manual: state })),
    []
  );
  const programState = useCallback(
    (state: CoinWorkspaceState) =>
      setChildStates(previous => ({ ...previous, program: state })),
    []
  );
  const allocationState = useCallback(
    (state: CoinWorkspaceState) =>
      setChildStates(previous => ({ ...previous, allocation: state })),
    []
  );
  const policyCallbacks = useRef(
    Object.fromEntries(
      ["master", "newcomerVouchers", "dailyRewards", "ambassador"].map(id => [
        id,
        stateFor(id),
      ])
    )
  ).current;
  const groupFilters = useRef<
    Record<CoinReviewGroup, { status: string; page: number }>
  >({
    activities: { status: "all", page: 1 },
    ambassador: { status: "all", page: 1 },
  });
  const [status, setStatus] = useState("all"),
    [page, setPage] = useState(1);
  const groupRef = useRef(taskGroup);
  const reviewSelection = useRef(0);
  groupRef.current = taskGroup;
  const tasks = api.task.useQuery(
    {
      admin: true,
      group: taskGroup,
      ...(status !== "all" ? { status } : {}),
      page,
      pageSize: 30,
    },
    {
      retry: false,
      refetchOnWindowFocus: false,
      enabled:
        auth.user?.id === accountId &&
        auth.user.role === "admin" &&
        auth.user.isActive !== false &&
        !auth.loading &&
        !auth.error,
    }
  );
  const rules = api.rules.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const shop = api.shop.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const evidence = selectedTask ? (reviewDrafts[selectedTask.id] ?? "") : "";
  const [config, setConfig] = useState("");
  const [configDirty, setConfigDirty] = useState(false);
  const chooseTask = (row: CoinReviewTask | null) => {
    reviewSelection.current++;
    setSelectedTask(row);
  };
  const [pending, setPending] = useState<Pending | null>(null),
    [loadingPending, setLoadingPending] = useState(true),
    [lockFailed, setLockFailed] = useState(false),
    [busy, setBusy] = useState(false);
  const [operationError, setOperationError] = useState("");
  const [lastReceipt, setLastReceipt] = useState<any>(null);
  const [checkedReceipt, setCheckedReceipt] = useState<any>(null);
  const receipt = api.task.useQuery(
    { requestId: pending?.requestId || "not-requested" },
    { enabled: false, retry: false }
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
    authRef.current.user?.isActive !== false &&
    !authRef.current.loading &&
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
            k => !["requestId", "kind", "accountId"].includes(k)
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
      fresh.data?.role !== "admin" ||
      fresh.data.isActive === false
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
            n => Number.isSafeInteger(n) && n >= 0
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
    if (
      (p.kind === "adminReview" || p.kind === "adminVerifyDue") &&
      selectedTaskRef.current
    ) {
      const id = selectedTaskRef.current.id;
      setReviewDrafts(previous => ({ ...previous, [id]: "" }));
    }
    pendingRef.current = null;
    setPending(null);
    setCheckedReceipt(null);
    setLastReceipt({ ...r, operation: p.kind });
    toast.success(`已確認收據 ${r.receiptId}`);
    const selected = selectedTaskRef.current;
    const group = groupRef.current;
    void tasks
      .refetch()
      .then(
        (result: { error?: unknown; data?: { items?: CoinReviewTask[] } }) => {
          if (
            !current() ||
            groupRef.current !== group ||
            selectedTaskRef.current?.id !== selected?.id
          )
            return;
          const next = result.data?.items?.find(
            (row: CoinReviewTask) => row.id === selected?.id
          );
          if (!result.error && isCoinReviewTask(next)) setSelectedTask(next);
        }
      );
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
  async function run(
    operation: Operation,
    prepare: () => Promise<any> | any
  ): Promise<boolean> {
    if (
      lock.current ||
      pendingRef.current ||
      loadingPending ||
      lockFailed ||
      !current()
    )
      return false;
    lock.current = true;
    setBusy(true);
    setOperationError("");
    let p: Pending | null = null;
    try {
      await freshAdmin();
      const payload = await prepare();
      if (!current()) return false;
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
      if (!current()) return false;
      if (!validReceipt(result, p)) throw Error("結果未確認");
      unlock(p, result);
      return !pendingRef.current;
    } catch (e) {
      if (current()) {
        const error = `${(e as Error).message}${p && pendingRef.current ? "；請查詢原請求收據" : "，尚未送出"}`;
        setOperationError(error);
        toast.error(error);
      }
      return false;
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
    return run("adminSaveRules", async () => {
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
    creating: boolean
  ) {
    return run("adminSaveRules", async () =>
      saveActivityDraft(await latestRules(), revision, a, creating)
    );
  }
  function saveCatalog(
    c: CoinCatalogSetting,
    money: string,
    percent: string,
    revision: number,
    creating: boolean
  ) {
    return run("adminSaveRules", async () => {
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
        creating
      );
    });
  }
  const invalidTasks =
    !!tasks.data &&
    (!Array.isArray(tasks.data.items) ||
      tasks.data.items.some((row: unknown) => !isCoinReviewTask(row)));
  const rows: CoinReviewTask[] = (
    tasks.error || tasks.isFetching || invalidTasks
      ? []
      : (tasks.data?.items ?? [])
  ).filter((row: CoinReviewTask) =>
    taskGroup === "ambassador"
      ? row.activityId === "ambassador_launch"
      : row.activityId !== "ambassador_launch"
  );
  function reviewApplication(
    row: CoinReviewTask,
    action: "APPROVE" | "REJECT" | "VERIFY" | "STOP"
  ) {
    const group = taskGroup,
      note = reviewDrafts[row.id] ?? "",
      selection = reviewSelection.current;
    if (
      selectedTaskRef.current?.id !== row.id ||
      disabled ||
      tasks.error ||
      tasks.isFetching ||
      invalidTasks ||
      !coinReviewEvidenceValid(note)
    )
      return;
    void run(
      action === "APPROVE" || action === "REJECT"
        ? "adminReview"
        : "adminVerifyDue",
      async () => {
        if (
          selectedTaskRef.current?.id !== row.id ||
          groupRef.current !== group ||
          reviewSelection.current !== selection
        )
          throw Error("審核分組已切換，尚未送出");
        const latest = await apiUtils.piggyCoins.task.fetch(
          { admin: true, id: row.id, group },
          { staleTime: 0 }
        );
        if (
          !current() ||
          selectedTaskRef.current?.id !== row.id ||
          groupRef.current !== group ||
          reviewSelection.current !== selection
        )
          throw Error("審核分組或登入狀態已變更");
        return coinReviewPayload(
          row,
          latest?.items?.find((r: CoinReviewTask) => r.id === row.id),
          group,
          action,
          note
        );
      }
    );
  }
  const apiUtils = trpc.useUtils();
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
  const pull = useCoinAdminPullRefresh(
    async () => {
      const results = await Promise.allSettled([
        rules.refetch(),
        shop.refetch(),
        tasks.refetch(),
      ]);
      if (
        results.some(
          result => result.status === "rejected" || result.value?.error
        )
      )
        throw Error("資料讀取未確認");
    },
    disabled || rules.isFetching || shop.isFetching || tasks.isFetching
  );
  const activeChildState =
    work === "manual"
      ? (childStates.manual ?? EMPTY_COIN_WORK_STATE)
      : work === "settings"
        ? {
            dirty:
              configDirty ||
              Object.entries(childStates).some(
                ([id, state]) =>
                  id !== "manual" && id !== "allocation" && state.dirty
              ),
            blocked: false,
            busy: false,
          }
        : work === "activities"
          ? (childStates.allocation ?? EMPTY_COIN_WORK_STATE)
          : EMPTY_COIN_WORK_STATE;
  const navigationBusy =
    busy ||
    (!!pending &&
      (pending.kind === "adminReview" || pending.kind === "adminVerifyDue")) ||
    Object.values(childStates).some(state => state.busy);
  const dirty =
    ((work === "activities" || work === "ambassador") && !!evidence.trim()) ||
    activeChildState.dirty;
  useAdminLeaveGuard(
    Object.values(reviewDrafts).some(value => !!value.trim()) ||
      configDirty ||
      Object.values(childStates).some(state => state.dirty),
    navigationBusy || !!pending || !!childStates.manual?.blocked
  );
  const canLeave = useAdminLeaveGuard(dirty, navigationBusy);
  const workRef = useRef(work);
  workRef.current = work;
  const canLeaveRef = useRef(canLeave);
  canLeaveRef.current = canLeave;
  groupFilters.current[taskGroup] = { status, page };
  function applyWork(next: CoinWorkId) {
    if (next === "activities" || next === "ambassador") {
      if (groupRef.current !== next) {
        reviewSelection.current++;
        setStatus(groupFilters.current[next].status);
        setPage(groupFilters.current[next].page);
      }
      groupRef.current = next;
      setTaskGroup(next);
    }
    workRef.current = next;
    setWork(next);
  }
  function selectReviewGroup(group: CoinReviewGroup) {
    if (workRef.current !== group && !canLeaveRef.current()) return;
    applyWork(group);
    navigate(coinWorkPath(group));
  }
  useEffect(() => {
    const sync = () => {
      const next = coinWorkFromHash(window.location.hash);
      if (next && next !== workRef.current) {
        if (canLeaveRef.current()) applyWork(next);
        else navigate(coinWorkPath(workRef.current), { replace: true });
      }
    };
    const events = ["hashchange", "popstate", "pushState", "replaceState"];
    events.forEach(event => window.addEventListener(event, sync));
    return () =>
      events.forEach(event => window.removeEventListener(event, sync));
  }, []);
  async function reloadSelectedTask() {
    const row = selectedTaskRef.current;
    if (!row || busy) return;
    try {
      const latest = await apiUtils.piggyCoins.task.fetch(
        { admin: true, id: row.id, group: taskGroup },
        { staleTime: 0 }
      );
      const item = latest?.items?.find(
        (value: CoinReviewTask) => value.id === row.id
      );
      if (
        current() &&
        selectedTaskRef.current?.id === row.id &&
        isCoinReviewTask(item)
      ) {
        reviewSelection.current++;
        setSelectedTask(item);
      } else throw Error("申請資料尚未確認，請重新讀取");
    } catch (error) {
      if (current()) toast.error((error as Error).message);
    }
  }
  const reviewContent = (group: CoinReviewGroup) => (
    <CoinReviewWorkspace
      rows={taskGroup === group ? rows : []}
      selected={selectedTasks[group]}
      evidence={
        selectedTasks[group]
          ? (reviewDrafts[selectedTasks[group]!.id] ?? "")
          : ""
      }
      onSelect={chooseTask}
      onEvidence={value => {
        const row = selectedTasks[group];
        if (row)
          setReviewDrafts(previous => ({ ...previous, [row.id]: value }));
      }}
      onReview={reviewApplication}
      onReload={() => void reloadSelectedTask()}
      disabled={disabled}
      unavailable={
        taskGroup !== group || !!tasks.error || tasks.isFetching || invalidTasks
      }
      busy={busy || !!pending || lockFailed}
      activities={rules.data?.activities}
    >
      <div className="flex flex-wrap gap-2" aria-label="申請審核狀態篩選">
        {(
          [
            "all",
            "PENDING",
            "ACTIVE",
            "COMPLETED",
            "REJECTED",
            "STOPPED",
          ] as const
        ).map(value => (
          <Button
            key={value}
            variant={status === value ? "default" : "outline"}
            disabled={busy}
            onClick={() => {
              reviewSelection.current++;
              setStatus(value);
              setPage(1);
            }}
          >
            {value === "all" ? "全部申請" : coinStatusLabel(value)}
          </Button>
        ))}
        <Button
          variant="outline"
          disabled={tasks.isFetching}
          onClick={() => void tasks.refetch()}
        >
          重新讀取申請
        </Button>
      </div>
      {tasks.isLoading && <p>讀取中…</p>}
      {tasks.error && (
        <p role="alert" className="text-red-700">
          <UiText
            id="copy.3b353c25eadefb57662f"
            fallback={"申請資料讀取失敗，不代表沒有申請；請重新讀取。"}
          />
        </p>
      )}
      {invalidTasks && (
        <p role="alert">
          <UiText
            id="copy.58ff7efa5e742cb7217a"
            fallback={"申請資料尚未確認，暫不可審核；請重新讀取。"}
          />
        </p>
      )}
      {rows.length === 0 &&
        !tasks.isLoading &&
        !tasks.isFetching &&
        !tasks.error &&
        tasks.data &&
        !invalidTasks && (
          <p className="text-muted-foreground">
            <UiText
              id="copy.29b888bb5a796b281c61"
              fallback={"此分組及狀態目前沒有申請。"}
            />
          </p>
        )}
      {tasks.data && !tasks.error && !invalidTasks && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm">
            共 {tasks.data.total} 筆 · 第 {page} 頁
          </p>
          <Button
            variant="outline"
            disabled={page <= 1 || tasks.isFetching}
            onClick={() => {
              reviewSelection.current++;
              setPage(p => p - 1);
            }}
          >
            上一頁申請
          </Button>
          <Button
            variant="outline"
            disabled={!tasks.data.hasMore || tasks.isFetching}
            onClick={() => {
              reviewSelection.current++;
              setPage(p => p + 1);
            }}
          >
            下一頁申請
          </Button>
        </div>
      )}
    </CoinReviewWorkspace>
  );
  return (
    <div {...pull.handlers} className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      <header>
        <h1 className="text-2xl font-bold">小豬幣管理</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          10 幣折 NT$1，僅供折抵；不與既有積分或可提款餘額合併。
        </p>
      </header>
      {operationError && (
        <p role="alert" className="rounded-lg border p-3 text-sm">
          {operationError}
        </p>
      )}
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
              {checkedReceipt?.state ?? "UNKNOWN"}
              <UiText
                id="copy.a4e820c813b9d3944c12"
                fallback={"；查無收據不等於操作失敗。"}
              />
            </p>
            {checkedReceipt?.state === "CONFIRMED" && (
              <Button disabled={busy} onClick={() => void acknowledge()}>
                <UiText
                  id="copy.ae5b9a7c726af4394ab0"
                  fallback={"已核對確認收據，解除操作鎖"}
                />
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
      {lastReceipt && (
        <p role="status" className="rounded-lg border p-3 text-sm break-all">
          原操作已確認 · 收據 {lastReceipt.receiptId} ·{" "}
          {lastReceipt.operation === "adminAllocateActivity"
            ? "已預留成本，尚未發幣"
            : "已完成原操作"}
        </p>
      )}
      {childStates.manual?.blocked && work !== "manual" && (
        <p role="alert">
          手動調幣操作或原紀錄尚待確認，原操作鎖持續保留。請切回「手動調幣」查詢原結果，不得重送。
        </p>
      )}
      <AdminWorkSections
        active={work}
        label="選擇小豬幣工作"
        disabled={navigationBusy}
        beforeSelect={() => canLeave()}
        onSelect={id => {
          const next = id as CoinWorkId;
          applyWork(next);
          navigate(coinWorkPath(next));
        }}
        sections={[
          {
            id: "activities",
            label: "活動審核",
            content: (
              <>
                <AdminWorkSections
                  initial="applications"
                  label="選擇活動工作"
                  disabled={busy}
                  sections={[
                    {
                      id: "applications",
                      label: "申請審核",
                      content: (
                        <>
                          <div id="coin-application-review">
                            {reviewContent("activities")}
                          </div>
                          <AdminRuleHelp title="活動發放規則">
                            Threads 每篇 1,000 幣，共 3 期；小紅書 1,000 幣，共
                            6
                            期。每月須重新人工核實有效才發一期，刪文僅停後續，不追扣已發。
                          </AdminRuleHelp>
                        </>
                      ),
                    },
                    {
                      id: "allocation",
                      label: "申請資格預留",
                      content: (
                        <CoinActivityAllocationAdmin
                          activities={
                            (rules.data?.activities ??
                              []) as CoinActivitySetting[]
                          }
                          disabled={
                            disabled ||
                            rules.isFetching ||
                            !!rules.error ||
                            !rules.data
                          }
                          allocation={allocation}
                          onState={allocationState}
                          onAllocate={prepare =>
                            void run("adminAllocateActivity", prepare)
                          }
                        />
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
          {
            id: "ambassador",
            label: "大使申請",
            content: (
              <div id="ambassador-review">{reviewContent("ambassador")}</div>
            ),
          },
          {
            id: "manual",
            label: "手動調幣",
            content: <CoinManualAdjustmentAdmin onState={manualState} />,
          },
          { id: "records", label: "紀錄查詢", content: <CoinReadAdmin /> },
          {
            id: "settings",
            label: "設定",
            content: (
              <AdminWorkSections
                initial="policies"
                label="選擇小豬幣設定"
                beforeSelect={() => canLeave()}
                disabled={busy}
                sections={[
                  {
                    id: "policies",
                    label: "功能與生效時間",
                    content: (
                      <AdminWorkSections
                        initial="master"
                        label="選擇獨立設定"
                        disabled={busy}
                        beforeSelect={() => canLeave()}
                        sections={[
                          ...policies.map(([kind, title]) => ({
                            id: kind,
                            label: title,
                            content: rules.data ? (
                              <PolicyControls
                                key={kind}
                                kind={kind}
                                title={title}
                                saved={coinPolicy(rules.data, kind)}
                                disabled={
                                  disabled || rules.isFetching || !!rules.error
                                }
                                onSave={savePolicy}
                                onState={policyCallbacks[kind]}
                              />
                            ) : (
                              <p role={rules.error ? "alert" : "status"}>
                                設定讀取尚未確認
                              </p>
                            ),
                          })),
                          {
                            id: "ambassador",
                            label: "大使申請開關",
                            content: (
                              <>
                                {" "}
                                <Card id="ambassador">
                                  <CardHeader>
                                    <CardTitle>推廣大使申請設定</CardTitle>
                                  </CardHeader>
                                  <CardContent className="space-y-3">
                                    {rules.data ? (
                                      <PolicyControls
                                        key="ambassador"
                                        kind="ambassador"
                                        title="推廣大使申請"
                                        saved={coinPolicy(
                                          rules.data,
                                          "ambassador"
                                        )}
                                        disabled={
                                          disabled ||
                                          rules.isFetching ||
                                          !!rules.error
                                        }
                                        onSave={savePolicy}
                                        onState={policyCallbacks.ambassador}
                                      />
                                    ) : (
                                      <p>設定讀取中…</p>
                                    )}
                                    <Button
                                      variant="outline"
                                      onClick={() =>
                                        selectReviewGroup("ambassador")
                                      }
                                    >
                                      前往推廣大使申請審核
                                    </Button>
                                  </CardContent>
                                </Card>
                              </>
                            ),
                          },
                          {
                            id: "advanced",
                            label: "進階規則編輯",
                            content: (
                              <>
                                {" "}
                                <Card>
                                  <CardHeader>
                                    <CardTitle>小豬幣規則與兌換設定</CardTitle>
                                  </CardHeader>
                                  <CardContent className="space-y-3">
                                    <p className="text-sm">
                                      目前版本 {rules.data?.revision ?? "—"} ·{" "}
                                      {rules.data
                                        ? policyStatus(
                                            coinPolicy(rules.data, "master")
                                          )
                                        : "讀取中"}
                                      <UiText
                                        id="copy.aaf728bbd11226744742"
                                        fallback={
                                          "。首次生效時間不可變更，關閉不撤銷已核准來源。活動須保留人工核實。"
                                        }
                                      />
                                    </p>
                                    <Button
                                      variant="outline"
                                      disabled={
                                        disabled ||
                                        !rules.data ||
                                        shop.isLoading ||
                                        !!shop.error
                                      }
                                      onClick={() =>
                                        setConfig(
                                          JSON.stringify(
                                            {
                                              ...wholeCoinRules(rules.data),
                                              shop: shop.data?.items ?? [],
                                            },
                                            null,
                                            2
                                          )
                                        )
                                      }
                                    >
                                      載入目前設定到編輯器
                                    </Button>
                                    <label
                                      htmlFor="coin-config"
                                      className="block text-sm font-medium"
                                    >
                                      <UiText
                                        id="copy.6e6aac3eff817d127da6"
                                        fallback={"進階規則編輯"}
                                      />
                                    </label>
                                    <Textarea
                                      id="coin-config"
                                      value={config}
                                      disabled={disabled}
                                      onChange={e => {
                                        setConfig(e.target.value);
                                        setConfigDirty(true);
                                      }}
                                      className="min-h-80 font-mono text-xs"
                                    />
                                    <AdminActionBar status="保存進階規則依原完整版本核對；不修改已核准來源。">
                                      <Button
                                        disabled={
                                          disabled ||
                                          !config.trim() ||
                                          !rules.data ||
                                          !!rules.error ||
                                          !!shop.error
                                        }
                                        onClick={() => {
                                          try {
                                            const input = JSON.parse(config);
                                            void run(
                                              "adminSaveRules",
                                              async () => {
                                                const latest =
                                                  await latestRules();
                                                if (
                                                  input.expectedRevision !==
                                                  latest.revision
                                                )
                                                  throw Error(
                                                    "設定版本已更新，請重新載入後編輯"
                                                  );
                                                if ("requestId" in input)
                                                  throw Error(
                                                    "請勿在設定中填寫請求識別"
                                                  );
                                                const merged = {
                                                  ...wholeCoinRules(latest),
                                                  ...input,
                                                };
                                                for (const kind of [
                                                  "master",
                                                  "newcomerVouchers",
                                                  "dailyRewards",
                                                  ...(merged.ambassador
                                                    ? ["ambassador" as const]
                                                    : []),
                                                ] as const) {
                                                  const p =
                                                    kind === "master"
                                                      ? merged
                                                      : merged[kind];
                                                  const checked = policyDraft(
                                                    coinPolicy(latest, kind),
                                                    p.enabled,
                                                    taiwanDateTime(
                                                      p.effectiveAt
                                                    )
                                                  );
                                                  if (kind === "master")
                                                    Object.assign(
                                                      merged,
                                                      checked
                                                    );
                                                  else merged[kind] = checked;
                                                }
                                                return merged;
                                              }
                                            ).then(saved => {
                                              if (saved) setConfigDirty(false);
                                            });
                                          } catch {
                                            toast.error("JSON 格式錯誤");
                                          }
                                        }}
                                      >
                                        保存規則
                                      </Button>
                                    </AdminActionBar>
                                    <p className="text-sm">
                                      <UiText
                                        id="copy.94bd12fdb30408c22493"
                                        fallback={
                                          "暱稱、許願與延倉兌換尚未開放。原免費客服不收幣。券與商業優惠只取較優，不重複疊加。"
                                        }
                                      />
                                    </p>
                                    {rules.error && (
                                      <p role="alert">
                                        設定讀取失敗：{rules.error.message}
                                      </p>
                                    )}
                                    <p className="text-sm">
                                      <UiText
                                        id="copy.c089120de9f11ad4749d"
                                        fallback={
                                          "以下設定可獨立保存，不需填寫 JSON；每次使用最新版本，保留其他設定。未配置的方案預設關閉。小豬幣基本功能控制原活動、兌換與推薦；新會員免費券、日常回饋及推廣大使申請獨立啟用，不受此開關影響。"
                                        }
                                      />
                                    </p>
                                  </CardContent>
                                </Card>
                              </>
                            ),
                          },
                        ]}
                      />
                    ),
                  },
                  {
                    id: "program",
                    label: "活動與兌換品項",
                    content: (
                      <>
                        {" "}
                        {rules.data && shop.data && (
                          <CoinProgramAdmin
                            onState={programState}
                            revision={rules.data.revision}
                            activities={rules.data.activities}
                            items={shop.data.items}
                            disabled={
                              disabled ||
                              rules.isFetching ||
                              shop.isFetching ||
                              !!rules.error ||
                              !!shop.error
                            }
                            onActivity={saveActivity}
                            onCatalog={saveCatalog}
                          />
                        )}
                        {shop.error && (
                          <p role="alert">
                            <UiText
                              id="copy.ff948f47693fb8483f35"
                              fallback={"兌換目錄讀取失敗，請重新讀取。"}
                            />
                          </p>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            ),
          },
        ]}
      />
      <p className="text-sm" role="status">
        {pull.status}
      </p>
    </div>
  );
}
