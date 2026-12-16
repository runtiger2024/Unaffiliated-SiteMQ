import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import {
  WarehouseIntakeRecord,
  intakeDraftChanged,
} from "@/components/admin/workspace-8-intake";
import { UiText } from "@/components/UiText";
import "./warehouse-intake-mobile.css";
import { FeatureEmpty } from "@/components/brand/FeatureArtwork";
import { useAuth } from "@/_core/hooks/useAuth";
import {
  singleCameraTracking,
  warehouseStatusLabel,
  warehouseUiMessage,
  intakeBoxesMessage,
  intakeBoxesHaveChanges,
  expandIntakeBoxes,
} from "@/lib/warehouseUi";
import { useWACurrent } from "./v402WA/core";
import { WAPageScope } from "./v402WA/PageScope";
import { WarehouseExceptionPanel } from "@/components/WarehouseExceptionPanel";
import {
  WarehousePhotoScan,
  type WarehousePhotoScanHandle,
} from "@/components/warehousePhotoScan/WarehousePhotoScan";
import { shelfLocationPayload } from "@/components/warehousePhotoScan/controller";
import { WarehouseOverview } from "@/components/warehouseOverview/WarehouseOverview";
import {
  IntakeFeedback,
  confirmsIntake,
  intakeSavedMessage,
  type IntakeFeedbackState,
  type IntakeAck,
} from "@/components/warehousePhotoScan/IntakeFeedback";
/*
 * WarehouseScan.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端到貨入庫頁面（V7 - 全螢幕 + barcode-detector WASM）
 *
 * 架構說明：
 * 1. 全螢幕相機覆蓋層（position: fixed; inset: 0）— 類原生 App 體驗
 * 2. 使用 barcode-detector（ZXing-C++ WASM）進行物流條碼辨識
 *    - 直接傳入 HTMLVideoElement，不需要手動 Canvas 操作
 *    - 避免 object-fit:cover 座標偏移問題
 *    - ZXing-C++ 比純 JS 版本快 3-5 倍
 * 3. RAF 持續偵測，每幀呼叫 detector.detect(video)
 * 4. 僅解碼 code_128 / code_39 / ean_13 / ean_8（物流條碼）
 */
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import {
  PackageWarehouseInfo,
  WarehouseOperationPicker,
  warehouseOperationPayload,
} from "@/components/WarehouseOperationPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  ARRIVED: { label: "已入庫", color: "bg-green-100 text-green-700" },
  IN_SHIPMENT: {
    label: "已加入集運單",
    color: "bg-purple-100 text-purple-700",
  },
  PENDING: { label: "待處理", color: "bg-gray-100 text-gray-600" },
  PENDING_INFO: { label: "待補充資訊", color: "bg-amber-100 text-amber-700" },
  PENDING_REVIEW: { label: "待審核", color: "bg-orange-100 text-orange-700" },
};

// ─── Web Audio API 提示音（預先建立 AudioContext 避免延遲）───
let audioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  try {
    if (!audioCtx || audioCtx.state === "closed") {
      audioCtx = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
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
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + i * 0.12 + 0.2
        );
        osc.start(ctx.currentTime + i * 0.12);
        osc.stop(ctx.currentTime + i * 0.12 + 0.2);
      });
    } else if (type === "error") {
      // 低音雙響（失敗）
      [0, 0.22].forEach(offset => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.type = "square";
        osc.frequency.setValueAtTime(200, ctx.currentTime + offset);
        gain.gain.setValueAtTime(0.25, ctx.currentTime + offset);
        gain.gain.exponentialRampToValueAtTime(
          0.001,
          ctx.currentTime + offset + 0.18
        );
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
  qty?: number; // 此規格數量，預設 1，送出時自動展開
}

// ─── 分箱類別選項 ───
const BOX_TYPE_OPTIONS = [
  { value: "general", label: "一般家具" },
  { value: "special_a", label: "特殊家具A" },
  { value: "special_b", label: "特殊家具B" },
  { value: "special_c", label: "特殊家具C（電器類）" },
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
    userId: number;
    shipmentId?: number | null;
    warehouseRemark: string;
    shelfLocation?: string | null;
    warehouseId: number | null;
    warehouse?: import("@shared/warehouse").PublicWarehouse | null;
  } | null;
  message: string;
  onConfirm: (
    remark: string,
    photoUrl?: string,
    boxes?: BoxInfo[],
    userId?: number,
    billingCategory?: string,
    ownerChangeReason?: string,
    shelfLocation?: string
  ) => void;
  onCancel: () => void;
  isLoading: boolean;
  warehouseControls: React.ReactNode;
  warehouseBlock: string | null;
  feedbackState?: IntakeFeedbackState | null;
}

export function ConfirmIntakeRecord({
  open,
  pkg,
  message,
  onConfirm,
  onCancel,
  isLoading,
  warehouseControls,
  warehouseBlock,
  feedbackState,
}: ConfirmDialogProps) {
  const waCurrent = useWACurrent();
  const [remark, setRemark] = useState("");
  const [shelfLocation, setShelfLocation] = useState("");
  const [ownerChangeReason, setOwnerChangeReason] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const auth = useAuth();
  const canCorrect =
    auth.user?.role === "admin" ||
    !!auth.user?.permissions?.includes("super_admin");
  const [boxCount, setBoxCount] = useState(1);
  const [boxes, setBoxes] = useState<BoxInfo[]>([{ boxNo: 1 }]);
  // ─── 計價類別 ───
  const [billingCategory, setBillingCategory] = useState<string>("");
  // ─── 會員搜尋 ───
  const [userSearchKeyword, setUserSearchKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [selectedUser, setSelectedUser] = useState<{
    id: number;
    name: string | null;
    email: string | null;
    memberNo: string | null;
  } | null>(null);
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(userSearchKeyword), 300);
    return () => clearTimeout(t);
  }, [userSearchKeyword]);

  const { data: userSearchResults, isLoading: userSearchLoading } =
    trpc.warehouse.searchUsers.useQuery(
      { keyword: debouncedKeyword },
      { enabled: open && canCorrect && debouncedKeyword.trim().length >= 1 }
    );

  const isAlreadyReceived =
    pkg?.status === "RECEIVED" || pkg?.status === "ARRIVED";
  const isInShipment = pkg?.status === "IN_SHIPMENT";
  const canConfirm =
    !!pkg &&
    pkg.userId > 0 &&
    !pkg.shipmentId &&
    !isAlreadyReceived &&
    !isInShipment &&
    ["IN_TRANSIT", "PENDING"].includes(pkg.status);

  const uploadPhotoMutation = trpc.warehouse.uploadPhoto.useMutation({
    onSuccess: data => {
      if (!waCurrent()) return;
      setPhotoUrl(data.url);
      setUploadingPhoto(false);
    },
    onError: err => {
      if (!waCurrent()) return;
      toast.error(warehouseUiMessage(err, "照片上傳失敗，未確認保存。"));
      setUploadingPhoto(false);
    },
  });

  useEffect(() => {
    if (open) {
      setRemark(pkg?.warehouseRemark ?? "");
      setShelfLocation(pkg?.shelfLocation ?? "");
      setOwnerChangeReason("");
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
  }, [open, pkg?.id]);

  const handleBoxCountChange = (count: number) => {
    const newCount = Math.max(1, Math.min(20, count));
    setBoxCount(newCount);
    setBoxes(prev => {
      const updated = [...prev];
      while (updated.length < newCount)
        updated.push({ boxNo: updated.length + 1 });
      return updated.slice(0, newCount);
    });
  };

  const updateBox = (
    idx: number,
    field: keyof Omit<BoxInfo, "boxNo">,
    value: string
  ) => {
    if (field === "type") {
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, type: value } : b))
      );
    } else if (field === "qty") {
      const num =
        value === "" ? 1 : Math.max(1, Math.min(200, parseInt(value) || 1));
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, qty: num } : b))
      );
    } else {
      const num = value === "" ? undefined : parseFloat(value);
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, [field]: num } : b))
      );
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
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

  const boxesBlock = intakeBoxesMessage(boxes);
  const statusInfo = pkg
    ? (STATUS_LABELS[pkg.status] ?? {
        label: warehouseStatusLabel(pkg.status),
        color: "bg-gray-100 text-gray-600",
      })
    : null;

  const dirty = intakeDraftChanged(
    {
      remark,
      shelf: shelfLocation,
      photo: photoPreview,
      member: selectedUser,
      memberSearch: userSearchKeyword,
      ownerReason: ownerChangeReason,
      billingCategory,
      boxesChanged: intakeBoxesHaveChanges(boxes) || boxCount !== 1,
    },
    { remark: pkg?.warehouseRemark, shelf: pkg?.shelfLocation }
  );
  if (!open) return null;
  return (
    <WarehouseIntakeRecord
      key={pkg?.id ?? "lookup"}
      title="本件到貨入庫"
      summary={
        pkg
          ? `${pkg.trackingNumber} · ${selectedUser?.name ?? pkg.userName}（${selectedUser?.memberNo ?? pkg.userMemberNo ?? "會員編號未提供"}） · ${statusInfo?.label}`
          : "查詢包裹中"
      }
      dirty={dirty}
      blocked={isLoading || uploadingPhoto}
      onBack={onCancel}
      verify={
        pkg ? (
          <div className="space-y-4">
            {" "}
            <div
              className={`flex items-start gap-2 p-3 rounded-lg text-sm ${
                isAlreadyReceived || isInShipment
                  ? "bg-amber-50 text-amber-700 border border-amber-200"
                  : "bg-green-50 text-green-700 border border-green-200"
              }`}
            >
              {isAlreadyReceived || isInShipment ? (
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              ) : (
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
              )}
              <span>
                {warehouseUiMessage(
                  message,
                  "請核對包裹狀態；待認領或已入庫件不能重複入庫。"
                )}
              </span>
            </div>
            <div className="space-y-3 border rounded-lg p-4 bg-muted/30">
              <div className="feature-wrap flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">物流單號</span>
                <span className="feature-safe-text font-mono text-sm font-semibold">
                  {pkg.trackingNumber}
                </span>
              </div>
              <div className="feature-wrap flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">商品名稱</span>
                <span className="feature-safe-text text-sm text-right">
                  {pkg.productName}
                </span>
              </div>
              <div className="feature-wrap flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">數量</span>
                <span className="text-sm">{pkg.quantity} 件</span>
              </div>
              <div className="feature-wrap flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">會員</span>
                <span className="text-sm flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {pkg.userName}
                  {pkg.userMemberNo && (
                    <span className="text-muted-foreground">
                      （{pkg.userMemberNo}）
                    </span>
                  )}
                </span>
              </div>
              <div className="feature-wrap flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">目前狀態</span>
                {statusInfo && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusInfo.color}`}
                  >
                    {statusInfo.label}
                  </span>
                )}
              </div>
            </div>
            <PackageWarehouseInfo pkg={pkg} />
            <p className="warehouse-shelf-summary text-sm">
              貨架位置：
              {shelfLocation.trim() || pkg.shelfLocation || "未填（選填）"}
            </p>
            {warehouseControls}
            {warehouseBlock && (
              <p role="alert" className="text-sm text-destructive">
                {warehouseBlock}
              </p>
            )}
            {canConfirm && (
              <>
                {/* 更改包裹主人 */}
                {canCorrect && (
                  <div className="space-y-1.5">
                    <Label className="text-sm font-medium">
                      <UiText
                        id="copy.33e92376b4da59a4983b"
                        fallback={"更正所屬會員（管理員選填）"}
                      />
                    </Label>
                    {selectedUser ? (
                      <div className="flex items-center justify-between p-2.5 rounded-lg border border-green-200 bg-green-50">
                        <div className="feature-wrap flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-green-100 flex items-center justify-center text-green-700 text-xs font-bold">
                            {selectedUser.name?.charAt(0) ?? "?"}
                          </div>
                          <div>
                            <p className="text-sm font-medium text-green-800">
                              {selectedUser.name}
                            </p>
                            <p className="text-xs text-green-600">
                              {selectedUser.memberNo
                                ? `#${selectedUser.memberNo}`
                                : ""}
                              {selectedUser.memberNo && selectedUser.email
                                ? " · "
                                : ""}
                              {selectedUser.email}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUser(null);
                            setUserSearchKeyword("");
                          }}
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
                            onChange={e => {
                              setUserSearchKeyword(e.target.value);
                              setShowUserDropdown(true);
                            }}
                            onFocus={() => setShowUserDropdown(true)}
                            placeholder="輸入會員編號／姓名搜尋…"
                            className="pl-8 text-sm"
                          />
                          {userSearchLoading && (
                            <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
                          )}
                        </div>
                        {showUserDropdown &&
                          userSearchResults &&
                          userSearchResults.length > 0 && (
                            <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-lg overflow-hidden">
                              {userSearchResults.map(u => (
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
                                    <p className="feature-safe-text text-sm font-medium">
                                      {u.name}
                                    </p>
                                    <p className="feature-safe-text text-xs text-muted-foreground">
                                      {u.memberNo ? `#${u.memberNo} · ` : ""}
                                      {u.email}
                                    </p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        {showUserDropdown &&
                          debouncedKeyword.length >= 1 &&
                          !userSearchLoading &&
                          (!userSearchResults ||
                            userSearchResults.length === 0) && (
                            <div className="absolute z-50 w-full mt-1 bg-background border border-border rounded-lg shadow-sm px-3 py-2.5 text-sm text-muted-foreground">
                              找不到符合的會員
                            </div>
                          )}
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">
                      不更改則保持原有會員（{pkg.userName}
                      <UiText
                        id="copy.2feff528deb30384fc4a"
                        fallback={"）。先核對會員編號／姓名，再填更正原因。"}
                      />
                    </p>
                    {selectedUser && (
                      <label className="block text-sm">
                        更正會員原因（必填）
                        <Input
                          aria-label="更正會員原因"
                          value={ownerChangeReason}
                          onChange={e => setOwnerChangeReason(e.target.value)}
                          maxLength={500}
                        />
                      </label>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ) : (
          <p role="status">
            {isLoading ? "查詢中，請稍候…" : message || "查詢失敗，請重新查詢"}
          </p>
        )
      }
      details={
        canConfirm ? (
          <div className="space-y-4">
            {" "}
            <label className="warehouse-shelf-field text-sm">
              貨架位置
              <Input
                aria-label="貨架位置"
                placeholder="例如：A區-03"
                maxLength={160}
                value={shelfLocation}
                disabled={isLoading}
                onChange={event => setShelfLocation(event.target.value)}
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
            <div className="space-y-2">
              <Label className="text-sm">到貨照片（選填）</Label>
              <p className="text-xs text-muted-foreground">
                <UiText
                  id="copy.8b243c238518c23eda70"
                  fallback={
                    "此為既有到貨照片功能；開箱作業照片請使用倉庫作業頁，不能把本機預覽當作已保存證據。"
                  }
                />
              </p>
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
              <div className="feature-wrap flex items-center justify-between gap-3">
                <Label className="text-sm font-medium">
                  每箱尺寸與重量（選填）
                </Label>
                <div className="feature-wrap flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">箱數：</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleBoxCountChange(boxCount - 1)}
                      className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                    >
                      -
                    </button>
                    <span className="w-6 text-center text-sm font-mono">
                      {boxCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBoxCountChange(boxCount + 1)}
                      className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              {/* 全域計費類別選擇器：選擇後同步所有分箱 type */}
              {canCorrect && (
                <div className="warehouse-box-category flex items-center gap-2 p-2 rounded-lg bg-muted/40 border">
                  <span className="text-xs text-muted-foreground shrink-0">
                    全部分箱計費類別：
                  </span>
                  <Select
                    value={billingCategory || ""}
                    onValueChange={v => {
                      setBillingCategory(v);
                      setBoxes(prev => prev.map(b => ({ ...b, type: v })));
                    }}
                  >
                    <SelectTrigger className="h-7 text-xs flex-1">
                      <SelectValue placeholder="選擇後套用至所有分箱" />
                    </SelectTrigger>
                    <SelectContent>
                      {BOX_TYPE_OPTIONS.map(opt => (
                        <SelectItem
                          key={opt.value}
                          value={opt.value}
                          className="text-xs"
                        >
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="warehouse-box-list space-y-2 max-h-48 overflow-y-auto pr-1">
                {boxes.map((box, idx) => (
                  <div
                    key={box.boxNo}
                    className="border rounded-lg p-3 bg-muted/20 space-y-2"
                  >
                    <p className="text-xs font-medium text-muted-foreground">
                      第 {box.boxNo} 箱
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs">重量（kg）</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="0.1"
                          placeholder="0.0"
                          value={box.weight ?? ""}
                          onChange={e =>
                            updateBox(idx, "weight", e.target.value)
                          }
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">長（cm）</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="1"
                          placeholder="0"
                          value={box.length ?? ""}
                          onChange={e =>
                            updateBox(idx, "length", e.target.value)
                          }
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">寬（cm）</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="1"
                          placeholder="0"
                          value={box.width ?? ""}
                          onChange={e =>
                            updateBox(idx, "width", e.target.value)
                          }
                          className="h-8 text-sm"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">高（cm）</Label>
                        <Input
                          type="number"
                          min="0.01"
                          step="1"
                          placeholder="0"
                          value={box.height ?? ""}
                          onChange={e =>
                            updateBox(idx, "height", e.target.value)
                          }
                          className="h-8 text-sm"
                        />
                      </div>
                    </div>
                    {/* 分箱類別 */}
                    {canCorrect && (
                      <div className="space-y-1">
                        <Label className="text-xs">分箱計費類別</Label>
                        <Select
                          value={box.type || "general"}
                          onValueChange={v => updateBox(idx, "type", v)}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {BOX_TYPE_OPTIONS.map(opt => (
                              <SelectItem
                                key={opt.value}
                                value={opt.value}
                                className="text-xs"
                              >
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                    {/* 此規格數量 */}
                    <div className="space-y-1">
                      <Label className="text-xs">
                        相同尺寸箱數（箱）
                        {(box.qty ?? 1) > 1 && (
                          <span className="ml-1 text-primary text-xs font-medium">
                            → 展開為 {box.qty} 箱
                          </span>
                        )}
                      </Label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateBox(
                              idx,
                              "qty",
                              String(Math.max(1, (box.qty ?? 1) - 1))
                            )
                          }
                          className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                        >
                          -
                        </button>
                        <Input
                          type="number"
                          min="1"
                          max="200"
                          value={box.qty ?? 1}
                          onChange={e => updateBox(idx, "qty", e.target.value)}
                          className="h-7 text-sm text-center w-14"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateBox(
                              idx,
                              "qty",
                              String(Math.min(200, (box.qty ?? 1) + 1))
                            )
                          }
                          className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                        >
                          +
                        </button>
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
                onChange={e => setRemark(e.target.value)}
                placeholder="例如：外箱輕微破損、需補充資料..."
                className="resize-none h-20 text-sm"
              />
            </div>
          </div>
        ) : (
          <p>本件目前不能入庫，請查看核對資料與阻擋原因。</p>
        )
      }
      confirmation={
        <div className="space-y-3 rounded-lg border p-4">
          <p>物流單號：{pkg?.trackingNumber}</p>
          <p>
            會員：{selectedUser?.name ?? pkg?.userName}（
            {selectedUser?.memberNo ?? pkg?.userMemberNo ?? "未提供"}）
          </p>
          <p>
            貨架位置：
            {shelfLocation.trim() || pkg?.shelfLocation || "未填（保留原位置）"}
          </p>
          <p>
            到貨照片：
            {photoUrl ? "已上傳" : photoPreview ? "尚未保存" : "未新增"} ·
            分箱：{boxes.reduce((sum, box) => sum + (box.qty ?? 1), 0)} 箱
          </p>
          <p>倉庫備註：{remark || "未填"}</p>
          {pkg && <PackageWarehouseInfo pkg={pkg} />}
          {warehouseBlock && (
            <p role="alert" className="text-destructive">
              {warehouseBlock}
            </p>
          )}
          <p>
            請確認以上資料與實物一致，再按「確認入庫」。辨識成功不代表已入庫。
          </p>
          {feedbackState?.phase === "unknown" && (
            <a
              href="/admin/warehouse-find"
              className="inline-flex min-h-11 items-center rounded-md border px-4"
            >
              查詢原包裹紀錄
            </a>
          )}
        </div>
      }
      feedback={
        <>
          {" "}
          <IntakeFeedback state={feedbackState ?? null} />
          {boxesBlock && (
            <p role="alert" className="text-sm text-destructive">
              {boxesBlock}
            </p>
          )}
          {photoPreview && !uploadingPhoto && !photoUrl && (
            <p role="alert" className="text-sm text-destructive">
              <UiText
                id="copy.e34e208a98b5936dae2f"
                fallback={
                  "照片尚未成功保存；請移除照片後繼續，或重新選取照片。"
                }
              />
            </p>
          )}
        </>
      }
      action={
        <>
          {" "}
          {canConfirm && (
            <Button
              onClick={() =>
                onConfirm(
                  remark,
                  photoUrl ?? undefined,
                  intakeBoxesHaveChanges(boxes) ? boxes : undefined,
                  selectedUser?.id,
                  billingCategory || undefined,
                  selectedUser ? ownerChangeReason.trim() : undefined,
                  shelfLocation
                )
              }
              disabled={
                isLoading ||
                uploadingPhoto ||
                !!warehouseBlock ||
                !!boxesBlock ||
                (!!photoPreview && !photoUrl) ||
                (!!selectedUser && !ownerChangeReason.trim())
              }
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
        </>
      }
    />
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
    shelfLocation?: string;
    photoUrl?: string;
    boxes?: BoxInfo[];
    userId?: number;
    billingCategory?: string;
  }) => void;
  onCancel: () => void;
  isLoading: boolean;
  warehouseControls: React.ReactNode;
  warehouseBlock: string | null;
  feedbackState?: IntakeFeedbackState | null;
}

export function UnregisteredIntakeRecord({
  open,
  trackingNumber,
  onConfirm,
  onCancel,
  isLoading,
  warehouseControls,
  warehouseBlock,
  feedbackState,
}: UnregisteredDialogProps) {
  const waCurrent = useWACurrent();
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [remark, setRemark] = useState("");
  const [shelfLocation, setShelfLocation] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [boxCount, setBoxCount] = useState(1);
  const [boxes, setBoxes] = useState<BoxInfo[]>([{ boxNo: 1 }]);
  const uploadPhotoMutation = trpc.warehouse.uploadPhoto.useMutation({
    onSuccess: data => {
      if (!waCurrent()) return;
      setPhotoUrl(data.url);
      setUploadingPhoto(false);
    },
    onError: err => {
      if (!waCurrent()) return;
      toast.error(warehouseUiMessage(err, "照片上傳失敗，未確認保存。"));
      setUploadingPhoto(false);
    },
  });

  useEffect(() => {
    if (open) {
      setProductName("");
      setQuantity(1);
      setRemark("");
      setShelfLocation("");
      setPhotoPreview(null);
      setPhotoUrl(null);
      setBoxCount(1);
      setBoxes([{ boxNo: 1 }]);
    }
  }, [open]);

  const handleBoxCountChange = (count: number) => {
    const newCount = Math.max(1, Math.min(20, count));
    setBoxCount(newCount);
    setBoxes(prev => {
      const updated = [...prev];
      while (updated.length < newCount)
        updated.push({ boxNo: updated.length + 1 });
      return updated.slice(0, newCount);
    });
  };

  const updateBox = (
    idx: number,
    field: keyof Omit<BoxInfo, "boxNo">,
    value: string
  ) => {
    if (field === "type") {
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, type: value } : b))
      );
    } else if (field === "qty") {
      const num =
        value === "" ? 1 : Math.max(1, Math.min(200, parseInt(value) || 1));
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, qty: num } : b))
      );
    } else {
      const num = value === "" ? undefined : parseFloat(value);
      setBoxes(prev =>
        prev.map((b, i) => (i === idx ? { ...b, [field]: num } : b))
      );
    }
  };

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const base64 = ev.target?.result as string;
      setPhotoPreview(base64);
      setUploadingPhoto(true);
      uploadPhotoMutation.mutate({
        base64,
        mimeType: file.type || "image/jpeg",
      });
    };
    reader.readAsDataURL(file);
  };

  const hasBoxData = intakeBoxesHaveChanges(boxes);
  const boxesBlock = intakeBoxesMessage(boxes);

  const dirty = intakeDraftChanged({
    remark,
    shelf: shelfLocation,
    productName,
    quantity,
    photo: photoPreview,
    boxesChanged: hasBoxData || boxCount !== 1,
  });
  if (!open) return null;
  return (
    <WarehouseIntakeRecord
      title="未預報到貨／待認領"
      summary={`${trackingNumber} · 尚未確認歸戶會員`}
      dirty={dirty}
      blocked={isLoading || uploadingPhoto}
      onBack={onCancel}
      verify={
        <div className="space-y-4">
          {" "}
          {/* 警示提示 */}
          <div className="flex items-start gap-2 p-3 rounded-lg text-sm bg-amber-50 text-amber-700 border border-amber-200">
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <p className="font-medium">此包裹尚未預報</p>
              <p className="text-xs mt-0.5 font-mono">{trackingNumber}</p>
              <p className="text-xs mt-1 text-amber-600">
                <UiText
                  id="copy.62c8c37431d047af1bb7"
                  fallback={
                    "填寫實際到貨資料後登記待認領；須經會員認領審核，不能直接歸戶。"
                  }
                />
              </p>
            </div>
          </div>
          {warehouseControls}
          {warehouseBlock && (
            <p role="alert" className="text-sm text-destructive">
              {warehouseBlock}
            </p>
          )}
          <p className="text-sm">
            <UiText
              id="copy.5947fd86dd6e1781cf32"
              fallback={
                "未預報包裹一律登記為「待認領」，不會直接指定會員或計費類別。請在既有包裹認領流程核對後處理。"
              }
            />
          </p>
          {/* 商品名稱 */}
          <div className="space-y-1.5">
            <Label className="text-sm">商品名稱（選填）</Label>
            <Input
              value={productName}
              onChange={e => setProductName(e.target.value)}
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
              onChange={e =>
                setQuantity(Math.max(1, parseInt(e.target.value) || 1))
              }
              className="text-sm w-24"
            />
          </div>
        </div>
      }
      details={
        <div className="space-y-4">
          {" "}
          <label className="warehouse-shelf-field text-sm">
            貨架位置
            <Input
              aria-label="貨架位置"
              placeholder="例如：A區-03"
              maxLength={160}
              value={shelfLocation}
              disabled={isLoading}
              onChange={event => setShelfLocation(event.target.value)}
            />
          </label>
          <p className="text-xs text-muted-foreground">
            <UiText
              id="copy.0362e2e6e38e732f4d08"
              fallback={"位置可選填，不需要先建立貨架。"}
            />
          </p>
          <p className="warehouse-shelf-summary text-sm">
            貨架位置：{shelfLocation.trim() || "未填（選填）"}
          </p>
          {/* 包裹照片 */}
          <div className="space-y-2">
            <Label className="text-sm">包裹照片（選填）</Label>
            {photoPreview ? (
              <div className="relative">
                <img
                  src={photoPreview}
                  alt="包裹照片"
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
                  onClick={() => {
                    setPhotoPreview(null);
                    setPhotoUrl(null);
                    if (photoInputRef.current) photoInputRef.current.value = "";
                  }}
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
            <div className="feature-wrap flex items-center justify-between gap-3">
              <Label className="text-sm font-medium">
                每箱尺寸與重量（選填）
              </Label>
              <div className="feature-wrap flex items-center gap-2">
                <span className="text-xs text-muted-foreground">箱數：</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleBoxCountChange(boxCount - 1)}
                    className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                  >
                    -
                  </button>
                  <span className="w-6 text-center text-sm font-mono">
                    {boxCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleBoxCountChange(boxCount + 1)}
                    className="w-6 h-6 rounded border flex items-center justify-center text-sm hover:bg-muted"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
            <div className="warehouse-box-list space-y-2 max-h-48 overflow-y-auto pr-1">
              {boxes.map((box, idx) => (
                <div
                  key={box.boxNo}
                  className="border rounded-lg p-3 bg-muted/20 space-y-2"
                >
                  <p className="text-xs font-medium text-muted-foreground">
                    第 {box.boxNo} 箱
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs">重量（kg）</Label>
                      <Input
                        type="number"
                        min="0.01"
                        step="0.1"
                        placeholder="0.0"
                        value={box.weight ?? ""}
                        onChange={e => updateBox(idx, "weight", e.target.value)}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">長（cm）</Label>
                      <Input
                        type="number"
                        min="0.01"
                        step="1"
                        placeholder="0"
                        value={box.length ?? ""}
                        onChange={e => updateBox(idx, "length", e.target.value)}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">寬（cm）</Label>
                      <Input
                        type="number"
                        min="0.01"
                        step="1"
                        placeholder="0"
                        value={box.width ?? ""}
                        onChange={e => updateBox(idx, "width", e.target.value)}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">高（cm）</Label>
                      <Input
                        type="number"
                        min="0.01"
                        step="1"
                        placeholder="0"
                        value={box.height ?? ""}
                        onChange={e => updateBox(idx, "height", e.target.value)}
                        className="h-8 text-sm"
                      />
                    </div>
                  </div>
                  {/* 此規格數量 */}
                  <div className="space-y-1">
                    <Label className="text-xs">
                      相同尺寸箱數（箱）
                      {(box.qty ?? 1) > 1 && (
                        <span className="ml-1 text-primary text-xs font-medium">
                          → 展開為 {box.qty} 箱
                        </span>
                      )}
                    </Label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateBox(
                            idx,
                            "qty",
                            String(Math.max(1, (box.qty ?? 1) - 1))
                          )
                        }
                        className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                      >
                        -
                      </button>
                      <Input
                        type="number"
                        min="1"
                        max="200"
                        value={box.qty ?? 1}
                        onChange={e => updateBox(idx, "qty", e.target.value)}
                        className="h-7 text-sm text-center w-14"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateBox(
                            idx,
                            "qty",
                            String(Math.min(200, (box.qty ?? 1) + 1))
                          )
                        }
                        className="w-7 h-7 rounded border flex items-center justify-center text-sm hover:bg-muted font-bold"
                      >
                        +
                      </button>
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
              onChange={e => setRemark(e.target.value)}
              placeholder="例如：外箱輕微破損..."
              className="resize-none h-16 text-sm"
            />
          </div>
        </div>
      }
      confirmation={
        <div className="space-y-3 rounded-lg border p-4">
          <p>物流單號：{trackingNumber}</p>
          <p>
            商品：{productName.trim() || "未知商品"} · {quantity} 件
          </p>
          <p>貨架位置：{shelfLocation.trim() || "未填"}</p>
          <p>
            照片：{photoUrl ? "已上傳" : photoPreview ? "尚未保存" : "未新增"} ·
            分箱：{boxes.reduce((sum, box) => sum + (box.qty ?? 1), 0)} 箱
          </p>
          <p>備註：{remark || "未填"}</p>
          <p>本次只登記到貨（待認領），不直接歸戶或完成入庫。</p>
          {warehouseBlock && (
            <p role="alert" className="text-destructive">
              {warehouseBlock}
            </p>
          )}
        </div>
      }
      feedback={
        <>
          <IntakeFeedback state={feedbackState ?? null} />
          {feedbackState?.phase === "unknown" && (
            <a
              href="/admin/warehouse-find"
              className="inline-flex min-h-11 items-center rounded-md border px-4"
            >
              查詢原包裹紀錄
            </a>
          )}{" "}
          {boxesBlock && (
            <p role="alert" className="text-sm text-destructive">
              {boxesBlock}
            </p>
          )}
          {photoPreview && !uploadingPhoto && !photoUrl && (
            <p role="alert" className="text-sm text-destructive">
              <UiText
                id="copy.67de05233594d153eaff"
                fallback={"照片尚未成功保存；請重新選取或移除後繼續。"}
              />
            </p>
          )}
        </>
      }
      action={
        <>
          {" "}
          <Button
            onClick={() =>
              onConfirm({
                productName: productName.trim() || "未知商品",
                quantity,
                remark,
                shelfLocation,
                photoUrl: photoUrl ?? undefined,
                boxes: hasBoxData ? boxes : undefined,
              })
            }
            disabled={
              isLoading ||
              uploadingPhoto ||
              !!warehouseBlock ||
              !!boxesBlock ||
              (!!photoPreview && !photoUrl)
            }
            className="gap-2 bg-amber-500 hover:bg-amber-600 text-white"
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            登記到貨（待認領）
          </Button>
        </>
      }
    />
  );
}

// ─── 連續入庫模式結果閃爍提示 ───
interface BulkResultFlashProps {
  result: { success: boolean; message: string } | null;
}
function BulkResultFlash({ result }: BulkResultFlashProps) {
  if (!result) return null;
  return (
    <div
      className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl shadow-lg text-sm font-medium flex items-center gap-2 transition-all animate-in fade-in slide-in-from-top-2 ${
        result.success ? "bg-green-500 text-white" : "bg-red-500 text-white"
      }`}
    >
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
  const cameraEpochRef = useRef(0);
  const bulkEpochRef = useRef(0);
  const currentRef = useRef(waCurrent);
  currentRef.current = waCurrent;
  const photoScanRef = useRef<WarehousePhotoScanHandle | null>(null);

  // 用 ref 管理掃碼狀態，避免 stale closure
  const scanningRef = useRef(false);
  const cooldownRef = useRef(false);
  const lastScannedRef = useRef<string | null>(null);
  const bulkModeRef = useRef(false);
  const bulkLookupInFlightRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraHint, setCameraHint] = useState(
    "對準單一物流條碼；辨識到單號不代表已入庫。"
  );
  const [manualInput, setManualInput] = useState("");
  const [showManual, setShowManual] = useState(false);
  const [lastScannedDisplay, setLastScannedDisplay] = useState<string | null>(
    null
  );
  const [scanFlash, setScanFlash] = useState<"success" | "error" | null>(null);

  // 連續入庫模式
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkResult, setBulkResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
  const bulkResultTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 確認 Dialog 狀態
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lookupTrackingNo, setLookupTrackingNo] = useState<string | null>(null);
  // 未預報包裹 Dialog 狀態
  const [unregisteredOpen, setUnregisteredOpen] = useState(false);
  const [work, setWork] = useState("intake");
  const [photoWork, setPhotoWork] = useState({ active: false, busy: false });
  const [feedback, setFeedback] = useState<IntakeFeedbackState | null>(null);
  const attempts = useRef(new Set<number>()),
    createAttempts = useRef(new Set<string>());
  const operationEpoch = useRef(0);
  const createOperation = useRef<{
    epoch: number;
    scope: string;
    trackingNumber: string;
  } | null>(null);
  const operation = useRef<{
    epoch: number;
    scope: string;
    packageId: number;
    warehouseId: number;
    shelfLocation?: string;
  } | null>(null);

  // tRPC
  // enabled 使用 bulkMode state（ref 不觸發重新 render，useQuery 的 enabled 不會更新）

  const utils = trpc.useUtils();
  const warehouseQuery = trpc.warehouse.selectableWarehouses.useQuery(
    undefined,
    { staleTime: 0, retry: false }
  );
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<number | null>(
    null
  );
  const warehouseRows = warehouseQuery.data ?? [];
  const warehouseReady =
    !!warehouseQuery.data &&
    !warehouseQuery.isLoading &&
    !warehouseQuery.isFetching &&
    !warehouseQuery.isPlaceholderData &&
    warehouseQuery.isFetchedAfterMount !== false &&
    !warehouseQuery.error;
  const { data: lookupResult, isLoading: lookupLoading } =
    trpc.warehouse.scanLookup.useQuery(
      {
        trackingNo: lookupTrackingNo ?? "",
        warehouseId:
          selectedWarehouseId ??
          (warehouseRows.length === 1 ? warehouseRows[0].id : undefined),
      },
      {
        enabled:
          !!lookupTrackingNo &&
          !bulkMode &&
          warehouseReady &&
          (warehouseRows.length === 1 || selectedWarehouseId !== null),
        retry: 1,
      }
    );
  const scopeSignature = `${warehouseReady}:${selectedWarehouseId}:${warehouseRows.map(row => row.id).join(",")}`;
  const liveScope = useRef(scopeSignature);
  liveScope.current = scopeSignature;
  const visibleFeedback =
    feedback?.phase === "confirmed" &&
    operation.current?.scope !== scopeSignature
      ? null
      : feedback;
  const checking =
    feedback?.phase === "checking" || feedback?.phase === "submitting";
  const warehousePayload = <T extends object>(
    payload: T,
    pkg?: { warehouseId: number | null }
  ) =>
    warehouseOperationPayload(
      payload,
      warehouseRows,
      selectedWarehouseId,
      pkg ? [pkg] : undefined,
      warehouseReady
    );
  const warehouseBlock = (pkg?: {
    warehouseId: number | null;
  }): string | null => {
    if (pkg && attempts.current.has((pkg as { id?: number }).id ?? 0))
      return "此包裹已送出，結果須查件確認；不可重送。";
    if (
      !pkg &&
      lookupTrackingNo &&
      createAttempts.current.has(lookupTrackingNo)
    )
      return "此到貨登記已送出，請查件確認；不可重送。";
    try {
      warehousePayload({}, pkg);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : "請確認實際作業倉庫";
    }
  };
  const warehouseControls = (id: string) => (
    <WarehouseOperationPicker
      id={id}
      warehouses={warehouseRows}
      value={selectedWarehouseId}
      onChange={setSelectedWarehouseId}
      loading={!warehouseReady && !warehouseQuery.error}
      error={!!warehouseQuery.error}
      disabled={
        checking ||
        scanInMutation.isPending ||
        createAndScanInMutation.isPending
      }
    />
  );

  // ─── 連續入庫模式閃爍 ───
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
    onSuccess: async (data, variables) => {
      const op = operation.current;
      const current = () =>
        !!op &&
        waCurrent() &&
        op.epoch === operationEpoch.current &&
        op.scope === liveScope.current;
      if (
        !current() ||
        op!.packageId !== variables.packageId ||
        op!.warehouseId !== variables.warehouseId
      )
        return;
      const unknown = () =>
        setFeedback({
          phase: "unknown",
          message: "入庫與貨架保存結果未知，待確認；不可重送，請查件核對。",
        });
      if (data.success !== true || !data.committedAt) {
        unknown();
        return;
      }
      setFeedback({
        phase: "checking",
        message: "伺服器已回覆，正在查詢新紀錄；尚未確認入庫與貨架保存。",
      });
      try {
        const input = {
          packageId: op!.packageId,
          warehouseId: op!.warehouseId,
          committedAt: data.committedAt,
        };
        await utils.warehouse.intakeSnapshot.cancel(input);
        if (!current()) return;
        const snapshot = await utils.warehouse.intakeSnapshot.fetch(input, {
          staleTime: 0,
        });
        if (!current()) return;
        if (!confirmsIntake(data as IntakeAck, snapshot, op!)) {
          unknown();
          return;
        }
        const message = intakeSavedMessage(
          snapshot.shelfLocation,
          op!.shelfLocation !== undefined
        );
        setFeedback({ phase: "confirmed", message });
        toast.success(message);
        playBeep("success");
        setConfirmOpen(false);
        setLookupTrackingNo(null);
        setLastScannedDisplay(null);
        lastScannedRef.current = null;
        void utils.warehouse.todayHistory.invalidate();
      } catch {
        if (current()) unknown();
      }
    },
    onError: err => {
      if (!waCurrent()) return;
      const op = operation.current;
      if (
        !op ||
        op.epoch !== operationEpoch.current ||
        op.scope !== liveScope.current
      )
        return;
      setFeedback({
        phase: "unknown",
        message: "請求遭拒或結果未知，待確認；不可重送，請查件核對。",
      });
      playBeep("error");
      triggerFlash("error");
      if (bulkModeRef.current) {
        showBulkResult(false, warehouseUiMessage(err));
      } else {
        toast.error(warehouseUiMessage(err));
      }
      cooldownRef.current = true;
      setTimeout(() => {
        cooldownRef.current = false;
      }, 2000);
    },
  });

  // ─── createAndScanIn mutation（未預報包裹）───
  const createAndScanInMutation = trpc.warehouse.createAndScanIn.useMutation({
    onSuccess: (data, variables) => {
      if (!waCurrent()) return;
      const op = createOperation.current;
      if (
        !op ||
        op.epoch !== operationEpoch.current ||
        op.scope !== liveScope.current ||
        op.trackingNumber !== variables.trackingNumber
      )
        return;
      const message =
        "伺服器已回覆到貨登記；包裹待認領，尚未入庫。貨架保存請查件確認，不可重送。";
      setFeedback({ phase: "unknown", message });
      toast.info(message);
      setUnregisteredOpen(false);
      setLookupTrackingNo(null);
      setLastScannedDisplay(null);
      lastScannedRef.current = null;
      utils.warehouse.todayHistory.invalidate();
      cooldownRef.current = true;
      setTimeout(() => {
        cooldownRef.current = false;
      }, 1500);
    },
    onError: err => {
      if (!waCurrent()) return;
      const op = createOperation.current;
      if (
        !op ||
        op.epoch !== operationEpoch.current ||
        op.scope !== liveScope.current
      )
        return;
      setFeedback({
        phase: "unknown",
        message: "到貨登記遭拒或結果未知，待確認；不可重送，請查件核對。",
      });
      playBeep("error");
      triggerFlash("error");
      toast.error(warehouseUiMessage(err));
      cooldownRef.current = true;
      setTimeout(() => {
        cooldownRef.current = false;
      }, 2000);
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

  // ─── 連續入庫模式直接查詢並入庫 ───
  const bulkScanAndIn = useCallback(
    async (trackingNo: string) => {
      if (bulkLookupInFlightRef.current) return;
      bulkLookupInFlightRef.current = true;
      const ticket = bulkEpochRef.current;
      try {
        // 直接呼叫 tRPC query（不透過 useQuery hook）
        const result = await utils.warehouse.scanLookup.fetch({
          trackingNo,
          warehouseId:
            selectedWarehouseId ??
            (warehouseRows.length === 1 ? warehouseRows[0].id : undefined),
        });
        if (
          !currentRef.current() ||
          ticket !== bulkEpochRef.current ||
          !bulkModeRef.current
        )
          return;
        if (!result.found || !result.pkg) {
          playBeep("error");
          triggerFlash("error");
          showBulkResult(false, result.message);
          cooldownRef.current = true;
          setTimeout(() => {
            cooldownRef.current = false;
          }, 2000);
          return;
        }
        if (!["IN_TRANSIT", "PENDING"].includes(result.pkg.status))
          throw new Error(
            "包裹已入庫、待認領或已加入集運，不能使用連續入庫。請關閉連續模式核對。"
          );
        // Recognition never sends receive. Explicit human confirmation remains required.
        bulkModeRef.current = false;
        setBulkMode(false);
        setLookupTrackingNo(trackingNo);
        setConfirmOpen(true);
      } catch (err: any) {
        if (
          !currentRef.current() ||
          ticket !== bulkEpochRef.current ||
          !bulkModeRef.current
        )
          return;
        playBeep("error");
        triggerFlash("error");
        showBulkResult(
          false,
          warehouseUiMessage(err, "查詢失敗，尚未確認入庫。")
        );
        cooldownRef.current = true;
        setTimeout(() => {
          cooldownRef.current = false;
        }, 2000);
      } finally {
        bulkLookupInFlightRef.current = false;
      }
    },
    [
      utils,
      scanInMutation,
      showBulkResult,
      triggerFlash,
      warehouseRows,
      selectedWarehouseId,
      warehouseReady,
    ]
  );

  // ─── 處理掃碼結果（使用 ref 讀取最新狀態，避免 stale closure）───
  const handleScanResult = useCallback(
    (trackingNo: string) => {
      if (
        !trackingNo ||
        checking ||
        scanInMutation.isPending ||
        createAndScanInMutation.isPending ||
        confirmOpen ||
        unregisteredOpen
      )
        return;
      setFeedback(null);
      setLastScannedDisplay(trackingNo);
      lastScannedRef.current = trackingNo;

      if (bulkModeRef.current) {
        bulkScanAndIn(trackingNo);
      } else {
        // 先設定查詢單號，再開啟 Dialog
        // useQuery 會自動發起查詢，等 lookupResult 回來後再顯示內容
        // Dialog 開啟時顯示 loading spinner 而非空白
        setLookupTrackingNo(trackingNo);
        setConfirmOpen(true);
      }
    },
    [
      bulkScanAndIn,
      checking,
      scanInMutation.isPending,
      createAndScanInMutation.isPending,
      confirmOpen,
      unregisteredOpen,
    ]
  );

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
    const ticket = cameraEpochRef.current;
    let effectLive = true;
    const current = () =>
      effectLive &&
      scanningRef.current &&
      ticket === cameraEpochRef.current &&
      currentRef.current();

    // 連接 stream
    video.srcObject = stream;
    video.play().catch(() => {});

    // 啟動 RAF 持續偵測
    const tick = async () => {
      if (!current()) return;
      const vid = fullscreenVideoRef.current;
      if (!vid || vid.readyState < 2 || vid.videoWidth === 0) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }
      try {
        const barcodes = await detector.detect(vid);
        if (!current()) return;
        const decoded = singleCameraTracking(barcodes);
        setCameraHint(
          decoded.multiple
            ? "畫面有多個物流碼，未選取也未入庫。請遮住其他條碼，或改用設備照片逐一選取。"
            : decoded.trackingNo
              ? "已辨識物流單號，正在核對包裹；尚不代表入庫成功。"
              : "尚未辨識物流單號，請對準條碼或改用手動輸入。"
        );
        if (decoded.trackingNo && !cooldownRef.current) {
          const text = decoded.trackingNo;
          if (text && text !== lastScannedRef.current) {
            cooldownRef.current = true;
            setTimeout(() => {
              cooldownRef.current = false;
            }, 1500);
            handleScanResult(text);
          }
        }
      } catch {
        if (!current()) return;
        setCameraHint("目前無法辨識，尚未入庫；請重新對準或改用手動輸入。");
      }
      if (current()) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      effectLive = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [fullscreenOpen, handleScanResult]);

  // ─── 啟動全螢幕相機掃描（V7：barcode-detector WASM + 全螢幕覆蓋層）───
  const startCamera = useCallback(async () => {
    const ticket = ++cameraEpochRef.current;
    const current = () =>
      ticket === cameraEpochRef.current && currentRef.current();
    setCameraStarting(true);
    setCameraError(null);
    lastScannedRef.current = null;
    setLastScannedDisplay(null);
    cooldownRef.current = false;

    try {
      getAudioCtx();

      // 第一步：動態 import barcode-detector（ZXing-C++ WASM）
      const { BarcodeDetector } = await import("barcode-detector/ponyfill");
      if (!current()) return;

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
        if (!current()) return;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
          });
        } catch {
          if (!current()) return;
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }
      }
      if (!current()) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      pendingStreamRef.current = stream; // 儲存待連接的 stream

      // 第四步：開啟全螢幕覆蓋層
      // useEffect 監論 fullscreenOpen 變化後自動連接 stream 並啟動解碼
      scanningRef.current = true;
      setCameraActive(true);
      setFullscreenOpen(true);
    } catch (err: any) {
      if (!current()) return;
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
      if (
        name === "NotAllowedError" ||
        msg.toLowerCase().includes("permission") ||
        msg.toLowerCase().includes("notallowed")
      ) {
        setCameraError("相機權限被拒絕，請在瀏覽器設定中允許相機存取後重試");
      } else if (
        name === "NotFoundError" ||
        msg.toLowerCase().includes("notfound")
      ) {
        setCameraError("找不到相機裝置，請確認設備有相機並已連接");
      } else {
        setCameraError(`相機啟動失敗：${msg || "未知錯誤"}`);
      }
    } finally {
      if (current()) setCameraStarting(false);
    }
  }, [handleScanResult]);

  // ─── 停止相機 ───
  const stopCamera = useCallback(() => {
    ++cameraEpochRef.current;
    scanningRef.current = false;
    pendingStreamRef.current = null;
    setCameraStarting(false);
    // 停止 RAF
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    detectorRef.current = null;
    // 停止 zxing 控制器（舊版相容）
    if (controlsRef.current) {
      try {
        controlsRef.current.stop();
      } catch {}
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
  const expandBoxes = expandIntakeBoxes;

  // ─── 確認入庫（一般模式）───
  const handleConfirm = (
    remark: string,
    photoUrl?: string,
    boxes?: BoxInfo[],
    userId?: number,
    billingCategory?: string,
    ownerChangeReason?: string,
    shelfLocation?: string
  ) => {
    if (
      !lookupResult?.pkg ||
      checking ||
      scanInMutation.isPending ||
      attempts.current.has(lookupResult.pkg.id)
    )
      return;
    try {
      const payload = warehousePayload(
        {
          packageId: lookupResult.pkg.id,
          ...shelfLocationPayload(shelfLocation),
          warehouseRemark: remark || undefined,
          photoUrl: photoUrl || undefined,
          boxes: expandBoxes(boxes),
          userId: userId || undefined,
          ownerChangeReason: ownerChangeReason || undefined,
          billingCategory: billingCategory || undefined,
        },
        lookupResult.pkg
      );
      operation.current = {
        epoch: ++operationEpoch.current,
        scope: scopeSignature,
        packageId: payload.packageId,
        warehouseId: payload.warehouseId!,
        ...shelfLocationPayload(shelfLocation),
      };
      attempts.current.add(payload.packageId);
      setFeedback({
        phase: "submitting",
        message: "正在保存入庫與貨架位置；尚未確認成功。",
      });
      scanInMutation.mutate(payload);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "請確認實際作業倉庫"
      );
    }
  };

  // ─── 取消確認 ───
  const handleCancel = () => {
    ++operationEpoch.current;
    setFeedback(prev =>
      prev?.phase === "submitting" || prev?.phase === "checking"
        ? {
            phase: "unknown",
            message: "已取消等待；上一筆結果待確認，不可重送，請查件核對。",
          }
        : prev?.phase === "unknown"
          ? prev
          : null
    );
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
    shelfLocation?: string;
    photoUrl?: string;
    boxes?: BoxInfo[];
    userId?: number;
    billingCategory?: string;
  }) => {
    if (
      !lookupTrackingNo ||
      checking ||
      createAndScanInMutation.isPending ||
      createAttempts.current.has(lookupTrackingNo)
    )
      return;
    try {
      const payload = warehousePayload({
        trackingNumber: lookupTrackingNo,
        ...shelfLocationPayload(data.shelfLocation),
        productName: data.productName,
        quantity: data.quantity,
        warehouseRemark: data.remark || undefined,
        photoUrl: data.photoUrl || undefined,
        boxes: expandBoxes(data.boxes),
      });
      createOperation.current = {
        epoch: ++operationEpoch.current,
        scope: scopeSignature,
        trackingNumber: lookupTrackingNo,
      };
      createAttempts.current.add(lookupTrackingNo);
      createAndScanInMutation.mutate(payload);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "請確認實際作業倉庫"
      );
    }
  };

  // ─── 未預報包裹取消 ───
  const handleUnregisteredCancel = () => {
    ++operationEpoch.current;
    setUnregisteredOpen(false);
    setLookupTrackingNo(null);
    setLastScannedDisplay(null);
    lastScannedRef.current = null;
    cooldownRef.current = false;
  };

  // ─── 連續入庫模式切換同步 ref ───
  const handleBulkModeChange = (v: boolean) => {
    ++bulkEpochRef.current;
    bulkModeRef.current = v;
    setBulkMode(v);
    if (v) {
      toast.info(
        "連續辨識模式已開啟：只查詢單號，每件仍須人工確認，不會自動入庫"
      );
      setConfirmOpen(false);
      setLookupTrackingNo(null);
    }
  };

  // 組件卸載時停止相機
  useEffect(() => {
    return () => {
      stopCamera();
      ++bulkEpochRef.current;
      if (bulkResultTimerRef.current) clearTimeout(bulkResultTimerRef.current);
    };
  }, [stopCamera]);

  const warehouseContextKey = `${warehouseReady}:${selectedWarehouseId}:${warehouseRows.map(row => row.id).join(",")}`;
  useEffect(() => {
    stopCamera();
    ++bulkEpochRef.current;
    ++operationEpoch.current;
    setFeedback(prev =>
      prev?.phase === "submitting" || prev?.phase === "checking"
        ? {
            phase: "unknown",
            message: "作業倉已變更；上一筆結果待確認，不可重送，請查件核對。",
          }
        : null
    );
    setConfirmOpen(false);
    setUnregisteredOpen(false);
    setLookupTrackingNo(null);
  }, [warehouseContextKey, stopCamera]);
  const stopForPhoto = () => {
    // Preserve the photo controller/form when a native picker is cancelled.
    stopCamera();
    ++bulkEpochRef.current;
    bulkModeRef.current = false;
    setBulkMode(false);
  };

  const historyQuery = trpc.warehouse.todayHistory.useQuery(
    {
      page: 1,
      limit: 30,
      warehouseId:
        selectedWarehouseId ??
        (warehouseRows.length === 1 ? warehouseRows[0].id : undefined),
    },
    {
      enabled:
        warehouseReady &&
        (warehouseRows.length === 1 || selectedWarehouseId !== null),
      staleTime: 0,
      refetchInterval: 30000,
    }
  );
  const historyLoading = historyQuery.isLoading;
  const historyData =
    warehouseReady &&
    !historyQuery.isFetching &&
    !historyQuery.isPlaceholderData &&
    historyQuery.isFetchedAfterMount !== false &&
    !historyQuery.error
      ? historyQuery.data
      : undefined;

  return (
    <div className="feature-page warehouse-intake-page space-y-4">
      {/* 連續入庫模式閃爍提示 */}
      <BulkResultFlash result={bulkResult} />

      <header className="space-y-1">
        <h1 className="text-xl font-bold">到貨入庫</h1>
        <p className="text-sm text-muted-foreground">
          <UiText
            id="copy.7a0042c743bad321d213"
            fallback={"拍下或選取物流條碼照片，核對後入庫。"}
          />
        </p>
      </header>
      {/* ── 全螢幕相機覆蓋層 ── */}
      {fullscreenOpen && (
        <div
          className="warehouse-camera-overlay"
          style={
            confirmOpen || unregisteredOpen || photoWork.active
              ? { display: "none" }
              : undefined
          }
          role="dialog"
          aria-label="物流條碼相機掃描"
          aria-modal="true"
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
            <div
              className="absolute top-0 left-0 right-0 bg-black/50"
              style={{ height: "30%" }}
            />
            {/* 下方遮罩 */}
            <div
              className="absolute bottom-0 left-0 right-0 bg-black/50"
              style={{ height: "35%" }}
            />
            {/* 左側遮罩 */}
            <div
              className="absolute left-0 bg-black/50"
              style={{ top: "30%", height: "35%", width: "8%" }}
            />
            {/* 右側遮罩 */}
            <div
              className="absolute right-0 bg-black/50"
              style={{ top: "30%", height: "35%", width: "8%" }}
            />

            {/* 掃描框四角 */}
            <div
              className="absolute"
              style={{ top: "30%", left: "8%", width: "84%", height: "35%" }}
            >
              <div className="absolute top-0 left-0 w-8 h-8 border-t-[3px] border-l-[3px] border-white rounded-tl" />
              <div className="absolute top-0 right-0 w-8 h-8 border-t-[3px] border-r-[3px] border-white rounded-tr" />
              <div className="absolute bottom-0 left-0 w-8 h-8 border-b-[3px] border-l-[3px] border-white rounded-bl" />
              <div className="absolute bottom-0 right-0 w-8 h-8 border-b-[3px] border-r-[3px] border-white rounded-br" />
              {/* 掃描線 */}
              <div className="absolute inset-x-0 h-0.5 bg-green-400 shadow-[0_0_8px_3px_rgba(74,222,128,0.6)] animate-[scanline_2s_ease-in-out_infinite]" />
            </div>
          </div>

          {/* 頂部工具列 */}
          <div className="warehouse-camera-header bg-gradient-to-b from-black/70 to-transparent">
            <div className="feature-wrap flex items-center gap-2">
              <ScanLine className="h-5 w-5 text-white" />
              <span className="text-white font-medium text-sm">
                到貨入庫 ·{" "}
                {warehouseRows.find(
                  row =>
                    row.id ===
                    (selectedWarehouseId ??
                      (warehouseRows.length === 1 ? warehouseRows[0].id : null))
                )?.name ?? "未選倉"}
              </span>
              {bulkMode && (
                <span className="bg-amber-500 text-white text-xs px-2 py-0.5 rounded-full flex items-center gap-1">
                  <Zap className="h-3 w-3" />
                  連續
                </span>
              )}
            </div>
            <button
              onClick={stopCamera}
              aria-label="關閉相機掃描"
              className="warehouse-camera-close rounded-full bg-white/20 flex items-center justify-center text-white hover:bg-white/30 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 掃描框說明文字 */}
          <div className="warehouse-camera-hint text-center">
            <span role="status" className="text-white/80 text-sm">
              {cameraHint}
            </span>
          </div>

          {/* 掃描成功/失敗閃爍 */}
          {scanFlash && (
            <div
              className={`absolute inset-0 pointer-events-none ${
                scanFlash === "success" ? "bg-green-400/25" : "bg-red-400/25"
              }`}
            />
          )}

          {/* 最後掃描結果 */}
          {lastScannedDisplay && (
            <div className="warehouse-camera-result bg-black/80 text-white text-sm px-4 py-2.5 rounded-xl font-mono text-center">
              已辨識：{lastScannedDisplay}（請核對入庫結果）
            </div>
          )}

          {/* 底部：手動輸入 */}
          <div className="warehouse-camera-footer bg-gradient-to-t from-black/80 to-transparent">
            <IntakeFeedback state={visibleFeedback} />
            <button
              type="button"
              aria-controls="photo-album-file"
              onClick={() => photoScanRef.current?.openAlbum(stopForPhoto)}
              className="w-full py-3 rounded-xl bg-white/15 text-white text-sm font-medium"
            >
              <ImagePlus className="h-4 w-4" /> 從相簿選圖辨識
            </button>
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

      <AdminWorkSections
        label="到貨入庫工作"
        active={work}
        onSelect={setWork}
        disabled={
          confirmOpen ||
          unregisteredOpen ||
          photoWork.active ||
          photoWork.busy ||
          checking
        }
        sections={[
          {
            id: "intake",
            label: "到貨入庫",
            content: (
              <>
                <div
                  hidden={confirmOpen || unregisteredOpen || photoWork.active}
                  inert={
                    confirmOpen || unregisteredOpen || photoWork.active
                      ? true
                      : undefined
                  }
                >
                  {" "}
                  {!fullscreenOpen && !confirmOpen && (
                    <IntakeFeedback state={visibleFeedback} />
                  )}
                  {visibleFeedback?.phase === "unknown" && (
                    <a
                      href="/admin/warehouse-find"
                      className="inline-flex min-h-11 items-center rounded-md border px-4 text-sm"
                    >
                      查詢原包裹紀錄
                    </a>
                  )}
                  {warehouseReady &&
                  warehouseRows.length === 1 &&
                  (selectedWarehouseId === null ||
                    selectedWarehouseId === warehouseRows[0].id) ? (
                    warehouseControls("scan-operation-warehouse")
                  ) : (
                    <section className="feature-panel space-y-3">
                      <h2 className="feature-section-title font-bold">
                        確認實際作業倉
                      </h2>
                      {warehouseControls("scan-operation-warehouse")}
                      {warehouseQuery.error && (
                        <Button
                          variant="outline"
                          onClick={() => void warehouseQuery.refetch()}
                        >
                          重新讀取倉庫
                        </Button>
                      )}
                    </section>
                  )}
                  {/* 連續入庫模式說明 */}
                  {bulkMode && (
                    <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-700">
                      <Zap className="h-4 w-4 mt-0.5 shrink-0" />
                      <div>
                        <span className="font-medium">連續入庫模式已啟用</span>
                        <span className="ml-1">
                          <UiText
                            id="copy.785a2fec8a20abd2acbf"
                            fallback={
                              "— 只辨識與查詢，每件仍須人工核對確認，不會自動入庫。"
                            }
                          />
                        </span>
                      </div>
                    </div>
                  )}
                  {/* 相機掃描區 */}
                  <Card className="warehouse-camera-scan">
                    <CardHeader className="pb-3">
                      <CardTitle className="feature-wrap text-base flex items-center gap-2">
                        <Camera className="h-4 w-4" />
                        相機掃描
                        <Badge
                          variant="outline"
                          className="ml-auto text-xs font-normal gap-1"
                        >
                          <Volume2 className="h-3 w-3" />
                          提示音已啟用
                        </Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="warehouse-intake-mode flex items-center gap-2 rounded-lg border p-3">
                        <Zap className="h-4 w-4 shrink-0" />
                        <label
                          htmlFor="warehouse-bulk-mode"
                          className="text-sm font-medium"
                        >
                          連續入庫模式
                        </label>
                        <span className="text-sm">
                          {bulkMode ? "已啟用" : "未啟用"}
                        </span>
                        <Switch
                          id="warehouse-bulk-mode"
                          checked={bulkMode}
                          disabled={checking}
                          onCheckedChange={handleBulkModeChange}
                        />
                      </div>
                      {/* 相機狀態提示 */}
                      <div className="flex flex-col items-center justify-center gap-4 py-6 text-center">
                        {cameraActive ? (
                          <>
                            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
                              <ScanLine className="h-8 w-8 text-green-600 animate-pulse" />
                            </div>
                            <div>
                              <p className="font-medium text-green-700">
                                相機掃描中
                              </p>
                              <p className="text-sm text-muted-foreground mt-1">
                                全螢幕掃描視窗已開啟
                              </p>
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
                              <p className="font-medium">
                                點擊下方按鈕開始掃描
                              </p>
                              <p className="text-sm text-muted-foreground mt-1">
                                <UiText
                                  id="copy.8b0e3c43eecc53d39e00"
                                  fallback={
                                    "將開啟全螢幕相機，對準條碼即可自動識別"
                                  }
                                />
                              </p>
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
                      <div className="feature-actions">
                        {!cameraActive && !cameraStarting ? (
                          <Button
                            onClick={startCamera}
                            className="flex-1 gap-2 h-12 text-base"
                          >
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
                            {cameraStarting ? "取消開啟相機" : "停止相機"}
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
                        <div className="feature-actions pt-1">
                          <Input
                            value={manualInput}
                            onChange={e => setManualInput(e.target.value)}
                            onKeyDown={e =>
                              e.key === "Enter" && handleManualSubmit()
                            }
                            aria-label="手動物流單號"
                            maxLength={128}
                            placeholder="輸入物流單號後按 Enter 或點擊查詢"
                            className="font-mono"
                            autoFocus
                          />
                          <Button
                            onClick={handleManualSubmit}
                            className="shrink-0"
                          >
                            查詢
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
                <div
                  hidden={confirmOpen || unregisteredOpen}
                  inert={confirmOpen || unregisteredOpen ? true : undefined}
                >
                  {" "}
                  <WarehousePhotoScan
                    albumHandle={photoScanRef}
                    warehouses={{
                      ready: warehouseReady,
                      warehouseIds: warehouseRows.map(row => row.id),
                      selectedWarehouseId,
                    }}
                    disabled={
                      scanInMutation.isPending ||
                      createAndScanInMutation.isPending ||
                      confirmOpen ||
                      unregisteredOpen
                    }
                    onStart={stopForPhoto}
                    onWorkState={setPhotoWork}
                  />
                </div>
                <div
                  hidden={confirmOpen || unregisteredOpen || photoWork.active}
                  inert={
                    confirmOpen || unregisteredOpen || photoWork.active
                      ? true
                      : undefined
                  }
                >
                  {" "}
                  {/* 今日入庫紀錄 */}
                  <Card className="warehouse-today-history">
                    <CardHeader className="pb-3">
                      <CardTitle className="feature-wrap text-base flex items-center justify-between gap-3">
                        <div className="feature-wrap flex items-center gap-2">
                          <ClipboardList className="h-4 w-4" />
                          今日入庫紀錄
                        </div>
                        <div className="feature-wrap flex items-center gap-2">
                          {historyData && (
                            <Badge variant="secondary" className="text-xs">
                              共 {historyData.total} 筆
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              utils.warehouse.todayHistory.invalidate()
                            }
                            aria-label="重新讀取今日入庫紀錄"
                            className="min-h-11 gap-2"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> 重新讀取
                          </Button>
                        </div>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {/* 今日統計摘要 */}
                      {historyData?.todaySummary &&
                        historyData.todaySummary.totalPackages > 0 && (
                          <div className="feature-wrap flex items-center gap-4 mb-4 p-3 rounded-lg bg-green-50 border border-green-100">
                            <div className="flex items-center gap-2 text-green-700">
                              <Package className="h-4 w-4" />
                              <span className="text-sm font-medium">
                                今日入庫
                              </span>
                              <span className="text-lg font-bold font-mono">
                                {historyData.todaySummary.totalPackages}
                              </span>
                              <span className="text-sm">件</span>
                            </div>
                            <div className="w-px h-6 bg-green-200" />
                            <div className="flex items-center gap-2 text-green-700">
                              <User className="h-4 w-4" />
                              <span className="text-sm">涉及會員</span>
                              <span className="text-lg font-bold font-mono">
                                {historyData.todaySummary.uniqueMembers}
                              </span>
                              <span className="text-sm">人</span>
                            </div>
                          </div>
                        )}
                      {historyLoading ? (
                        <div className="flex items-center justify-center py-8">
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                        </div>
                      ) : !historyData?.data?.length ? (
                        <FeatureEmpty>
                          <p className="text-sm">今日尚無入庫紀錄</p>
                        </FeatureEmpty>
                      ) : (
                        <div className="space-y-2">
                          {historyData.data.map(
                            (item: {
                              id: number;
                              trackingNumber: string;
                              quantity: number;
                              productName: string;
                              userName: string | null;
                              userMemberNo: string | null;
                              updatedAt: Date;
                              shelfLocation: string | null;
                            }) => (
                              <div
                                key={item.id}
                                className="flex items-center gap-3 p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors"
                              >
                                <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                                <div className="flex-1 min-w-0">
                                  <div className="feature-wrap flex items-center gap-2">
                                    <span className="feature-safe-text font-mono text-sm font-medium">
                                      {item.trackingNumber}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className="text-xs shrink-0"
                                    >
                                      ×{item.quantity}
                                    </Badge>
                                  </div>
                                  <div className="feature-wrap flex items-center gap-2 mt-0.5">
                                    <span className="feature-safe-text text-xs text-muted-foreground">
                                      {item.productName}
                                    </span>
                                    {item.userName && (
                                      <span className="warehouse-intake-history-member text-xs text-muted-foreground">
                                        · {item.userName}
                                        {item.userMemberNo &&
                                          ` (${item.userMemberNo})`}
                                      </span>
                                    )}
                                  </div>
                                  <p className="warehouse-shelf-summary text-xs text-muted-foreground">
                                    貨架位置：
                                    {(item as { shelfLocation?: string | null })
                                      .shelfLocation || "未填"}
                                  </p>
                                </div>
                                <span className="text-xs text-muted-foreground shrink-0">
                                  {new Date(item.updatedAt).toLocaleTimeString(
                                    "zh-TW",
                                    {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    }
                                  )}
                                </span>
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </>
            ),
          },
          {
            id: "exceptions",
            label: "異常包裹",
            content: (
              <>
                {lookupResult?.found &&
                  lookupResult.pkg &&
                  warehouseBlock(lookupResult.pkg) && (
                    <WarehouseExceptionPanel
                      packageId={lookupResult.pkg.id}
                      observedWarehouseId={selectedWarehouseId}
                    />
                  )}
                <WarehouseExceptionPanel />
              </>
            ),
          },
          {
            id: "overview",
            label: "倉庫統計",
            content: (
              <WarehouseOverview
                controlledWarehouseId={
                  warehouseReady
                    ? (selectedWarehouseId ??
                      (warehouseRows.length === 1 ? warehouseRows[0].id : null))
                    : null
                }
              />
            ),
          },
        ]}
      />

      {/* 確認入庫 Dialog（一般模式） */}
      {!bulkMode && (
        <ConfirmIntakeRecord
          key={`confirm:${warehouseContextKey}`}
          open={confirmOpen}
          pkg={lookupResult?.found ? lookupResult.pkg : null}
          message={lookupResult?.message ?? "查詢中..."}
          onConfirm={handleConfirm}
          onCancel={handleCancel}
          feedbackState={visibleFeedback}
          isLoading={checking || scanInMutation.isPending || lookupLoading}
          warehouseControls={warehouseControls("scan-confirm-warehouse")}
          warehouseBlock={
            lookupResult?.pkg
              ? warehouseBlock(lookupResult.pkg)
              : "請先完成包裹查詢"
          }
        />
      )}

      {/* 未預報包裹入庫 Dialog */}
      {!bulkMode && (
        <UnregisteredIntakeRecord
          key={`unregistered:${warehouseContextKey}`}
          open={unregisteredOpen}
          trackingNumber={lookupTrackingNo ?? ""}
          onConfirm={handleUnregisteredConfirm}
          onCancel={handleUnregisteredCancel}
          isLoading={createAndScanInMutation.isPending}
          feedbackState={visibleFeedback}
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
      <WAPageScope>
        <WarehouseScanContent />
      </WAPageScope>
    </AdminDashboardLayout>
  );
}
