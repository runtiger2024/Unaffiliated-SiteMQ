import { UiText } from "@/components/UiText";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import { Switch } from "@/components/ui/switch";
import {
  useCoinWorkspaceState,
  type CoinWorkspaceState,
} from "@/components/admin/workspace-14-state";
import { displayMoneyInput } from "@/lib/adminPolicyControls";
import { isPlaceholderCoinActivity } from "@shared/coinPromotionActivities";
import {
  activityInput,
  catalogInput,
  coinInteger,
  type CoinActivitySetting,
  type CoinCatalogSetting,
} from "@/lib/coinAdminForms";

export function CoinProgramAdmin({
  revision,
  activities,
  items,
  disabled,
  onActivity,
  onCatalog,
  onState,
}: {
  revision: number;
  onState?: (state: CoinWorkspaceState) => void;
  activities: CoinActivitySetting[];
  items: CoinCatalogSetting[];
  disabled: boolean;
  onActivity: (
    a: CoinActivitySetting,
    revision: number,
    creating: boolean
  ) => Promise<boolean>;
  onCatalog: (
    c: CoinCatalogSetting,
    money: string,
    percent: string,
    revision: number,
    creating: boolean
  ) => Promise<boolean>;
}) {
  const [draftRevision, setDraftRevision] = useState(revision);
  const [baseline, setBaseline] = useState("");
  const [activity, setActivity] = useState<CoinActivitySetting | null>(null),
    [catalog, setCatalog] = useState<CoinCatalogSetting | null>(null);
  const [creating, setCreating] = useState(false),
    [coins, setCoins] = useState(""),
    [periods, setPeriods] = useState(""),
    [stock, setStock] = useState(""),
    [money, setMoney] = useState(""),
    [percent, setPercent] = useState(""),
    [error, setError] = useState("");
  const openActivity = (a: CoinActivitySetting, fresh = false) => {
    setDraftRevision(revision);
    setBaseline(
      JSON.stringify([a, null, String(a.coins), String(a.periods), "", "", ""])
    );
    setStock("");
    setMoney("");
    setPercent("");
    setActivity(a);
    setCatalog(null);
    setCreating(fresh);
    setCoins(String(a.coins));
    setPeriods(String(a.periods));
    setError("");
  };
  const openCatalog = (c: CoinCatalogSetting, fresh = false) => {
    setDraftRevision(revision);
    setBaseline(
      JSON.stringify([
        null,
        c,
        String(c.costCoins),
        "",
        String(c.stock),
        displayMoneyInput(c.benefit.moneyCents),
        String(c.benefit.discountPercent ?? ""),
      ])
    );
    setPeriods("");
    setCatalog(c);
    setActivity(null);
    setCreating(fresh);
    setCoins(String(c.costCoins));
    setStock(String(c.stock));
    setMoney(displayMoneyInput(c.benefit.moneyCents));
    setPercent(String(c.benefit.discountPercent ?? ""));
    setError("");
  };
  const draftKey = JSON.stringify([
    activity,
    catalog,
    coins,
    periods,
    stock,
    money,
    percent,
  ]);
  const dirty = !!(activity || catalog) && (creating || draftKey !== baseline);
  useCoinWorkspaceState(onState, dirty, disabled);
  const canLeave = useAdminLeaveGuard(dirty, disabled);
  const close = () => {
    setActivity(null);
    setCatalog(null);
    setError("");
    setCreating(false);
  };
  const field = (
    id: string,
    label: string,
    value: string,
    change: (value: string) => void,
    locked = false
  ) => (
    <label className="block text-sm font-medium" htmlFor={id}>
      {label}
      <Input
        id={id}
        value={value}
        disabled={disabled || locked}
        onChange={e => change(e.target.value)}
      />
    </label>
  );
  return (
    <div className="space-y-4">
      <div
        hidden={!!(activity || catalog)}
        inert={activity || catalog ? true : undefined}
      >
        <AdminWorkSections
          initial="activities"
          label="選擇設定清單"
          sections={[
            {
              id: "activities",
              label: "活動設定",
              content: (
                <Card>
                  <CardContent className="space-y-3 pt-4">
                    {" "}
                    <h3 className="font-semibold">活動設定</h3>
                    {activities
                      .filter(a => a.id !== "ambassador_launch")
                      .map(a => (
                        <section
                          key={a.id}
                          className="rounded-xl border p-4 space-y-2"
                        >
                          <p>
                            {a.title} · {a.enabled ? "啟用" : "關閉"} · 每期{" "}
                            {a.coins} 幣，共 {a.periods} 期
                          </p>
                          {isPlaceholderCoinActivity(a.id) && (
                            <p className="text-sm">
                              <UiText
                                id="copy.93fd4155cc7db0c8225e"
                                fallback={
                                  "此活動尚未開放，不可啟用或提交；填寫核實事件不會開放活動。"
                                }
                              />
                            </p>
                          )}
                          <Button
                            variant="outline"
                            disabled={disabled}
                            onClick={() => openActivity(a)}
                          >
                            編輯活動：{a.title}
                          </Button>
                        </section>
                      ))}
                    <Button
                      variant="outline"
                      disabled={disabled || activities.length >= 30}
                      onClick={() =>
                        openActivity(
                          {
                            id: "",
                            title: "",
                            coins: 1,
                            periods: 1,
                            enabled: false,
                            verifiedEvent: null,
                            platform: "manual",
                          },
                          true
                        )
                      }
                    >
                      新增活動
                    </Button>
                  </CardContent>
                </Card>
              ),
            },
            {
              id: "catalog",
              label: "兌換目錄",
              content: (
                <Card>
                  <CardContent className="space-y-3 pt-4">
                    {" "}
                    <h3 className="font-semibold">兌換目錄</h3>
                    <p className="text-sm">
                      <UiText
                        id="copy.6350248191e2574da4af"
                        fallback={
                          "新兌換品項僅提供抵用券。原運費折扣卡保留原條件，僅可停用，不新增無上限折扣卡或補庫存。"
                        }
                      />
                    </p>
                    {items.map(c => (
                      <section
                        key={c.id}
                        className="rounded-xl border p-4 space-y-2"
                      >
                        <p>
                          {c.title} · {c.enabled ? "啟用" : "關閉"} ·{" "}
                          {c.costCoins} 幣 · 庫存 {c.stock}
                        </p>
                        {c.kind === "MANUAL_ITEM" ? (
                          <p className="text-sm">
                            <UiText
                              id="copy.e50d806d210fddc043ac"
                              fallback={"人工交付尚未開放，保留原資料。"}
                            />
                          </p>
                        ) : (
                          <Button
                            variant="outline"
                            disabled={disabled}
                            onClick={() => openCatalog(c)}
                          >
                            編輯兌換品項：{c.title}
                          </Button>
                        )}
                      </section>
                    ))}
                    <Button
                      variant="outline"
                      disabled={disabled || items.length >= 50}
                      onClick={() =>
                        openCatalog(
                          {
                            id: "",
                            title: "",
                            costCoins: 1,
                            stock: 0,
                            enabled: false,
                            kind: "VOUCHER",
                            fulfillment: "CHECKOUT",
                            benefit: { scope: "shipment" },
                          },
                          true
                        )
                      }
                    >
                      新增兌換品項
                    </Button>
                  </CardContent>
                </Card>
              ),
            },
          ]}
        />
      </div>
      {(activity || catalog) && (
        <AdminRecordShell
          title={
            activity
              ? `活動設定：${activity.title || "新增活動"}`
              : `兌換品項：${catalog?.title || "新增品項"}`
          }
          summary={`本次草稿版本 ${draftRevision}；修改僅影響後續，原核准活動、已取得品項與歷史優惠保留。`}
          onBack={close}
          dirty={dirty}
          blocked={disabled}
        >
          {activity && (
            <section className="rounded-xl border p-4 space-y-2">
              {field(
                "coin-activity-id",
                "活動代碼",
                activity.id,
                id => setActivity({ ...activity, id }),
                !creating
              )}
              {field("coin-activity-title", "活動名稱", activity.title, title =>
                setActivity({ ...activity, title })
              )}
              {field(
                "coin-activity-coins",
                "每期小豬幣",
                coins,
                setCoins,
                ["threads_post", "xiaohongshu_post"].includes(activity.id)
              )}
              {field(
                "coin-activity-periods",
                "發放期數",
                periods,
                setPeriods,
                ["threads_post", "xiaohongshu_post"].includes(activity.id)
              )}
              <p className="text-sm">
                Threads 每期 1,000 幣、共 3 期；小紅書每期 1,000 幣、共 6
                期，幣數與期數固定。每一期均須人工核實。
              </p>
              {field(
                "coin-activity-event",
                "人工核實事件",
                activity.verifiedEvent ?? "",
                verifiedEvent =>
                  setActivity({
                    ...activity,
                    verifiedEvent: verifiedEvent || null,
                  })
              )}
              <p className="text-sm">
                <UiText
                  id="copy.454ac5896c81ca2cb711"
                  fallback={
                    "核實事件僅供記錄，不會自動監測貼文或替代人工查驗。"
                  }
                />
              </p>
              <div className="flex flex-wrap gap-2">
                {(["manual", "threads", "xiaohongshu", "tiktok"] as const).map(
                  (platform, i) => (
                    <Button
                      key={platform}
                      variant={
                        activity.platform === platform ? "default" : "outline"
                      }
                      disabled={
                        disabled ||
                        ["threads_post", "xiaohongshu_post"].includes(
                          activity.id
                        )
                      }
                      onClick={() => setActivity({ ...activity, platform })}
                    >
                      {["人工核實", "Threads", "小紅書", "TikTok"][i]}
                    </Button>
                  )
                )}
              </div>
              <label className="flex items-center gap-3 min-h-11">
                <Switch
                  id="coin-activity-enabled"
                  checked={activity.enabled}
                  disabled={disabled || isPlaceholderCoinActivity(activity.id)}
                  onCheckedChange={enabled =>
                    setActivity({ ...activity, enabled })
                  }
                />
                {activity.enabled ? "已啟用" : "未啟用"}（本次設定）
              </label>
              <AdminActionBar
                status={
                  draftRevision !== revision
                    ? "設定版本已更新，本次草稿保留原版本；請返回重新核對後編輯。"
                    : "僅保存本次選定的活動，保留其他設定。"
                }
              >
                <Button
                  disabled={disabled || draftRevision !== revision}
                  onClick={() => {
                    try {
                      const next = activityInput({
                        ...activity,
                        coins: coinInteger(coins, 1, 100000),
                        periods: coinInteger(periods, 1, 12),
                      });
                      setError("");
                      void onActivity(next, draftRevision, creating).then(
                        saved => {
                          if (saved) close();
                        }
                      );
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  保存活動設定
                </Button>
              </AdminActionBar>
            </section>
          )}
          {catalog && (
            <section className="rounded-xl border p-4 space-y-2">
              {field(
                "coin-catalog-id",
                "兌換品項代碼",
                catalog.id,
                id => setCatalog({ ...catalog, id }),
                !creating
              )}
              {field(
                "coin-catalog-title",
                "品項名稱",
                catalog.title,
                title => setCatalog({ ...catalog, title }),
                catalog.kind === "SHIPPING_DISCOUNT"
              )}
              {field(
                "coin-catalog-coins",
                "兌換所需小豬幣",
                coins,
                setCoins,
                catalog.kind === "SHIPPING_DISCOUNT"
              )}
              {field(
                "coin-catalog-stock",
                "可兌換庫存",
                stock,
                setStock,
                catalog.kind === "SHIPPING_DISCOUNT"
              )}
              <div className="flex flex-wrap gap-2">
                {(["VOUCHER", "SHIPPING_DISCOUNT"] as const).map((kind, i) => (
                  <Button
                    key={kind}
                    disabled={
                      disabled || !creating || kind === "SHIPPING_DISCOUNT"
                    }
                    variant={catalog.kind === kind ? "default" : "outline"}
                    onClick={() =>
                      setCatalog({
                        ...catalog,
                        kind,
                        benefit: { ...catalog.benefit, scope: "shipment" },
                      })
                    }
                  >
                    {["抵用券", "運費折扣卡"][i]}
                  </Button>
                ))}
              </div>
              {catalog.kind === "VOUCHER"
                ? field(
                    "coin-catalog-money",
                    "券面額（台幣元）",
                    money,
                    setMoney
                  )
                : field(
                    "coin-catalog-percent",
                    "應付基本運費比例（%）",
                    percent,
                    setPercent,
                    true
                  )}
              <p className="text-sm">
                金額請填整數元；歷史精確金額可填元分格式，例如
                101元1分。運費折扣卡填 90 代表九折，僅供集運使用。
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={disabled || catalog.kind === "SHIPPING_DISCOUNT"}
                  variant={
                    catalog.benefit.scope === "shipment" ? "default" : "outline"
                  }
                  onClick={() =>
                    setCatalog({
                      ...catalog,
                      benefit: { ...catalog.benefit, scope: "shipment" },
                    })
                  }
                >
                  適用集運
                </Button>
                <Button
                  disabled={disabled || catalog.kind !== "VOUCHER"}
                  variant={
                    catalog.benefit.scope === "mall" ? "default" : "outline"
                  }
                  onClick={() =>
                    setCatalog({
                      ...catalog,
                      benefit: { ...catalog.benefit, scope: "mall" },
                    })
                  }
                >
                  適用商城
                </Button>
              </div>
              {field(
                "coin-catalog-description",
                "使用說明",
                catalog.benefit.description ?? "",
                description =>
                  setCatalog({
                    ...catalog,
                    benefit: { ...catalog.benefit, description },
                  }),
                catalog.kind === "SHIPPING_DISCOUNT"
              )}
              <label className="flex items-center gap-3 min-h-11">
                <Switch
                  id="coin-catalog-enabled"
                  checked={catalog.enabled}
                  disabled={
                    disabled ||
                    (catalog.kind === "SHIPPING_DISCOUNT" && !catalog.enabled)
                  }
                  onCheckedChange={enabled =>
                    setCatalog({ ...catalog, enabled })
                  }
                />
                {catalog.enabled ? "已啟用" : "未啟用"}（本次設定）
              </label>
              <AdminActionBar
                status={
                  draftRevision !== revision
                    ? "設定版本已更新，本次草稿保留原版本；請返回重新核對後編輯。"
                    : "僅保存本次選定的兌換品項，保留其他設定。"
                }
              >
                <Button
                  disabled={disabled || draftRevision !== revision}
                  onClick={() => {
                    try {
                      const next = catalogInput(
                        {
                          ...catalog,
                          costCoins: coinInteger(coins, 1, 1000000),
                          stock: coinInteger(stock, 0, 1000000),
                        },
                        money,
                        percent
                      );
                      setError("");
                      void onCatalog(
                        next,
                        money,
                        percent,
                        draftRevision,
                        creating
                      ).then(saved => {
                        if (saved) close();
                      });
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  保存兌換品項
                </Button>
              </AdminActionBar>
            </section>
          )}
          {error && <p role="alert">{error}</p>}
          {draftRevision !== revision && (
            <p role="alert">
              設定版本已更新，本次草稿未清除，請先核對再重新開啟編輯。
            </p>
          )}
          <AdminRuleHelp title="保存與歷史權益">
            原核准活動與已取得品項保留；固定日常回饋與 3%
            預留不在此調整。Threads
            與小紅書幣數、期數不變。原運費折扣卡僅可停用，不新增或補庫存。
          </AdminRuleHelp>
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              if (canLeave()) close();
            }}
          >
            取消本次編輯
          </Button>
        </AdminRecordShell>
      )}
    </div>
  );
}
