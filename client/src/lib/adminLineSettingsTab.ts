const lineSettingsTabs = ["settings", "push", "scheduler", "logs", "broadcast"] as const;
export type LineSettingsTab = (typeof lineSettingsTabs)[number];

/** Preserve historical same-page links without interpreting arbitrary fragments as routes. */
export function lineSettingsTabFromHash(hash: string): LineSettingsTab {
  const tab = hash.startsWith("#") ? hash.slice(1) : hash;
  return lineSettingsTabs.find(value => value === tab) ?? "settings";
}
