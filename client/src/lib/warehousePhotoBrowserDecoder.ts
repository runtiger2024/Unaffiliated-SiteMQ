type Metadata = { mime: string; width: number; height: number; orientation: number };
/** Remove image orientation carriers so even old browsers decode stored pixels, never auto+manual twice. */
export function stripPhotoOrientation(bytes: Uint8Array, mime: string): Uint8Array {
  if (mime !== "image/jpeg") {
    // PNG/WebP EXIF is not interpreted by our metadata inspector. Strip it to keep orientation neutral.
    if (mime === "image/png") {
      const parts: Uint8Array[] = [bytes.subarray(0, 8)];
      for (let at = 8; at + 12 <= bytes.length;) {
        const length = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0);
        const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7]);
        if (type !== "eXIf") parts.push(bytes.subarray(at, at + length + 12));
        at += length + 12;
      }
      return join(parts);
    }
    if (mime === "image/webp") {
      const parts: Uint8Array[] = [bytes.slice(0, 12)];
      for (let at = 12; at + 8 <= bytes.length;) {
        const length = new DataView(bytes.buffer, bytes.byteOffset + at + 4, 4).getUint32(0, true), end = at + 8 + length + (length & 1);
        if (end > bytes.length) throw new Error("Invalid WebP chunk");
        const type = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
        if (type !== "EXIF") {
          const chunk = bytes.slice(at, end);
          if (type === "VP8X") chunk[8] &= ~8;
          parts.push(chunk);
        }
        at = end;
      }
      const out = join(parts); new DataView(out.buffer).setUint32(4, out.length - 8, true); return out;
    }
    return bytes;
  }
  const parts: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length) {
    const start = at;
    if (bytes[at++] !== 255) throw new Error("Invalid JPEG segment");
    while (bytes[at] === 255) at++;
    const marker = bytes[at++];
    if (marker === 0xda || marker === 0xd9) { parts.push(bytes.subarray(start)); return join(parts); }
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) { parts.push(bytes.subarray(start, at)); continue; }
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length > bytes.length) throw new Error("Invalid JPEG segment");
    // APP1 may contain EXIF or XMP orientation; remove both (no pixels changed).
    if (marker !== 0xe1) parts.push(bytes.subarray(start, at + length));
    at += length;
  }
  throw new Error("Incomplete JPEG");
}
function join(parts: Uint8Array[]): Uint8Array { const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; }
export const EXIF_TRANSFORMS: ReadonlyArray<readonly number[]> = [
  [], [1,0,0,1,0,0], [-1,0,0,1,1,0], [-1,0,0,-1,1,1], [1,0,0,-1,0,1],
  [0,1,1,0,0,0], [0,1,-1,0,1,0], [0,-1,-1,0,1,1], [0,-1,1,0,0,1],
];
/** Caller owns the resulting canvas and must zero it after reading. Object URLs are always revoked. */
export async function photoCanvas(bytes: Uint8Array, metadata: Metadata): Promise<HTMLCanvasElement> {
  const blob = new Blob([stripPhotoOrientation(bytes, metadata.mime) as BlobPart], { type: metadata.mime });
  let source: ImageBitmap | HTMLImageElement | undefined, url: string | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (typeof createImageBitmap === "function") {
      try { source = await createImageBitmap(blob, { imageOrientation: "none" }); }
      catch { /* Some WebViews expose the method but reject JPEG/options; use the same safe blob. */ }
    }
    if (!source) {
      if (typeof Image !== "function" || typeof document === "undefined" || typeof URL.createObjectURL !== "function") throw new Error("此瀏覽器不支援本機圖片畫布，請手動輸入單號。");
      url = URL.createObjectURL(blob);
      const image = new Image();
      source = image;
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { image.onload = image.onerror = null; reject(new Error("圖片解碼逾時，請轉成 PNG 或手動輸入。")); }, 15_000);
        image.onload = () => { clearTimeout(timer); image.onload = image.onerror = null; resolve(); };
        image.onerror = () => { clearTimeout(timer); image.onload = image.onerror = null; reject(new Error("瀏覽器無法讀取此圖片，請轉成 PNG／JPG 或手動輸入。")); };
        image.src = url!;
      });
    }
    const width = "naturalWidth" in source ? source.naturalWidth : source.width;
    const height = "naturalHeight" in source ? source.naturalHeight : source.height;
    if (width !== metadata.width || height !== metadata.height) throw new Error("圖片解碼尺寸不符，請轉成 PNG 再選取。");
    canvas = document.createElement("canvas");
    const swapped = metadata.orientation >= 5;
    canvas.width = swapped ? height : width; canvas.height = swapped ? width : height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("無法建立本機解碼畫布，請手動輸入單號。");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const [a,b,c,d,tx,ty] = EXIF_TRANSFORMS[metadata.orientation];
    ctx.setTransform(a,b,c,d,tx * canvas.width,ty * canvas.height);
    ctx.drawImage(source, 0, 0); ctx.setTransform(1,0,0,1,0,0);
    return canvas;
  } catch (error) { if (canvas) { canvas.width = canvas.height = 0; } throw error; }
  finally {
    if (source && "close" in source) source.close();
    else if (source && "src" in source) { source.onload = source.onerror = null; source.src = ""; }
    if (url) URL.revokeObjectURL(url);
  }
}
