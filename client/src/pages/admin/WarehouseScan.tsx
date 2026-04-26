/**
 * WarehouseScan.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端掃碼入庫頁面（V3 - 修復版）
 *
 * 主要修復：
 * 1. cooldown / lastScanned 改用 useRef 避免 stale closure 問題
 * 2. 相機啟動加入解析度約束（720p），確保條碼清晰可讀
 * 3. 掃碼 callback 不再依賴 React state，改用 ref 讀取最新值
 * 4. 提示音預先建立 AudioContext，避免首次播放延遲
 * 5. 加入掃碼成功視覺閃爍效果
 * 6. 批量模式直接在 callback 呼叫 mutation，不透過 useEffect 中轉
 */
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
// @zxing/library 改用動態 import 於 startCamera 中（避免首屏載入延遲）
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardList,
  ImagePlus,
  Keyboard,
  Loader2,
  Package,
  RefreshCw,
  ScanLine,
  User,
  Volume2,
  X,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

// ─── 狀態標籤對應 ───
const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  IN_TRANSIT: { label: "已預報（待入庫）", color: "bg-blue-100 text-blue-700" },
  RECEIVED: { label: "已入庫", color: "bg-green-100 text-green-700" },
  ARRIVED: { label: "已到倉", color: "bg-teal-100 text-teal-700" },
  IN_SHIPMENT: { label: "已加入集運單", color: "bg-purple-100 text-purple-700" },
  PENDING: { label: "待處理", color: "bg-gray-100 text-gray-600" },
  PENDING_INFO: { label: "待補充資訊", color: "bg-amber-100 text-amber-700" },
  PENDING_REVIEW: { label: "待審核", color: "bg-orange-100 text-orange-700" },
};

// ─── Web Audio API 提示音（預先建立 AudioContext 避免延遲）───
let audioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playBeep(type: "success" | "error" | "warning") {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;

    // Resume if suspended (autoplay policy)
    if (ctx.state === "suspended") ctx.resume();

    if (type === "success") {
      // 雙音上升（入庫成功）
      const notes = [660, 880];
      notes.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.12);
        gain.gain.setValueAtTime(0.35, ctx.currentTime + i * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.2);
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.2);
      });
    } else if (type === "error") {
      // 低音雙響（失敗）
      [0, 0.22].forEach((offset) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "square";
        osc.frequency.setValueAtTime(200, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
        osc.start(ctx.currentTime + offset);
        osc.stop(ctx.currentTime + offset + 0.18);
      });
    } else {
      // 警告音（已入庫等）
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = "triangle";
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.4);
    }
  } catch {
    // 靜默失敗
  }
}

// ─── 分箱資訊型別 ───
interface BoxInfo {
  boxNo: number;
  weight?: number;
  length?: number;
  width?: number;
  height?: number;
}

// ─── 包裹資訊確認 Dialog（含拍照上傳）───
interface ConfirmDialogProps {
  open: boolean;
  pkg: {
    id: number;
    trackingNumber: string;
    productName: string;
    quantity: number;
    status: string;
    statusLabel: string;
    userName: string;
    userMemberNo: string;
    warehouseRemark: string;
  } | null;
  message: string;
  onConfirm: (remark: string, photoUrl?: string, boxes?: BoxInfo[]) => void;
  onCancel: () => void;
  isLoading: boolean;
}

function ConfirmDialog({
  open,
  pkg,
  message,
  onConfirm,
  onCancel,
  isLoading,
}: ConfirmDialogProps) {
  const [remark, setRemark] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [boxCount, setBoxCount] = useState(1);
  const [boxes, setBoxes] = useState<BoxInfo[]>([{ boxNo: 1 }]);

  const isAlreadyReceived = pkg?.status === "RECEIVED";
  const isInShipment = pkg?.status === "IN_SHIPMENT";
  const canConfirm = !isAlreadyReceived && !isInShipment;

  const uploadPhotoMutation = trpc.warehouse.uploadPhoto.useMutation({
    onSuccess: (data) => {
      setPhotoUrl(data.url);
      setUploadingPhoto(false);
    },
    onError: (err) => {
      toast.error(`照片上傳失敗：${err.message}`);
      setUploadingPhoto(false);
    },
  });

  useEffect(() => {
    if (open) {
      setRemark(pkg?.warehouseRemark ?? "");
      setPhotoPreview(null);
      setPhotoUrl(null);
      setBoxCount(1);
      setBoxes([{ boxNo: 1 }]);
    }
  }, [open, pkg?.warehouseRemark]);

  const handleBoxCountChange = (count: number) => {
    const newCount = Math.max(1, Math.min(20, count));
    setBoxCount(newCount);
    setBoxes(prev => {
      const updated = [...prev];
      while (updated.length < newCount) updated.push({ boxNo: updated.length + 1 });
      return updated.slice(0, newCount);
    });
  };

  const updateBox = (idx: number, field: keyof Omit<BoxInfo, 'boxNo'>, value: string) => {
    const num = value === '' ? undefined : parseFloat(value);
    setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, [field]: num } : b));
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = ev.target?.result as string;
      setPhotoPreview(base64);
      setUploadingPhoto(true);
      uploadPhotoMutation.mutate({
        base64,
        mimeType: file.type || "image/jpeg",
        packageId: pkg?.id,
      });
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = () => {
    setPhotoPreview(null);
    setPhotoUrl(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  };

  const statusInfo = pkg
    ? (STATUS_LABELS[pkg.status] ?? { label: pkg.status, color: "bg-gray-100 text-gray-600" })
    : null;

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            包裹確認
          </DialogTitle>
        </DialogHeader>

        {/* ✅ 修復：pkg 為 null 時顯示 loading，而非空白 */}
        {!pkg && isLoading && (
          <div className="flex flex-col items-center justify-center py-10 gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm">查詢中，請稍候…</p>
          </div>
        )}
        {!pkg && !isLoading && (
          <div className="flex flex-col items-center justify-center py-10 gap-3">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <p className="text-sm text-destructive">{message || "查詢失敗，請重試"}</p>
          </div>
        )}
        {pkg ? (
          <div className="space-y-4">
            <div className={`flex items-start gap-2 p-3 rounded-lg text-sm ${
              isAlreadyReceived || isInShipment
                ? "bg-amber-50 text-amber-700 border border-amber-200"
                : "bg-green-50 text-green-700 border border-green-200"
            }`}>
              {isAlreadyReceived || isInShipment ? (
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              )}
              <span>{message}</span>
            </div>

            <div className="space-y-3 border rounded-lg p-4 bg-muted/30">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">物流單號</span>
                <span className="font-mono text-sm font-semibold">{pkg.trackingNumber}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">商品名稱</span>
                <span className="text-sm max-w-[200px] text-right">{pkg.productName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">數量</span>
                <span className="text-sm">{pkg.quantity} 件</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">會員</span>
                <span className="text-sm flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {pkg.userName}
                  {pkg.userMemberNo && (
                    <span className="text-muted-foreground">（{pkg.userMemberNo}）</span>
                  )}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">目前狀態</span>
                {statusInfo && (
                  <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusInfo.color}`}>
                    {statusInfo.label}
                  </span>
                )}
              </div>
            </div>

            {canConfirm && (
              <>
                <div className="space-y-2">
                  <Label className="text-sm">包裹照片（選填）</Label>
                  {photoPreview ? (
                    <div className="relative">
                      <img
                        src={photoPreview}
                        alt="包裹照片預覽"
                        className="w-full rounded-lg object-cover max-h-48"
                      />
                      {uploadingPhoto && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-lg">
                          <Loader2 className="h-6 w-6 animate-spin text-white" />
                        </div>
                      )}
                      {!uploadingPhoto && photoUrl && (
                        <div className="absolute top-2 right-2 bg-green-500 text-white text-xs px-2 py-0.5 rounded-full">
                          已上傳
                        </div>
                      )}
                      <button
                        onClick={handleRemovePhoto}
                        className="absolute top-2 left-2 bg-black/60 text-white rounded-full p-1 hover:bg-black/80"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => photoInputRef.current?.click()}
                      className="w-full border-2 border-dashed border-border rounded-lg p-6 flex flex-col items-center gap-2 text-muted-foreground hover:border-primary/50 hover:text-primary transition-colors"
                    >
                      <ImagePlus className="h-8 w-8" />
                      <span className="text-sm">點擊拍攝或選取照片</span>
                    </button>
                  )}
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handlePhotoChange}
                  />
                </div>

                {/* 分箱資訊 */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-medium">分箱資訊（選填）</Label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">箱數：</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleBoxCountChange(boxCount - 1)}
                          className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                        >-</button>
                        <span className="w-6 text-center text-sm font-mono">{boxCount}</span>
                        <button
                          type="button"
                          onClick={() => handleBoxCountChange(boxCount + 1)}
                          className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                        >+</button>
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {boxes.map((box, idx) => (
                      <div key={box.boxNo} className="border rounded-lg p-3 bg-muted/20 space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">第 {box.boxNo} 箱</p>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs">重量（kg）</Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.1"
                              placeholder="0.0"
                              value={box.weight ?? ''}
                              onChange={e => updateBox(idx, 'weight', e.target.value)}
                              className="h-8 text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">長（cm）</Label>
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={box.length ?? ''}
                              onChange={e => updateBox(idx, 'length', e.target.value)}
                              className="h-8 text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">寬（cm）</Label>
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={box.width ?? ''}
                              onChange={e => updateBox(idx, 'width', e.target.value)}
                              className="h-8 text-sm"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">高（cm）</Label>
                            <Input
                              type="number"
                              min="0"
                              step="1"
                              placeholder="0"
                              value={box.height ?? ''}
                              onChange={e => updateBox(idx, 'height', e.target.value)}
                              className="h-8 text-sm"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-sm">倉庫備註（選填）</Label>
                  <Textarea
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="例如：外箱輕微破損、需補充資料..."
                    className="resize-none h-20 text-sm"
                  />
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel} disabled={isLoading}>
            取消
          </Button>
          {canConfirm && (
            <Button
              onClick={() => onConfirm(remark, photoUrl ?? undefined, boxes.some(b => b.weight || b.length || b.width || b.height) ? boxes : undefined)}
              disabled={isLoading || uploadingPhoto}
              className="gap-2"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              確認入庫
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── 批量模式結果閃爍提示 ───
interface BulkResultFlashProps {
  result: { success: boolean; message: string } | null;
}
function BulkResultFlash({ result }: BulkResultFlashProps) {
  if (!result) return null;
  return (
    <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all animate-in fade-in slide-in-from-top-2 ${
      result.success
        ? "bg-green-500 text-white"
        : "bg-red-500 text-white"
    }`}>
      {result.success ? (
        <CheckCircle2 className="h-4 w-4 shrink-0" />
      ) : (
        <AlertCircle className="h-4 w-4 shrink-0" />
      )}
      {result.message}
    </div>
  );
}

// ─── 主頁面 ───
function WarehouseScanContent() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);

  // ✅ 關鍵修復：用 ref 管理掃碼狀態，避免 stale closure
  const scanningRef = useRef(false);
  const cooldownRef = useRef(false);
  const lastScannedRef = useRef<string | null>(null);
  const bulkModeRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [lastScannedDisplay, setLastScannedDisplay] = useState<string | null>(null);
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);

  // 批量模式
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ success: boolean; message: string } | null>(null);
  const bulkResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 確認 Dialog 狀態
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lookupTrackingNo, setLookupTrackingNo] = useState<string | null>(null);

  // tRPC
  // ✅ 修復：enabled 改用 bulkMode state（ref 不觸發重新 render，useQuery 的 enabled 不會更新）
  const { data: lookupResult, isLoading: lookupLoading } = trpc.warehouse.scanLookup.useQuery(
    { trackingNo: lookupTrackingNo ?? "" },
    { enabled: !!lookupTrackingNo && !bulkMode, retry: 1 }
  );

  const utils = trpc.useUtils();

  // ─── 批量模式閃爍 ───
  const showBulkResult = useCallback((success: boolean, message: string) => {
    if (bulkResultTimerRef.current) clearTimeout(bulkResultTimerRef.current);
    setBulkResult({ success, message });
    bulkResultTimerRef.current = setTimeout(() => setBulkResult(null), 2500);
  }, []);

  // ─── 視覺閃爍 ───
  const triggerFlash = useCallback((type: "success" | "error") => {
    setScanFlash(type);
    setTimeout(() => setScanFlash(null), 600);
  }, []);

  // ─── scanIn mutation ───
  const scanInMutation = trpc.warehouse.scanIn.useMutation({
    onSuccess: (data) => {
      playBeep("success");
      triggerFlash("success");
      if (bulkModeRef.current) {
        showBulkResult(true, data.message);
      } else {
        toast.success(data.message);
        setConfirmOpen(false);
        setLookupTrackingNo(null);
        setLastScannedDisplay(null);
        lastScannedRef.current = null;
      }
      utils.warehouse.todayHistory.invalidate();
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 1500);
    },
    onError: (err) => {
      playBeep("error");
      triggerFlash("error");
      if (bulkModeRef.current) {
        showBulkResult(false, err.message);
      } else {
        toast.error(err.message);
      }
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 2000);
    },
  });

  // ─── 批量模式直接查詢並入庫 ───
  const bulkScanAndIn = useCallback(async (trackingNo: string) => {
    try {
      // 直接呼叫 tRPC query（不透過 useQuery hook）
      const result = await utils.warehouse.scanLookup.fetch({ trackingNo });
      if (!result.found || !result.pkg) {
        playBeep("error");
        triggerFlash("error");
        showBulkResult(false, result.message);
        cooldownRef.current = true;
        setTimeout(() => { cooldownRef.current = false; }, 2000);
        return;
      }
      // 自動入庫
      scanInMutation.mutate({ packageId: result.pkg.id });
    } catch (err: any) {
      playBeep("error");
      triggerFlash("error");
      showBulkResult(false, err?.message ?? "查詢失敗");
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 2000);
    }
  }, [utils, scanInMutation, showBulkResult, triggerFlash]);

  // ─── 處理掃碼結果（使用 ref 讀取最新狀態，避免 stale closure）───
  const handleScanResult = useCallback((trackingNo: string) => {
    if (!trackingNo) return;
    setLastScannedDisplay(trackingNo);
    lastScannedRef.current = trackingNo;

    if (bulkModeRef.current) {
      bulkScanAndIn(trackingNo);
    } else {
      // ✅ 修復：先設定查詢單號，再開啟 Dialog
      // useQuery 會自動發起查詢，等 lookupResult 回來後再顯示內容
      // Dialog 開啟時顯示 loading spinner 而非空白
      setLookupTrackingNo(trackingNo);
      setConfirmOpen(true);
    }
  }, [bulkScanAndIn]);

  // ─── canvas 逐幀解碼 ref ───
  const rafRef = useRef<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const zxingReaderRef = useRef<any>(null);
  const ocrFailCountRef = useRef(0); // 連續條碼失敗次數
  const ocrActiveRef = useRef(false); // OCR 是否正在執行

  // ─── 啟動相機掃描（原生 getUserMedia + canvas 逐幀 + zxing + OCR 備用）───
  const startCamera = useCallback(async () => {
    setCameraError(null);
    lastScannedRef.current = null;
    setLastScannedDisplay(null);
    cooldownRef.current = false;
    ocrFailCountRef.current = 0;
    ocrActiveRef.current = false;

    try {
      getAudioCtx();

      // 第一步：原生 getUserMedia 強制後置相機
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }
      streamRef.current = stream;

      // 第二步：把 stream 連到 video 元素
      const video = videoRef.current;
      if (!video) { stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = stream;
      await video.play().catch(() => {});

      // 第三步：建立 canvas 和 zxing MultiFormatReader
      const canvas = document.createElement("canvas");
      canvasRef.current = canvas;
      const ctx2d = canvas.getContext("2d", { willReadFrequently: true })!;

      // 動態 import zxing MultiFormatReader（避免 SSR 問題）
      const { MultiFormatReader, BinaryBitmap, HybridBinarizer, RGBLuminanceSource } = await import("@zxing/library");
      const zxingReader = new MultiFormatReader();
      zxingReaderRef.current = zxingReader;

      scanningRef.current = true;
      setCameraActive(true);

      // 第四步：逐幀解碼
      const tick = () => {
        if (!scanningRef.current) return;
        if (video.readyState < 2 || video.videoWidth === 0) {
          rafRef.current = requestAnimationFrame(tick);
          return;
        }

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx2d.drawImage(video, 0, 0, canvas.width, canvas.height);

        if (!cooldownRef.current) {
          try {
            const imageData = ctx2d.getImageData(0, 0, canvas.width, canvas.height);
            const luminance = new RGBLuminanceSource(imageData.data as unknown as Uint8ClampedArray, canvas.width, canvas.height);
            const bitmap = new BinaryBitmap(new HybridBinarizer(luminance));
            const result = zxingReader.decode(bitmap);
            // ✅ 修復：每次解碼後必須 reset，否則 MultiFormatReader 內部狀態殘留
            zxingReader.reset();
            const text = result.getText().trim();
            if (text && text !== lastScannedRef.current) {
              ocrFailCountRef.current = 0;
              cooldownRef.current = true;
              setTimeout(() => { cooldownRef.current = false; }, 1500);
              handleScanResult(text);
            }
          } catch {
            // NotFoundException 是正常的（沒有條碼），計數連續失敗
            ocrFailCountRef.current++;

            // 連續 180 幀（約 3 秒）無法讀到條碼，且 OCR 未在執行中，嘗試 OCR
            if (ocrFailCountRef.current >= 180 && !ocrActiveRef.current && !cooldownRef.current) {
              ocrFailCountRef.current = 0;
              ocrActiveRef.current = true;
              // 截取目前畫面做 OCR
              const dataUrl = canvas.toDataURL("image/png");
              import("tesseract.js").then(({ createWorker }) => {
                createWorker("eng+chi_sim").then(async (worker) => {
                  try {
                    const { data } = await worker.recognize(dataUrl);
                    await worker.terminate();
                    // 從 OCR 文字中提取物流單號（純數字或英數字混合，8-20 字元）
                    const matches = data.text.match(/[A-Z0-9]{8,25}/g) ?? [];
                    // 過濾掉常見的非單號字串
                    const candidates = matches.filter(m =>
                      m.length >= 8 &&
                      !/^(YYYY|MMDD|HTTP|HTTPS|WWW)/.test(m)
                    );
                    if (candidates.length > 0 && !cooldownRef.current) {
                      // 取最長的候選（通常是物流單號）
                      const best = candidates.reduce((a, b) => a.length >= b.length ? a : b);
                      if (best !== lastScannedRef.current) {
                        cooldownRef.current = true;
                        setTimeout(() => { cooldownRef.current = false; }, 2000);
                        handleScanResult(best);
                      }
                    }
                  } catch {
                    // OCR 失敗靜默
                  } finally {
                    ocrActiveRef.current = false;
                  }
                }).catch(() => { ocrActiveRef.current = false; });
              }).catch(() => { ocrActiveRef.current = false; });
            }
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);

    } catch (err: any) {
      scanningRef.current = false;
      setCameraActive(false);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
        streamRef.current = null;
      }
      const msg = err?.message ?? "";
      const name = err?.name ?? "";
      if (name === "NotAllowedError" || msg.toLowerCase().includes("permission") || msg.toLowerCase().includes("notallowed")) {
        setCameraError("相機權限被拒絕，請在瀏覽器設定中允許相機存取後重試");
      } else if (name === "NotFoundError" || msg.toLowerCase().includes("notfound")) {
        setCameraError("找不到相機裝置，請確認設備有相機並已連接");
      } else {
        setCameraError(`相機啟動失敗：${msg || "未知錯誤"}`);
      }
    }
  }, [handleScanResult]);

  // ─── 停止相機 ───
  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    // 取消 RAF 逐幀解碼
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    // 清理 canvas
    canvasRef.current = null;
    zxingReaderRef.current = null;
    ocrActiveRef.current = false;
    // 停止 zxing 控制器（舊版相容）
    if (controlsRef.current) {
      try { controlsRef.current.stop(); } catch {}
      controlsRef.current = null;
    }
    // 停止原生 stream（確保相機紅燈燅滅）
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    const video = videoRef.current;
    if (video) {
      video.srcObject = null;
    }
    setCameraActive(false);
    setLastScannedDisplay(null);
    lastScannedRef.current = null;
  }, []);

  // ─── 手動輸入送出 ───
  const handleManualSubmit = () => {
    const val = manualInput.trim();
    if (!val) {
      toast.error("請輸入物流單號");
      return;
    }
    setManualInput("");
    handleScanResult(val);
  };

  // ─── 確認入庫（一般模式）───
  const handleConfirm = (remark: string, photoUrl?: string, boxes?: BoxInfo[]) => {
    if (!lookupResult?.pkg) return;
    scanInMutation.mutate({
      packageId: lookupResult.pkg.id,
      warehouseRemark: remark || undefined,
      photoUrl: photoUrl || undefined,
      boxes: boxes && boxes.length > 0 ? boxes : undefined,
    });
  };

  // ─── 取消確認 ───
  const handleCancel = () => {
    setConfirmOpen(false);
    setLookupTrackingNo(null);
    setLastScannedDisplay(null);
    lastScannedRef.current = null;
    cooldownRef.current = false;
  };

  // ─── 批量模式切換同步 ref ───
  const handleBulkModeChange = (v: boolean) => {
    bulkModeRef.current = v;
    setBulkMode(v);
    if (v) {
      toast.info("批量模式已開啟：掃碼後將自動入庫，不再彈出確認視窗");
      setConfirmOpen(false);
      setLookupTrackingNo(null);
    }
  };

  // 組件卸載時停止相機
  useEffect(() => {
    return () => {
      stopCamera();
      if (bulkResultTimerRef.current) clearTimeout(bulkResultTimerRef.current);
    };
  }, [stopCamera]);

  const { data: historyData, isLoading: historyLoading } = trpc.warehouse.todayHistory.useQuery(
    { page: 1, limit: 30 },
    { refetchInterval: 30000 }
  );

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* 批量模式閃爍提示 */}
      <BulkResultFlash result={bulkResult} />

      {/* 頁面標題 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-primary/10">
            <ScanLine className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">掃碼入庫</h1>
            <p className="text-sm text-muted-foreground">掃描包裹物流條碼，快速完成入庫操作</p>
          </div>
        </div>

        {/* 批量模式切換 */}
        <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-colors ${
          bulkMode ? "bg-amber-50 border-amber-200" : "bg-muted/40 border-border"
        }`}>
          <Zap className={`h-4 w-4 ${bulkMode ? "text-amber-600" : "text-muted-foreground"}`} />
          <span className={`text-sm font-medium ${bulkMode ? "text-amber-700" : "text-muted-foreground"}`}>
            批量模式
          </span>
          <Switch
            checked={bulkMode}
            onCheckedChange={handleBulkModeChange}
          />
        </div>
      </div>

      {/* 批量模式說明 */}
      {bulkMode && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
          <Zap className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <span className="font-medium">批量模式已啟用</span>
            <span className="ml-1">— 掃碼後自動入庫，成功播雙音上升、失敗播低音雙響。如需拍照請關閉批量模式。</span>
          </div>
        </div>
      )}

      {/* 相機掃描區 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Camera className="h-4 w-4" />
            相機掃描
            <Badge variant="outline" className="ml-auto text-xs font-normal gap-1">
              <Volume2 className="h-3 w-3" />
              提示音已啟用
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* 相機畫面 */}
          <div className={`relative w-full aspect-[4/3] bg-black rounded-lg overflow-hidden transition-all duration-150 ${
            scanFlash === "success" ? "ring-4 ring-green-400" :
            scanFlash === "error" ? "ring-4 ring-red-400" : ""
          }`}>
            <video
              ref={videoRef}
              className={`w-full h-full object-cover ${cameraActive ? "block" : "hidden"}`}
              autoPlay
              playsInline
              muted
            />

            {!cameraActive && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/60">
                <CameraOff className="h-12 w-12" />
                <span className="text-sm">相機未啟動</span>
                <span className="text-xs text-white/40">點擊下方「啟動相機」開始掃描</span>
              </div>
            )}

            {/* 掃描框指示線 */}
            {cameraActive && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-3/4 h-1/3 relative">
                  {/* 四角框 */}
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-[3px] border-l-[3px] border-primary rounded-tl-sm" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-[3px] border-r-[3px] border-primary rounded-tr-sm" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-[3px] border-l-[3px] border-primary rounded-bl-sm" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-[3px] border-r-[3px] border-primary rounded-br-sm" />
                  {/* 掃描線動畫 */}
                  <div className="absolute inset-x-0 h-0.5 bg-primary/80 shadow-[0_0_6px_2px_rgba(var(--primary),0.5)] animate-[scanline_2s_ease-in-out_infinite]" />
                </div>
              </div>
            )}

            {/* 批量模式標示 */}
            {cameraActive && bulkMode && (
              <div className="absolute top-3 left-3 bg-amber-500/90 text-white text-xs px-2 py-1 rounded-full flex items-center gap-1">
                <Zap className="h-3 w-3" />
                批量模式
              </div>
            )}

            {/* 掃描成功/失敗覆蓋層 */}
            {scanFlash && (
              <div className={`absolute inset-0 pointer-events-none transition-opacity ${
                scanFlash === "success" ? "bg-green-400/20" : "bg-red-400/20"
              }`} />
            )}

            {/* 最後掃描結果提示 */}
            {lastScannedDisplay && cameraActive && (
              <div className="absolute bottom-3 left-3 right-3 bg-black/70 text-white text-xs px-3 py-2 rounded-lg font-mono truncate">
                已掃描：{lastScannedDisplay}
              </div>
            )}
          </div>

          {/* 使用提示 */}
          {cameraActive && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
              <ScanLine className="h-3.5 w-3.5 shrink-0" />
              <span>將條碼對準畫面中央的掃描框，保持穩定，系統偵測到條碼後會自動處理</span>
            </div>
          )}

          {/* 錯誤提示 */}
          {cameraError && (
            <div className="flex items-start gap-2 p-3 bg-destructive/10 text-destructive rounded-lg text-sm">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}

          {/* 相機控制按鈕 */}
          <div className="flex gap-2">
            {!cameraActive ? (
              <Button onClick={startCamera} className="flex-1 gap-2">
                <Camera className="h-4 w-4" />
                啟動相機
              </Button>
            ) : (
              <Button
                variant="outline"
                onClick={stopCamera}
                className="flex-1 gap-2 text-destructive hover:text-destructive"
              >
                <CameraOff className="h-4 w-4" />
                停止相機
              </Button>
            )}
            <Button
              variant="outline"
              onClick={() => setShowManual(!showManual)}
              className="gap-2"
            >
              <Keyboard className="h-4 w-4" />
              手動輸入
            </Button>
          </div>

          {/* 手動輸入區 */}
          {showManual && (
            <div className="flex gap-2 pt-1">
              <Input
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleManualSubmit()}
                placeholder="輸入物流單號後按 Enter 或點擊查詢"
                className="font-mono"
                autoFocus
              />
              <Button onClick={handleManualSubmit} className="shrink-0">
                查詢
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 今日入庫紀錄 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4" />
              今日入庫紀錄
            </div>
            <div className="flex items-center gap-2">
              {historyData && (
                <Badge variant="secondary" className="text-xs">
                  共 {historyData.total} 筆
                </Badge>
              )}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => utils.warehouse.todayHistory.invalidate()}
                className="h-7 w-7 p-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {/* 今日統計摘要 */}
          {historyData?.todaySummary && historyData.todaySummary.totalPackages > 0 && (
            <div className="flex items-center gap-4 mb-4 p-3 rounded-lg bg-green-50 border border-green-100">
              <div className="flex items-center gap-2 text-green-700">
                <Package className="h-4 w-4" />
                <span className="text-sm font-medium">今日入庫</span>
                <span className="text-lg font-bold font-mono">{historyData.todaySummary.totalPackages}</span>
                <span className="text-sm">件</span>
              </div>
              <div className="w-px h-6 bg-green-200" />
              <div className="flex items-center gap-2 text-green-700">
                <User className="h-4 w-4" />
                <span className="text-sm">涉及會員</span>
                <span className="text-lg font-bold font-mono">{historyData.todaySummary.uniqueMembers}</span>
                <span className="text-sm">人</span>
              </div>
            </div>
          )}
          {historyLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : !historyData?.data?.length ? (
            <div className="flex flex-col items-center justify-center py-8 text-muted-foreground gap-2">
              <Package className="h-8 w-8 opacity-40" />
              <span className="text-sm">今日尚無入庫紀錄</span>
            </div>
          ) : (
            <div className="space-y-2">
              {historyData.data.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors"
                >
                  <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-medium truncate">
                        {item.trackingNumber}
                      </span>
                      <Badge variant="outline" className="text-xs shrink-0">
                        ×{item.quantity}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-muted-foreground truncate">
                        {item.productName}
                      </span>
                      {item.userName && (
                        <span className="text-xs text-muted-foreground shrink-0">
                          · {item.userName}
                          {item.userMemberNo && ` (${item.userMemberNo})`}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {new Date(item.updatedAt).toLocaleTimeString("zh-TW", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 確認入庫 Dialog（一般模式） */}
      {!bulkMode && (
        <ConfirmDialog
          open={confirmOpen}
          pkg={lookupResult?.found ? lookupResult.pkg : null}
          message={lookupResult?.message ?? "查詢中..."}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          isLoading={scanInMutation.isPending || lookupLoading}
        />
      )}
    </div>
  );
}

export default function WarehouseScan() {
  return (
    <AdminDashboardLayout>
      <WarehouseScanContent />
    </AdminDashboardLayout>
  );
}
