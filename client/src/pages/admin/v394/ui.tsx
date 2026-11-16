import { useId, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2 } from "lucide-react";

export const actionClass = "min-h-11 whitespace-normal rounded-xl";
export function Field({
  label,
  value,
  onChange,
  type = "text",
  required = false,
  hint,
  multiline = false,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  hint?: string;
  multiline?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && " *"}
      </label>
      {multiline ? (
        <Textarea
          id={id}
          value={value}
          disabled={disabled}
          required={required}
          onChange={e => onChange(e.target.value)}
          className="min-h-28 text-base"
        />
      ) : (
        <Input
          id={id}
          type={type}
          value={value}
          disabled={disabled}
          required={required}
          onChange={e => onChange(e.target.value)}
          className="min-h-11 text-base"
        />
      )}
      {hint && (
        <p className="text-sm leading-6 text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}
export function Choice({
  label,
  value,
  onChange,
  children,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={e => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {children}
      </select>
    </div>
  );
}
export function Check({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
        className="h-5 w-5 accent-primary"
      />
      <span className="break-words">{label}</span>
    </label>
  );
}
export function Loading({ label = "載入中" }: { label?: string }) {
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-3 py-14 text-muted-foreground"
    >
      <Loader2 className="h-5 w-5 animate-spin text-primary" />
      {label}
    </div>
  );
}
export function Failure({
  message,
  retry,
}: {
  message: string;
  retry: () => void;
}) {
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <p role="alert" className="break-words text-destructive">
          {message}
        </p>
        <Button
          type="button"
          variant="outline"
          className={actionClass}
          onClick={retry}
        >
          重新載入
        </Button>
      </CardContent>
    </Card>
  );
}
export function Pager({
  page,
  hasMore,
  busy,
  onPage,
}: {
  page: number;
  hasMore: boolean;
  busy?: boolean;
  onPage: (page: number) => void;
}) {
  return (
    <nav
      aria-label="分頁"
      className="flex flex-wrap items-center justify-center gap-3"
    >
      <Button
        type="button"
        variant="outline"
        className={actionClass}
        disabled={page <= 1 || busy}
        onClick={() => onPage(page - 1)}
      >
        上一頁
      </Button>
      <span>第 {page} 頁</span>
      <Button
        type="button"
        variant="outline"
        className={actionClass}
        disabled={!hasMore || busy}
        onClick={() => onPage(page + 1)}
      >
        下一頁
      </Button>
    </nav>
  );
}
export function Info({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl bg-primary/5 p-4">
      <h3 className="font-semibold text-primary">{title}</h3>
      <div className="mt-2 space-y-1 break-words text-sm leading-6">
        {children}
      </div>
    </div>
  );
}
