/**
 * A bank-transfer request is not reviewable without a remittance screenshot.
 * Keep this policy independent from storage so it can be tested without a DB.
 */
export function isBankTransferProofMissing(
  paymentMethod: string,
  proofImageBase64?: string,
): boolean {
  return paymentMethod === "BANK_TRANSFER" && !proofImageBase64?.trim();
}
