import { describe, expect, it } from "vitest";
import {
  REMOTE_DELIVERY_DISCLAIMER,
  getRemoteDeliveryOptions,
  isRemoteResultUsable,
  normalizeRemoteDeliveryConfig,
  toLegacyRemoteAreas,
  validateRemoteDeliveryConfig,
  type RemoteDeliveryZone,
} from "../shared/remoteDeliveryConfig";
import {
  detectByZipCode,
  detectRemoteArea,
  getDistrictsByCity,
} from "../shared/remoteAreaDetector";
import { TW_ZIPCODE_MAP } from "../shared/remoteAreaData";

// Small copy of the production read-only audit's relevant settings, no /tmp dependency.
const auditZipConfig = {
  zones: [
    {
      id: "2000",
      label: "貢寮/香山區/竹南鎮",
      level: "remote_1",
      fee: 2000,
      zipCodes: ["228", "228", "300", "350"],
    },
    {
      id: "1800",
      label: "東勢區/水里鄉",
      level: "remote_1",
      fee: 1800,
      zipCodes: [],
    },
    {
      id: "4000",
      label: "南莊鄉/梨山",
      level: "remote_1",
      fee: 4000,
      zipCodes: [],
    },
    {
      id: "4500",
      label: "陽明山/屏東縣全區/宜蘭其他地區/花蓮全區/台東全區",
      level: "remote_1",
      fee: 4500,
      zipCodes: [],
    },
    {
      id: "7000",
      label: "琉球鄉/恆春/霧臺",
      level: "remote_1",
      fee: 7000,
      zipCodes: [],
    },
  ],
};
const legacy = {
  "2000": ["貢寮", "香山區", "竹南"],
  "1800": ["東勢區", "水里鄉"],
  "4000": ["南莊鄉", "梨山"],
  "4500": ["陽明山", "屏東縣全區", "宜蘭其他地區", "花蓮全區", "台東全區"],
  "7000": ["琉球鄉", "恆春", "霧臺"],
};
const live = normalizeRemoteDeliveryConfig(auditZipConfig, legacy);
const zone = (
  override: Partial<RemoteDeliveryZone> = {}
): RemoteDeliveryZone => ({
  id: "paid",
  label: "竹南",
  level: "remote_1",
  fee: 1234,
  zipCodes: ["350"],
  areas: ["竹南"],
  ...override,
});

describe("V389 canonical configuration", () => {
  it("preserves labels, identities, all names and prices while deduplicating legacy ZIPs", () => {
    const original = JSON.stringify(auditZipConfig);
    expect(live.version).toBe(2);
    expect(live.zones.map(item => item.id)).toEqual(
      auditZipConfig.zones.map(item => item.id)
    );
    expect(live.zones[0]).toMatchObject({
      label: auditZipConfig.zones[0].label,
      fee: 2000,
      zipCodes: ["228", "300", "350"],
    });
    expect(live.zones[0].areas).toEqual(["貢寮", "香山區", "竹南鎮", "竹南"]);
    expect(live.warnings.some(item => item.code === "duplicate_zip")).toBe(
      true
    );
    expect(
      live.warnings.filter(item => item.code === "manual_only")
    ).toHaveLength(4);
    expect(JSON.stringify(auditZipConfig)).toBe(original);
  });
  it("JSON and object settings normalize identically and roundtrip through strict save", () => {
    expect(
      normalizeRemoteDeliveryConfig(
        JSON.stringify(auditZipConfig),
        JSON.stringify(legacy)
      )
    ).toEqual(live);
    expect(validateRemoteDeliveryConfig({ zones: live.zones }).zones).toEqual(
      live.zones
    );
  });
  it("never assigns ZIP coverage from a label or legacy-only name", () => {
    const config = normalizeRemoteDeliveryConfig(undefined, {
      "2000": ["竹南"],
    });
    expect(config.zones[0]).toMatchObject({
      fee: 2000,
      zipCodes: [],
      areas: ["竹南"],
    });
    expect(detectRemoteArea("竹南", config).resolutionStatus).toBe(
      "config_gap"
    );
  });
  it("keeps same-price zone identity, unrelated names, and legacy union without overwrite", () => {
    const config = normalizeRemoteDeliveryConfig(
      {
        zones: [
          zone({ id: "a", areas: ["竹南"] }),
          zone({ id: "b", label: "頭份", zipCodes: ["351"], areas: ["頭份"] }),
        ],
      },
      { "1234": ["竹南", "頭份", "特殊村落"] }
    );
    expect(config.zones[0].areas).toEqual(["竹南"]);
    expect(config.zones[1].areas).toEqual(["頭份"]);
    expect(config.zones[2]).toMatchObject({
      areas: ["特殊村落"],
      fee: 1234,
      zipCodes: [],
    });
    expect(toLegacyRemoteAreas(config)["1234"]).toEqual([
      "竹南",
      "頭份",
      "特殊村落",
    ]);
    expect(
      new Set(getRemoteDeliveryOptions(config).map(option => option.id)).size
    ).toBe(getRemoteDeliveryOptions(config).length);
  });
  it("stable identities are zone+area, not fee, and reserved normal is an explicit zero", () => {
    const a = normalizeRemoteDeliveryConfig(
      {
        zones: [
          zone({ id: "a" }),
          zone({ id: "b", zipCodes: [], areas: ["竹南"] }),
        ],
      },
      undefined
    );
    const options = getRemoteDeliveryOptions(a);
    expect(options[0]).toEqual({
      id: "normal",
      zoneId: "normal",
      areaName: "一般地區（自行確認）",
      label: "一般地區（自行確認）",
      fee: 0,
      level: "normal",
    });
    expect(options[1].id).not.toBe(options[2].id);
    const b = validateRemoteDeliveryConfig({
      zones: a.zones.map(item => ({ ...item, fee: 5678 })),
    });
    expect(getRemoteDeliveryOptions(b).map(item => item.id)).toEqual(
      options.map(item => item.id)
    );
    expect(options[2].fee).toBe(1234);
  });
  it("missing/loading config is not a valid free option", () => {
    const config = normalizeRemoteDeliveryConfig(undefined, undefined);
    expect(config.warnings.map(item => item.code)).toContain("missing_config");
    expect(getRemoteDeliveryOptions(config)).toEqual([]);
    expect(detectRemoteArea("竹南", config).resolutionStatus).toBe(
      "config_gap"
    );
  });
  it.each([
    ["{", undefined],
    [undefined, "{"],
    [{ zones: null }, undefined],
    [{ zones: [zone({ fee: NaN })] }, undefined],
    [{ zones: [zone({ fee: -1 })] }, undefined],
    [{ zones: [zone({ fee: "2000" as never })] }, undefined],
    [{ zones: [zone({ zipCodes: ["999"] })] }, undefined],
    [undefined, { free: ["竹南"] }],
    [undefined, { "2000": "竹南" }],
    [{ zones: [zone({ level: "other" as never })] }, undefined],
  ])(
    "malformed compatibility read throws, never silently downgrades paid to free (%j)",
    (raw, old) => {
      expect(() => normalizeRemoteDeliveryConfig(raw, old)).toThrow(
        /偏遠派送設定/
      );
    }
  );
  it.each([
    zone({ fee: -1 }),
    zone({ fee: NaN }),
    zone({ fee: Infinity }),
    zone({ fee: "2000" as never }),
    zone({ id: "" }),
    zone({ label: " " }),
    zone({ level: "unknown" as never }),
    zone({ areas: [] }),
    zone({ areas: [""] }),
    zone({ zipCodes: ["999"] }),
    zone({ zipCodes: ["35001"] }),
    zone({ zipCodes: ["350", "350"] }),
    zone({ level: "normal", fee: 2000 }),
    zone({ id: "normal" }),
  ])("strict save rejects invalid zone (%j)", bad =>
    expect(() => validateRemoteDeliveryConfig({ zones: [bad] })).toThrow()
  );
  it("strict save rejects duplicate IDs and cross-zone ZIPs, but keeps manual-only priced groups", () => {
    expect(() =>
      validateRemoteDeliveryConfig({
        zones: [zone(), zone({ zipCodes: ["351"] })],
      })
    ).toThrow(/ID/);
    expect(() =>
      validateRemoteDeliveryConfig({ zones: [zone(), zone({ id: "b" })] })
    ).toThrow(/350/);
    const config = validateRemoteDeliveryConfig({
      zones: [zone({ zipCodes: [] })],
    });
    expect(config.zones[0].fee).toBe(1234);
    expect(config.warnings[0].code).toBe("manual_only");
    expect(() => validateRemoteDeliveryConfig({ zones: [] })).toThrow();
  });
  it("compatibility read flags cross-group conflicts instead of last-write price selection", () => {
    const config = normalizeRemoteDeliveryConfig(
      { zones: [zone(), zone({ id: "b", fee: 9999 })] },
      undefined
    );
    expect(config.zones).toHaveLength(2);
    expect(config.warnings.some(item => item.code === "cross_zone_zip")).toBe(
      true
    );
    expect(detectRemoteArea("竹南", config).resolutionStatus).toBe("conflict");
  });
  it("self-contained ZIP validation table exactly matches existing geography data", () => {
    for (let code = 0; code < 1000; code++) {
      const zip = String(code).padStart(3, "0");
      if (TW_ZIPCODE_MAP[zip])
        expect(() =>
          validateRemoteDeliveryConfig({ zones: [zone({ zipCodes: [zip] })] })
        ).not.toThrow();
      else
        expect(() =>
          validateRemoteDeliveryConfig({ zones: [zone({ zipCodes: [zip] })] })
        ).toThrow();
    }
  });
  it("uses the exact fixed disclaimer", () =>
    expect(REMOTE_DELIVERY_DISCLAIMER).toBe(
      "偏遠地區派送費僅供參考，實際費用依客服提供為準"
    ));
});

describe("V389 safe administrative and ZIP resolution", () => {
  it.each([
    "竹南",
    "竹南鎮",
    "苗栗縣竹南",
    "苗栗縣竹南鎮",
    "350",
    "  苗栗縣  竹南  ",
    "350苗栗縣竹南鎮中正路1號",
    "苗栗縣竹南鎮中正路350號",
  ])("production configured ZIP and price source: %s", address => {
    const result = detectRemoteArea(address, live);
    expect(result).toMatchObject({
      fee: 2000,
      matchedZipCode: "350",
      matchedCity: "苗栗縣",
      matchedDistrict: "竹南鎮",
      matchedZoneId: "2000",
      resolutionStatus: "matched",
      requiresConfirmation: false,
    });
    expect(isRemoteResultUsable(result)).toBe(true);
    expect(detectRemoteArea(address, { zones: [zone()] }).fee).toBe(1234);
  });
  it.each(["中正", "中正區", "大安", "大安區", "東區", "中山區"])(
    "global same-name ambiguity never picks first: %s",
    address => {
      const result = detectRemoteArea(address, live);
      expect(result.resolutionStatus).toBe("ambiguous");
      expect(result.candidates!.length).toBeGreaterThan(1);
      expect(result.matchedZipCode).toBeNull();
      expect(isRemoteResultUsable(result)).toBe(false);
    }
  );
  it.each([
    "竹南路350號",
    "台北市竹南路1號",
    "台北市350號",
    "350號",
    "中正路350號",
    "訂單350123456789",
    "350123456789苗栗縣竹南鎮",
    "收件人住苗栗縣竹南鎮",
    "台北市中正區路1號",
  ])("no unrestricted substring/street/house/long-ID match: %s", address => {
    expect(isRemoteResultUsable(detectRemoteArea(address, live))).toBe(false);
  });
  it.each([
    "350 台北市中正區",
    "350苗栗縣頭份市",
    "100 苗栗縣竹南",
    "350 苗栗縣 竹北市",
    "350 100",
    "台北市竹南鎮",
    "100中正區苗栗縣竹南鎮",
    "台北市中正區苗栗縣竹南鎮",
    "350苗栗縣竹南鎮頭份市",
    "台北市苗栗縣竹南鎮",
  ])(
    "ZIP/admin or admin/admin contradictions require confirmation: %s",
    address => {
      const result = detectRemoteArea(address, live);
      expect(result.resolutionStatus).toBe("conflict");
      expect(isRemoteResultUsable(result)).toBe(false);
    }
  );
  it.each([
    "350",
    "35001",
    "350001",
    "35001苗栗縣竹南鎮",
    "350001 苗栗縣竹南鎮",
    "苗栗縣350竹南鎮",
    "苗栗縣竹南鎮 35001",
    "郵遞區號：350 苗栗縣竹南鎮",
  ])("accepts complete 3/5/6 digit postal token: %s", value => {
    expect(detectRemoteArea(value, live)).toMatchObject({
      resolutionStatus: "matched",
      fee: 2000,
      matchedZipCode: "350",
    });
  });
  it.each(["3500", "3500000", "999", "350abc", "abc350"])(
    "direct ZIP validates entire token: %s",
    value => {
      expect(detectByZipCode(value, live).resolutionStatus).toBe("unresolved");
    }
  );
  it("normal is confirmed only with explicit geography and no known scope gaps", () => {
    expect(detectRemoteArea("臺北市中正區中正路350號", live)).toMatchObject({
      fee: 0,
      resolutionStatus: "matched",
      matchedZipCode: "100",
    });
    expect(detectRemoteArea("台北市", live).resolutionStatus).toBe(
      "unresolved"
    );
    expect(detectRemoteArea("苗栗縣", live).resolutionStatus).toBe(
      "unresolved"
    );
    expect(detectRemoteArea("", live).resolutionStatus).toBe("unresolved");
    expect(detectRemoteArea("完全未知", live).resolutionStatus).toBe(
      "unresolved"
    );
  });
  it.each([
    "花蓮縣壽豐鄉",
    "974",
    "花蓮市",
    "屏東縣恆春鎮",
    "南莊",
    "南庄鄉",
    "苗栗縣南莊鄉",
    "臺東縣關山鎮",
    "霧台",
    "宜蘭縣羅東鎮",
    "陽明山",
    "梨山",
    "香山區",
    "新竹市香山區",
    "新竹市",
    "300",
    "300新竹市東區",
  ])(
    "known manual-only/county/special/coarse coverage stays config_gap: %s",
    address => {
      const result = detectRemoteArea(address, live);
      if (address === "300新竹市東區") {
        // V404: an explicit 東區 is outside the configured 香山 exception.
        expect(result).toMatchObject({ fee: 0, resolutionStatus: "matched", requiresConfirmation: false });
        expect(isRemoteResultUsable(result)).toBe(true);
      } else {
        expect(result.resolutionStatus).toBe("config_gap");
        expect(result.requiresConfirmation).toBe(true);
        expect(isRemoteResultUsable(result)).toBe(false);
      }
    }
  );
  it("approved variants consistently resolve the same configured ZIP", () => {
    const config = {
      zones: [
        zone({
          zipCodes: ["353", "902", "636"],
          areas: ["南庄鄉", "霧臺鄉", "臺西鄉"],
        }),
      ],
    };
    for (const address of [
      "南莊",
      "南庄",
      "苗栗縣南莊鄉",
      "霧台鄉",
      "霧臺鄉",
      "台西",
      "臺西鄉",
    ])
      expect(detectRemoteArea(address, config).resolutionStatus).toBe(
        "matched"
      );
    expect(getDistrictsByCity("臺北市")).toEqual(getDistrictsByCity("台北市"));
  });
  it("an explicitly covered district still requires confirmation if another priced county group overlaps", () => {
    const config = {
      zones: [
        zone({ zipCodes: ["946"], areas: ["恆春"] }),
        zone({
          id: "county",
          fee: 4500,
          label: "屏東縣全區",
          areas: ["屏東縣全區"],
          zipCodes: [],
        }),
      ],
    };
    expect(detectRemoteArea("屏東縣恆春鎮", config).resolutionStatus).toBe(
      "config_gap"
    );
  });
  it("unknown/missing configs cannot be treated as normal even if geography is clear", () => {
    expect(detectByZipCode("100", { zones: [] }).resolutionStatus).toBe(
      "config_gap"
    );
    expect(
      detectRemoteArea("臺北市中正區", { zones: [zone({ fee: NaN })] })
        .resolutionStatus
    ).toBe("config_gap");
  });
});

describe("V389 usable result compatibility", () => {
  it.each([
    null,
    undefined,
    {},
    { resolutionStatus: "unresolved" },
    { resolutionStatus: "ambiguous" },
    { resolutionStatus: "conflict" },
    { resolutionStatus: "config_gap", confidence: "high" },
    { resolutionStatus: "matched", requiresConfirmation: true },
    { matchMethod: "none", confidence: "high" },
    { matchMethod: "address_parse", confidence: "low" },
    { matchMethod: "fuzzy", confidence: "medium", requiresConfirmation: true },
  ])("rejects unsafe result %j", result =>
    expect(isRemoteResultUsable(result)).toBe(false)
  );
  it.each([
    { resolutionStatus: "matched", requiresConfirmation: false },
    { matchMethod: "address_parse", confidence: "high" },
    { matchMethod: "zipcode", confidence: "medium" },
    { matchMethod: "fuzzy", confidence: "medium" },
  ])(
    "accepts confirmed/new and sufficiently confident legacy result %j",
    result => expect(isRemoteResultUsable(result)).toBe(true)
  );
});
