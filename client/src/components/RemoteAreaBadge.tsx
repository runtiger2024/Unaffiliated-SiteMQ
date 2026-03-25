import { MapPin, AlertTriangle, Ship, Mountain, CheckCircle2 } from "lucide-react";

interface RemoteAreaBadgeProps {
  isRemote: boolean;
  level: "normal" | "remote_1" | "remote_2" | "island";
  label: string;
  fee: number;
  matchedCity?: string | null;
  matchedDistrict?: string | null;
  confidence: "high" | "medium" | "low";
  compact?: boolean;
}

const LEVEL_CONFIG = {
  normal: {
    bg: "bg-emerald-50 border-emerald-200",
    text: "text-emerald-700",
    icon: CheckCircle2,
    iconColor: "text-emerald-500",
  },
  remote_1: {
    bg: "bg-amber-50 border-amber-200",
    text: "text-amber-700",
    icon: Mountain,
    iconColor: "text-amber-500",
  },
  remote_2: {
    bg: "bg-orange-50 border-orange-200",
    text: "text-orange-700",
    icon: MapPin,
    iconColor: "text-orange-500",
  },
  island: {
    bg: "bg-red-50 border-red-200",
    text: "text-red-700",
    icon: Ship,
    iconColor: "text-red-500",
  },
};

export function RemoteAreaBadge({
  isRemote,
  level,
  label,
  fee,
  matchedCity,
  matchedDistrict,
  confidence,
  compact = false,
}: RemoteAreaBadgeProps) {
  const config = LEVEL_CONFIG[level] || LEVEL_CONFIG.normal;
  const Icon = config.icon;

  if (compact) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border ${config.bg} ${config.text}`}
      >
        <Icon className="h-3 w-3" />
        {label}
        {fee > 0 && <span className="font-mono">+${fee}/方</span>}
      </span>
    );
  }

  return (
    <div className={`flex items-start gap-2.5 p-3 rounded-lg border ${config.bg}`}>
      <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${config.iconColor}`} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`text-sm font-medium ${config.text}`}>{label}</span>
          {fee > 0 && (
            <span className={`text-xs font-mono px-1.5 py-0.5 rounded ${config.bg} ${config.text} border`}>
              +NT${fee.toLocaleString()}/方
            </span>
          )}
          {confidence === "low" && (
            <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
              <AlertTriangle className="h-3 w-3" />
              需確認
            </span>
          )}
        </div>
        {(matchedCity || matchedDistrict) && (
          <p className="text-xs text-muted-foreground mt-0.5">
            判別結果：{matchedCity || ""}{matchedDistrict || ""}
          </p>
        )}
        {isRemote && (
          <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 flex items-center gap-1">
            <AlertTriangle className="h-3 w-3 flex-shrink-0" />
            偏遠地區派送費僅供參考，實際費用依客服提供為準
          </p>
        )}
      </div>
    </div>
  );
}
