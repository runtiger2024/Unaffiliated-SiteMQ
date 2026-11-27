import { v2 as cloudinary } from 'cloudinary';
import { createPrivateCloudinaryCredentialGetter } from './privateCloudinaryAdapter';
import { createHash } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import type { PrivateObjectAdapter } from './privateVerificationObjects';
/** Original Cloudinary account/credentials, image API. No new bucket, policy registry or global config mutation.
 * Warehouse pictures are authenticated delivery; this does NOT certify financial/PII private-provider readiness. */
export function createWarehouseCloudinaryObjects(deps: {
 credentials?: ReturnType<typeof createPrivateCloudinaryCredentialGetter>;
 sdk?: {upload:(source:string,options:any)=>Promise<any>;resource:(key:string,options:any)=>Promise<any>;download:(key:string,format:string,options:any)=>string};
 request?:typeof fetch;
} = {}): PrivateObjectAdapter {
 let credentials: {cloudName:string;apiKey:string;apiSecret:string}|null=null;
 const getter=deps.credentials??createPrivateCloudinaryCredentialGetter(process.env,async key=>{const {getSettingByKey}=await import('../db');return getSettingByKey(key);});
 const isolate=()=>{const c=cloudinary.config();if(c.oauth_token||c.api_proxy)throw new TRPCError({code:'PRECONDITION_FAILED',message:'倉庫照片SDK授權來源不一致'});};
 const sdk=deps.sdk??{upload:(s,o)=>{if(process.env.NODE_ENV==='test')throw Error('TEST_REAL_CLOUDINARY_FORBIDDEN');isolate();return cloudinary.uploader.upload(s,o);},resource:(k,o)=>{if(process.env.NODE_ENV==='test')throw Error('TEST_REAL_CLOUDINARY_FORBIDDEN');isolate();return cloudinary.api.resource(k,o);},download:(k,f,o)=>{isolate();return cloudinary.utils.private_download_url(k,f,o);}};
 const deny=(text:string):never=>{throw new TRPCError({code:'PRECONDITION_FAILED',message:text});};
 const opts=()=>{if(!credentials)deny('倉庫照片Cloudinary帳號未配置');return {cloud_name:credentials!.cloudName,api_key:credentials!.apiKey,api_secret:credentials!.apiSecret,resource_type:'image',type:'authenticated'};};
 const keyOk=(key:string)=>{if(!/^private-verification\/warehouse\/[1-9]\d*\/[1-9]\d*\/[A-Za-z0-9_-]{16,128}$/.test(key))deny('倉庫照片來源路徑不符');};
 const check=(r:any,key:string,m:Record<string,string>)=>{if(r?.public_id!==key||r?.type!=='authenticated'||r?.resource_type!=='image'||!r?.version||!r?.asset_id||Object.entries(m).some(([k,v])=>r?.context?.custom?.[k]!==v))deny('Cloudinary照片原物件／metadata未確認');};
 return {providerName:'original-cloudinary-warehouse-authenticated-image',configurationReadiness:()=>[],readiness:()=>credentials?[]:['WAREHOUSE_CLOUDINARY_CREDENTIALS_NOT_CONFIRMED'],
 async assertPrivate(){credentials=null;const c=await getter();if(!c?.cloudName||!c.apiKey||!c.apiSecret)deny('原Cloudinary倉庫照片帳號未配置');credentials=c;},
 async put(key,bytes,metadata){keyOk(key);const p=Buffer.from(bytes);const mime=p[0]===0xff?'image/jpeg':p.subarray(0,4).toString()==='RIFF'?'image/webp':'image/png';const r=await sdk.upload(`data:${mime};base64,${p.toString('base64')}`,{...opts(),public_id:key,overwrite:false,unique_filename:false,backup:false,context:metadata});check(r,key,metadata);const resource=await sdk.resource(key,opts());check(resource,key,metadata);},
 async get(key,metadata){keyOk(key);const r=await sdk.resource(key,opts());check(r,key,metadata);if(!/^(png|jpg|jpeg|webp)$/.test(r.format))deny('原照片格式未知');const url=sdk.download(key,r.format,{...opts(),expires_at:Math.floor(Date.now()/1000)+60});const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='api.cloudinary.com')deny('照片簽名下載來源不符');const response=await (deps.request??fetch)(url,{redirect:'error',signal:AbortSignal.timeout(15000)});if(!response.ok)deny('原照片讀取未確認');const length=Number(response.headers.get("content-length"));if(Number.isFinite(length)&&length>5*1024*1024)deny("原照片過大");if(!response.body)deny("照片回應無內容");const chunks:Uint8Array[]=[];let size=0;for await(const chunk of response.body as any){size+=chunk.length;if(size>5*1024*1024)deny("原照片過大");chunks.push(chunk);}const bytes=Buffer.concat(chunks);if(bytes.length>5*1024*1024||createHash('sha256').update(bytes).digest('hex')!==metadata.sha256)deny('原照片大小／完整性不符');return bytes;},
 async delete(){deny('本倉庫流程不自動刪除照片；UNKNOWN保留原intent供受控查證');}
 };
}
