import { afterEach, describe, expect, it, vi } from "vitest";
import { BarcodeFormat, DataMatrixWriter } from "@zxing/library";
import { decodeNativePhotoRaster, decodePhotoRaster, rotateRaster, type ScanRaster } from "../client/src/lib/warehousePhotoScan";

// Evaluation rasters: independently specified symbol widths, not decoder result mocks.
const code128: Record<number, number[]> = {
  12: [1,1,2,2,3,2], 34:[1,3,1,1,2,3], 56:[3,3,1,1,2,1], 78:[2,4,1,1,1,2],
  90:[2,1,4,1,2,1], 105:[2,1,1,2,3,2], 106:[2,3,3,1,1,1,2], 54:[3,1,1,1,2,3],
};
const itf = ["nnwwn", "wnnnw", "nwnnw", "wwnnn", "nnwnw", "wnwnn", "nwwnn", "nnnww", "wnnwn", "nwnwn"];
function blank(width: number, height: number): ScanRaster { const data = new Uint8ClampedArray(width * height * 4); data.fill(255); return { width, height, data }; }
function bars(format: "CODE_128" | "ITF", module = 3, text = "123456789012"): ScanRaster {
  let widths: number[];
  if (format === "CODE_128") {
    // Code C: 105 + 12,34,56,78,90,12; checksum = 54 modulo 103.
    widths = [105,12,34,56,78,90,12,54,106].flatMap(n => code128[n]);
  } else {
    widths = [1,1,1,1];
    for (let at = 0; at < text.length; at += 2) for (let i = 0; i < 5; i++) widths.push(itf[+text[at]][i] === "w" ? 3 : 1, itf[+text[at+1]][i] === "w" ? 3 : 1);
    widths.push(3,1,1);
  }
  const out = blank((widths.reduce((a,b) => a+b,0) + 40) * module, 100);
  let x = 20 * module;
  widths.forEach((n, i) => { if (i % 2 === 0) for (let y = 10; y < 90; y++) for (let xx = x; xx < x+n*module; xx++) out.data.fill(0, (y*out.width+xx)*4, (y*out.width+xx)*4+3); x += n*module; });
  return out;
}
function paste(dst: ScanRaster, src: ScanRaster, x: number, y: number) { for (let row=0;row<src.height;row++) dst.data.set(src.data.subarray(row*src.width*4,(row+1)*src.width*4),((y+row)*dst.width+x)*4); }
function turn(src: ScanRaster, angle: number): ScanRaster {
  const a=angle*Math.PI/180, c=Math.cos(a), s=Math.sin(a), out=blank(Math.ceil(Math.abs(c)*src.width+Math.abs(s)*src.height)+40, Math.ceil(Math.abs(s)*src.width+Math.abs(c)*src.height)+40);
  for(let y=0;y<out.height;y++) for(let x=0;x<out.width;x++) { const dx=x-out.width/2,dy=y-out.height/2,sx=Math.round(c*dx+s*dy+src.width/2),sy=Math.round(-s*dx+c*dy+src.height/2); if(sx>=0&&sy>=0&&sx<src.width&&sy<src.height) out.data.set(src.data.subarray((sy*src.width+sx)*4,(sy*src.width+sx)*4+4),(y*out.width+x)*4); }
  return out;
}
const ids = (r: ScanRaster) => decodePhotoRaster(r).candidates.map(c=>c.trackingNo);
function codabar(text = "A123456789012B"): ScanRaster {
  const alphabet = "0123456789-$:/.+ABCD";
  const patterns = ["nnnnnww","nnnnwwn","nnnwnnw","wwnnnnn","nnwnnwn","wnnnnwn","nwnnnnw","nwnnwnn","nwwnnnn","wnnwnnn","nnnwwnn","nnwwnnn","wnnnwnw","wnwnnnw","wnwnwnn","nnwwwww","nnwwnwn","nwnwnnw","nnnwnww","nnnwwwn"];
  const widths = [...text].flatMap((char,i) => [...patterns[alphabet.indexOf(char)]].map(c=>c==="w"?3:1).concat(i===text.length-1?[]:[1]));
  const out=blank(widths.reduce((a,b)=>a+b,0)*3+120,100);let x=60;
  widths.forEach((n,i)=>{if(i%2===0)for(let y=10;y<90;y++)for(let xx=x;xx<x+n*3;xx++)out.data.fill(0,(y*out.width+xx)*4,(y*out.width+xx)*4+3);x+=n*3;});return out;
}
afterEach(() => vi.unstubAllGlobals());
describe("1209 decoder actual installed JS regression", () => {
  it("independent Code128 widths and checksum decode", () => expect(ids(bars("CODE_128"))).toContain("123456789012"));
  it("ITF logistics barcode decodes instead of empty candidates", () => expect(decodePhotoRaster(bars("ITF")).candidates).toContainEqual({ trackingNo:"123456789012",format:"ITF",source:"photo" }));
  it.each([15,-15,30,-30,45,90,180])("really decodes Code128 at %s degrees", a => expect(ids(a===90?rotateRaster(bars("CODE_128")):turn(bars("CODE_128"),a))).toContain("123456789012"));
  it("finds multiple stacked codes of different symbologies", () => { const out=blank(700,800); paste(out,bars("CODE_128"),30,40); paste(out,bars("ITF",3,"987654321098"),30,600); expect(decodePhotoRaster(out).candidates.map(c=>c.trackingNo)).toEqual(expect.arrayContaining(["123456789012", "987654321098"])); });
  it("DataMatrix uses the installed reader", () => { const m=new DataMatrixWriter().encode("DM123456789012",BarcodeFormat.DATA_MATRIX,196,196), out=blank(236,236); for(let y=0;y<m.getHeight();y++)for(let x=0;x<m.getWidth();x++)if(m.get(x,y)) out.data.fill(0,((y+20)*out.width+x+20)*4,((y+20)*out.width+x+20)*4+3); expect(decodePhotoRaster(out).candidates).toContainEqual({trackingNo:"DM123456789012",format:"DATA_MATRIX",source:"photo"}); });
  it("Codabar payload strips only validated A-D start/stop sentinels",()=>expect(decodePhotoRaster(codabar()).candidates).toContainEqual({trackingNo:"123456789012",format:"CODABAR",source:"photo"}));
  it("Codabar punctuation is not promoted to a tracking candidate",()=>expect(ids(codabar("A123456/789012B"))).toEqual([]));
  it("short checksum-free ITF is not promoted to a logistics candidate",()=>expect(ids(bars("ITF",3,"123456"))).toEqual([]));
  it("ITF must agree on more than one physical line",()=>{const src=bars("ITF");for(let y=0;y<src.height;y++)if(y!==50)src.data.fill(255,y*src.width*4,(y+1)*src.width*4);expect(ids(src)).toEqual([]);});
  it("finds side-by-side actual codes without erasing the neighbour",()=>{const out=blank(1500,160);paste(out,bars("CODE_128"),10,20);paste(out,bars("ITF",3,"987654321098"),800,20);expect(ids(out).sort()).toEqual(["123456789012","987654321098"]);});
  it("bounds original-resolution inputs before work",()=>expect(()=>decodeNativePhotoRaster({width:6000,height:4001,data:new Uint8ClampedArray()})).toThrow("像素"));
});

export { bars, blank, paste, turn };
