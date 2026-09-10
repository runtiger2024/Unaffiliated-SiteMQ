/**
 * Normalizes notification destinations to same-origin dashboard routes.
 * Notification links are persisted data; never forward a link that could
 * navigate a signed-in user to an external or protocol-relative URL.
 */
const TYPE_FALLBACKS: Record<string, string> = {
  SHIPMENT: "/dashboard/shipments",
  PACKAGE: "/dashboard/packages",
  WALLET: "/dashboard/wallet",
  REWARD: "/dashboard/referral",
  REFERRAL: "/dashboard/referral",
  PAYMENT: "/dashboard/shipments",
  INVOICE: "/dashboard/finance-records",
  NEWS: "/dashboard/public-content",
  ANNOUNCEMENT: "/dashboard/public-content",
};

export function resolveNotificationLink(type: string, candidate?: string | null) {
  const link = candidate?.trim() ?? "";
  if (link.startsWith("/dashboard/") && !link.startsWith("//")) return link;
  return TYPE_FALLBACKS[type.trim().toUpperCase()] ?? "/dashboard/notifications";
}
