import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '../client/src/components/ui/button';
import ErrorBoundary from '../client/src/components/ErrorBoundary';
import { rwfdRouteGraph } from './RWFD-test-helper';
import { getWebSession, getWebSessionCleanupStatus, registerWebSessionCleaner, resetWebSession } from '../client/src/lib/v402W0/session';

beforeEach(async()=>{ await resetWebSession(11); });
describe('W0 real common chrome (no page/DB/provider)',()=>{
 it('real button renders busy disabled semantics, wrap, minimum size and existing variants',()=>{
  const markup=renderToStaticMarkup(<Button busy variant="outline">需要換行的長操作名稱</Button>);
  expect(markup).toContain('aria-busy="true"');expect(markup).toContain('aria-disabled="true"');expect(markup).toContain('disabled');expect(markup).toContain('whitespace-normal');expect(markup).toContain('min-h-11');expect(markup).toContain('focus-visible:ring');
 });
 it('busy asChild callback prevents navigation; enabled preserves original callback',()=>{
  const click=vi.fn();const blocked=Button({busy:true,asChild:true,onClick:click,children:<a href="/fixture">返回</a>});
  const event={preventDefault:vi.fn(),stopPropagation:vi.fn()} as any;blocked.props.onClick(event);expect(event.preventDefault).toHaveBeenCalledOnce();expect(click).not.toHaveBeenCalled();
  Button({onClick:click}).props.onClick(event);expect(click).toHaveBeenCalledOnce();
 });
 it('safe global error fallback includes independent support and no exception stack text',()=>{
  const boundary=new ErrorBoundary({children:<p>原內容</p>,fallbackMode:'global'});boundary.state=ErrorBoundary.getDerivedStateFromError();
  const markup=renderToStaticMarkup(boundary.render());expect(markup).toContain('畫面暫時無法顯示');expect(markup).not.toContain('整理問題摘要');expect(markup).toContain('https://lin.ee/Z7Tv87f');expect(markup).not.toMatch(/Error:|\.stack|SQL|伺服器/);
 });
 it('local boundary reset only runs explicit reset callback and retains next parent render',()=>{
  const onReset=vi.fn();const boundary=new ErrorBoundary({children:<p>唯讀資料</p>,fallbackMode:'section',onReset});boundary.state={hasError:true};
  boundary.setState=((next:any)=>{boundary.state={...boundary.state,...next};}) as any;expect(renderToStaticMarkup(boundary.render())).toContain('這個區塊暫時無法顯示');boundary.reset();expect(onReset).toHaveBeenCalledOnce();expect(renderToStaticMarkup(boundary.render())).toContain('唯讀資料');
 });
 it('cleanup failure is observable but does not undo session invalidation or throw logout blocker',async()=>{
  const previous=getWebSession();const off=registerWebSessionCleaner(()=>{throw new Error('storage denied');});await expect(resetWebSession(22)).resolves.toBeUndefined();expect(getWebSession().epoch).toBeGreaterThan(previous.epoch);expect(getWebSessionCleanupStatus()).toBe('failed');off();
 });
 it('App/main owned shell syntax compiles without resolving unfinished new page imports',()=>{
  for(const file of ['App.tsx','main.tsx']) {
   const source=readFileSync(new URL(`../client/src/${file}`,import.meta.url),'utf8');
   const result=ts.transpileModule(source,{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2020}});
   expect(result.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error)).toEqual([]);
  }
  const routes=rwfdRouteGraph();
  expect(routes).toContainEqual({path:'/mall/wishlist',component:'./pages/mall/Wishlist'});
  expect(routes).toContainEqual({path:'/dashboard/onboarding',component:'./components/MemberOnboarding'});
  expect(routes).toContainEqual({path:'/admin/reconciliation',component:'./pages/admin/v394/WMReconciliation'});
 });
});
