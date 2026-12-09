import jsQR from "jsqr";
import { BarcodeFormat, BinaryBitmap, ChecksumException, DecodeHintType, FormatException, HybridBinarizer, MultiFormatReader, NotFoundException, RGBLuminanceSource } from "@zxing/library";
import { decodeLinearPhoto } from "./warehousePhotoLinearDecoder";
import { photoCanvas } from "./warehousePhotoBrowserDecoder";

/** Local-only: never uploads, opens QR URLs, or writes package state. */
export const PHOTO_SCAN_LIMITS = Object.freeze({ bytes: 10 * 1024 * 1024, pixels: 24_000_000, edge: 12_000, decodeEdge: 1600, codes: 12 });
export type ScanRaster = { width: number; height: number; data: Uint8ClampedArray };
export type PhotoMetadata = { mime: "image/png" | "image/jpeg" | "image/webp"; width: number; height: number; orientation: number; bytes: number };
export type PhotoCode = { trackingNo: string; format: string; source: "photo" };
export type PhotoScanResult = { metadata: PhotoMetadata; candidates: PhotoCode[]; rejectedCodes: number };
export class PhotoScanError extends Error {}
const invalid = () => { throw new PhotoScanError("圖片內容無效或已損毀，請重新選圖或手動輸入單號。"); };
const ascii = (b: Uint8Array, at: number, count: number) => Array.from(b.subarray(at, at + count), value => String.fromCharCode(value)).join("");
const uint = (b: Uint8Array, at: number, size: number, little = false): number => {
  if (at < 0 || at + size > b.length) return invalid();
  let n = 0;
  for (let i = 0; i < size; i++) n = n * 256 + b[at + (little ? size - 1 - i : i)];
  return n;
};
export function assertPhotoDimensions(width: number, height: number) {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) invalid();
  if (width > PHOTO_SCAN_LIMITS.edge || height > PHOTO_SCAN_LIMITS.edge || width * height > PHOTO_SCAN_LIMITS.pixels)
    throw new PhotoScanError("圖片超過 2,400 萬像素或單邊 12,000 px，請先縮小圖片再選取。");
}
function exifOrientation(b: Uint8Array, at: number, end: number): number {
  if (ascii(b, at, 6) !== "Exif\0\0") return 1;
  const tiff = at + 6;
  const byteOrder = ascii(b, tiff, 2);
  if (byteOrder !== "II" && byteOrder !== "MM") return 1;
  const little = byteOrder === "II";
  if (tiff + 8 > end || uint(b, tiff + 2, 2, little) !== 42) return 1;
  const ifd = tiff + uint(b, tiff + 4, 4, little);
  if (ifd < tiff || ifd + 2 > end) return 1;
  const entries = Math.min(uint(b, ifd, 2, little), 256);
  for (let i = 0; i < entries; i++) {
    const pos = ifd + 2 + i * 12;
    if (pos + 12 > end) return 1;
    if (uint(b, pos, 2, little) === 0x112 && uint(b, pos + 2, 2, little) === 3 && uint(b, pos + 4, 4, little) === 1) {
      const value = uint(b, pos + 8, 2, little);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}
/** Validate signatures and dimensions BEFORE asking the browser to allocate a bitmap. */
export function inspectPhoto(bytes: Uint8Array, declaredMime = "", name = ""): PhotoMetadata {
  if (bytes.length === 0) invalid();
  if (bytes.length > PHOTO_SCAN_LIMITS.bytes) throw new PhotoScanError("單張掃碼圖片上限為 10 MB。");
  if (/\.(hei[cf])$/i.test(name) || /image\/hei[cf]/i.test(declaredMime) || (ascii(bytes, 4, 4) === "ftyp"))
    throw new PhotoScanError("目前沒有 HEIC／HEIF 真解碼器，請轉成 JPG、PNG 或 WebP，或手動輸入單號。");
  let mime: PhotoMetadata["mime"], width = 0, height = 0, orientation = 1;
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n" && ascii(bytes, 12, 4) === "IHDR") {
    mime = "image/png"; width = uint(bytes, 16, 4); height = uint(bytes, 20, 4);
    for (let at = 8; at + 12 <= bytes.length;) {
      const len = uint(bytes, at, 4);
      if (at + 12 + len > bytes.length) invalid();
      if (ascii(bytes, at + 4, 4) === "acTL") throw new PhotoScanError("不支援動畫圖片，請選取單張 PNG／JPG／WebP。");
      at += 12 + len;
    }
  } else if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    mime = "image/jpeg";
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at++] !== 0xff) invalid();
      while (bytes[at] === 0xff) at++;
      const marker = bytes[at++];
      if (marker === 0xda || marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const len = uint(bytes, at, 2);
      if (len < 2 || at + len > bytes.length) invalid();
      if (marker === 0xe1 && ascii(bytes, at + 2, 6) === "Exif\0\0") orientation = exifOrientation(bytes, at + 2, at + len);
      if ([0xc0, 0xc1, 0xc2].includes(marker)) { height = uint(bytes, at + 3, 2); width = uint(bytes, at + 5, 2); }
      at += len;
    }
  } else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    mime = "image/webp";
    const kind = ascii(bytes, 12, 4);
    if (kind === "VP8X") {
      if (bytes[20] & 2) throw new PhotoScanError("不支援動畫 WebP，請選取單張圖片。");
      width = uint(bytes, 24, 3, true) + 1; height = uint(bytes, 27, 3, true) + 1;
    } else if (kind === "VP8 " && ascii(bytes, 23, 3) === "\x9d\x01\x2a") {
      width = uint(bytes, 26, 2, true) & 0x3fff; height = uint(bytes, 28, 2, true) & 0x3fff;
    } else if (kind === "VP8L" && bytes[20] === 0x2f) {
      const packed = uint(bytes, 21, 4, true);
      width = (packed & 0x3fff) + 1; height = ((packed >>> 14) & 0x3fff) + 1;
    } else invalid();
  } else throw new PhotoScanError("僅支援真正的 PNG、JPG、WebP 靜態圖片；不支援 GIF、SVG 或 HEIC。");
  if (declaredMime && declaredMime !== mime && !(mime === "image/jpeg" && declaredMime === "image/jpg"))
    throw new PhotoScanError("圖片內容與檔案格式不符，請重新匯出 PNG、JPG 或 WebP。");
  assertPhotoDimensions(width, height);
  return { mime, width, height, orientation, bytes: bytes.length };
}
/** Conservative candidates only. A match is NOT logistics proof; exact server lookup is still required. */
export function trackingCandidate(raw: string): string | null {
  const text = raw.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{5,79}$/.test(text) || (text.match(/\d/g)?.length ?? 0) < 6) return null;
  return text;
}
export function rotateRaster(image: ScanRaster): ScanRaster {
  const data = new Uint8ClampedArray(image.data.length);
  for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
    const from = (y * image.width + x) * 4, to = (x * image.height + image.height - y - 1) * 4;
    data.set(image.data.subarray(from, from + 4), to);
  }
  return { width: image.height, height: image.width, data };
}
function cropRaster(image: ScanRaster, x: number, y: number, width: number, height: number): ScanRaster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) data.set(image.data.subarray(((row + y) * image.width + x) * 4, ((row + y) * image.width + x + width) * 4), row * width * 4);
  return { width, height, data };
}
/** Actual installed JS decoders, no BarcodeDetector/WASM/CDN/provider dependency. */
export function decodePhotoRaster(image: ScanRaster): Pick<PhotoScanResult, "candidates" | "rejectedCodes"> {
  assertPhotoDimensions(image.width, image.height);
  if (Math.max(image.width, image.height) > PHOTO_SCAN_LIMITS.decodeEdge || image.data.length !== image.width * image.height * 4)
    throw new PhotoScanError("解碼影像必須先依比例縮小至單邊 1,600 px。");
  return decodeNativePhotoRaster(image);
}
/** Original-resolution browser path. 1D samples <=12M; 2D work <=12M pixels, one tile at a time. */
export function decodeNativePhotoRaster(image: ScanRaster): Pick<PhotoScanResult, "candidates" | "rejectedCodes"> {
  assertPhotoDimensions(image.width, image.height);
  if (image.data.length !== image.width * image.height * 4) invalid();
  const codes = new Map<string, PhotoCode>(), rejected = new Set<string>();
  const record = (raw: string, format: string) => {
    const trackingNo = trackingCandidate(raw);
    if (trackingNo) {
      // Same text in several symbologies is one candidate; retain the first verified format.
      if (!codes.has(trackingNo)) codes.set(trackingNo, { trackingNo, format, source: "photo" });
    }
    else rejected.add(raw);
    if (codes.size + rejected.size > PHOTO_SCAN_LIMITS.codes) throw new PhotoScanError("照片含太多不同碼，請裁出單一物流標籤後重新選取。");
  };
  decodeLinearPhoto(image, record);
  const scale = Math.min(1, 960 / Math.max(image.width, image.height));
  const overview = scale === 1 ? image : resizeRaster(image, scale);
  // Store coordinates, not all tile pixel buffers. Include native detail crops after overview.
  const plans: Array<{ image: ScanRaster; x: number; y: number; width: number; height: number }> = [
    { image: overview, x: 0, y: 0, width: overview.width, height: overview.height },
  ];
  if (overview.width >= 160 && overview.height >= 160) {
    const width = Math.ceil(overview.width * .6), height = Math.ceil(overview.height * .6);
    for (const x of [0, overview.width - width]) plans.push({ image: overview, x, y: 0, width, height: overview.height });
    for (const y of [0, overview.height - height]) plans.push({ image: overview, x: 0, y, width: overview.width, height });
  }
  if (scale < 1) {
    const width = Math.min(800, image.width), height = Math.min(800, image.height);
    for (let iy = 0; iy < 3; iy++) for (let ix = 0; ix < 4; ix++)
      plans.push({ image, x: Math.round((image.width - width) * ix / 3), y: Math.round((image.height - height) * iy / 2), width, height });
  }
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.DATA_MATRIX, BarcodeFormat.QR_CODE, BarcodeFormat.AZTEC, BarcodeFormat.PDF_417]],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new MultiFormatReader(); reader.setHints(hints);
  let work = 0;
  for (const plan of plans) {
    const area = plan.width * plan.height;
    if (work + area > 12_000_000) break;
    work += area;
    const tile = cropRaster(plan.image, plan.x, plan.y, plan.width, plan.height);
    const qrPixels = new Uint8ClampedArray(tile.data);
    for (let i = 0; i <= PHOTO_SCAN_LIMITS.codes; i++) {
      if (i > 0) { if (work + area > 12_000_000) break; work += area; }
      const qr = jsQR(qrPixels, tile.width, tile.height, { inversionAttempts: "attemptBoth" });
      if (!qr) break;
      record(qr.data, "QR_CODE");
      const points = [qr.location.topLeftCorner, qr.location.topRightCorner, qr.location.bottomLeftCorner, qr.location.bottomRightCorner];
      const left = Math.max(0, Math.floor(Math.min(...points.map(p => p.x))) - 5), right = Math.min(tile.width, Math.ceil(Math.max(...points.map(p => p.x))) + 5);
      const top = Math.max(0, Math.floor(Math.min(...points.map(p => p.y))) - 5), bottom = Math.min(tile.height, Math.ceil(Math.max(...points.map(p => p.y))) + 5);
      for (let y = top; y < bottom; y++) qrPixels.fill(255, (y * tile.width + left) * 4, (y * tile.width + right) * 4);
    }
    if (work + area > 12_000_000) break;
    work += area;
    const luminance = new Uint8ClampedArray(area);
    for (let i = 0; i < luminance.length; i++) {
      const at = i * 4, alpha = tile.data[at + 3] / 255;
      luminance[i] = (tile.data[at] * .299 + tile.data[at + 1] * .587 + tile.data[at + 2] * .114) * alpha + 255 * (1 - alpha);
    }
    try {
      const result = reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(luminance, tile.width, tile.height))));
      record(result.getText(), BarcodeFormat[result.getBarcodeFormat()]);
    } catch (error) {
      if (error instanceof PhotoScanError) throw error;
      // No-code/checksum/format are decoder outcomes, not successful package lookup.
      if (!(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException))
        throw new PhotoScanError("本機條碼解碼器執行失敗，請改用手動輸入。");
    } finally { reader.reset(); }
  }
  return { candidates: Array.from(codes.values()), rejectedCodes: rejected.size };
}
function resizeRaster(image: ScanRaster, scale: number): ScanRaster {
  const width = Math.max(1, Math.round(image.width * scale)), height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = (Math.min(image.height - 1, Math.floor(y / scale)) * image.width + Math.min(image.width - 1, Math.floor(x / scale))) * 4;
    data.set(image.data.subarray(at, at + 4), (y * width + x) * 4);
  }
  return { width, height, data };
}
/** Neutralize EXIF in the blob; apply source orientation once to stored pixels in either browser path. */
export async function scanLocalPhoto(file: File): Promise<PhotoScanResult> {
  if (file.size > PHOTO_SCAN_LIMITS.bytes) throw new PhotoScanError("單張掃碼圖片上限為 10 MB。");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const metadata = inspectPhoto(bytes, file.type, file.name);
  let canvas: HTMLCanvasElement | undefined;
  try {
    canvas = await photoCanvas(bytes, metadata);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new PhotoScanError("無法建立本機解碼畫布，請手動輸入單號。");
    return { metadata, ...decodeNativePhotoRaster(context.getImageData(0, 0, canvas.width, canvas.height)) };
  } catch (error) {
    if (error instanceof PhotoScanError) throw error;
    throw new PhotoScanError(error instanceof Error ? error.message : "本機圖片解碼失敗，請手動輸入單號。");
  } finally { if (canvas) { canvas.width = 0; canvas.height = 0; } }
}

export type PhotoLookupPackage = { id: number; trackingNumber: string; status: string; warehouseId: number | null; shipmentId?: number | null };
export function photoLookupBlock(input: {
  trackingNo: string; pkg: PhotoLookupPackage | null; ready: boolean; warehouseIds: readonly number[]; selectedWarehouseId: number | null; attempted: boolean;
}): string | null {
  if (input.attempted) return "本次已送出入庫請求，請核對最新包裹狀態；結果未知時不可重送。";
  if (!input.ready) return "包裹或倉庫查詢尚未完成，請重新讀取。";
  if (!input.pkg) return "找不到精確包裹；選圖不會建立或入庫未預報包裹，請核對後人工處理。";
  if (input.pkg.trackingNumber.trim().toUpperCase() !== input.trackingNo.trim().toUpperCase()) return "查詢回傳的是模糊匹配包裹，與候選單號不同，禁止入庫。";
  if (!Number.isSafeInteger(input.pkg.id) || input.pkg.id <= 0) return "包裹資料無效，請重新查詢。";
  if (["RECEIVED", "ARRIVED"].includes(input.pkg.status)) return "此包裹已入庫，禁止重複入庫。";
  if (input.pkg.shipmentId != null || input.pkg.status === "IN_SHIPMENT") return "此包裹已加入集運單，禁止重新入庫。";
  if (!["IN_TRANSIT", "PENDING", "PENDING_INFO", "PENDING_REVIEW"].includes(input.pkg.status)) return "此包裹目前狀態不允許選圖入庫，請人工核對。";
  if (input.pkg.warehouseId == null) return "包裹尚未定倉，須由管理員確認實物並指派；選圖不能代替定倉。";
  const warehouseId = input.selectedWarehouseId ?? (input.warehouseIds.length === 1 ? input.warehouseIds[0] : null);
  if (warehouseId === null || !input.warehouseIds.includes(warehouseId)) return "請先選擇有權限的實際作業倉庫。";
  if (warehouseId !== input.pkg.warehouseId) return "包裹所屬倉與實際作業倉不同，禁止跨倉入庫。";
  return null;
}
