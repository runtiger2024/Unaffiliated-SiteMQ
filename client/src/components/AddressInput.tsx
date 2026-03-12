import { useState, useEffect, useCallback, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RemoteAreaBadge } from "@/components/RemoteAreaBadge";
import { Loader2 } from "lucide-react";

interface AddressInputProps {
  /** 預設地址（編輯模式） */
  defaultAddress?: string;
  /** 地址變更回調 */
  onAddressChange?: (fullAddress: string) => void;
  /** 偏遠地區判別結果回調 */
  onRemoteDetected?: (result: {
    isRemote: boolean;
    level: string;
    fee: number;
    label: string;
  } | null) => void;
  /** 是否必填 */
  required?: boolean;
  /** 欄位名稱（用於 form name） */
  name?: string;
  /** 是否顯示偏遠地區提示 */
  showRemoteBadge?: boolean;
  /** 是否使用精簡模式（只有一個輸入框） */
  compact?: boolean;
  /** 額外的 className */
  className?: string;
}

export function AddressInput({
  defaultAddress = "",
  onAddressChange,
  onRemoteDetected,
  required = false,
  name = "address",
  showRemoteBadge = true,
  compact = false,
  className = "",
}: AddressInputProps) {
  // 解析預設地址
  const parsedDefault = parseDefaultAddress(defaultAddress);
  
  const [selectedCity, setSelectedCity] = useState(parsedDefault.city);
  const [selectedDistrict, setSelectedDistrict] = useState(parsedDefault.district);
  const [streetAddress, setStreetAddress] = useState(parsedDefault.street);
  const [fullAddress, setFullAddress] = useState(defaultAddress);
  const [detecting, setDetecting] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 取得縣市列表
  const { data: cities } = trpc.calculator.getCities.useQuery();
  // 取得鄉鎮市區列表
  const { data: districts } = trpc.calculator.getDistricts.useQuery(
    { city: selectedCity },
    { enabled: !!selectedCity }
  );

  // 偏遠地區判別
  const detectMutation = trpc.calculator.detectRemoteArea.useMutation();
  const [remoteResult, setRemoteResult] = useState<any>(null);

  // 組合完整地址
  const buildFullAddress = useCallback(() => {
    if (compact) return fullAddress;
    const parts = [selectedCity, selectedDistrict, streetAddress].filter(Boolean);
    return parts.join("");
  }, [selectedCity, selectedDistrict, streetAddress, compact, fullAddress]);

  // 當縣市/區域/街道變更時，自動判別偏遠地區
  useEffect(() => {
    const addr = compact ? fullAddress : buildFullAddress();
    
    if (onAddressChange) {
      onAddressChange(addr);
    }

    // 清除前一次的 debounce
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
    }

    if (addr.length < 3) {
      setRemoteResult(null);
      onRemoteDetected?.(null);
      return;
    }

    // Debounce 500ms
    debounceRef.current = setTimeout(async () => {
      setDetecting(true);
      try {
        const result = await detectMutation.mutateAsync({ address: addr });
        setRemoteResult(result);
        onRemoteDetected?.(result);
      } catch {
        setRemoteResult(null);
        onRemoteDetected?.(null);
      } finally {
        setDetecting(false);
      }
    }, 500);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCity, selectedDistrict, streetAddress, fullAddress, compact]);

  // 當選擇鄉鎮市區時，自動帶入郵遞區號
  const selectedZipCode = districts?.find(d => d.district === selectedDistrict)?.zipCode || "";

  if (compact) {
    return (
      <div className={className}>
        <div className="relative">
          <Textarea
            name={name}
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            placeholder="請輸入完整地址（含郵遞區號或縣市區域）"
            required={required}
            className="pr-8"
          />
          {detecting && (
            <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </div>
        {showRemoteBadge && remoteResult && remoteResult.matchMethod !== "none" && (
          <div className="mt-2">
            <RemoteAreaBadge
              isRemote={remoteResult.isRemote}
              level={remoteResult.level}
              label={remoteResult.label}
              fee={remoteResult.fee}
              matchedCity={remoteResult.matchedCity}
              matchedDistrict={remoteResult.matchedDistrict}
              confidence={remoteResult.confidence}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {/* 縣市 + 鄉鎮市區 選擇器 */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">縣市</Label>
          <Select value={selectedCity} onValueChange={(v) => { setSelectedCity(v); setSelectedDistrict(""); }}>
            <SelectTrigger>
              <SelectValue placeholder="選擇縣市" />
            </SelectTrigger>
            <SelectContent>
              {(cities || []).map((city) => (
                <SelectItem key={city} value={city}>{city}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">
            鄉鎮市區
            {selectedZipCode && <span className="ml-1 font-mono text-primary">({selectedZipCode})</span>}
          </Label>
          <Select value={selectedDistrict} onValueChange={setSelectedDistrict} disabled={!selectedCity}>
            <SelectTrigger>
              <SelectValue placeholder={selectedCity ? "選擇鄉鎮市區" : "請先選擇縣市"} />
            </SelectTrigger>
            <SelectContent>
              {(districts || []).map((d) => (
                <SelectItem key={d.zipCode} value={d.district}>
                  {d.district} ({d.zipCode})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 詳細地址 */}
      <div>
        <Label className="text-xs text-muted-foreground mb-1 block">詳細地址</Label>
        <div className="relative">
          <Input
            name={name}
            value={compact ? fullAddress : buildFullAddress()}
            readOnly
            className="hidden"
          />
          <Input
            value={streetAddress}
            onChange={(e) => setStreetAddress(e.target.value)}
            placeholder="路/街/巷/弄/號/樓"
            required={required}
          />
          {detecting && (
            <Loader2 className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
          )}
        </div>
      </div>

      {/* 隱藏欄位：完整地址 */}
      <input type="hidden" name={name} value={buildFullAddress()} />

      {/* 偏遠地區判別結果 */}
      {showRemoteBadge && remoteResult && remoteResult.matchMethod !== "none" && (
        <RemoteAreaBadge
          isRemote={remoteResult.isRemote}
          level={remoteResult.level}
          label={remoteResult.label}
          fee={remoteResult.fee}
          matchedCity={remoteResult.matchedCity}
          matchedDistrict={remoteResult.matchedDistrict}
          confidence={remoteResult.confidence}
        />
      )}
    </div>
  );
}

/**
 * 解析預設地址為 city / district / street
 */
function parseDefaultAddress(address: string): { city: string; district: string; street: string } {
  if (!address) return { city: "", district: "", street: "" };

  // 移除前面的郵遞區號
  let cleaned = address.replace(/^\s*\d{3,6}\s*/, "").trim();
  cleaned = cleaned.replace(/臺/g, "台");

  let city = "";
  let district = "";
  let street = "";

  // 匹配縣市
  const cityMatch = cleaned.match(
    /^(台北市|新北市|桃園市|台中市|台南市|高雄市|基隆市|新竹市|嘉義市|宜蘭縣|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義縣|屏東縣|台東縣|花蓮縣|澎湖縣|金門縣|連江縣)/
  );
  if (cityMatch) {
    city = cityMatch[1];
    cleaned = cleaned.slice(cityMatch[0].length);
  }

  // 匹配鄉鎮市區
  const districtMatch = cleaned.match(/^(.{1,4}(?:區|鄉|鎮|市))/);
  if (districtMatch) {
    district = districtMatch[1];
    cleaned = cleaned.slice(districtMatch[0].length);
  }

  street = cleaned.trim();

  return { city, district, street };
}

export default AddressInput;
