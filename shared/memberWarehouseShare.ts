import type { PublicWarehouse } from "./warehouse";
export const shareFields = ["memberNo", "recipient", "phone", "postalCode", "address"] as const;
export type ShareField = typeof shareFields[number];
export interface MemberWarehouseCard { warehouseId: number | null; warehouseName: string | null; values: Record<ShareField, string | null>; canExport: boolean }
const clean = (v: unknown): string | null => typeof v === "string" && v.trim() && !/[\u0000-\u001f\u007f]/.test(v) ? v.trim() : null;
export function warehouseRecipientForMember(recipient: string, memberNo: string | null | undefined): string | null {
  const official = clean(recipient), member = clean(memberNo);
  return official && member ? `小跑豬+${member}` : null;
}
const memberAddressLabel = '(?:套用|您的|你的|本人)?(?:會員編號|会员编号)';
const memberAddressSpace = '[ \\t\\u3000]*';
const bracketedMemberAddress = [
  ['\\{\\{', '\\}\\}'], ['\\[', '\\]'], ['［', '］'], ['【', '】'], ['\\(', '\\)'], ['（', '）'], ['\\{', '\\}'], ['｛', '｝'],
].map(([open, close]) => `${open}${memberAddressSpace}${memberAddressLabel}${memberAddressSpace}${close}`).join('|');
const memberAddressToken = new RegExp(`${bracketedMemberAddress}|${memberAddressLabel}`, 'g');
const bareMemberAddressToken = new RegExp(`^${memberAddressLabel}$`);
/** Project explicit member tokens only; keep literal addresses and stored templates untouched. */
export function warehouseAddressForMember(address: string, memberNo: string | null | undefined): string | null {
  if (!clean(address)) return null;
  const member = clean(memberNo); let requiresMember = false;
  const projected = address.replace(memberAddressToken, (token, offset: number, source: string) => {
    const before = source[offset - 1] ?? "", after = source[offset + token.length] ?? "";
    if (/[\[［【({（｛]/.test(before) || /[\]］】)}）｝]/.test(after)) return token;
    if (bareMemberAddressToken.test(token) && (/[A-Za-z0-9_\u3400-\u9fff]/.test(before + after) || /^[ \t\u3000]*[:：]/.test(source.slice(offset + token.length)))) return token;
    requiresMember = true;
    return member ?? "";
  });
  return requiresMember && !member ? null : projected;
}
/** Accept only currently authorized memberNo and selected public warehouse; no profile/admin spreads. */
export function buildMemberWarehouseCard(input: { memberNo: string | null | undefined; warehouse: PublicWarehouse | null }): MemberWarehouseCard {
  const w = input.warehouse;
  const values = { memberNo: clean(input.memberNo), recipient: w ? warehouseRecipientForMember(w.recipient, input.memberNo) : null,
    phone: w ? clean(w.phone) : null, postalCode: w ? clean(w.postalCode) : null, address: w ? warehouseAddressForMember(w.address, input.memberNo) : null };
  return { warehouseId: w?.id ?? null, warehouseName: clean(w?.name), values, canExport: !!(w && values.memberNo && values.recipient && values.phone && values.address) };
}
export function fieldValue(card: MemberWarehouseCard, key: ShareField): string | null { return shareFields.includes(key) ? card.values[key] : null; }
export function serializeSelectedFields(card: MemberWarehouseCard, fields: readonly ShareField[]): string {
  const labels: Record<ShareField, string> = { memberNo: "會員編號", recipient: "收件人", phone: "電話", postalCode: "郵遞區號", address: "地址" };
  return shareFields.filter(key => fields.includes(key) && card.values[key]).map(key => `${labels[key]}：${card.values[key]}`).join("\n");
}
/** Re-fetch confirmation must compare actual selected details, not timestamps or a newly guessed default. */
export function sameWarehouseCard(a: MemberWarehouseCard, b: MemberWarehouseCard): boolean { return a.warehouseId === b.warehouseId && a.warehouseName === b.warehouseName && shareFields.every(key => a.values[key] === b.values[key]); }
