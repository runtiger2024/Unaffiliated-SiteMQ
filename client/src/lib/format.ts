/**
 * 共用格式化工具函式 (Format Utilities)
 * 整合所有頁面中重複的日期/金額格式化邏輯
 */

/**
 * 格式化金額為台幣顯示（含千分位）
 * @example formatCurrency(1234.5) → "NT$1,235"
 */
export function formatCurrency(amount: number | string | null | undefined, decimals = 0): string {
  const num = Number(amount ?? 0);
  if (isNaN(num)) return "NT$0";
  return new Intl.NumberFormat("zh-TW", {
    style: "currency",
    currency: "TWD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

/**
 * 格式化日期為本地時間字串
 * @example formatDate(new Date()) → "2026/03/14 21:30"
 */
export function formatDate(
  date: Date | string | number | null | undefined,
  opts: { time?: boolean; seconds?: boolean } = { time: true }
): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";

  const dateStr = d.toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  if (!opts.time) return dateStr;

  const timeStr = d.toLocaleTimeString("zh-TW", {
    hour: "2-digit",
    minute: "2-digit",
    ...(opts.seconds ? { second: "2-digit" } : {}),
    hour12: false,
  });

  return `${dateStr} ${timeStr}`;
}

/**
 * 格式化日期為短日期（不含時間）
 * @example formatDateShort(new Date()) → "2026/03/14"
 */
export function formatDateShort(date: Date | string | number | null | undefined): string {
  return formatDate(date, { time: false });
}

/**
 * 格式化相對時間（幾分鐘前、幾小時前）
 * @example formatRelativeTime(new Date(Date.now() - 60000)) → "1 分鐘前"
 */
export function formatRelativeTime(date: Date | string | number | null | undefined): string {
  if (!date) return "—";
  const d = new Date(date);
  if (isNaN(d.getTime())) return "—";
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60_000);
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(diff / 86_400_000);

  if (mins < 1) return "剛剛";
  if (mins < 60) return `${mins} 分鐘前`;
  if (hours < 24) return `${hours} 小時前`;
  if (days < 30) return `${days} 天前`;
  return formatDateShort(date);
}

/**
 * 格式化重量（kg）
 * @example formatWeight(1.5) → "1.50 kg"
 */
export function formatWeight(kg: number | string | null | undefined): string {
  const num = Number(kg ?? 0);
  if (isNaN(num)) return "0.00 kg";
  return `${num.toFixed(2)} kg`;
}

/**
 * 格式化材積（才）
 * @example formatVolume(2.345) → "2.35 才"
 */
export function formatVolume(cbf: number | string | null | undefined): string {
  const num = Number(cbf ?? 0);
  if (isNaN(num)) return "0.00 才";
  return `${num.toFixed(2)} 才`;
}

/**
 * 截斷長字串並加上省略號
 * @example truncate("很長的字串", 10) → "很長的字串..."
 */
export function truncate(str: string | null | undefined, maxLen: number): string {
  if (!str) return "";
  if (str.length <= maxLen) return str;
  return str.slice(0, maxLen) + "...";
}
