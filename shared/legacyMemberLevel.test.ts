import { describe, expect, it } from "vitest";
import { isNeutralGoldLevel, isArchivedNeutralGoldLevel } from "./legacyMemberLevel";
const neutral = { code: "GOLD", discountRate: "0", pointsMultiplier: "1.00", freeInsurance: false, prioritySupport: false, benefits: [], isDefault: false, isActive: true };
describe("neutral legacy member level", () => {
  it("accepts only the verified neutral GOLD tier", () => {
    expect(isNeutralGoldLevel(neutral)).toBe(true);
    expect(isNeutralGoldLevel({ ...neutral, discountRate: 0, pointsMultiplier: 1 })).toBe(true);
    expect(isArchivedNeutralGoldLevel(neutral)).toBe(false);
    expect(isArchivedNeutralGoldLevel({ ...neutral, isActive: false })).toBe(true);
  });
  it.each([
    { code: "VIP" }, { code: "NORMAL" }, { discountRate: "0.01" }, { discountRate: "" },
    { pointsMultiplier: "1.5" }, { freeInsurance: true }, { prioritySupport: true },
    { benefits: ["運費優惠"] }, { benefits: null }, { isDefault: true },
  ])("preserves active or non-neutral entitlements %j", change => {
    expect(isNeutralGoldLevel({ ...neutral, ...change })).toBe(false);
    expect(isArchivedNeutralGoldLevel({ ...neutral, isActive: false, ...change })).toBe(false);
  });
});
