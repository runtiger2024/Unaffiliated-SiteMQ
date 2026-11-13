import { describe, it, expect } from "vitest";
import { detectRemoteArea, detectByZipCode, RemoteAreaConfig } from "../shared/remoteAreaDetector";
import { DEFAULT_REMOTE_ZIPCODES, TW_ZIPCODE_MAP } from "../shared/remoteAreaData";

// Build config from DEFAULT_REMOTE_ZIPCODES
const defaultConfig: RemoteAreaConfig = {
  zones: Object.entries(DEFAULT_REMOTE_ZIPCODES).map(([id, data]) => ({
    id,
    label: data.label,
    level: data.level,
    fee: data.fee,
    zipCodes: data.zipCodes,
  })),
};

describe("remoteAreaDetector", () => {
  describe("detectRemoteArea - 郵遞區號判別", () => {
    it("should detect normal area by zipcode (100 = 台北市中正區)", () => {
      const result = detectRemoteArea("100", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.level).toBe("normal");
      expect(result.matchedCity).toBe("台北市");
      expect(result.matchedDistrict).toBe("中正區");
      expect(result.confidence).toBe("high");
      expect(result.matchMethod).toBe("zipcode");
    });

    it("should detect remote_1 area by zipcode (226 = 新北市平溪區)", () => {
      const result = detectRemoteArea("226", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_1");
      expect(result.matchedCity).toBe("新北市");
      expect(result.matchedDistrict).toBe("平溪區");
      expect(result.fee).toBe(1800);
    });

    it("should detect remote_2 area by zipcode (974 = 花蓮縣壽豐鄉)", () => {
      const result = detectRemoteArea("974", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_2");
      expect(result.matchedCity).toBe("花蓮縣");
      expect(result.fee).toBe(2500);
    });

    it("should detect island area by zipcode (880 = 澎湖縣馬公市)", () => {
      const result = detectRemoteArea("880", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
      expect(result.matchedCity).toBe("澎湖縣");
      expect(result.fee).toBe(7000);
    });

    it("should detect island area for 金門 (890)", () => {
      const result = detectRemoteArea("890", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
      expect(result.matchedCity).toBe("金門縣");
    });

    it("should handle zipcode with full address (974花蓮縣壽豐鄉...)", () => {
      const result = detectRemoteArea("974花蓮縣壽豐鄉志學村中正路一段1號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_2");
      expect(result.matchedZipCode).toBe("974");
      expect(result.confidence).toBe("high");
    });
  });

  describe("detectRemoteArea - 地址文字解析", () => {
    it("should detect by city + district (花蓮縣壽豐鄉)", () => {
      const result = detectRemoteArea("花蓮縣壽豐鄉志學村中正路一段1號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_2");
      expect(result.matchedCity).toBe("花蓮縣");
      expect(result.matchedDistrict).toBe("壽豐鄉");
    });

    it("should detect normal area by address (台北市大安區)", () => {
      const result = detectRemoteArea("台北市大安區忠孝東路四段100號", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.level).toBe("normal");
      expect(result.matchedCity).toBe("台北市");
    });

    it("should handle 臺 variant (臺北市 → 台北市)", () => {
      const result = detectRemoteArea("臺北市中正區重慶南路一段1號", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.matchedCity).toBe("台北市");
    });

    it("should detect 屏東縣偏遠 (屏東縣恆春鎮)", () => {
      const result = detectRemoteArea("屏東縣恆春鎮中山路100號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.matchedCity).toBe("屏東縣");
    });

    it("should detect 台東偏遠 (台東縣關山鎮)", () => {
      const result = detectRemoteArea("台東縣關山鎮中華路1號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_2");
    });
  });

  describe("detectRemoteArea - 離島判別", () => {
    it("should detect 澎湖 as island", () => {
      const result = detectRemoteArea("澎湖縣馬公市中正路100號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });

    it("should detect 金門 as island", () => {
      const result = detectRemoteArea("金門縣金城鎮民生路1號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });

    it("should detect 連江 (馬祖) as island", () => {
      const result = detectRemoteArea("連江縣南竿鄉介壽村1號", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });

    it("should detect 小琉球 as island (929)", () => {
      const result = detectRemoteArea("929", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });

    it("should detect 綠島 as island (951)", () => {
      const result = detectRemoteArea("951", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });

    it("should detect 蘭嶼 as island (952)", () => {
      const result = detectRemoteArea("952", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("island");
    });
  });

  describe("detectRemoteArea - 邊界情況", () => {
    it("should return default for empty string", () => {
      const result = detectRemoteArea("", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.matchMethod).toBe("none");
      expect(result.resolutionStatus).toBe("unresolved");
      expect(result.requiresConfirmation).toBe(true);
    });

    it("should return default for single character", () => {
      const result = detectRemoteArea("a", defaultConfig);
      expect(result.matchMethod).toBe("none");
      expect(result.resolutionStatus).toBe("unresolved");
      expect(result.requiresConfirmation).toBe(true);
    });

    it("should handle address with extra spaces", () => {
      const result = detectRemoteArea("  974  花蓮縣壽豐鄉  ", defaultConfig);
      expect(result.isRemote).toBe(true);
    });

    it("should detect 花蓮市 as normal (not remote)", () => {
      // 花蓮市(970)、吉安鄉(973)、新城鄉(971) 不在 remote_2 清單中
      const result = detectRemoteArea("970", defaultConfig);
      expect(result.level).toBe("normal");
    });
  });

  describe("detectByZipCode", () => {
    it("should detect normal area", () => {
      const result = detectByZipCode("100", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.level).toBe("normal");
      expect(result.resolutionStatus).toBe("matched");
      expect(result.requiresConfirmation).toBe(false);
    });

    it("should detect remote area", () => {
      const result = detectByZipCode("974", defaultConfig);
      expect(result.isRemote).toBe(true);
      expect(result.level).toBe("remote_2");
    });

    it("should handle unknown zipcode", () => {
      const result = detectByZipCode("999", defaultConfig);
      expect(result.isRemote).toBe(false);
      expect(result.label).toBe("無法識別的郵遞區號");
      expect(result.resolutionStatus).toBe("unresolved");
      expect(result.requiresConfirmation).toBe(true);
    });
  });

  describe("TW_ZIPCODE_MAP data integrity", () => {
    it("should have entries for all major cities", () => {
      const cities = new Set(Object.values(TW_ZIPCODE_MAP).map(v => v.city));
      expect(cities.has("台北市")).toBe(true);
      expect(cities.has("新北市")).toBe(true);
      expect(cities.has("台中市")).toBe(true);
      expect(cities.has("台南市")).toBe(true);
      expect(cities.has("高雄市")).toBe(true);
      expect(cities.has("花蓮縣")).toBe(true);
      expect(cities.has("台東縣")).toBe(true);
      expect(cities.has("澎湖縣")).toBe(true);
      expect(cities.has("金門縣")).toBe(true);
      expect(cities.has("連江縣")).toBe(true);
    });

    it("should have all zipcodes as 3-digit strings", () => {
      for (const zip of Object.keys(TW_ZIPCODE_MAP)) {
        expect(zip).toMatch(/^\d{3}$/);
      }
    });

    it("should have all DEFAULT_REMOTE_ZIPCODES referencing valid zipcodes", () => {
      for (const [, data] of Object.entries(DEFAULT_REMOTE_ZIPCODES)) {
        for (const zip of data.zipCodes) {
          expect(TW_ZIPCODE_MAP[zip]).toBeDefined();
        }
      }
    });
  });

  describe("Custom config support", () => {
    it("should use custom config for detection", () => {
      const customConfig: RemoteAreaConfig = {
        zones: [
          { id: "normal", label: "一般地區", level: "normal", fee: 0, zipCodes: [] },
          { id: "custom_remote", label: "自訂偏遠", level: "remote_1", fee: 3000, zipCodes: ["100", "103"] },
        ],
      };

      // 台北市中正區 (100) should be remote in custom config
      const result = detectRemoteArea("100", customConfig);
      expect(result.isRemote).toBe(true);
      expect(result.fee).toBe(3000);
      expect(result.label).toBe("自訂偏遠");
    });
  });
});
