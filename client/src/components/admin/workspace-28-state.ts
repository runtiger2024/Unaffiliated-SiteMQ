export const RATE_WORKS = [
  { id: "categories", label: "品類費率" },
  { id: "rules", label: "計費規則" },
  { id: "remote", label: "偏遠派送" },
  { id: "seaExpress", label: "海快費率" },
] as const;

export type RateWork = (typeof RATE_WORKS)[number]["id"];

export function rateDraftChanged(
  current: unknown,
  saved: string | null
): boolean {
  return saved !== null && JSON.stringify(current) !== saved;
}

/** 工作切換只決定呈現；不清草稿，也不呼叫任何儲存或地址測試。 */
export function canSelectRateWork(
  next: string,
  blocked: boolean
): next is RateWork {
  return !blocked && RATE_WORKS.some(work => work.id === next);
}

export function remoteAreaFormValue(
  name: string,
  fee: number,
  locations: string,
  level: string,
  zipCodes: string,
  rules: unknown
) {
  return { name, fee, locations, level, zipCodes, rules };
}
