export interface V414ClaimRead {
  hasConfirmedData: boolean;
  pending: boolean;
  failureKind?: string | null;
}
export type V414ClaimPermission = 'pending' | 'failure' | 'denied' | 'allowed';
export interface V414ClaimRow {
  id?: unknown; status?: unknown; userId?: unknown; shipmentId?: unknown;
  sourceOrderId?: unknown; sourceOrderItemId?: unknown; warehouseId?: unknown;
  claimInfoRevision?: unknown;
}
export type V414ClaimState = 'eligible' | 'pending' | 'read_failure' | 'permission_failure' | 'denied' | 'blocked';
const positiveId = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
/** Conservative UI preflight only. The existing authorized, locked kernel remains final authority. */
export function evaluateV414ClaimEligibility(input: {
  mode: 'assign' | 'review' | 'edit'; row?: V414ClaimRow | null; read: V414ClaimRead;
  permission: V414ClaimPermission; warehouses: V414ClaimRead & { activeIds?: readonly number[] };
}): { eligible: boolean; state: V414ClaimState; reasons: string[] } {
  const { mode, row, read, permission, warehouses } = input;
  const reasons: string[] = [];
  let state: V414ClaimState = 'eligible';
  if (permission === 'pending') { state = 'pending'; reasons.push('正在確認管理權限，暫不可操作。'); }
  else if (permission === 'failure') { state = 'permission_failure'; reasons.push('管理權限暫時無法確認，請重新讀取。'); }
  else if (permission !== 'allowed') { state = 'denied'; reasons.push('僅既有完整管理員可執行歸戶及認領審核；請確認目前權限。'); }
  if (read.pending || !read.hasConfirmedData && !read.failureKind) {
    if (state === 'eligible') state = 'pending'; reasons.push('正在讀取最新案件，暫不可操作。');
  } else if (read.failureKind || !read.hasConfirmedData) {
    if (state === 'eligible') state = 'read_failure'; reasons.push('最新案件暫時無法確認，請重新讀取；保留內容不代表可操作。');
  }
  if (read.hasConfirmedData) {
    if (!row || !positiveId(row.id)) reasons.push('包裹資料尚未完整確認，暫不可操作。');
    if (row) {
      if (mode === 'assign' && row.userId !== 0) reasons.push(positiveId(row.userId) ? '此包裹已歸戶，不能再指派其他會員。' : '包裹歸戶狀態尚未確認，暫不可操作。');
      if (mode === 'review' && !positiveId(row.userId)) reasons.push('此包裹尚未確認認領會員，不能執行認領審核。');
      if (row.shipmentId !== null) reasons.push(positiveId(row.shipmentId) ? '此包裹已關聯集運單，不能執行歸戶或認領審核。' : '集運關聯尚未完整確認，暫不可操作。');
      if (row.sourceOrderId !== null || row.sourceOrderItemId !== null) reasons.push(positiveId(row.sourceOrderId) || positiveId(row.sourceOrderItemId) ? '此包裹有採購來源，不能使用認領指派或審核作業。' : '採購來源尚未完整確認，暫不可操作。');
      if (['SHIPPED', 'DELIVERED'].includes(String(row.status))) reasons.push('此包裹已出貨，不能再指派會員或變更認領。');
      else if (mode === 'assign' ? !['UNCLAIMED', 'RECEIVED', 'ARRIVED'].includes(String(row.status)) : mode === 'edit' ? !['UNCLAIMED', 'PENDING_INFO', 'PENDING_REVIEW'].includes(String(row.status)) : row.status !== 'PENDING_REVIEW') reasons.push('目前包裹狀態不適用此認領作業。');
      const revision = row.claimInfoRevision;
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0 || revision > 2147483646) reasons.push('案件版本尚未確認，請重新讀取最新案件。');
      if (mode === 'assign') {
        if (!positiveId(row.warehouseId)) reasons.push('包裹原倉尚未確認，請先經既有倉庫流程確認。');
        if (warehouses.pending || !warehouses.hasConfirmedData && !warehouses.failureKind) {
          if (state === 'eligible') state = 'pending'; reasons.push('正在確認原倉狀態，暫不可操作。');
        } else if (warehouses.failureKind || !warehouses.hasConfirmedData || !Array.isArray(warehouses.activeIds)) {
          if (state === 'eligible') state = 'read_failure'; reasons.push('原倉狀態暫時無法確認，請重新讀取。');
        } else if (positiveId(row.warehouseId) && !warehouses.activeIds.includes(row.warehouseId)) reasons.push('包裹原倉目前不可使用，不能執行指派。');
      }
    }
  }
  if (reasons.length && state === 'eligible') state = 'blocked';
  return { eligible: reasons.length === 0, state, reasons };
}
