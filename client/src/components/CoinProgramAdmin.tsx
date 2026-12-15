import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { displayMoneyInput } from "@/lib/adminPolicyControls";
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
}: {
  revision: number;
  activities: CoinActivitySetting[];
  items: CoinCatalogSetting[];
  disabled: boolean;
  onActivity: (
    a: CoinActivitySetting,
    revision: number,
    creating: boolean,
  ) => void;
  onCatalog: (
    c: CoinCatalogSetting,
    money: string,
    percent: string,
    revision: number,
    creating: boolean,
  ) => void;
}) {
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
    setActivity(a);
    setCatalog(null);
    setCreating(fresh);
    setCoins(String(a.coins));
    setPeriods(String(a.periods));
    setError("");
  };
  const openCatalog = (c: CoinCatalogSetting, fresh = false) => {
    setCatalog(c);
    setActivity(null);
    setCreating(fresh);
    setCoins(String(c.costCoins));
    setStock(String(c.stock));
    setMoney(displayMoneyInput(c.benefit.moneyCents));
    setPercent(String(c.benefit.discountPercent ?? ""));
    setError("");
  };
  const field = (
    id: string,
    label: string,
    value: string,
    change: (value: string) => void,
    locked = false,
  ) => (
    <label className="block text-sm font-medium" htmlFor={id}>
      {label}
      <Input
        id={id}
        value={value}
        disabled={disabled || locked}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>活動與兌換管理</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm">
          修改僅影響後續活動與兌換，原核准活動、已取得品項及歷史優惠保留。日常回饋比例與固定
          3% 預留不在此調整。
        </p>
        <h3 className="font-semibold">活動設定</h3>
        {activities
          .filter((a) => a.id !== "ambassador_launch")
          .map((a) => (
            <section key={a.id} className="rounded-xl border p-4 space-y-2">
              <p>
                {a.title} · {a.enabled ? "啟用" : "關閉"} · 每期 {a.coins}{" "}
                幣，共 {a.periods} 期
              </p>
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
              true,
            )
          }
        >
          新增活動
        </Button>
        {activity && (
          <section className="rounded-xl border p-4 space-y-2">
            {field(
              "coin-activity-id",
              "活動代碼",
              activity.id,
              (id) => setActivity({ ...activity, id }),
              !creating,
            )}
            {field("coin-activity-title", "活動名稱", activity.title, (title) =>
              setActivity({ ...activity, title }),
            )}
            {field(
              "coin-activity-coins",
              "每期小豬幣",
              coins,
              setCoins,
              ["threads_post", "xiaohongshu_post"].includes(activity.id),
            )}
            {field(
              "coin-activity-periods",
              "發放期數",
              periods,
              setPeriods,
              ["threads_post", "xiaohongshu_post"].includes(activity.id),
            )}
            <p className="text-sm">
              Threads 每期 1,000 幣、共 3 期；小紅書每期 1,000 幣、共 6
              期，幣數與期數固定。每一期均須人工核實。
            </p>
            {field(
              "coin-activity-event",
              "人工核實事件",
              activity.verifiedEvent ?? "",
              (verifiedEvent) =>
                setActivity({
                  ...activity,
                  verifiedEvent: verifiedEvent || null,
                }),
            )}
            <p className="text-sm">
              核實事件僅供記錄，不會自動監測貼文或替代人工查驗。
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
                      ["threads_post", "xiaohongshu_post"].includes(activity.id)
                    }
                    onClick={() => setActivity({ ...activity, platform })}
                  >
                    {["人工核實", "Threads", "小紅書", "TikTok"][i]}
                  </Button>
                ),
              )}
            </div>
            <label className="flex items-center gap-3 min-h-11">
              <input
                id="coin-activity-enabled"
                type="checkbox"
                checked={activity.enabled}
                disabled={disabled}
                onChange={(e) =>
                  setActivity({ ...activity, enabled: e.target.checked })
                }
              />
              活動啟用
            </label>
            <Button
              disabled={disabled}
              onClick={() => {
                try {
                  const next = activityInput({
                    ...activity,
                    coins: coinInteger(coins, 1, 100000),
                    periods: coinInteger(periods, 1, 12),
                  });
                  setError("");
                  onActivity(next, revision, creating);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              保存活動設定
            </Button>
          </section>
        )}
        <h3 className="font-semibold">兌換目錄</h3>
        <p className="text-sm">
          新兌換品項僅提供抵用券。原運費折扣卡保留原條件，僅可停用，不新增無上限折扣卡或補庫存。
        </p>
        {items.map((c) => (
          <section key={c.id} className="rounded-xl border p-4 space-y-2">
            <p>
              {c.title} · {c.enabled ? "啟用" : "關閉"} · {c.costCoins} 幣 ·
              庫存 {c.stock}
            </p>
            {c.kind === "MANUAL_ITEM" ? (
              <p className="text-sm">人工交付尚未開放，保留原資料。</p>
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
              true,
            )
          }
        >
          新增兌換品項
        </Button>
        {catalog && (
          <section className="rounded-xl border p-4 space-y-2">
            {field(
              "coin-catalog-id",
              "兌換品項代碼",
              catalog.id,
              (id) => setCatalog({ ...catalog, id }),
              !creating,
            )}
            {field(
              "coin-catalog-title",
              "品項名稱",
              catalog.title,
              (title) => setCatalog({ ...catalog, title }),
              catalog.kind === "SHIPPING_DISCOUNT",
            )}
            {field(
              "coin-catalog-coins",
              "兌換所需小豬幣",
              coins,
              setCoins,
              catalog.kind === "SHIPPING_DISCOUNT",
            )}
            {field(
              "coin-catalog-stock",
              "可兌換庫存",
              stock,
              setStock,
              catalog.kind === "SHIPPING_DISCOUNT",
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
              ? field("coin-catalog-money", "券面額（台幣元）", money, setMoney)
              : field(
                  "coin-catalog-percent",
                  "應付基本運費比例（%）",
                  percent,
                  setPercent,
                  true,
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
              (description) =>
                setCatalog({
                  ...catalog,
                  benefit: { ...catalog.benefit, description },
                }),
              catalog.kind === "SHIPPING_DISCOUNT",
            )}
            <label className="flex items-center gap-3 min-h-11">
              <input
                id="coin-catalog-enabled"
                type="checkbox"
                checked={catalog.enabled}
                disabled={
                  disabled ||
                  (catalog.kind === "SHIPPING_DISCOUNT" && !catalog.enabled)
                }
                onChange={(e) =>
                  setCatalog({ ...catalog, enabled: e.target.checked })
                }
              />
              品項啟用
            </label>
            <Button
              disabled={disabled}
              onClick={() => {
                try {
                  const next = catalogInput(
                    {
                      ...catalog,
                      costCoins: coinInteger(coins, 1, 1000000),
                      stock: coinInteger(stock, 0, 1000000),
                    },
                    money,
                    percent,
                  );
                  setError("");
                  onCatalog(next, money, percent, revision, creating);
                } catch (e) {
                  setError((e as Error).message);
                }
              }}
            >
              保存兌換品項
            </Button>
          </section>
        )}
        {error && <p role="alert">{error}</p>}
        {(activity || catalog) && (
          <Button
            variant="outline"
            disabled={disabled}
            onClick={() => {
              setActivity(null);
              setCatalog(null);
              setError("");
            }}
          >
            取消本次編輯
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
