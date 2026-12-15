import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { createWebLinePositionStore, decodeWebLineDock, encodeWebLineDock, WEB_LINE_STORAGE_KEY } from '../client/src/lib/floatingLinePositionStore';
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (e: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { resolve, reject, promise }; };
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const left = { edge: 'left' as const, ratio: 0.2, hidden: true }, right = { edge: 'right' as const, ratio: 0.8, hidden: false };
it('產品預設 singleton 確實用 window.localStorage 存固定 geometry key，新 JS runtime 可讀回', async () => {
  const values = new Map<string, string>(), localStorage = { getItem: vi.fn((key: string) => values.get(key) ?? null), setItem: vi.fn((key: string, value: string) => { values.set(key, value); }) };
  const path = resolve(__dirname, '../client/src/lib/floatingLinePositionStore.ts');
  const source = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const boot = () => { const module = { exports: {} as any }; runInNewContext(source, { module, exports: module.exports, window: { localStorage } }); return module.exports.floatingLinePositionStore as ReturnType<typeof createWebLinePositionStore>; };
  const first = boot(); await first.hydrate(); first.setDock(left); await first.flush();
  expect(localStorage.setItem).toHaveBeenCalledWith(WEB_LINE_STORAGE_KEY, encodeWebLineDock(left));
  const second = boot(); await second.hydrate(); expect(second.getSnapshot().dock).toEqual(left); expect([...values.keys()]).toEqual([WEB_LINE_STORAGE_KEY]);
});
it('load晚回後多次set：只持久最新序列且前一錯誤不毒化queue', async () => {
  const read = deferred<string | null>(), gate = deferred<void>(), values = new Map<string, string>();
  const storage = { getItem: vi.fn(() => read.promise), setItem: vi.fn(async (key: string, raw: string) => { values.set(key, raw); }) };
  storage.setItem.mockImplementationOnce(async () => { await gate.promise; throw new Error('quota'); });
  const store = createWebLinePositionStore(storage); store.setDock(left); store.setDock(right); await flush(); expect(storage.setItem).not.toHaveBeenCalled();
  read.resolve(encodeWebLineDock({ ...right, hidden: true })); await flush(); expect(storage.setItem).toHaveBeenCalledTimes(1); expect(store.getSnapshot().dock).toEqual(right);
  gate.resolve(); await store.flush(); expect(storage.setItem).toHaveBeenCalledTimes(2); expect(decodeWebLineDock(values.get(WEB_LINE_STORAGE_KEY)!)).toEqual(right); expect(store.getSnapshot().persistence).toBe('ready');
});
describe('strict public geometry schema', () => {
  it.each(['null', '[]', '{', JSON.stringify({ schema: 1, side: 'left', yRatio: 0.2, collapsed: true, accountId: 88 }), JSON.stringify({ schema: 1, side: 'left', yRatio: null, collapsed: true }), JSON.stringify({ schema: 1, side: 'left', yRatio: 0.2, collapsed: 'true' })])('拒絕錯誤或夾帶身份 %s', raw => {
    expect(() => decodeWebLineDock(raw)).toThrow('INVALID_GEOMETRY');
  });
  it('oversize/future version 不誤讀；比例與 NaN 正規化', () => {
    expect(() => decodeWebLineDock(' '.repeat(513))).toThrow('INVALID_GEOMETRY'); expect(() => decodeWebLineDock('{"schema":2}')).toThrow('UNSUPPORTED_SCHEMA');
    expect(decodeWebLineDock('{"schema":1,"side":"left","yRatio":-5,"collapsed":true}')?.ratio).toBe(0);
    expect(JSON.parse(encodeWebLineDock({ ...left, ratio: Number.NaN })).yRatio).toBe(0.7);
  });
});
