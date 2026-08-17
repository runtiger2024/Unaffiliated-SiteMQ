import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

describe("V163 production-internal build environment", () => {
  it("never inherits EAS preview variables for the customer productionInternal APK", () => {
    const eas = JSON.parse(readFileSync(resolve(root, "../piggy-mobile/eas.json"), "utf8"));
    const profile = eas.build.productionInternal;
    expect(profile.environment).toBe("production");
    expect(profile.channel).toBe("production-internal");
    expect(profile.env.EXPO_PUBLIC_API_BASE_URL).toBe("https://runpiggy-api.onrender.com");
    expect(profile.env.EXPO_PUBLIC_STAGING_MODE).toBe("false");
  });
});
