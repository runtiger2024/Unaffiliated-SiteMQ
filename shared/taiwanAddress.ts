import { TW_ZIPCODE_MAP } from "./remoteAreaData";

/** Parsing/comparison only: callers must retain the exact input in forms and storage. */
export const normalizeTaiwanAddressGlyphs = (value: string): string => value.replace(/[０-９]/g, digit => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)).replace(/[－–—]/g, "-").replace(/臺/g, "台").replace(/南莊/g, "南庄").trim();
const normalizeGlyphs = normalizeTaiwanAddressGlyphs;
const postalPrefixPattern = /^(\d{3}(?:[\s-]+\d{2,3}|\d{2,3})?)(?=[\s,，、()（）]|[\u4e00-\u9fff]|$)/;
const compact = (value: string): string => normalizeGlyphs(value).replace(/[\s,，、()（）]/g, "");
const administrativeAreas = [
  ...Object.values(TW_ZIPCODE_MAP),
  ...["東區", "北區", "香山區"].map(district => ({ city: "新竹市", district })),
  ...["東區", "西區"].map(district => ({ city: "嘉義市", district })),
].map(({ city, district }) => ({ city: compact(city), district: compact(district) })).sort((a, b) => b.city.length - a.city.length || b.district.length - a.district.length);
const cityNames = Array.from(new Set(administrativeAreas.map(area => area.city)));
const districtNames = Array.from(new Set(administrativeAreas.map(area => area.district))).sort((a, b) => b.length - a.length);
// Derive only county-administered cities, never infer a county from a shared name stem.
const countyCityOwners = new Map<string, Set<string>>();
for (const { city, district } of administrativeAreas) {
  if (!city.endsWith("縣") || !district.endsWith("市") || cityNames.includes(district)) continue;
  const owners = countyCityOwners.get(district) ?? new Set<string>();
  owners.add(city); countyCityOwners.set(district, owners);
}
export function normalizeTaiwanAddress(value: string): string {
  const normalized = normalizeGlyphs(value);
  const postal = postalPrefixPattern.exec(normalized)?.[0] ?? "";
  const remainder = normalized.slice(postal.length);
  const body = compact(remainder);
  // An explicit top-level county/city is authoritative, even when contradictory.
  if (cityNames.some(city => body.startsWith(city))) return normalized;
  const district = Array.from(countyCityOwners.keys()).find(name => body.startsWith(name) && !/^[路街巷弄號段]/.test(body.slice(name.length)));
  const owners = district ? countyCityOwners.get(district) : undefined;
  if (!owners || owners.size !== 1) return normalized;
  // Preserve postal presentation and source text; only the returned comparison value is augmented.
  const leading = /^[\s,，、()（）]*/.exec(remainder)?.[0] ?? "";
  return `${postal}${leading}${Array.from(owners)[0]}${remainder.slice(leading.length)}`;
}
/** Postal separators are presentation only; callers must retain the original address. */
export function normalizeTaiwanPostalCode(value: string): string | null {
  const postal = normalizeGlyphs(value);
  return /^(?:\d{3}|\d{5}|\d{6}|\d{3}[\s-]+\d{2,3})$/.test(postal) ? postal.replace(/[\s-]/g, "") : null;
}
export function taiwanAddressPostalPrefix(value: string): string | null {
  const prefix = postalPrefixPattern.exec(normalizeGlyphs(value))?.[1];
  return prefix ? normalizeTaiwanPostalCode(prefix) : null;
}
/** Known county/city + district + house number. Never turn conflicting geography into a complete address. */
export function hasTaiwanDeliveryDetail(value: string): boolean {
  const canonical = normalizeTaiwanAddress(value);
  const postal = taiwanAddressPostalPrefix(canonical);
  const address = compact(canonical.replace(postalPrefixPattern, ""));
  const admin = administrativeAreas.find(({ city, district }) => address.startsWith(city + district));
  if (!admin) return false;
  if (postal) {
    const scope = TW_ZIPCODE_MAP[postal.slice(0, 3)];
    if (!scope || compact(scope.city) !== admin.city || (compact(scope.district) !== admin.district && compact(scope.district) !== admin.city)) return false;
  }
  const detail = address.slice(admin.city.length + admin.district.length);
  if (cityNames.some(name => detail.startsWith(name) && !/^[路街巷弄號段]/.test(detail.slice(name.length))) || districtNames.some(name => detail.startsWith(name) && !/^[路街巷弄號段]/.test(detail.slice(name.length)))) return false;
  return /[一二三四五六七八九十百千零〇兩\d]+(?:[之-][一二三四五六七八九十百千零〇兩\d]+)*號/.test(detail);
}
