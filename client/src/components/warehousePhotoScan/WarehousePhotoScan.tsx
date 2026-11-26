import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { useWACurrent } from "@/pages/admin/v402WA/core";
import { createPhotoScanController, type PhotoScanState, type PhotoWarehouseContext } from "./controller";

/** Separate from camera/bulk: only this controller can initiate photo-derived receive. */
export function WarehousePhotoScan({ warehouses, disabled = false, onStart }: {
  warehouses: PhotoWarehouseContext; disabled?: boolean; onStart: () => void;
}) {
  const current = useWACurrent(), utils = trpc.useUtils();
  const receive = trpc.warehouse.scanIn.useMutation();
  const [state, setState] = useState<PhotoScanState>({ stage: "idle", result: null, trackingNo: "", pkg: null, acknowledged: false, message: "" });
  const [manual, setManual] = useState("");
  const live = useRef({ current, utils, receive, warehouses });
  live.current = { current, utils, receive, warehouses };
  const controller = useRef<ReturnType<typeof createPhotoScanController> | null>(null);
  if (!controller.current) controller.current = createPhotoScanController({
    current: () => live.current.current(), warehouses: () => live.current.warehouses,
    lookup: trackingNo => live.current.utils.warehouse.scanLookup.fetch({ trackingNo }),
    receive: input => live.current.receive.mutateAsync(input),
    changed: setState, completed: () => { void live.current.utils.warehouse.todayHistory.invalidate(); },
  });
  const scan = controller.current;
  useEffect(() => { scan.activate(); return () => scan.dispose(); }, [scan]);
  useEffect(() => { scan.warehouseChanged(); }, [scan, warehouses.ready, warehouses.selectedWarehouseId, warehouses.warehouseIds.join(",")]);
  const busy = disabled || ["decoding", "lookup", "submitting"].includes(state.stage);
  const blocked = state.stage === "review" ? scan.block : null;
  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ImagePlus className="h-4 w-4" />從設備照片辨識物流碼</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">PNG／JPG／WebP 靜態圖片，單張 10 MB、2,400 萬像素內。方向依圖片資訊讀取，再依比例縮小辨識。HEIC／HEIF 不支援。照片僅於本機記憶體處理，不上傳、不保存；選圖與連續入庫模式無關，絕不自動入庫。</p>
      <label className="block space-y-2 text-sm font-medium">
        <span>選取設備相簿圖片（非入庫證據）</span>
        <input aria-label="選取設備相簿圖片" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={busy}
          className="block w-full min-h-11 rounded-md border p-2"
          onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file && !busy) { onStart(); void scan.selectFile(file); } }} />
      </label>
      {state.message && <p role="status" className="text-sm break-words">{busy && <Loader2 className="inline h-4 w-4 animate-spin mr-2" />}{state.message}</p>}
      {state.result && <p className="text-xs text-muted-foreground">圖片資訊：{state.result.metadata.mime} · {state.result.metadata.width} × {state.result.metadata.height} px · 圖片方向 {state.result.metadata.orientation}。{state.result.rejectedCodes > 0 && `已排除 ${state.result.rejectedCodes} 個非物流候選碼（不開啟網址）。`}</p>}
      {!!state.result?.candidates.length && <fieldset disabled={busy} className="space-y-2">
        <legend className="text-sm font-medium">辨識結果尚未核對；請選一個物流單號查詢</legend>
        {state.result.candidates.map(code => <Button key={code.trackingNo} variant="outline" type="button" className="block w-full min-h-11 text-left break-all whitespace-normal h-auto" onClick={() => { onStart(); void scan.choose(code.trackingNo); }}>{code.trackingNo} · {code.format} · 選此碼查詢</Button>)}
      </fieldset>}
      <div className="space-y-2">
        <label htmlFor="photo-manual-tracking" className="text-sm font-medium">無碼或辨識不準：人工輸入物流單號</label>
        <input id="photo-manual-tracking" className="block w-full min-h-11 rounded-md border bg-background px-3 font-mono text-sm" value={manual} maxLength={80} disabled={busy} onChange={event => setManual(event.target.value)} />
        <Button type="button" variant="outline" disabled={busy || !manual.trim()} onClick={() => { onStart(); void scan.manualLookup(manual); }}>人工單號查詢（不入庫）</Button>
      </div>
      {state.pkg && <section aria-label="選圖包裹核對" className="space-y-2 rounded-md border p-3 text-sm">
        <p className="font-medium break-all">實際查詢單號：{state.pkg.trackingNumber}</p>
        <p>商品：{state.pkg.productName} · {state.pkg.quantity} 件</p>
        <p>原歸戶會員：{state.pkg.userName}{state.pkg.userMemberNo ? `（${state.pkg.userMemberNo}）` : "（會員編號未提供）"}；選圖不更改歸戶。</p>
        <p>包裹狀態：{({ IN_TRANSIT: "已預報（待到貨）", RECEIVED: "已入庫", ARRIVED: "已到倉", IN_SHIPMENT: "已加入集運單", UNCLAIMED: "待認領", PENDING: "待處理", PENDING_REVIEW: "待審核" } as Record<string, string>)[state.pkg.status] ?? "狀態待確認"} · 原倉：{state.pkg.warehouseId ?? "未定倉"}</p>
      </section>}
      {blocked && <p role="alert" className="text-sm text-destructive">{blocked}</p>}
      {state.stage === "review" && state.pkg && <>
        <label className="flex items-start gap-2 text-sm leading-6">
          <input type="checkbox" className="mt-1" checked={state.acknowledged} disabled={busy || !!blocked} onChange={event => scan.acknowledge(event.target.checked)} />
          <span>我已現場核對實物物流標籤、原歸戶會員及實際同倉位置。設備／客戶照片只用於辨識，不是倉庫到貨或入庫證據。</span>
        </label>
        <Button type="button" disabled={busy || !!blocked || !state.acknowledged} onClick={() => void scan.confirm()}>人工確認此包裹入庫</Button>
      </>}
      <p className="text-xs leading-5 text-muted-foreground">真正入庫沿既有伺服器倉權與狀態檢查；不強制、不跨倉、不新增未預報包裹。送出結果未知時不可重送，請查詢最新包裹狀態核對。</p>
      {state.stage !== "idle" && <Button type="button" variant="ghost" disabled={busy} onClick={() => { scan.reset(); setManual(""); }}>清除本機辨識結果</Button>}
    </CardContent>
  </Card>;
}
