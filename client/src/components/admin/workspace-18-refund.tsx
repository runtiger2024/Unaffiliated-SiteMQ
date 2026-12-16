import type { ReactNode } from "react";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import { formatMoneyCents } from "@/lib/money";

export type RefundWork = "review" | "result";
export type RefundApprovalSnapshot = {
  paymentId: number;
  shipmentRevision: number | null;
  approvalAllowed: boolean;
  remainingMoneyCents: number | null;
  remainingMainMoneyCents: number | null;
  units: { unitId: string; cashCents: number }[] | null;
};
export type RefundApprovalDraft = {
  amount: string;
  main: string;
  evidence: string;
  allocation: Record<string, string>;
};
export type RefundApprovalReview = {
  paymentId: number;
  expectedShipmentRevision: number;
  amountMoneyCents: number;
  mainMoneyCents: number;
  evidenceReference: string;
  units: { unitId: string; cashCents: number }[];
};

export function parseRefundMoney(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw Error("請填非負金額，最多兩位小數；空白不是零。");
  const [whole, part = ""] = value.split(".");
  const n = BigInt(whole) * BigInt(100) + BigInt(part.padEnd(2, "0"));
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw Error("金額超過安全範圍。");
  return Number(n);
}

export function parseOriginalPaymentId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// 僅核對原快照與員工輸入，不產生操作識別、不寫入或推算逐箱分配。
export function reviewRefundApproval(snapshot: RefundApprovalSnapshot, draft: RefundApprovalDraft): RefundApprovalReview {
  if (!snapshot.approvalAllowed || snapshot.remainingMoneyCents === null || snapshot.remainingMainMoneyCents === null || snapshot.shipmentRevision === null) {
    throw Error("原退款仍待查證或不允許核准，請查詢原結果，不重送。");
  }
  const amountMoneyCents = parseRefundMoney(draft.amount);
  const mainMoneyCents = parseRefundMoney(draft.main);
  if (amountMoneyCents % 100) throw Error("綠界退刷總額須整數元。");
  if (!amountMoneyCents || amountMoneyCents >= snapshot.remainingMoneyCents) throw Error("部分退款總額須大於零且小於原剩餘可退金額。");
  if (mainMoneyCents > amountMoneyCents || mainMoneyCents > snapshot.remainingMainMoneyCents) throw Error("主運費不可超過退款總額或原主運費剩餘金額。");
  if (amountMoneyCents - mainMoneyCents > snapshot.remainingMoneyCents - snapshot.remainingMainMoneyCents) throw Error("其他費用退款不可超過原剩餘金額。");
  const evidenceReference = draft.evidence.trim();
  if (evidenceReference.length < 2 || evidenceReference.length > 2000) throw Error("請填寫 2 至 2000 字的審核依據／原案件識別。");
  const allocations = (snapshot.units ?? []).map(unit => {
    const cashCents = parseRefundMoney(draft.allocation[unit.unitId] ?? "");
    if (cashCents > unit.cashCents) throw Error(`原終包 ${unit.unitId} 的退款超過本箱剩餘金額。`);
    return { unitId: unit.unitId, cashCents };
  });
  if (snapshot.units !== null && allocations.reduce((sum, unit) => sum + unit.cashCents, 0) !== mainMoneyCents) {
    throw Error("逐箱退款合計須等於這次主運費退款；不退款的箱請明確填 0。");
  }
  return {
    paymentId: snapshot.paymentId,
    expectedShipmentRevision: snapshot.shipmentRevision,
    amountMoneyCents,
    mainMoneyCents,
    evidenceReference,
    units: allocations.filter(unit => unit.cashCents > 0),
  };
}

export function RefundApprovalConfirmation({ review, originalUnits }: {
  review: RefundApprovalReview;
  originalUnits: RefundApprovalSnapshot["units"];
}) {
  return <section className="space-y-4 rounded-lg border p-4" aria-label="這筆部分退款的保存核對">
    <h3 className="text-lg font-semibold">確認這筆部分退款核准內容</h3>
    <dl className="grid gap-3 sm:grid-cols-2">
      <div><dt className="text-sm text-muted-foreground">原付款編號</dt><dd>{review.paymentId}</dd></div>
      <div><dt className="text-sm text-muted-foreground">原父單版本</dt><dd>{review.expectedShipmentRevision}</dd></div>
      <div><dt className="text-sm text-muted-foreground">退刷總額</dt><dd>NT${formatMoneyCents(review.amountMoneyCents)}</dd></div>
      <div><dt className="text-sm text-muted-foreground">其中主運費</dt><dd>NT${formatMoneyCents(review.mainMoneyCents)}</dd></div>
    </dl>
    <div className="space-y-2"><h4 className="font-medium">逐箱分配</h4>
      {originalUnits === null ? <p>原單未選用運輸保障，不新增終包分配。</p> : originalUnits.map(unit => <p key={unit.unitId} className="break-words">原終包 {unit.unitId}：NT${formatMoneyCents(review.units.find(item => item.unitId === unit.unitId)?.cashCents ?? 0)}</p>)}
    </div>
    <div><h4 className="font-medium">審核依據／原案件識別</h4><p className="whitespace-pre-wrap break-words">{review.evidenceReference}</p></div>
    <p className="font-medium">保存後不可修改。此動作只核准部分退款，不執行退刷；銀行入帳仍需另行核對。</p>
  </section>;
}

export function RefundSelectedWork({ active, onSelect, review, result }: {
  active: RefundWork;
  onSelect: (work: RefundWork) => void;
  review: ReactNode;
  result: ReactNode;
}) {
  return <AdminWorkSections active={active} onSelect={value => onSelect(value as RefundWork)} label="本筆退款工作" sections={[
    { id: "review", label: "審核退款", content: review },
    { id: "result", label: "查詢原結果", content: result },
  ]} />;
}

export function originalRefundStateLabel(state: string): string {
  switch (state) {
    case "UNKNOWN": return "退款結果待確認，原退款保持鎖定";
    case "DISPATCHING": return "原退款處理中，請查詢原結果";
    case "SUCCESS": return "已受理，銀行入帳待核對";
    case "FAILED": return "原退款未完成，請核對原紀錄";
    default: return `原退款狀態：${state}`;
  }
}
