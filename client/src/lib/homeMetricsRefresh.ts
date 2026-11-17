import { createHomeMetricsRefresh, type HomeRefreshReason } from "@shared/homeMetricsRefresh";

export function startWebHomeMetricsRefresh(refresh: (reason: HomeRefreshReason) => Promise<void>) {
  let lastStarted = Number.NEGATIVE_INFINITY;
  const controller = createHomeMetricsRefresh({
    refresh: reason => { lastStarted = Date.now(); return refresh(reason); },
    isActive: () => document.visibilityState !== "hidden" && navigator.onLine !== false,
    schedule: (callback, delay) => window.setTimeout(callback, delay),
    cancel: handle => window.clearTimeout(handle as number),
  });
  const changed = () => controller.visibilityChanged();
  const focused = () => { if (Date.now() - lastStarted >= 1000) controller.visibilityChanged(); };
  document.addEventListener("visibilitychange", changed);
  window.addEventListener("focus", focused);
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return {
    refresh: controller.refresh,
    stop: () => {
      controller.stop();
      document.removeEventListener("visibilitychange", changed);
      window.removeEventListener("focus", focused);
      window.removeEventListener("online", changed);
      window.removeEventListener("offline", changed);
    },
  };
}
