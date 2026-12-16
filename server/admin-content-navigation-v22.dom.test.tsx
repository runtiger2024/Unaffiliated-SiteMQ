vi.mock("../client/src/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));
import React, { act } from 'react';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { observable } from '@trpc/server/observable';
import { TRPCClientError } from '@trpc/client';
import { trpc } from '../client/src/lib/trpc';
import { AdminFaqContent } from '../client/src/pages/admin/AdminFaq';
import { AdminContentWorkIndex } from '../client/src/components/admin/AdminContentWorkIndex';
import { ADMIN_SETTINGS_TABS, useAdminContentTab } from '../client/src/lib/adminContentNavigation';
const {JSDOM}=createRequire(import.meta.url)('/home/ubuntu/reports/admin-login-fix-20261128-2206/tools/warehouse-auth/node_modules/jsdom');
let dom:any,host:HTMLDivElement,root:any,createRoot:any,client:QueryClient,permissions:string[],reads:string[],readFailure:boolean;
const saved=new Map<string,PropertyDescriptor|undefined>();
function Probe(){const[tab,setTab]=useAdminContentTab(ADMIN_SETTINGS_TABS,'company');return <><output>{tab}</output><button onClick={()=>setTab('logistics_tutorial')}>前往教學</button></>;}
beforeAll(async()=>{dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'http://localhost:4345/admin/settings?retain=1#announcement',pretendToBeVisual:true});for(const key of ['window','document','navigator','HTMLElement','Element','Node','Event','MutationObserver','getComputedStyle','IS_REACT_ACT_ENVIRONMENT']){saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:key==='IS_REACT_ACT_ENVIRONMENT'?true:dom.window[key]});}({createRoot}=await import('react-dom/client'));});
beforeEach(()=>{permissions=['faq'];reads=[];readFailure=false;client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);window.history.replaceState(null,'','/admin/settings?retain=1#announcement');});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();client.clear();});
afterAll(()=>{dom.window.close();for(const[key,value]of saved){if(value)Object.defineProperty(globalThis,key,value);else delete(globalThis as any)[key];}});
async function draw(view:React.ReactNode){await act(async()=>root.render(view));}
async function index(view:React.ReactNode=<AdminContentWorkIndex/>){const rpc=trpc.createClient({links:[()=>({op})=>observable(observer=>{reads.push(op.path);if(readFailure){observer.error(TRPCClientError.from(new Error('synthetic permission/FAQ read failure')));return;}observer.next({result:{data:op.path==='admin.faqs.list'?[{id:901,question:'合成FAQ問題',answer:'合成答案',order:0,isActive:true}]:permissions}});observer.complete();})]});await draw(<trpc.Provider client={rpc} queryClient={client}><QueryClientProvider client={client}>{view}</QueryClientProvider></trpc.Provider>);await act(async()=>new Promise(r=>setTimeout(r,50)));}

describe('real product hook and index DOM, actual React/tRPC hooks, fixture transport only',()=>{
 it('opens original announcement fragment',async()=>{await draw(<Probe/>);expect(host.querySelector('output')?.textContent).toBe('announcement');});
 it('select preserves path/query and changes only fragment',async()=>{await draw(<Probe/>);await act(async()=>host.querySelector('button')!.click());expect(host.querySelector('output')?.textContent).toBe('logistics_tutorial');expect(window.location.pathname+window.location.search+window.location.hash).toBe('/admin/settings?retain=1#logistics_tutorial');});
 it('hashchange/popstate restore tab; unknown falls back without navigation',async()=>{await draw(<Probe/>);await act(async()=>{window.history.replaceState(null,'','/admin/settings?retain=1#smtp');window.dispatchEvent(new Event('hashchange'));});expect(host.querySelector('output')?.textContent).toBe('smtp');await act(async()=>{window.history.replaceState(null,'','/admin/settings?retain=1#https://evil.invalid');window.dispatchEvent(new Event('popstate'));});expect(host.querySelector('output')?.textContent).toBe('company');});
 it('FAQ permission only sees FAQ owner and read-only permission query',async()=>{await index();expect([...host.querySelectorAll('a')].map(a=>a.getAttribute('href'))).toEqual(['/admin/faq']);expect(host.textContent).toContain('admin.faqs');expect(reads).toEqual(['adminRoles.myPermissions']);});
 it('settings cannot reveal FAQ/news/broadcast',async()=>{permissions=['settings'];await index();expect([...host.querySelectorAll('a')].map(a=>a.getAttribute('href'))).not.toContain('/admin/faq');expect(host.textContent).toContain('saveStarBossFeatures');});
 it('permission read failure stays closed without work links',async()=>{readFailure=true;await index();expect(host.querySelectorAll('a')).toHaveLength(0);expect(host.querySelector('details')).toBeNull();});
 it('actual FAQ renders original source question and read-only index',async()=>{await index(<AdminFaqContent/>);expect(host.textContent).toContain('合成FAQ問題');expect(host.querySelector<HTMLButtonElement>('[aria-label="編輯 FAQ"]')?.disabled).toBe(false);expect(reads.every(p=>p==='admin.faqs.list'||p==='adminRoles.myPermissions')).toBe(true);});
 it('FAQ read failure is not empty success and disables create',async()=>{readFailure=true;await index(<AdminFaqContent/>);expect(host.textContent).toContain('FAQ 尚未確認');expect(host.textContent).not.toContain('暫無 FAQ');const create=[...host.querySelectorAll('button')].find(b=>b.textContent==='新增 FAQ');expect(create?.disabled).toBe(true);expect(reads.every(p=>p==='admin.faqs.list'||p==='adminRoles.myPermissions')).toBe(true);});
 it('no permissions means no index/writer',async()=>{permissions=[];await index();expect(host.innerHTML).toBe('');expect(reads).toEqual(['adminRoles.myPermissions']);});
});
