export type HomeMetric = { value: number | null; status: "ready" | "stale" };
export type HomeMemberMetrics = { pendingInfo: HomeMetric; readyToShip: HomeMetric };
export type HomePackagesQuery = { status: string; page: number; limit: number; noShipment?: boolean };
export type HomePackageSummary = { id: number; status: string; shipmentId?: number | null; sourceOrderId?: unknown; sourceOrderItemId?: unknown };
export type HomePackagesLoader = (input: HomePackagesQuery) => Promise<unknown>;

const stale = (): HomeMetric => ({ value: null, status: "stale" });
const ready = (value: number): HomeMetric => ({ value, status: "ready" });
const PAGE_SIZE = 100;
const MAX_PAGES = 25;

function readPage(value: unknown): { data: HomePackageSummary[]; total: number } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("INCOMPLETE_METRIC_PAGE");
  const page = value as { data?: unknown; items?: unknown; total?: unknown };
  const data = page.data ?? page.items;
  if (!Array.isArray(data) || !Number.isSafeInteger(page.total) || Number(page.total) < 0) throw new Error("INCOMPLETE_METRIC_PAGE");
  if (data.length > Number(page.total)) throw new Error("INCONSISTENT_METRIC_PAGE");
  return { data: data as HomePackageSummary[], total: Number(page.total) };
}

async function countPendingInfo(load: HomePackagesLoader): Promise<HomeMetric> {
  try {
    let total: number | null = null;
    let seen = 0;
    let actionable = 0;
    const ids = new Set<number>();
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result = readPage(await load({ status: "PENDING_INFO", page, limit: PAGE_SIZE }));
      if (total === null) total = result.total;
      if (result.total !== total || result.data.length > PAGE_SIZE) return stale();
      for (const item of result.data) {
        if (!Number.isSafeInteger(item?.id) || item.id <= 0 || item.status !== "PENDING_INFO" || ids.has(item.id)) return stale();
        ids.add(item.id);
        seen += 1;
        // A partial source binding is still a restricted mall package.
        if (item.sourceOrderId == null && item.sourceOrderItemId == null) actionable += 1;
      }
      if (seen === total) return ready(actionable);
      if (!result.data.length || seen > total) return stale();
    }
    return stale();
  } catch {
    return stale();
  }
}

async function countReadyToShip(load: HomePackagesLoader): Promise<HomeMetric> {
  try {
    const results = await Promise.all(["RECEIVED", "RETURNED"].map(async (status) => {
      const page = readPage(await load({ status, noShipment: true, page: 1, limit: 1 }));
      if (page.data.length > 1 || page.data.some((item) => item?.status !== status || item.shipmentId != null)) throw new Error("INVALID_METRIC_FILTER");
      if (page.total > 0 && page.data.length === 0) throw new Error("INCOMPLETE_METRIC_PAGE");
      return page.total;
    }));
    const total = results.reduce((sum, value) => sum + value, 0);
    return Number.isSafeInteger(total) ? ready(total) : stale();
  } catch {
    return stale();
  }
}

/** Read-only client presentation. Callers keep their existing account/request guards. */
export async function loadHomeMemberMetrics(load: HomePackagesLoader): Promise<HomeMemberMetrics> {
  const [pendingInfo, readyToShip] = await Promise.all([countPendingInfo(load), countReadyToShip(load)]);
  return { pendingInfo, readyToShip };
}
