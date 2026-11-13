import { useState, useEffect, useId, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { RemoteDeliveryNotice } from "@/components/RemoteDeliveryControls";
import { useRemoteDeliveryDetection } from "@/hooks/useRemoteDeliveryDetection";
import { usableAddressCallback } from "@/lib/remoteDeliveryUi";
import { Loader2 } from "lucide-react";

interface AddressInputProps {
  defaultAddress?: string;
  onAddressChange?: (fullAddress: string) => void;
  /** null means unknown/loading/error, never confirmed free delivery. */
  onRemoteDetected?: (result: {
    isRemote: boolean;
    level: string;
    fee: number;
    label: string;
    resolutionStatus?: string;
    requiresConfirmation?: boolean;
  } | null) => void;
  required?: boolean;
  name?: string;
  showRemoteBadge?: boolean;
  compact?: boolean;
  className?: string;
}

export function AddressInput({ defaultAddress = "", onAddressChange, onRemoteDetected, required = false, name = "address", showRemoteBadge = true, compact = false, className = "" }: AddressInputProps) {
  const id = useId();
  const parsedDefault = parseDefaultAddress(defaultAddress);
  const [selectedCity, setSelectedCity] = useState(parsedDefault.city);
  const [selectedDistrict, setSelectedDistrict] = useState(parsedDefault.district);
  const [streetAddress, setStreetAddress] = useState(parsedDefault.street);
  const [fullAddress, setFullAddress] = useState(defaultAddress);
  const { data: cities } = trpc.calculator.getCities.useQuery();
  const { data: districts } = trpc.calculator.getDistricts.useQuery({ city: selectedCity }, { enabled: !!selectedCity });
  const address = compact ? fullAddress : [selectedCity, selectedDistrict, streetAddress].filter(Boolean).join("");
  const detection = useRemoteDeliveryDetection(address);
  const remoteResult = detection.result;
  const callbackRef = useRef({ onAddressChange, onRemoteDetected });
  callbackRef.current = { onAddressChange, onRemoteDetected };

  useEffect(() => { callbackRef.current.onAddressChange?.(address); }, [address]);
  useEffect(() => {
    callbackRef.current.onRemoteDetected?.(usableAddressCallback(remoteResult));
  }, [address, remoteResult]);

  const onEdit = () => {
    detection.invalidate();
    // Notify legacy consumers synchronously, before any new network response can arrive.
    callbackRef.current.onRemoteDetected?.(null);
  };
  const selectedZipCode = districts?.find(d => d.district === selectedDistrict)?.zipCode || "";
  const remoteStatus = showRemoteBadge && (
    <div id={`${id}-status`} className="space-y-2" aria-live="polite" role="status">
      {detection.detecting ? <p className="text-sm leading-6">正在判別地址，派送費尚未確認。</p> : detection.error ? <p className="text-sm leading-6 text-amber-800">地址判別失敗，請重新輸入或由客服確認派送費；不是確認免收。</p> : !remoteResult && address ? <p className="text-sm leading-6">派送費尚未確認，請補充縣市區域或郵遞區號。</p> : null}
      {remoteResult ? <RemoteAreaBadge {...remoteResult} /> : <RemoteDeliveryNotice />}
    </div>
  );

  if (compact) {
    return (
      <div className={`space-y-2 ${className}`}>
        <Label htmlFor={`${id}-address`} className="text-base">派送地址{required && "（必填）"}</Label>
        <div className="relative">
          <Textarea id={`${id}-address`} name={name} value={fullAddress} onChange={e => { onEdit(); setFullAddress(e.target.value); }} placeholder="請輸入完整地址（含郵遞區號或縣市區域）" required={required} aria-describedby={showRemoteBadge ? `${id}-status` : undefined} autoComplete="street-address" className="pr-8 text-base" />
          {detection.detecting && <Loader2 aria-hidden="true" className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />}
        </div>
        {remoteStatus}
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor={`${id}-city`} className="mb-1 block text-sm">縣市</Label>
          <Select value={selectedCity} onValueChange={value => { onEdit(); setSelectedCity(value); setSelectedDistrict(""); }}>
            <SelectTrigger id={`${id}-city`} className="min-h-11 text-base" aria-describedby={showRemoteBadge ? `${id}-status` : undefined}><SelectValue placeholder="選擇縣市" /></SelectTrigger>
            <SelectContent>{(cities || []).map(city => <SelectItem key={city} value={city}>{city}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${id}-district`} className="mb-1 block text-sm">鄉鎮市區{selectedZipCode && <span className="ml-1 font-mono text-primary">({selectedZipCode})</span>}</Label>
          <Select value={selectedDistrict} onValueChange={value => { onEdit(); setSelectedDistrict(value); }} disabled={!selectedCity}>
            <SelectTrigger id={`${id}-district`} className="min-h-11 text-base" aria-describedby={showRemoteBadge ? `${id}-status` : undefined}><SelectValue placeholder={selectedCity ? "選擇鄉鎮市區" : "請先選擇縣市"} /></SelectTrigger>
            <SelectContent>{(districts || []).map(d => <SelectItem key={`${d.zipCode}-${d.district}`} value={d.district}>{d.district} ({d.zipCode})</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div>
        <Label htmlFor={`${id}-street`} className="mb-1 block text-sm">詳細地址{required && "（必填）"}</Label>
        <div className="relative">
          <Input id={`${id}-street`} value={streetAddress} onChange={e => { onEdit(); setStreetAddress(e.target.value); }} placeholder="路/街/巷/弄/號/樓" required={required} aria-describedby={showRemoteBadge ? `${id}-status` : undefined} autoComplete="street-address" className="min-h-11 text-base" />
          {detection.detecting && <Loader2 aria-hidden="true" className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
      </div>
      <input type="hidden" name={name} value={address} />
      {remoteStatus}
    </div>
  );
}

/** Preserve existing edit-mode administrative parsing, without treating it as pricing resolution. */
function parseDefaultAddress(address: string): { city: string; district: string; street: string } {
  if (!address) return { city: "", district: "", street: "" };
  let cleaned = address.replace(/^\s*\d{3,6}\s*/, "").trim().replace(/臺/g, "台");
  let city = "";
  let district = "";
  const cityMatch = cleaned.match(/^(台北市|新北市|桃園市|台中市|台南市|高雄市|基隆市|新竹市|嘉義市|宜蘭縣|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義縣|屏東縣|台東縣|花蓮縣|澎湖縣|金門縣|連江縣)/);
  if (cityMatch) { city = cityMatch[1]; cleaned = cleaned.slice(cityMatch[0].length); }
  const districtMatch = cleaned.match(/^(.{1,4}(?:區|鄉|鎮|市))/);
  if (districtMatch) { district = districtMatch[1]; cleaned = cleaned.slice(districtMatch[0].length); }
  return { city, district, street: cleaned.trim() };
}

export default AddressInput;
