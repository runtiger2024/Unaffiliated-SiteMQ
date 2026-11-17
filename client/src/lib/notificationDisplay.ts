export type NotificationCategory = "parcel" | "shipment" | "mall" | "invoice" | "other";
export type NotificationDisplay = { category: NotificationCategory; label: string; icon: "package" | "truck" | "shopping-bag" | "receipt" | "bell"; color: string; background: string };

const categories: Record<NotificationCategory, NotificationDisplay> = {
  parcel: { category: "parcel", label: "包裹", icon: "package", color: "#2B6490", background: "#EBF4FC" },
  shipment: { category: "shipment", label: "集運", icon: "truck", color: "#2B6490", background: "#FFF8D5" },
  mall: { category: "mall", label: "商城", icon: "shopping-bag", color: "#6B458B", background: "#F6F1FB" },
  invoice: { category: "invoice", label: "發票", icon: "receipt", color: "#2B6490", background: "#FFFDF3" },
  other: { category: "other", label: "其他", icon: "bell", color: "#25354A", background: "#F0F4F8" },
};
const types: Record<string, NotificationCategory> = {
  PACKAGE: "parcel", PACKAGE_ARRIVAL: "parcel", PACKAGE_UPDATE: "parcel",
  SHIPMENT: "shipment", SHIPMENT_UPDATE: "shipment",
  MALL_ORDER: "mall", MALL_PAYMENT: "mall", MALL_REFUND: "mall", MALL: "mall",
  INVOICE: "invoice", INVOICE_ISSUED: "invoice", MALL_INVOICE: "invoice",
};
/** Presentation only. Never derives a destination, unread count or business state. */
export function notificationDisplay(type: unknown): NotificationDisplay {
  const key = typeof type === "string" ? type.trim().toUpperCase() : "";
  const category = Object.prototype.hasOwnProperty.call(types, key) ? types[key] : "other";
  return categories[category];
}

/** Uses only the supplied timestamp. Missing/invalid data never becomes 'now'. */
export function notificationDateLabel(value: unknown): string {
  let date: Date;
  if (value instanceof Date) date = value;
  else if (typeof value === "number" && Number.isFinite(value)) date = new Date(value);
  else if (typeof value === "string") {
    const text = value.trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})?)?$/i.exec(text);
    if (!match) return "時間未知";
    const [, year, month, day, hour, minute, second, zone] = match;
    const y = Number(year), m = Number(month), d = Number(day);
    if (m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate() || Number(hour ?? 0) > 23 || Number(minute ?? 0) > 59 || Number(second ?? 0) > 59) return "時間未知";
    // A legacy timestamp without a timezone is displayed as Taiwan local time.
    date = new Date(hour === undefined ? `${text}T00:00:00+08:00` : zone ? text.replace(" ", "T") : `${text.replace(" ", "T")}+08:00`);
  } else return "時間未知";
  if (!Number.isFinite(date.getTime())) return "時間未知";
  return new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(date).replace(/\s/g, " ");
}

/** Only explicitly non-urgent, already-read service types may be collapsed. */
export function isSecondaryNotification(item: { isRead: boolean; type?: string | null }): boolean {
  const type = item.type?.trim().toUpperCase();
  return item.isRead && !!type && ["SYSTEM", "GENERAL", "OTHER", "PROMOTION", "PROMO"].includes(type);
}
