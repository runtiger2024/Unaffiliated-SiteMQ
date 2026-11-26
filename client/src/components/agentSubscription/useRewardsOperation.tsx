import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ReadNotice } from "./Presentation";
import { rewardsTrpc } from "./rewardsTrpc";
import { RewardOperationController, emptyRewardOperation, validateRewardOperation, type RewardSavedOperation, type RewardOperationState } from "./rewardsModel";
export function useRewardsOperation(accountId: number) {
  const utils = rewardsTrpc.useUtils();
  const [state, setState] = useState(emptyRewardOperation);
  const [initial] = useState(() => {
    try { const key = `runpiggy_agent_rewards_operation_v1_${accountId}`; return { controller: new RewardOperationController({ read: () => { if (typeof window === "undefined") return null; const raw = window.sessionStorage.getItem(key); return raw ? validateRewardOperation(JSON.parse(raw)) : null; }, write: op => { const raw = JSON.stringify(op); window.sessionStorage.setItem(key, raw); if (window.sessionStorage.getItem(key) !== raw) throw new Error("無法保留原操作，沒有送出。"); }, clear: () => window.sessionStorage.removeItem(key) }, setState), error: null }; }
    catch { return { controller: null, error: "原操作紀錄待確認，請聯絡客服；目前不能送出新操作。" }; }
  });
  const controller = initial.controller;
  useEffect(() => { if (controller) { controller.activate(); setState(controller.state); } return () => controller?.deactivate(); }, [controller]);
  const refresh = () => utils.agentRewards.invalidate();
  return { state, error: initial.error, locked: !controller || controller.locked,
    async send(op: RewardSavedOperation, dispatch: () => Promise<unknown>) { const ok = await controller?.send(op,dispatch); if (ok) await refresh(); return ok === true; },
    async recover() { const ok = await controller?.recover(i => utils.client.agentRewards.getOperationReceipt.query(i)); if (ok) await refresh(); },
  };
}
export function RewardsOperationNotice({ state, error, recover }: { state: RewardOperationState; error?: string | null; recover: () => void }) {
  if (error) return <ReadNotice>{error}</ReadNotice>; if (!state.operation) return null;
  return <div aria-live="polite" className="space-y-2 rounded-xl bg-amber-50 p-4"><p>{state.message}</p><p className="break-all text-xs">原操作識別：{state.operation.input.operationKey}</p>{state.phase === "unknown" && <Button size="sm" variant="outline" onClick={recover}>只查原操作收據</Button>}</div>;
}
