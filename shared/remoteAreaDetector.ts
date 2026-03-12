/**
 * 台灣偏遠地區自動判別工具
 * 
 * 支援三種判別方式：
 * 1. 郵遞區號直接比對
 * 2. 地址文字解析（縣市 + 鄉鎮市區）
 * 3. 模糊匹配（部分地址）
 */

import { TW_ZIPCODE_MAP, CITY_ALIASES } from "./remoteAreaData";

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
}

export interface RemoteAreaConfig {
  zones: Array<{
    id: string;
    label: string;
    level: "normal" | "remote_1" | "remote_2" | "island";
    fee: number;
    zipCodes: string[];
  }>;
}

/**
 * 從地址字串中提取郵遞區號（3碼）
 */
function extractZipCode(address: string): string | null {
  // 移除所有空白
  const cleaned = address.replace(/\s+/g, "");
  // 嘗試匹配開頭的 3 碼或 5 碼郵遞區號
  const match = cleaned.match(/^(\d{3})(\d{2,3})?/);
  if (match) {
    const zip3 = match[1];
    if (TW_ZIPCODE_MAP[zip3]) {
      return zip3;
    }
  }
  // 嘗試在地址中間找到郵遞區號（有些人會寫在縣市後面）
  // 但排除「路/街/巷/弄/號/樓/之」前面的數字（那些是門牌號碼）
  const midMatch = cleaned.match(/[^\d](\d{3})(?!\d*[號路街巷弄樓之段])/g);
  if (midMatch) {
    for (const m of midMatch) {
      const zip3 = m.replace(/[^\d]/g, "").slice(0, 3);
      if (TW_ZIPCODE_MAP[zip3]) {
        return zip3;
      }
    }
  }
  return null;
}

/**
 * 標準化縣市名稱（處理臺/台等異體字）
 */
function normalizeCity(city: string): string {
  return CITY_ALIASES[city] || city;
}

/**
 * 從地址中解析縣市和鄉鎮市區
 */
function parseAddress(address: string): { city: string | null; district: string | null } {
  // 移除郵遞區號和空白
  let cleaned = address.replace(/^\s*\d{3,6}\s*/, "").trim();
  
  // 標準化臺/台
  cleaned = cleaned.replace(/臺/g, "台");

  let city: string | null = null;
  let district: string | null = null;

  // 嘗試匹配縣市
  const cityPatterns = [
    // 直轄市
    /^(台北市|新北市|桃園市|台中市|台南市|高雄市)/,
    // 省轄市
    /^(基隆市|新竹市|嘉義市)/,
    // 縣
    /^(宜蘭縣|新竹縣|苗栗縣|彰化縣|南投縣|雲林縣|嘉義縣|屏東縣|台東縣|花蓮縣|澎湖縣|金門縣|連江縣)/,
  ];

  for (const pattern of cityPatterns) {
    const match = cleaned.match(pattern);
    if (match) {
      city = match[1];
      cleaned = cleaned.slice(match[0].length);
      break;
    }
  }

  // 嘗試匹配鄉鎮市區
  // 先嘗試完整匹配（如「三地門鄉」、「那瑪夏區」）
  const districtMatch = cleaned.match(/^(.{1,4}(?:區|鄉|鎮|市))/);
  if (districtMatch) {
    district = districtMatch[1];
  }

  return { city, district };
}

/**
 * 根據縣市和鄉鎮市區查找郵遞區號
 */
function findZipByAddress(city: string | null, district: string | null): string | null {
  if (!city && !district) return null;

  const normalizedCity = city ? normalizeCity(city) : null;

  for (const [zip, info] of Object.entries(TW_ZIPCODE_MAP)) {
    const infoCity = normalizeCity(info.city);
    
    if (normalizedCity && district) {
      // 完整匹配：縣市 + 鄉鎮市區
      if (infoCity === normalizedCity && info.district === district) {
        return zip;
      }
    } else if (normalizedCity && !district) {
      // 只有縣市：對於只有一個區的市（如新竹市、嘉義市），可以直接匹配
      if (infoCity === normalizedCity && info.district === normalizedCity) {
        return zip;
      }
    } else if (!normalizedCity && district) {
      // 只有鄉鎮市區：嘗試匹配（可能有重名，取第一個）
      if (info.district === district) {
        return zip;
      }
    }
  }

  // 模糊匹配：去掉後綴再比對
  if (district) {
    const districtBase = district.replace(/[區鄉鎮市]$/, "");
    for (const [zip, info] of Object.entries(TW_ZIPCODE_MAP)) {
      const infoCity = normalizeCity(info.city);
      const infoBase = info.district.replace(/[區鄉鎮市]$/, "");
      
      if (normalizedCity) {
        if (infoCity === normalizedCity && infoBase === districtBase) {
          return zip;
        }
      } else {
        if (infoBase === districtBase) {
          return zip;
        }
      }
    }
  }

  return null;
}

/**
 * 根據郵遞區號查找偏遠地區等級
 */
function lookupRemoteLevel(
  zipCode: string,
  config: RemoteAreaConfig
): { level: "normal" | "remote_1" | "remote_2" | "island"; label: string; fee: number } {
  for (const zone of config.zones) {
    if (zone.zipCodes.includes(zipCode)) {
      return { level: zone.level, label: zone.label, fee: zone.fee };
    }
  }
  return { level: "normal", label: "一般地區", fee: 0 };
}

/**
 * 主要判別函式：自動判別地址是否為偏遠地區
 * 
 * @param address - 台灣地址字串（可包含郵遞區號）
 * @param config - 偏遠地區設定（從資料庫載入）
 * @returns RemoteAreaResult
 */
export function detectRemoteArea(address: string, config: RemoteAreaConfig): RemoteAreaResult {
  const defaultResult: RemoteAreaResult = {
    isRemote: false,
    level: "normal",
    label: "一般地區",
    fee: 0,
    matchedZipCode: null,
    matchedCity: null,
    matchedDistrict: null,
    confidence: "low",
    matchMethod: "none",
  };

  if (!address || address.trim().length < 2) {
    return defaultResult;
  }

  // 方法 1: 嘗試從地址中提取郵遞區號
  const zipCode = extractZipCode(address);
  if (zipCode) {
    const zipInfo = TW_ZIPCODE_MAP[zipCode];
    if (zipInfo) {
      const remote = lookupRemoteLevel(zipCode, config);
      return {
        isRemote: remote.level !== "normal",
        level: remote.level,
        label: remote.label,
        fee: remote.fee,
        matchedZipCode: zipCode,
        matchedCity: zipInfo.city,
        matchedDistrict: zipInfo.district,
        confidence: "high",
        matchMethod: "zipcode",
      };
    }
  }

  // 方法 2: 解析地址文字
  const { city, district } = parseAddress(address);
  const foundZip = findZipByAddress(city, district);
  
  if (foundZip) {
    const zipInfo = TW_ZIPCODE_MAP[foundZip];
    const remote = lookupRemoteLevel(foundZip, config);
    return {
      isRemote: remote.level !== "normal",
      level: remote.level,
      label: remote.label,
      fee: remote.fee,
      matchedZipCode: foundZip,
      matchedCity: zipInfo?.city || city,
      matchedDistrict: zipInfo?.district || district,
      confidence: city && district ? "high" : "medium",
      matchMethod: "address_parse",
    };
  }

  // 方法 3: 模糊匹配 - 直接在地址中搜尋已知的偏遠地區名稱
  const normalizedAddr = address.replace(/臺/g, "台").replace(/\s+/g, "");
  
  for (const [zip, info] of Object.entries(TW_ZIPCODE_MAP)) {
    const cityNorm = normalizeCity(info.city);
    // 檢查地址是否包含「縣市名+鄉鎮市區名」
    if (normalizedAddr.includes(cityNorm) && normalizedAddr.includes(info.district)) {
      const remote = lookupRemoteLevel(zip, config);
      return {
        isRemote: remote.level !== "normal",
        level: remote.level,
        label: remote.label,
        fee: remote.fee,
        matchedZipCode: zip,
        matchedCity: info.city,
        matchedDistrict: info.district,
        confidence: "medium",
        matchMethod: "fuzzy",
      };
    }
  }

  // 只匹配到縣市，但沒有鄉鎮市區
  if (city) {
    // 特殊處理：整個縣市都是偏遠的情況（如澎湖縣、金門縣、連江縣）
    const allZipsForCity = Object.entries(TW_ZIPCODE_MAP)
      .filter(([, info]) => normalizeCity(info.city) === normalizeCity(city))
      .map(([zip]) => zip);
    
    if (allZipsForCity.length > 0) {
      // 檢查該縣市所有區域是否都在同一個偏遠等級
      const levels = allZipsForCity.map(z => lookupRemoteLevel(z, config));
      const allSameLevel = levels.every(l => l.level === levels[0].level);
      
      if (allSameLevel && levels[0].level !== "normal") {
        return {
          isRemote: true,
          level: levels[0].level,
          label: levels[0].label,
          fee: levels[0].fee,
          matchedZipCode: null,
          matchedCity: city,
          matchedDistrict: null,
          confidence: "medium",
          matchMethod: "fuzzy",
        };
      }
    }

    return {
      ...defaultResult,
      matchedCity: city,
      confidence: "low",
      matchMethod: "fuzzy",
    };
  }

  return defaultResult;
}

/**
 * 根據郵遞區號直接判別（用於已知郵遞區號的場景）
 */
export function detectByZipCode(zipCode: string, config: RemoteAreaConfig): RemoteAreaResult {
  const zipInfo = TW_ZIPCODE_MAP[zipCode];
  if (!zipInfo) {
    return {
      isRemote: false,
      level: "normal",
      label: "無法識別的郵遞區號",
      fee: 0,
      matchedZipCode: zipCode,
      matchedCity: null,
      matchedDistrict: null,
      confidence: "low",
      matchMethod: "none",
    };
  }

  const remote = lookupRemoteLevel(zipCode, config);
  return {
    isRemote: remote.level !== "normal",
    level: remote.level,
    label: remote.label,
    fee: remote.fee,
    matchedZipCode: zipCode,
    matchedCity: zipInfo.city,
    matchedDistrict: zipInfo.district,
    confidence: "high",
    matchMethod: "zipcode",
  };
}

/**
 * 取得所有縣市列表（去重）
 */
export function getAllCities(): string[] {
  const cities = new Set<string>();
  for (const info of Object.values(TW_ZIPCODE_MAP)) {
    cities.add(info.city);
  }
  return Array.from(cities).sort();
}

/**
 * 取得指定縣市的所有鄉鎮市區
 */
export function getDistrictsByCity(city: string): Array<{ district: string; zipCode: string }> {
  const normalizedCity = normalizeCity(city);
  const districts: Array<{ district: string; zipCode: string }> = [];
  
  for (const [zip, info] of Object.entries(TW_ZIPCODE_MAP)) {
    if (normalizeCity(info.city) === normalizedCity) {
      districts.push({ district: info.district, zipCode: zip });
    }
  }
  
  return districts.sort((a, b) => a.zipCode.localeCompare(b.zipCode));
}
