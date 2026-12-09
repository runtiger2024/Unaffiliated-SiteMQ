import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { BarcodeFormat, DataMatrixWriter } from "@zxing/library";
import { describe, expect, it } from "vitest";
const root="/home/ubuntu/reports/warehouse-intake-20261209-1255";
const require=createRequire(root+"/web/package.json");
const module={exports:{} as any};
const before=readFileSync(root+"/tests/decoder1209/warehousePhotoScan.before.ts","utf8");
runInNewContext(ts.transpileModule(before,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,{module,exports:module.exports,require,Uint8ClampedArray,Uint8Array,Map,Set,Error,console});
const old=module.exports;
// Independent known-valid Code128 C symbol and ITF, with genuine ZXing results in post-fix suite.
function barcode(itf=false,text="123456789012") {
  const patterns=[[2,1,1,2,3,2],[1,1,2,2,3,2],[1,3,1,1,2,3],[3,3,1,1,2,1],[2,4,1,1,1,2],[2,1,4,1,2,1],[1,1,2,2,3,2],[3,1,1,1,2,3],[2,3,3,1,1,1,2]];
  const digits=["nnwwn","wnnnw","nwnnw","wwnnn","nnwnw","wnwnn","nwwnn","nnnww","wnnwn","nwnwn"];
  const widths=itf?[1,1,1,1]:patterns.flat();
  if(itf){for(let at=0;at<text.length;at+=2)for(let i=0;i<5;i++)widths.push(digits[+text[at]][i]==="w"?3:1,digits[+text[at+1]][i]==="w"?3:1);widths.push(3,1,1);}
  const width=(widths.reduce((a,b)=>a+b,0)+40)*3,height=100,data=new Uint8ClampedArray(width*height*4);data.fill(255);let x=60;
  widths.forEach((n,i)=>{if(i%2===0)for(let y=10;y<90;y++)for(let xx=x;xx<x+n*3;xx++)data.fill(0,(y*width+xx)*4,(y*width+xx)*4+3);x+=n*3;});return{width,height,data};
}
describe("1209 immutable pre-fix source failure receipts (expected defects)",()=>{
  it("baseline valid Code128 succeeds; ITF produces empty candidates",()=>{expect(old.decodePhotoRaster(barcode()).candidates[0].trackingNo).toBe("123456789012");expect(old.decodePhotoRaster(barcode(true)).candidates).toEqual([]);});
  it("baseline only selects first code from mixed stacked labels",()=>{const width=700,height=800,data=new Uint8ClampedArray(width*height*4);data.fill(255);for(const[src,y]of[[barcode(),40],[barcode(true,"987654321098"),600]] as const)for(let row=0;row<src.height;row++)data.set(src.data.subarray(row*src.width*4,(row+1)*src.width*4),((y+row)*width+30)*4);expect(old.decodePhotoRaster({width,height,data}).candidates.map((c:any)=>c.trackingNo)).toEqual(["123456789012"]);});
  it("baseline valid integer-module DataMatrix returns empty candidates",()=>{const m=new DataMatrixWriter().encode("DM123456789012",BarcodeFormat.DATA_MATRIX,196,196),width=236,height=236,data=new Uint8ClampedArray(width*height*4);data.fill(255);for(let y=0;y<m.getHeight();y++)for(let x=0;x<m.getWidth();x++)if(m.get(x,y))data.fill(0,((y+20)*width+x+20)*4,((y+20)*width+x+20)*4+3);expect(old.decodePhotoRaster({width,height,data}).candidates).toEqual([]);});
  it("baseline missing createImageBitmap refuses a genuine PNG before HTMLImageElement",async()=>{const bytes=readFileSync("/home/ubuntu/reports/app-complete-20261125-1810/tests/scan06/qr.png");await expect(old.scanLocalPhoto({size:bytes.length,type:"image/png",name:"qr.png",arrayBuffer:async()=>Uint8Array.from(bytes).buffer})).rejects.toThrow("此瀏覽器不支援方向安全");});
});
