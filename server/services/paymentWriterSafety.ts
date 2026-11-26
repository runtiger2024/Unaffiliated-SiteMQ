import type { Payment } from '../../drizzle/schema';
import { assertNoUnresolvedPaymentRefund, readPaymentRefundJournal } from './paymentRefund';
export { assertNoUnresolvedPaymentRefund };
/** Original callback metadata is mergeable, but never a refund journal authority. */
export function mergeOriginalPaymentResponse(payment: Pick<Payment,'ecpayResponse'>, incoming: unknown): Record<string,unknown> {
  readPaymentRefundJournal(payment);
  const record = (v:unknown):Record<string,unknown> => v && typeof v==='object' && !Array.isArray(v) ? v as Record<string,unknown> : {originalProviderResponse:v};
  const before=record(payment.ecpayResponse), next=record(incoming);
  const {piggyRefundV1:_untrusted,...callback}=next;
  return {...before,...callback,...(before.piggyRefundV1===undefined?{}:{piggyRefundV1:before.piggyRefundV1})};
}
