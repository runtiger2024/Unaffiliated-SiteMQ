import {describe,it,expect,vi} from 'vitest';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
vi.mock('@/lib/trpc',()=>({trpc:{transportProtectionOperations:new Proxy({}, {get:(_t,k)=>k==='list'?{useQuery:()=>({data:null,error:null,refetch:vi.fn()})}:{useMutation:()=>({mutateAsync:vi.fn()})}}),useUtils:()=>({transportProtectionOperations:{getOperationReceipt:{fetch:vi.fn()}}})}}));
vi.mock('@tanstack/react-query',()=>({useQueryClient:()=>({cancelQueries:vi.fn(),removeQueries:vi.fn()})}));
vi.mock('@/lib/v402W0/session',()=>({registerWebSessionCleaner:()=>()=>{}}));
import {ProtectionOperationsPanel} from '../../client/src/components/ProtectionOperationsPanel';
describe('14 operations UI SSR — not browser/native/real remote',()=>{
 it('member separate fee/proof and private upload, no admin outcome controls',()=>{const html=renderToStaticMarkup(<ProtectionOperationsPanel accountId={2} isAdmin={false}/>);expect(html).toContain('獨立服務費建立');expect(html).toContain('非公開網址');expect(html).toContain('預設 OFF');expect(html).not.toContain('本人書面責任批准');expect(html).not.toContain('人工銀行補償批次');expect(html).toContain('沒有真 remote 或 native');});
 it('admin explicitly signs responsibility, reference/settled/unknown not bank success button',()=>{const html=renderToStaticMarkup(<ProtectionOperationsPanel accountId={1} isAdmin/>);for(const s of ['本人已讀書面文件','程式不代替','原銀行 reference','settled','accepted 不算','不換 key 重送','FINAL-UNIT','不自動成為 financial authority'])expect(html).toContain(s);expect(html).not.toContain('立即匯款');expect(html).not.toContain('自動付款成功');});
});
