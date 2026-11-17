export const HOME_METRICS_REFRESH_MS = 60_000;
export type HomeRefreshReason = "initial" | "interval" | "resume" | "manual";
export type HomeMetricsRefreshController = { refresh: (reason?: HomeRefreshReason) => Promise<void>; visibilityChanged: () => void; stop: () => void };

/** Page-owned polling: a single timer after settlement, never overlapping reads. */
export function createHomeMetricsRefresh(options: {
  refresh: (reason: HomeRefreshReason) => Promise<void>;
  isActive: () => boolean;
  schedule: (callback: () => void, delay: number) => unknown;
  cancel: (handle: unknown) => void;
  immediate?: boolean;
}): HomeMetricsRefreshController {
  let stopped = false;
  let busy = false;
  let timer: unknown = null;
  const clear = () => { if (timer !== null) { options.cancel(timer); timer = null; } };
  const arm = () => {
    clear();
    if (!stopped && options.isActive()) timer = options.schedule(() => { timer = null; void refresh("interval"); }, HOME_METRICS_REFRESH_MS);
  };
  const refresh = async (reason: HomeRefreshReason = "manual") => {
    if (stopped || busy || !options.isActive()) return;
    clear(); busy = true;
    try { await options.refresh(reason); }
    catch { /* Readers expose stale/error state; polling must not reject globally. */ }
    finally { busy = false; arm(); }
  };
  const visibilityChanged = () => { clear(); if (!stopped && options.isActive()) void refresh("resume"); };
  if (options.immediate !== false) void refresh("initial"); else arm();
  return { refresh, visibilityChanged, stop: () => { stopped = true; clear(); } };
}
