import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ShipmentReviewPanel, type ShipmentProofDecision } from './v402WF/ShipmentReviewPanel';

export interface ShipmentProofRequest {
  ids: number[];
  decision?: ShipmentProofDecision;
}

/** Queue navigation is read-only. Each panel uses the existing canonical proof writer. */
export function V411ProofReviewDialog({ request, onClose, onChanged }: {
  request: ShipmentProofRequest;
  onClose: () => void;
  onChanged: () => void | Promise<unknown>;
}) {
  const [index, setIndex] = useState(0);
  const id = request.ids[index];
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
      <DialogHeader><DialogTitle>付款憑證逐張核對</DialogTitle></DialogHeader>
      <p role="status">第 {index + 1} / {request.ids.length} 張。每張須讀取最新憑證並人工确认；切換或關閉不會核款，也不代表批量審核成功。</p>
      <ShipmentReviewPanel key={id} id={id} initialDecision={request.decision} onChanged={onChanged} />
      <div className="flex gap-2">
        {index + 1 < request.ids.length && <Button variant="outline" onClick={() => setIndex(value => value + 1)}>下一張（不會自動核款）</Button>}
        <Button variant="outline" onClick={onClose}>關閉核對</Button>
      </div>
    </DialogContent>
  </Dialog>;
}

/** The generic logistics editor must never silently approve or reject a payment. */
export function isShipmentProofTransition(source: string, target: string): boolean {
  return target === 'PENDING' && ['PENDING_PAYMENT', 'AWAITING_REVIEW'].includes(source) ||
    source === 'AWAITING_REVIEW' && target === 'PENDING_PAYMENT';
}
