import { buildAdminStarBossFeatureSave, readAdminStarBossFeatureConfig, type AdminStarBossFeatureSave } from '@shared/adminStarBossFeatures';
import { getWebSession, isCurrentWebSession } from '@/lib/v402W0/session';
export function createAdminStarBossFeatureSaveController() {
  const scope = getWebSession(); let alive = true; let state: 'idle' | 'saving' | 'unknown' = 'idle';
  const current = () => alive && scope.accountId !== null && isCurrentWebSession(scope);
  return {
    isCurrent: current,
    get state() { return current() ? state : 'unknown'; },
    async save(ready: boolean, currentValue: unknown, draft: unknown, action: boolean | null, write: (input: AdminStarBossFeatureSave) => Promise<unknown>) {
      if (!current() || !ready || state !== 'idle') return 'ignored' as const;
      let input: AdminStarBossFeatureSave;
      try { input = buildAdminStarBossFeatureSave(currentValue, draft, action); } catch { return 'invalid' as const; }
      state = 'saving';
      try {
        const result = await write(input);
        if (!current()) return 'ignored' as const;
        if ((result as { success?: unknown })?.success !== true) throw Error('UNKNOWN');
        state = 'idle'; return 'saved' as const;
      } catch { if (current()) state = 'unknown'; return current() ? 'unknown' as const : 'ignored' as const; }
    },
    async confirm(read: () => Promise<unknown>) {
      if (!current() || state === 'saving') return false;
      try { readAdminStarBossFeatureConfig(await read()); if (!current()) return false; state = 'idle'; return true; } catch { return false; }
    },
    invalidate() { alive = false; },
  };
}
