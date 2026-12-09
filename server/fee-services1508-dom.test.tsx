import React, { act } from 'react';
import { createRequire } from 'node:module';
import { beforeAll, beforeEach, afterEach, afterAll, describe, expect, it, vi } from 'vitest';
import { AdditionalServices } from '../client/src/components/AdditionalServices';
import { additionalServiceDisplay } from '../shared/additionalServiceDisplay';
const { JSDOM } = createRequire(import.meta.url)('/home/ubuntu/reports/warehouse-recipient-20261204-1027/tools/warehouse-ui/node_modules/jsdom');
let dom: any, root: any, host: HTMLDivElement, createRoot: any;
const saved = new Map<string, PropertyDescriptor | undefined>();
beforeAll(async () => {
  dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:4315/' });
  for (const key of ['window','document','navigator','HTMLElement','Element','Node','Event','IS_REACT_ACT_ENVIRONMENT']) { saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key)); Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:key === 'IS_REACT_ACT_ENVIRONMENT' ? true : dom.window[key]}); }
  ({createRoot} = await import('react-dom/client'));
});
beforeEach(() => { host=document.createElement('div');document.body.append(host);root=createRoot(host);vi.stubGlobal('fetch',vi.fn(()=>{throw Error('NO_NETWORK');})); });
afterEach(async () => { await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals(); });
afterAll(() => { dom.window.close(); for(const [key,value] of Array.from(saved.entries())) { if(value)Object.defineProperty(globalThis,key,value);else delete (globalThis as any)[key]; } });
const settings=[{id:2,name:'搬運上樓',remark:'費用直接支付司機，非平台收取',price:999,isActive:false},{id:3,name:'自行聯繫組裝(師傅資料)',remark:'費用直接支付師傅，非平台收取',price:999,isActive:false}];
describe('1508 real ReactDOM additional service panel used by customer/admin',()=>{
  it('disabled legacy IDs mount named services, explicit recipient and warning; no orphan 2/3 or current amount',async()=>{
    await act(async()=>root.render(<AdditionalServices rows={additionalServiceDisplay([2,3],settings)}/>));
    expect(host.textContent).toContain('搬運上樓');expect(host.textContent).toContain('自行聯繫組裝(師傅資料)');expect(host.textContent).toContain('直接支付司機');expect(host.textContent).toContain('直接支付師傅');expect(host.textContent).toContain('非當時條款');expect(host.textContent).not.toContain('999');expect(host.textContent).not.toContain('NT$ 0');
  });
  it('saved notes/description survive real DOM; free/unknown texts distinct, no script execution',async()=>{
    await act(async()=>root.render(<AdditionalServices raw={{2:{name:'歷史服務',description:'說明\n第二行',remark:'客服提示不可遺漏',note:'本人三樓備註',price:0},3:{name:'未確認項目',price:null},4:{name:'<script>bad()</script>',note:'<img onerror="bad()">'}}}/>));
    expect(host.textContent).toContain('客服提示不可遺漏');expect(host.textContent).toContain('本人三樓備註');expect(host.textContent).toContain('免費');expect(host.textContent).toContain('待確認');expect(host.querySelector('script')).toBeNull();expect(host.querySelector('img')).toBeNull();
  });
  it('missing item stays generic/unknown, rerender empty removes stale service',async()=>{
    await act(async()=>root.render(<AdditionalServices raw={[876]}/>));expect(host.textContent).toContain('資料未完整保存');expect(host.textContent).not.toContain('876');expect(host.textContent).not.toContain('免費');
    await act(async()=>root.render(<AdditionalServices raw={[]}/>));expect(host.textContent).toBe('');
  });
});
