import { MapPin, AlertTriangle, Ship, Mountain, CheckCircle2 } from "lucide-react";
import { isRemoteResultUsable } from "@shared/remoteDeliveryConfig";
import { customerDeliveryArea, customerDeliveryConfirmation } from "@shared/remoteDeliveryCustomerCopy";
import { RemoteDeliveryNotice } from "@/components/RemoteDeliveryControls";

interface RemoteAreaBadgeProps {
  isRemote: boolean;
  level: "normal" | "remote_1" | "remote_2" | "island";
  label: string;
  fee: number;
  matchedCity?: string | null;
  matchedDistrict?: string | null;
  confidence: "high" | "medium" | "low";
  matchMethod?: string;
  resolutionStatus?: string;
  requiresConfirmation?: boolean;
  reason?: string;
  compact?: boolean;
}

const LEVEL_CONFIG = {
  normal: { bg: "bg-emerald-50 border-emerald-200", text: "text-emerald-700", icon: CheckCircle2 },
  remote_1: { bg: "bg-amber-50 border-amber-200", text: "text-amber-800", icon: Mountain },
  remote_2: { bg: "bg-orange-50 border-orange-200", text: "text-orange-800", icon: MapPin },
  island: { bg: "bg-red-50 border-red-200", text: "text-red-800", icon: Ship },
};

export function RemoteAreaBadge(props: RemoteAreaBadgeProps) {
  const { level, fee, matchedCity, matchedDistrict, confidence, compact = false } = props;
  // Existing consumers may omit matchMethod; confidence remains a necessary legacy guard.
  const usable = isRemoteResultUsable({ ...props, matchMethod: props.matchMethod ?? (confidence === "low" ? "none" : "address_parse") })
    && Number.isFinite(fee) && fee >= 0;
  const config = usable ? LEVEL_CONFIG[level] || LEVEL_CONFIG.remote_1 : LEVEL_CONFIG.remote_1;
  const Icon = usable ? config.icon : AlertTriangle;
  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <div className={`flex items-start gap-2.5 rounded-lg border p-3 ${config.bg} ${config.text}`}>
        <Icon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className={compact ? "text-sm font-medium leading-6" : "text-base font-semibold leading-6"}>
            {usable ? fee > 0 ? `偏遠地區派送費 NT$${fee.toLocaleString()}／方起` : "一般地區，無偏遠加收" : "派送費尚未確認"}
          </p>
          {(matchedCity || matchedDistrict) && <p className="mt-1 text-sm">派送地區：{customerDeliveryArea({ matchedCity, matchedDistrict })}</p>}
          {!usable && <p className="mt-1 text-sm leading-6">{customerDeliveryConfirmation()}</p>}
        </div>
      </div>
      <RemoteDeliveryNotice />
    </div>
  );
}
