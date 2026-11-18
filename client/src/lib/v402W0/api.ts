import { trpc } from '@/lib/trpc';
import { operationLookupOnly, validOperationLookup, type OperationLookup, type OperationResult } from '@/lib/operationFeedback';
import { readDirectReceipt, type DirectReceiptLookup, type ReceiptReader } from './receiptLookup';
import { getWebSession, isCurrentWebSession } from './session';
/** Existing protected tRPC endpoint; no alternate backend, owner supplied by the authenticated caller. */
export async function readOperationResult(client: ReturnType<typeof trpc.createClient>, input: OperationLookup): Promise<OperationResult> {
  if (!validOperationLookup(input)) throw new Error('請返回查看操作紀錄。');
  return client.operationResults.get.query(operationLookupOnly(input));
}
/** Explicit original-key cold GET; no auto lookup, write, retry, new operationResults kind or provider. */
export async function readDirectOperationReceipt(client: ReturnType<typeof trpc.createClient>, input: DirectReceiptLookup) {
  const scope = getWebSession(); if (scope.accountId === null) throw new Error('請重新登入後查看。');
  const read: ReceiptReader = async request => {
    if (!isCurrentWebSession(scope)) throw new Error('登入狀態已變更。');
    let result: unknown;
    switch (request.path) {
      case 'mall.proofReceipt': result = await client.mall.proofReceipt.query(request.input); break;
      case 'mallAdmin.reviewReceipt': result = await client.mallAdmin.reviewReceipt.query(request.input); break;
      case 'shipments.proofReceipt': result = await client.shipments.proofReceipt.query(request.input); break;
      case 'admin.shipments.proofReceipt': result = await client.admin.shipments.proofReceipt.query(request.input); break;
      case 'admin.packages.updateReceipt': result = await client.admin.packages.updateReceipt.query(request.input); break;
      case 'admin.packages.claimHistory': result = await client.admin.packages.claimHistory.query(request.input); break;
      case 'admin.warehouseExceptions.receipt': result = await client.admin.warehouseExceptions.receipt.query(request.input); break;
      case 'admin.warehouseExceptions.get': result = await client.admin.warehouseExceptions.get.query(request.input); break;
    }
    if (!isCurrentWebSession(scope)) throw new Error('登入狀態已變更。');
    return result;
  };
  return readDirectReceipt(input, scope.accountId, read);
}
