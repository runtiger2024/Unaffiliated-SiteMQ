import { useAdminLeaveGuard } from "@/components/admin/AdminWorkspaces";
import { WarehouseIntakeRecord } from "@/components/admin/workspace-8-intake";
import { UiText } from "@/components/UiText";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type RefObject,
} from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useWACurrent } from "@/pages/admin/v402WA/core";
import {
  createPhotoScanController,
  type PhotoScanState,
  type PhotoWarehouseContext,
} from "./controller";
import { IntakeFeedback } from "./IntakeFeedback";
import { toast } from "sonner";
import "@/pages/admin/warehouse-intake-mobile.css";

// Scoped ordinary CSS also works when an older WebView cannot parse utility CSS.
// Keep text scalable and controls visible: wrap rather than clip horizontal overflow.
const mobilePhotoStyles = `
.warehouse-photo-scan { min-width: 0; max-width: 100%; box-sizing: border-box; }
.warehouse-photo-scan *, .warehouse-photo-scan *::before, .warehouse-photo-scan *::after { box-sizing: border-box; }
.warehouse-photo-scan .photo-header, .warehouse-photo-scan .photo-content { min-width: 0; padding-left: 16px; padding-right: 16px; }
.warehouse-photo-scan .photo-content > * + * { margin-top: 16px; }
.warehouse-photo-scan .photo-title { display: flex; align-items: flex-start; gap: 8px; line-height: 1.5; }
.warehouse-photo-scan .photo-title svg { flex: 0 0 auto; margin-top: 4px; }
.warehouse-photo-scan p, .warehouse-photo-scan span, .warehouse-photo-scan label, .warehouse-photo-scan legend, .warehouse-photo-scan summary { min-width: 0; max-width: 100%; word-wrap: break-word; overflow-wrap: anywhere; }
.warehouse-photo-scan .photo-entry-actions { display: flex; flex-wrap: wrap; gap: 12px; min-width: 0; }
.warehouse-photo-scan button.photo-action { display: block; width: 100%; min-width: 0; max-width: 100%; min-height: 44px; height: auto; padding: 10px 12px; white-space: normal; word-wrap: break-word; overflow-wrap: anywhere; line-height: 1.5; flex-shrink: 1; }
.warehouse-photo-scan .photo-entry-actions > button { flex: 1 1 12rem; margin: 0; border: 1px solid #334ab1; border-radius: 8px; background-color: #334ab1; color: #fff; background-color: var(--primary, #334ab1); color: var(--primary-foreground, #fff); }
.warehouse-photo-scan button:disabled { opacity: .5; cursor: not-allowed; }
.warehouse-photo-scan button:focus-visible, .warehouse-photo-scan summary:focus-visible, .warehouse-photo-scan input:focus-visible { outline: 3px solid #6478d3; outline-offset: 2px; }
.warehouse-photo-scan .photo-file-input[hidden] { display: none; }
.warehouse-photo-scan .photo-candidates { min-inline-size: 0; min-width: 0; max-width: 100%; margin-left: 0; margin-right: 0; padding: 0; border: 0; }
.warehouse-photo-scan .photo-candidate { text-align: left; word-break: break-all; }
.warehouse-photo-scan .photo-manual { min-width: 0; }
.warehouse-photo-scan .photo-manual label { display: block; }
.warehouse-photo-scan .photo-manual input { display: block; width: 100%; min-width: 0; max-width: 100%; min-height: 44px; height: auto; padding: 10px 12px; line-height: 1.5; }
.warehouse-photo-scan .photo-manual > * + * { margin-top: 8px; }
.warehouse-photo-scan .photo-review { min-width: 0; max-width: 100%; }
.warehouse-photo-scan .photo-consent { display: flex; align-items: flex-start; gap: 10px; min-height: 44px; line-height: 1.5; cursor: pointer; }
.warehouse-photo-scan .photo-consent input { flex: 0 0 22px; width: 22px; height: 22px; margin: 2px 0 0; }
.warehouse-photo-scan .photo-consent span { flex: 1 1 0%; min-width: 0; }
.warehouse-photo-scan .photo-help summary { min-height: 44px; padding: 10px 0; line-height: 1.5; cursor: pointer; }
.warehouse-photo-scan .photo-help p + p { margin-top: 8px; }
.warehouse-photo-scan .photo-shelf { display: block; min-width: 0; }
.warehouse-photo-scan .photo-shelf input { display: block; width: 100%; min-width: 0; max-width: 100%; min-height: 44px; height: auto; padding: 10px 12px; line-height: 1.5; }
`;

export type WarehousePhotoScanHandle = {
  openAlbum: (beforeOpen?: () => void) => boolean;
};
/** Separate from camera/bulk: only this controller can initiate photo-derived receive. */
export function WarehousePhotoScan({
  warehouses,
  disabled = false,
  onStart,
  albumHandle,
  onWorkState,
}: {
  warehouses: PhotoWarehouseContext;
  disabled?: boolean;
  onStart: () => void;
  albumHandle?: RefObject<WarehousePhotoScanHandle | null>;
  onWorkState?: (state: { active: boolean; busy: boolean }) => void;
}) {
  const current = useWACurrent(),
    utils = trpc.useUtils();
  const receive = trpc.warehouse.scanIn.useMutation();
  const [state, setState] = useState<PhotoScanState>({
    stage: "idle",
    result: null,
    trackingNo: "",
    pkg: null,
    acknowledged: false,
    message: "",
  });
  const [manual, setManual] = useState("");
  const [recordClosed, setRecordClosed] = useState(false);
  const albumInput = useRef<HTMLInputElement>(null),
    cameraInput = useRef<HTMLInputElement>(null);
  const live = useRef({ current, utils, receive, warehouses });
  live.current = { current, utils, receive, warehouses };
  const controller = useRef<ReturnType<
    typeof createPhotoScanController
  > | null>(null);
  if (!controller.current)
    controller.current = createPhotoScanController({
      current: () => live.current.current(),
      warehouses: () => live.current.warehouses,
      lookup: trackingNo =>
        live.current.utils.warehouse.scanLookup.fetch(
          {
            trackingNo,
            warehouseId:
              live.current.warehouses.selectedWarehouseId ??
              (live.current.warehouses.warehouseIds.length === 1
                ? live.current.warehouses.warehouseIds[0]
                : undefined),
          },
          { staleTime: 0 }
        ),
      receive: input => live.current.receive.mutateAsync(input),
      snapshot: async input => {
        await live.current.utils.warehouse.intakeSnapshot.cancel(input);
        return live.current.utils.warehouse.intakeSnapshot.fetch(input, {
          staleTime: 0,
        });
      },
      changed: next => {
        setState(next);
        if (next.stage === "done") toast.success(next.message);
      },
      completed: () => {
        void live.current.utils.warehouse.todayHistory.invalidate();
      },
    });
  const scan = controller.current;
  useEffect(() => {
    scan.activate();
    return () => scan.dispose();
  }, [scan]);
  useEffect(() => {
    scan.warehouseChanged();
  }, [
    scan,
    warehouses.ready,
    warehouses.selectedWarehouseId,
    warehouses.warehouseIds.join(","),
  ]);
  const isBusy = () =>
    disabled ||
    ["decoding", "lookup", "submitting", "checking"].includes(scan.state.stage);
  const busy =
    disabled ||
    ["decoding", "lookup", "submitting", "checking"].includes(state.stage);
  useEffect(() => {
    if (!albumHandle) return;
    const handle: WarehousePhotoScanHandle = {
      openAlbum(beforeOpen) {
        if (isBusy() || !albumInput.current) return false;
        beforeOpen?.();
        // Do not await or remount: native picker needs this same click gesture.
        albumInput.current.click();
        return true;
      },
    };
    albumHandle.current = handle;
    return () => {
      if (albumHandle.current === handle) albumHandle.current = null;
    };
  }, [albumHandle, disabled, scan]);
  const recordOpen =
    !!state.pkg &&
    !recordClosed &&
    ["review", "submitting", "checking", "done", "unknown"].includes(
      state.stage
    );
  useEffect(() => {
    onWorkState?.({ active: recordOpen, busy });
  }, [onWorkState, recordOpen, busy]);
  useEffect(() => {
    setRecordClosed(false);
  }, [state.pkg?.id, state.trackingNo]);
  const draftDirty =
    !!state.pkg &&
    (state.shelfLocation ?? "") !== (state.pkg.shelfLocation ?? "");
  const canLeave = useAdminLeaveGuard(
    draftDirty,
    ["submitting", "checking"].includes(state.stage)
  );
  const confirmedHere =
    state.confirmedScope ===
    `${warehouses.ready}:${warehouses.selectedWarehouseId}:${warehouses.warehouseIds.join(",")}`;
  const blocked = state.stage === "review" ? scan.block : null;
  const selectFile = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget ?? event.target;
    const file = input.files?.[0];
    input.value = ""; // Allow selecting the same file again, including after a failed decode.
    if (file && !isBusy() && canLeave()) {
      setRecordClosed(false);
      onStart();
      void scan.selectFile(file);
    }
  };
  const manualLookup = () => {
    if (!isBusy() && manual.trim() && canLeave()) {
      setRecordClosed(false);
      onStart();
      void scan.manualLookup(manual);
    }
  };
  return (
    <Card className="warehouse-photo-scan">
      <CardHeader className="photo-header">
        <CardTitle className="photo-title flex items-center gap-2 text-base">
          <ImagePlus className="h-4 w-4" />
          從設備照片辨識物流碼
        </CardTitle>
      </CardHeader>
      <CardContent className="photo-content space-y-4">
        <div
          hidden={recordOpen}
          inert={recordOpen ? true : undefined}
          className="space-y-4"
        >
          <div
            className="photo-entry-actions"
            role="group"
            aria-label="拍照或上傳照片辨識入口"
          >
            <Button
              type="button"
              className="photo-action"
              disabled={busy}
              aria-busy={busy}
              aria-controls="photo-camera-file"
              aria-describedby="photo-entry-safety"
              onClick={() => {
                if (!isBusy()) cameraInput.current?.click();
              }}
            >
              拍照辨識入庫
            </Button>
            <Button
              type="button"
              className="photo-action"
              disabled={busy}
              aria-busy={busy}
              aria-controls="photo-album-file"
              aria-describedby="photo-entry-safety"
              onClick={() => {
                if (!isBusy()) albumInput.current?.click();
              }}
            >
              上傳照片入庫
            </Button>
          </div>
          <input
            ref={albumInput}
            id="photo-album-file"
            aria-label="選取設備相簿圖片"
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            disabled={busy}
            hidden
            tabIndex={-1}
            className="photo-file-input"
            onChange={selectFile}
          />
          <input
            ref={cameraInput}
            id="photo-camera-file"
            aria-label="拍照辨識物流碼"
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            capture="environment"
            disabled={busy}
            hidden
            tabIndex={-1}
            className="photo-file-input"
            onChange={selectFile}
          />
          <p
            id="photo-entry-safety"
            className="text-sm leading-6 text-muted-foreground"
          >
            <UiText
              id="copy.f7d7db57736104cae3ec"
              fallback={
                "拍照／選圖只在本機辨識，不上傳、不保存，也不是入庫證據；查詢後須人工核對、勾選並確認，絕不自動入庫。"
              }
            />
          </p>
          <details className="photo-help text-sm leading-6 text-muted-foreground">
            <summary>
              <UiText
                id="copy.b0d54903bde841dd1800"
                fallback={"進階說明：圖片限制與入庫安全"}
              />
            </summary>
            <p>
              <UiText
                id="copy.7cde814e38d771bb19f9"
                fallback={
                  "PNG／JPG／WebP 靜態圖片，單張 10 MB、2,400 萬像素內。方向依圖片資訊讀取，再依比例縮小辨識。HEIC／HEIF 不支援。照片僅於本機記憶體處理，不上傳、不保存；選圖與連續入庫模式無關，絕不自動入庫。"
                }
              />
            </p>
            <p>
              <UiText
                id="copy.d59fd14410bb7e36cd37"
                fallback={
                  "選取設備相簿圖片（非入庫證據）。「上傳照片入庫」只開啟設備選圖，不會將照片上傳伺服器；「拍照辨識入庫」會請求後置相機，實際入口依設備支援而定。"
                }
              />
            </p>
          </details>
          {["submitting", "checking", "done", "unknown"].includes(
            state.stage
          ) ? (
            <IntakeFeedback
              state={{
                phase:
                  state.stage === "done"
                    ? confirmedHere
                      ? "confirmed"
                      : "unknown"
                    : (state.stage as "submitting" | "checking" | "unknown"),
                message:
                  state.stage === "done" && !confirmedHere
                    ? "作業倉已變更，請重新查件核對；不顯示前一倉成功紀錄。"
                    : state.message,
              }}
            />
          ) : (
            state.message && (
              <p role="status" className="text-sm break-words">
                {busy && (
                  <Loader2 className="inline h-4 w-4 animate-spin mr-2" />
                )}
                {state.message}
              </p>
            )
          )}
          {state.result && (
            <p className="text-xs text-muted-foreground">
              圖片資訊：{state.result.metadata.mime} ·{" "}
              {state.result.metadata.width} × {state.result.metadata.height} px
              · 圖片方向 {state.result.metadata.orientation}。
              {state.result.rejectedCodes > 0 &&
                `已排除 ${state.result.rejectedCodes} 個非物流候選碼（不開啟網址）。`}
            </p>
          )}
          {!!state.result?.candidates.length && (
            <fieldset disabled={busy} className="photo-candidates space-y-2">
              <legend className="text-sm font-medium">
                <UiText
                  id="copy.87b287ec25c8ed240b1b"
                  fallback={"辨識結果尚未核對；請選一個物流單號查詢"}
                />
              </legend>
              {state.result.candidates.map(code => (
                <Button
                  key={code.trackingNo}
                  variant="outline"
                  type="button"
                  disabled={busy}
                  className="photo-action photo-candidate block w-full min-h-11 text-left break-all whitespace-normal h-auto"
                  onClick={() => {
                    if (!isBusy() && canLeave()) {
                      setRecordClosed(false);
                      onStart();
                      void scan.choose(code.trackingNo);
                    }
                  }}
                >
                  {code.trackingNo} · {code.format} · 選此碼查詢
                </Button>
              ))}
            </fieldset>
          )}
          <div className="photo-manual space-y-2">
            <label
              htmlFor="photo-manual-tracking"
              className="text-sm font-medium"
            >
              <UiText
                id="copy.904919f3a1d825d094d1"
                fallback={"無碼或辨識不準：人工輸入物流單號"}
              />
            </label>
            <input
              id="photo-manual-tracking"
              className="block w-full min-h-11 rounded-md border bg-background px-3 font-mono text-sm"
              value={manual}
              maxLength={80}
              disabled={busy}
              onChange={event => setManual(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (!event.nativeEvent.isComposing) manualLookup();
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="photo-action"
              disabled={busy || !manual.trim()}
              onClick={manualLookup}
            >
              人工單號查詢（不入庫）
            </Button>
          </div>
          {state.pkg && recordClosed && (
            <Button
              type="button"
              className="photo-action"
              onClick={() => setRecordClosed(false)}
            >
              返回本件核對：{state.pkg.trackingNumber}
            </Button>
          )}
        </div>
        {recordOpen && state.pkg ? (
          <WarehouseIntakeRecord
            title="設備照片查件：本件入庫"
            summary={`${state.pkg.trackingNumber} · ${state.pkg.userName}（${state.pkg.userMemberNo || "會員編號未提供"}）`}
            dirty={draftDirty}
            blocked={["submitting", "checking"].includes(state.stage)}
            onBack={() => setRecordClosed(true)}
            backLabel="返回設備照片查件"
            verify={
              <>
                <section
                  aria-label="選圖包裹核對"
                  className="photo-review space-y-2 rounded-md border p-3 text-sm"
                >
                  <p className="font-medium break-all">
                    實際查詢單號：{state.pkg.trackingNumber}
                  </p>
                  <p>
                    商品：{state.pkg.productName} · {state.pkg.quantity} 件
                  </p>
                  <p>
                    原歸戶會員：{state.pkg.userName}
                    {state.pkg.userMemberNo
                      ? `（${state.pkg.userMemberNo}）`
                      : "（會員編號未提供）"}
                    ；選圖不更改歸戶。
                  </p>
                  <p>
                    包裹狀態：
                    {(
                      {
                        IN_TRANSIT: "已預報（待到貨）",
                        RECEIVED: "已入庫",
                        ARRIVED: "已入庫",
                        IN_SHIPMENT: "已加入集運單",
                        UNCLAIMED: "待認領",
                        PENDING: "待處理",
                        PENDING_REVIEW: "待審核",
                      } as Record<string, string>
                    )[state.pkg.status] ?? "狀態待確認"}{" "}
                    · 原倉：{state.pkg.warehouseId ?? "未定倉"}
                  </p>
                  <p>
                    貨架位置：
                    {state.stage === "done"
                      ? state.pkg.shelfLocation || "未填"
                      : state.shelfLocation?.trim() ||
                        state.pkg.shelfLocation ||
                        "未填（選填）"}
                  </p>
                </section>
                {blocked && (
                  <p role="alert" className="text-destructive">
                    {blocked}
                  </p>
                )}
              </>
            }
            details={
              state.stage === "review" ? (
                <div className="space-y-3">
                  {" "}
                  <label className="photo-shelf text-sm">
                    貨架位置
                    <input
                      aria-label="貨架位置"
                      placeholder="例如：A區-03"
                      className="rounded-md border bg-background"
                      value={state.shelfLocation ?? ""}
                      maxLength={160}
                      disabled={busy}
                      onChange={event =>
                        scan.setShelfLocation(event.target.value)
                      }
                    />
                  </label>
                  <p className="text-xs text-muted-foreground">
                    <UiText
                      id="copy.7a26eda00b8ad90431cf"
                      fallback={
                        "位置可選填；留白不會清除原有位置，不需要先建立貨架。"
                      }
                    />
                  </p>
                  <p>
                    設備辨識照片只供辨識，不是到貨照片或入庫證據。需要補到貨照片、分箱或更正會員時，請返回相機／人工查件的原入庫表單處理；照片辨識不新增這些資料。
                  </p>
                </div>
              ) : (
                <p>
                  貨架位置：
                  {state.pkg.shelfLocation || state.shelfLocation || "未填"}
                </p>
              )
            }
            confirmation={
              <div className="space-y-3">
                <p>物流單號：{state.pkg.trackingNumber}</p>
                <p>
                  原歸戶會員：{state.pkg.userName}（
                  {state.pkg.userMemberNo || "未提供"}）
                </p>
                <p>
                  貨架位置：
                  {state.shelfLocation?.trim() ||
                    state.pkg.shelfLocation ||
                    "未填（保留原位置）"}
                </p>
                {blocked && (
                  <p role="alert" className="text-destructive">
                    {blocked}
                  </p>
                )}
                {state.stage === "review" && (
                  <>
                    {" "}
                    <label className="photo-consent flex items-start gap-2 text-sm leading-6">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={state.acknowledged}
                        disabled={busy || !!blocked}
                        onChange={event =>
                          scan.acknowledge(event.target.checked)
                        }
                      />
                      <span>
                        <UiText
                          id="copy.f488a1264dfee1922b2e"
                          fallback={
                            "我已現場核對實物物流標籤、原歸戶會員及實際同倉位置。設備／客戶照片只用於辨識，不是倉庫到貨或入庫證據。"
                          }
                        />
                      </span>
                    </label>
                  </>
                )}
              </div>
            }
            feedback={
              <IntakeFeedback
                state={
                  state.stage === "done"
                    ? {
                        phase: confirmedHere ? "confirmed" : "unknown",
                        message: confirmedHere
                          ? state.message
                          : "作業倉已變更，請重新查件核對。",
                      }
                    : ["submitting", "checking", "unknown"].includes(
                          state.stage
                        )
                      ? {
                          phase: state.stage as
                            | "submitting"
                            | "checking"
                            | "unknown",
                          message: state.message,
                        }
                      : null
                }
              />
            }
            action={
              state.stage === "review" ? (
                <>
                  {" "}
                  <Button
                    type="button"
                    className="photo-action"
                    disabled={busy || !!blocked || !state.acknowledged}
                    onClick={() => {
                      if (!isBusy()) void scan.confirm();
                    }}
                  >
                    人工確認此包裹入庫
                  </Button>
                </>
              ) : (
                <a
                  className="inline-flex min-h-11 items-center rounded-md border px-4 text-sm"
                  href="/admin/warehouse-find"
                >
                  查詢原包裹紀錄
                </a>
              )
            }
          />
        ) : null}
        <p className="text-xs leading-5 text-muted-foreground">
          <UiText
            id="copy.1774e7bad7c0ef1dfabf"
            fallback={
              "真正入庫沿既有伺服器倉權與狀態檢查；不強制、不跨倉、不新增未預報包裹。送出結果未知時不可重送，請查詢最新包裹狀態核對。"
            }
          />
        </p>
        {!recordOpen && state.stage !== "idle" && (
          <Button
            type="button"
            className="photo-action"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (!isBusy() && canLeave()) {
                scan.reset();
                setManual("");
              }
            }}
          >
            清除本機辨識結果
          </Button>
        )}
      </CardContent>
      <style>{mobilePhotoStyles}</style>
    </Card>
  );
}
