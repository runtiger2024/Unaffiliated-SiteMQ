import { failureKind, recoveryMessage } from './operationFeedback';
import { isBillingModeConflict, BILLING_MODE_CONFLICT_MESSAGE } from '@shared/billingModeConflict';

export type ShipmentPreviewRecovery = 'packages' | 'supplement' | 'address' | 'retry' | 'none';
export interface ShipmentPreviewFailure { message: string; recovery: ShipmentPreviewRecovery }

/** Exact allowlist for this read-only preview. Never surface arbitrary API/SQL/provider messages. */
const known: Readonly<Record<string, ShipmentPreviewFailure>> = {
  '部分包裹尚未提供商品照片或商品連結，請先在包裹詳情補交資料，讓客服完成報關與計價確認後再建立集運單': {
    message: '部分包裹尚缺商品照片或商品連結，請到包裹詳情補交後再預覽。倉庫入庫照片不等於商品照片；目前填寫的收件資訊已保留。', recovery: 'supplement',
  },
  '找不到可集運的包裹': { message: '所選包裹目前無法集運，請重新讀取並選擇可集運包裹。收件資訊已保留。', recovery: 'packages' },
  '部分包裹無法集運，請重新選擇': { message: '部分所選包裹的狀態已改變，請重新讀取並選擇可集運包裹。收件資訊已保留。', recovery: 'packages' },
  '包裹倉庫已停用，請聯絡客服': { message: '所選包裹的倉庫目前已停用，請聯絡客服確認派送安排。收件資訊已保留。', recovery: 'packages' },
  '選擇的倉庫與包裹不一致，請重新選擇同倉包裹': { message: '請選擇同一倉庫的包裹合併集運，不同倉庫需分開建立。收件資訊已保留。', recovery: 'packages' },
  '包裹倉庫不同或尚未確認，請聯絡客服確認': { message: '所選包裹分屬不同倉庫或尚未確認倉庫，請重新選擇同倉包裹，或聯絡客服。收件資訊已保留。', recovery: 'packages' },
  '請依目前收件地址重新確認派送地區。': { message: '收件地址與先前確認的派送資料不同，請重新確認目前地址的派送地區。', recovery: 'address' },
  '請填寫完整收件地址（縣市、行政區與門牌），再確認派送地區。': { message: '請補齊收件地址的縣市、行政區與門牌，再重新判別派送地區；不強制填寫村里。', recovery: 'address' },
  '此地區的派送費需客服確認，請重新選擇或聯絡客服。': { message: '此地址的派送費仍需客服確認，請重新判別或聯絡客服，不必重填其他收件資訊。', recovery: 'address' },
  '地址尚未確認派送費，請補充完整地址、手動確認派送地區或聯絡客服。': { message: '此地址的派送地區尚未確認，請重新判別地址，或核對後手動選區；仍無法確認時請聯絡客服。', recovery: 'address' },
  '請提供收件地址或重新手動確認派送地區。': { message: '請填寫完整收件地址並重新確認派送地區，再預覽本單費用。', recovery: 'address' },
};

export function shipmentPreviewFailure(error: unknown): ShipmentPreviewFailure {
  if (isBillingModeConflict(error)) return { message: BILLING_MODE_CONFLICT_MESSAGE, recovery: "packages" };
  const kind = failureKind(error);
  if (kind === 'invalid') {
    const message = error && typeof error === 'object' && 'message' in error ? error.message : undefined;
    const match = typeof message === 'string' && Object.prototype.hasOwnProperty.call(known, message) ? known[message] : undefined;
    return match ? { ...match } : { message: '目前無法預覽費用，請重新讀取所選包裹並確認派送地區；填寫內容已保留。若仍無法預覽，請聯絡客服協助。', recovery: 'packages' };
  }
  if (kind === 'conflict') return { message: '派送或包裹資料已更新，請重新確認派送地區與所選包裹，再預覽費用。填寫內容已保留。', recovery: 'address' };
  return { message: recoveryMessage(kind), recovery: kind === 'unavailable' ? 'retry' : 'none' };
}
