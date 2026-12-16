/** This is a configuration template, never a resolved customer's addressee. */
export const WAREHOUSE_RECIPIENT_TEMPLATE = "小跑豬+[套用會員編號]";
export const WAREHOUSE_RECIPIENT_RULE = "小跑豬＋套用會員編號";

/** Normalize only the known legacy name placeholder on an explicit admin edit. */
export function normalizeWarehouseRecipientTemplate(recipient: string): string {
  return /^小跑豬\s*[+＋]\s*[\[［【]\s*(?:您的|會員)?姓名\s*[\]］】]$/.test(recipient.trim())
    ? WAREHOUSE_RECIPIENT_TEMPLATE
    : recipient;
}

/**
 * Builds the warehouse addressee from the minimum safe member identifier.
 * A name is deliberately not used: membership numbers are the warehouse's
 * stable matching key and avoid ambiguity between members with the same name.
 */
export function getWarehouseRecipient(
  isAuthenticated: boolean,
  memberNo?: string | null,
): string {
  const normalizedMemberNo = isAuthenticated ? memberNo?.trim() : undefined;
  return normalizedMemberNo ? `小跑豬+${normalizedMemberNo}` : "小跑豬+會員";
}
