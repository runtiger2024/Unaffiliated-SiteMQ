import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
/*
 * WarehouseScan.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端掃碼入庫頁面（V7 - 全螢幕 + barcode-detector WASM）
 *
 * 架構改進：
 * 1. 全螢幕相機覆蓋層（position: fixed; inset: 0）— 類原生 App 體驗
 * 2. 改用 barcode-detector（ZXing-C++ WASM）取代 @zxing/browser
 *    - 直接傳入 HTMLVideoElement，不需要手動 Canvas 操作
 *    - 避免 object-fit:cover 座標偏移問題
 *    - ZXing-C++ 比純 JS 版本快 3-5 倍
 * 3. RAF 持續偵測，每幀呼叫 detector.detect(video)
 * 4. 僅解碼 code_128 / code_39 / ean_13 / ean_8（物流條碼）
 */
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { PackageWarehouseInfo, WarehouseOperationPicker, warehouseOperationPayload } from "@/components/WarehouseOperationPicker";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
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
  Search,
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
  type?: string; // 計價類別（預設 general）
  qty?: number;  // 此規格數量，預設 1，送出時自動展開
}

// ─── 分箱類別選項 ───
const BOX_TYPE_OPTIONS = [
  { value: "general", label: "一般傢俥" },
  { value: "special_a", label: "特殊傢俥A" },
  { value: "special_b", label: "特殊傢俥B" },
  { value: "special_c", label: "特殊傢俥C（電器類）" },
];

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
    warehouseId: number | null;
    warehouse?: import("@shared/warehouse").PublicWarehouse | null;
  } | null;
  message: string;
  onConfirm: (remark: string, photoUrl?: string, boxes?: BoxInfo[], userId?: number, billingCategory?: string) => void;
  onCancel: () => void;
  isLoading: boolean;
  warehouseControls: React.ReactNode;
  warehouseBlock: string | null;
}

function ConfirmDialog({
  open,
  pkg,
  message,
  onConfirm,
  onCancel,
  isLoading,
  warehouseControls,
  warehouseBlock,
}: ConfirmDialogProps) {
  const waCurrent = useWACurrent();
  const [remark, setRemark] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [boxCount, setBoxCount] = useState(1);
  const [boxes, setBoxes] = useState<BoxInfo[]>([{ boxNo: 1 }]);
  // ─── 計價類別 ───
  const [billingCategory, setBillingCategory] = useState<string>("");
  // ─── 會員搜尋 ───
  const [userSearchKeyword, setUserSearchKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [selectedUser, setSelectedUser] = useState<{ id: number; name: string | null; email: string | null; memberNo: string | null } | null>(null);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(userSearchKeyword), 300);
    return () => clearTimeout(t);
  }, [userSearchKeyword]);

  const { data: userSearchResults, isLoading: userSearchLoading } = trpc.warehouse.searchUsers.useQuery(
    { keyword: debouncedKeyword },
    { enabled: debouncedKeyword.length >= 1 }
  );

  const isAlreadyReceived = pkg?.status === "RECEIVED";
  const isInShipment = pkg?.status === "IN_SHIPMENT";
  const canConfirm = !isAlreadyReceived && !isInShipment;

  const uploadPhotoMutation = trpc.warehouse.uploadPhoto.useMutation({
    onSuccess: (data) => { if (!waCurrent()) return;
      setPhotoUrl(data.url);
      setUploadingPhoto(false);
    },
    onError: (err) => { if (!waCurrent()) return;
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
      setUserSearchKeyword("");
      setDebouncedKeyword("");
      setSelectedUser(null);
      setShowUserDropdown(false);
      setBillingCategory("");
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
    if (field === 'type') {
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, type: value } : b));
    } else if (field === 'qty') {
      const num = value === '' ? 1 : Math.max(1, Math.min(500, parseInt(value) || 1));
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, qty: num } : b));
    } else {
      const num = value === '' ? undefined : parseFloat(value);
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, [field]: num } : b));
    }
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

            <PackageWarehouseInfo pkg={pkg} />
            {warehouseControls}
            {warehouseBlock && <p role="alert" className="text-sm text-destructive">{warehouseBlock}</p>}
            {canConfirm && (
              <>
                {/* 更改包裹主人 */}
                <div className="space-y-1.5">
                  <Label className="text-sm font-medium">更改包裹主人（選填）</Label>
                  {selectedUser ? (
                    <div className="flex items-center justify-between p-2.5 rounded-lg border border-green-200 bg-green-50">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center text-green-700 text-xs font-bold">
                          {selectedUser.name?.charAt(0) ?? "?"}
                        </div>
                        <div>
                          <p className="text-sm font-medium text-green-800">{selectedUser.name}</p>
                          <p className="text-xs text-green-600">
                            {selectedUser.memberNo ? `#${selectedUser.memberNo}` : ""}
                            {selectedUser.memberNo && selectedUser.email ? " · " : ""}
                            {selectedUser.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setSelectedUser(null); setUserSearchKeyword(""); }}
                        className="text-green-600 hover:text-green-800 p-1 rounded"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          value={userSearchKeyword}
                          onChange={(e) => { setUserSearchKeyword(e.target.value); setShowUserDropdown(true); }}
                          onFocus={() => setShowUserDropdown(true)}
                          placeholder="輸入姓名、Email 或會員編號搜尋..."
                          className="pl-8 text-sm"
                        />
                        {userSearchLoading && (
                          <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                      </div>
                      {showUserDropdown && userSearchResults && userSearchResults.length > 0 && (
                        <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg overflow-hidden">
                          {userSearchResults.map((u) => (
                            <button
                              key={u.id}
                              type="button"
                              className="w-full text-left px-3 py-2.5 hover:bg-muted flex items-center gap-2.5 border-b border-border last:border-0"
                              onClick={() => {
                                setSelectedUser(u);
                                setShowUserDropdown(false);
                                setUserSearchKeyword("");
                              }}
                            >
                              <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold shrink-0">
                                {u.name?.charAt(0) ?? "?"}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium truncate">{u.name}</p>
                                <p className="text-xs text-muted-foreground truncate">
                                  {u.memberNo ? `#${u.memberNo} · ` : ""}{u.email}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {showUserDropdown && debouncedKeyword.length >= 1 && !userSearchLoading && (!userSearchResults || userSearchResults.length === 0) && (
                        <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-sm px-3 py-2.5 text-sm text-muted-foreground">
                          找不到符合的會員
                        </div>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">不更改則保持原有會員（{pkg.userName}）</p>
                </div>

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
                  {/* 全域計費類別選擇器：選擇後同步所有分箱 type */}
                  <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/40 border">
                    <span className="text-xs text-muted-foreground shrink-0">全部分箱計費類別：</span>
                    <Select
                      value={billingCategory || ""}
                      onValueChange={(v) => {
                        setBillingCategory(v);
                        setBoxes(prev => prev.map(b => ({ ...b, type: v })));
                      }}
                    >
                      <SelectTrigger className="h-7 text-xs flex-1">
                        <SelectValue placeholder="選擇後套用至所有分箱" />
                      </SelectTrigger>
                      <SelectContent>
                        {BOX_TYPE_OPTIONS.map(opt => (
                          <SelectItem key={opt.value} value={opt.value} className="text-xs">{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                        {/* 分箱類別 */}
                        <div className="space-y-1">
                          <Label className="text-xs">分箱類別</Label>
                          <Select
                            value={box.type || "general"}
                            onValueChange={(v) => updateBox(idx, 'type', v)}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {BOX_TYPE_OPTIONS.map(opt => (
                                <SelectItem key={opt.value} value={opt.value} className="text-xs">{opt.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {/* 此規格數量 */}
                        <div className="space-y-1">
                          <Label className="text-xs">此規格數量（筆）
                            {(box.qty ?? 1) > 1 && <span className="ml-1 text-primary text-xs font-medium">→ 自動建立 {box.qty} 筆</span>}
                          </Label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateBox(idx, 'qty', String(Math.max(1, (box.qty ?? 1) - 1)))}
                              className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                            >-</button>
                            <Input
                              type="number" min="1" max="500"
                              value={box.qty ?? 1}
                              onChange={e => updateBox(idx, 'qty', e.target.value)}
                              className="h-7 text-sm text-center w-14"
                            />
                            <button
                              type="button"
                              onClick={() => updateBox(idx, 'qty', String(Math.min(500, (box.qty ?? 1) + 1)))}
                              className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                            >+</button>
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
              onClick={() => onConfirm(remark, photoUrl ?? undefined, boxes.some(b => b.weight || b.length || b.width || b.height) ? boxes : undefined, selectedUser?.id, billingCategory || undefined)}
              disabled={isLoading || uploadingPhoto || !!warehouseBlock}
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

// ─── 未預報包裹入庫 Dialog ───
interface UnregisteredDialogProps {
  open: boolean;
  trackingNumber: string;
  onConfirm: (data: {
    productName: string;
    quantity: number;
    remark: string;
    photoUrl?: string;
    boxes?: BoxInfo[];
    userId?: number;
    billingCategory?: string;
  }) => void;
  onCancel: () => void;
  isLoading: boolean;
  warehouseControls: React.ReactNode;
  warehouseBlock: string | null;
}

function UnregisteredDialog({
  open,
  trackingNumber,
  onConfirm,
  onCancel,
  isLoading,
  warehouseControls,
  warehouseBlock,
}: UnregisteredDialogProps) {
  const waCurrent = useWACurrent();
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [remark, setRemark] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [boxCount, setBoxCount] = useState(1);
  const [boxes, setBoxes] = useState<BoxInfo[]>([{ boxNo: 1 }]);
  const [billingCategory, setBillingCategory] = useState<string>("");

  // ─── 會員搜尋 ───
  const [userSearchKeyword, setUserSearchKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [selectedUser, setSelectedUser] = useState<{ id: number; name: string | null; email: string | null; memberNo: string | null } | null>(null);
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  // debounce 300ms
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(userSearchKeyword), 300);
    return () => clearTimeout(t);
  }, [userSearchKeyword]);

  const { data: userSearchResults, isLoading: userSearchLoading } = trpc.warehouse.searchUsers.useQuery(
    { keyword: debouncedKeyword },
    { enabled: debouncedKeyword.length >= 1 }
  );

  const uploadPhotoMutation = trpc.warehouse.uploadPhoto.useMutation({
    onSuccess: (data) => { if (!waCurrent()) return; setPhotoUrl(data.url); setUploadingPhoto(false); },
    onError: (err) => { if (!waCurrent()) return; toast.error(`照片上傳失敗：${err.message}`); setUploadingPhoto(false); },
  });

  useEffect(() => {
    if (open) {
      setProductName("");
      setQuantity(1);
      setRemark("");
      setPhotoPreview(null);
      setPhotoUrl(null);
      setBoxCount(1);
      setBoxes([{ boxNo: 1 }]);
      setBillingCategory("");
      setUserSearchKeyword("");
      setDebouncedKeyword("");
      setSelectedUser(null);
      setShowUserDropdown(false);
    }
  }, [open]);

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
    if (field === 'type') {
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, type: value } : b));
    } else if (field === 'qty') {
      const num = value === '' ? 1 : Math.max(1, Math.min(500, parseInt(value) || 1));
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, qty: num } : b));
    } else {
      const num = value === '' ? undefined : parseFloat(value);
      setBoxes(prev => prev.map((b, i) => i === idx ? { ...b, [field]: num } : b));
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const base64 = ev.target?.result as string;
      setPhotoPreview(base64);
      setUploadingPhoto(true);
      uploadPhotoMutation.mutate({ base64, mimeType: file.type || "image/jpeg" });
    };
    reader.readAsDataURL(file);
  };

  const hasBoxData = boxes.some(b => b.weight || b.length || b.width || b.height);

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onCancel(); }}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-amber-500" />
            未預報包裹入庫
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* 警示提示 */}
          <div className="flex items-start gap-2 p-3 rounded-lg text-sm bg-amber-50 text-amber-700 border border-amber-200">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">此包裹尚未預報</p>
              <p className="text-xs mt-0.5 font-mono">{trackingNumber}</p>
              <p className="text-xs mt-1 text-amber-600">請填寫包裹資訊後入庫，後續可在包裹管理中补充會員資訊。</p>
            </div>
          </div>

          {warehouseControls}
          {warehouseBlock && <p role="alert" className="text-sm text-destructive">{warehouseBlock}</p>}
          {/* 選擇包裹主人 */}
          <div className="space-y-1.5">
            <Label className="text-sm font-medium">包裹主人（選填）</Label>
            {selectedUser ? (
              <div className="flex items-center justify-between p-2.5 rounded-lg border border-green-200 bg-green-50">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center text-green-700 text-xs font-bold">
                    {selectedUser.name?.charAt(0) ?? "?"}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-green-800">{selectedUser.name}</p>
                    <p className="text-xs text-green-600">
                      {selectedUser.memberNo ? `#${selectedUser.memberNo}` : ""}
                      {selectedUser.memberNo && selectedUser.email ? " · " : ""}
                      {selectedUser.email}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => { setSelectedUser(null); setUserSearchKeyword(""); }}
                  className="text-green-600 hover:text-green-800 p-1 rounded"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="relative">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={userSearchKeyword}
                    onChange={(e) => { setUserSearchKeyword(e.target.value); setShowUserDropdown(true); }}
                    onFocus={() => setShowUserDropdown(true)}
                    placeholder="輸入姓名、Email 或會員編號搜尋..."
                    className="pl-8 text-sm"
                  />
                  {userSearchLoading && (
                    <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                  )}
                </div>
                {showUserDropdown && userSearchResults && userSearchResults.length > 0 && (
                  <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg overflow-hidden">
                    {userSearchResults.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        className="w-full text-left px-3 py-2.5 hover:bg-muted flex items-center gap-2.5 border-b border-border last:border-0"
                        onClick={() => {
                          setSelectedUser(u);
                          setShowUserDropdown(false);
                          setUserSearchKeyword("");
                        }}
                      >
                        <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-bold shrink-0">
                          {u.name?.charAt(0) ?? "?"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{u.name}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {u.memberNo ? `#${u.memberNo} · ` : ""}{u.email}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
                {showUserDropdown && debouncedKeyword.length >= 1 && !userSearchLoading && (!userSearchResults || userSearchResults.length === 0) && (
                  <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-sm px-3 py-2.5 text-sm text-muted-foreground">
                    找不到符合的會員
                  </div>
                )}
              </div>
            )}
            <p className="text-xs text-muted-foreground">不選擇則建立為無主包裹，後續可在包裹管理中補充</p>
          </div>

          {/* 商品名稱 */}
          <div className="space-y-1.5">
            <Label className="text-sm">商品名稱（選填）</Label>
            <Input
              value={productName}
              onChange={(e) => setProductName(e.target.value)}
              placeholder="例如：電子產品、服裝..."
              className="text-sm"
            />
          </div>

          {/* 數量 */}
          <div className="space-y-1.5">
            <Label className="text-sm">數量</Label>
            <Input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(Math.max(1, parseInt(e.target.value) || 1))}
              className="text-sm w-24"
            />
          </div>

          {/* 包裹照片 */}
          <div className="space-y-2">
            <Label className="text-sm">包裹照片（選填）</Label>
            {photoPreview ? (
              <div className="relative">
                <img src={photoPreview} alt="包裹照片" className="w-full rounded-lg object-cover max-h-48" />
                {uploadingPhoto && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40 rounded-lg">
                    <Loader2 className="h-6 w-6 animate-spin text-white" />
                  </div>
                )}
                {!uploadingPhoto && photoUrl && (
                  <div className="absolute top-2 right-2 bg-green-500 text-white text-xs px-2 py-0.5 rounded-full">已上傳</div>
                )}
                <button
                  onClick={() => { setPhotoPreview(null); setPhotoUrl(null); if (photoInputRef.current) photoInputRef.current.value = ""; }}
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
            <input ref={photoInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoChange} />
          </div>

          {/* 分箱資訊 */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-medium">分箱資訊（選填）</Label>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">箱數：</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => handleBoxCountChange(boxCount - 1)} className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted">-</button>
                  <span className="w-6 text-center text-sm font-mono">{boxCount}</span>
                  <button type="button" onClick={() => handleBoxCountChange(boxCount + 1)} className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted">+</button>
                </div>
              </div>
            </div>
            {/* 全域計費類別選擇器：選擇後同步所有分箱 type */}
            <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/40 border">
              <span className="text-xs text-muted-foreground shrink-0">全部分箱計費類別：</span>
              <Select
                value={billingCategory || ""}
                onValueChange={(v) => {
                  setBillingCategory(v);
                  setBoxes(prev => prev.map(b => ({ ...b, type: v })));
                }}
              >
                <SelectTrigger className="h-7 text-xs flex-1">
                  <SelectValue placeholder="選擇後套用至所有分箱" />
                </SelectTrigger>
                <SelectContent>
                  {BOX_TYPE_OPTIONS.map(opt => (
                    <SelectItem key={opt.value} value={opt.value} className="text-xs">{opt.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {boxes.map((box, idx) => (
                <div key={box.boxNo} className="border rounded-lg p-3 bg-muted/20 space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">第 {box.boxNo} 笱</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">重量（kg）</Label>
                      <Input type="number" min="0" step="0.1" placeholder="0.0" value={box.weight ?? ''} onChange={e => updateBox(idx, 'weight', e.target.value)} className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">長（cm）</Label>
                      <Input type="number" min="0" step="1" placeholder="0" value={box.length ?? ''} onChange={e => updateBox(idx, 'length', e.target.value)} className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">寬（cm）</Label>
                      <Input type="number" min="0" step="1" placeholder="0" value={box.width ?? ''} onChange={e => updateBox(idx, 'width', e.target.value)} className="h-8 text-sm" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">高（cm）</Label>
                      <Input type="number" min="0" step="1" placeholder="0" value={box.height ?? ''} onChange={e => updateBox(idx, 'height', e.target.value)} className="h-8 text-sm" />
                    </div>
                  </div>
                  {/* 分箱類別 */}
                  <div className="space-y-1">
                    <Label className="text-xs">分箱類別</Label>
                    <Select
                      value={box.type || "general"}
                      onValueChange={(v) => updateBox(idx, 'type', v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {BOX_TYPE_OPTIONS.map(opt => (
                          <SelectItem key={opt.value} value={opt.value} className="text-xs">{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {/* 此規格數量 */}
                  <div className="space-y-1">
                    <Label className="text-xs">此規格數量（筆）
                      {(box.qty ?? 1) > 1 && <span className="ml-1 text-primary text-xs font-medium">→ 自動建立 {box.qty} 筆</span>}
                    </Label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateBox(idx, 'qty', String(Math.max(1, (box.qty ?? 1) - 1)))}
                        className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                      >-</button>
                      <Input
                        type="number" min="1" max="500"
                        value={box.qty ?? 1}
                        onChange={e => updateBox(idx, 'qty', e.target.value)}
                        className="h-7 text-sm text-center w-14"
                      />
                      <button
                        type="button"
                        onClick={() => updateBox(idx, 'qty', String(Math.min(500, (box.qty ?? 1) + 1)))}
                        className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                      >+</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 倉庫備註 */}
          <div className="space-y-1.5">
            <Label className="text-sm">倉庫備註（選填）</Label>
            <Textarea
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="例如：外箱輕微破損..."
              className="resize-none h-16 text-sm"
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onCancel} disabled={isLoading}>取消</Button>
          <Button
            onClick={() => onConfirm({
              productName: productName.trim() || "未知商品",
              quantity,
              remark,
              photoUrl: photoUrl ?? undefined,
              boxes: hasBoxData ? boxes : undefined,
              userId: selectedUser?.id ?? undefined,
              billingCategory: billingCategory || undefined,
            })}
            disabled={isLoading || uploadingPhoto || !!warehouseBlock}
            className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            建立並入庫
          </Button>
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
export function WarehouseScanContent() {
  const waCurrent = useWACurrent();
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
  // 未預報包裹 Dialog 狀態
  const [unregisteredOpen, setUnregisteredOpen] = useState(false);

  // tRPC
  // ✅ 修復：enabled 改用 bulkMode state（ref 不觸發重新 render，useQuery 的 enabled 不會更新）
  const { data: lookupResult, isLoading: lookupLoading } = trpc.warehouse.scanLookup.useQuery(
    { trackingNo: lookupTrackingNo ?? "" },
    { enabled: !!lookupTrackingNo && !bulkMode, retry: 1 }
  );

  const utils = trpc.useUtils();
  const warehouseQuery = trpc.warehouse.selectableWarehouses.useQuery();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(null);
  const warehouseRows = warehouseQuery.data ?? [];
  const warehouseReady = !!warehouseQuery.data && !warehouseQuery.isLoading && !warehouseQuery.error;
  const warehousePayload = <T extends object>(payload: T, pkg?: { warehouseId: number | null }) =>
    warehouseOperationPayload(payload, warehouseRows, selectedWarehouseId, pkg ? [pkg] : undefined, warehouseReady);
  const warehouseBlock = (pkg?: { warehouseId: number | null }): string | null => {
    try { warehousePayload({}, pkg); return null; }
    catch (error) { return error instanceof Error ? error.message : "請確認實際作業倉庫"; }
  };
  const warehouseControls = (id: string) => <WarehouseOperationPicker id={id} warehouses={warehouseRows} value={selectedWarehouseId} onChange={setSelectedWarehouseId} loading={warehouseQuery.isLoading} error={!!warehouseQuery.error} disabled={scanInMutation.isPending || createAndScanInMutation.isPending} />;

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
    onSuccess: (data) => { if (!waCurrent()) return;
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
    onError: (err) => { if (!waCurrent()) return;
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

  // ─── createAndScanIn mutation（未預報包裹）───
  const createAndScanInMutation = trpc.warehouse.createAndScanIn.useMutation({
    onSuccess: (data) => { if (!waCurrent()) return;
      playBeep("success");
      triggerFlash("success");
      toast.success(data.message);
      setUnregisteredOpen(false);
      setLookupTrackingNo(null);
      setLastScannedDisplay(null);
      lastScannedRef.current = null;
      utils.warehouse.todayHistory.invalidate();
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 1500);
    },
    onError: (err) => { if (!waCurrent()) return;
      playBeep("error");
      triggerFlash("error");
      toast.error(err.message);
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 2000);
    },
  });

  // ─── 監聴 lookupResult：未預報時自動切換到未預報 Dialog ───
  useEffect(() => {
    if (!lookupTrackingNo || lookupLoading || bulkMode) return;
    if (lookupResult && !lookupResult.found) {
      // 未預報包裹：關閉一般確認 Dialog，開啟未預報 Dialog
      setConfirmOpen(false);
      setUnregisteredOpen(true);
    }
  }, [lookupResult, lookupLoading, lookupTrackingNo, bulkMode]);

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
      scanInMutation.mutate(warehouseOperationPayload({ packageId: result.pkg.id }, warehouseRows, selectedWarehouseId, [result.pkg], warehouseReady));
    } catch (err: any) {
      playBeep("error");
      triggerFlash("error");
      showBulkResult(false, err?.message ?? "查詢失敗");
      cooldownRef.current = true;
      setTimeout(() => { cooldownRef.current = false; }, 2000);
    }
  }, [utils, scanInMutation, showBulkResult, triggerFlash, warehouseRows, selectedWarehouseId, warehouseReady]);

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

  // ─── RAF ref（全螢幕掃描用）───
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef<any>(null);
  // 全螢幕相機覆蓋層的 video ref
  const fullscreenVideoRef = useRef<HTMLVideoElement>(null);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  // 儲存待連接的 stream（全螢幕覆蓋層打開後由 useEffect 連接）
  const pendingStreamRef = useRef<MediaStream | null>(null);

  // ─── 全螢幕覆蓋層打開後，自動連接 stream 並啟動解碼 ───
  useEffect(() => {
    if (!fullscreenOpen) return;
    const video = fullscreenVideoRef.current;
    const stream = pendingStreamRef.current;
    const detector = detectorRef.current;
    if (!video || !stream || !detector) return;

    // 連接 stream
    video.srcObject = stream;
    video.play().catch(() => {});

    // 啟動 RAF 持續偵測
    const tick = async () => {
      if (!scanningRef.current) return;
      const vid = fullscreenVideoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth === 0) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      try {
        const barcodes = await detector.detect(vid);
        if (barcodes.length > 0 && !cooldownRef.current) {
          const text = barcodes[0].rawValue.trim();
          if (text && text !== lastScannedRef.current) {
            cooldownRef.current = true;
            setTimeout(() => { cooldownRef.current = false; }, 1500);
            handleScanResult(text);
          }
        }
      } catch {
        // 偵測失敗靜默忽略
      }
      if (scanningRef.current) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [fullscreenOpen, handleScanResult]);

  // ─── 啟動全螢幕相機掃描（V7：barcode-detector WASM + 全螢幕覆蓋層）───
  const startCamera = useCallback(async () => {
    setCameraError(null);
    lastScannedRef.current = null;
    setLastScannedDisplay(null);
    cooldownRef.current = false;

    try {
      getAudioCtx();

      // 第一步：動態 import barcode-detector（ZXing-C++ WASM）
      const { BarcodeDetector } = await import("barcode-detector/ponyfill");

      // 第二步：建立 detector（只偵測物流條碼格式）
      const detector = new BarcodeDetector({
        formats: ["code_128", "code_39", "ean_13", "ean_8"],
      });
      detectorRef.current = detector;

      // 第三步：取得後置相機 stream（高解析度）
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
      pendingStreamRef.current = stream; // 儲存待連接的 stream

      // 第四步：開啟全螢幕覆蓋層
      // useEffect 監論 fullscreenOpen 變化後自動連接 stream 並啟動解碼
      scanningRef.current = true;
      setCameraActive(true);
      setFullscreenOpen(true);

    } catch (err: any) {
      scanningRef.current = false;
      setCameraActive(false);
      setFullscreenOpen(false);
      pendingStreamRef.current = null;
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
    // 停止 RAF
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    detectorRef.current = null;
    // 停止 zxing 控制器（舊版相容）
    if (controlsRef.current) {
      try { controlsRef.current.stop(); } catch {}
      controlsRef.current = null;
    }
    // 停止原生 stream（確保相機紅燈熄滅）
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    const video = fullscreenVideoRef.current;
    if (video) {
      video.srcObject = null;
    }
    const video2 = videoRef.current;
    if (video2) {
      video2.srcObject = null;
    }
    setCameraActive(false);
    setFullscreenOpen(false);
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

  // ─── 展開分箱（依 qty 複製相同規格）───
  const expandBoxes = (boxes?: BoxInfo[]): BoxInfo[] | undefined => {
    if (!boxes || boxes.length === 0) return undefined;
    const expanded: BoxInfo[] = [];
    let boxNo = 1;
    for (const box of boxes) {
      const count = Math.max(1, Math.min(500, box.qty ?? 1));
      for (let i = 0; i < count; i++) {
        expanded.push({ ...box, boxNo: boxNo++, qty: undefined });
      }
    }
    return expanded.length > 0 ? expanded : undefined;
  };

  // ─── 確認入庫（一般模式）───
  const handleConfirm = (remark: string, photoUrl?: string, boxes?: BoxInfo[], userId?: number, billingCategory?: string) => {
    if (!lookupResult?.pkg) return;
    try { scanInMutation.mutate(warehousePayload({
      packageId: lookupResult.pkg.id,
      warehouseRemark: remark || undefined,
      photoUrl: photoUrl || undefined,
      boxes: expandBoxes(boxes),
      userId: userId || undefined,
      billingCategory: billingCategory || undefined,
    }, lookupResult.pkg)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "請確認實際作業倉庫"); }
  };

  // ─── 取消確認 ───
  const handleCancel = () => {
    setConfirmOpen(false);
    setLookupTrackingNo(null);
    setLastScannedDisplay(null);
    lastScannedRef.current = null;
    cooldownRef.current = false;
  };

  // ─── 未預報包裹入庫確認 ───
  const handleUnregisteredConfirm = (data: {
    productName: string;
    quantity: number;
    remark: string;
    photoUrl?: string;
    boxes?: BoxInfo[];
    userId?: number;
    billingCategory?: string;
  }) => {
    if (!lookupTrackingNo) return;
    try { createAndScanInMutation.mutate(warehousePayload({
      trackingNumber: lookupTrackingNo,
      productName: data.productName,
      quantity: data.quantity,
      warehouseRemark: data.remark || undefined,
      photoUrl: data.photoUrl || undefined,
      userId: data.userId ?? undefined,
      boxes: expandBoxes(data.boxes),
      billingCategory: data.billingCategory || undefined,
    })); }
    catch (error) { toast.error(error instanceof Error ? error.message : "請確認實際作業倉庫"); }
  };

  // ─── 未預報包裹取消 ───
  const handleUnregisteredCancel = () => {
    setUnregisteredOpen(false);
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

      {lookupResult?.found && lookupResult.pkg && warehouseBlock(lookupResult.pkg) && <WarehouseExceptionPanel packageId={lookupResult.pkg.id} observedWarehouseId={selectedWarehouseId}/>}
      {/* 頁面標題 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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

      {warehouseControls("scan-operation-warehouse")}
      {warehouseQuery.error && <Button variant="outline" onClick={() => void warehouseQuery.refetch()}>重新讀取倉庫</Button>}
      <p className="text-sm leading-6 text-muted-foreground">legacy 包裹多倉入庫前須先確認倉庫。<a href="/admin/warehouses" className="text-primary underline">前往管理員 legacy 指派入口</a></p>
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

      {/* ── 全螢幕相機覆蓋層 ── */}
      {fullscreenOpen && (
        <div
          className="fixed inset-0 z-50 bg-black flex flex-col"
          style={{ touchAction: "none" }}
        >
          {/* 視頻全螢幕填滿 */}
          <video
            ref={fullscreenVideoRef}
            className="absolute inset-0 w-full h-full object-cover"
            autoPlay
            playsInline
            muted
          />

          {/* 半透明遮罩 + 掃描框 */}
          <div className="absolute inset-0 pointer-events-none">
            {/* 上方遮罩 */}
            <div className="absolute top-0 left-0 right-0 bg-black/50" style={{ height: '30%' }} />
            {/* 下方遮罩 */}
            <div className="absolute bottom-0 left-0 right-0 bg-black/50" style={{ height: '35%' }} />
            {/* 左側遮罩 */}
            <div className="absolute left-0 bg-black/50" style={{ top: '30%', height: '35%', width: '8%' }} />
            {/* 右側遮罩 */}
            <div className="absolute right-0 bg-black/50" style={{ top: '30%', height: '35%', width: '8%' }} />

            {/* 掃描框四角 */}
            <div className="absolute" style={{ top: '30%', left: '8%', width: '92%', height: '35%' }}>
              <div className="absolute top-0 left-0 w-8 h-8 border-t-[3px] border-l-[3px] border-white rounded-tl" />
              <div className="absolute top-0 right-0 w-8 h-8 border-t-[3px] border-r-[3px] border-white rounded-tr" />
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-[3px] border-l-[3px] border-white rounded-bl" />
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-[3px] border-r-[3px] border-white rounded-br" />
              {/* 掃描線 */}
              <div className="absolute inset-x-0 h-0.5 bg-green-400 shadow-[0_0_8px_3px_rgba(74,222,128,0.6)] animate-[scanline_2s_ease-in-out_infinite]" />
            </div>
          </div>

          {/* 頂部工具列 */}
          <div className="absolute top-0 left-0 right-0 flex items-center justify-between px-4 pt-safe-top pb-3 bg-gradient-to-b from-black/70 to-transparent">
            <div className="flex items-center gap-2">
              <ScanLine className="h-5 w-5 text-white" />
              <span className="text-white font-medium text-sm">掃碼入庫 · {warehouseRows.find(row => row.id === (selectedWarehouseId ?? (warehouseRows.length === 1 ? warehouseRows[0].id : null)))?.name ?? "未選倉"}</span>
              {bulkMode && (
                <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Zap className="h-3 w-3" />
                  批量
                </span>
              )}
            </div>
            <button
              onClick={stopCamera}
              className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-white hover:bg-white/30 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 掃描框說明文字 */}
          <div className="absolute left-0 right-0 text-center" style={{ top: 'calc(30% + 35% + 12px)' }}>
            <span className="text-white/80 text-sm">將條碼條紋對準框內，保持穩定</span>
          </div>

          {/* 掃描成功/失敗閃爍 */}
          {scanFlash && (
            <div className={`absolute inset-0 pointer-events-none ${
              scanFlash === "success" ? "bg-green-400/25" : "bg-red-400/25"
            }`} />
          )}

          {/* 最後掃描結果 */}
          {lastScannedDisplay && (
            <div className="absolute bottom-24 left-4 right-4 bg-black/80 text-white text-sm px-4 py-2.5 rounded-xl font-mono text-center">
              ✓ {lastScannedDisplay}
            </div>
          )}

          {/* 底部：手動輸入 */}
          <div className="absolute bottom-0 left-0 right-0 px-4 pb-safe-bottom pb-6 bg-gradient-to-t from-black/80 to-transparent pt-8">
            <button
              onClick={() => {
                stopCamera();
                setShowManual(true);
              }}
              className="w-full py-3 rounded-xl bg-white/15 text-white text-sm font-medium flex items-center justify-center gap-2 hover:bg-white/25 transition-colors"
            >
              <Keyboard className="h-4 w-4" />
              改用手動輸入
            </button>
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
          {/* 相機狀態提示 */}
          <div className="flex flex-col items-center justify-center gap-4 py-6 text-center">
            {cameraActive ? (
              <>
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                  <ScanLine className="h-8 w-8 text-green-600 animate-pulse" />
                </div>
                <div>
                  <p className="font-medium text-green-700">相機掃描中</p>
                  <p className="text-sm text-muted-foreground mt-1">全螢幕掃描視窗已開啟</p>
                </div>
                {lastScannedDisplay && (
                  <div className="bg-muted/50 rounded-lg px-4 py-2 font-mono text-sm">
                    最後掃描：{lastScannedDisplay}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center">
                  <Camera className="h-8 w-8 text-muted-foreground" />
                </div>
                <div>
                  <p className="font-medium">點擊下方按鈕開始掃描</p>
                  <p className="text-sm text-muted-foreground mt-1">將開啟全螢幕相機，對準條碼即可自動識別</p>
                </div>
              </>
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
              <Button onClick={startCamera} className="flex-1 gap-2 h-12 text-base">
                <Camera className="h-5 w-5" />
                開啟相機掃描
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
          warehouseControls={warehouseControls("scan-confirm-warehouse")}
          warehouseBlock={lookupResult?.pkg ? warehouseBlock(lookupResult.pkg) : "請先完成包裹查詢"}
        />
      )}

      {/* 未預報包裹入庫 Dialog */}
      {!bulkMode && (
        <UnregisteredDialog
          open={unregisteredOpen}
          trackingNumber={lookupTrackingNo ?? ""}
          onConfirm={handleUnregisteredConfirm}
          onCancel={handleUnregisteredCancel}
          isLoading={createAndScanInMutation.isPending}
          warehouseControls={warehouseControls("scan-create-warehouse")}
          warehouseBlock={warehouseBlock()}
        />
      )}

      {/* 隱藏的 video ref（保留相容性）*/}
      <video ref={videoRef} className="hidden" autoPlay playsInline muted />
    </div>
  );
}

export default function WarehouseScan() {
  return (
    <AdminDashboardLayout>
      <WarehouseExceptionPanel/>
      <WAPageScope><WarehouseScanContent /></WAPageScope>
    </AdminDashboardLayout>
  );
}
