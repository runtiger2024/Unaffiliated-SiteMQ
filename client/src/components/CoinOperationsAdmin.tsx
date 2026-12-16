import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";
import { useWHSession } from "@/lib/v402WH/useWHRead";
import { isCurrentWebSession } from "@/lib/v402W0/session";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  AdminActionBar,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";
import {
  useCoinWorkspaceState,
  type CoinWorkspaceState,
} from "@/components/admin/workspace-14-state";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayMoneyInput, taiwanDateTime } from "@/lib/adminPolicyControls";
import { isPlaceholderCoinActivity } from "@shared/coinPromotionActivities";
import { coinReviewEvidenceValid } from "@/lib/coinAdminReview";
import {
  coinInteger,
  coinKindLabel,
  coinStatusLabel,
  type CoinActivitySetting,
} from "@/lib/coinAdminForms";
const readOptions = { retry: false as const, refetchOnWindowFocus: false };
const when = (at: string | null) =>
  at ? taiwanDateTime(at).replace("T", " ") : "—";
const money = (cents: number | null | undefined) =>
  Number.isSafeInteger(cents) && cents! >= 0
    ? `NT$${displayMoneyInput(cents)}`
    : "待確認";
/** Same top-of-page 72px pull protocol as TransportProtectionServiceSettings.
 * Await the original read, never replay an operation or clear an UNKNOWN receipt. */
export function useCoinAdminPullRefresh(
  read: () => Promise<unknown>,
  disabled = false
) {
  const scope = useWHSession();
  const reader = useRef(read);
  reader.current = read;
  const blocked = useRef(disabled);
  blocked.current = disabled;
  const start = useRef<number | null>(null),
    distance = useRef(0);
  const active = useRef<Promise<unknown> | null>(null),
    alive = useRef(false);
  const [refreshing, setRefreshing] = useState(false),
    [pulling, setPulling] = useState(false);
  const [failure, setFailure] = useState(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      start.current = null;
      distance.current = 0;
    };
  }, [scope.accountId, scope.epoch]);
  const reset = () => {
    start.current = null;
    distance.current = 0;
    setPulling(false);
  };
  const begin = (y: number, target: EventTarget | null) => {
    let scrolled = false;
    for (
      let node = target instanceof window.Element ? target : null;
      node;
      node = node.parentElement
    ) {
      if (node.scrollTop > 0) {
        scrolled = true;
        break;
      }
    }
    start.current =
      !scrolled &&
      window.scrollY <= 0 &&
      !blocked.current &&
      !active.current &&
      isCurrentWebSession(scope)
        ? y
        : null;
    distance.current = 0;
  };
  const move = (y: number) => {
    distance.current =
      start.current === null ? 0 : Math.max(0, y - start.current);
    setPulling(distance.current >= 72);
  };
  const finish = () => {
    const shouldRead = start.current !== null && distance.current >= 72;
    reset();
    if (
      !shouldRead ||
      blocked.current ||
      active.current ||
      !alive.current ||
      !isCurrentWebSession(scope)
    )
      return;
    setRefreshing(true);
    setFailure(false);
    // Lock synchronously before another touch/pointer release can start a second read.
    const task = Promise.resolve().then(() => {
      if (alive.current && isCurrentWebSession(scope)) return reader.current();
    });
    active.current = task;
    void task
      .catch(() => {
        if (alive.current && isCurrentWebSession(scope)) setFailure(true);
      })
      .finally(() => {
        if (active.current === task) active.current = null;
        if (alive.current && isCurrentWebSession(scope)) setRefreshing(false);
      });
  };
  const handlers: HTMLAttributes<HTMLDivElement> = {
    onTouchStart: e => begin(e.touches[0]?.clientY ?? 0, e.target),
    onTouchMove: e => move(e.touches[0]?.clientY ?? 0),
    onTouchEnd: finish,
    onTouchCancel: reset,
    onPointerDown: e => {
      if (
        e.pointerType === "mouse" &&
        e.target instanceof window.Element &&
        !e.target.closest("input, textarea, button, a")
      )
        begin(e.clientY, e.target);
    },
    onPointerMove: e => {
      if (e.pointerType === "mouse" && start.current !== null) move(e.clientY);
    },
    onPointerUp: e => {
      if (e.pointerType === "mouse") finish();
    },
    onPointerCancel: reset,
  };
  return {
    handlers,
    refreshing,
    status: refreshing
      ? "正在唯讀更新資料…"
      : pulling
        ? "放開以唯讀更新資料"
        : failure
          ? "資料讀取未確認，請在頁面頂端下拉重試；不重送操作。"
          : "頁面頂端下拉可唯讀更新資料，不重送操作。",
  };
}
export function CoinReadAdmin() {
  const api = (trpc as any).piggyCoins;
  const [month, setMonth] = useState(""),
    [type, setType] = useState<"all" | "income" | "expense" | "pending">("all");
  const [referralStatus, setReferralStatus] = useState<
    "all" | "PENDING" | "AWARDED" | "EXPIRED"
  >("all");
  const valid = month === "" || /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const ledger = api.ledger.useQuery(
    {
      ...(month && valid ? { month } : {}),
      ...(type !== "all" ? { type } : {}),
      limit: 100,
    },
    { ...readOptions, enabled: valid }
  );
  const referralSources = api.adminReferralSources.useQuery(
    {
      ...(month && valid ? { month } : {}),
      ...(referralStatus !== "all" ? { status: referralStatus } : {}),
      limit: 100,
    },
    { ...readOptions, enabled: valid }
  );
  const referrals =
    referralSources.error || referralSources.isFetching || !valid
      ? []
      : (referralSources.data?.items ?? []);
  const summary = api.summary.useQuery(undefined, readOptions);
  const profile = api.referralProfile.useQuery(undefined, readOptions);
  const pull = useCoinAdminPullRefresh(
    async () => {
      const results = await Promise.allSettled([
        profile.refetch(),
        referralSources.refetch(),
        ledger.refetch(),
        summary.refetch(),
      ]);
      if (
        results.some(
          result => result.status === "rejected" || result.value.error
        )
      )
        throw Error("資料讀取未確認");
    },
    !valid ||
      profile.isFetching ||
      referralSources.isFetching ||
      ledger.isFetching ||
      summary.isFetching
  );
  const rows =
    !valid || ledger.error || ledger.isFetching
      ? []
      : (ledger.data?.items ?? []);
  return (
    <AdminWorkSections
      initial="ledger"
      label="選擇小豬幣紀錄"
      sections={[
        {
          id: "ledger",
          label: "本人收支流水",
          content: (
            <>
              {" "}
              <Card {...pull.handlers}>
                <CardHeader>
                  <CardTitle>本人收支流水</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm">
                    <UiText
                      id="copy.a0c175952cee14e0294a"
                      fallback={
                        "僅查詢目前登入管理員本人的小豬幣，不代查其他會員、不合併歷史積分或可提領餘額。"
                      }
                    />
                  </p>
                  {summary.error ? (
                    <p role="alert">
                      <UiText
                        id="copy.1b07303f42dfd9a12901"
                        fallback={"本人餘額讀取失敗，不代表零。"}
                      />
                    </p>
                  ) : summary.isFetching || !summary.data ? (
                    <p>本人餘額讀取中…</p>
                  ) : (
                    <p>本人可用小豬幣：{summary.data.balanceCoins} 幣</p>
                  )}
                  <label
                    className="block text-sm font-medium"
                    htmlFor="coin-ledger-month"
                  >
                    流水月份（台灣）
                    <Input
                      id="coin-ledger-month"
                      type="month"
                      value={month}
                      onChange={e => setMonth(e.target.value)}
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {(["all", "income", "expense", "pending"] as const).map(
                      (v, i) => (
                        <Button
                          key={v}
                          variant={type === v ? "default" : "outline"}
                          onClick={() => setType(v)}
                        >
                          {["全部流水", "收入", "支出", "待核實活動"][i]}
                        </Button>
                      )
                    )}
                  </div>
                  {!valid && <p role="alert">請輸入有效月份。</p>}
                  {ledger.error && (
                    <p role="alert">
                      <UiText
                        id="copy.644e40f694cfda6d5575"
                        fallback={
                          "本人流水讀取失敗，請重新讀取；未確認資料不代表零。"
                        }
                      />
                    </p>
                  )}
                  {ledger.isFetching && <p>流水讀取中…</p>}
                  {valid &&
                    !ledger.error &&
                    !ledger.isFetching &&
                    ledger.data &&
                    !rows.length && <p>此篩選目前沒有流水。</p>}
                  {rows.map((r: any) => (
                    <section
                      key={r.id}
                      className="rounded-xl border p-4 space-y-2"
                    >
                      {type === "pending" ? (
                        <>
                          <p>
                            {coinStatusLabel(r.status)} · {r.activityId}
                          </p>
                          <p>
                            已發 {r.periodsPaid}／{r.periods} 期 ·{" "}
                            {when(r.createdAt)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p>
                            {coinKindLabel(r.kind)} ·{" "}
                            {r.deltaCoins > 0 ? "+" : ""}
                            {r.deltaCoins} 幣
                          </p>
                          <p>
                            記帳後餘額 {r.balanceCoins} 幣 · {when(r.createdAt)}
                          </p>
                          <p className="text-sm break-all">
                            原業務識別：{r.businessKey}
                          </p>
                        </>
                      )}
                    </section>
                  ))}
                  <p className="text-sm" role="status" aria-live="polite">
                    {pull.status}
                  </p>
                  <p className="text-sm">
                    <UiText
                      id="copy.555c7e9a47ee2e6c5053"
                      fallback={"每次最多顯示 100 筆，請依月份與收支類別查核。"}
                    />
                  </p>
                </CardContent>
              </Card>
            </>
          ),
        },
        {
          id: "referrals",
          label: "推薦來源查核",
          content: (
            <>
              {" "}
              <Card {...pull.handlers}>
                <CardHeader>
                  <CardTitle>推薦獎勵查核</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm">
                    日常推薦固定按合格實付基本運費計算：一般 0.5%、商業資格
                    1%，前三單上限為 200／300／500 幣及 400／600／1,000
                    幣；取較優、不相乘。完成並核實的原運單才發放，無手動補發入口。
                  </p>
                  <p className="text-sm">
                    <UiText
                      id="copy.4a34c500039987eff2c9"
                      fallback={
                        "原推薦倍率仍於商業會員設定管理，僅適用原推薦政策，不更改日常比例、上限或歷史承諾。"
                      }
                    />
                  </p>
                  <a className="underline text-sm" href="/admin/member-levels">
                    <UiText
                      id="copy.1748f4bf1ef9426cdf8a"
                      fallback={"商業會員與原推薦倍率設定"}
                    />
                  </a>
                  {profile.error ? (
                    <p role="alert">
                      <UiText
                        id="copy.50931d2ca1f4ccac1557"
                        fallback={"推薦資料讀取失敗，請重新讀取。"}
                      />
                    </p>
                  ) : profile.isFetching || !profile.data ? (
                    <p>推薦資料讀取中…</p>
                  ) : (
                    <p>本人推薦代碼：{profile.data.code ?? "未設定"}</p>
                  )}
                  <p className="text-sm">
                    <UiText
                      id="copy.d0fbf326787c8c46ad11"
                      fallback={
                        "以下查核小豬幣原推薦來源，不修改歷史積分。依下方流水月份同步篩選，每次最多 100 筆；未發放與零幣已核實分開顯示。"
                      }
                    />
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(["all", "PENDING", "AWARDED", "EXPIRED"] as const).map(
                      (v, i) => (
                        <Button
                          key={v}
                          variant={referralStatus === v ? "default" : "outline"}
                          onClick={() => setReferralStatus(v)}
                        >
                          {
                            [
                              "全部推薦來源",
                              "推薦待核實",
                              "推薦已核實",
                              "推薦不再發放",
                            ][i]
                          }
                        </Button>
                      )
                    )}
                  </div>
                  {referralSources.error && (
                    <p role="alert">
                      <UiText
                        id="copy.e76a7142bfc49017ad83"
                        fallback={"推薦來源讀取失敗，不代表沒有獎勵。"}
                      />
                    </p>
                  )}
                  {referralSources.isFetching && <p>推薦來源讀取中…</p>}
                  {valid &&
                    !referralSources.error &&
                    !referralSources.isFetching &&
                    referralSources.data &&
                    !referrals.length && (
                      <p>
                        <UiText
                          id="copy.cc976eb7066a49108e27"
                          fallback={"此篩選目前沒有小豬幣推薦來源。"}
                        />
                      </p>
                    )}
                  {referrals.map((r: any) => (
                    <section
                      key={r.shipmentId}
                      className="rounded-xl border p-4 space-y-2"
                    >
                      <p>
                        運單 #{r.shipmentId} · 原付款 #{r.paymentId} ·{" "}
                        {r.policyVersion === "DAILY_FIXED"
                          ? "固定日常政策"
                          : "原推薦政策"}
                      </p>
                      <p>
                        推薦會員識別 {r.ownerId} · 消費會員識別 {r.customerId} ·{" "}
                        {when(r.paidAt)}
                      </p>
                      <p>
                        {r.status === "AWARDED"
                          ? `已核實第 ${r.ordinal} 筆，${r.coins} 幣`
                          : r.status === "PENDING"
                            ? "原來源待完成核實，尚未發放"
                            : "不再發放"}
                      </p>
                      {r.ledgerId && (
                        <p className="text-sm break-all">
                          原幣帳識別：{r.ledgerId}
                        </p>
                      )}
                    </section>
                  ))}
                  <p className="text-sm" role="status" aria-live="polite">
                    {pull.status}
                  </p>
                </CardContent>
              </Card>
            </>
          ),
        },
        {
          id: "ranking",
          label: "榜單查核",
          content: (
            <>
              {" "}
              <Card>
                <CardHeader>
                  <CardTitle>榜單查核</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm">
                    <UiText
                      id="copy.4da8f861814f4741811c"
                      fallback={
                        "週月榜與完整榜單統一在系統設定核對，沿原帳本唯讀查詢，不發放獎勵或更改會員資格。"
                      }
                    />
                  </p>
                  <a
                    className="underline text-sm"
                    href="/admin/settings#ranking"
                  >
                    前往榜單核對設定
                  </a>
                </CardContent>
              </Card>
            </>
          ),
        },
      ]}
    />
  );
}

export function CoinActivityAllocationAdmin({
  activities,
  disabled,
  onState,
  onAllocate,
  allocation,
}: {
  activities: CoinActivitySetting[];
  disabled: boolean;
  onState?: (state: CoinWorkspaceState) => void;
  onAllocate: (prepare: () => Promise<Record<string, unknown>>) => void;
  allocation: any;
}) {
  const api = (trpc as any).piggyCoins;
  const [evidence, setEvidence] = useState("");
  const [user, setUser] = useState(""),
    [owner, setOwner] = useState<number | null>(null),
    [basis, setBasis] = useState(""),
    [activity, setActivity] = useState(""),
    [commitment, setCommitment] = useState(""),
    [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [member, setMember] = useState<{
    id: number;
    memberNo: string | null;
    name: string | null;
  } | null>(null);
  const accounts = api.adminAccounts.useQuery(
    { search: search || "not-requested", limit: 20 },
    { ...readOptions, enabled: !!search }
  );
  const matches =
    !accounts.error && !accounts.isFetching && search === user.trim()
      ? (accounts.data?.items ?? [])
      : [];
  const selection = useRef(0),
    scope = useWHSession();
  const utils = trpc.useUtils();
  const sources = api.adminDailySources.useQuery(
    { userId: owner ?? 1 },
    { ...readOptions, enabled: owner !== null }
  );
  const rows =
    sources.error || sources.isFetching ? [] : (sources.data?.items ?? []);
  useCoinWorkspaceState(
    onState,
    !!(evidence || basis || activity || commitment),
    disabled
  );
  const eligible = activities.filter(
    a =>
      a.id !== "ambassador_launch" &&
      !isPlaceholderCoinActivity(a.id) &&
      a.enabled &&
      a.verifiedEvent
  );
  return (
    <Card id="coin-activity-allocation" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>推廣活動申請資格分配</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          先查詢會員已完成並核實的原運費來源，再預留全部期數成本。只能使用原來源固定
          3%
          內尚可分配額度；不由前端估算、不發放小豬幣。新會員免費券與大使首發獨立，不在此分攤。
        </p>
        <p className="text-sm">
          <UiText
            id="copy.605d593af3a520716d96"
            fallback={
              "此為既有日常活動申請的預留流程，並非新增會員付費門檻。須由管理員核對原來源並確認；沒有原來源時不可分配，亦不可繞過資格提交。"
            }
          />
        </p>
        <label
          className="block text-sm font-medium"
          htmlFor="coin-allocation-user"
        >
          會員編號或姓名
          <Input
            id="coin-allocation-user"
            value={user}
            disabled={disabled}
            onChange={e => {
              setUser(e.target.value);
              setOwner(null);
              setMember(null);
              setBasis("");
              setCommitment("");
              selection.current++;
            }}
          />
        </label>
        <Button
          variant="outline"
          disabled={
            disabled ||
            !user.trim() ||
            user.trim().length > 80 ||
            accounts.isFetching
          }
          onClick={() => {
            if (search === user.trim()) void accounts.refetch();
            else setSearch(user.trim());
            setOwner(null);
            setMember(null);
            setBasis("");
            setCommitment("");
            setError("");
            selection.current++;
          }}
        >
          搜尋申請會員
        </Button>
        {accounts.error && (
          <p role="alert">
            <UiText
              id="copy.7b297b8256382a1bf5fe"
              fallback={"會員搜尋失敗，請重新讀取。"}
            />
          </p>
        )}
        {matches.map((m: any) => (
          <Button
            key={m.id}
            variant={owner === m.id ? "default" : "outline"}
            disabled={disabled}
            onClick={() => {
              setOwner(m.id);
              setMember(m);
              setBasis("");
              setCommitment("");
              selection.current++;
            }}
          >
            選定會員：{m.memberNo || "會員編號未設定"} ·{" "}
            {m.name || "姓名未設定"}（帳號 #{m.id}）
          </Button>
        ))}
        {member && (
          <p className="text-sm">
            已選會員：{member.memberNo || "會員編號未設定"} ·{" "}
            {member.name || "姓名未設定"}
          </p>
        )}
        {member && (
          <Button
            variant="outline"
            disabled={disabled || sources.isFetching}
            onClick={() => void sources.refetch()}
          >
            重新讀取原運費來源
          </Button>
        )}
        {owner !== null && sources.isFetching && <p>原來源讀取中…</p>}
        {owner !== null && sources.error && (
          <p role="alert">
            <UiText
              id="copy.4fc242b7f64d80c03f0d"
              fallback={"原來源讀取失敗，無法預留；請重新讀取。"}
            />
          </p>
        )}
        {owner !== null &&
          !sources.error &&
          !sources.isFetching &&
          sources.data &&
          !rows.length && (
            <p>
              <UiText
                id="copy.9cd6b8492a7e710a52f3"
                fallback={"目前沒有可供查核的已完成原來源。"}
              />
            </p>
          )}
        {rows.map((r: any) => (
          <section
            key={r.basisReceiptId}
            className="rounded-xl border p-4 space-y-2"
          >
            <p className="text-sm break-all">
              原來源：{r.result?.sourceKey} · 原來源收據：{r.basisReceiptId}
            </p>
            <p>
              原基本運費 {money(r.result?.basis?.budgetMainCents)} ·
              固定預留上限 {money(r.result?.capCents)}
            </p>
            <Button
              variant={basis === r.basisReceiptId ? "default" : "outline"}
              disabled={
                disabled ||
                typeof r.basisReceiptId !== "string" ||
                !Number.isSafeInteger(r.result?.capCents) ||
                !Number.isSafeInteger(r.result?.basis?.budgetMainCents)
              }
              onClick={() => {
                setBasis(r.basisReceiptId);
                setCommitment(`activity:${crypto.randomUUID()}`);
                selection.current++;
              }}
            >
              選擇原來源：{r.result?.sourceKey}
            </Button>
          </section>
        ))}
        <div className="flex flex-wrap gap-2">
          {eligible.map(a => (
            <Button
              key={a.id}
              variant={activity === a.id ? "default" : "outline"}
              disabled={disabled}
              onClick={() => {
                setActivity(a.id);
                setCommitment(`activity:${crypto.randomUUID()}`);
                selection.current++;
              }}
            >
              預留活動：{a.title}
            </Button>
          ))}
        </div>
        <label
          htmlFor="coin-allocation-evidence"
          className="block text-sm font-medium"
        >
          本次資格預留核實證據／理由
        </label>
        <Textarea
          id="coin-allocation-evidence"
          value={evidence}
          disabled={disabled}
          maxLength={4000}
          onChange={event => {
            setEvidence(event.target.value);
            selection.current++;
          }}
        />
        <p className="text-sm">
          <UiText
            id="copy.588fb19600c7d062c84b"
            fallback={
              "系統會保留本次活動申請識別，會員於活動頁讀取已分配資格後提交。請填寫本次資格預留的人工核實證據／理由。"
            }
          />
        </p>
        <AdminActionBar status="此動作僅預留申請資格與成本，尚未發幣。">
          <Button
            disabled={
              disabled ||
              owner === null ||
              !basis ||
              !activity ||
              !coinReviewEvidenceValid(evidence) ||
              !/^[A-Za-z0-9_:./-]{8,60}$/.test(commitment) ||
              sources.isFetching ||
              !!sources.error
            }
            onClick={() =>
              onAllocate(async () => {
                const version = selection.current;
                if (
                  owner === null ||
                  !member ||
                  member.id !== owner ||
                  !eligible.some(a => a.id === activity)
                )
                  throw Error("請重新選擇有效會員、活動及原來源");
                const read = await sources.refetch();
                if (
                  read.error ||
                  version !== selection.current ||
                  !isCurrentWebSession(scope) ||
                  !read.data?.items?.some(
                    (r: any) => r.basisReceiptId === basis
                  )
                )
                  throw Error("原來源已變更或讀取失敗，無法預留");
                const fresh = await utils.piggyCoins.adminAccounts.fetch(
                  { search, limit: 20 },
                  { staleTime: 0 }
                );
                if (
                  version !== selection.current ||
                  !isCurrentWebSession(scope) ||
                  !fresh.items.some(
                    (m: any) => m.id === owner && m.memberNo === member.memberNo
                  )
                )
                  throw Error("會員資料已變更，請重新選擇");
                return {
                  userId: owner,
                  activityId: activity,
                  basisReceiptId: basis,
                  commitmentKey: commitment,
                  evidence: evidence.trim(),
                };
              })
            }
          >
            <UiText
              id="copy.c768c574a6ee54847cce"
              fallback={"確認分配申請資格並預留成本"}
            />
          </Button>
        </AdminActionBar>
        {error && <p role="alert">{error}</p>}
        {allocation && (
          <section className="rounded-xl border p-4 space-y-2">
            <p>
              <UiText
                id="copy.b6f1bce4ff9d3a4dee6f"
                fallback={"活動成本預留已確認，尚未發幣。"}
              />
            </p>
            <p>
              會員識別：{allocation.snapshot?.userId} ·
              活動案件識別（供系統核對）：
              {allocation.snapshot?.commitmentKey}
            </p>
            <p className="text-sm break-all">
              原來源收據：{allocation.basisReceiptId} · 原操作收據：
              {allocation.receiptId}
            </p>
            <p>
              本次成本 {money(allocation.costCents)} · 原來源累計預留{" "}
              {money(allocation.usedCents)}／{money(allocation.capCents)}
            </p>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
