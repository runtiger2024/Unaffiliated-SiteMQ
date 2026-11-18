/** Parsing only: preserve the exact customer's address in forms and storage. */
export function normalizeTaiwanAddress(value: string): string {
  return value.replace(/[０-９]/g, digit => String.fromCharCode(digit.charCodeAt(0) - 0xfee0)).replace(/臺/g, "台").replace(/南莊/g, "南庄").trim();
}
/** Shipment delivery needs administrative text and a house number, not only a ZIP/road/floor.
 * Rural village/settlement addresses need not contain 路 or 街; Chinese house numbers are valid. */
export function hasTaiwanDeliveryDetail(value: string): boolean {
  const address = normalizeTaiwanAddress(value).replace(/[\s,，、()（）]/g, "").replace(/^\d{3}(?:\d{2,3})?/, "");
  const tail = /^[\u4e00-\u9fff]{2,3}[縣市](.+)$/.exec(address)?.[1];
  const detail = tail && /^[\u4e00-\u9fff]{1,4}?[區鄉鎮市](.+)$/.exec(tail)?.[1];
  return !!detail && /[\u4e00-\u9fff][\u4e00-\u9fff\d-]*[一二三四五六七八九十百千零〇兩\d]+(?:[之-][一二三四五六七八九十百千零〇兩\d]+)*號/.test(detail);
}
