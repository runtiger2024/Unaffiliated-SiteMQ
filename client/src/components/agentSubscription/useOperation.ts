import { useEffect, useState } from "react";
import { agentTrpc } from "./trpc";
import { OperationController, validatedOperation, type OperationJournal, type OperationState, type SavedOperation } from "./model";

function journalFor(accountId: number): OperationJournal {
  const key = `runpiggy_agent_subscription_operation_v1_${accountId}`;
  return {
    read() {
      if (typeof window === "undefined") return null;
      const text = window.sessionStorage.getItem(key);
      if (!text) return null;
      const parsed = validatedOperation(JSON.parse(text));
      if (!parsed) throw new Error("保留的操作識別待確認，請聯絡客服核對；目前不會送出新操作。");
      return parsed;
    },
    write(op) {
      const text = JSON.stringify(op);
      window.sessionStorage.setItem(key, text);
      if (window.sessionStorage.getItem(key) !== text) throw new Error("無法保存操作識別");
    },
    clear() {
      // Removal failure keeps a recoverable operation on reload; never resends it.
      try { window.sessionStorage.removeItem(key); } catch { /* receipt remains authoritative */ }
    },
  };
}
export function newOperationKey(): string {
  if (!globalThis.crypto?.randomUUID) throw new Error("此瀏覽器無法建立可靠的操作識別，沒有送出。");
  return `agent_${globalThis.crypto.randomUUID()}`;
}
/** Caller keys this component by account + session epoch. No account response can
 * update a later account, and restored operations never auto-retry writes. */
export function useAgentOperation(accountId: number) {
  const utils = agentTrpc.useUtils();
  const [state, setState] = useState<OperationState>({ phase: "draft" });
  const [initial] = useState(() => {
    try { return { controller: new OperationController(journalFor(accountId), setState), error: null }; }
    catch { return { controller: null, error: "無法讀取原操作識別。請聯絡客服核對，不要重複轉帳或送出。" }; }
  });
  const controller = initial.controller;
  useEffect(() => {
    if (controller) { controller.activate(); setState(controller.state); }
    return () => controller?.deactivate();
  }, [controller]);
  const refresh = async () => {
    await Promise.allSettled([
      utils.agentSubscriptions.getPlans.invalidate(), utils.agentSubscriptions.getMyStatus.invalidate(),
      utils.agentSubscriptions.getMyPurchases.invalidate(), utils.agentSubscriptions.adminGetConfig.invalidate(),
      utils.agentSubscriptions.adminListPurchases.invalidate(),
    ]);
  };
  return {
    state, error: initial.error, locked: !controller || controller.locked,
    async send(operation: SavedOperation, send: () => Promise<unknown>) {
      const success = await controller?.submit(operation, send);
      if (success) await refresh();
      return success === true;
    },
    async recover() {
      const success = await controller?.recover(input => utils.client.agentSubscriptions.getOperationReceipt.query(input));
      if (success) await refresh();
    },
  };
}
