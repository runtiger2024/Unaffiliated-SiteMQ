import { loadHomeMemberMetrics, type HomePackagesLoader } from '@shared/homeMemberMetrics';
export type Metric = { value: number | null; status: string };
export type LatestHomeMetrics = { pendingInfo: Metric; readyToShip: Metric; unread: Metric };
const ready = (m: Metric | undefined) => m?.status === 'ready' && Number.isSafeInteger(m.value) && Number(m.value) >= 0;
export function resolveWHHomeNextStep(latest: LatestHomeMetrics | null, refreshing: boolean) {
  if (refreshing || !latest || !ready(latest.pendingInfo)) return { label: '更新待辦', text: refreshing ? '待辦資料更新中。' : '待辦資料待更新，請先確認。', route: null };
  if (Number(latest.pendingInfo.value) > 0) return { label: '前往補件', text: `有 ${latest.pendingInfo.value} 件包裹需要補資料。`, route: '/dashboard/packages?quickFilter=pending_info' };
  if (!ready(latest.readyToShip)) return { label: '更新待辦', text: '待辦資料待更新，請先確認。', route: null };
  if (Number(latest.readyToShip.value) > 0) return { label: '挑選包裹建立集運', text: `有 ${latest.readyToShip.value} 件包裹可挑選安排集運。`, route: '/dashboard/packages?quickFilter=ready_to_ship' };
  if (!ready(latest.unread)) return { label: '更新待辦', text: '待辦資料待更新，請先確認。', route: null };
  if (Number(latest.unread.value) > 0) return { label: '查看通知', text: `有 ${latest.unread.value} 則未讀通知。`, route: '/dashboard/notifications' };
  return { label: '預報新包裹', text: '這三類目前沒有待辦；有新寄件時可先預報。', route: '/dashboard/packages?prealert=1' };
}
/** Shared loader stays unchanged; align this owner view to actual pending_info CTA range. */
export function loadWHHomeMetrics(load: HomePackagesLoader) {
  return loadHomeMemberMetrics(async input => {
    const response = await load(input.status === 'PENDING_INFO' ? { ...input, noShipment: true } : input);
    if (input.status === 'PENDING_INFO') {
      const rows = (response as { data?: unknown[]; items?: unknown[] })?.data ?? (response as { items?: unknown[] })?.items;
      if (!Array.isArray(rows) || rows.some(row => (row as { shipmentId?: unknown })?.shipmentId != null)) throw new Error('待辦資料待更新');
    }
    return response;
  });
}
