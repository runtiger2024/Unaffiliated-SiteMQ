export type PolicySetting = { enabled: boolean; effectiveAt: string | null };
export type CoinPolicyKind = "master" | "newcomerVouchers" | "dailyRewards" | "ambassador";
export type CoinRulesView = {
  revision: number;
  enabled: boolean;
  effectiveAt: string | null;
  activities: unknown[];
  newcomer?: { registrationVouchers?: PolicySetting | null };
  dailyRewards?: (PolicySetting & Record<string, unknown>) | null;
  ambassador?: (PolicySetting & Record<string, unknown>) | null;
};
export function coinPolicy(
  rules: CoinRulesView,
  kind: CoinPolicyKind
): PolicySetting {
  const p =
    kind === "master"
      ? rules
      : kind === "newcomerVouchers"
        ? rules.newcomer?.registrationVouchers
        : kind === "ambassador" ? rules.ambassador ?? rules : rules.dailyRewards;
  return { enabled: p?.enabled === true, effectiveAt: p?.effectiveAt ?? null };
}
/** datetime-local values always mean Asia/Taipei (UTC+08), not the browser timezone. */
export function taiwanDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const n = Date.parse(iso);
  if (!Number.isFinite(n)) throw new Error("生效時間格式錯誤");
  const text = new Date(n + 8 * 60 * 60 * 1000).toISOString().slice(0, -1);
  return text.endsWith(":00.000")
    ? text.slice(0, 16)
    : text.endsWith(".000")
      ? text.slice(0, 19)
      : text;
}
export function taiwanDateTimeToISO(raw: string): string | null {
  if (raw === "") return null;
  const m =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(
      raw
    );
  if (!m) throw new Error("請輸入有效的台灣生效日期與時間");
  const [, y, mon, day, h, min, sec = "0", frac = "0"] = m;
  const parts = [
    Number(y),
    Number(mon),
    Number(day),
    Number(h),
    Number(min),
    Number(sec),
    Number(frac.padEnd(3, "0")),
  ];
  const [year, month, date, hour, minute, second, ms] = parts;
  const utc = new Date(0);
  utc.setUTCFullYear(year, month - 1, date);
  utc.setUTCHours(hour, minute, second, ms);
  if (
    year < 1000 ||
    month < 1 ||
    month > 12 ||
    date < 1 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() !== month - 1 ||
    utc.getUTCDate() !== date
  )
    throw new Error("請輸入有效的台灣生效日期與時間");
  return new Date(utc.getTime() - 8 * 60 * 60 * 1000).toISOString();
}
export function policyDraft(
  old: PolicySetting,
  enabled: boolean,
  rawDate: string,
  now = Date.now()
): PolicySetting {
  const input = taiwanDateTimeToISO(rawDate);
  if (old.effectiveAt && input !== new Date(old.effectiveAt).toISOString())
    throw new Error("首次生效時間已固定，不可變更");
  const effectiveAt = old.effectiveAt ?? input;
  if (enabled && !effectiveAt) throw new Error("啟用前請填寫台灣生效時間");
  if (!old.effectiveAt && effectiveAt && Date.parse(effectiveAt) < now)
    throw new Error("首次生效時間不可早於現在");
  return { enabled, effectiveAt };
}
export function policyStatus(policy: PolicySetting, now = Date.now()): string {
  if (!policy.enabled) return "關閉";
  if (
    !policy.effectiveAt ||
    !Number.isFinite(Date.parse(policy.effectiveAt)) ||
    Date.parse(policy.effectiveAt) > now
  )
    return "未生效";
  return "已生效";
}
export function wholeCoinRules(rules: CoinRulesView) {
  return {
    expectedRevision: rules.revision,
    ...coinPolicy(rules, "master"),
    activities: rules.activities,
    newcomerVouchers: coinPolicy(rules, "newcomerVouchers"),
    dailyRewards: coinPolicy(rules, "dailyRewards"),
    ...(rules.ambassador ? {ambassador: coinPolicy(rules, "ambassador")} : {}),
  };
}
/** Exact decimal-to-integer conversion; never silently round financial input. */
export function exactUnits(raw: string, decimals: number): number | null {
  if (raw === "") return null;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match || (match[2]?.length ?? 0) > decimals)
    throw new Error(
      decimals ? `最多輸入 ${decimals} 位小數，不可四捨五入` : "請輸入整數"
    );
  const n = Number(match[1] + (match[2] ?? "").padEnd(decimals, "0"));
  if (!Number.isSafeInteger(n)) throw new Error("數值超出可保存範圍");
  return n;
}
export function displayUnits(
  value: number | null | undefined,
  decimals: number
): string {
  if (value == null) return "";
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("服務端數值格式錯誤");
  if (!decimals) return String(value);
  const text = String(value).padStart(decimals + 1, "0");
  const fraction = text.slice(-decimals).replace(/0+$/, "");
  return text.slice(0, -decimals) + (fraction ? "." + fraction : "");
}
/** 金額以整數元讀回；不足一元的部分明列為分，不四捨五入。 */
export function displayMoneyInput(value: number | null | undefined): string {
  if (value == null) return "";
  const text = displayUnits(value, 0).padStart(3, "0");
  const yuan = text.slice(0, -2),
    cents = Number(text.slice(-2));
  return cents ? `${yuan}元${cents}分` : yuan;
}
/** 整數輸入按元換算；明確的元分輸入保留原精確金額。 */
export function exactMoneyInput(raw: string): number | null {
  if (raw === "") return null;
  const whole = /^(\d+)(?:元)?$/.exec(raw),
    precise = /^(\d+)元(\d{1,2})分$/.exec(raw);
  if (!whole && !precise)
    throw new Error("請輸入整數元；精確金額請用元分格式（如 101元1分）");
  const n = Number(
    (whole?.[1] ?? precise![1]) + (precise?.[2] ?? "0").padStart(2, "0")
  );
  if (!Number.isSafeInteger(n)) throw new Error("金額超出可保存範圍");
  return n;
}
