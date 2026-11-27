import { useLanguage, type Language } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Languages } from "lucide-react";

const LANGUAGES: { code: Language; label: string; shortLabel: string }[] = [
  { code: "zh-TW", label: "繁體中文", shortLabel: "繁" },
  { code: "zh-CN", label: "简体中文", shortLabel: "简" },
];
interface LanguageSwitcherProps { variant?: "compact" | "full"; className?: string }

/** Shared menu items for navbar and both dashboards; labels intentionally keep both scripts. */
export function LanguageMenuItems() {
  const { language, setLanguage } = useLanguage();
  return <DropdownMenuRadioGroup value={language} onValueChange={value => {
    if (value === "zh-TW" || value === "zh-CN") setLanguage(value);
  }} data-language-skip="">
    {LANGUAGES.map(lang => <DropdownMenuRadioItem key={lang.code} value={lang.code} lang={lang.code} className="cursor-pointer">
      {lang.label}
    </DropdownMenuRadioItem>)}
  </DropdownMenuRadioGroup>;
}

export function LanguageSwitcher({ variant = "compact", className }: LanguageSwitcherProps) {
  const { language } = useLanguage();
  const current = LANGUAGES.find(item => item.code === language) ?? LANGUAGES[0];
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button variant="ghost" size={variant === "compact" ? "sm" : "default"}
        className={className} title="切換語言" aria-label="切換語言" data-testid="language-switcher">
        <Languages className="h-4 w-4" aria-hidden="true" />
        <span className="ml-1 text-xs font-medium" data-language-skip="" lang={language}>
          {variant === "compact" ? current.shortLabel : current.label}
        </span>
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="min-w-[144px]" aria-label="語言">
      <LanguageMenuItems />
    </DropdownMenuContent>
  </DropdownMenu>;
}
