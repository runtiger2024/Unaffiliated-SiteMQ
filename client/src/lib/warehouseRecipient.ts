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
