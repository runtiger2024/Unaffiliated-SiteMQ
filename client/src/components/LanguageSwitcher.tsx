/**
 * LanguageSwitcher.tsx
 * 語言切換按鈕，支援兩種顯示模式：
 * - compact: 只顯示圖示 + 短標籤（用於導覽列）
 * - full: 顯示完整下拉選單（用於設定頁面）
 */
import { useLanguage, type Language } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Languages } from "lucide-react";

const LANGUAGES: { code: Language; label: string; shortLabel: string }[] = [
  { code: "zh-TW", label: "繁體中文", shortLabel: "繁" },
  { code: "zh-CN", label: "简体中文", shortLabel: "简" },
];

interface LanguageSwitcherProps {
  /** compact: icon + short label (for navbar); full: dropdown with full labels */
  variant?: "compact" | "full";
  className?: string;
}

export function LanguageSwitcher({ variant = "compact", className }: LanguageSwitcherProps) {
  const { language, setLanguage } = useLanguage();
  const current = LANGUAGES.find((l) => l.code === language) ?? LANGUAGES[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size={variant === "compact" ? "sm" : "default"}
          className={className}
          title={variant === "compact" ? "切換語言" : undefined}
        >
          <Languages className="h-4 w-4" />
          <span className="ml-1 text-xs font-medium">
            {variant === "compact" ? current.shortLabel : current.label}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[120px]">
        {LANGUAGES.map((lang) => (
          <DropdownMenuItem
            key={lang.code}
            onClick={() => setLanguage(lang.code)}
            className={language === lang.code ? "font-semibold text-primary" : ""}
          >
            {lang.label}
            {language === lang.code && (
              <span className="ml-auto text-primary">✓</span>
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
