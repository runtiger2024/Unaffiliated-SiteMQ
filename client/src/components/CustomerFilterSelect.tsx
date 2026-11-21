import { useId } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type CustomerFilterOption<T extends string = string> = { value: T; label: string; count?: number | null; disabled?: boolean };
export function CustomerFilterSelect<T extends string>({ label, value, options, onChange, disabled = false }: {
  label: string; value: T; options: readonly CustomerFilterOption<T>[]; onChange: (value: T) => void; disabled?: boolean;
}) {
  const id = useId();
  // Radix reserves the empty string; index encoding keeps every original value, including ''.
  const index = options.findIndex(option => option.value === value);
  return <div className="w-full max-w-sm space-y-1.5">
    <label htmlFor={id} className="text-sm font-medium">{label}</label>
    <Select value={index < 0 ? "" : `option-${index}`} disabled={disabled} onValueChange={encoded => {
      const option = options[Number(encoded.replace(/^option-/, ""))];
      if (!disabled && option && !option.disabled && option.value !== value) onChange(option.value);
    }}>
      <SelectTrigger id={id} aria-label={label} className="min-h-11 h-auto text-base"><SelectValue placeholder="請選擇" /></SelectTrigger>
      <SelectContent>{options.map((option, i) => <SelectItem key={option.value} value={`option-${i}`} disabled={option.disabled} className="min-h-11 text-base">
        {option.label}{option.count === null || option.count === undefined ? "" : `（${option.count}）`}
      </SelectItem>)}</SelectContent>
    </Select>
  </div>;
}
