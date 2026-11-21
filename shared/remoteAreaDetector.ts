/** Taiwan remote delivery resolver. Geography confidence is not pricing completeness. */
import { hasTaiwanDeliveryDetail, normalizeTaiwanAddress, normalizeTaiwanAddressGlyphs } from "./taiwanAddress";
import { TW_ZIPCODE_MAP } from "./remoteAreaData";
import {
  REMOTE_DELIVERY_PENDING_POSTAL_SCOPES,
  validateRemoteDeliveryAddressRule,
  validateRemoteDeliveryCoveragePolicy,
  type RemoteDeliveryAddressRule,
  type RemoteDeliveryCoveragePolicy,
} from "./remoteDeliveryConfig";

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
  matchedRuleId?: string;
  matchedRuleIds?: string[];
  note?: string;
  candidates?: Array<{ city: string; district: string; zipCode: string }>;
}
export interface RemoteAreaConfig {
  coveragePolicy?: RemoteDeliveryCoveragePolicy;
  zones: Array<{
    id: string;
    label: string;
    level: RemoteAreaResult["level"];
    fee: number;
    zipCodes: string[];
    areas?: string[];
    addressRules?: RemoteDeliveryAddressRule[];
  }>;
  warnings?: Array<{ code: string; message: string; zoneId?: string }>;
}
type Candidate = { city: string; district: string; zipCode: string };
type Zone = RemoteAreaConfig["zones"][number];
const norm = (value: string) =>
  normalizeTaiwanAddressGlyphs(value);
const compact = (value: string) => norm(value).replace(/\s+/g, "");
const base = (value: string) => norm(value).replace(/[區鄉鎮市]$/, "");
// Postal validation-only scopes do not modify TW_ZIPCODE_MAP or billing defaults.
const postalMap = {
  ...TW_ZIPCODE_MAP,
  ...REMOTE_DELIVERY_PENDING_POSTAL_SCOPES,
};
const entries: Candidate[] = Object.entries(TW_ZIPCODE_MAP).map(
  ([zipCode, info]) => ({ ...info, zipCode })
);
const cityNames = Array.from(
  new Set(entries.map(info => norm(info.city)))
).sort((a, b) => b.length - a.length);
// Validation-only administrative detail for coarse 300; no new ZIP or billing coverage.
// https://dep-n-district.hccg.gov.tw/ch/home.jsp?id=10&parentpath=0,1
const adminEntries = [
  ...entries,
  ...Object.entries(REMOTE_DELIVERY_PENDING_POSTAL_SCOPES).map(
    ([zipCode, info]) => ({ ...info, zipCode })
  ),
  ...["東區", "西區"].map(district => ({ city: "嘉義市", district, zipCode: "600" })),
  ...["東區", "北區", "香山區"].map(district => ({
    city: "新竹市",
    district,
    zipCode: "300",
  })),
];
const aliases = new Map<string, Candidate[]>();
for (const candidate of adminEntries) {
  for (const name of Array.from(
    new Set([norm(candidate.district), base(candidate.district)])
  )) {
    const existing = aliases.get(name) || [];
    existing.push(candidate);
    aliases.set(name, existing);
  }
}
const fullNames = Array.from(
  new Set(adminEntries.map(info => norm(info.district)))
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
        namedCandidates(name).some(item => item.zipCode === candidate.zipCode && norm(item.city) === norm(candidate.city) && (item.district === item.city || norm(item.district) === norm(candidate.district)))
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

/** Literal matching with address-component boundaries, never arbitrary substring/regex. */
function literalTermMatches(value: string, term: string): boolean {
  const address = compact(value);
  const name = compact(term);
  let index = address.indexOf(name);
  while (index !== -1) {
    const before = address.slice(0, index);
    const after = address.slice(index + name.length);
    const leftBoundary = !before || /[區鄉鎮市里村,，、()（）]$/.test(before);
    const rightBoundary = !after || /^[\d\u4e00-\u9fff,，、()（）]/.test(after);
    // A bare business/admin name followed by 路/街 is a different road, not that place.
    const roadSuffix =
      !/(?:路|街|大道)(?:[一二三四五六七八九十\d]+段)?$/.test(name) &&
      /^[路街]/.test(after);
    if (leftBoundary && rightBoundary && !roadSuffix) return true;
    index = address.indexOf(name, index + name.length);
  }
  return false;
}

function detailTail(candidate: Candidate, remainder: string): string {
  const value = compact(remainder);
  const district = norm(candidate.district);
  return value.startsWith(district) ? value.slice(district.length) : value;
}

function ruleMatchesCandidate(
  rule: RemoteDeliveryAddressRule,
  candidate: Candidate,
  tail: string
): boolean {
  return (
    rule.zipCodes.includes(candidate.zipCode) &&
    norm(rule.county) === norm(candidate.city) &&
    norm(rule.district) === norm(candidate.district) &&
    (rule.scopeType === "district" ||
      rule.matchTerms.some(term => literalTermMatches(tail, term)))
  );
}

function hasLishanException(config: RemoteAreaConfig): boolean {
  return config.zones.some(
    zone =>
      (zone.fee > 0 && zoneNames(zone).includes("梨山")) ||
      (zone.addressRules || []).some(
        rule =>
          rule.zipCodes.includes("424") &&
          (compact(rule.label) === "梨山" ||
            rule.matchTerms.some(term => compact(term) === "梨山"))
      )
  );
}

function pendingNamedScope(
  candidate: Candidate,
  remainder: string,
  config: RemoteAreaConfig
): boolean {
  const tail = detailTail(candidate, remainder);
  return config.zones.some(
    zone =>
      zone.fee > 0 &&
      zoneNames(zone).some(name => {
        if (scopeCity(name) || namedCandidates(name).length) return false;
        // Hsinchu 香山 has its own separate coarse guard below.
        if (name === "香山區") return false;
        return (
          literalTermMatches(tail, name) &&
          !config.zones.some(owner =>
            (owner.addressRules || []).some(
              rule =>
                ruleMatchesCandidate(rule, candidate, tail) &&
                !rule.requiresConfirmation &&
                rule.scopeType !== "district" &&
                // An unrelated road in this district does not own the named scope.
                (compact(rule.label) === name ||
                  rule.matchTerms.some(term => compact(term) === name))
            )
          )
        );
      })
  );
}

function resolveAddressRules(
  candidate: Candidate,
  config: RemoteAreaConfig,
  details: Partial<RemoteAreaResult>,
  remainder: string,
  completeAddress: boolean
): RemoteAreaResult | null {
  const scoped = config.zones
    .flatMap(zone => (zone.addressRules || []).map(rule => ({ zone, rule })))
    .filter(
      ({ rule }) =>
        rule.zipCodes.includes(candidate.zipCode) &&
        norm(rule.county) === norm(candidate.city)
    );
  const relevant = scoped.filter(
    ({ rule }) => norm(rule.district) === norm(candidate.district)
  );
  const tail = detailTail(candidate, remainder);
  const matched = relevant.filter(({ rule }) =>
    ruleMatchesCandidate(rule, candidate, tail)
  );
  const specific = matched.filter(({ rule }) => rule.scopeType !== "district");
  const winners = specific.length ? specific : matched;
  // A road/house/village string alone is not verified evidence excluding 梨山.
  // Only a configured local match may settle this shared postal scope.
  if (
    !specific.length &&
    !completeAddress &&
    candidate.zipCode === "424" &&
    hasLishanException(config)
  )
    return unresolved(
      "424 包含和平／梨山局部範圍，尚無已確認的局部規則命中，需客服確認",
      "config_gap",
      details
    );
  if (
    !specific.length &&
    config.zones.some(zone =>
      (zone.addressRules || []).some(
        rule =>
          rule.scopeType !== "district" &&
          rule.matchTerms.some(term => literalTermMatches(tail, term)) &&
          (norm(rule.county) !== norm(candidate.city) ||
            norm(rule.district) !== norm(candidate.district))
      )
    )
  )
    return unresolved(
      "已知局部地名與規則縣市／行政區不一致，需客服確認",
      "config_gap",
      details
    );
  if (!specific.length && !completeAddress) {
    if (
      (candidate.zipCode === "300" &&
        scoped.length &&
        candidate.district === candidate.city) ||
      (relevant.some(({ rule }) => rule.scopeType !== "district") &&
        (!tail || !/[里村路街巷弄號]/.test(tail)))
    )
      return unresolved(
        "此郵碼包含局部地址範圍，請提供完整行政區與詳細地址",
        "config_gap",
        details
      );
    if (
      relevant.some(({ rule }) => rule.scopeType === "village") &&
      !/[^\d][里村]/.test(tail)
    )
      return unresolved(
        "此行政區包含村里例外，請補充里／村名稱",
        "config_gap",
        details
      );
  }
  if (winners.length) {
    const matchedRuleIds = winners.map(({ rule }) => rule.id);
    const decisionKeys = winners.map(({ zone, rule }) =>
      JSON.stringify([
        zone.fee,
        zone.level,
        !!rule.requiresConfirmation,
        rule.note || "",
      ])
    );
    if (new Set(decisionKeys).size > 1)
      return unresolved(
        "同等詳細地址範圍命中不同費率、配送等級或確認語意，需客服確認",
        "conflict",
        { ...details, matchedRuleIds }
      );
    const pending = winners.find(({ rule }) => rule.requiresConfirmation);
    if (pending)
      return unresolved("此詳細地址範圍需客服確認", "config_gap", {
        ...details,
        matchedZoneId: pending.zone.id,
        matchedRuleId: pending.rule.id,
        matchedRuleIds,
        label: `${pending.rule.label}（需客服確認）`,
        note: pending.rule.note,
      });
    // Only equivalent selectors are duplicate evidence. Road/village/landmark
    // inclusion is not established by a scope-type or word-length hierarchy.
    const selectors = winners.map(({ rule }) =>
      JSON.stringify([
        rule.scopeType,
        norm(rule.county),
        norm(rule.district),
        [...rule.zipCodes].sort(),
        rule.scopeType === "district"
          ? []
          : rule.matchTerms.map(compact).sort(),
      ])
    );
    if (new Set(selectors).size > 1)
      return unresolved(
        "多個局部範圍命中但包含關係尚未確認，需客服確認",
        "conflict",
        { ...details, matchedRuleIds }
      );
    // A district rule does not settle a local landmark that has no complete rule.
    if (pendingNamedScope(candidate, remainder, config))
      return unresolved(
        "此地址包含未完成涵蓋的局部地名，需客服確認",
        "config_gap",
        details
      );
    const { zone, rule } = winners[0];
    return {
      isRemote: zone.level !== "normal" || zone.fee > 0,
      level: zone.level,
      label: rule.label,
      fee: zone.fee,
      matchedZipCode: candidate.zipCode,
      matchedCity: candidate.city,
      matchedDistrict: rule.district,
      confidence: details.confidence || "high",
      matchMethod: details.matchMethod || "address_parse",
      resolutionStatus: "matched",
      requiresConfirmation: false,
      matchedZoneId: zone.id,
      matchedRuleId: rule.id,
      matchedRuleIds,
      ...(rule.note === undefined ? {} : { note: rule.note }),
    };
  }
  return null;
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
  const remainder = (city ? cleaned.slice(city.length) : cleaned).replace(/^[,，、()（）]+/, "");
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
  for (const match of Array.from(normalized.matchAll(/\d{3}[\s-]+\d{2,3}(?!\d)|\d+/g))) {
    const rawToken = match[0];
    const token = rawToken.replace(/[\s-]/g, "");
    const index = match.index!;
    const before = normalized.slice(0, index);
    const after = normalized.slice(index + rawToken.length);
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
    if (![3, 5, 6].includes(token.length) || !postalMap[token.slice(0, 3)]) {
      invalidPostalToken = true;
      continue;
    }
    // Whitespace-separated *known* ZIPs remain conflicting evidence (112 111),
    // not a manufactured six-digit ZIP. A hyphen is an explicit postal separator.
    const parts = rawToken.split(/\s+/);
    if (parts.length === 2 && parts[1].length === 3 && postalMap[parts[1]]) zips.push(parts[1]);
    zips.push(token.slice(0, 3));
    ranges.push([index, index + rawToken.length]);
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
  remainder = "",
  completeAddress = false
): RemoteAreaResult {
  const details: Partial<RemoteAreaResult> = {
    matchedZipCode: candidate.zipCode,
    matchedCity: candidate.city,
    matchedDistrict: candidate.district,
    matchMethod: method,
    confidence,
  };
  if (REMOTE_DELIVERY_PENDING_POSTAL_SCOPES[candidate.zipCode])
    return unresolved(
      "此郵碼為有效郵政範圍，但物流配送服務與費用尚待客服確認",
      "config_gap",
      details
    );
  if (
    !config ||
    !Array.isArray(config.zones) ||
    !config.zones.length ||
    config.warnings?.some(item => item.code === "missing_config")
  )
    return unresolved("偏遠派送設定尚未載入", "config_gap", details);
  if (
    config.zones.some(
      zone =>
        !zone ||
        typeof zone !== "object" ||
        typeof zone.id !== "string" || !zone.id.trim() ||
        typeof zone.label !== "string" || !zone.label.trim() ||
        !Array.isArray(zone.zipCodes) ||
        zone.zipCodes.some(zip => typeof zip !== "string" || !/^\d{3}$/.test(zip) || !postalMap[zip]) ||
        (zone.areas !== undefined && (!Array.isArray(zone.areas) || zone.areas.some(area => typeof area !== "string" || !area.trim()))) ||
        !Number.isFinite(zone.fee) ||
        zone.fee < 0 ||
        !["normal", "remote_1", "remote_2", "island"].includes(zone.level) ||
        (zone.level === "normal" && zone.fee !== 0)
    )
  )
    return unresolved("偏遠派送設定格式無效", "config_gap", details);
  try {
    validateRemoteDeliveryCoveragePolicy(config.coveragePolicy);
    const ids = new Set<string>();
    const zoneIds = new Set<string>();
    for (const zone of config.zones) {
      if (zoneIds.has(zone.id)) throw new Error("duplicate zone ID");
      zoneIds.add(zone.id);
      if (zone.addressRules !== undefined && !Array.isArray(zone.addressRules))
        throw new Error("rules");
      for (const rule of zone.addressRules || []) {
        const validatedRule = validateRemoteDeliveryAddressRule(rule);
        if (ids.has(validatedRule.id)) throw new Error("duplicate rule ID");
        ids.add(validatedRule.id);
      }
    }
  } catch {
    return unresolved("偏遠派送詳細地址規則格式無效", "config_gap", details);
  }
  const ruleResult = resolveAddressRules(candidate, config, details, remainder, completeAddress);
  if (ruleResult) return ruleResult;
  if (!completeAddress && candidate.zipCode === "424" && hasLishanException(config))
    return unresolved(
      "424 包含和平／梨山局部範圍，尚無已確認的局部規則命中，需客服確認",
      "config_gap",
      details
    );
  const owners = config.zones.filter(zone =>
    zone.zipCodes.includes(candidate.zipCode) &&
    !(candidate.zipCode === "300" && ["東區", "北區"].includes(candidate.district) && zone.fee > 0 &&
      zoneNames(zone).some(name => /香山/.test(name)) &&
      !zoneNames(zone).some(name => scopeCity(name) === "新竹市" || namedCandidates(name).some(item => item.zipCode === "300" && norm(item.district) === norm(candidate.district))))
  );
  if (owners.length > 1)
    return unresolved(
      "此郵碼屬於多個收費群組，須確認設定",
      "conflict",
      details
    );
  const owner = owners[0];
  if (pendingNamedScope(candidate, remainder, config))
    return unresolved(
      "此地址包含未完成涵蓋的局部地名，需客服確認",
      "config_gap",
      details
    );
  // 300 is a whole-city record. 香山 is not represented separately in this table.
  // Preserve the configured ZIP but do not automatically charge all of 新竹市.
  if (
    candidate.zipCode === "300" &&
    (candidate.district === candidate.city || candidate.district === "香山區") &&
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
  // 300/600 whole-city records are postal simplifications, not district evidence.
  // A bare city without an explicit ZIP must not become a confirmed general quote.
  // Keep priced ownership and every local/exception guard above unchanged.
  if ((!owner || (owner.level === "normal" && owner.fee === 0)) && method === "address_parse" && candidate.district === candidate.city && !remainder)
    return unresolved("請補充行政區或有效郵碼，僅有縣市尚無法確認一般配送", "unresolved", details);
  // A loaded valid configuration lists exceptions, not a whitelist of general areas.
  // Missing ownership is normal, under either persisted compatibility policy.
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
  const tokens = extractZipTokens(normalizeTaiwanAddress(address));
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
        ...postalMap[zipCode],
        zipCode,
      })),
    });
  if (tokens.zips.length === 1) {
    const zipCode = tokens.zips[0];
    const candidate = { ...postalMap[zipCode], zipCode };
    if (
      (admin.city && admin.city !== norm(candidate.city)) ||
      (admin.candidates.length > 0 &&
        !admin.candidates.some(item => item.zipCode === zipCode)) ||
      (admin.hasDistrictText && !admin.candidates.length)
    )
      return unresolved("郵碼與縣市／行政區互相矛盾", "conflict", {
        matchedZipCode: zipCode,
        matchedCity: admin.city,
        candidates: [candidate, ...admin.candidates],
      });
    // An explicit ZIP can safely disambiguate same-name administrative candidates.
    return resolveCandidate(
      admin.candidates.find(item => item.zipCode === zipCode) || candidate,
      config,
      "zipcode",
      "high",
      admin.remainder,
      hasTaiwanDeliveryDetail(address)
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
      admin.remainder,
      hasTaiwanDeliveryDetail(address)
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
  const value = typeof zipCode === "string" ? norm(zipCode).replace(/^(\d{3})[\s-]+(\d{2,3})$/, "$1$2") : "";
  if (!/^(?:\d{3}|\d{5}|\d{6})$/.test(value) || !postalMap[value.slice(0, 3)])
    return unresolved("請提供有效的 3／5／6 碼郵遞區號", "unresolved", {
      label: "無法識別的郵遞區號",
      matchedZipCode: value || null,
    });
  const zip3 = value.slice(0, 3);
  return resolveCandidate(
    { ...postalMap[zip3], zipCode: zip3 },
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
