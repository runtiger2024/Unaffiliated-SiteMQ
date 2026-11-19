import { describe, expect, it } from "vitest";
import {
  getRemoteDeliveryOptions,
  isRemoteResultUsable,
  normalizeRemoteDeliveryConfig,
  toLegacyRemoteAreas,
  validateRemoteDeliveryConfig,
  type RemoteDeliveryAddressRule,
  type RemoteDeliveryZone,
} from "../shared/remoteDeliveryConfig";
import {
  detectByZipCode,
  detectRemoteArea,
} from "../shared/remoteAreaDetector";

// Synthetic fixtures only: no live price or coverage updates.
const rule = (
  extra: Partial<RemoteDeliveryAddressRule> = {}
): RemoteDeliveryAddressRule => ({
  id: "local",
  label: "陽明山",
  scopeType: "landmark",
  county: "台北市",
  district: "北投區",
  zipCodes: ["112"],
  matchTerms: ["陽明山"],
  ...extra,
});
const zone = (extra: Partial<RemoteDeliveryZone> = {}): RemoteDeliveryZone => ({
  id: "local-zone",
  label: "詳細地址",
  level: "remote_1",
  fee: 1234,
  zipCodes: [],
  areas: [],
  addressRules: [rule()],
  ...extra,
});
const broad = (zipCodes = ["112"], fee = 321): RemoteDeliveryZone => ({
  id: "broad",
  label: "一般行政範圍",
  level: fee ? "remote_1" : "normal",
  fee,
  zipCodes,
  areas: ["一般行政範圍"],
});
const config = (...zones: RemoteDeliveryZone[]) =>
  validateRemoteDeliveryConfig({ zones });
const pending = (result: ReturnType<typeof detectRemoteArea>) => {
  expect(result.requiresConfirmation).toBe(true);
  expect(result.resolutionStatus).not.toBe("matched");
  expect(isRemoteResultUsable(result)).toBe(false);
};

describe("V392 version-2 address rule configuration", () => {
  it("preserves complete rule fields, explicit false, note, IDs and [] without mutating source", () => {
    const source = {
      version: 2,
      zones: [
        zone({
          addressRules: [
            rule({ requiresConfirmation: false, note: "營運確認範圍" }),
          ],
        }),
        broad(),
      ],
    };
    const original = JSON.stringify(source);
    const result = normalizeRemoteDeliveryConfig(source, undefined);
    expect(result.version).toBe(2);
    expect(result.zones).toEqual(source.zones);
    expect(validateRemoteDeliveryConfig({ zones: result.zones }).zones).toEqual(
      source.zones
    );
    expect(
      normalizeRemoteDeliveryConfig(JSON.stringify(source), undefined)
    ).toEqual(result);
    expect(JSON.stringify(source)).toBe(original);
    expect(
      config(zone({ addressRules: [], areas: ["手選範圍"] })).zones[0]
        .addressRules
    ).toEqual([]);
  });
  it("retains same-price parent identities and merges only legacy names, not rule coverage", () => {
    const first = zone({ id: "a" });
    const second = zone({
      id: "b",
      addressRules: [
        rule({ id: "b-rule", district: "士林區", zipCodes: ["111"] }),
      ],
    });
    const result = normalizeRemoteDeliveryConfig(
      { zones: [first, second] },
      { "1234": ["未定地名"] }
    );
    expect(result.zones.slice(0, 2)).toEqual([first, second]);
    expect(result.zones[2].zipCodes).toEqual([]);
    expect(result.zones[2].areas).toEqual(["未定地名"]);
  });
  it("does not broaden zone ZIPs from literal rules", () => {
    const result = config(zone());
    expect(result.zones[0].zipCodes).toEqual([]);
    expect(result.zones[0].addressRules![0].zipCodes).toEqual(["112"]);
    expect(
      result.warnings.some(warning => warning.code === "manual_only")
    ).toBe(false);
  });
  it("allows repeated three-digit ZIPs across fine rules, but rejects duplicate broad ZIPs", () => {
    expect(
      config(
        zone(),
        zone({
          id: "other",
          fee: 2345,
          addressRules: [rule({ id: "other", matchTerms: ["竹子湖"] })],
        })
      ).zones
    ).toHaveLength(2);
    expect(() => config(broad(), broad(["112"], 999))).toThrow();
  });
  it("accepts official 台/臺 and 南莊/南庄 variants without rewriting source names", () => {
    const r = rule({ county: "臺北市" });
    expect(
      config(zone({ addressRules: [r] })).zones[0].addressRules![0].county
    ).toBe("臺北市");
    expect(
      config(
        zone({
          addressRules: [
            rule({
              county: "苗栗縣",
              district: "南莊鄉",
              zipCodes: ["353"],
              scopeType: "district",
              matchTerms: [],
            }),
          ],
        })
      ).zones[0].addressRules
    ).toHaveLength(1);
  });
  it.each(["東區", "北區", "香山區"])(
    "validates official %s under coarse 新竹市300 without postal map additions",
    district => {
      expect(() =>
        config(
          zone({
            addressRules: [
              rule({
                county: "新竹市",
                district,
                zipCodes: ["300"],
                scopeType: "district",
                matchTerms: [],
              }),
            ],
          })
        )
      ).not.toThrow();
    }
  );
  it.each([
    { id: "" },
    { label: " " },
    { scopeType: "regex" },
    { county: "桃園市" },
    { district: "陽明山" },
    { zipCodes: [] },
    { zipCodes: ["111"] },
    { zipCodes: ["112001"] },
    { zipCodes: ["999"] },
    { zipCodes: ["112", "112"] },
    { matchTerms: [] },
    { matchTerms: [".*"] },
    { matchTerms: ["陽"] },
    { requiresConfirmation: "true" },
    { note: 1 },
    { note: "a\nb" },
    { fee: 4500 },
    { scopeType: "village", matchTerms: ["竹圍"] },
    { scopeType: "road", matchTerms: ["中山"] },
    { scopeType: "district", matchTerms: ["陽明山"] },
    { county: "新竹市", district: "無此區", zipCodes: ["300"] },
  ])("rejects malformed or geographically inconsistent rule %j", extra => {
    const bad = zone({ addressRules: [rule(extra as never)] });
    expect(() => config(bad)).toThrow(/偏遠派送設定/);
    expect(() =>
      normalizeRemoteDeliveryConfig({ zones: [bad] }, undefined)
    ).toThrow();
    pending(detectRemoteArea("112台北市北投區陽明山1號", { zones: [bad] }));
  });
  it("rejects non-array rules and duplicate IDs within a zone", () => {
    expect(() => config(zone({ addressRules: {} as never }))).toThrow();
    expect(() => config(zone({ addressRules: [rule(), rule()] }))).toThrow(
      /ID/
    );
  });
  it("exports stable zone+rule options, reference labels, note, pending flag, and explicit normal zero", () => {
    const result = config(
      zone({
        areas: ["陽明山"],
        addressRules: [
          rule({ requiresConfirmation: true, note: "邊界待確認" }),
        ],
      }),
      broad()
    );
    const options = getRemoteDeliveryOptions(result);
    expect(options[0]).toEqual({
      id: "normal",
      zoneId: "normal",
      areaName: "一般地區（自行確認）",
      label: "一般地區（自行確認）",
      fee: 0,
      level: "normal",
    });
    const selected = options.find(option => option.ruleId === "local")!;
    expect(selected).toMatchObject({
      zoneId: "local-zone",
      ruleId: "local",
      fee: 1234,
      requiresConfirmation: true,
      note: "邊界待確認",
    });
    expect(selected.label).toContain("需客服確認");
    expect(selected.label).toContain("NT$1,234／方起");
    expect(options.filter(option => option.areaName === "陽明山")).toHaveLength(
      1
    );
    expect(options.find(option => option.zoneId === "broad")!.label).toContain(
      "NT$321／方起"
    );
    expect(
      getRemoteDeliveryOptions(
        config(zone({ fee: 6789, addressRules: [rule()] }), broad())
      ).find(option => option.ruleId === "local")!.id
    ).toBe(selected.id);
    expect(
      result.warnings.some(
        warning => warning.code === "address_rule_confirmation"
      )
    ).toBe(true);
    expect(isRemoteResultUsable(selected)).toBe(false);
  });
  it("keeps rule names and confirmation in names-only legacy projection without losing canonical rules", () => {
    const result = config(
      zone({
        areas: ["陽明山", "原手選"],
        addressRules: [rule({ requiresConfirmation: true })],
      })
    );
    expect(toLegacyRemoteAreas(result)["1234"]).toEqual([
      "原手選",
      "陽明山（需客服確認）",
    ]);
    expect(result.zones[0].addressRules![0].requiresConfirmation).toBe(true);
  });
});

describe("V392 scope precedence and fail-closed detection", () => {
  it.each([
    "台北市北投區陽明山1號",
    "112台北市北投區陽明山中山路1號",
    "112001 臺北市北投區陽明山竹子湖路1號",
    "北投區陽明山1號",
  ])(
    "fine rule precedes general ZIP, inheriting configured fee: %s",
    address => {
      expect(detectRemoteArea(address, config(zone(), broad()))).toMatchObject({
        fee: 1234,
        matchedZoneId: "local-zone",
        matchedRuleId: "local",
        resolutionStatus: "matched",
        requiresConfirmation: false,
      });
      expect(
        detectRemoteArea(address, config(zone({ fee: 79 }), broad())).fee
      ).toBe(79);
    }
  );
  it("exact district rule overrides an older higher broad ZIP price rather than selecting max", () => {
    const district = zone({
      fee: 50,
      addressRules: [rule({ scopeType: "district", matchTerms: [] })],
    });
    expect(
      detectRemoteArea(
        "台北市北投區一般路1號",
        config(district, broad(["112"], 9999))
      )
    ).toMatchObject({
      fee: 50,
      matchedRuleId: "local",
      resolutionStatus: "matched",
    });
    expect(
      detectByZipCode("112", config(district, broad(["112"], 9999))).fee
    ).toBe(50);
  });
  it("road/village/landmark scopes are equally fine; differing fees fail closed, not max", () => {
    const village = zone({
      id: "village",
      fee: 300,
      addressRules: [
        rule({ id: "v", scopeType: "village", matchTerms: ["湖田里"] }),
      ],
    });
    const road = zone({
      id: "road",
      fee: 9000,
      addressRules: [
        rule({ id: "r", scopeType: "road", matchTerms: ["竹子湖路"] }),
      ],
    });
    const result = detectRemoteArea(
      "台北市北投區湖田里竹子湖路1號",
      config(village, road, broad())
    );
    expect(result.resolutionStatus).toBe("conflict");
    expect(result.fee).toBe(0);
    pending(result);
  });
  it("same-specificity district price conflicts fail closed", () => {
    const first = zone({
      addressRules: [rule({ scopeType: "district", matchTerms: [] })],
    });
    const second = zone({
      id: "second",
      fee: 99,
      addressRules: [
        rule({ id: "second", scopeType: "district", matchTerms: [] }),
      ],
    });
    expect(
      detectRemoteArea("北投區中山路1號", config(first, second, broad()))
        .resolutionStatus
    ).toBe("conflict");
  });
  it("equal-price overlapping fine scopes are usable, but any pending winner remains pending", () => {
    const other = zone({
      id: "second",
      addressRules: [rule({ id: "second" })],
    });
    expect(
      detectRemoteArea("北投區陽明山1號", config(zone(), other))
        .resolutionStatus
    ).toBe("matched");
    pending(
      detectRemoteArea(
        "北投區陽明山1號",
        config(zone(), {
          ...other,
          addressRules: [rule({ id: "second", requiresConfirmation: true })],
        })
      )
    );
  });
  it.each(["112台北市北投區陽明山中山路1號", "台北市北投區陽明山1號"])(
    "pending rule never falls through to general ZIP or zero: %s",
    address => {
      const result = detectRemoteArea(
        address,
        config(
          zone({
            fee: 0,
            addressRules: [
              rule({ requiresConfirmation: true, note: "範圍待確認" }),
            ],
          }),
          broad(["112"], 0)
        )
      );
      pending(result);
      expect(result.label).toContain("需客服確認");
      expect(result.note).toBe("範圍待確認");
    }
  );
  it.each([
    "台北市北投區陽明山中山路1號",
    "112臺北市北投區陽明山1號",
    "台北市士林區陽明山1號",
  ])(
    "unconfigured landmark after full district is guarded before ordinary ZIP: %s",
    address => {
      const legacy = {
        zones: [
          broad(["111", "112"], 0),
          zone({
            addressRules: undefined,
            areas: ["陽明山"],
            label: "陽明山",
            zipCodes: [],
          }),
        ],
      };
      expect(detectRemoteArea(address, legacy).resolutionStatus).toBe(
        "config_gap"
      );
      pending(detectRemoteArea(address, legacy));
    }
  );
  it("a district rule cannot hide an unresolved landmark", () => {
    const district = zone({
      addressRules: [rule({ scopeType: "district", matchTerms: [] })],
    });
    const legacy = zone({
      id: "old",
      label: "陽明山",
      areas: ["陽明山"],
      addressRules: undefined,
    });
    pending(
      detectRemoteArea(
        "台北市北投區陽明山1號",
        config(district, legacy, broad())
      )
    );
  });
  it("configured landmark does not extend to all 北投/士林 or an unrelated road", () => {
    const result = config(zone(), broad(["111", "112"], 0));
    expect(detectRemoteArea("台北市北投區中央路1號", result)).toMatchObject({
      fee: 0,
      resolutionStatus: "matched",
      matchedZoneId: "broad",
    });
    expect(detectRemoteArea("台北市士林區中正路1號", result)).toMatchObject({
      fee: 0,
      resolutionStatus: "matched",
    });
    expect(detectRemoteArea("台北市北投區陽明山路1號", result)).toMatchObject({
      fee: 0,
      resolutionStatus: "matched",
    });
    pending(detectRemoteArea("台北市士林區陽明山1號", result));
  });
  it.each([
    "350台北市北投區陽明山1號",
    "112台北市士林區陽明山1號",
    "112苗栗縣竹南鎮",
    "112 111 台北市北投區陽明山1號",
    "300新竹市竹南鎮中正路1號",
  ])("postal/admin contradictions run before rules: %s", address => {
    expect(
      detectRemoteArea(address, config(zone(), broad())).resolutionStatus
    ).toBe("conflict");
  });
  it.each(["竹南路350號", "台北市竹南路1號", "北投區新陽明山1號"])(
    "no arbitrary substring or 竹南路 administrative match: %s",
    address => {
      expect(
        detectRemoteArea(address, config(zone(), broad())).matchedRuleId
      ).toBeUndefined();
    }
  );
  it("requires county to distinguish repeated administrative names even when only one rule exists", () => {
    const local = zone({
      addressRules: [
        rule({
          county: "台北市",
          district: "中正區",
          zipCodes: ["100"],
          scopeType: "road",
          matchTerms: ["中山路"],
        }),
      ],
    });
    expect(
      detectRemoteArea("中正區中山路1號", config(local)).resolutionStatus
    ).toBe("ambiguous");
    expect(
      detectRemoteArea("100中正區中山路1號", config(local)).resolutionStatus
    ).toBe("matched");
  });
  it("V404 confirmed_only keeps explicit exceptions, unlisted addresses are general regardless of rule presence", () => {
    expect(
      detectRemoteArea("台北市中正區中山路1號", {
        ...config(zone(), broad()),
        coveragePolicy: "confirmed_only",
      })
    ).toMatchObject({ fee: 0, resolutionStatus: "matched", requiresConfirmation: false });
    expect(
      detectRemoteArea("台北市中正區中山路1號", config(zone(), broad()))
    ).toMatchObject({ fee: 0, resolutionStatus: "matched" });
    expect(
      detectRemoteArea("台北市中正區中山路1號", { zones: [broad()] })
    ).toMatchObject({ fee: 0, resolutionStatus: "matched" });
  });
});

describe("V392 coarse postal and village detail guards", () => {
  const hsinchu = config(
    zone({
      addressRules: [
        rule({
          scopeType: "district",
          county: "新竹市",
          district: "香山區",
          zipCodes: ["300"],
          matchTerms: [],
        }),
      ],
    }),
    broad(["300"], 0)
  );
  it.each(["300", "300001", "新竹市", "300新竹市"])(
    "bare300 cannot identify a paid district exception: %s",
    address => pending(detectRemoteArea(address, hsinchu))
  );
  it.each(["新竹市香山區中山路1號", "300新竹市香山區育德街188號"])(
    "complete 香山 district selects only that configured district: %s",
    address => {
      expect(detectRemoteArea(address, hsinchu)).toMatchObject({
        fee: 1234,
        matchedDistrict: "香山區",
        matchedRuleId: "local",
        resolutionStatus: "matched",
      });
    }
  );
  it.each(["新竹市東區中山路1號", "300新竹市北區中正路1號"])(
    "East/North explicit general scope does not inherit 香山 fee: %s",
    address => {
      expect(detectRemoteArea(address, hsinchu)).toMatchObject({
        fee: 0,
        resolutionStatus: "matched",
        matchedZoneId: "broad",
      });
    }
  );
  it("direct300 requires detail, without inventing six-digit scope coverage", () =>
    pending(detectByZipCode("300001", hsinchu)));
  const peace = config(
    zone({
      fee: 10,
      addressRules: [
        rule({
          id: "district",
          county: "台中市",
          district: "和平區",
          zipCodes: ["424"],
          scopeType: "district",
          matchTerms: [],
        }),
      ],
    }),
    zone({
      id: "lishan",
      fee: 20,
      addressRules: [
        rule({
          id: "lishan",
          label: "梨山",
          county: "台中市",
          district: "和平區",
          zipCodes: ["424"],
          matchTerms: ["梨山"],
        }),
      ],
    }),
    broad(["424"], 0)
  );
  it.each(["424", "台中市和平區", "424台中市和平區"])(
    "bare424 or missing place/detail stays pending despite district rule: %s",
    address => pending(detectRemoteArea(address, peace))
  );
  it("same424 is resolved by fine rule before district and broad postal rule", () => {
    expect(
      detectRemoteArea("424台中市和平區梨山中正路1號", peace)
    ).toMatchObject({
      fee: 20,
      matchedRuleId: "lishan",
      resolutionStatus: "matched",
    });
    expect(detectRemoteArea("台中市和平區博愛里東關路1號", peace)).toMatchObject({ fee: 10, matchedRuleId: "district", resolutionStatus: "matched" });
    pending(detectByZipCode("424001", peace));
  });
  it("V404 legacy 梨山 guards bare 424 but not a complete unmatched address", () => {
    const legacy = {
      zones: [
        broad(["424"], 10),
        zone({ label: "梨山", areas: ["梨山"], addressRules: undefined }),
      ],
    };
    pending(detectRemoteArea("424", legacy));
    pending(detectRemoteArea("台中市和平區", legacy));
    pending(detectByZipCode("424001", legacy));
    expect(detectRemoteArea("台中市和平區博愛里東關路1號", legacy)).toMatchObject({ fee: 10, resolutionStatus: "matched" });
  });
  it("V404 village exceptions match literally, without forcing villages on unrelated complete addresses", () => {
    const local = zone({
      addressRules: [
        rule({
          county: "新北市",
          district: "淡水區",
          zipCodes: ["251"],
          scopeType: "village",
          label: "竹圍里",
          matchTerms: ["竹圍里"],
        }),
      ],
    });
    const result = config(local, broad(["251"], 0));
    expect(detectRemoteArea("251新北市淡水區中正路1號", result)).toMatchObject({ fee: 0, resolutionStatus: "matched", requiresConfirmation: false });
    expect(
      detectRemoteArea("新北市淡水區竹圍里民族路1號", result)
    ).toMatchObject({
      fee: 1234,
      matchedRuleId: "local",
      resolutionStatus: "matched",
    });
    expect(
      detectRemoteArea("新北市淡水區其他里中正路1號", result)
    ).toMatchObject({ fee: 0, resolutionStatus: "matched" });
  });
  it("water里553 and 埔里545 fees use fixture data only, with independent adjustment", () => {
    const shuili = broad(["553"], 1800);
    const puli = zone({
      id: "puli",
      fee: 456,
      addressRules: [
        rule({
          county: "南投縣",
          district: "埔里鎮",
          zipCodes: ["545"],
          scopeType: "district",
          matchTerms: [],
        }),
      ],
    });
    const result = config(shuili, puli);
    expect(detectRemoteArea("南投縣水里鄉中山路1號", result)).toMatchObject({
      fee: 1800,
      matchedZipCode: "553",
      resolutionStatus: "matched",
    });
    expect(detectRemoteArea("南投縣埔里鎮中山路1號", result)).toMatchObject({
      fee: 456,
      resolutionStatus: "matched",
    });
    expect(
      detectRemoteArea(
        "南投縣埔里鎮中山路1號",
        config(shuili, { ...puli, fee: 987 })
      ).fee
    ).toBe(987);
  });
  it("grouped 台南 district rules retain per-parent fees without hardcoded business prices", () => {
    const districts = [
      zone({
        id: "group-a",
        fee: 12,
        addressRules: [
          rule({
            id: "zuozhen",
            county: "台南市",
            district: "左鎮區",
            zipCodes: ["713"],
            scopeType: "district",
            matchTerms: [],
          }),
        ],
      }),
      zone({
        id: "group-b",
        fee: 34,
        addressRules: [
          rule({
            id: "yujing",
            county: "台南市",
            district: "玉井區",
            zipCodes: ["714"],
            scopeType: "district",
            matchTerms: [],
          }),
        ],
      }),
    ];
    const result = config(...districts, broad(["713", "714"], 999));
    expect(detectRemoteArea("臺南市左鎮區中山路1號", result)).toMatchObject({
      fee: 12,
      matchedZoneId: "group-a",
      resolutionStatus: "matched",
    });
    expect(detectRemoteArea("台南市玉井區中正路1號", result)).toMatchObject({
      fee: 34,
      matchedZoneId: "group-b",
      resolutionStatus: "matched",
    });
  });
});
