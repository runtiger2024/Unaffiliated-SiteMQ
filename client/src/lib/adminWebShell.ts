/** Presentation-only marker. This never grants authentication or permissions. */
export function isAdminPresentation(path: string, userAgent = ""): boolean {
  return /^\/admin(?:\/|$)/.test(path.split("?")[0]) ||
    userAgent.includes("RunPiggyAdminWebShell/");
}
