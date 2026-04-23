/**
 * WarehouseScan.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端掃碼入庫頁面（V2）
 * - 使用 @zxing/browser 透過手機相機即時掃描 Code128 / QR Code
 * - 批量掃碼模式：掃碼後直接入庫，不彈 Dialog，播放提示音
 * - 一般模式：掃碼後顯示確認 Dialog，支援拍照上傳包裹照片
 * - 支援手動輸入物流單號（相機不可用時的備用方案）
 * - 顯示今日入庫紀錄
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
import { BrowserMultiFormatReader } from "@zxing/browser";
import { NotFoundException } from "@zxing/library";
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

// ─── Web Audio API 提示音 ───
function playBeep(type: "success" | "error") {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    if (type === "success") {
      // 高音短 beep（入庫成功）
      oscillator.frequency.setValueAtTime(880, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.3);
    } else {
      // 低音雙 beep（失敗/警告）
      oscillator.frequency.setValueAtTime(220, ctx.currentTime);
      gainNode.gain.setValueAtTime(0.3, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);
      oscillator.start(ctx.currentTime);
      oscillator.stop(ctx.currentTime + 0.15);

      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.frequency.setValueAtTime(220, ctx.currentTime + 0.2);
      gain2.gain.setValueAtTime(0.3, ctx.currentTime + 0.2);
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc2.start(ctx.currentTime + 0.2);
      osc2.stop(ctx.currentTime + 0.35);
    }
  } catch {
    // 瀏覽器不支援 Web Audio API 時靜默失敗
  }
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
  onConfirm: (remark: string, photoUrl?: string) => void;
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
    }
  }, [open, pkg?.warehouseRemark]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // 預覽
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = ev.target?.result as string;
      setPhotoPreview(base64);
      // 上傳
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

        {pkg ? (
          <div className="space-y-4">
            {/* 訊息提示 */}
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

            {/* 包裹資訊 */}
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
                {/* 拍攝包裹照片 */}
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

                {/* 倉庫備註 */}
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
              onClick={() => onConfirm(remark, photoUrl ?? undefined)}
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
    <div className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all ${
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
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const scanningRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(false); // 防止重複掃描

  // 批量模式
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ success: boolean; message: string } | null>(null);
  const bulkResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 確認 Dialog 狀態
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lookupTrackingNo, setLookupTrackingNo] = useState<string | null>(null);

  // tRPC queries / mutations
  const { data: lookupResult, isLoading: lookupLoading } = trpc.warehouse.scanLookup.useQuery(
    { trackingNo: lookupTrackingNo ?? "" },
    { enabled: !!lookupTrackingNo && !bulkMode, retry: 1 }
  );

  const utils = trpc.useUtils();

  const scanInMutation = trpc.warehouse.scanIn.useMutation({
    onSuccess: (data) => {
      playBeep("success");
      if (bulkMode) {
        showBulkResult(true, data.message);
      } else {
        toast.success(data.message);
        setConfirmOpen(false);
        setLookupTrackingNo(null);
        setLastScanned(null);
      }
      utils.warehouse.todayHistory.invalidate();
      setCooldown(true);
      setTimeout(() => setCooldown(false), 1500);
    },
    onError: (err) => {
      playBeep("error");
      if (bulkMode) {
        showBulkResult(false, err.message);
      } else {
        toast.error(err.message);
      }
      setCooldown(true);
      setTimeout(() => setCooldown(false), 2000);
    },
  });

  // 批量模式專用：直接查詢並入庫（不開 Dialog）
  const bulkScanInMutation = trpc.warehouse.scanLookup.useQuery(
    { trackingNo: lookupTrackingNo ?? "" },
    { enabled: !!lookupTrackingNo && bulkMode, retry: 1 }
  );

  const { data: historyData, isLoading: historyLoading } = trpc.warehouse.todayHistory.useQuery(
    { page: 1, limit: 30 },
    { refetchInterval: 30000 }
  );

  // ─── 批量結果閃爍 ───
  const showBulkResult = useCallback((success: boolean, message: string) => {
    if (bulkResultTimerRef.current) clearTimeout(bulkResultTimerRef.current);
    setBulkResult({ success, message });
    bulkResultTimerRef.current = setTimeout(() => setBulkResult(null), 2500);
  }, []);

  // ─── 批量模式：查到包裹後自動入庫 ───
  useEffect(() => {
    if (!bulkMode || !bulkScanInMutation.data || !lookupTrackingNo) return;
    const result = bulkScanInMutation.data;
    if (!result.found || !result.pkg) {
      playBeep("error");
      showBulkResult(false, result.message);
      setLookupTrackingNo(null);
      setLastScanned(null);
      setCooldown(true);
      setTimeout(() => setCooldown(false), 2000);
      return;
    }
    // 自動執行入庫
    scanInMutation.mutate({ packageId: result.pkg.id });
    setLookupTrackingNo(null);
  }, [bulkScanInMutation.data, bulkMode, lookupTrackingNo]);

  // ─── 啟動相機掃描 ───
  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      const reader = new BrowserMultiFormatReader();
      readerRef.current = reader;

      const devices = await BrowserMultiFormatReader.listVideoInputDevices();
      if (devices.length === 0) {
        setCameraError("找不到相機裝置，請確認瀏覽器已授予相機權限");
        return;
      }

      // 優先選擇後置相機（手機）
      const backCamera = devices.find(
        (d) =>
          d.label.toLowerCase().includes("back") ||
          d.label.toLowerCase().includes("environment") ||
          d.label.includes("後置")
      );
      const deviceId = backCamera?.deviceId ?? devices[devices.length - 1].deviceId;

      scanningRef.current = true;
      setCameraActive(true);

      const controls = await reader.decodeFromVideoDevice(
        deviceId,
        videoRef.current!,
        (result, err) => {
          if (!scanningRef.current) return;
          if (result && !cooldown) {
            const text = result.getText().trim();
            if (text && text !== lastScanned) {
              setLastScanned(text);
              handleScanResult(text);
            }
          }
          if (err && !(err instanceof NotFoundException)) {
            // 忽略 NotFoundException（表示當前幀沒有條碼，正常情況）
          }
        }
      );
      controlsRef.current = controls;
    } catch (err: any) {
      setCameraError(
        err?.message?.includes("Permission")
          ? "相機權限被拒絕，請在瀏覽器設定中允許相機存取"
          : `相機啟動失敗：${err?.message ?? "未知錯誤"}`
      );
      setCameraActive(false);
    }
  }, [cooldown, lastScanned]);

  // ─── 停止相機 ───
  const stopCamera = useCallback(() => {
    scanningRef.current = false;
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {}
      controlsRef.current = null;
    }
    readerRef.current = null;
    setCameraActive(false);
    setLastScanned(null);
  }, []);

  // ─── 處理掃碼結果 ───
  const handleScanResult = useCallback((trackingNo: string) => {
    if (!trackingNo) return;
    setLookupTrackingNo(trackingNo);
    if (!bulkMode) {
      setConfirmOpen(true);
    }
    // 批量模式下不開 Dialog，由 useEffect 監聽 bulkScanInMutation.data 自動入庫
  }, [bulkMode]);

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
  const handleConfirm = (remark: string, photoUrl?: string) => {
    if (!lookupResult?.pkg) return;
    scanInMutation.mutate({
      packageId: lookupResult.pkg.id,
      warehouseRemark: remark || undefined,
      photoUrl: photoUrl || undefined,
    });
  };

  // ─── 取消確認 ───
  const handleCancel = () => {
    setConfirmOpen(false);
    setLookupTrackingNo(null);
    setLastScanned(null);
    setCooldown(false);
  };

  // 組件卸載時停止相機
  useEffect(() => {
    return () => {
      stopCamera();
      if (bulkResultTimerRef.current) clearTimeout(bulkResultTimerRef.current);
    };
  }, [stopCamera]);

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
            onCheckedChange={(v) => {
              setBulkMode(v);
              if (v) {
                toast.info("批量模式已開啟：掃碼後將自動入庫，不再彈出確認視窗");
                setConfirmOpen(false);
              }
            }}
          />
        </div>
      </div>

      {/* 批量模式說明 */}
      {bulkMode && (
        <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
          <Zap className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <span className="font-medium">批量模式已啟用</span>
            <span className="ml-1">— 掃碼後自動入庫，成功播高音、失敗播低音雙響。如需拍照請關閉批量模式。</span>
          </div>
        </div>
      )}

      {/* 相機掃描區 */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Camera className="h-4 w-4" />
            相機掃描
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* 相機畫面 */}
          <div className="relative w-full aspect-[4/3] bg-black rounded-lg overflow-hidden">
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
              </div>
            )}
            {/* 掃描框指示線 */}
            {cameraActive && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-3/4 h-1/3 border-2 border-primary/70 rounded-lg relative">
                  <div className="absolute inset-0 border-[3px] border-transparent">
                    <div className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-primary rounded-tl" />
                    <div className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-primary rounded-tr" />
                    <div className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-primary rounded-bl" />
                    <div className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-primary rounded-br" />
                  </div>
                  <div className="absolute inset-x-0 top-0 h-0.5 bg-primary/80 animate-[scan_2s_ease-in-out_infinite]" />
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
            {/* 最後掃描結果提示 */}
            {lastScanned && cameraActive && (
              <div className="absolute bottom-3 left-3 right-3 bg-black/70 text-white text-xs px-3 py-2 rounded-lg font-mono truncate">
                已掃描：{lastScanned}
              </div>
            )}
          </div>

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
          message={lookupResult?.message ?? ""}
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
