import { UiText } from "@/components/UiText";
import { formatMoney } from "@/lib/money";
import AdminDashboardLayout from "@/components/AdminDashboardLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Wallet,
  Loader2,
  CheckCircle,
  XCircle,
  ImageIcon,
  ZoomIn,
  Search,
} from "lucide-react";
import { useState, useCallback, useEffect } from "react";
import { toast } from "sonner";
import { TX_STATUS_MAP } from "@/lib/statusMaps";
import { PaginationBar } from "@/components/StatusBadge";
import { formatDateShort } from "@/lib/format";
import { useAuth } from "@/_core/hooks/useAuth";
import { AdminCashOverpayment1211 } from "@/components/AdminCashOverpayment1211";
import {
  AdminWorkSections,
  AdminRuleHelp,
  useAdminLeaveGuard,
} from "@/components/admin/AdminWorkspaces";
import {
  syncWalletWorkHash,
  walletWorkFromHash,
  type WalletWorkspaceState,
  type WalletWork,
} from "@/components/admin/workspace-16-wallet";

const TX_TYPE_MAP: Record<string, string> = {
  DEPOSIT: "儲值",
  WITHDRAWAL: "提款",
  PAYMENT: "付款",
  REFUND: "退款",
  REWARD: "獎勵",
  ADMIN_ADJUST: "管理員調整",
};

const TX_TYPE_COLOR: Record<string, string> = {
  DEPOSIT: "bg-green-100 text-green-700",
  WITHDRAWAL: "bg-orange-100 text-orange-700",
  PAYMENT: "bg-blue-100 text-blue-700",
  REFUND: "bg-purple-100 text-purple-700",
  REWARD: "bg-yellow-100 text-yellow-700",
  ADMIN_ADJUST: "bg-rose-100 text-rose-700",
};

export default function AdminWallet() {
  const auth = useAuth();
  return (
    <AdminDashboardLayout>
      <AdminWalletContent
        key={`${auth.user?.id ?? "none"}:${auth.sessionScope.epoch}`}
      />
    </AdminDashboardLayout>
  );
}

export function AdminWalletContent() {
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string | undefined>(
    "PENDING"
  );
  const [typeFilter, setTypeFilter] = useState<string | undefined>();
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [rejectId, setRejectId] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [proofImageUrl, setProofImageUrl] = useState<string | null>(null);
  const [work, setWork] = useState<WalletWork>(() =>
    walletWorkFromHash(
      typeof window === "undefined" ? "" : window.location.hash
    )
  );
  const [workspaceState, setWorkspaceState] = useState<WalletWorkspaceState>({
    dirty: false,
    busy: false,
    pending: false,
  });
  const canLeave = useAdminLeaveGuard(
    workspaceState.dirty || !!rejectReason,
    workspaceState.busy
  );

  const utils = trpc.useUtils();
  const {
    data,
    isLoading,
    isError,
    error: listError,
    refetch: refetchTransactions,
  } = trpc.admin.transactions.list.useQuery({
    page,
    limit: 20,
    status: statusFilter,
    type: typeFilter,
    search: search || undefined,
  });

  const approveMutation = trpc.admin.transactions.approve.useMutation({
    onSuccess: () => {
      toast.success("提款交易已通過");
      utils.admin.transactions.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const rejectMutation = trpc.admin.transactions.reject.useMutation({
    onSuccess: () => {
      toast.success("交易已拒絕");
      setRejectId(null);
      setRejectReason("");
      utils.admin.transactions.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  const creditOverpayment =
    trpc.cashWallet.creditResolvedOverpayment.useMutation({
      retry: false,
    });
  const uploadOverpaymentAttachment =
    trpc.cashWallet.uploadOverpaymentAttachment.useMutation({
      retry: false,
    });

  const handleSearch = useCallback(() => {
    setSearch(searchInput);
    setPage(1);
  }, [searchInput]);

  const selectWork = (next: string) => {
    const selected: WalletWork = next === "history" ? "history" : "overpayment";
    setWork(selected);
    syncWalletWorkHash(selected);
  };
  useEffect(() => {
    const onHashChange = () => {
      const next = walletWorkFromHash(window.location.hash);
      if (next === work) return;
      if (
        workspaceState.busy ||
        approveMutation.isPending ||
        rejectMutation.isPending ||
        rejectId !== null ||
        proofImageUrl !== null ||
        (work === "overpayment" && !canLeave())
      ) {
        syncWalletWorkHash(work);
        return;
      }
      setWork(next);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [
    work,
    workspaceState.busy,
    approveMutation.isPending,
    rejectMutation.isPending,
    rejectId,
    proofImageUrl,
    canLeave,
  ]);

  const items = data?.data ?? [];
  const total = data?.total ?? 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">錢包管理</h1>
          <p className="text-muted-foreground">
            <UiText
              id="copy.46cf3d08fe8f5682e0a0"
              fallback={"核對原溢繳結轉、提款與歷史交易；點數沿用原流程"}
            />
          </p>
        </div>
      </div>

      {workspaceState.pending && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3"
        >
          溢繳結果待確認，原來源持續鎖定；請返回「溢繳轉入錢包」只查原收據，勿重新送出。
        </p>
      )}
      <AdminWorkSections
        active={work}
        onSelect={selectWork}
        beforeSelect={(_next, current) =>
          current === "overpayment" ? canLeave() : true
        }
        disabled={
          workspaceState.busy ||
          approveMutation.isPending ||
          rejectMutation.isPending ||
          rejectId !== null ||
          proofImageUrl !== null
        }
        label="錢包工作"
        sections={[
          {
            id: "overpayment",
            label: "溢繳轉入錢包",
            content: (
              <AdminCashOverpayment1211
                key={`cash:${auth.user?.id ?? "none"}:${auth.sessionScope.epoch}`}
                onWorkspaceStateChange={setWorkspaceState}
                onReturnToHistory={() => selectWork("history")}
                actor={{
                  id: auth.user?.id ?? 0,
                  role: auth.user?.role ?? "",
                  isActive: auth.user?.isActive === true,
                }}
                sessionScope={auth.sessionScope}
                isCurrentSession={auth.isCurrentSession}
                api={{
                  resolveOverpayment: input =>
                    utils.cashWallet.resolveOverpayment.fetch(input, {
                      staleTime: 0,
                    }),
                  uploadOverpaymentAttachment: input =>
                    uploadOverpaymentAttachment.mutateAsync(input),
                  previewResolvedOverpayment: input =>
                    utils.cashWallet.previewResolvedOverpayment.fetch(input, {
                      staleTime: 0,
                    }),
                  creditResolvedOverpayment: input =>
                    creditOverpayment.mutateAsync(input),
                  readOverpaymentAttachment: input =>
                    utils.cashWallet.readOverpaymentAttachment.fetch(input, {
                      staleTime: 0,
                    }),
                  adminOperationReceipt: input =>
                    utils.cashWallet.adminOperationReceipt.fetch(input, {
                      staleTime: 0,
                    }),
                }}
              />
            ),
          },
          {
            id: "history",
            label: "交易紀錄",
            content: (
              <>
                <AdminRuleHelp title="已停用入口與歷史查閱">
                  <UiText
                    id="copy.af38f7c74a1bd20c56d2"
                    fallback={
                      "舊現金通用調整與儲值核款入口已停用。歷史紀錄保留查閱，不可將儲值重新核款作溢繳結轉；點數規則與開關不變。"
                    }
                  />
                </AdminRuleHelp>

                {/* Search Bar */}
                <div className="flex gap-2">
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="搜尋用戶姓名、會員編號、交易 ID..."
                      className="pl-8"
                      value={searchInput}
                      onChange={e => setSearchInput(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && handleSearch()}
                    />
                  </div>
                  <Button variant="outline" onClick={handleSearch}>
                    搜尋
                  </Button>
                  {search && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setSearch("");
                        setSearchInput("");
                        setPage(1);
                      }}
                    >
                      清除
                    </Button>
                  )}
                </div>

                {/* Status Filter */}
                <div className="flex gap-2 flex-wrap">
                  <Button
                    variant={!statusFilter ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      setStatusFilter(undefined);
                      setPage(1);
                    }}
                  >
                    全部
                  </Button>
                  {Object.entries(TX_STATUS_MAP).map(([key, { label }]) => (
                    <Button
                      key={key}
                      variant={statusFilter === key ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        setStatusFilter(key);
                        setPage(1);
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>

                {/* Type Filter */}
                <div className="flex gap-2 flex-wrap items-center">
                  <span className="text-xs text-muted-foreground">類型：</span>
                  <Button
                    variant={!typeFilter ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => {
                      setTypeFilter(undefined);
                      setPage(1);
                    }}
                  >
                    全部
                  </Button>
                  {Object.entries(TX_TYPE_MAP).map(([key, label]) => (
                    <Button
                      key={key}
                      variant={typeFilter === key ? "default" : "outline"}
                      size="sm"
                      className={
                        key === "ADMIN_ADJUST"
                          ? "border-orange-400 text-orange-600 hover:bg-orange-50"
                          : ""
                      }
                      onClick={() => {
                        setTypeFilter(typeFilter === key ? undefined : key);
                        setPage(1);
                      }}
                    >
                      {label}
                      {key === "ADMIN_ADJUST" && (
                        <span className="ml-1 text-[10px] bg-orange-100 text-orange-600 px-1 rounded">
                          稽核
                        </span>
                      )}
                    </Button>
                  ))}
                </div>

                {/* Table */}
                {isLoading ? (
                  <div className="flex justify-center py-20">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  </div>
                ) : isError ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-8 text-center">
                    <p className="font-medium text-destructive">
                      無法載入錢包交易紀錄
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {listError?.message || "請確認網路連線後再試一次。"}
                    </p>
                    <Button
                      variant="outline"
                      className="mt-4"
                      onClick={() => refetchTransactions()}
                    >
                      重新載入
                    </Button>
                  </div>
                ) : items.length > 0 ? (
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50">
                        <tr className="border-b text-left">
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            ID
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            用戶
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            類型
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            金額
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            狀態
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            憑證
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            備註
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            時間
                          </th>
                          <th className="px-3 py-2.5 font-medium text-muted-foreground">
                            操作
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map(tx => (
                          <tr
                            key={tx.id}
                            className="border-b hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-3 py-3 text-muted-foreground text-xs font-mono">
                              #{tx.id}
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium text-sm">
                                {tx.userName ?? "—"}
                              </div>
                              {tx.memberNo && (
                                <div className="text-xs text-muted-foreground font-mono">
                                  {tx.memberNo}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full font-medium ${TX_TYPE_COLOR[tx.type] ?? "bg-gray-100 text-gray-700"}`}
                              >
                                {TX_TYPE_MAP[tx.type] ?? tx.type}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`font-semibold ${Number(tx.amount) >= 0 ? "text-green-600" : "text-red-600"}`}
                              >
                                {Number(tx.amount) >= 0 ? "+" : ""}NT${" "}
                                {formatMoney(tx.amount)}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`text-xs px-2 py-0.5 rounded-full ${TX_STATUS_MAP[tx.status]?.color ?? "bg-gray-100 text-gray-700"}`}
                              >
                                {TX_STATUS_MAP[tx.status]?.label ?? tx.status}
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              {tx.proofImage ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProofImageUrl(tx.proofImage)
                                  }
                                  className="group relative flex items-center gap-1 text-blue-600 hover:text-blue-800 transition-colors"
                                  title="點擊查看憑證"
                                >
                                  <img
                                    src={tx.proofImage}
                                    alt="轉帳憑證"
                                    className="h-10 w-10 object-cover rounded border border-border group-hover:border-blue-400 transition-colors"
                                    onError={e => {
                                      (
                                        e.target as HTMLImageElement
                                      ).style.display = "none";
                                    }}
                                  />
                                  <ZoomIn className="h-3.5 w-3.5 opacity-70" />
                                </button>
                              ) : (
                                <span className="text-muted-foreground/50 flex items-center gap-1 text-xs">
                                  <ImageIcon className="h-3.5 w-3.5" />無
                                </span>
                              )}
                            </td>
                            <td
                              className="px-3 py-3 text-muted-foreground text-xs max-w-[150px] truncate"
                              title={tx.note ?? tx.description ?? ""}
                            >
                              {tx.note || tx.description || "—"}
                            </td>
                            <td className="px-3 py-3 text-muted-foreground text-xs whitespace-nowrap">
                              {formatDateShort(tx.createdAt)}
                            </td>
                            <td className="px-3 py-3">
                              {tx.status === "PENDING" &&
                                tx.type === "WITHDRAWAL" && (
                                  <div className="flex gap-1">
                                    <Button
                                      variant="ghost"
                                      className="min-h-11 whitespace-normal text-green-600 hover:text-green-700 hover:bg-green-50"
                                      title="核准提款"
                                      aria-label="核准提款"
                                      disabled={approveMutation.isPending}
                                      onClick={() => {
                                        if (
                                          confirm(
                                            "確定核准此提款交易？核准後將依原提款流程處理。"
                                          )
                                        )
                                          approveMutation.mutate({ id: tx.id });
                                      }}
                                    >
                                      {approveMutation.isPending ? (
                                        <Loader2 className="h-4 w-4 animate-spin" />
                                      ) : (
                                        <CheckCircle className="h-4 w-4" />
                                      )}
                                      核准提款
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      className="min-h-11 whitespace-normal text-destructive hover:bg-destructive/10"
                                      title="拒絕提款"
                                      aria-label="拒絕提款"
                                      onClick={() => setRejectId(tx.id)}
                                    >
                                      <XCircle className="h-4 w-4" />
                                      拒絕提款
                                    </Button>
                                  </div>
                                )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <div className="px-3 py-2 border-t bg-muted/20">
                      <PaginationBar
                        page={page}
                        total={total}
                        limit={20}
                        onPageChange={setPage}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-20 border border-dashed rounded-lg">
                    <Wallet className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
                    <p className="text-muted-foreground">暫無交易紀錄</p>
                  </div>
                )}

                {/* Reject Dialog */}
                <Dialog
                  open={rejectId !== null}
                  onOpenChange={o => {
                    if (!o) {
                      setRejectId(null);
                      setRejectReason("");
                    }
                  }}
                >
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>拒絕交易</DialogTitle>
                    </DialogHeader>
                    <div>
                      <Label>拒絕原因</Label>
                      <Textarea
                        className="mt-1.5"
                        value={rejectReason}
                        onChange={e => setRejectReason(e.target.value)}
                        placeholder="請填寫拒絕原因（選填）..."
                      />
                    </div>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline">取消</Button>
                      </DialogClose>
                      <Button
                        variant="destructive"
                        onClick={() => {
                          rejectMutation.mutate({
                            id: rejectId!,
                            reason: rejectReason || undefined,
                          });
                        }}
                        disabled={rejectMutation.isPending}
                      >
                        {rejectMutation.isPending && (
                          <Loader2 className="h-4 w-4 animate-spin mr-1" />
                        )}
                        確認拒絕
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                {/* Proof Image Lightbox */}
                <Dialog
                  open={proofImageUrl !== null}
                  onOpenChange={o => {
                    if (!o) setProofImageUrl(null);
                  }}
                >
                  <DialogContent className="max-w-2xl">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <ImageIcon className="h-4 w-4" />
                        轉帳憑證
                      </DialogTitle>
                    </DialogHeader>
                    {proofImageUrl && (
                      <div className="flex justify-center">
                        <img
                          src={proofImageUrl}
                          alt="轉帳憑證"
                          className="max-h-[70vh] max-w-full object-contain rounded-lg border border-border"
                        />
                      </div>
                    )}
                    <DialogFooter>
                      <Button variant="outline" asChild>
                        <a
                          href={proofImageUrl ?? "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          在新分頁開啟
                        </a>
                      </Button>
                      <DialogClose asChild>
                        <Button>關閉</Button>
                      </DialogClose>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </>
            ),
          },
        ]}
      />
    </div>
  );
}
