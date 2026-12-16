import { UiText } from "@/components/UiText";
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AdminActionBar, AdminRecordShell } from '@/components/admin/AdminWorkspaces';
import { retainShipmentIds, useShipmentWorkspaceState, type ShipmentWorkspaceState } from '@/components/admin/workspace-3-shipment';
import { getWebSession } from '@/lib/v402W0/session';
import { loadFinancialLookup } from './v402WF/financialIndex';
import { ShipmentReviewPanel, type ShipmentProofDecision } from './v402WF/ShipmentReviewPanel';

export interface ShipmentProofRequest {
  ids: number[];
  decision?: ShipmentProofDecision;
}

function RetainedProofPanel({ id, active, initialDecision, onChanged, report }: {
  id: number; active: boolean; initialDecision?: ShipmentProofDecision;
  onChanged: () => void | Promise<unknown>; report: (id: number, state: ShipmentWorkspaceState) => void;
}) {
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);
  useShipmentWorkspaceState(`proof-${id}`, dirty, blocked);
  useEffect(() => { report(id, { dirty, blocked }); }, [id, dirty, blocked, report]);
  useEffect(() => {
    // Read the canonical retained attempt only; never dispatch or replace its key.
    const read = () => {
      setBlocked(!!loadFinancialLookup('shipment', id, getWebSession()));
    };
    read(); const timer = window.setInterval(read, 150);
    return () => window.clearInterval(timer);
  }, [id]);
  return <section hidden={!active} inert={!active ? true : undefined} onChangeCapture={() => setDirty(true)}>
    <ShipmentReviewPanel id={id} initialDecision={initialDecision} onChanged={async () => { setDirty(false); await onChanged(); }} />
  </section>;
}

/** Navigation only reveals the original canonical writer; each visited proof stays mounted. */
export function V411ProofReviewDialog({ request, onClose, onChanged, embedded = false }: {
  request: ShipmentProofRequest;
  onClose: () => void;
  onChanged: () => void | Promise<unknown>;
  embedded?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState<number[]>(() => request.ids.slice(0, 1));
  const [states, setStates] = useState<Record<number, ShipmentWorkspaceState>>({});
  const id = request.ids[index];
  const report = useState(() => (source: number, state: ShipmentWorkspaceState) => {
    setStates(current => current[source]?.dirty === state.dirty && current[source]?.blocked === state.blocked ? current : { ...current, [source]: state });
  })[0];
  const dirty = Object.values(states).some(state => state.dirty);
  const blocked = Object.values(states).some(state => state.blocked);
  const content = <div className="space-y-4">
    <p role="status">第 {index + 1} / {request.ids.length}<UiText id="copy.ded2c03ecbd9425dca95" fallback={"張。每張須讀取最新憑證並人工確認；切換或關閉不會核款，也不代表批量審核成功。"} /></p>
    {visited.map(source => <RetainedProofPanel key={source} id={source} active={source === id} initialDecision={request.decision} onChanged={onChanged} report={report} />)}
    <AdminActionBar>
      {index > 0 && <Button variant="outline" onClick={() => setIndex(value => value - 1)}>上一張（保留核對內容）</Button>}
      {index + 1 < request.ids.length && <Button variant="outline" onClick={() => { setVisited(current => retainShipmentIds(current, [request.ids[index + 1]])); setIndex(value => value + 1); }}>下一張（不會自動核款）</Button>}
    </AdminActionBar>
  </div>;
  return embedded ? content : <AdminRecordShell title="付款憑證逐張核對" summary="每張獨立核對原憑證、會員與應付金額；不會批次自動核款。" dirty={dirty} blocked={blocked} onBack={onClose}>{content}</AdminRecordShell>;
}

/** The generic logistics editor must never silently approve or reject a payment. */
export function isShipmentProofTransition(source: string, target: string): boolean {
  return target === 'PENDING' && ['PENDING_PAYMENT', 'AWAITING_REVIEW'].includes(source) ||
    source === 'AWAITING_REVIEW' && target === 'PENDING_PAYMENT';
}
