import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,it,expect,vi} from 'vitest';
vi.mock('@/lib/trpc',()=>({trpc:{useUtils:()=>({transportProtectionCandidate:{invalidate:vi.fn()}}),transportProtectionCandidate:{getMySelections:{useQuery:()=>({data:null,error:null})},getMyCases:{useQuery:()=>({data:null,error:null})},select:{useMutation:()=>({mutateAsync:vi.fn()})},submitCase:{useMutation:()=>({mutateAsync:vi.fn()})},supplementCase:{useMutation:()=>({mutateAsync:vi.fn()})}}}}));
vi.mock('@/components/UserDashboardLayout',()=>({default:({children}:any)=><div>{children}</div>}));
import {CandidateCustomerContent,CandidateCaseSummary} from '../../client/src/pages/dashboard/TransportProtectionCandidate';
import type {ProtectionCandidateCase} from '../../shared/transportProtectionCandidate';
describe('07 candidate actual JSX SSR only, not browser/PG/device',()=>{
  it('OFF unknown data cannot render paid/zero success or preselection',()=>{const html=renderToStaticMarkup(<CandidateCustomerContent accountId={2}/>);expect(html).toContain('預設關閉');expect(html).toContain('不收費');expect(html).toContain('不包含商品價值');expect(html).toContain('本人選用紀錄待確認');expect(html).not.toContain('NT$0');expect(html).not.toContain('已投保');expect(html).not.toContain('checked=""');});
  it('manual pending retains original loss evidence and no auto-pay',()=>{const c:ProtectionCandidateCase={id:'case-1',selectionId:'selection-1',ownerId:2,revision:0,lostUnitIds:['A'],status:'COMPENSATION_PENDING_MANUAL_CONFIRMATION',reviewCeilingCents:36000,reserved:[{unitId:'A',cashCents:36000}],canPay:false,events:[{operationKey:'original-operation-1',actorId:2,occurredAt:'2026-11-25T12:00:00Z',revision:0,status:'SUBMITTED',reason:'原終包交接及遺失說明',documents:[],evidence:null,reviewCeilingCents:null}]};const html=renderToStaticMarkup(<CandidateCaseSummary value={c}/>);expect(html).toContain('補償待人工確認');expect(html).toContain('NT$360.00');expect(html).toContain('原終包交接及遺失說明');expect(html).toContain('不自動付款');});
});
