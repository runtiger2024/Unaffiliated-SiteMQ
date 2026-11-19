import { describe, expect, it } from "vitest";
import {
  REMOTE_DELIVERY_CORE_METADATA,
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
import { TW_ZIPCODE_MAP } from "../shared/remoteAreaData";

// Synthetic pricing/selectors exercise contracts, not geographic or price claims.
const rule = (
  extra: Partial<RemoteDeliveryAddressRule> = {}
): RemoteDeliveryAddressRule => ({
  id: "landmark",
  label: "陽明山",
  scopeType: "landmark",
  county: "台北市",
  district: "北投區",
  zipCodes: ["112"],
  matchTerms: ["陽明山"],
  ...extra,
});
const local = (
  extra: Partial<RemoteDeliveryZone> = {}
): RemoteDeliveryZone => ({
  id: "local",
  label: "局部範圍",
  level: "remote_1",
  fee: 123,
  zipCodes: [],
  areas: [],
  addressRules: [rule()],
  ...extra,
});
const broad = (zipCodes = ["112"], fee = 0): RemoteDeliveryZone => ({
  id: "broad",
  label: "已設定行政範圍",
  level: fee ? "remote_1" : "normal",
  fee,
  zipCodes,
  areas: ["已設定行政範圍"],
});
const saved = (...zones: RemoteDeliveryZone[]) =>
  validateRemoteDeliveryConfig({ zones });
const pending = (result: ReturnType<typeof detectRemoteArea>) => {
  expect(result.requiresConfirmation).toBe(true);
  expect(result.resolutionStatus).not.toBe("matched");
  expect(isRemoteResultUsable(result)).toBe(false);
};

describe("V392 audit A: canonical projections are display-only", () => {
  it("roundtrips a pending projection without adding an unguarded area, preserving real legacy-only names", () => {
    const canonical = saved(
      local({ addressRules: [rule({ requiresConfirmation: true })] })
    );
    const merged = normalizeRemoteDeliveryConfig(canonical, {
      ...toLegacyRemoteAreas(canonical),
      "123": ["陽明山", "陽明山（需客服確認）", "真正舊手選名稱"],
    });
    expect(merged.zones[0].areas).toEqual(["真正舊手選名稱"]);
    const options = getRemoteDeliveryOptions(merged);
    expect(
      options.filter(option => option.areaName.startsWith("陽明山"))
    ).toHaveLength(1);
    expect(options.find(option => option.ruleId === "landmark")).toMatchObject({
      requiresConfirmation: true,
    });
    expect(options.some(option => option.areaName === "真正舊手選名稱")).toBe(
      true
    );
  });

  it("does not create same-price or stale different-price legacy groups for any canonical projection", () => {
    const canonical = saved(
      local(),
      local({
        id: "second",
        addressRules: [
          rule({
            id: "second",
            district: "士林區",
            zipCodes: ["111"],
          }),
        ],
      })
    );
    const merged = normalizeRemoteDeliveryConfig(canonical, {
      "123": ["陽明山（需客服確認）", "陽明山"],
      "999": ["陽明山（需客服確認）"],
    });
    expect(merged.zones).toEqual(canonical.zones);
    expect(
      getRemoteDeliveryOptions(merged).filter(
        option => !option.ruleId && option.areaName.startsWith("陽明山")
      )
    ).toEqual([]);
  });

  it("suppresses polluted canonical area copies across zones without discarding unrelated areas", () => {
    const canonical = saved(
      local({ addressRules: [rule({ requiresConfirmation: true })] }),
      broad(["111"], 123)
    );
    canonical.zones[1].areas = ["陽明山", "陽明山（需客服確認）", "仍可手選"];
    const options = getRemoteDeliveryOptions(canonical);
    expect(
      options.filter(option => option.areaName.startsWith("陽明山"))
    ).toHaveLength(1);
    expect(options.some(option => option.areaName === "仍可手選")).toBe(true);
    expect(toLegacyRemoteAreas(canonical)["123"]).toEqual([
      "陽明山（需客服確認）",
      "仍可手選",
    ]);
  });
});

describe("V392 audit C: decision identity, equivalent evidence and global rule IDs", () => {
  it.each(["remote_2", "island"] as const)(
    "same fee but %s versus remote_1 is a conflict in either order",
    level => {
      const first = local();
      const second = local({
        id: "second",
        level,
        addressRules: [rule({ id: "second" })],
      });
      for (const zones of [
        [first, second],
        [second, first],
      ]) {
        const result = detectRemoteArea(
          "台北市北投區陽明山1號",
          saved(...zones)
        );
        expect(result.resolutionStatus).toBe("conflict");
        expect(result.matchedRuleIds?.sort()).toEqual(["landmark", "second"]);
        pending(result);
      }
    }
  );

  it("different confirmation or note semantics conflict even when fees and levels agree", () => {
    for (const extra of [
      { requiresConfirmation: true },
      { note: "部分範圍需核對" },
    ]) {
      const result = detectRemoteArea(
        "北投區陽明山1號",
        saved(
          local(),
          local({
            id: "second",
            addressRules: [rule({ id: "second", ...extra })],
          })
        )
      );
      expect(result.resolutionStatus).toBe("conflict");
      pending(result);
    }
  });

  it("retains all rule IDs for genuinely equivalent duplicate selectors", () => {
    const result = detectRemoteArea(
      "北投區陽明山1號",
      saved(
        local(),
        local({
          id: "second",
          addressRules: [rule({ id: "second", county: "臺北市" })],
        })
      )
    );
    expect(result.resolutionStatus).toBe("matched");
    expect(result.matchedRuleIds).toEqual(["landmark", "second"]);
  });

  it("does not invent a road-versus-village hierarchy even at the same price", () => {
    const village = local({
      addressRules: [
        rule({ id: "v", scopeType: "village", matchTerms: ["湖田里"] }),
      ],
    });
    const road = local({
      id: "road",
      addressRules: [
        rule({ id: "r", scopeType: "road", matchTerms: ["竹子湖路"] }),
      ],
    });
    const result = detectRemoteArea(
      "北投區湖田里竹子湖路1號",
      saved(village, road)
    );
    expect(result.resolutionStatus).toBe("conflict");
    pending(result);
  });

  it("rejects cross-zone duplicate rule IDs on read/save and fails closed on raw detector input", () => {
    const zones = [local(), local({ id: "second" })];
    expect(() => validateRemoteDeliveryConfig({ zones })).toThrow(/ID/);
    expect(() => normalizeRemoteDeliveryConfig({ zones }, undefined)).toThrow(
      /ID/
    );
    pending(detectRemoteArea("北投區陽明山1號", { zones }));
    const padded = [
      local(),
      local({
        id: "second",
        addressRules: [rule({ id: " landmark " })],
      }),
    ];
    expect(() => validateRemoteDeliveryConfig({ zones: padded })).toThrow(/ID/);
    pending(detectRemoteArea("北投區陽明山1號", { zones: padded }));
  });
});

describe("V392 audit D: named scope ownership is scope-specific", () => {
  const old = local({
    id: "old",
    label: "陽明山",
    areas: ["陽明山"],
    addressRules: undefined,
  });
  const road = local({
    addressRules: [
      rule({
        id: "road",
        label: "其他路",
        scopeType: "road",
        matchTerms: ["其他路"],
      }),
    ],
  });

  it("an unrelated matched road in the same county/district cannot release 陽明山", () => {
    pending(
      detectRemoteArea(
        "台北市北投區陽明山，其他路1號",
        saved(old, road, broad())
      )
    );
  });

  it("a verified matched rule explicitly bound by the same label can release the guard", () => {
    const bound = local({
      addressRules: [
        rule({
          id: "bound",
          label: "陽明山",
          scopeType: "road",
          matchTerms: ["其他路"],
        }),
      ],
    });
    expect(
      detectRemoteArea("北投區陽明山，其他路1號", saved(old, bound, broad()))
    ).toMatchObject({
      matchedRuleId: "bound",
      resolutionStatus: "matched",
      requiresConfirmation: false,
    });
  });

  it("a scope-bound but unmatched rule, or a pending bound rule, cannot release the guard", () => {
    const bound = local({
      id: "bound-zone",
      addressRules: [
        rule({
          id: "bound",
          label: "陽明山",
          scopeType: "road",
          matchTerms: ["未命中路"],
        }),
      ],
    });
    pending(
      detectRemoteArea(
        "北投區陽明山，其他路1號",
        saved(old, road, bound, broad())
      )
    );
    pending(
      detectRemoteArea(
        "北投區陽明山，其他路1號",
        saved(
          old,
          local({
            addressRules: [
              rule({
                label: "陽明山",
                scopeType: "road",
                matchTerms: ["其他路"],
                requiresConfirmation: true,
              }),
            ],
          }),
          broad()
        )
      )
    );
  });
});

describe("V392 audit E: 424 local evidence, not invented road boundaries", () => {
  const lishan = local({
    id: "lishan",
    label: "梨山",
    areas: ["梨山"],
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
  });
  const district = local({
    id: "district",
    addressRules: [
      rule({
        id: "district",
        label: "和平區",
        county: "台中市",
        district: "和平區",
        zipCodes: ["424"],
        scopeType: "district",
        matchTerms: [],
      }),
    ],
  });

  it.each([
    "424",
    "424001",
    "台中市和平區未知道路1號",
    "424台中市和平區其他里未知路1號",
  ])("V404 bare postal scopes stay pending; complete unmatched addresses use actual district/ZIP rules: %s", address => {
    const explicit = detectRemoteArea(address, saved(lishan, district, broad(["424"], 99)));
    const legacy = detectRemoteArea(address, saved({ ...lishan, addressRules: undefined }, broad(["424"], 99)));
    if (/^\d+$/.test(address)) { pending(explicit); pending(legacy); }
    else { expect(explicit).toMatchObject({ fee: 123, matchedRuleId: "district", resolutionStatus: "matched" }); expect(legacy).toMatchObject({ fee: 99, resolutionStatus: "matched" }); }
  });

  it("accepts only configured local evidence, never inferring another named road's boundary", () => {
    const verified = local({
      id: "verified",
      addressRules: [
        rule({
          id: "verified",
          label: "測試核定路",
          county: "台中市",
          district: "和平區",
          zipCodes: ["424"],
          scopeType: "road",
          matchTerms: ["測試核定路"],
        }),
      ],
    });
    const result = saved(lishan, district, verified, broad(["424"], 99));
    expect(detectRemoteArea("台中市和平區測試核定路1號", result)).toMatchObject(
      {
        resolutionStatus: "matched",
        matchedRuleId: "verified",
        fee: 123,
      }
    );
    expect(detectRemoteArea("台中市和平區梨山1號", result).matchedRuleId).toBe(
      "lishan"
    );
    expect(detectRemoteArea("台中市和平區未知路1號", result)).toMatchObject({ fee: 123, matchedRuleId: "district", resolutionStatus: "matched" });
  });
});

describe("V392 audit F: explicit optional coverage policy", () => {
  it.each(["legacy", "confirmed_only"] as const)(
    "preserves %s through JSON/object normalize and strict save",
    coveragePolicy => {
      const input = { zones: [local(), broad()], coveragePolicy };
      const original = JSON.stringify(input);
      const normalized = normalizeRemoteDeliveryConfig(
        input,
        toLegacyRemoteAreas(saved(...input.zones))
      );
      expect(normalized.coveragePolicy).toBe(coveragePolicy);
      expect(
        normalizeRemoteDeliveryConfig(original, undefined).coveragePolicy
      ).toBe(coveragePolicy);
      expect(validateRemoteDeliveryConfig(normalized).coveragePolicy).toBe(
        coveragePolicy
      );
      expect(JSON.stringify(input)).toBe(original);
    }
  );

  it("missing or legacy policy retains unlisted V389 behavior with or without rules", () => {
    for (const zones of [[broad()], [broad(), local()]]) {
      const config = saved(...zones);
      expect(config).not.toHaveProperty("coveragePolicy");
      for (const candidate of [
        config,
        { ...config, coveragePolicy: "legacy" as const },
      ]) {
        expect(
          detectRemoteArea("台北市中正區中山路1號", candidate)
        ).toMatchObject({ fee: 0, resolutionStatus: "matched" });
      }
    }
  });

  it("V404 confirmed_only is not a general-area whitelist; explicit zero ownership is retained", () => {
    const config = validateRemoteDeliveryConfig({
      zones: [broad(["112"])],
      coveragePolicy: "confirmed_only",
    });
    expect(detectRemoteArea("台北市中正區中山路1號", config)).toMatchObject({ fee: 0, resolutionStatus: "matched" });
    expect(detectByZipCode("100001", config)).toMatchObject({ fee: 0, resolutionStatus: "matched" });
    expect(detectByZipCode("112", config)).toMatchObject({
      fee: 0,
      resolutionStatus: "matched",
      matchedZoneId: "broad",
    });
    expect(
      detectByZipCode("100", { ...config, zones: [broad(["100"])] })
        .resolutionStatus
    ).toBe("matched");
  });

  it.each([null, "", "automatic", true])(
    "rejects unsupported coverage policy %j rather than silently becoming legacy",
    coveragePolicy => {
      const input = { zones: [broad()], coveragePolicy };
      expect(() => normalizeRemoteDeliveryConfig(input, undefined)).toThrow(
        /政策/
      );
      expect(() => validateRemoteDeliveryConfig(input as never)).toThrow(
        /政策/
      );
      pending(detectByZipCode("100", input as never));
    }
  );
});

describe("V392 validation-only 290 service boundary and mobile metadata", () => {
  const special = rule({
    id: "service",
    label: "釣魚臺",
    county: "宜蘭縣",
    district: "釣魚臺",
    zipCodes: ["290"],
    scopeType: "district",
    matchTerms: [],
    requiresConfirmation: true,
  });

  it("accepts only pending rule scope, preserves it on roundtrip, and never accepts broad 290 coverage", () => {
    expect(TW_ZIPCODE_MAP["290"]).toBeUndefined();
    const config = saved(local({ addressRules: [special] }));
    expect(
      normalizeRemoteDeliveryConfig(config, toLegacyRemoteAreas(config))
        .zones[0].addressRules
    ).toEqual([special]);
    expect(
      getRemoteDeliveryOptions(config).find(
        option => option.ruleId === "service"
      )
    ).toMatchObject({ requiresConfirmation: true });
    expect(() =>
      saved(
        local({ addressRules: [{ ...special, requiresConfirmation: false }] })
      )
    ).toThrow();
    expect(() =>
      saved(
        local({
          addressRules: [{ ...special, requiresConfirmation: undefined }],
        })
      )
    ).toThrow();
    expect(() =>
      saved(local({ addressRules: [{ ...special, county: "台北市" }] }))
    ).toThrow();
    expect(() => saved(broad(["290"], 123))).toThrow();
  });

  it.each(["290", "290001", "釣魚臺", "宜蘭縣釣魚臺", "290宜蘭縣釣魚臺"])(
    "valid postal/service scope stays pending, never nonexistent/free/deliverable: %s",
    address => {
      for (const config of [
        saved(local({ addressRules: [special] })),
        saved(broad()),
      ]) {
        const result = detectRemoteArea(address, config);
        pending(result);
        expect(result.matchedZipCode).toBe("290");
        expect(result.reason).toContain("物流配送服務");
        expect(result.reason).not.toMatch(/不存在|無效/);
      }
    }
  );

  it("direct290 stays pending regardless of configured fees, and contradictions remain conflicts", () => {
    const config = saved(local({ addressRules: [special] }));
    pending(detectByZipCode("290001", config));
    expect(detectRemoteArea("290台北市中正區", config).resolutionStatus).toBe(
      "conflict"
    );
    expect(detectRemoteArea("290 112", config).resolutionStatus).toBe(
      "conflict"
    );
  });

  it("metadata is portable JSON and accurately disclaims unsupported exclusions", () => {
    expect(
      JSON.parse(JSON.stringify(REMOTE_DELIVERY_CORE_METADATA))
    ).toMatchObject({
      configVersion: 2,
      coreContractVersion: 2,
      addressRuleSupport: 1,
      features: {
        coveragePolicy: true,
        guardedLegacyProjection: true,
        globalRuleIds: true,
        exclusions: false,
      },
    });
  });
});
