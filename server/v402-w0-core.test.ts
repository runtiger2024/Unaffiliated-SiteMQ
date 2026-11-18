import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createOperationController, createRecoverableRead, feedbackFetch, failureKind, getConnectivity, loadOperationIndex, recoveryMessage, saveOperationIndex, setConnectivity } from '../client/src/lib/operationFeedback';
import { getWebSession, isPrivateWebQuery, registerWebSessionCleaner, resetWebSession } from '../client/src/lib/v402W0/session';
import { formatSupportSummary, supportScreenLabel, validateSupportDraft, type SupportDraft } from '../client/src/lib/supportSummary';
import { readOperationResult } from '../client/src/lib/v402W0/api';
import { imageDelivery, imageDeliveryFallback } from '../client/src/lib/imageDelivery';
const deferred = <T,>() => { let resolve!: (v:T) => void; let reject!: (v:unknown) => void; const promise = new Promise<T>((a,b) => {resolve=a;reject=b;}); return {promise,resolve,reject}; };
const store = new Map<string,string>();
beforeEach(async () => { vi.restoreAllMocks(); vi.stubGlobal('sessionStorage', {getItem:(k:string)=>store.get(k) ?? null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)}); store.clear(); await resetWebSession(11); setConnectivity('unknown'); });
describe('W0 true operation/read contracts (no network or DB)', () => {
  it('successful write remains successful even later failure, no redispatch', () => { const c=createOperationController({kind:'package_create',key:'same-key-123'},getWebSession());expect(c.dispatch()).toBe(true);expect(c.dispatch()).toBe(false);c.success(true);c.fail();expect(c.state).toBe('succeeded');expect(c.dispatch()).toBe(false); });
  it('lost response stays unknown; lookup failure and unconfirmed never mean not sent', async()=>{const c=createOperationController({kind:'package_update',key:'same-key-123'},getWebSession());c.dispatch();c.fail();const read=vi.fn().mockResolvedValue({state:'unconfirmed'});await c.confirm(read);expect(read).toHaveBeenCalledWith({kind:'package_update',key:'same-key-123'});expect(c.state).toBe('unknown');await c.confirm(async()=>{throw new Error('raw SQL')});expect(c.state).toBe('unknown');expect(c.dispatch()).toBe(false);});
  it('same original key lookup confirms true IDs; malformed success stays unknown',async()=>{const c=createOperationController({kind:'package_claim_info',key:'claim-key-123',packageId:8},getWebSession());c.dispatch();c.success(false);await c.confirm(async()=>({state:'confirmed',resourceIds:[]}));expect(c.state).toBe('unknown');await c.confirm(async()=>({state:'confirmed',resourceIds:[8],confirmedAt:null}));expect(c.state).toBe('succeeded');});
  it('single flight confirmation and account A late response cannot confirm B',async()=>{const d=deferred<any>();const c=createOperationController({kind:'mall_checkout',key:'checkout-key-123'},getWebSession());c.dispatch();c.fail();const read=vi.fn(()=>d.promise);const pending=c.confirm(read);await c.confirm(read);expect(read).toHaveBeenCalledOnce();await resetWebSession(22);d.resolve({state:'confirmed',resourceIds:[3]});expect(await pending).toBeNull();expect(c.state).not.toBe('succeeded');});
  it('local failure is not sent; 400 is not proof of safe rejection',()=>{const c=createOperationController({kind:'shipment_create',key:'create-key-123'},getWebSession());c.fail();expect(c.state).toBe('not_sent');c.dispatch();c.fail();expect(c.state).toBe('unknown');const rejected=createOperationController({kind:'shipment_create',key:'other-key-123'},getWebSession());rejected.dispatch();rejected.fail({rejectedBeforeWrite:true});expect(rejected.state).toBe('rejected');});
  it('actual protected endpoint adapter passes original lookup and nullable timestamp',async()=>{const query=vi.fn().mockResolvedValue({state:'confirmed',resourceIds:[9],confirmedAt:null});const input={kind:'package_create' as const,key:'adapter-key-123'};expect(await readOperationResult({operationResults:{get:{query}}} as any,input)).toEqual({state:'confirmed',resourceIds:[9],confirmedAt:null});expect(query).toHaveBeenCalledWith(input);});
  it('read success including empty confirmed data, refresh failure retains it; forbidden clears',()=>{const c=createRecoverableRead<number[]>(getWebSession(),'packages:all');const t=c.begin()!;expect(c.begin()).toBeNull();expect(c.accept(t,[], '2026-11-17T16:00:00Z')).toBe(true);expect(c.snapshot.hasConfirmedData).toBe(true);c.reject(c.begin()!,{status:500});expect(c.snapshot.value).toEqual([]);expect(c.snapshot.lastFetchedAt).toBe('2026-11-17T16:00:00Z');c.reject(c.begin()!,{data:{code:'FORBIDDEN'}});expect(c.snapshot.value).toBeUndefined();expect(c.snapshot.hasConfirmedData).toBe(false);});
  it('read account switch, same key late replies/errors cannot populate B',async()=>{const c=createRecoverableRead(getWebSession(),'packages:all');const t=c.begin()!;await resetWebSession(22);expect(c.accept(t,['A'], '2026-11-17T16:00:00Z')).toBe(false);expect(c.reject(t,{status:500})).toBe(false);expect(c.snapshot.value).toBeUndefined();});
  it('operation index has only safe keys, 24h TTL, account scoped cleanup preserves announcement',async()=>{store.set('runpiggy_home_announcement_snooze_v1','keep');expect(saveOperationIndex(11,{kind:'package_claim_info',key:'index-key-123',packageId:1},100)).toBe(true);expect(loadOperationIndex(22,100)).toBeNull();expect(loadOperationIndex(11,100)).toEqual({kind:'package_claim_info',key:'index-key-123',packageId:1});expect(loadOperationIndex(11,86400100)).toBeNull();saveOperationIndex(11,{kind:'package_create',key:'index-key-124'},100);await resetWebSession();expect(store.get('runpiggy_v402_operation_index')).toBeUndefined();expect(store.get('runpiggy_home_announcement_snooze_v1')).toBe('keep');});
  it('transport leaves HTTP 500 distinct from offline and preserves original errors',async()=>{const response=new Response('{}',{status:500});vi.stubGlobal('fetch',vi.fn().mockResolvedValue(response));expect(await feedbackFetch('/api/trpc/query')).toBe(response);expect(getConnectivity()).toBe('unknown');const error=new TypeError('failed fetch');vi.stubGlobal('fetch',vi.fn().mockRejectedValue(error));await expect(feedbackFetch('/api/trpc/write',{method:'POST',body:'same-key'})).rejects.toBe(error);expect(getConnectivity()).toBe('unavailable');});
  it('transport late A successful response does not publish B connectivity',async()=>{const d=deferred<Response>();vi.stubGlobal('fetch',vi.fn(()=>d.promise));const p=feedbackFetch('/api/trpc/q');await resetWebSession(22);d.resolve(new Response('{}'));await p;expect(getConnectivity()).toBe('unknown');});
  it('private predicate cancels wishlist/onboarding/admin not public catalog or auth',()=>{for(const k of [['packages','list'],['onboarding','get'],['operationResults','get'],['mall','wishlist'],['admin','packages','list']])expect(isPrivateWebQuery({queryKey:[k]})).toBe(true);for(const k of [['public','home'],['auth','me'],['mall','products']])expect(isPrivateWebQuery({queryKey:[k]})).toBe(false);});
  it('cleaner invalidates synchronously while slow IO finishes without new session resurrection',async()=>{const d=deferred<void>();let seen=0;const off=registerWebSessionCleaner(()=>{seen=getWebSession().epoch;return d.promise;});const p=resetWebSession(22);expect(seen).toBe(getWebSession().epoch);expect(getWebSession().accountId).toBe(22);d.resolve();await p;off();});
  it('safe public failure mapping never echoes raw internal strings',()=>{expect(failureKind({data:{code:'CONFLICT'}})).toBe('conflict');expect(recoveryMessage(failureKind(new Error('SQL stack 版本')), 'refresh')).toBe('更新暫時未完成，已保留目前內容。請重新整理。');});
});
describe('W0 image same-file contract',()=>{
  const source='https://res.cloudinary.com/fixture/image/upload/v123/path/photo.jpg';
  it('confirmed allowlist tiers preserve identity and same-file fallback',()=>{const thumb=imageDelivery(source,'thumb',['fixture']);expect(thumb.sourceUrl).toBe(source);expect(thumb.deliveryUrl).toContain('c_limit,w_256,h_256/v123/path/photo.jpg');expect(imageDeliveryFallback(thumb,thumb.deliveryUrl)).toBe(source);expect(imageDeliveryFallback(thumb,source)).toBeNull();expect(imageDelivery(source,'large',['fixture']).deliveryUrl).toContain('w_1600');expect(imageDelivery(source,'original',['fixture']).deliveryUrl).toBe(source);});
  it('unknown signed query transformed unversioned external URL remains untouched',()=>{for(const url of [source+'?signature=abc',source.replace('v123','s--abc--/v123'),source.replace('v123/',''),source.replace('v123','c_fill,w_400/v123'),'https://example.invalid/photo.jpg'])expect(imageDelivery(url,'thumb',['fixture']).deliveryUrl).toBe(url);expect(imageDelivery(source,'thumb').derived).toBe(false);});
});
describe('W0 support safe text contracts',()=>{
  const draft:SupportDraft={issueType:'package',description:'按下後無法載入資料',includeReference:true,reference:{kind:'tracking',value:'000123456'},includeScreenSummary:true,screenLabel:'我的包裹'};
  it('real customer text and leading zero only; no implicit DTO or IDs',()=>{expect(formatSupportSummary({...draft,secret:'do not print'} as any)).toBe('小跑豬客服問題摘要\n問題類型：包裹資料／補件\n畫面：我的包裹\n問題描述：按下後無法載入資料\n物流編號：000123456');expect(formatSupportSummary({...draft,includeReference:false})).not.toContain('000123456');});
  it('sensitive URLs phones email stack password config are blocked',()=>{for(const description of ['https://fixture.invalid/proof.jpg','0912-345-678','a@example.com','密碼123','驗證碼456','Error: at secret (/path:12)','版本 V402','內部備註'])expect(validateSupportDraft({...draft,description}).ok).toBe(false);expect(validateSupportDraft({...draft,description:'字'.repeat(301)}).ok).toBe(false);});
  it('routing excludes query hash and sensitive screens do not disclose path',()=>{expect(supportScreenLabel('/dashboard/packages?secret=token#hidden')).toBe('我的包裹');expect(supportScreenLabel('/reset-password?token=hidden')).toBe('畫面操作');expect(formatSupportSummary({...draft,screenLabel:'未知伺服器'})).toContain('畫面：畫面操作');});
});

describe('W0 strengthened generation and strict evidence regression', () => {
  it('actual key schema rejects punctuation and oversized claim request keys without dispatch', () => {
    for (const input of [{kind:'package_create',key:'bad key with spaces'}, {kind:'package_create',key:'unsafe/key-123'}, {kind:'package_claim_info',key:'a'.repeat(65),packageId:1}]) expect(() => createOperationController(input as any, getWebSession())).toThrow();
  });
  it('lookup frozen at attempt creation and strips unrelated fields', async () => {
    const input:any={kind:'package_create',key:'original-key-123',payload:'must-not-send'};
    const c=createOperationController(input,getWebSession()); input.key='new-key-456'; c.dispatch(); c.fail();
    const read=vi.fn().mockResolvedValue({state:'unconfirmed'}); await c.confirm(read);
    expect(read).toHaveBeenCalledWith({kind:'package_create',key:'original-key-123'});
  });
  it('success cannot occur before dispatch; wrong claim target does not confirm', async () => {
    const c=createOperationController({kind:'package_claim_info',key:'claim-key-123',packageId:8},getWebSession());
    c.success(true);expect(c.state).toBe('not_sent');c.dispatch();c.fail();await c.confirm(async()=>({state:'confirmed',resourceIds:[9]}));expect(c.state).toBe('unknown');
  });
  it('completed read ticket cannot be reused to wipe data or accept a second reply', () => {
    const c=createRecoverableRead<number[]>(getWebSession(),'notifications:unread');const ticket=c.begin()!;
    expect(c.accept(ticket,[1])).toBe(true);expect(c.snapshot.hasConfirmedData).toBe(true);expect(c.snapshot.lastFetchedAt).toBeNull();
    expect(c.reject(ticket,{status:403})).toBe(false);expect(c.accept(ticket,[2],'2026-11-17T16:00:00Z')).toBe(false);expect(c.snapshot.value).toEqual([1]);
  });
  it('invalidated read/controller cannot restart or receive late state', async () => {
    const c=createRecoverableRead(getWebSession(),'packages:all');const t=c.begin()!;c.invalidate();expect(c.accept(t,['late'])).toBe(false);expect(c.begin()).toBeNull();
    const op=createOperationController({kind:'shipment_create',key:'create-key-123'},getWebSession());op.dispatch();op.fail();op.invalidate();const read=vi.fn();expect(await op.confirm(read)).toBeNull();expect(read).not.toHaveBeenCalled();
  });
  it('transport preserves URL, body, signal, headers, response and original rejection', async () => {
    const response=new Response('{}');const fetch=vi.fn().mockResolvedValue(response);vi.stubGlobal('fetch',fetch);const signal=new AbortController().signal;
    const init={method:'POST',body:'same-operation-key',signal,headers:{'x-fixture':'own'}};expect(await feedbackFetch('/api/trpc/packages.create',init)).toBe(response);
    expect(fetch).toHaveBeenCalledWith('/api/trpc/packages.create',{...init,credentials:'include',cache:'no-store'});
  });
  it('adapter does not swallow formal conflict/unknown lookup errors or leak payload', async () => {
    const error={data:{code:'SERVICE_UNAVAILABLE'},message:'raw-private'};const query=vi.fn().mockRejectedValue(error);
    await expect(readOperationResult({operationResults:{get:{query}}} as any,{kind:'package_create',key:'original-key-123',payload:'secret'} as any)).rejects.toBe(error);
    expect(query).toHaveBeenCalledWith({kind:'package_create',key:'original-key-123'});
  });
  it('late transport failure from A cannot set B unavailable and reset clears old connection hint', async () => {
    const d=deferred<Response>();vi.stubGlobal('fetch',vi.fn(()=>d.promise));const p=feedbackFetch('/api/trpc/list');await resetWebSession(22);d.reject(new TypeError('offline'));await expect(p).rejects.toBeInstanceOf(TypeError);expect(getConnectivity()).toBe('unknown');
    setConnectivity('unavailable');await resetWebSession(33);expect(getConnectivity()).toBe('unknown');
  });
});
