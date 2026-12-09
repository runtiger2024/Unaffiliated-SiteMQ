import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeNativePhotoRaster, decodePhotoRaster, inspectPhoto, scanLocalPhoto, type ScanRaster } from "../client/src/lib/warehousePhotoScan";
import { stripPhotoOrientation } from "../client/src/lib/warehousePhotoBrowserDecoder";
const codec = "/home/ubuntu/reports/warehouse-intake-20261209-1255/tests/decoder1209/raster-codec.py";
const oldFixtures = "/home/ubuntu/reports/app-complete-20261125-1810/tests/scan06/";
function runCodec(mode: string, data = new Uint8Array(), args: number[] = []): Buffer {
  const result = spawnSync("/usr/bin/python3", [codec, mode, ...args.map(String)], { input: data, maxBuffer: 160_000_000, env: { HOME: "/home/ubuntu", PATH: "/usr/bin:/bin" } });
  if (result.status !== 0) throw new Error(result.stderr.toString()); return result.stdout;
}
function pixels(bytes: Uint8Array): ScanRaster { const raw=runCodec("decode",bytes); return {width:raw.readUInt32BE(0),height:raw.readUInt32BE(4),data:new Uint8ClampedArray(raw.subarray(8))}; }
function fixture(name: string): ScanRaster { return { ...JSON.parse(readFileSync(oldFixtures+name+".json","utf8")),data:new Uint8ClampedArray(readFileSync(oldFixtures+name+".rgba")) }; }
function file(bytes: Uint8Array, mime="image/jpeg"): File { return {size:bytes.length,name:mime==="image/jpeg"?"synthetic.jpg":"synthetic.png",type:mime,arrayBuffer:async()=>Uint8Array.from(bytes).buffer} as File; }
function synthetic128(module=1): ScanRaster {
  const patterns=[[2,1,1,2,3,2],[1,1,2,2,3,2],[1,3,1,1,2,3],[3,3,1,1,2,1],[2,4,1,1,1,2],[2,1,4,1,2,1],[1,1,2,2,3,2],[3,1,1,1,2,3],[2,3,3,1,1,1,2]];
  const widths=patterns.flat(),width=(widths.reduce((a,b)=>a+b,0)+40)*module,height=160,data=new Uint8ClampedArray(width*height*4);data.fill(255);let x=20*module;
  widths.forEach((n,i)=>{if(i%2===0)for(let y=20;y<140;y++)for(let xx=x;xx<x+n*module;xx++) data.fill(0,(y*width+xx)*4,(y*width+xx)*4+3);x+=n*module;});return{width,height,data};
}
function installRasterDOM(bitmap: "missing"|"reject"|"works") {
  const blobs=new Map<string,Blob>(),revoked:string[]=[],draws:any[]=[],canvases:any[]=[];let next=0;
  class RasterImage {
    naturalWidth=0;naturalHeight=0; width=0;height=0; raster!:ScanRaster;
    onload:(()=>void)|null=null;onerror:(()=>void)|null=null;value="";
    set src(value:string){this.value=value;if(!value)return; const blob=blobs.get(value); if(!blob)throw Error("NETWORK_URL_FORBIDDEN"); void blob.arrayBuffer().then(b=>{try{this.raster=pixels(new Uint8Array(b));this.naturalWidth=this.width=this.raster.width;this.naturalHeight=this.height=this.raster.height;this.onload?.();}catch{this.onerror?.();}});}
    get src(){return this.value;}
  }
  class RasterCanvas {
    width=0;height=0; raster!:ScanRaster; transform=[1,0,0,1,0,0];
    context={fillStyle:"",fillRect:()=>{},setTransform:(...values:number[])=>{this.transform=values;},
      drawImage:(source:any,...args:number[])=>{draws.push({transform:[...this.transform],args});const src=source.raster, data=new Uint8ClampedArray(this.width*this.height*4);data.fill(255);const[a,b,c,d,e,f]=this.transform,det=a*d-b*c;
        for(let y=0;y<this.height;y++)for(let x=0;x<this.width;x++){const dx=x+.5-e,dy=y+.5-f,sx=Math.floor((d*dx-c*dy)/det),sy=Math.floor((-b*dx+a*dy)/det);if(sx>=0&&sy>=0&&sx<src.width&&sy<src.height)data.set(src.data.subarray((sy*src.width+sx)*4,(sy*src.width+sx)*4+4),(y*this.width+x)*4);}this.raster={width:this.width,height:this.height,data};},
      getImageData:()=>this.raster};
    getContext(){return this.context;}
  }
  vi.stubGlobal("Image",RasterImage);vi.stubGlobal("document",{createElement:(tag:string)=>{if(tag!=="canvas")throw Error("UNEXPECTED_ELEMENT");const c=new RasterCanvas();canvases.push(c);return c;}});
  vi.stubGlobal("URL",{createObjectURL:(blob:Blob)=>{const id="blob:local-evaluation-"+next++;blobs.set(id,blob);return id;},revokeObjectURL:(id:string)=>{revoked.push(id);blobs.delete(id);}});
  const close=vi.fn();const bitmapAPI=vi.fn(async(blob:Blob,options:any)=>{if(bitmap==="reject")throw Error("WebView options rejected");expect(options).toEqual({imageOrientation:"none"});const r=pixels(new Uint8Array(await blob.arrayBuffer()));return{raster:r,width:r.width,height:r.height,close};});
  vi.stubGlobal("createImageBitmap",bitmap==="missing"?undefined:bitmapAPI);
  vi.stubGlobal("fetch",()=>{throw Error("NETWORK_FORBIDDEN");});vi.stubGlobal("open",()=>{throw Error("URL_OPEN_FORBIDDEN");});
  return{revoked,draws,canvases,bitmapAPI,close,blobs};
}
afterEach(()=>vi.unstubAllGlobals());
describe("1209 direction-safe local pipeline with genuine JPEG pixels and real decoders",()=>{
  it.each([1,2,3,4,5,6,7,8])("HTMLImageElement fallback applies EXIF %s exactly once",async orientation=>{
    const src=synthetic128(3),encoded=runCodec("encode",src.data,[src.width,src.height,orientation]);expect(inspectPhoto(encoded)).toMatchObject({orientation,width:src.width,height:src.height});
    const neutral=stripPhotoOrientation(encoded,"image/jpeg");expect(inspectPhoto(neutral).orientation).toBe(1);expect(pixels(neutral)).toMatchObject({width:src.width,height:src.height});
    const h=installRasterDOM("missing"),out=await scanLocalPhoto(file(encoded));expect(out.candidates).toContainEqual({trackingNo:"123456789012",format:"CODE_128",source:"photo"});
    const expected=pixels(encoded),actual=h.canvases[0].raster;
    expect({width:actual.width,height:actual.height}).toEqual({width:expected.width,height:expected.height});
    expect(Buffer.from(actual.data).equals(Buffer.from(expected.data))).toBe(true);
    expect(h.draws).toHaveLength(1);expect(h.draws[0].args).toEqual([0,0]);expect(h.revoked).toHaveLength(1);expect(h.blobs.size).toBe(0);expect(h.canvases.every(c=>c.width===0&&c.height===0)).toBe(true);
  });
  it.each(["works","reject"] as const)("createImageBitmap %s keeps the same single orientation path",async mode=>{const src=synthetic128(3),encoded=runCodec("encode",src.data,[src.width,src.height,6]),h=installRasterDOM(mode);expect((await scanLocalPhoto(file(encoded))).candidates[0]?.trackingNo).toBe("123456789012");expect(h.bitmapAPI).toHaveBeenCalledTimes(1);expect(mode==="works"?h.close.mock.calls.length:h.revoked.length).toBe(1);});
  it("later XMP APP1 does not overwrite genuine EXIF orientation",async()=>{
    const src=synthetic128(3),encoded=runCodec("encode",src.data,[src.width,src.height,6]);
    const payload=Buffer.from("http://ns.adobe.com/xap/1.0/\0<rdf/>");const app1=Buffer.alloc(payload.length+4);app1[0]=255;app1[1]=225;app1.writeUInt16BE(payload.length+2,2);payload.copy(app1,4);
    let at=2;while(at+4<encoded.length){if(encoded[at+1]===225){at+=2+encoded.readUInt16BE(at+2);break;}at+=2+encoded.readUInt16BE(at+2);}
    const withXmp=Buffer.concat([encoded.subarray(0,at),app1,encoded.subarray(at)]);expect(inspectPhoto(withXmp).orientation).toBe(6);
    const h=installRasterDOM("missing"),out=await scanLocalPhoto(file(withXmp));expect(out.candidates[0]?.trackingNo).toBe("123456789012");expect(Buffer.from(h.canvases[0].raster.data).equals(Buffer.from(pixels(withXmp).data))).toBe(true);
  });
  it("high-resolution one-pixel Code128 bars survive native scan but not 1600px bilinear shrinking",()=>{
    const src=synthetic128(),width=6000,height=1000,data=new Uint8ClampedArray(width*height*4);data.fill(255);for(let row=0;row<src.height;row++)data.set(src.data.subarray(row*src.width*4,(row+1)*src.width*4),((400+row)*width+2900)*4);
    const raw=runCodec("resize",data,[width,height,1600]),small={width:raw.readUInt32BE(0),height:raw.readUInt32BE(4),data:new Uint8ClampedArray(raw.subarray(8))};
    expect(decodePhotoRaster(small).candidates).toEqual([]);expect(decodeNativePhotoRaster({width,height,data}).candidates).toContainEqual({trackingNo:"123456789012",format:"CODE_128",source:"photo"});
  });
  it("printed tracking text without any barcode is never guessed",async()=>{const png=runCodec("print"),h=installRasterDOM("missing");const out=await scanLocalPhoto(file(png,"image/png"));expect(out.candidates).toEqual([]);expect(out.rejectedCodes).toBe(0);expect(h.revoked).toHaveLength(1);});
  it("oversized image fails before any browser bitmap or object URL",async()=>{const h=installRasterDOM("works");await expect(scanLocalPhoto({size:10*1024*1024+1} as File)).rejects.toThrow("10 MB");expect(h.bitmapAPI).not.toHaveBeenCalled();expect(h.revoked).toHaveLength(0);});
});
