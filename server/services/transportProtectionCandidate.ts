import { createHash } from "node:crypto";
import {
  protectionPolicySaveInput, protectionPolicyApprovalInput, protectionCandidateQuoteInput,
  protectionCandidateSelectInput, protectionCandidateCaseInput, protectionCandidateReviewInput,
  protectionCandidateSupplementInput, protectionCandidateReceiptInput,
  type ProtectionCandidateActor, type ProtectionCandidateState, type ProtectionPolicy,
  type ProtectionPolicyApproval, type ProtectionWrittenAuthorization, type ProtectionTrustedFreight,
  type ProtectionCandidateQuote, type ProtectionSelection, type ProtectionCandidateCase,
  type ProtectionCaseDocument, type ProtectionTrustedLossEvidence, type ProtectionCandidateReceipt,
  type ProtectionCandidateOperation, type ProtectionFinancialEvent,
} from "../../shared/transportProtectionCandidate";
import { ProtectionDraftError } from "./transportProtectionDraft";
import type { ProtectionCandidateStore, ProtectionCandidateTransaction } from "./transportProtectionCandidateStore";
function fail(code: ConstructorParameters<typeof ProtectionDraftError>[0], message: string): never { throw new ProtectionDraftError(code, message); }
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0).map(([k,x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  return JSON.stringify(v);
}
const digest = (v: unknown) => createHash("sha256").update(canonical(v)).digest("hex");
const id = (v: unknown) => digest(v).slice(0,32);
function money(v: unknown): bigint { if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0) fail("INVALID_INPUT", "運費須非負安全整數分。"); return BigInt(v); }
function wire(v: bigint): number { if (v < BigInt(0) || v > BigInt(Number.MAX_SAFE_INTEGER)) fail("INVALID_INPUT", "運費超出安全範圍。"); return Number(v); }
function token(v: unknown): string { if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v)) fail("INVALID_INPUT", "可信識別格式不正確。"); return v; }
function instant(v: string): number { const t = Date.parse(v); if (!Number.isFinite(t)) fail("UNKNOWN_SOURCE", "可信時間未確認。"); return t; }
function frozen<T>(v: T): T { const copy = structuredClone(v); const walk = (x: unknown): void => { if (x && typeof x === "object") { Object.values(x).forEach(walk); Object.freeze(x); } }; walk(copy); return copy; }
function actor(a: ProtectionCandidateActor, admin = false) { if (!Number.isSafeInteger(a.id) || a.id < 1 || !["ADMIN","CUSTOMER"].includes(a.role) || admin && a.role !== "ADMIN") fail("FORBIDDEN", "需要本人或獨立管理員權限。"); }
function policy(state: ProtectionCandidateState) { return state.policies[state.policies.length-1] ?? null; }
function validFreight(f: ProtectionTrustedFreight, ownerId: number, shipmentId: string): ProtectionTrustedFreight {
  if (!f || f.ownerId !== ownerId || f.shipmentId !== shipmentId || f.currency !== "TWD" || f.status !== "CONFIRMED" || !Number.isSafeInteger(f.quoteRevision) || f.quoteRevision < 1) fail("UNKNOWN_SOURCE", "主運費核定或本人來源未確認。");
  token(f.sourceEventId); token(f.shipmentId);
  if (!Array.isArray(f.units) || !f.units.length || f.units.length > 200 || new Set(f.units.map(u=>u.unitId)).size !== f.units.length) fail("UNKNOWN_SOURCE", "核定終包拆分未完整。");
  let sum = BigInt(0);
  for (const u of f.units) { token(u.unitId); if (money(u.cashFreightCents)+money(u.pointsDiscountCents) !== money(u.primaryFreightCents)) fail("UNKNOWN_SOURCE", "主運費及折抵拆分不一致。"); sum += money(u.primaryFreightCents); }
  wire(sum); return frozen({ ...f, units: [...f.units].sort((a,b)=>a.unitId.localeCompare(b.unitId)) });
}
function fee(p: ProtectionPolicy, f: ProtectionTrustedFreight): number {
  const base = f.units.reduce((s,u)=>s+money(u.primaryFreightCents), BigInt(0));
  if (!base) return 0;
  const raw = (base * money(p.rateBps) + BigInt(5000)) / BigInt(10000);
  return wire(raw < money(p.minimumFeeCents) ? money(p.minimumFeeCents) : raw > money(p.maximumFeeCents) ? money(p.maximumFeeCents) : raw);
}
function authorizationValid(a: ProtectionWrittenAuthorization | null, p: ProtectionPolicy, adminId: number, time: number): a is ProtectionWrittenAuthorization {
  if (!a || a.policyDigest !== p.digest || a.scope !== "PAID_FREIGHT_ONLY" || a.approvedAdminId !== adminId || !/^[a-f0-9]{64}$/.test(a.evidenceSha256)) return false;
  token(a.reference); return instant(a.validFrom) <= time && time < instant(a.validUntil);
}
export interface ProtectionCandidateAdapters {
  /** Explicit config injection, default false. Never read env/feature configuration here. */
  enabled?: boolean;
  now?: () => Date;
  authorization?: { resolve(reference: string, tx: ProtectionCandidateTransaction): Promise<ProtectionWrittenAuthorization | null> };
  /** Resolve only from locked backend main-freight snapshot, NOT aggregate totalCost. */
  freight?: { resolve(ownerId: number, shipmentId: string, tx: ProtectionCandidateTransaction): Promise<ProtectionTrustedFreight | null> };
  documents?: { resolve(documentId: string, ownerId: number, tx?:ProtectionCandidateTransaction): Promise<ProtectionCaseDocument | null> };
  lossEvidence?: { resolve(selection: ProtectionSelection, unitIds: string[], tx: ProtectionCandidateTransaction): Promise<ProtectionTrustedLossEvidence | null> };
}
function ownSelection(state: ProtectionCandidateState, a: ProtectionCandidateActor, selectionId: string): ProtectionSelection {
  const s = state.selections.find(x=>x.id===selectionId); if (!s || a.role !== "ADMIN" && s.ownerId !== a.id) fail("FORBIDDEN", "無权讀取本筆保障選用。"); return s;
}
function ownCase(state: ProtectionCandidateState, a: ProtectionCandidateActor, caseId: string): ProtectionCandidateCase {
  const c = state.cases.find(x=>x.id===caseId); if (!c || a.role !== "ADMIN" && c.ownerId !== a.id) fail("FORBIDDEN", "無權讀取本筆保障案件。"); return c;
}
/** Cash actually paid as trusted primary freight, NOT points or goods. Refund reservation and
 * unresolved case reservations subtract immediately. Never assume missing payment is zero risk. */
function balances(state: ProtectionCandidateState, s: ProtectionSelection, excludeCaseId?: string) {
  return s.freight.units.map(u=> {
    const events = state.financialEvents.filter(e=>e.selectionId===s.id);
    const sum = (kind: ProtectionFinancialEvent["kind"]) => events.filter(e=>e.kind===kind).reduce((n,e)=>n+e.units.filter(x=>x.unitId===u.unitId).reduce((a,x)=>a+money(x.cashCents),BigInt(0)),BigInt(0));
    const paid = sum("FREIGHT_PAYMENT"), refunded = sum("REFUND_CONFIRMED"), compensated = sum("COMPENSATION_CONFIRMED");
    let refundReserved = BigInt(0);
    for (const e of events.filter(e=>e.kind==="REFUND_RESERVED")) if (!events.some(x=>["REFUND_CONFIRMED","REFUND_RELEASED"].includes(x.kind)&&x.causeId===e.causeId)) refundReserved += e.units.filter(x=>x.unitId===u.unitId).reduce((n,x)=>n+money(x.cashCents),BigInt(0));
    const caseReserved = state.cases.filter(c=>c.selectionId===s.id && c.id!==excludeCaseId).reduce((n,c)=>n+c.reserved.filter(x=>x.unitId===u.unitId).reduce((a,x)=>a+money(x.cashCents),BigInt(0)),BigInt(0));
    if (paid > money(u.cashFreightCents) || refunded+compensated+refundReserved+caseReserved > paid) fail("CONFLICT", "退款、補償或保留超過本單已付主運費，須先人工對帳。");
    return { unitId:u.unitId, paid, refunded, compensated, refundReserved, caseReserved, available: paid-refunded-compensated-refundReserved-caseReserved };
  });
}
export function createProtectionCandidateService(store: ProtectionCandidateStore, options: ProtectionCandidateAdapters = {}) {
  const now = () => (options.now?.() ?? new Date()).toISOString();
  async function read<T>(a: ProtectionCandidateActor, fn:(s:ProtectionCandidateState,tx:ProtectionCandidateTransaction)=>Promise<T>) { actor(a); return store.transaction(async tx=>{ await tx.authenticate(a); return frozen(await fn(await tx.readState(),tx)); }); }
  async function mutate<T>(a: ProtectionCandidateActor, kind: ProtectionCandidateOperation, input: {operationKey:string}, fn:(s:ProtectionCandidateState,tx:ProtectionCandidateTransaction)=>Promise<T>): Promise<ProtectionCandidateReceipt<T>> {
    actor(a); const requestHash = digest({kind,input});
    return read(a,async(s,tx)=> {
      const old = s.receipts.find(r=>r.actorId===a.id&&r.kind===kind&&r.operationKey===input.operationKey);
      if(old) { if(old.requestHash!==requestHash) fail("CONFLICT","原操作已對應不同內容，不能換內容重送。"); return old.receipt as ProtectionCandidateReceipt<T>; }
      const result = await fn(s,tx), receipt:ProtectionCandidateReceipt<T>={state:"CONFIRMED",kind,operationKey:input.operationKey,committedAt:now(),result,canCharge:false,canPay:false};
      s.receipts.push({actorId:a.id,kind,operationKey:input.operationKey,requestHash,receipt}); await tx.saveState(s); return receipt;
    });
  }
  async function activeApproval(s:ProtectionCandidateState,p:ProtectionPolicy|null,tx:ProtectionCandidateTransaction) {
    if(!p || !options.authorization) return null;
    const approval=s.approvals.find(x=>x.policyDigest===p.digest); if(!approval) return null;
    const a=await options.authorization.resolve(approval.authorization.reference,tx);
    return authorizationValid(a,p,approval.adminId,instant(now())) && digest(a)===digest(approval.authorization) ? approval : null;
  }
  async function quote(a:ProtectionCandidateActor,s:ProtectionCandidateState,tx:ProtectionCandidateTransaction,shipmentId:string):Promise<ProtectionCandidateQuote> {
    const p=policy(s), approval=await activeApproval(s,p,tx), blockers:string[]=[];
    if(options.enabled!==true) blockers.push("FEATURE_OFF"); if(!p) blockers.push("POLICY_MISSING"); if(!approval) blockers.push("WRITTEN_APPROVAL_MISSING_OR_EXPIRED");
    if(!options.freight) blockers.push("TRUSTED_FREIGHT_ADAPTER_MISSING");
    const raw=options.freight ? await options.freight.resolve(a.id,shipmentId,tx) : null;
    const f=raw ? validFreight(raw,a.id,shipmentId) : null; if(!f) blockers.push("TRUSTED_FREIGHT_UNKNOWN");
    if(s.selections.some(x=>x.shipmentId===shipmentId)) blockers.push("ALREADY_SELECTED_OR_CANCELLED");
    return {shipmentId,policy:p,freight:f,feeCents:p&&f?fee(p,f):null,fingerprint:p&&f?digest({policy:p,freight:f,feeCents:fee(p,f)}):null,canSelect:blockers.length===0,canCharge:false,canPay:false,blockers};
  }
  async function documents(ids:string[],ownerId:number,tx:ProtectionCandidateTransaction):Promise<ProtectionCaseDocument[]> {
    if(new Set(ids).size!==ids.length) fail("INVALID_INPUT","附件不可重複。");
    if(!options.documents) fail("PERSISTENCE_UNAVAILABLE","私有案件附件未配置，不能以公開網址替代。");
    return Promise.all(ids.map(async documentId=> {
      const d=await options.documents!.resolve(documentId,ownerId,tx);
      if(!d || d.documentId!==documentId || d.ownerId!==ownerId || !/^[a-f0-9]{64}$/.test(d.sha256) || !["image/jpeg","image/png","application/pdf"].includes(d.mime) || money(d.byteLength)===BigInt(0)) fail("FORBIDDEN","附件來源或本人權限未確認。");
      instant(d.receivedAt);
      // Explicit projection prevents provider private references/URLs leaking to customer.
      return {documentId:d.documentId,ownerId:d.ownerId,sha256:d.sha256,receivedAt:d.receivedAt,mime:d.mime,byteLength:d.byteLength};
    }));
  }
  const service = {
    async getPolicy(a:ProtectionCandidateActor) { return read(a,async(s,tx)=> { const p=policy(s); return {policy:p,approval:await activeApproval(s,p,tx),enabled:options.enabled===true,canCharge:false as const,canPay:false as const}; }); },
    async adminSavePolicy(a:ProtectionCandidateActor,raw:unknown) {
      actor(a,true); const input=protectionPolicySaveInput.parse(raw);
      return mutate(a,"POLICY",input,async s=> {
        const current=policy(s); if(input.expectedRevision!==(current?.revision??0)) fail("CONFLICT","條款版本已更新。");
        const edit=input.edit; if(edit.minimumFeeCents>edit.maximumFeeCents) fail("INVALID_INPUT","最低費用不能超過最高費用。");
        const rateFields=["rateBps","minimumFeeCents","maximumFeeCents","maximumLossCents"] as const;
        if(current && rateFields.some(k=>current[k]!==edit[k]) && (current.rateVersion===edit.rateVersion || current.termsVersion===edit.termsVersion)) fail("CONFLICT","費率變更須新費率及條款版本。");
        if(current && current.termsText!==edit.termsText && current.termsVersion===edit.termsVersion) fail("CONFLICT","條款變更須新版本。");
        for(const old of s.policies) {
          if(old.rateVersion===edit.rateVersion && rateFields.some(k=>old[k]!==edit[k])) fail("CONFLICT","歷史費率版本不得重用不同內容。");
          if(old.termsVersion===edit.termsVersion && (old.termsText!==edit.termsText || old.rateVersion!==edit.rateVersion)) fail("CONFLICT","歷史條款版本不得重用不同內容。");
        }
        const p:ProtectionPolicy={...edit,revision:(current?.revision??0)+1,digest:digest(edit),createdAt:now()}; s.policies.push(p); return p;
      });
    },
    async adminApprovePolicy(a:ProtectionCandidateActor,raw:unknown) {
      actor(a,true); const input=protectionPolicyApprovalInput.parse(raw);
      return mutate(a,"APPROVAL",input,async(s,tx)=> {
        const p=policy(s); if(!p || p.revision!==input.expectedRevision) fail("CONFLICT","請重新讀取最新條款。");
        if(!options.authorization) fail("RULES_NOT_CONFIGURED","可信書面商品批准 adapter 未配置，管理員點選不能替代。");
        const auth=await options.authorization.resolve(input.authorizationReference,tx);
        if(!authorizationValid(auth,p,a.id,instant(now())) || auth.reference!==input.authorizationReference) fail("FORBIDDEN","書面商品批准未確認或不符本條款版本。");
        if(s.approvals.some(x=>x.policyDigest===p.digest)) fail("CONFLICT","本版本已有批准紀錄。");
        const value:ProtectionPolicyApproval={policyDigest:p.digest,policyRevision:p.revision,adminId:a.id,approvedAt:now(),authorization:auth}; s.approvals.push(value); return value;
      });
    },
    async getQuote(a:ProtectionCandidateActor,raw:unknown) { const input=protectionCandidateQuoteInput.parse(raw); return read(a,(s,tx)=>quote(a,s,tx,input.shipmentId)); },
    async select(a:ProtectionCandidateActor,raw:unknown) {
      const input=protectionCandidateSelectInput.parse(raw);
      return mutate(a,"SELECTION",input,async(s,tx)=> {
        if(!input.selected) return null; // No preselection, no record or fee on decline.
        const q=await quote(a,s,tx,input.shipmentId);
        if(!q.canSelect || !q.policy || !q.freight || q.feeCents===null) fail("RULES_NOT_CONFIGURED",`保障未開放：${q.blockers.join("、")}`);
        if(input.fingerprint!==q.fingerprint || input.acceptedTermsVersion!==q.policy.termsVersion) fail("CONFLICT","主運費報價或條款已更新，請重新閱讀並自願選擇。");
        const approval=await activeApproval(s,q.policy,tx); if(!approval) fail("RULES_NOT_CONFIGURED","書面批准已失效。");
        const value:ProtectionSelection={id:`selection-${id({owner:a.id,key:input.operationKey})}`,ownerId:a.id,shipmentId:input.shipmentId,fingerprint:q.fingerprint!,policy:q.policy,approval,freight:q.freight,feeCents:q.feeCents,acceptedAt:now(),operationKey:input.operationKey,acknowledgedPaidNature:true,acknowledgedFreightOnly:true,acknowledgedExistingLiability:true,state:"SELECTED_PENDING_PAYMENT",servicePaymentEventId:null,serviceFeePaidCents:0,canPay:false};
        s.selections.push(value); return value;
      });
    },
    async getMySelections(a:ProtectionCandidateActor) { return read(a,async s=>s.selections.filter(x=>x.ownerId===a.id)); },
    async getMyCases(a:ProtectionCandidateActor) { return read(a,async s=>s.cases.filter(x=>x.ownerId===a.id)); },
    async adminListCases(a:ProtectionCandidateActor) { actor(a,true); return read(a,async s=>s.cases); },
    async submitCase(a:ProtectionCandidateActor,raw:unknown) {
      const input=protectionCandidateCaseInput.parse(raw);
      return mutate(a,"CASE",input,async(s,tx)=> {
        const selection=ownSelection(s,a,input.selectionId);
        if(selection.ownerId!==a.id || selection.state!=="SERVICE_PAYMENT_CONFIRMED") fail("CONFLICT","仅本人已确认服务核款的案件可送交审查。");
        if(s.cases.some(c=>c.selectionId===selection.id&&c.status!=="REJECTED")) fail("DUPLICATE_PROTECTION","已有未結案件，請補充原案件，不能重複提交。");
        if(new Set(input.lostUnitIds).size!==input.lostUnitIds.length || input.lostUnitIds.some(u=>!selection.freight.units.some(x=>x.unitId===u))) fail("UNKNOWN_SOURCE","遺失終包不符原核定主運費。");
        const current=balances(s,selection); if(!current.some(x=>input.lostUnitIds.includes(x.unitId)&&x.available>BigInt(0))) fail("CONFLICT","未有可審查的已付主運費；退款及取消須保留原因果。");
        const value:ProtectionCandidateCase={id:`case-${id({owner:a.id,key:input.operationKey})}`,selectionId:selection.id,ownerId:a.id,revision:0,lostUnitIds:[...input.lostUnitIds].sort(),status:"SUBMITTED",reviewCeilingCents:null,reserved:[],canPay:false,events:[{operationKey:input.operationKey,actorId:a.id,occurredAt:now(),revision:0,status:"SUBMITTED",reason:input.customerReason,documents:await documents(input.documentIds,a.id,tx),evidence:null,reviewCeilingCents:null}]};
        s.cases.push(value); return value;
      });
    },
    async supplementCase(a:ProtectionCandidateActor,raw:unknown) {
      const input=protectionCandidateSupplementInput.parse(raw);
      return mutate(a,"SUPPLEMENT",input,async(s,tx)=> {
        const c=ownCase(s,a,input.caseId); if(c.ownerId!==a.id || c.status!=="NEEDS_INFORMATION" || c.revision!==input.expectedRevision) fail("CONFLICT","只能補充本人待補件的最新案件。");
        c.status="PENDING_REVIEW"; c.revision++; c.events.push({operationKey:input.operationKey,actorId:a.id,occurredAt:now(),revision:c.revision,status:c.status,reason:input.customerReason,documents:await documents(input.documentIds,a.id,tx),evidence:null,reviewCeilingCents:null}); return c;
      });
    },
    async adminReviewCase(a:ProtectionCandidateActor,raw:unknown) {
      actor(a,true); const input=protectionCandidateReviewInput.parse(raw);
      return mutate(a,"REVIEW",input,async(s,tx)=> {
        const c=ownCase(s,a,input.caseId), selection=ownSelection(s,a,c.selectionId);
        await tx.assertNoPendingBankBatch?.(selection.id,c.id);
        if(c.revision!==input.expectedRevision || c.status==="REJECTED") fail("CONFLICT","案件版本已更新或已拒絕。");
        let evidence:ProtectionTrustedLossEvidence|null=null;
        if(input.action==="CONFIRM_LOSS") {
          if(options.enabled!==true || !await activeApproval(s,selection.policy,tx) || selection.state!=="SERVICE_PAYMENT_CONFIRMED") fail("RULES_NOT_CONFIGURED","功能、書面批准或核款已失效，不得確認補償。");
          if(!options.lossEvidence) fail("UNKNOWN_SOURCE","可信後端遺失證據未配置；照片或客戶說明不等於遺失確認。");
          evidence=await options.lossEvidence.resolve(selection,c.lostUnitIds,tx);
          if(!evidence || evidence.shipmentId!==selection.shipmentId || evidence.conclusion!=="CONFIRMED_LOST" || canonical([...evidence.unitIds].sort())!==canonical(c.lostUnitIds) || !/^[a-f0-9]{64}$/.test(evidence.evidenceSha256)) fail("UNKNOWN_SOURCE","遺失終包與可信證據不一致。");
          token(evidence.sourceEventId); if(instant(evidence.confirmedAt)>instant(now()) || instant(evidence.confirmedAt)<instant(selection.acceptedAt)) fail("UNKNOWN_SOURCE","遺失確認時間不符原選用因果。");
          const available=balances(s,selection,c.id).filter(x=>c.lostUnitIds.includes(x.unitId));
          const already=s.financialEvents.filter(e=>e.selectionId===selection.id&&e.kind==="COMPENSATION_CONFIRMED").reduce((n,e)=>n+e.units.reduce((a,u)=>a+money(u.cashCents),BigInt(0)),BigInt(0));
          const others=s.cases.filter(x=>x.selectionId===selection.id&&x.id!==c.id).reduce((n,x)=>n+x.reserved.reduce((a,u)=>a+money(u.cashCents),BigInt(0)),BigInt(0));
          let room=money(selection.policy.maximumLossCents)-already-others; if(room<BigInt(0)) fail("CONFLICT","既有補償超過批准上限。");
          c.reserved=available.map(x=> { const amount=x.available<room?x.available:room; room-=amount; return {unitId:x.unitId,cashCents:wire(amount)}; });
          c.reviewCeilingCents=wire(c.reserved.reduce((n,u)=>n+money(u.cashCents),BigInt(0)));
          if(c.reviewCeilingCents===0) fail("CONFLICT","退款、已補償或保留已抵盡本單已付主運費。");
          c.status="COMPENSATION_PENDING_MANUAL_CONFIRMATION";
        } else {
          if(s.financialEvents.some(e=>e.caseId===c.id&&e.kind==="COMPENSATION_CONFIRMED")) fail("CONFLICT","已有人工補償因果，不得刪除或改拒絕。");
          c.reserved=[]; c.reviewCeilingCents=null; c.status=input.action==="REJECT"?"REJECTED":"NEEDS_INFORMATION";
        }
        c.revision++; c.events.push({operationKey:input.operationKey,actorId:a.id,occurredAt:now(),revision:c.revision,status:c.status,reason:input.customerReason,documents:[],evidence,reviewCeilingCents:c.reviewCeilingCents}); return c;
      });
    },
    async getOperationReceipt(a:ProtectionCandidateActor,raw:unknown) {
      const input=protectionCandidateReceiptInput.parse(raw);
      if(["POLICY","APPROVAL","REVIEW"].includes(input.kind)) actor(a,true);
      return read(a,async s=>s.receipts.find(r=>r.actorId===a.id&&r.kind===input.kind&&r.operationKey===input.operationKey)?.receipt??{state:"UNKNOWN" as const,...input,retryAllowed:false as const,canCharge:false as const,canPay:false as const});
    },
  }; return service;
}
export type ProtectionCandidateService = ReturnType<typeof createProtectionCandidateService>;

export interface ProtectionFinancialEvidenceAdapter {
  /** Read persisted original event under existing payment/shipment lock; never body booleans. */
  resolve(sourceEventId:string,tx:ProtectionCandidateTransaction):Promise<ProtectionFinancialEvent|null>;
}
/** Backend-only same-transaction hook. Records trusted causal history, not provider execution.
 * Caller must resolve trusted records and preserve financial lock order. No flag auto-enable. */
export async function recordProtectionFinancialEvent(tx:ProtectionCandidateTransaction,sourceEventId:string,adapter:ProtectionFinancialEvidenceAdapter,options:ProtectionCandidateAdapters={}) {
  token(sourceEventId); const e=await adapter.resolve(sourceEventId,tx);
  if(!e || e.sourceEventId!==sourceEventId) fail("UNKNOWN_SOURCE","可信付款、退款或取消事件未確認。");
  token(e.causeId); token(e.selectionId); instant(e.occurredAt); money(e.serviceFeeCents);
  const state=await tx.readState(), selection=state.selections.find(s=>s.id===e.selectionId);
  if(!selection) fail("UNKNOWN_SOURCE","原保障選用不存在。");
  if(instant(e.occurredAt)<instant(selection.acceptedAt)) fail("CONFLICT","金融事件早於原選用。");
  const old=state.financialEvents.find(x=>x.sourceEventId===e.sourceEventId);
  if(old) {if(digest(old)!==digest(e)) fail("CONFLICT","可信事件識別不可重用不同內容。"); return frozen(old);}
  if(!["FREIGHT_PAYMENT","SERVICE_PAYMENT","REFUND_RESERVED","REFUND_CONFIRMED","REFUND_RELEASED","CANCELLED","COMPENSATION_CONFIRMED"].includes(e.kind)) fail("INVALID_INPUT","不支援的金融因果。");
  if(state.financialEvents.some(x=>x.selectionId===e.selectionId&&x.kind===e.kind&&x.causeId===e.causeId)) fail("CONFLICT","同金融因果不可換事件識別重送。");
  if(!Array.isArray(e.units) || new Set(e.units.map(u=>u.unitId)).size!==e.units.length) fail("UNKNOWN_SOURCE","可信金融分攤缺件或重複。");
  for(const u of e.units) if(!selection.freight.units.some(x=>x.unitId===token(u.unitId)) || money(u.cashCents)===BigInt(0)) fail("UNKNOWN_SOURCE","可信金融分攤須對應原終包已付運費。");
  if(e.kind!=="SERVICE_PAYMENT" && e.serviceFeeCents!==0 || e.kind!=="COMPENSATION_CONFIRMED" && e.caseId!==null) fail("INVALID_INPUT","金融因果含不相關的服務費或案件。");
  if(e.kind==="FREIGHT_PAYMENT") {
    if(selection.state==="CANCELLED" || e.paymentEventId!==e.sourceEventId || !e.units.length) fail("CONFLICT","運費核款因果不完整或原單已取消。");
  } else if(e.kind==="SERVICE_PAYMENT") {
    if(selection.state!=="SELECTED_PENDING_PAYMENT" || e.units.length || e.paymentEventId!==e.sourceEventId || e.serviceFeeCents!==selection.feeCents) fail("CONFLICT","保障服务费核款必须精确对应原服务价格快照。");
    await protectionServiceLine(tx,selection.ownerId,selection.id,options);
    selection.servicePaymentEventId=e.sourceEventId; selection.serviceFeePaidCents=e.serviceFeeCents; selection.state="SERVICE_PAYMENT_CONFIRMED";
  } else if(["REFUND_RESERVED","REFUND_CONFIRMED","REFUND_RELEASED"].includes(e.kind)) {
    const payment=state.financialEvents.find(x=>x.sourceEventId===e.paymentEventId&&x.selectionId===e.selectionId&&x.kind==="FREIGHT_PAYMENT");
    if(!payment || !e.units.length || instant(e.occurredAt)<instant(payment.occurredAt)) fail("UNKNOWN_SOURCE","退款缺少同單原核款因果。");
    for(const u of e.units) {
      const paid=payment.units.find(x=>x.unitId===u.unitId)?.cashCents??0;
      const refunded=state.financialEvents.filter(x=>x.kind==="REFUND_CONFIRMED"&&x.paymentEventId===e.paymentEventId).reduce((n,x)=>n+x.units.filter(v=>v.unitId===u.unitId).reduce((a,v)=>a+money(v.cashCents),BigInt(0)),BigInt(0));
      const reservedForPayment=state.financialEvents.filter(x=>x.kind==="REFUND_RESERVED"&&x.paymentEventId===e.paymentEventId&&x.causeId!==e.causeId&&!state.financialEvents.some(r=>["REFUND_CONFIRMED","REFUND_RELEASED"].includes(r.kind)&&r.selectionId===x.selectionId&&r.causeId===x.causeId)).reduce((n,x)=>n+x.units.filter(v=>v.unitId===u.unitId).reduce((a,v)=>a+money(v.cashCents),BigInt(0)),BigInt(0));
      if(refunded+reservedForPayment+money(u.cashCents)>money(paid) && e.kind!=="REFUND_RELEASED") fail("CONFLICT","退款分攤超過同原核款的主運費。");
    }
    if(e.kind!=="REFUND_RESERVED") {
      const reservation=state.financialEvents.find(x=>x.selectionId===e.selectionId&&x.kind==="REFUND_RESERVED"&&x.causeId===e.causeId);
      if(!reservation || reservation.paymentEventId!==e.paymentEventId || canonical(reservation.units)!==canonical(e.units) || instant(e.occurredAt)<instant(reservation.occurredAt) || state.financialEvents.some(x=>x.selectionId===e.selectionId&&["REFUND_CONFIRMED","REFUND_RELEASED"].includes(x.kind)&&x.causeId===e.causeId)) fail("CONFLICT","退款結果不符原保留或已完成；未知结果不能释放保留。");
    }
  } else if(e.kind==="CANCELLED") {
    if(e.units.length || e.paymentEventId!==null || selection.state==="CANCELLED") fail("CONFLICT","取消不能虛構退款或重複取消。");
    await tx.assertNoPendingBankBatch?.(selection.id);
    selection.state="CANCELLED";
    for(const c of state.cases.filter(x=>x.selectionId===selection.id&&x.status!=="REJECTED")) {
      c.reserved=[]; c.reviewCeilingCents=null; c.status="REJECTED"; c.revision++;
      c.events.push({operationKey:e.sourceEventId,actorId:0,occurredAt:e.occurredAt,revision:c.revision,status:c.status,reason:"可信原單取消，保留原付款與退款因果；不自動退款或補償。",documents:[],evidence:null,reviewCeilingCents:null});
    }
  } else if(e.kind==="COMPENSATION_CONFIRMED") {
    const auth=options.authorization ? await options.authorization.resolve(selection.approval.authorization.reference,tx) : null;
    if(options.enabled!==true || !authorizationValid(auth,selection.policy,selection.approval.adminId,(options.now?.()??new Date()).getTime()) || digest(auth)!==digest(selection.approval.authorization)) fail("RULES_NOT_CONFIGURED","人工補償確認須有效書面批准與明確旗標；本服務不執行付款。");
    const c=state.cases.find(x=>x.id===e.caseId&&x.selectionId===selection.id);
    if(!c || c.status!=="COMPENSATION_PENDING_MANUAL_CONFIRMATION" || selection.state!=="SERVICE_PAYMENT_CONFIRMED" || e.paymentEventId!==null || !e.units.length || state.financialEvents.some(x=>x.caseId===c.id&&x.kind==="COMPENSATION_CONFIRMED") || canonical(e.units)!==canonical(c.reserved.filter(x=>x.cashCents>0))) fail("CONFLICT","人工補償確認不符待確認保留，不能重複或雙賠。");
    c.reserved=[]; c.revision++; c.events.push({operationKey:e.sourceEventId,actorId:0,occurredAt:e.occurredAt,revision:c.revision,status:c.status,reason:"可信人工補償結果已記錄；本服務未執行付款。",documents:[],evidence:null,reviewCeilingCents:c.reviewCeilingCents});
  }
  state.financialEvents.push(frozen(e)); balances(state,selection); await tx.saveState(state); return frozen(e);
}
/** Checkout same-transaction helper: returns one distinct service line, never goods/main freight.
 * It does NOT execute charge. Default OFF and expiry/reprice/cancellation guards remain required. */
export async function protectionServiceLine(tx:ProtectionCandidateTransaction,ownerId:number,selectionId:string,options:ProtectionCandidateAdapters={}) {
  const state=await tx.readState(), s=ownSelection(state,{id:ownerId,role:"CUSTOMER"},selectionId);
  if(options.enabled!==true || !options.authorization || !options.freight || s.state!=="SELECTED_PENDING_PAYMENT") fail("RULES_NOT_CONFIGURED","保障付款候選未開放或已處理。");
  const p=policy(state); if(!p || p.digest!==s.policy.digest) fail("CONFLICT","條款已更新，原選用不可計價。");
  const a=await options.authorization.resolve(s.approval.authorization.reference,tx);
  if(!authorizationValid(a,p,s.approval.adminId,(options.now?.()??new Date()).getTime()) || digest(a)!==digest(s.approval.authorization)) fail("FORBIDDEN","書面批准已失效。");
  const raw=await options.freight.resolve(ownerId,s.shipmentId,tx); if(!raw || digest(validFreight(raw,ownerId,s.shipmentId))!==digest(s.freight)) fail("CONFLICT","主運費核定已更新，原選用不可計價。");
  return frozen({kind:"TRANSPORT_PROTECTION_SERVICE" as const,selectionId:s.id,amountCents:s.feeCents,termsVersion:s.policy.termsVersion,fingerprint:s.fingerprint,excludedFromMainFreight:true as const});
}
