import { TW_ZIPCODE_MAP } from "./remoteAreaData";

/** Parsing only: preserve the exact customer's address in forms and storage. */
export function normalizeTaiwanAddress(value: string): string {
  return value.replace(/[０-９]/g, digit => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)).replace(/[－–—]/g, "-").replace(/臺/g, "台").replace(/南莊/g, "南庄").trim();
}
/** Postal separators are presentation only; callers must retain the original address. */
export function normalizeTaiwanPostalCode(value: string): string | null {
  const postal = normalizeTaiwanAddress(value);
  return /^(?:\d{3}|\d{5}|\d{6}|\d{3}[\s-]+\d{2,3})$/.test(postal) ? postal.replace(/[\s-]/g, "") : null;
}
export function taiwanAddressPostalPrefix(value: string): string | null {
  const prefix = /^(\d{3}(?:[\s-]+\d{2,3}|\d{2,3})?)(?=[\s,，、()（）]|[\u4e00-\u9fff]|$)/.exec(normalizeTaiwanAddress(value))?.[1];
  return prefix ? normalizeTaiwanPostalCode(prefix) : null;
}
const administrativeAreas = [
  ...Object.values(TW_ZIPCODE_MAP),
  ...["東區", "北區", "香山區"].map(district => ({ city: "新竹市", district })),
  ...["東區", "西區"].map(district => ({ city: "嘉義市", district })),
].sort((a, b) => b.city.length - a.city.length || b.district.length - a.district.length);
/** Require a known county/city + district and an actual house number, never a village or road format.
 * Administrative names come from the existing postal table, not a greedy county/district regex.
 * Number-only district tails (e.g. 水里鄉十二之三號) and Chinese house numbers are valid. */
export function hasTaiwanDeliveryDetail(value: string): boolean {
  const address = normalizeTaiwanAddress(value).replace(/^\d{3}(?:[\s-]+\d{2,3}|\d{2,3})?(?=[\s,，、()（）]|[\u4e00-\u9fff]|$)/, "").replace(/[\s,，、()（）]/g, "");
  const admin = administrativeAreas.find(({ city, district }) => address.startsWith(normalizeTaiwanAddress(city) + normalizeTaiwanAddress(district)));
  if (!admin) return false;
  const detail = address.slice(normalizeTaiwanAddress(admin.city).length + normalizeTaiwanAddress(admin.district).length);
  return /[一二三四五六七八九十百千零〇兩\d]+(?:[之-][一二三四五六七八九十百千零〇兩\d]+)*號/.test(detail);
}
