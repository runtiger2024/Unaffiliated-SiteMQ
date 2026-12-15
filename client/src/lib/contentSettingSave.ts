import { getWebSession, isCurrentWebSession } from '@/lib/v402W0/session';
/** A lost acknowledgement is reconciled by reading the original setting, never replaying it. */
export function createContentSettingSaveController() {
  const scope = getWebSession();
  let alive = true, state: 'idle' | 'saving' | 'unknown' = 'idle', expected: Record<string, unknown> | null = null;
  const current = () => alive && scope.accountId !== null && isCurrentWebSession(scope);
  const same = (left: unknown, right: unknown): boolean => {
    if (Object.is(left, right)) return true;
    if (!left || !right || typeof left !== 'object' || typeof right !== 'object' || Array.isArray(left) || Array.isArray(right)) return false;
    const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
    return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
  };
  return {
    isCurrent: current,
    get state() { return state; },
    async save(ready: boolean, values: Record<string, unknown>, write: (key: string, value: unknown) => Promise<unknown>) {
      if (!ready || !current() || state !== 'idle') return 'ignored' as const;
      expected = structuredClone(values); state = 'saving';
      try {
        for (const [key, value] of Object.entries(expected)) {
          if (!current()) return 'ignored' as const;
          const result = await write(key, value);
          if (!current()) return 'ignored' as const;
          if ((result as { success?: boolean })?.success !== true) throw Error('保存結果尚未確認');
        }
        state = 'idle'; expected = null; return 'saved' as const;
      } catch { if (!current()) return 'ignored' as const; state = 'unknown'; return 'unknown' as const; }
    },
    async confirm(read: (key: string) => Promise<unknown>) {
      if (!current() || state !== 'unknown' || !expected) return false;
      try {
        for (const [key, value] of Object.entries(expected)) {
          const saved = await read(key);
          if (!current() || !same(saved, value)) return false;
        }
        state = 'idle'; expected = null; return true;
      } catch { return false; }
    },
    invalidate() { alive = false; },
  };
}
