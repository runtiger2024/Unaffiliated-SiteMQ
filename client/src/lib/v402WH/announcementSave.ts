import { validateHomeAnnouncementSetting, type HomeAnnouncementSetting } from '@shared/homeAnnouncement';
import { getWebSession, isCurrentWebSession } from '@/lib/v402W0/session';
export function createWHAnnouncementSaveController() {
  const scope = getWebSession(); let alive = true; let state: 'idle' | 'saving' | 'unknown' = 'idle';
  const current = () => alive && isCurrentWebSession(scope);
  return {
    isCurrent: current,
    get state() { return current() ? state : 'idle'; },
    async save(value: HomeAnnouncementSetting, write: (value: HomeAnnouncementSetting) => Promise<unknown>) {
      if (!current() || state !== 'idle') return 'ignored' as const;
      let validated: HomeAnnouncementSetting; try { validated = validateHomeAnnouncementSetting(value); } catch { return 'invalid' as const; }
      state = 'saving';
      try { const result = await write(validated); if (!current()) return 'ignored' as const; if (!(result as { success?: boolean })?.success) throw new Error('未確認保存'); state = 'idle'; return 'saved' as const; }
      catch { if (current()) state = 'unknown'; return current() ? 'unknown' as const : 'ignored' as const; }
    },
    async confirm(read: () => Promise<unknown>) { if (!current() || state !== 'unknown') return false; try { await read(); if (!current()) return false; state = 'idle'; return true; } catch { return false; } },
    invalidate() { alive = false; },
  };
}
