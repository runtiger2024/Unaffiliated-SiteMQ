export interface LegacyMemberLevel {
  code: string;
  discountRate: string | number;
  pointsMultiplier: string | number;
  freeInsurance: boolean;
  prioritySupport: boolean;
  benefits: unknown;
  isDefault: boolean;
  isActive: boolean;
}

/** A neutral archived tier retains its code on historical member records. */
export function isNeutralGoldLevel(level: LegacyMemberLevel): boolean {
  return level.code === "GOLD" &&
    String(level.discountRate).trim() !== "" && Number(level.discountRate) === 0 &&
    String(level.pointsMultiplier).trim() !== "" && Number(level.pointsMultiplier) === 1 &&
    level.freeInsurance === false && level.prioritySupport === false &&
    Array.isArray(level.benefits) && level.benefits.length === 0 &&
    level.isDefault === false;
}

export function isArchivedNeutralGoldLevel(level: LegacyMemberLevel): boolean {
  return level.isActive === false && isNeutralGoldLevel(level);
}
