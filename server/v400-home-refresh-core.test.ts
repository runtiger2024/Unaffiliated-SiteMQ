import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHomeMetricsRefresh, HOME_METRICS_REFRESH_MS } from "../shared/homeMetricsRefresh";
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>(yes => { resolve = yes; }); return { promise, resolve }; };
function fixture(immediate = true) {
  let active = true; let id = 0;
  const timers = new Map<number, { callback: () => void; delay: number }>();
  const refresh = vi.fn(async () => undefined);
  const schedule = vi.fn((callback: () => void, delay: number) => { timers.set(++id, { callback, delay }); return id; });
  const cancel = vi.fn((handle: unknown) => timers.delete(handle as number));
  const controller = createHomeMetricsRefresh({ refresh, isActive: () => active, schedule, cancel, immediate });
  const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
  return { controller, refresh, timers, schedule, cancel, flush, active: (value: boolean) => { active = value; controller.visibilityChanged(); }, tick: () => { const [key, timer] = [...timers][0]; timers.delete(key); timer.callback(); } };
}
describe("V400 page-owned background refresh", () => {
  it("starts once and schedules 60 seconds after settlement", async () => { const h = fixture(); await h.flush(); expect(h.refresh).toHaveBeenCalledTimes(1); expect(h.refresh).toHaveBeenLastCalledWith("initial"); expect([...h.timers.values()][0].delay).toBe(60000); expect(HOME_METRICS_REFRESH_MS).toBe(60000); h.tick(); await h.flush(); expect(h.refresh).toHaveBeenLastCalledWith("interval"); expect(h.timers.size).toBe(1); h.controller.stop(); });
  it("native adapter delays periodic work until interval", async () => { const h = fixture(false); expect(h.refresh).not.toHaveBeenCalled(); expect(h.timers.size).toBe(1); h.controller.stop(); });
  it("resume and manual requests never overlap in-flight periodic reads", async () => { const h = fixture(false); const wait = deferred(); h.refresh.mockReturnValueOnce(wait.promise); h.tick(); await h.flush(); h.controller.visibilityChanged(); await h.controller.refresh(); expect(h.refresh).toHaveBeenCalledTimes(1); expect(h.timers.size).toBe(0); wait.resolve(); await h.flush(); expect(h.timers.size).toBe(1); h.controller.stop(); });
  it("background/offline pause timer and visible/online resume immediately", async () => { const h = fixture(); await h.flush(); h.active(false); expect(h.timers.size).toBe(0); await h.controller.refresh(); expect(h.refresh).toHaveBeenCalledTimes(1); h.active(true); await h.flush(); expect(h.refresh).toHaveBeenLastCalledWith("resume"); expect(h.timers.size).toBe(1); h.controller.stop(); });
  it("does not re-arm if hidden while a read settles", async () => { const h = fixture(false); const wait = deferred(); h.refresh.mockReturnValueOnce(wait.promise); h.tick(); h.active(false); wait.resolve(); await h.flush(); expect(h.timers.size).toBe(0); h.controller.stop(); });
  it("stopping cancels timer and late settlement cannot create new work", async () => { const h = fixture(false); const wait = deferred(); h.refresh.mockReturnValueOnce(wait.promise); h.tick(); h.controller.stop(); wait.resolve(); await h.flush(); h.active(true); await h.controller.refresh(); expect(h.refresh).toHaveBeenCalledTimes(1); expect(h.timers.size).toBe(0); });
  it("transport failures settle safely and next periodic read can recover", async () => { const h = fixture(false); h.refresh.mockRejectedValueOnce(new Error("offline fixture")); h.tick(); await h.flush(); expect(h.timers.size).toBe(1); h.tick(); await h.flush(); expect(h.refresh).toHaveBeenCalledTimes(2); h.controller.stop(); });
  it("manual read restarts the interval without duplicate timers", async () => { const h = fixture(); await h.flush(); await h.controller.refresh(); expect(h.refresh).toHaveBeenCalledTimes(2); expect(h.cancel).toHaveBeenCalled(); expect(h.timers.size).toBe(1); h.controller.stop(); });
  it("native and website pure lifecycle code remains byte-identical", () => { expect(readFileSync('/home/ubuntu/piggy-mobile-full/src/shipping/homeMetricsRefresh.ts')).toEqual(readFileSync('/home/ubuntu/piggy-code-review/shared/homeMetricsRefresh.ts')); });
});
