/** V389: pure compatibility read and strict atomic-save contract, shared with React Native. */
export const REMOTE_DELIVERY_DISCLAIMER =
  "偏遠地區派送費僅供參考，實際費用依客服提供為準";

export interface RemoteDeliveryZone {
  id: string;
  label: string;
  level: "normal" | "remote_1" | "remote_2" | "island";
  fee: number;
  zipCodes: string[];
  areas: string[];
}
export interface RemoteDeliveryConfig {
  version: 2;
  zones: RemoteDeliveryZone[];
  warnings: Array<{ code: string; message: string; zoneId?: string }>;
}
export interface RemoteDeliveryOption {
  id: string;
  zoneId: string;
  areaName: string;
  label: string;
  fee: number;
  level: RemoteDeliveryZone["level"];
}

// Snapshot of keys in shared/remoteAreaData.ts (not coverage/pricing defaults).
// Kept local so the App can byte-copy this module without server/web/data dependencies.
// A parity test guards this validation table against drift.
const VALID_ZIPS = new Set(
  (
    "200 201 202 203 204 205 206 100 103 104 105 106 108 110 111 112 114 115 116 " +
    "207 208 220 221 222 223 224 226 227 228 231 232 233 234 235 236 237 238 239 241 242 243 244 247 248 249 251 252 253 " +
    "260 261 262 263 264 265 266 267 268 269 270 272 300 302 303 304 305 306 307 308 310 311 312 313 314 315 " +
    "320 324 325 326 327 328 330 333 334 335 336 337 338 350 351 352 353 354 356 357 358 360 361 362 363 364 365 366 367 368 369 " +
    "400 401 402 403 404 406 407 408 411 412 413 414 420 421 422 423 424 426 427 428 429 432 433 434 435 436 437 438 439 " +
    "500 502 503 504 505 506 507 508 509 510 511 512 513 514 515 516 520 521 522 523 524 525 526 527 528 530 " +
    "540 541 542 544 545 546 551 552 553 555 556 557 558 600 602 603 604 605 606 607 608 611 612 613 614 615 616 621 622 623 624 625 " +
    "630 631 632 633 634 635 636 637 638 640 643 646 647 648 649 651 652 653 654 655 " +
    "700 701 702 704 708 709 710 711 712 713 714 715 716 717 718 719 720 721 722 723 724 725 726 727 730 731 732 733 734 735 736 737 741 742 743 744 745 " +
    "800 801 802 803 804 805 806 807 811 812 813 814 815 820 821 822 823 824 825 826 827 828 829 830 831 832 833 840 842 843 844 845 846 847 848 849 851 852 " +
    "900 901 902 903 904 905 906 907 908 909 911 912 913 920 921 922 923 924 925 926 927 928 929 931 932 940 941 942 943 944 945 946 947 " +
    "950 951 952 953 954 955 956 957 958 959 961 962 963 964 965 966 970 971 972 973 974 975 976 977 978 979 981 982 983 " +
    "880 881 882 883 884 885 890 891 892 893 894 896 209 210 211 212"
  ).split(" ")
);
const LEVELS = new Set(["normal", "remote_1", "remote_2", "island"]);
type Warning = RemoteDeliveryConfig["warnings"][number];
const unique = (values: string[]) => Array.from(new Set(values));
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
function fail(message: string): never {
  throw new Error(`偏遠派送設定：${message}`);
}
function text(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    fail(`${field} 必須是有效名稱`);
  return value.trim();
}
function names(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) fail(`${field} 必須是名稱陣列`);
  return value.map(item => text(item, field));
}
function parse(raw: unknown, field: string): unknown {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fail(`${field} JSON 格式錯誤，請確認設定`);
  }
}
function readZone(raw: unknown, legacyRead: boolean): RemoteDeliveryZone {
  if (!isRecord(raw)) fail("地區群組格式錯誤");
  const id = text(raw.id, "群組 ID");
  const label = text(raw.label, "群組名稱");
  if (typeof raw.fee !== "number" || !Number.isFinite(raw.fee) || raw.fee < 0)
    fail(`${id} 費率必須是有限且非負數字`);
  if (typeof raw.level !== "string" || !LEVELS.has(raw.level))
    fail(`${id} 等級無效`);
  const level = raw.level as RemoteDeliveryZone["level"];
  if (
    (level === "normal" && raw.fee !== 0) ||
    (id === "normal" && level !== "normal")
  )
    fail(`${id} 一般地區不可包含收費或其他等級`);
  if (!Array.isArray(raw.zipCodes)) fail(`${id} 郵碼必須是陣列`);
  const zipCodes = raw.zipCodes.map(zip => {
    if (typeof zip !== "string" || !/^\d{3}$/.test(zip) || !VALID_ZIPS.has(zip))
      fail(`${id} 包含無效的三碼郵遞區號`);
    return zip;
  });
  const areas =
    raw.areas === undefined && legacyRead
      ? label
          .split(/[\/／]/)
          .map(name => name.trim())
          .filter(Boolean)
      : names(raw.areas, `${id} 地名`);
  if (!areas.length && level !== "normal") fail(`${id} 必須保留至少一個地名`);
  return { id, label, level, fee: raw.fee, zipCodes, areas: unique(areas) };
}
function inspect(zones: RemoteDeliveryZone[], strict: boolean): Warning[] {
  const warnings: Warning[] = [];
  const ids = new Set<string>();
  const zipOwners = new Map<string, string>();
  for (const zone of zones) {
    if (ids.has(zone.id)) fail(`群組 ID ${zone.id} 重複`);
    ids.add(zone.id);
    const local = new Set<string>();
    for (const zip of zone.zipCodes) {
      if (local.has(zip)) {
        if (strict) fail(`${zone.id} 郵碼 ${zip} 重複`);
        warnings.push({
          code: "duplicate_zip",
          zoneId: zone.id,
          message: `${zip} 組內重複，相容讀取已去重`,
        });
      } else if (zipOwners.has(zip)) {
        if (strict)
          fail(`郵碼 ${zip} 同時屬於 ${zipOwners.get(zip)} 與 ${zone.id}`);
        warnings.push({
          code: "cross_zone_zip",
          zoneId: zone.id,
          message: `郵碼 ${zip} 跨群組衝突，需確認設定`,
        });
      }
      local.add(zip);
      zipOwners.set(zip, zone.id);
    }
    if (zone.fee > 0 && !zone.zipCodes.length)
      warnings.push({
        code: "manual_only",
        zoneId: zone.id,
        message: `${zone.label} 有收費但沒有郵碼涵蓋；保留手選，範圍須由營運確認`,
      });
  }
  return warnings;
}

/** Read only: retain configured identities, labels, prices and ZIPs; never infer coverage. */
export function normalizeRemoteDeliveryConfig(
  rawZipcodeConfig: unknown,
  rawLegacyAreas: unknown
): RemoteDeliveryConfig {
  const raw = parse(rawZipcodeConfig, "郵碼設定");
  const legacy = parse(rawLegacyAreas, "舊地區設定");
  if (raw !== undefined && (!isRecord(raw) || !Array.isArray(raw.zones)))
    fail("郵碼設定缺少 zones 陣列");
  if (legacy !== undefined && !isRecord(legacy)) fail("舊地區設定格式錯誤");
  const zones =
    raw === undefined
      ? []
      : (raw as { zones: unknown[] }).zones.map(zone => readZone(zone, true));
  const warnings = inspect(zones, false);
  for (const zone of zones) zone.zipCodes = unique(zone.zipCodes);
  if (legacy !== undefined) {
    for (const [feeKey, rawNames] of Object.entries(
      legacy as Record<string, unknown>
    )) {
      if (!/^\d+(?:\.\d+)?$/.test(feeKey)) fail(`舊費率 ${feeKey} 無效`);
      const fee = Number(feeKey);
      if (!Number.isFinite(fee) || fee < 0) fail(`舊費率 ${feeKey} 無效`);
      const areaNames = unique(names(rawNames, `${feeKey} 舊地名`));
      if (!areaNames.length) continue;
      const sameFee = zones.filter(zone => zone.fee === fee);
      if (sameFee.length === 1) {
        sameFee[0].areas = unique([...sameFee[0].areas, ...areaNames]);
      } else {
        // Same-price groups do not lose identity or acquire each other's scope.
        const unassigned = areaNames.filter(
          name => !sameFee.some(zone => zone.areas.includes(name))
        );
        if (!unassigned.length) continue;
        let id = `legacy-${feeKey}`;
        while (zones.some(zone => zone.id === id)) id += "-legacy";
        zones.push({
          id,
          label: unassigned.join("/"),
          level: fee === 0 ? "normal" : "remote_1",
          fee,
          zipCodes: [],
          areas: unassigned,
        });
        if (sameFee.length > 1)
          warnings.push({
            code: "legacy_identity",
            zoneId: id,
            message: "同費率舊地名無法確定群組身份，另保留手選群組",
          });
      }
    }
  }
  // Include warnings for newly retained legacy-only groups without duplicating prior warnings.
  for (const warning of inspect(zones, false)) {
    if (
      !warnings.some(
        item =>
          item.code === warning.code &&
          item.zoneId === warning.zoneId &&
          item.message === warning.message
      )
    )
      warnings.push(warning);
  }
  if (!zones.length)
    warnings.push({
      code: "missing_config",
      message: "偏遠派送設定尚未載入或沒有群組，請勿視為確認免收",
    });
  return { version: 2, zones, warnings };
}

export function getRemoteDeliveryOptions(
  config: RemoteDeliveryConfig
): RemoteDeliveryOption[] {
  if (
    !config ||
    config.version !== 2 ||
    !config.zones?.length ||
    config.warnings?.some(warning => warning.code === "missing_config")
  )
    return [];
  const options: RemoteDeliveryOption[] = [
    {
      id: "normal",
      zoneId: "normal",
      areaName: "一般地區（自行確認）",
      label: "一般地區（自行確認）",
      fee: 0,
      level: "normal",
    },
  ];
  for (const zone of config.zones) {
    if (zone.id === "normal") continue;
    for (const areaName of unique(zone.areas))
      options.push({
        id: `zone:${encodeURIComponent(zone.id)}:area:${encodeURIComponent(areaName)}`,
        zoneId: zone.id,
        areaName,
        label: areaName,
        fee: zone.fee,
        level: zone.level,
      });
  }
  return options;
}

export function toLegacyRemoteAreas(
  config: RemoteDeliveryConfig
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const zone of config.zones) {
    const key = String(zone.fee);
    result[key] = unique([...(result[key] || []), ...zone.areas]);
  }
  return result;
}

/** Save validation throws before persistence; empty priced ZIP groups remain manual-only. */
export function validateRemoteDeliveryConfig(input: {
  zones: RemoteDeliveryZone[];
}): RemoteDeliveryConfig {
  if (!isRecord(input) || !Array.isArray(input.zones) || !input.zones.length)
    fail("至少須保留一個群組，不能以空設定覆蓋正式設定");
  const zones = input.zones.map(zone => readZone(zone, false));
  return { version: 2, zones, warnings: inspect(zones, true) };
}

export function isRemoteResultUsable(result: unknown): boolean {
  if (!isRecord(result) || result.requiresConfirmation === true) return false;
  if (result.resolutionStatus !== undefined)
    return result.resolutionStatus === "matched";
  return (
    ["zipcode", "address_parse", "fuzzy"].includes(
      String(result.matchMethod)
    ) && ["high", "medium"].includes(String(result.confidence))
  );
}
