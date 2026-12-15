/** Display-only money. NEVER use formatted text to charge, calculate or submit an API value.
 * Yuan input stays yuan; cents input stays cents. Strings/bigints preserve large authority values.
 */
export interface MoneyDisplayOptions { grouping?: boolean; unknown?: string }
const ZERO = BigInt(0);
const HUNDRED = BigInt(100);

function decimalParts(value: unknown): { negative: boolean; digits: string; scale: number } | null {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) return null;
  } else if (typeof value !== 'string' && typeof value !== 'bigint') return null;
  const text = String(value).trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match || text.length > 10000) return null;
  const exponent = Number(match[4] ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 1000) return null;
  let digits = (match[2] + (match[3] ?? '')).replace(/^0+(?=\d)/, '');
  let scale = (match[3]?.length ?? 0) - exponent;
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  while (scale > 0 && digits.endsWith('0')) { digits = digits.slice(0, -1) || '0'; scale--; }
  return { negative: match[1] === '-' && BigInt(digits) !== ZERO, digits, scale };
}
function group(whole: string, options: MoneyDisplayOptions): string {
  return options.grouping === false ? whole : whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
function gcd(a: bigint, b: bigint): bigint { while (b !== ZERO) { const next = a % b; a = b; b = next; } return a; }
function render(parts: { negative: boolean; digits: string; scale: number }, options: MoneyDisplayOptions): string {
  const divisor = BigInt('1' + '0'.repeat(parts.scale));
  const units = BigInt(parts.digits);
  const whole = units / divisor;
  const remainder = units % divisor;
  const sign = parts.negative ? '-' : '';
  const text = sign + group(String(whole), options);
  if (remainder === ZERO) return text;
  const numerator = remainder * HUNDRED;
  const common = gcd(numerator, divisor);
  const cents = numerator / common;
  const denominator = divisor / common;
  return `${text}元${cents}${denominator === BigInt(1) ? '' : `/${denominator}`}分`;
}
/** Yuan input: 1234 -> 1,234; 1234.50 -> 1,234元50分; 0.001 -> 0元1/10分. */
export function formatMoney(value: unknown, options: MoneyDisplayOptions = {}): string {
  const parts = decimalParts(value);
  return parts ? render(parts, options) : options.unknown ?? '待確認';
}
/** Integer cents input; do not divide by 100 before calling. */
export function formatMoneyCents(value: unknown, options: MoneyDisplayOptions = {}): string {
  if (typeof value === 'string' && !/^[+-]?\d+$/.test(value.trim())) return options.unknown ?? '待確認';
  const parts = decimalParts(value);
  if (!parts || parts.scale !== 0 || (typeof value === 'number' && !Number.isSafeInteger(value))) return options.unknown ?? '待確認';
  return render({ ...parts, scale: 2 }, options);
}
/** Backward-compatible display signature. legacyDecimals never rounds the authority amount. */
export function formatCurrency(value: unknown, _legacyDecimals?: number): string {
  const parts = decimalParts(value);
  return parts ? `NT$${render(parts, {})}` : '待確認';
}

/** Display-only legacy prose: format explicit currency tokens, leave weights/rates/versions untouched.
 * Never writes the original saved text back. Bare numbers and arbitrary nonmoney prose are unchanged.
 */
export function formatMoneyText(value: unknown): string {
  if (typeof value !== 'string') return '待確認';
  return value.replace(/(NT\$\s*|TWD\s*|CNY\s*|¥\s*|\$\s*)([+-]?\d[\d,]*(?:\.\d+)?)(?![\d.])/g,
    (original, currency: string, amount: string) => {
      const text = formatMoney(amount.replace(/,/g, ''));
      return text === '待確認' ? original : currency + text;
    });
}
