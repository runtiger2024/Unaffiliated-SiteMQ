/**
 * 共用狀態徽章元件
 * 整合所有頁面中重複的狀態顯示邏輯
 */
import { cn } from "@/lib/utils";
import {
  PACKAGE_STATUS_MAP,
  SHIPMENT_STATUS_MAP,
  FURNITURE_STATUS_MAP,
  TX_STATUS_MAP,
  TRANSFER_STATUS_MAP,
} from "@/lib/statusMaps";
import { Badge } from "@/components/ui/badge";
import { INVOICE_STATUS_MAP, PAYMENT_STATUS_MAP } from "@/lib/statusMaps";

interface StatusBadgeProps {
  status: string;
  type: "package" | "shipment" | "furniture" | "transaction" | "transfer" | "invoice" | "payment";
  className?: string;
}

export function StatusBadge({ status, type, className }: StatusBadgeProps) {
  const maps = {
    package: PACKAGE_STATUS_MAP,
    shipment: SHIPMENT_STATUS_MAP,
    furniture: FURNITURE_STATUS_MAP,
    transaction: TX_STATUS_MAP,
    transfer: TRANSFER_STATUS_MAP,
    invoice: null,
    payment: null,
  };

  // Invoice and Payment use Badge variant
  if (type === "invoice") {
    const info = INVOICE_STATUS_MAP[status] ?? { label: status, variant: "outline" as const };
    return <Badge variant={info.variant} className={className}>{info.label}</Badge>;
  }
  if (type === "payment") {
    const info = PAYMENT_STATUS_MAP[status] ?? { label: status, variant: "outline" as const };
    return <Badge variant={info.variant} className={className}>{info.label}</Badge>;
  }

  const map = maps[type] as Record<string, { label: string; color: string }>;
  const info = map?.[status] ?? { label: status, color: "bg-gray-100 text-gray-700" };

  return (
    <span
      className={cn(
        "inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium",
        info.color,
        className
      )}
    >
      {info.label}
    </span>
  );
}

/**
 * 共用分頁元件
 * 整合所有頁面中重複的分頁邏輯
 */
interface PaginationBarProps {
  page: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function PaginationBar({ page, total, limit, onPageChange, className }: PaginationBarProps) {
  const totalPages = Math.ceil(total / limit);
  if (totalPages <= 1) return null;

  return (
    <div className={cn("flex items-center justify-between text-sm text-muted-foreground", className)}>
      <span>共 {total} 筆，第 {page} / {totalPages} 頁</span>
      <div className="flex gap-1">
        <button
          onClick={() => onPageChange(1)}
          disabled={page <= 1}
          className="px-2 py-1 rounded border border-border hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
        >
          «
        </button>
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="px-2 py-1 rounded border border-border hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ‹
        </button>
        {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
          let p: number;
          if (totalPages <= 5) {
            p = i + 1;
          } else if (page <= 3) {
            p = i + 1;
          } else if (page >= totalPages - 2) {
            p = totalPages - 4 + i;
          } else {
            p = page - 2 + i;
          }
          return (
            <button
              key={p}
              onClick={() => onPageChange(p)}
              className={cn(
                "px-2.5 py-1 rounded border text-xs",
                p === page
                  ? "bg-primary text-primary-foreground border-primary"
                  : "border-border hover:bg-accent"
              )}
            >
              {p}
            </button>
          );
        })}
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="px-2 py-1 rounded border border-border hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ›
        </button>
        <button
          onClick={() => onPageChange(totalPages)}
          disabled={page >= totalPages}
          className="px-2 py-1 rounded border border-border hover:bg-accent disabled:opacity-40 disabled:cursor-not-allowed"
        >
          »
        </button>
      </div>
    </div>
  );
}

/**
 * 共用確認刪除對話框
 */
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  variant?: "destructive" | "default";
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title = "確認操作",
  description = "此操作無法復原，確定要繼續嗎？",
  confirmLabel = "確認",
  cancelLabel = "取消",
  onConfirm,
  variant = "destructive",
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={variant === "destructive" ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : ""}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/**
 * 共用空狀態元件
 */
import { LucideIcon } from "lucide-react";

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-12 text-center", className)}>
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
          <Icon className="w-6 h-6 text-muted-foreground" />
        </div>
      )}
      <p className="text-sm font-medium text-foreground mb-1">{title}</p>
      {description && <p className="text-xs text-muted-foreground mb-4">{description}</p>}
      {action}
    </div>
  );
}
