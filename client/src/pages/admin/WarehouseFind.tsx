import { UiText } from "@/components/UiText";
import {
  AdminRecordShell,
  AdminWorkSections,
} from "@/components/admin/AdminWorkspaces";
/**
 * WarehouseFind.tsx
 * ─────────────────────────────────────────────────────────────────────────────
 * 倉庫端倉庫查件頁面
 * - 倉庫人員輸入物流單號（支援鍵盤輸入或條碼掃描器）
 * - 顯示包裹入庫照片、商品照片、會員資訊、分箱資訊
 * - 權限：warehouse_find / warehouse_scan / packages / admin
 */
import { FeatureHero, FeatureEmpty } from "@/components/brand/FeatureArtwork";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { Badge } from "@/components/ui/badge";
import { WarehouseOverview } from "@/components/warehouseOverview/WarehouseOverview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/_core/hooks/useAuth";
import { warehouseCompletionTrpc } from "@/components/warehouseOperations/completionTrpc";
import { Separator } from "@/components/ui/separator";
import { ensureHttps } from "@/lib/utils";
import { warehouseUiMessage, warehouseStatusLabel } from "@/lib/warehouseUi";
import { billingCategoryLabel } from "@/lib/statusMaps";
import { useSoleWarehouseContext } from "@/lib/soleWarehouseContext";
import {
  AlertCircle,
  Box,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  Package,
  PackageSearch,
  Phone,
  Search,
  User,
  X,
  ZoomIn,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { WarehouseCompletionContractRouter } from "../../../../server/routers/warehouseCompletion";

type WarehouseFindPackage =
  inferRouterOutputs<WarehouseCompletionContractRouter>["warehouseCompletion"]["searchPackages"]["data"][number];
import "./warehouse-intake-mobile.css";

// ─── 狀態顏色對應 ───
const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-gray-500/15 text-gray-400 border-gray-500/30",
  IN_TRANSIT: "bg-blue-500/15 text-blue-400 border-blue-500/30",
  RECEIVED: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  ARRIVED: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  IN_SHIPMENT: "bg-purple-500/15 text-purple-400 border-purple-500/30",
  PENDING_INFO: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  PENDING_REVIEW: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  RETURNED: "bg-red-500/15 text-red-400 border-red-500/30",
  LOST: "bg-red-700/15 text-red-600 border-red-700/30",
  CANCELLED: "bg-gray-600/15 text-gray-500 border-gray-600/30",
};

// ─── 圖片燈箱組件 ───
function ImageLightbox({
  images,
  initialIndex,
  onClose,
}: {
  images: string[];
  initialIndex: number;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState(initialIndex);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setCurrent(i => Math.max(0, i - 1));
      if (e.key === "ArrowRight")
        setCurrent(i => Math.min(images.length - 1, i + 1));
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [images.length, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90"
      onClick={onClose}
    >
      <button
        aria-label="關閉照片"
        className="absolute top-4 right-4 text-white/70 hover:text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
        onClick={onClose}
      >
        <X className="w-6 h-6" />
      </button>

      {images.length > 1 && (
        <>
          <button
            className="absolute left-4 top-1/2 -translate-y-1/2 text-white/70 hover:text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors disabled:opacity-30"
            aria-label="上一張照片"
            onClick={e => {
              e.stopPropagation();
              setCurrent(i => Math.max(0, i - 1));
            }}
            disabled={current === 0}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            className="absolute right-4 top-1/2 -translate-y-1/2 text-white/70 hover:text-white p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors disabled:opacity-30"
            aria-label="下一張照片"
            onClick={e => {
              e.stopPropagation();
              setCurrent(i => Math.min(images.length - 1, i + 1));
            }}
            disabled={current === images.length - 1}
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <div
        className="max-w-5xl max-h-[85vh] flex flex-col items-center gap-3"
        onClick={e => e.stopPropagation()}
      >
        <img
          src={images[current]}
          alt={`照片 ${current + 1}`}
          className="max-h-[75vh] max-w-full object-contain rounded-lg shadow-2xl"
        />
        {images.length > 1 && (
          <div className="feature-wrap flex items-center gap-2">
            {images.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={`w-2 h-2 rounded-full transition-colors ${i === current ? "bg-white" : "bg-white/30"}`}
              />
            ))}
            <span className="text-white/60 text-sm ml-2">
              {current + 1} / {images.length}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── 圖片格子組件 ───
function ImageGrid({ images, label }: { images: string[]; label: string }) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  if (!images || images.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Camera className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium text-muted-foreground">
          {label}（{images.length} 張）
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
        {images.map((url, i) => (
          <button
            key={i}
            onClick={() => setLightboxIndex(i)}
            className="group relative aspect-square rounded-lg overflow-hidden border border-border hover:border-primary/50 transition-all hover:shadow-md"
          >
            <img
              src={url}
              alt={`${label} ${i + 1}`}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
              onError={e => {
                (e.target as HTMLImageElement).src =
                  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='100' height='100'%3E%3Crect width='100' height='100' fill='%23374151'/%3E%3Ctext x='50' y='55' text-anchor='middle' fill='%236B7280' font-size='12'%3E無法載入%3C/text%3E%3C/svg%3E";
              }}
            />
            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
              <ZoomIn className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <div className="absolute bottom-1 right-1 bg-black/60 text-white text-xs px-1.5 py-0.5 rounded">
              {i + 1}
            </div>
          </button>
        ))}
      </div>
      {lightboxIndex !== null && (
        <ImageLightbox
          images={images}
          initialIndex={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}

// ─── 主頁面 ───
export default function WarehouseFind() {
  const auth = useAuth();
  return auth.user ? (
    <ScopedWarehouseFind key={`${auth.user.id}:${auth.sessionScope.epoch}`} />
  ) : (
    <AdminDashboardLayout>
      <p>請登入後查件。</p>
    </AdminDashboardLayout>
  );
}
function ScopedWarehouseFind() {
  const [input, setInput] = useState("");
  const [searchValue, setSearchValue] = useState("");
  const [work, setWork] = useState("find");
  const [overviewRequested, setOverviewRequested] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1),
    [pickedId, setPickedId] = useState(0);
  const [field, setField] = useState<"all" | "memberNo" | "name" | "tracking">(
    "all"
  );
  const [shelfKeyword, setShelfKeyword] = useState("");
  const [shelfFilter, setShelfFilter] = useState<"all" | "filled" | "empty">(
    "all"
  );
  const [shelfExact, setShelfExact] = useState("");
  const shelfUtils = trpc.useUtils();
  const warehouses =
    warehouseCompletionTrpc.warehouseCompletion.warehouses.useQuery(undefined, {
      staleTime: 0,
      retry: false,
    });
  const context = useSoleWarehouseContext(warehouses);
  const { warehouseId } = context;
  const utils = warehouseCompletionTrpc.useUtils();
  // Keep the authenticated query observer/API; only explicitly requested data
  // may enter the ticket-bound view below (not cached or late observer data).
  const searchQuery =
    warehouseCompletionTrpc.warehouseCompletion.searchPackages.useQuery(
      { warehouseId, keyword: searchValue, field, page, limit: 20 },
      { enabled: false, retry: false, staleTime: 0 }
    );
  type SearchData = Awaited<
    ReturnType<typeof utils.warehouseCompletion.searchPackages.fetch>
  > & { shelfSuggestions?: string[] };
  const [result, setResult] = useState<{
    ticket: object;
    fetching: boolean;
    data?: SearchData;
    error?: unknown;
  } | null>(null);
  const request = useRef(0),
    alive = useRef(true),
    current = useRef(context);
  current.current = context;
  useEffect(() => {
    alive.current = true;
    inputRef.current?.focus();
    return () => {
      alive.current = false;
      request.current++;
      void utils.warehouseCompletion.searchPackages.reset();
      void shelfUtils.warehouse.shelfSearch.cancel();
      void shelfUtils.warehouse.shelfSearch.reset();
      void utils.warehouseCompletion.warehouses.reset();
    };
  }, []);
  useEffect(() => {
    setShelfKeyword("");
    setShelfFilter("all");
    setShelfExact("");
  }, [context.ticket]);
  const activeSearch =
    !!result && result.ticket === context.ticket && warehouseId > 0;
  const isFetching = activeSearch && result.fetching;
  const error = activeSearch ? result.error : null;
  const data = warehouseFindVisibleData(result, context.ticket, warehouseId);

  const runSearch = async (keyword: string, nextPage = 1) => {
    if (
      !alive.current ||
      !warehouseId ||
      (!keyword.trim() &&
        !shelfKeyword.trim() &&
        !shelfExact &&
        shelfFilter === "all")
    )
      return;
    const ticket = context.ticket,
      sequence = ++request.current;
    setSearchValue(keyword);
    setPage(nextPage);
    setPickedId(0);
    setResult({ ticket, fetching: true });
    const isCurrent = () =>
      alive.current &&
      sequence === request.current &&
      current.current.ticket === ticket;
    try {
      await utils.warehouseCompletion.searchPackages.cancel();
      await shelfUtils.warehouse.shelfSearch.cancel();
      if (!isCurrent()) return;
      const response =
        shelfKeyword.trim() || shelfExact || shelfFilter !== "all"
          ? await shelfUtils.warehouse.shelfSearch.fetch(
              {
                warehouseId,
                keyword,
                field,
                page: nextPage,
                limit: 20,
                shelfKeyword: shelfKeyword.trim(),
                shelfFilter,
                ...(shelfExact ? { shelfExact } : {}),
              },
              { staleTime: 0 }
            )
          : await utils.warehouseCompletion.searchPackages.fetch(
              { warehouseId, keyword, field, page: nextPage, limit: 20 },
              { staleTime: 0 }
            );
      if (isCurrent()) setResult({ ticket, fetching: false, data: response });
    } catch (error) {
      if (isCurrent()) setResult({ ticket, fetching: false, error });
    }
  };
  const handleSearch = () => {
    const trimmed = input.trim();
    if (
      new RegExp("[\\p{Cc}\\p{Cf}\\u2028\\u2029]", "u").test(shelfKeyword) ||
      Array.from(shelfKeyword.trim()).length > 80
    ) {
      toast.error("貨架關鍵字最多 80 個字元，且不可含控制字元");
      return;
    }
    if (
      !warehouseId ||
      (!trimmed && !shelfKeyword.trim() && !shelfExact && shelfFilter === "all")
    ) {
      toast.error("請選作業倉，並輸入查詢字詞或選擇貨架篩選");
      return;
    }
    void runSearch(trimmed);
  };
  const clearResults = () => {
    request.current++;
    void utils.warehouseCompletion.searchPackages.cancel();
    void shelfUtils.warehouse.shelfSearch.cancel();
    setResult(null);
    setPickedId(0);
    setPage(1);
  };
  const handleClear = () => {
    clearResults();
    setInput("");
    setSearchValue("");
    setShelfKeyword("");
    setShelfFilter("all");
    setShelfExact("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleSearch();
  };
  const pkg = warehouseFindSelectedPackage(data, error, pickedId);

  const findContent = (
    <div className="min-w-0 space-y-5">
      {/* ── 搜尋列 ── */}
      <Card className="border-border/60">
        <CardContent className="pt-5 pb-5">
          <div className="flex min-w-0 flex-wrap gap-3 mb-3">
            {context.sole ? (
              <p className="min-w-0 break-words" aria-label="查件目前作業倉">
                作業倉：{context.sole.name}
              </p>
            ) : (
              <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                作業倉
                <select
                  aria-label="查件作業倉"
                  className="min-w-0 max-w-full min-h-11 rounded border"
                  value={warehouseId}
                  disabled={!context.ready || context.options.length === 0}
                  onChange={e => {
                    context.selectWarehouse(Number(e.target.value));
                    clearResults();
                  }}
                >
                  <option value={0}>請選擇作業倉</option>
                  {context.options.map(w => (
                    <option key={w.id} value={w.id}>
                      {w.name}（{w.code}）
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
              查詢方式
              <select
                aria-label="查詢方式"
                className="min-w-0 max-w-full min-h-11 rounded border"
                value={field}
                onChange={e => {
                  setField(e.target.value as typeof field);
                  clearResults();
                }}
              >
                <option value="all">會員／物流一起查</option>
                <option value="memberNo">會員編號</option>
                <option value="name">會員姓名</option>
                <option value="tracking">物流單號</option>
              </select>
            </label>
          </div>
          {!context.ready && !warehouses.error && (
            <p role="status">正在確認可作業倉…</p>
          )}
          {context.ready && context.options.length === 0 && (
            <p role="alert">目前沒有可作業倉。</p>
          )}
          {warehouses.error && (
            <p role="alert">{warehouseUiMessage(warehouses.error)}</p>
          )}
          <div className="feature-actions">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              <Input
                ref={inputRef}
                aria-label="會員編號、姓名或物流單號"
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="輸入 RP 會員編號、姓名或物流單號（支援掃描器）"
                className="pl-10 pr-12 h-11 text-base font-mono"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
              />
              {input && (
                <button
                  aria-label="清除物流單號"
                  onClick={handleClear}
                  className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] w-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <Button
              onClick={handleSearch}
              disabled={
                !warehouseId ||
                isFetching ||
                (!input.trim() &&
                  !shelfKeyword.trim() &&
                  !shelfExact &&
                  shelfFilter === "all")
              }
              className="h-11 px-6 gap-2"
            >
              {isFetching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              查詢
            </Button>
          </div>
          <div className="warehouse-shelf-search">
            <label>
              <UiText
                id="copy.8c55faa5225251a5af63"
                fallback={"貨架位置關鍵字（獨立搜尋）"}
              />
              <Input
                aria-label="貨架位置關鍵字"
                placeholder="例如：A區-03，可搭配會員或物流查詢"
                value={shelfKeyword}
                maxLength={160}
                onKeyDown={handleKeyDown}
                onChange={e => {
                  setShelfKeyword(e.target.value);
                  setShelfExact("");
                  clearResults();
                }}
              />
            </label>
            <label>
              貨架篩選
              <select
                aria-label="貨架篩選"
                value={shelfFilter}
                onChange={e => {
                  setShelfFilter(e.target.value as typeof shelfFilter);
                  setShelfExact("");
                  clearResults();
                }}
              >
                <option value="all">全部位置</option>
                <option value="filled">已填位置</option>
                <option value="empty">未填位置</option>
              </select>
            </label>
            {shelfExact && (
              <p>
                精確位置：{shelfExact}
                <Button
                  variant="outline"
                  onClick={() => {
                    setShelfExact("");
                    clearResults();
                  }}
                >
                  取消精確位置
                </Button>
              </p>
            )}
            {!!data?.shelfSuggestions?.length && (
              <div role="group" aria-label="本倉精確貨架位置建議">
                <p>
                  <UiText
                    id="copy.1c487c47088ee3c3319d"
                    fallback={"本倉符合條件的位置（最多 20 個；不是只查當頁）"}
                  />
                </p>
                {data.shelfSuggestions.map((location: string) => (
                  <Button
                    key={location}
                    variant="outline"
                    onClick={() => {
                      setShelfExact(location);
                      clearResults();
                    }}
                  >
                    {location}
                  </Button>
                ))}
              </div>
            )}
            <p>
              <UiText
                id="copy.97d9c8ab8b9b30629172"
                fallback={
                  "貨架與會員／物流條件同時成立才顯示。%、_ 及反斜線只按文字搜尋。"
                }
              />
            </p>
          </div>
          <p className="text-xs text-muted-foreground mt-2.5 flex items-center gap-1.5">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
            <UiText
              id="copy.344798deaef4b5814025"
              fallback={
                "只顯示您目前有權查看的作業倉，不限待入庫包裹。掃描器送出 Enter 後查詢，查件不會入庫，也不會更正會員歸戶。"
              }
            />
          </p>
        </CardContent>
      </Card>

      {/* ── 載入中 ── */}
      {isFetching && (
        <div className="flex items-center justify-center py-16 gap-3 text-muted-foreground">
          <Loader2 className="w-6 h-6 animate-spin" />
          <span>正在查詢包裹...</span>
        </div>
      )}

      {/* ── 錯誤 ── */}
      {!!error && !isFetching && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardContent className="pt-5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="font-medium text-red-400">查詢失敗</p>
              <p className="text-sm text-muted-foreground mt-1">
                {warehouseUiMessage(error)}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── 找不到 ── */}
      {activeSearch &&
        data &&
        data.data.length === 0 &&
        !error &&
        !isFetching && (
          <Card className="border-amber-500/30 bg-amber-500/5">
            <CardContent className="pt-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-medium text-amber-400">找不到包裹</p>
                <p className="text-sm text-muted-foreground mt-1">
                  <UiText
                    id="copy.e8cc2d59aee706edaf0d"
                    fallback={
                      "本倉沒有符合的包裹，請核對會員、物流及貨架條件。"
                    }
                  />
                </p>
              </div>
            </CardContent>
          </Card>
        )}

      {activeSearch &&
        data &&
        !error &&
        !isFetching &&
        data.data.length > 0 && (
          <Card>
            <CardContent className="pt-5 space-y-3">
              <h2>
                本倉符合 {data.total} 件 · 第 {data.page} 頁
              </h2>
              <p>
                <UiText
                  id="copy.ebc60aef3517b8bff291"
                  fallback={"請選一件查看照片與原箱，沒有自動替您挑件。"}
                />
              </p>
              <div
                role="group"
                aria-label="本倉查件結果"
                className="max-h-72 overflow-y-auto space-y-2"
              >
                {data.data.map(row => (
                  <Button
                    className="w-full min-w-0 h-auto whitespace-normal break-all text-left justify-start"
                    variant="outline"
                    key={row.id}
                    aria-pressed={pickedId === row.id}
                    onClick={() => setPickedId(row.id)}
                  >
                    {row.trackingNumber} · {row.userMemberNo || "待認領"}{" "}
                    {row.userName} · {row.productName} ·{" "}
                    {warehouseStatusLabel(row.status)}
                  </Button>
                ))}
              </div>
              <div className="feature-actions">
                <Button
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => void runSearch(searchValue, page - 1)}
                >
                  上一頁
                </Button>
                <Button
                  variant="outline"
                  disabled={!data.hasMore}
                  onClick={() => void runSearch(searchValue, page + 1)}
                >
                  下一頁
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      {/* ── 查詢結果 ── */}
      {pkg && !isFetching && (
        <AdminRecordShell
          key={pkg.id}
          title={`包裹明細 · ${pkg.trackingNumber}`}
          summary={
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <span>作業倉：{data?.warehouse.name}</span>
              <span>
                會員：{pkg.userMemberNo || "待認領"} {pkg.userName}
              </span>
              <span>狀態：{warehouseStatusLabel(pkg.status)}</span>
              <span>箱數：{pkg.boxes?.length ?? 0} 箱</span>
            </div>
          }
          backLabel="返回查件結果"
          onBack={() => {
            setPickedId(0);
            inputRef.current?.focus();
          }}
          actions={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setPickedId(0);
                inputRef.current?.focus();
              }}
            >
              返回查件結果
            </Button>
          }
        >
          {/* 成功提示 */}
          <div className="flex items-center gap-2 text-emerald-400">
            <CheckCircle2 className="w-5 h-5" />
            <span className="font-medium">
              <UiText
                id="copy.749c38240b050f026342"
                fallback={"已找到包裹；請核對物流單號、會員與箱數。"}
              />
            </span>
          </div>
          <AdminWorkSections
            label="包裹明細內容"
            sections={warehouseFindSections(pkg, data?.warehouse.name)}
          />
        </AdminRecordShell>
      )}

      {/* ── 空白狀態（未搜尋）── */}
      {!data && !isFetching && !error && (
        <FeatureEmpty>
          <div className="text-center">
            <p className="font-medium">
              <UiText
                id="copy.009cf15e497c199b176f"
                fallback={"選作業倉，再輸入會員編號、姓名或物流單號"}
              />
            </p>
            <p className="text-sm mt-1 opacity-70">
              <UiText
                id="copy.7232778dc1bf081962c4"
                fallback={"支援條碼掃描器直接掃描輸入"}
              />
            </p>
          </div>
        </FeatureEmpty>
      )}
    </div>
  );

  return (
    <AdminDashboardLayout>
      <div className="feature-page warehouse-find-page min-w-0 break-words space-y-6">
        <FeatureHero
          title="倉庫查件"
          description={
            <UiText
              id="copy.2536a3340ce50279d0d5"
              fallback={
                "用會員編號、姓名或物流單號查詢本倉全部包裹。先選作業倉，再選一件核對照片與原箱；查件不會入庫或更正歸戶。"
              }
            />
          }
        />
        <AdminWorkSections
          active={work}
          label="倉庫查件工作"
          onSelect={id => {
            setWork(id);
            if (id === "overview") setOverviewRequested(true);
          }}
          sections={[
            { id: "find", label: "搜尋包裹", content: findContent },
            {
              id: "overview",
              label: "倉庫總覽",
              content: overviewRequested ? (
                <WarehouseOverview
                  controlledWarehouseId={
                    context.ready && warehouseId ? warehouseId : null
                  }
                />
              ) : null,
            },
          ]}
        />
      </div>
    </AdminDashboardLayout>
  );
}

export function warehouseFindVisibleData<
  T extends { warehouse: { id: number } },
>(
  result: { ticket: object; data?: T } | null,
  ticket: object,
  warehouseId: number
): T | undefined {
  return result?.ticket === ticket &&
    warehouseId > 0 &&
    result.data?.warehouse.id === warehouseId
    ? result.data
    : undefined;
}

export function warehouseFindSelectedPackage<T extends { id: number }>(
  data: { data: T[] } | undefined,
  error: unknown,
  pickedId: number
): T | null {
  return !error ? (data?.data.find(row => row.id === pickedId) ?? null) : null;
}

/** 唯讀明細：內容切換沿同一包裹，不觸發資料異動。 */
export function warehouseFindSections(
  pkg: WarehouseFindPackage,
  warehouseName?: string
) {
  return [
    {
      id: "basic",
      label: "基本資料",
      content: (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 包裹資訊 */}
          <Card className="border-border/60">
            <CardHeader className="pb-3">
              <CardTitle className="feature-wrap text-base flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                包裹資訊
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="feature-wrap flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">物流單號</p>
                  <p className="font-mono font-semibold text-lg tracking-wide break-all">
                    {pkg.trackingNumber}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={`text-xs font-medium border ${STATUS_COLORS[pkg.status] ?? "bg-gray-500/15 text-gray-400"}`}
                >
                  {warehouseStatusLabel(pkg.status)}
                </Badge>
              </div>
              <Separator />
              <div className="feature-mobile-stack grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">
                    商品名稱
                  </p>
                  <p className="font-medium">{pkg.productName || "—"}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-0.5">數量</p>
                  <p className="font-medium">{pkg.quantity}</p>
                </div>
                {pkg.billingCategory && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-0.5">
                      計費類別
                    </p>
                    <p className="font-medium">
                      {billingCategoryLabel(pkg.billingCategory)}
                    </p>
                  </div>
                )}
                {pkg.modelNumber && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-0.5">型號</p>
                    <p className="font-medium font-mono text-xs">
                      {pkg.modelNumber}
                    </p>
                  </div>
                )}
                {pkg.spec && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground mb-0.5">規格</p>
                    <p className="font-medium text-sm">{pkg.spec}</p>
                  </div>
                )}
                {pkg.warehouseRemark && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground mb-0.5">
                      倉庫備註
                    </p>
                    <p className="font-medium text-amber-400">
                      {pkg.warehouseRemark}
                    </p>
                  </div>
                )}
                {pkg.note && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground mb-0.5">
                      客戶備註
                    </p>
                    <p className="font-medium text-sm">{pkg.note}</p>
                  </div>
                )}
                {pkg.productUrl && (
                  <div className="col-span-2">
                    <p className="text-xs text-muted-foreground mb-0.5">
                      商品連結
                    </p>
                    <a
                      href={ensureHttps(pkg.productUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline text-sm flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      查看商品頁面
                    </a>
                  </div>
                )}
              </div>
              <Separator />
              <div className="feature-mobile-stack grid grid-cols-2 gap-3 text-xs text-muted-foreground">
                <div>
                  <span>
                    <UiText
                      id="copy.e4e10bfa1f533d12cf79"
                      fallback={"建立時間（非入庫時間）："}
                    />
                  </span>
                  <span className="text-foreground">
                    {new Date(pkg.createdAt).toLocaleString("zh-TW")}
                  </span>
                </div>
                <div>
                  <span>更新時間：</span>
                  <span className="text-foreground">
                    {new Date(pkg.updatedAt).toLocaleString("zh-TW")}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 會員資訊 */}
          <Card className="border-border/60">
            <CardHeader className="pb-3">
              <CardTitle className="feature-wrap text-base flex items-center gap-2">
                <User className="w-4 h-4 text-primary" />
                會員資訊
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {pkg.userId ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center flex-shrink-0">
                      <User className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="font-semibold">{pkg.userName}</p>
                      <p className="text-xs text-muted-foreground">
                        {pkg.userEmail}
                      </p>
                    </div>
                  </div>
                  <Separator />
                  <div className="feature-mobile-stack grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground mb-0.5">
                        會員編號
                      </p>
                      <p className="font-mono font-semibold text-primary">
                        {pkg.userMemberNo || "—"}
                      </p>
                    </div>
                    {pkg.userPhone && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">
                          聯絡電話
                        </p>
                        <p className="font-medium flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          {pkg.userPhone}
                        </p>
                      </div>
                    )}
                    {pkg.shipmentId && (
                      <div className="col-span-2">
                        <p className="text-xs text-muted-foreground mb-0.5">
                          集運單編號
                        </p>
                        <p className="font-mono text-purple-400">
                          {pkg.shipmentNo || "原單號待確認"}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground gap-2">
                  <User className="w-8 h-8 opacity-30" />
                  <p className="text-sm">此包裹尚未完成會員認領</p>
                  <Badge variant="outline" className="text-xs">
                    待認領
                  </Badge>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      id: "shelf",
      label: "貨架",
      content: (
        <Card className="border-border/60">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">本件貨架位置</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p>作業倉：{warehouseName}</p>
            <p className="font-medium break-words" aria-label="包裹貨架位置">
              {pkg.shelfLocation || "尚未填寫"}
            </p>
            <p className="text-sm text-muted-foreground">
              僅供查件核對，不會更改貨架位置或包裹所屬倉庫。
            </p>
          </CardContent>
        </Card>
      ),
    },
    {
      id: "boxes",
      label: "分箱",
      content:
        pkg.boxes && pkg.boxes.length > 0 ? (
          <Card className="border-border/60">
            <CardHeader className="pb-3">
              <CardTitle className="feature-wrap text-base flex items-center gap-2">
                <Box className="w-4 h-4 text-primary" />
                箱數：{pkg.boxes.length} 箱／每箱實測
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        箱號
                      </th>
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        重量 (kg)
                      </th>
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        長 (cm)
                      </th>
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        寬 (cm)
                      </th>
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        高 (cm)
                      </th>
                      <th className="text-left py-2 pr-4 text-xs text-muted-foreground font-medium">
                        材積 (m³)
                      </th>
                      <th className="text-left py-2 text-xs text-muted-foreground font-medium">
                        備註
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pkg.boxes.map(box => (
                      <tr
                        key={box.id}
                        className="border-b border-border/40 hover:bg-muted/30 transition-colors"
                      >
                        <td className="py-2.5 pr-4 font-mono font-semibold text-primary">
                          #{box.boxNumber}
                        </td>
                        <td className="py-2.5 pr-4">
                          {box.weight != null ? box.weight.toFixed(2) : "—"}
                        </td>
                        <td className="py-2.5 pr-4">
                          {box.length != null ? box.length.toFixed(1) : "—"}
                        </td>
                        <td className="py-2.5 pr-4">
                          {box.width != null ? box.width.toFixed(1) : "—"}
                        </td>
                        <td className="py-2.5 pr-4">
                          {box.height != null ? box.height.toFixed(1) : "—"}
                        </td>
                        <td className="py-2.5 pr-4">
                          {box.cbm != null ? box.cbm.toFixed(4) : "—"}
                        </td>
                        <td className="py-2.5 text-muted-foreground text-xs">
                          {box.remark || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-8 text-muted-foreground">
              此包裹尚無分箱資料。
            </CardContent>
          </Card>
        ),
    },
    {
      id: "photos",
      label: "照片",
      content:
        pkg.warehouseImages.length > 0 || pkg.productImages.length > 0 ? (
          <Card className="border-border/60">
            <CardHeader className="pb-3">
              <CardTitle className="feature-wrap text-base flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-primary" />
                包裹照片
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <ImageGrid images={pkg.warehouseImages} label="入庫照片" />
              {pkg.warehouseImages.length > 0 &&
                pkg.productImages.length > 0 && <Separator />}
              <ImageGrid images={pkg.productImages} label="商品照片" />
            </CardContent>
          </Card>
        ) : (
          <Card className="border-border/40 border-dashed">
            <CardContent className="py-10 flex flex-col items-center gap-3 text-muted-foreground">
              <Camera className="w-10 h-10 opacity-20" />
              <p className="text-sm">
                <UiText
                  id="copy.cb43d69f381bcc780a57"
                  fallback={"此包裹尚無入庫照片或商品照片"}
                />
              </p>
            </CardContent>
          </Card>
        ),
    },
  ];
}
