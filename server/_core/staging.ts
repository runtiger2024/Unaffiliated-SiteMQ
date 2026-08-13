/**
 * Staging safety boundary.
 *
 * STAGING_MODE=true means the process may use an isolated database, but it
 * must never send notifications, create payment orders, or call invoicing APIs.
 */
export const isStagingMode = process.env.STAGING_MODE === "true";

export function isExternalEffectBlocked(): boolean {
  return isStagingMode;
}

export function externalEffectBlockedMessage(effect: string): string {
  return `STAGING_MODE 已啟用：已封鎖「${effect}」外部副作用。`;
}

export function assertExternalEffectAllowed(effect: string): void {
  if (isExternalEffectBlocked()) {
    throw new Error(externalEffectBlockedMessage(effect));
  }
}
