/** Taiwan remote delivery resolver. Geography confidence is not pricing completeness. */
import { TW_ZIPCODE_MAP } from "./remoteAreaData";

export interface RemoteAreaResult {
  isRemote: boolean;
  level: "normal" | "remote_1" | "remote_2" | "island";
  label: string;
  fee: number;
  matchedZipCode: string | null;
  matchedCity: string | null;
  matchedDistrict: string | null;
  confidence: "high" | "medium" | "low";
  matchMethod: "zipcode" | "address_parse" | "fuzzy" | "none";
  resolutionStatus:
    | "matched"
    | "unresolved"
    | "ambiguous"
    | "conflict"
    | "config_gap";
  requiresConfirmation: boolean;
  reason?: string;
  matchedZoneId?: string;
  candidates?: Array<{ city: string; district: string; zipCode: string }>;
}
export interface RemoteAreaConfig {
  zones: Array<{
    id: string;
    label: string;
    level: RemoteAreaResult["level"];
    fee: number;
    zipCodes: string[];
    areas?: string[];
  }>;
  warnings?: Array<{ code: string; message: string; zoneId?: string }>;
}
type Candidate = { city: string; district: string; zipCode: string };
type Zone = RemoteAreaConfig["zones"][number];
const norm = (value: string) =>
  value.replace(/臺/g, "台").replace(/南莊/g, "南庄").trim();
const compact = (value: string) => norm(value).replace(/\s+/g, "");
const base = (value: string) => norm(value).replace(/[區鄉鎮市]$/, "");
const entries: Candidate[] = Object.entries(TW_ZIPCODE_MAP).map(
  ([zipCode, info]) => ({ ...info, zipCode })
);
const cityNames = Array.from(
  new Set(entries.map(info => norm(info.city)))
).sort((a, b) => b.length - a.length);
const aliases = new Map<string, Candidate[]>();
for (const candidate of entries) {
  for (const name of Array.from(
    new Set([norm(candidate.district), base(candidate.district)])
  )) {
    const existing = aliases.get(name) || [];
    existing.push(candidate);
    aliases.set(name, existing);
  }
}
const fullNames = Array.from(
  new Set(entries.map(info => norm(info.district)))
).sort((a, b) => b.length - a.length);

function unresolved(
  reason: string,
  status: RemoteAreaResult["resolutionStatus"] = "unresolved",
  details: Partial<RemoteAreaResult> = {}
): RemoteAreaResult {
  return {
    isRemote: false,
    level: "normal",
    label: "配送地區待確認",
    fee: 0,
    matchedZipCode: null,
    matchedCity: null,
    matchedDistrict: null,
    confidence: "low",
    matchMethod: "none",
    resolutionStatus: status,
    requiresConfirmation: true,
    reason,
    ...details,
  };
}
function zoneNames(zone: Zone): string[] {
  // Include the legacy label even when areas are present: never hide known priced scope.
  return Array.from(
    new Set(
      [...(zone.areas || []), ...zone.label.split(/[\/／]/)]
        .map(compact)
        .filter(Boolean)
    )
  );
}
function scopeCity(name: string): string | null {
  // Only recognize an explicit county/city or county-level scope, never assign a ZIP.
  const scope = name.replace(/(?:全區|全境|全部|其他地區)$/, "");
  return (
    cityNames.find(
      city => scope === city || scope === city.replace(/[縣市]$/, "")
    ) || null
  );
}
function namedCandidates(name: string): Candidate[] {
  const city = cityNames.find(item => name.startsWith(item));
  return (aliases.get(city ? name.slice(city.length) : name) || []).filter(
    item => !city || norm(item.city) === city
  );
}
function pricedScopeGap(
  candidate: Candidate | null,
  city: string | null,
  remainder: string,
  config: RemoteAreaConfig
): boolean {
  for (const zone of config.zones) {
    if (!(zone.fee > 0)) continue;
    if (candidate && zone.zipCodes.includes(candidate.zipCode)) continue;
    for (const name of zoneNames(zone)) {
      const scope = scopeCity(name);
      if (scope && scope === (candidate ? norm(candidate.city) : city))
        return true;
      if (
        candidate &&
        namedCandidates(name).some(item => item.zipCode === candidate.zipCode)
      )
        return true;
      // A special business name at the structured district position is only a gap,
      // not geographic evidence (e.g. 陽明山/梨山/宜蘭其他地區).
      if (
        name &&
        remainder.startsWith(name) &&
        (remainder === name ||
          !/^[路街巷弄號段]/.test(remainder.slice(name.length)))
      )
        return true;
    }
  }
  // A matched ZIP cannot resolve county-priced exceptions in another group.
  return false;
}

interface ParsedAdmin {
  city: string | null;
  candidates: Candidate[];
  remainder: string;
  hasDistrictText: boolean;
  hasConflictingPrefix: boolean;
}
function parseAdmin(value: string): ParsedAdmin {
  const cleaned = compact(value).replace(
    /^[,，、()（）]+|[,，、()（）]+$/g,
    ""
  );
  const city = cityNames.find(name => cleaned.startsWith(name)) || null;
  const remainder = city ? cleaned.slice(city.length) : cleaned;
  // Short aliases are accepted only as the complete administrative expression.
  // "竹南路" and arbitrary street substrings are deliberately not aliases.
  let candidates = aliases.get(remainder) || [];
  let consumed = candidates.length ? remainder : "";
  if (!candidates.length) {
    const name = fullNames.find(
      item =>
        remainder.startsWith(item) &&
        !/^[路街巷弄號段]/.test(remainder.slice(item.length))
    );
    if (name) {
      candidates = aliases.get(name) || [];
      consumed = name;
    }
  }
  const hasDistrictText = candidates.length > 0;
  const tail = remainder.slice(consumed.length).replace(/^[,，、()（）]+/, "");
  const hasConflictingPrefix =
    cityNames.some(name => tail.startsWith(name)) ||
    (Boolean(consumed) &&
      fullNames.some(
        name =>
          tail.startsWith(name) &&
          !/^[路街巷弄號段]/.test(tail.slice(name.length))
      ));
  if (city)
    candidates = candidates.filter(candidate => norm(candidate.city) === city);
  // The simplified data has one whole-city record for 300/600; retain that fact,
  // but never use it to automatically extend a named district's paid scope.
  if (city && !remainder)
    candidates = entries.filter(
      candidate =>
        norm(candidate.city) === city && norm(candidate.district) === city
    );
  return { city, candidates, remainder, hasDistrictText, hasConflictingPrefix };
}
interface ZipTokens {
  zips: string[];
  withoutZips: string;
  invalidPostalToken: boolean;
}
function extractZipTokens(value: string): ZipTokens {
  const normalized = norm(value);
  const zips: string[] = [];
  const ranges: Array<[number, number]> = [];
  let invalidPostalToken = false;
  for (const match of Array.from(normalized.matchAll(/\d+/g))) {
    const token = match[0];
    const index = match.index!;
    const before = normalized.slice(0, index);
    const after = normalized.slice(index + token.length);
    if (/[A-Za-z0-9]$/.test(before) || /^[A-Za-z0-9]/.test(after)) continue;
    if (
      /^\s*[號路街巷弄樓之段]/.test(after) ||
      /[路街巷弄段號樓之]\s*$/.test(before)
    )
      continue;
    const atStart = !before.trim();
    const beforeBoundary =
      atStart ||
      /[\s,，(（:]$/.test(before) ||
      cityNames.some(city => compact(before).endsWith(city)) ||
      /(?:郵碼|郵遞區號)[:：\s]*$/.test(before);
    const afterBoundary =
      !after.trim() ||
      /^[\s,，)）]/.test(after) ||
      cityNames.some(city => compact(after).startsWith(city)) ||
      fullNames.some(name => compact(after).startsWith(name));
    if (!beforeBoundary || !afterBoundary) continue;
    if (
      ![3, 5, 6].includes(token.length) ||
      !TW_ZIPCODE_MAP[token.slice(0, 3)]
    ) {
      invalidPostalToken = true;
      continue;
    }
    zips.push(token.slice(0, 3));
    ranges.push([index, index + token.length]);
  }
  let withoutZips = normalized;
  for (const [start, end] of ranges.reverse())
    withoutZips = withoutZips.slice(0, start) + withoutZips.slice(end);
  withoutZips = withoutZips.replace(/(?:郵碼|郵遞區號)[:：\s]*/g, "");
  return { zips: Array.from(new Set(zips)), withoutZips, invalidPostalToken };
}

function resolveCandidate(
  candidate: Candidate,
  config: RemoteAreaConfig,
  method: RemoteAreaResult["matchMethod"],
  confidence: RemoteAreaResult["confidence"],
  remainder = ""
): RemoteAreaResult {
  const details: Partial<RemoteAreaResult> = {
    matchedZipCode: candidate.zipCode,
    matchedCity: candidate.city,
    matchedDistrict: candidate.district,
    matchMethod: method,
    confidence,
  };
  if (
    !config ||
    !Array.isArray(config.zones) ||
    !config.zones.length ||
    config.warnings?.some(item => item.code === "missing_config")
  )
    return unresolved("偏遠派送設定尚未載入", "config_gap", details);
  const owners = config.zones.filter(
    zone =>
      Array.isArray(zone.zipCodes) && zone.zipCodes.includes(candidate.zipCode)
  );
  if (owners.length > 1)
    return unresolved(
      "此郵碼屬於多個收費群組，須確認設定",
      "conflict",
      details
    );
  const owner = owners[0];
  if (
    config.zones.some(
      zone =>
        !Array.isArray(zone.zipCodes) ||
        !Number.isFinite(zone.fee) ||
        zone.fee < 0 ||
        !["normal", "remote_1", "remote_2", "island"].includes(zone.level) ||
        (zone.level === "normal" && zone.fee !== 0)
    )
  )
    return unresolved("偏遠派送設定格式無效", "config_gap", details);
  // 300 is a whole-city record. 香山 is not represented separately in this table.
  // Preserve the configured ZIP but do not automatically charge all of 新竹市.
  if (
    candidate.zipCode === "300" &&
    config.zones.some(
      zone => zone.fee > 0 && zoneNames(zone).some(name => /香山/.test(name))
    )
  )
    return unresolved(
      "300 為新竹市粗粒度郵碼，香山收費範圍須人工確認",
      "config_gap",
      details
    );
  if (pricedScopeGap(candidate, norm(candidate.city), remainder, config))
    return unresolved(
      "此地區有已知收費名稱或縣市範圍，但郵碼涵蓋／例外尚未確認",
      "config_gap",
      details
    );
  return {
    isRemote: owner ? owner.level !== "normal" || owner.fee > 0 : false,
    level: owner?.level || "normal",
    label: owner?.label || "一般地區",
    fee: owner?.fee || 0,
    matchedZipCode: candidate.zipCode,
    matchedCity: candidate.city,
    matchedDistrict: candidate.district,
    confidence,
    matchMethod: method,
    resolutionStatus: "matched",
    requiresConfirmation: false,
    ...(owner ? { matchedZoneId: owner.id } : {}),
  };
}

export function detectRemoteArea(
  address: string,
  config: RemoteAreaConfig
): RemoteAreaResult {
  if (typeof address !== "string" || !address.trim())
    return unresolved("請提供縣市及行政區、有效郵碼，或手動選擇地區");
  const tokens = extractZipTokens(address);
  const admin = parseAdmin(tokens.withoutZips);
  if (admin.hasConflictingPrefix)
    return unresolved("地址前綴包含多個縣市或行政區，請確認地址", "conflict", {
      matchedCity: admin.city,
    });
  if (tokens.invalidPostalToken)
    return unresolved("郵碼格式或郵碼不存在，請確認地址", "unresolved", {
      matchedCity: admin.city,
    });
  if (tokens.zips.length > 1)
    return unresolved("地址包含互相矛盾的郵遞區號", "conflict", {
      candidates: tokens.zips.map(zipCode => ({
        ...TW_ZIPCODE_MAP[zipCode],
        zipCode,
      })),
    });
  if (tokens.zips.length === 1) {
    const zipCode = tokens.zips[0];
    const candidate = { ...TW_ZIPCODE_MAP[zipCode], zipCode };
    // This map does not represent districts within whole-city ZIP records.
    const coarseCity =
      admin.city === norm(candidate.city) &&
      norm(candidate.district) === norm(candidate.city);
    if (
      (admin.city && admin.city !== norm(candidate.city)) ||
      (!coarseCity &&
        admin.candidates.length > 0 &&
        !admin.candidates.some(item => item.zipCode === zipCode)) ||
      (!coarseCity && admin.hasDistrictText && !admin.candidates.length)
    )
      return unresolved("郵碼與縣市／行政區互相矛盾", "conflict", {
        matchedZipCode: zipCode,
        matchedCity: admin.city,
        candidates: [candidate, ...admin.candidates],
      });
    // An explicit ZIP can safely disambiguate same-name administrative candidates.
    return resolveCandidate(
      candidate,
      config,
      "zipcode",
      "high",
      admin.remainder
    );
  }
  if (admin.candidates.length > 1)
    return unresolved("此行政區名稱在不同縣市重複，請補充縣市", "ambiguous", {
      candidates: admin.candidates,
    });
  if (admin.candidates.length === 1)
    return resolveCandidate(
      admin.candidates[0],
      config,
      "address_parse",
      admin.city ? "high" : "medium",
      admin.remainder
    );
  const details: Partial<RemoteAreaResult> = {
    matchedCity: admin.city,
    matchMethod: admin.city ? "fuzzy" : "none",
  };
  if (admin.hasDistrictText)
    return unresolved(
      "縣市與行政區不一致，或資料表缺少細行政區，請確認地址",
      "conflict",
      details
    );
  if (
    config?.zones?.length &&
    pricedScopeGap(null, admin.city, admin.remainder, config)
  )
    return unresolved(
      "已識別收費範圍名稱，但缺少可確認的郵碼涵蓋，請手動選擇",
      "config_gap",
      details
    );
  return unresolved(
    admin.hasDistrictText
      ? "縣市與行政區不一致，請確認地址"
      : "行政區未能唯一識別，請補充縣市及行政區或手動選擇",
    admin.hasDistrictText ? "conflict" : "unresolved",
    details
  );
}

export function detectByZipCode(
  zipCode: string,
  config: RemoteAreaConfig
): RemoteAreaResult {
  const value = typeof zipCode === "string" ? zipCode.trim() : "";
  if (
    !/^(?:\d{3}|\d{5}|\d{6})$/.test(value) ||
    !TW_ZIPCODE_MAP[value.slice(0, 3)]
  )
    return unresolved("請提供有效的 3／5／6 碼郵遞區號", "unresolved", {
      label: "無法識別的郵遞區號",
      matchedZipCode: value || null,
    });
  const zip3 = value.slice(0, 3);
  return resolveCandidate(
    { ...TW_ZIPCODE_MAP[zip3], zipCode: zip3 },
    config,
    "zipcode",
    "high"
  );
}
export function getAllCities(): string[] {
  return Array.from(new Set(entries.map(info => info.city))).sort();
}
export function getDistrictsByCity(
  city: string
): Array<{ district: string; zipCode: string }> {
  return entries
    .filter(info => norm(info.city) === norm(city))
    .map(({ district, zipCode }) => ({ district, zipCode }))
    .sort((a, b) => a.zipCode.localeCompare(b.zipCode));
}
