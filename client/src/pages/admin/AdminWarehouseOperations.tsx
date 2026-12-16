import { UiText } from "@/components/UiText";
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { PrivateWarehousePhoto } from "@/components/warehouseOperations/PrivateWarehousePhoto";
import { PickingPanel } from "@/components/warehouseOperations/PickingPanel";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { warehouseTrpc } from "@/components/warehouseOperations/trpc";
import { useWarehouseOperation } from "@/components/warehouseOperations/useOperation";
import { useWarehouseQueryIsolation } from "@/components/warehouseOperations/useQueryIsolation";
import {
  RemoteOperationsCard,
  SeaQuoteCard,
  InspectionSnapshotCard,
} from "@/components/warehouseOperations/Presentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  AdminActionBar,
  AdminRecordShell,
  AdminRuleHelp,
  AdminWorkSections,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import {
  clearWarehouseWorkState,
  inspectionDraft,
  isWarehouseDraftDirty,
  summarizeWarehouseWork,
  canSelectWarehouseCase,
  type WarehouseWorkState,
} from "@/components/admin/workspace-10-state";
import {
  publishSeaQuoteSchema,
  warehouseSearchSchema,
  type WarehouseSearchRow,
  type InspectionTask,
  type WarehouseConfig,
} from "@shared/warehouseOperations";
import {
  blankPackedBox,
  buildPackedUnits,
  warehouseConfigFromForm,
  warehouseStatusLabel,
  warehouseUiMessage,
  type PackedBoxDraft,
} from "@/lib/warehouseUi";

export default function AdminWarehouseOperations() {
  const auth = useAuth();
  useWarehouseQueryIsolation();
  return (
    <AdminDashboardLayout>
      {auth.user ? (
        <Operations
          key={`${auth.user.id}:${auth.sessionScope.epoch}`}
          accountId={auth.user.id}
        />
      ) : (
        <p>
          <UiText
            id="copy.458a21f1d176277d18fe"
            fallback={"請登入可使用倉庫作業的帳號。"}
          />
        </p>
      )}
    </AdminDashboardLayout>
  );
}
export function Operations({ accountId }: { accountId: number }) {
  const [idText, setIdText] = useState(""),
    [id, setId] = useState(0),
    [reason, setReason] = useState("");
  const [searchRows, setSearchRows] = useState<WarehouseSearchRow[]>([]),
    [searchBusy, setSearchBusy] = useState(false),
    [cursor, setCursor] = useState<number | null>(null);
  const searchUtils = warehouseTrpc.useUtils();
  const [units, setUnits] = useState<PackedBoxDraft[]>([blankPackedBox(1)]);
  const detail = warehouseTrpc.warehouseOperations.adminGetDetail.useQuery(
    { shipmentId: id },
    { enabled: id > 0 },
  );
  const config = warehouseTrpc.warehouseOperations.getConfig.useQuery();
  const publish =
      warehouseTrpc.warehouseOperations.adminPublishQuote.useMutation(),
    save = warehouseTrpc.warehouseOperations.adminSaveConfig.useMutation();
  const op = useWarehouseOperation(accountId, true),
    [error, setError] = useState("");
  const [quoteDirty, setQuoteDirty] = useState(false);
  const [quoteBasis, setQuoteBasis] = useState({
    shipmentRevision: 0,
    quoteRevision: 0,
  });
  const [taskStates, setTaskStates] = useState<
    Record<number, WarehouseWorkState>
  >({});
  const [pickingState, setPickingState] = useState(clearWarehouseWorkState);
  const [configState, setConfigState] = useState(clearWarehouseWorkState);
  const reportTask = useCallback(
    (packageId: number, state: WarehouseWorkState) =>
      setTaskStates((rows) => ({ ...rows, [packageId]: state })),
    [],
  );
  const caseState = summarizeWarehouseWork([
    { dirty: quoteDirty, blocked: !!op.pending },
    ...Object.values(taskStates),
  ]);
  const allState = summarizeWarehouseWork([
    caseState,
    pickingState,
    configState,
  ]);
  useAdminLeaveGuard(allState.dirty, allState.blocked);
  const picked = searchRows.find((row) => row.shipmentId === id);
  const patch = (index: number, value: Partial<PackedBoxDraft>) => {
    setQuoteDirty(true);
    setUnits((rows) =>
      rows.map((row, i) => (i === index ? { ...row, ...value } : row)),
    );
  };
  useEffect(() => {
    if (!detail.data || quoteDirty) return;
    const q = detail.data.quote;
    setQuoteBasis({
      shipmentRevision: detail.data.shipmentRevision,
      quoteRevision: q?.quoteRevision ?? 0,
    });
    setUnits(
      q
        ? q.packedUnits.map((b) => ({
            id: b.id,
            length: String(b.length),
            width: String(b.width),
            height: String(b.height),
            weight: String(b.weight),
            contents: b.sources.map((v) => ({
              packageId: String(v.packageId),
              boxNumber: String(v.sourceBoxNumber),
            })),
          }))
        : [blankPackedBox(1)],
    );
    setReason(q?.reason ?? "");
  }, [
    detail.data?.shipmentId,
    detail.data?.shipmentRevision,
    detail.data?.quote?.digest,
    quoteDirty,
  ]);
  async function search(more: boolean) {
    try {
      const input = warehouseSearchSchema.parse({
        query: idText,
        ...(more && cursor ? { cursor } : {}),
      });
      setSearchBusy(true);
      setError("");
      const result =
        await searchUtils.warehouseOperations.adminSearch.fetch(input);
      setSearchRows((rows) => (more ? [...rows, ...result.rows] : result.rows));
      setCursor(result.nextCursor);
      if (!result.rows.length && !more)
        setError("查無完整單號／會員原單，或不在你的原倉庫權限內。");
    } catch (e) {
      setError(warehouseUiMessage(e, "請核對完整 LH 單號或 RP 會員編號。"));
    } finally {
      setSearchBusy(false);
    }
  }
  return (
    <main className="feature-page min-w-0 space-y-6">
      <FeatureHero
        title="倉庫作業：開箱驗貨與海快報價"
        description={
          <UiText
            id="copy.7f43a03a2aa320a9ee35"
            fallback={
              "依原集運單核對包裹，完成開箱照片與每箱實測後才可保存。沿用本單費率，不改舊單運費；照片未成功保存時不能完成開箱。"
            }
          />
        }
      />
      <AdminWorkSections
        label="倉庫作業工作"
        sections={[
          {
            id: "cases",
            label: "找案與驗貨／報價",
            content: (
              <>
                <section
                  hidden={id > 0}
                  inert={id > 0 ? true : undefined}
                  className="space-y-4"
                >
                  <p className="text-sm">
                    輸入完整 LH 集運單號或 RP
                    會員編號，即可選單作業；只顯示你有權限的倉庫，不需要知道內部
                    ID。
                  </p>
                  <section className="feature-panel feature-actions">
                    <h2 className="w-full feature-section-title font-bold">
                      <UiText
                        id="copy.6c47a2f9be67148d39cd"
                        fallback={"依完整單號／會員編號查詢"}
                      />
                    </h2>
                    <Input
                      className="max-w-sm"
                      aria-label="完整LH單號或RP會員編號"
                      placeholder="LH20261121012 或 RP6008767"
                      value={idText}
                      onChange={(e) => {
                        setIdText(e.target.value);
                        setCursor(null);
                      }}
                    />
                    <Button
                      disabled={allState.blocked || searchBusy}
                      onClick={() => void search(false)}
                    >
                      查詢集運單
                    </Button>
                    {searchBusy && <p role="status">查詢原單中…</p>}
                    {searchRows.map((row) => (
                      <article
                        className="feature-record p-4 w-full"
                        key={row.shipmentId}
                      >
                        <p className="font-semibold">
                          {row.shipmentNo} · {row.memberNo}
                        </p>
                        <p>
                          {warehouseStatusLabel(row.status)} ·{" "}
                          {row.packageCount} 原包 · 資料版本 {row.revision}
                        </p>
                        {row.blockedReason && <p>{row.blockedReason}</p>}
                        <Button
                          disabled={allState.blocked}
                          onClick={() => {
                            if (
                              !canSelectWarehouseCase(
                                id,
                                row.shipmentId,
                                caseState,
                                () =>
                                  window.confirm("尚有未儲存內容，確定離開？"),
                              )
                            )
                              return;
                            setId(row.shipmentId);
                            setUnits([blankPackedBox(1)]);
                            setReason("");
                            setQuoteDirty(false);
                            setTaskStates({});
                            setError("");
                          }}
                        >
                          選擇此單{row.canEdit ? "作業" : "查看"}
                        </Button>
                      </article>
                    ))}
                    {cursor && (
                      <Button
                        disabled={searchBusy}
                        onClick={() => void search(true)}
                      >
                        讀取更多此會員原單
                      </Button>
                    )}
                  </section>
                </section>
                {id > 0 && (
                  <AdminRecordShell
                    title={`${detail.data?.shipmentNo ?? picked?.shipmentNo ?? "原集運單"} · 驗貨與報價`}
                    summary={
                      <>
                        {picked?.memberNo && (
                          <span>會員編號 {picked.memberNo} · </span>
                        )}
                        {picked && (
                          <span>
                            {warehouseStatusLabel(picked.status)} · 原包{" "}
                            {picked.packageCount} 件 ·{" "}
                          </span>
                        )}
                        資料版本{" "}
                        {detail.data?.shipmentRevision ??
                          picked?.revision ??
                          "待確認"}
                        {detail.data?.blockedReason && (
                          <p role="alert">{detail.data.blockedReason}</p>
                        )}
                      </>
                    }
                    dirty={caseState.dirty}
                    blocked={caseState.blocked}
                    onBack={() => {
                      setId(0);
                      setTaskStates({});
                      setQuoteDirty(false);
                    }}
                  >
                    {detail.error && (
                      <p role="alert">{warehouseUiMessage(detail.error)}</p>
                    )}
                    {detail.isLoading && <p role="status">讀取資料中…</p>}
                    {detail.data ? (
                      <AdminWorkSections
                        label="本案驗貨與報價內容"
                        sections={[
                          {
                            id: "review",
                            label: "1 核對原單",
                            content: (
                              <>
                                <RemoteOperationsCard
                                  value={detail.data.remote}
                                />
                                {detail.data.inspection && (
                                  <InspectionSnapshotCard
                                    value={detail.data.inspection}
                                  />
                                )}
                                <section className="feature-panel space-y-3 p-5">
                                  <h3 className="font-semibold">本單原包裹</h3>
                                  {detail.data.sourcePackages?.map((p) => (
                                    <p key={p.packageId}>
                                      原包 {p.packageId} · {p.trackingNumber} ·{" "}
                                      {p.productName} · 原箱{" "}
                                      {p.sourceBoxNumbers.join("、") ||
                                        "待核對"}
                                    </p>
                                  ))}
                                  <p>
                                    原包裹編號：
                                    {detail.data.sourcePackageIds.join("、") ||
                                      "待確認"}
                                  </p>
                                </section>
                              </>
                            ),
                          },
                          {
                            id: "photos",
                            label: "2 開箱照片與驗貨",
                            content: (
                              <section className="space-y-4">
                                <h2 className="feature-section-title font-semibold">
                                  逐件開箱驗貨
                                </h2>
                                <AdminRuleHelp title="開箱照片與人工核對">
                                  <UiText
                                    id="copy.b513d32fef6277b8499a"
                                    fallback={
                                      "依客戶已選購的包裹執行；開箱前、內容物及重封後各需留存照片。"
                                    }
                                  />
                                </AdminRuleHelp>
                                {detail.data.tasks.length ? (
                                  <AdminWorkSections
                                    label="選擇要驗貨的原包裹"
                                    sections={detail.data.tasks.map((t) => ({
                                      id: String(t.packageId),
                                      label: `原包 ${t.packageId} · ${warehouseStatusLabel(t.status)}`,
                                      content: (
                                        <TaskEditor
                                          key={`${t.shipmentId}:${t.packageId}`}
                                          task={t}
                                          blocked={
                                            detail.data!.canInspect === false ||
                                            !!detail.error ||
                                            detail.isFetching
                                          }
                                          accountId={accountId}
                                          refresh={() => void detail.refetch()}
                                          onStateChange={reportTask}
                                        />
                                      ),
                                    }))}
                                  />
                                ) : (
                                  <FeatureEmpty>
                                    <p>
                                      <UiText
                                        id="copy.a20e7385751ad1549da2"
                                        fallback={
                                          "沒有客戶已同意的開箱任務，不能代客戶選購。"
                                        }
                                      />
                                    </p>
                                  </FeatureEmpty>
                                )}
                              </section>
                            ),
                          },
                          {
                            id: "packing",
                            label: "3 最後包裝與費用",
                            content: (
                              <>
                                <fieldset
                                  disabled={
                                    detail.data.canEdit === false ||
                                    caseState.blocked ||
                                    !!detail.error ||
                                    detail.isFetching
                                  }
                                  className="feature-panel feature-quote p-5 space-y-4"
                                >
                                  <h2 className="font-semibold">
                                    最終外箱實測
                                  </h2>
                                  <p className="text-sm">
                                    箱數：{units.length}
                                    <UiText
                                      id="copy.86ad48c6e81778406177"
                                      fallback={
                                        "。填入裝箱完成後每箱尺寸（cm）與含包材重量（kg），並列出內含原包裹／原箱號。每個原箱只能分配一次，不能把到貨尺寸直接當作最終外箱。"
                                      }
                                    />
                                  </p>
                                  <p className="text-sm">
                                    本單原包裹編號：
                                    {detail.data.sourcePackageIds.join("、") ||
                                      "待確認"}
                                  </p>
                                  {detail.data.sourcePackages?.map((p) => (
                                    <p key={p.packageId}>
                                      原包 {p.packageId} · {p.trackingNumber} ·{" "}
                                      {p.productName} · 原箱{" "}
                                      {p.sourceBoxNumbers.join("、") ||
                                        "待核對"}
                                    </p>
                                  ))}
                                  <a href="/admin/rates">
                                    <UiText
                                      id="copy.9e797d8093ec65588bd1"
                                      fallback={
                                        "檢視海快費率（本案件沿用已儲存費率）"
                                      }
                                    />
                                  </a>
                                  {units.map((box, index) => (
                                    <fieldset
                                      key={index}
                                      disabled={!!op.pending}
                                      className="space-y-3 rounded-lg border p-3"
                                    >
                                      <legend className="px-2">
                                        第 {index + 1} 箱
                                      </legend>
                                      <label className="block">
                                        外箱編號
                                        <Input
                                          aria-label={`第${index + 1}箱外箱編號`}
                                          value={box.id}
                                          onChange={(e) =>
                                            patch(index, { id: e.target.value })
                                          }
                                        />
                                      </label>
                                      <div className="grid gap-3 sm:grid-cols-4">
                                        {(
                                          [
                                            ["length", "長（cm）"],
                                            ["width", "寬（cm）"],
                                            ["height", "高（cm）"],
                                            ["weight", "含包材重量（kg）"],
                                          ] as const
                                        ).map(([key, label]) => (
                                          <label key={key}>
                                            {label}
                                            <Input
                                              aria-label={`第${index + 1}箱${label}`}
                                              type="number"
                                              min="0.01"
                                              step="0.01"
                                              value={box[key]}
                                              onChange={(e) =>
                                                patch(index, {
                                                  [key]: e.target.value,
                                                })
                                              }
                                            />
                                          </label>
                                        ))}
                                      </div>
                                      <p className="text-sm">
                                        這箱內含哪些原箱？
                                      </p>
                                      {box.contents.map((part, p) => (
                                        <div
                                          key={p}
                                          className="flex flex-wrap items-end gap-2"
                                        >
                                          <label>
                                            原包裹編號
                                            <select
                                              className="min-h-11 rounded border max-w-full"
                                              aria-label={`第${index + 1}箱第${p + 1}項原包裹`}
                                              value={part.packageId}
                                              onChange={(e) =>
                                                patch(index, {
                                                  contents: box.contents.map(
                                                    (v, i) =>
                                                      i === p
                                                        ? {
                                                            packageId:
                                                              e.target.value,
                                                            boxNumber: "",
                                                          }
                                                        : v,
                                                  ),
                                                })
                                              }
                                            >
                                              <option value="">
                                                選擇本單原包裹
                                              </option>
                                              {detail.data!.sourcePackageIds.map(
                                                (packageId) => (
                                                  <option
                                                    key={packageId}
                                                    value={packageId}
                                                  >
                                                    {detail.data!.sourcePackages?.find(
                                                      (v) =>
                                                        v.packageId ===
                                                        packageId,
                                                    )?.trackingNumber ??
                                                      `原包${packageId}`}{" "}
                                                    ·{" "}
                                                    {detail.data!.sourcePackages?.find(
                                                      (v) =>
                                                        v.packageId ===
                                                        packageId,
                                                    )?.productName ?? ""}
                                                  </option>
                                                ),
                                              )}
                                            </select>
                                          </label>
                                          <label>
                                            原箱號
                                            <Input
                                              aria-label={`第${index + 1}箱第${p + 1}項原箱號`}
                                              inputMode="numeric"
                                              value={part.boxNumber}
                                              onChange={(e) =>
                                                patch(index, {
                                                  contents: box.contents.map(
                                                    (v, i) =>
                                                      i === p
                                                        ? {
                                                            ...v,
                                                            boxNumber:
                                                              e.target.value,
                                                          }
                                                        : v,
                                                  ),
                                                })
                                              }
                                            />
                                          </label>
                                          <Button
                                            type="button"
                                            variant="outline"
                                            disabled={box.contents.length <= 1}
                                            onClick={() =>
                                              patch(index, {
                                                contents: box.contents.filter(
                                                  (_, i) => i !== p,
                                                ),
                                              })
                                            }
                                          >
                                            移除原箱
                                          </Button>
                                        </div>
                                      ))}
                                      <div className="flex flex-wrap gap-2">
                                        <Button
                                          variant="outline"
                                          disabled={box.contents.length >= 500}
                                          onClick={() =>
                                            patch(index, {
                                              contents: [
                                                ...box.contents,
                                                {
                                                  packageId: "",
                                                  boxNumber: "",
                                                },
                                              ],
                                            })
                                          }
                                        >
                                          加入內含原箱
                                        </Button>
                                        <Button
                                          variant="outline"
                                          disabled={units.length <= 1}
                                          onClick={() => {
                                            setQuoteDirty(true);
                                            setUnits((rows) =>
                                              rows.filter(
                                                (_, i) => i !== index,
                                              ),
                                            );
                                          }}
                                        >
                                          移除此外箱
                                        </Button>
                                      </div>
                                    </fieldset>
                                  ))}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    disabled={
                                      caseState.blocked || units.length >= 200
                                    }
                                    onClick={() => {
                                      setQuoteDirty(true);
                                      setUnits((rows) => [
                                        ...rows,
                                        blankPackedBox(rows.length + 1),
                                      ]);
                                    }}
                                  >
                                    新增外箱
                                  </Button>
                                  <label className="block">
                                    <UiText
                                      id="copy.d52cb088b7740a3e103a"
                                      fallback={"實測／調整報價理由（必填）"}
                                    />
                                    <Input
                                      aria-label="實測／調整報價理由"
                                      value={reason}
                                      onChange={(e) => {
                                        setQuoteDirty(true);
                                        setReason(e.target.value);
                                      }}
                                    />
                                  </label>
                                  {quoteDirty &&
                                    detail.data.shipmentRevision !==
                                      quoteBasis.shipmentRevision && (
                                      <p role="alert">
                                        原單已有新版本，未儲存外箱仍保留。請核對後再操作；不會自動改用新版本送出。
                                      </p>
                                    )}
                                  <AdminActionBar
                                    status={
                                      error ||
                                      op.message ||
                                      (quoteDirty
                                        ? "外箱與報價有未儲存內容"
                                        : "本案件沿用已儲存費率")
                                    }
                                  >
                                    <Button
                                      type="button"
                                      className="h-auto min-h-11 whitespace-normal"
                                      disabled={
                                        caseState.blocked ||
                                        detail.data.canEdit === false ||
                                        !!detail.error ||
                                        detail.isFetching
                                      }
                                      onClick={() => {
                                        try {
                                          const packedUnits =
                                            buildPackedUnits(units);
                                          if (
                                            packedUnits.some((b) =>
                                              b.sources.some(
                                                (source) =>
                                                  !detail.data!.sourcePackageIds.includes(
                                                    source.packageId,
                                                  ),
                                              ),
                                            )
                                          )
                                            throw new Error(
                                              "內含原包裹不屬於本集運單，請重新核對",
                                            );
                                          const parsed =
                                            publishSeaQuoteSchema.parse({
                                              operationKey:
                                                "preview_validation_1234",
                                              shipmentId: id,
                                              expectedRevision:
                                                quoteBasis.shipmentRevision,
                                              expectedQuoteRevision:
                                                quoteBasis.quoteRevision,
                                              packedUnits,
                                              reason,
                                            });
                                          setError("");
                                          void op
                                            .send("QUOTE", (key) =>
                                              publish.mutateAsync({
                                                ...parsed,
                                                operationKey: key,
                                              }),
                                            )
                                            .then(async (r) => {
                                              if (r) {
                                                await detail.refetch();
                                                setQuoteDirty(false);
                                              }
                                            });
                                        } catch (e) {
                                          setError(
                                            warehouseUiMessage(
                                              e,
                                              "請確認每箱尺寸、重量、原箱對照與報價理由，尚未送出。",
                                            ),
                                          );
                                        }
                                      }}
                                    >
                                      保存海快報價並通知客戶
                                    </Button>
                                  </AdminActionBar>
                                  <p className="text-sm">
                                    <UiText
                                      id="copy.4e3e24377a247b80e44a"
                                      fallback={
                                        "保存後待客戶同意最新報價；不代表已建立付款、已核款或已出貨。通知是否收到仍需核對。"
                                      }
                                    />
                                  </p>
                                </fieldset>
                              </>
                            ),
                          },
                          {
                            id: "result",
                            label: "4 確認結果",
                            content: (
                              <>
                                {detail.data.quote ? (
                                  <SeaQuoteCard quote={detail.data.quote} />
                                ) : (
                                  <p>
                                    尚無已儲存海快報價，請先完成最後外箱實測。
                                  </p>
                                )}
                                {detail.data.notice && (
                                  <p role="status">
                                    <UiText
                                      id="copy.e2ade8b6cbf4e717cc71"
                                      fallback={"站內通知已保存；LINE："}
                                    />
                                    {detail.data.notice.line === "SENT"
                                      ? "服務商已接受（不是客戶收到／已讀）"
                                      : detail.data.notice.line === "NOT_QUEUED"
                                        ? "未入列（未綁定或通知偏好停用）"
                                        : detail.data.notice.line}
                                    。入列不等於送達。
                                  </p>
                                )}
                                <p>
                                  通知結果不明時僅重新讀取本案原紀錄，不重新發送。
                                </p>
                                <Button
                                  type="button"
                                  variant="outline"
                                  onClick={() => void detail.refetch()}
                                >
                                  重新讀取本案結果
                                </Button>
                              </>
                            ),
                          },
                        ]}
                      />
                    ) : (
                      <p role="status">原單資料尚未確認。</p>
                    )}
                  </AdminRecordShell>
                )}
                {id === 0 && !searchRows.length && (
                  <FeatureEmpty>
                    <p>
                      <UiText
                        id="copy.516c6821062565f6b7d3"
                        fallback={
                          "請以完整單號或會員編號查詢，再選擇原單；沒有示範訂單。"
                        }
                      />
                    </p>
                  </FeatureEmpty>
                )}
              </>
            ),
          },
          {
            id: "picking",
            label: "逐箱揀貨",
            content: (
              <PickingPanel
                key={accountId}
                accountId={accountId}
                onStateChange={setPickingState}
              />
            ),
          },
          {
            id: "settings",
            label: "價格與報價期限設定",
            content: (
              <>
                {config.data && (
                  <ConfigEditor
                    config={config.data}
                    pending={!!op.pending}
                    onStateChange={setConfigState}
                    onSave={async (body, expectedRevision) => {
                      const r = await op.send("CONFIG", (key) =>
                        save.mutateAsync({
                          operationKey: key,
                          expectedRevision,
                          config: body,
                        }),
                      );
                      if (r) void config.refetch();
                      return !!r;
                    }}
                  />
                )}
                {config.error && (
                  <p role="alert">
                    {warehouseUiMessage(
                      config.error,
                      "無法讀取作業設定，請重新讀取後再操作。",
                    )}
                  </p>
                )}
              </>
            ),
          },
        ]}
      />
      <AdminActionBar
        status={
          <>
            {error && <p role="alert">{error}</p>}
            {op.message && <p>{op.message}</p>}
            {allState.message && <p>{allState.message}</p>}
            {allState.blocked && (
              <p role="alert">
                作業保存中或結果待確認，請切回原工作查詢原紀錄，不要重送。
              </p>
            )}
          </>
        }
      >
        {op.pending && (
          <Button
            type="button"
            className="h-auto min-h-11 whitespace-normal"
            onClick={() =>
              void op.recover().then(() => {
                void detail.refetch();
                void config.refetch();
              })
            }
          >
            查詢上次操作結果（不重送）
          </Button>
        )}
        {!op.pending && (
          <span className="text-sm">
            {allState.dirty
              ? "尚有未儲存內容；切換工作會保留輸入與照片。"
              : "請先查原單，再選擇要處理的工作。"}
          </span>
        )}
      </AdminActionBar>
    </main>
  );
}

export function ConfigEditor({
  config,
  pending,
  onSave,
  onStateChange,
}: {
  config: WarehouseConfig;
  pending: boolean;
  onSave: (
    body: Omit<WarehouseConfig, "revision">,
    expectedRevision: number,
  ) => Promise<boolean>;
  onStateChange?: (state: WarehouseWorkState) => void;
}) {
  const formFromConfig = (value: WarehouseConfig) => ({
    price: String(value.inspectionUnitMoneyCents / 100),
    minutes: value.quoteTtlMs === null ? "" : String(value.quoteTtlMs / 60000),
    version: value.inspectionTermsVersion,
    terms: value.inspectionTerms,
    inspection: value.inspectionEnabled,
    quote: value.quoteEnabled,
  });
  const [base, setBase] = useState(config),
    [saved, setSaved] = useState(() => formFromConfig(config)),
    [draft, setDraft] = useState(() => formFromConfig(config));
  const [error, setError] = useState(""),
    [saving, setSaving] = useState(false);
  const dirty = isWarehouseDraftDirty(saved, draft);
  useAdminLeaveGuard(dirty, pending || saving);
  useEffect(() => {
    if (!dirty) {
      setBase(config);
      const next = formFromConfig(config);
      setSaved(next);
      setDraft(next);
    }
  }, [config.revision]);
  useEffect(() => {
    onStateChange?.({ dirty, blocked: pending || saving });
  }, [dirty, pending, saving, onStateChange]);
  const patchConfig = (value: Partial<typeof draft>) =>
    setDraft((previous) => ({ ...previous, ...value }));
  return (
    <section className="feature-panel p-5 space-y-4">
      <h2 className="font-semibold">價格與報價期限設定</h2>
      <p>
        本次保存範圍：開箱費、服務說明、作業開放狀態與報價期限。資料版本{" "}
        {base.revision}
      </p>
      <AdminRuleHelp title="價格、期限與作業開放規則">
        每件原包裹開箱費以台幣輸入；更新價格或說明時請填新說明版號。報價有效時間未設定時不能報價。保存只更新本項作業設定，不變更全站功能開關，仍受權限、資料條件與原作業限制。
      </AdminRuleHelp>
      {config.revision !== base.revision && (
        <p role="alert">
          設定已有新版本，未儲存草稿仍保留。請先核對已儲存設定，不會用新版本覆蓋草稿。
        </p>
      )}
      <fieldset
        disabled={pending || saving}
        className="feature-form feature-form-grid grid gap-4 sm:grid-cols-2"
      >
        <label>
          每件開箱費（NT$）
          <Input
            aria-label="每件開箱費（NT$）"
            value={draft.price}
            onChange={(e) => patchConfig({ price: e.target.value })}
          />
        </label>
        <label>
          <UiText
            id="copy.a216d14d1f42936e29ca"
            fallback={"報價有效時間（分鐘；未設定可留白）"}
          />
          <Input
            aria-label="報價有效時間（分鐘）"
            value={draft.minutes}
            onChange={(e) => patchConfig({ minutes: e.target.value })}
          />
        </label>
        <label>
          服務說明版號
          <Input
            aria-label="服務說明版號"
            value={draft.version}
            onChange={(e) => patchConfig({ version: e.target.value })}
          />
        </label>
        <label>
          開箱服務說明
          <Textarea
            aria-label="開箱服務說明"
            value={draft.terms}
            onChange={(e) => patchConfig({ terms: e.target.value })}
          />
        </label>
        <label className="flex min-h-11 flex-wrap items-center gap-2">
          <Switch
            aria-label="允許開箱作業"
            checked={draft.inspection}
            onCheckedChange={(inspection) => patchConfig({ inspection })}
          />
          <UiText
            id="copy.9e5d67ba9ade2278b562"
            fallback={"允許開箱作業（仍需客戶選購）"}
          />
          <span>{draft.inspection ? "已啟用" : "未啟用"}（儲存後生效）</span>
        </label>
        <label className="flex min-h-11 flex-wrap items-center gap-2">
          <Switch
            aria-label="允許海快報價"
            checked={draft.quote}
            onCheckedChange={(quote) => patchConfig({ quote })}
          />
          <UiText
            id="copy.50bd30ca9373f6ad8c0c"
            fallback={"允許海快報價（仍受原作業限制）"}
          />
          <span>{draft.quote ? "已啟用" : "未啟用"}（儲存後生效）</span>
        </label>
      </fieldset>
      <AdminActionBar
        status={
          error ? (
            <p role="alert">{error}</p>
          ) : dirty ? (
            "本項設定有未儲存內容"
          ) : (
            "本項顯示已儲存設定"
          )
        }
      >
        <Button
          type="button"
          disabled={pending || saving}
          onClick={async () => {
            try {
              const { revision: _, ...body } = warehouseConfigFromForm(base, {
                price: draft.price,
                validMinutes: draft.minutes,
                termsVersion: draft.version,
                terms: draft.terms,
                inspectionEnabled: draft.inspection,
                quoteEnabled: draft.quote,
              });
              setError("");
              setSaving(true);
              if (await onSave(body, base.revision)) setSaved(draft);
            } catch (e) {
              setError(
                warehouseUiMessage(
                  e,
                  "請確認金額、有效時間與服務說明，設定尚未送出。",
                ),
              );
            } finally {
              setSaving(false);
            }
          }}
        >
          保存作業設定
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending || saving}
          onClick={() => {
            if (
              !dirty ||
              window.confirm("尚有未儲存內容，確定重新讀取已儲存設定？")
            ) {
              const next = formFromConfig(config);
              setBase(config);
              setSaved(next);
              setDraft(next);
              setError("");
            }
          }}
        >
          核對已儲存設定
        </Button>
      </AdminActionBar>
    </section>
  );
}
type PhotoStage = "before" | "items" | "after";
export function TaskEditor({
  task,
  accountId,
  refresh,
  blocked = false,
  onStateChange,
}: {
  task: InspectionTask;
  accountId: number;
  refresh: () => void;
  blocked?: boolean;
  onStateChange?: (packageId: number, state: WarehouseWorkState) => void;
}) {
  const [photos, setPhotos] = useState({
    before: task.beforePhotoRefs,
    items: task.itemPhotoRefs,
    after: task.afterPhotoRefs,
  });
  const [stage, setStage] = useState<PhotoStage>("before"),
    [reason, setReason] = useState(""),
    [findings, setFindings] = useState(task.findings),
    [resealed, setResealed] = useState(!!task.resealedAt);
  const upload =
      warehouseTrpc.warehouseOperations.adminUploadPhoto.useMutation(),
    [uploadMessage, setUploadMessage] = useState("");
  const update =
      warehouseTrpc.warehouseOperations.adminUpdateTask.useMutation(),
    op = useWarehouseOperation(accountId, true);
  const photoStorageKey = `piggy-photo-pending:${accountId}:${task.shipmentId}:${task.packageId}`;
  const [pendingPhoto, setPendingPhoto] = useState<{
    operationKey: string;
    stage: PhotoStage;
  } | null>(() => {
    try {
      const p = JSON.parse(sessionStorage.getItem(photoStorageKey) ?? "null");
      return p &&
        /^[A-Za-z0-9_-]{16,120}$/.test(p.operationKey) &&
        ["before", "items", "after"].includes(p.stage)
        ? p
        : null;
    } catch {
      return null;
    }
  });
  const [taskRevision, setTaskRevision] = useState(task.revision);
  const [savedDraft, setSavedDraft] = useState(() => ({
    ...inspectionDraft(task),
    reason: "",
  }));
  const currentDraft = { photos, findings, resealed, reason };
  const dirty = isWarehouseDraftDirty(savedDraft, currentDraft);
  const blockedOperation = !!op.pending || !!pendingPhoto || upload.isPending;
  useAdminLeaveGuard(dirty, blockedOperation);
  useEffect(() => {
    onStateChange?.(task.packageId, {
      dirty,
      blocked: blockedOperation,
      message: op.message || uploadMessage,
    });
  }, [
    task.packageId,
    dirty,
    blockedOperation,
    op.message,
    uploadMessage,
    onStateChange,
  ]);
  useEffect(() => {
    if (blockedOperation) return;
    const serverDraft = inspectionDraft(task);
    if (
      dirty &&
      isWarehouseDraftDirty(serverDraft, { photos, findings, resealed })
    )
      return;
    const next = { ...serverDraft, reason: "" };
    setTaskRevision(task.revision);
    setSavedDraft(next);
    setPhotos(next.photos);
    setFindings(next.findings);
    setResealed(next.resealed);
    setReason("");
  }, [task.revision]);
  const photoUtils = warehouseTrpc.useUtils();
  const clearPhoto = () => {
    sessionStorage.removeItem(photoStorageKey);
    setPendingPhoto(null);
  };
  const recoverPhoto = async () => {
    if (!pendingPhoto) return;
    try {
      const r =
        await photoUtils.warehouseOperations.adminGetPhotoUploadReceipt.fetch({
          shipmentId: task.shipmentId,
          operationKey: pendingPhoto.operationKey,
        });
      if (
        r &&
        typeof r === "object" &&
        "state" in r &&
        r.state === "CONFIRMED" &&
        "ref" in r &&
        typeof r.ref === "string"
      ) {
        const ref = r.ref;
        setPhotos((p) => ({
          ...p,
          [pendingPhoto.stage]: Array.from(
            new Set([...p[pendingPhoto.stage], ref]),
          ),
        }));
        clearPhoto();
        setUploadMessage("原照片已確認保存，請再保存照片與紀錄。");
      } else setUploadMessage("原照片結果仍未確認；只查原操作，不重新上傳。");
    } catch (e) {
      setUploadMessage(warehouseUiMessage(e, "原照片結果未確認，不重新上傳。"));
    }
  };
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const terminal = blocked || ["COMPLETED", "CANCELLED"].includes(task.status);
  const choosePhoto = (file?: File) => {
    if (!file || terminal || upload.isPending || op.pending || pendingPhoto)
      return;
    if (file.size > 5 * 1024 * 1024) {
      setUploadMessage("照片大於 5 MB，未送出");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadMessage("照片格式不支援，請選 JPG、PNG 或 WebP，未送出");
      return;
    }
    const selectedStage = stage,
      reader = new FileReader();
    reader.onerror = () => {
      if (alive.current) setUploadMessage("無法讀取照片，未送出");
    };
    reader.onload = () => {
      if (!alive.current) return;
      const original = {
        operationKey: `photo_${crypto.randomUUID().replace(/-/g, "")}`,
        stage: selectedStage,
      };
      try {
        sessionStorage.setItem(photoStorageKey, JSON.stringify(original));
        setPendingPhoto(original);
      } catch {
        setUploadMessage("無法保存原操作識別，照片未送出。");
        return;
      }
      setUploadMessage("照片保存中…");
      void upload
        .mutateAsync({
          operationKey: original.operationKey,
          shipmentId: task.shipmentId,
          packageId: task.packageId,
          mimeType: file.type as "image/jpeg" | "image/png" | "image/webp",
          base64: String(reader.result).split(",")[1],
        })
        .then((r) => {
          if (!alive.current) return;
          clearPhoto();
          setPhotos((p) => ({
            ...p,
            [selectedStage]: Array.from(new Set([...p[selectedStage], r.ref])),
          }));
          setUploadMessage(
            "照片已保存並加入所選階段；請再按「保存照片與紀錄」。",
          );
        })
        .catch((err) => {
          if (alive.current) {
            if (
              [
                "BAD_REQUEST",
                "FORBIDDEN",
                "CONFLICT",
                "NOT_FOUND",
                "PRECONDITION_FAILED",
              ].includes(err?.data?.code)
            )
              clearPhoto();
            setUploadMessage(
              warehouseUiMessage(
                err,
                "照片未確認保存，只查原操作、不重新上傳；不能完成開箱。",
              ),
            );
          }
        });
    };
    reader.readAsDataURL(file);
  };
  return (
    <article className="feature-record p-5 space-y-4">
      {dirty && task.revision !== taskRevision && (
        <p role="alert">
          此包裹已有新版本，草稿與照片仍保留。請核對已儲存紀錄後再操作。
        </p>
      )}
      <h3 className="font-semibold">
        包裹 {task.packageId} · {warehouseStatusLabel(task.status)}
      </h3>
      <p>
        異常：{task.exceptionReason ?? "無已記錄異常"} ／ 處理：
        {task.resolutionReason ?? "未覆核"}
      </p>
      <label className="block">
        照片階段
        <select
          aria-label={`包裹${task.packageId}照片階段`}
          value={stage}
          onChange={(e) => setStage(e.target.value as PhotoStage)}
          className="ml-2 min-h-11 rounded border"
        >
          <option value="before">開箱前</option>
          <option value="items">內容物</option>
          <option value="after">重封後</option>
        </select>
      </label>
      <fieldset
        disabled={
          upload.isPending || !!op.pending || terminal || !!pendingPhoto
        }
        className="space-y-3"
      >
        <label className="block">
          從設備照片選取
          <input
            aria-label={`包裹${task.packageId}設備照片`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              choosePhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        <label className="block">
          使用相機拍照
          <input
            aria-label={`包裹${task.packageId}拍照`}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            onChange={(e) => {
              choosePhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </fieldset>
      <p className="text-sm">
        <UiText
          id="copy.247e57abf74f07d2b91f"
          fallback={
            "只接受成功保存的作業照片，不需手動貼代碼。手機是否開啟相機依裝置支援；不能用設備預覽代替已保存照片。"
          }
        />
      </p>
      <p role="status">{uploadMessage}</p>
      {pendingPhoto && (
        <Button disabled={upload.isPending} onClick={() => void recoverPhoto()}>
          <UiText
            id="copy.270a04d08c7c0464444f"
            fallback={"查原照片保存結果（不重新上傳）"}
          />
        </Button>
      )}
      {(
        [
          ["before", "開箱前"],
          ["items", "內容物"],
          ["after", "重封後"],
        ] as const
      ).map(([photoStage, label]) => (
        <section
          key={photoStage}
          hidden={stage !== photoStage}
          inert={stage !== photoStage ? true : undefined}
          className="space-y-2"
        >
          <h4 className="font-medium">
            {label}照片 · {photos[photoStage].length} 張
          </h4>
          {photos[photoStage].map((ref, index) => (
            <PrivateWarehousePhoto
              key={ref}
              shipmentId={task.shipmentId}
              photoRef={ref}
              staff
              label={`${label}照片 ${index + 1}`}
            />
          ))}
        </section>
      ))}
      <p>
        本次開箱照片：開箱前 {photos.before.length} 張／內容物{" "}
        {photos.items.length} 張／重封後 {photos.after.length} 張
      </p>
      <p className="text-sm">
        <UiText
          id="copy.5b0b55b118ae5ffa9b0f"
          fallback={
            "照片加入後尚需保存紀錄；完成前系統會再次核對。既有照片保留不覆寫。"
          }
        />
      </p>
      <label className="block">
        核對內容與發現
        <Textarea
          aria-label="核對內容與發現"
          value={findings}
          onChange={(e) => setFindings(e.target.value)}
          disabled={!!op.pending || terminal}
        />
      </label>
      <label className="block">
        異常／處理理由
        <Input
          aria-label="異常／處理理由"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          disabled={!!op.pending || terminal}
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={resealed}
          onChange={(e) => setResealed(e.target.checked)}
          disabled={!!op.pending || terminal}
        />
        <UiText
          id="copy.97b8cb6845b1a6f8bb25"
          fallback={"已重封（仍需重封後照片）"}
        />
      </label>
      <AdminActionBar
        status={
          op.message ||
          uploadMessage ||
          (dirty ? "本包裹有未儲存照片或紀錄" : "本包裹顯示已儲存紀錄")
        }
      >
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["START", "開始開箱"],
              ["EVIDENCE", "保存照片與紀錄"],
              ["STOP", "登記異常並暫停"],
              ["RESOLVE", "客服覆核重封"],
              ["COMPLETE", "完成開箱"],
              ["CANCEL", "取消未開始作業"],
            ] as const
          ).map(([action, label]) => (
            <Button
              key={action}
              className="h-auto min-h-11 whitespace-normal"
              disabled={
                !!op.pending || !!pendingPhoto || upload.isPending || terminal
              }
              onClick={() =>
                void op
                  .send("TASK", (key) =>
                    update.mutateAsync({
                      operationKey: key,
                      shipmentId: task.shipmentId,
                      packageId: task.packageId,
                      expectedTaskRevision: taskRevision,
                      action,
                      beforePhotoRefs: photos.before,
                      itemPhotoRefs: photos.items,
                      afterPhotoRefs: photos.after,
                      findings,
                      ...(reason ? { reason } : {}),
                      resealed,
                    }),
                  )
                  .then((r) => {
                    if (r) {
                      setSavedDraft(currentDraft);
                      refresh();
                    }
                  })
              }
            >
              {label}
            </Button>
          ))}
        </div>
      </AdminActionBar>
      {op.message && <p role="status">{op.message}</p>}
      {op.pending && (
        <Button onClick={() => void op.recover().then(refresh)}>
          查詢上次作業結果（不重送）
        </Button>
      )}
    </article>
  );
}
