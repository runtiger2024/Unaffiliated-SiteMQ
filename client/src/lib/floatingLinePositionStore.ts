export const WEB_LINE_STORAGE_KEY = 'runpiggy_line_device_geometry';
export type WebLineDock = Readonly<{ edge: 'left' | 'right'; ratio: number; hidden: boolean; xRatio?: number }>;
export type WebLineStorage = { getItem(key: string): string | null | Promise<string | null>; setItem(key: string, value: string): void | Promise<void> };
const ratio = (value: number) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.7;
const normalize = (value: WebLineDock): WebLineDock => Object.freeze({ edge: value.edge === 'left' ? 'left' : 'right', ratio: ratio(value.ratio), hidden: value.hidden === true, ...(value.xRatio !== undefined ? { xRatio: ratio(value.xRatio) } : {}) });
export function encodeWebLineDock(value: WebLineDock): string {
  const dock = normalize(value);
  return JSON.stringify({ schema: 1, side: dock.edge, yRatio: dock.ratio, collapsed: dock.hidden, ...(dock.xRatio !== undefined ? { xRatio: dock.xRatio } : {}) });
}
export function decodeWebLineDock(raw: string | null): WebLineDock | null {
  if (raw === null) return null;
  if (typeof raw !== 'string' || raw.length > 512) throw Error('INVALID_GEOMETRY');
  let value: any; try { value = JSON.parse(raw); } catch { throw Error('INVALID_GEOMETRY'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('INVALID_GEOMETRY');
  if (value.schema !== 1) throw Error('UNSUPPORTED_SCHEMA');
  if (Object.keys(value).some(key => !['schema', 'side', 'yRatio', 'collapsed', 'xRatio'].includes(key)) || !['left', 'right'].includes(value.side) || typeof value.yRatio !== 'number' || !Number.isFinite(value.yRatio) || typeof value.collapsed !== 'boolean' || value.xRatio !== undefined && (typeof value.xRatio !== 'number' || !Number.isFinite(value.xRatio))) throw Error('INVALID_GEOMETRY');
  return normalize({ edge: value.side, ratio: value.yRatio, hidden: value.collapsed, ...(value.xRatio !== undefined ? { xRatio: value.xRatio } : {}) });
}
export function createWebLinePositionStore(storage?: WebLineStorage) {
  let dock: WebLineDock = normalize({ edge: 'right', ratio: 0.7, hidden: false });
  let revision = 0, blocked = false, hydration: Promise<void> | undefined, writes = Promise.resolve();
  let persistence: 'idle' | 'loading' | 'ready' | 'error' | 'unsupported' = 'idle';
  const listeners = new Set<() => void>();
  let snapshot: { dock: WebLineDock; persistence: 'idle' | 'loading' | 'ready' | 'error' | 'unsupported'; hasStoredDock: boolean } = { dock, persistence, hasStoredDock: false };
  let hasStoredDock = false;
  const publish = () => { snapshot = { dock, persistence, hasStoredDock }; listeners.forEach(listener => listener()); };
  const hydrate = () => {
    if (hydration) return hydration;
    if (!storage) return Promise.resolve();
    const start = revision; persistence = 'loading'; publish();
    hydration = Promise.resolve().then(() => storage.getItem(WEB_LINE_STORAGE_KEY)).then(raw => {
      const stored = decodeWebLineDock(raw);
      if (stored && revision === start) { dock = stored; hasStoredDock = true; }
      persistence = 'ready';
    }).catch(error => { blocked = error instanceof Error && error.message === 'UNSUPPORTED_SCHEMA'; persistence = blocked ? 'unsupported' : 'error'; }).then(publish);
    return hydration;
  };
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    hydrate,
    setDock(value: WebLineDock) {
      const loaded = hydrate(); revision++; dock = normalize(value); hasStoredDock = true; publish();
      const raw = encodeWebLineDock(dock), ticket = revision;
      writes = writes.then(async () => {
        await loaded; if (blocked || !storage) return;
        try { await storage.setItem(WEB_LINE_STORAGE_KEY, raw); if (revision === ticket) persistence = 'ready'; }
        catch { if (revision === ticket) persistence = 'error'; }
        publish();
      });
    },
    flush: async () => { await hydrate(); await writes; },
  };
}
export const floatingLinePositionStore = createWebLinePositionStore({
  getItem: key => { if (typeof window === 'undefined') return null; return window.localStorage.getItem(key); },
  setItem: (key, value) => { if (typeof window !== 'undefined') window.localStorage.setItem(key, value); },
});
