import { createHmac, timingSafeEqual } from "node:crypto";
import { inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { systemSettings, warehouses } from "../../drizzle/schema";
import { type WarehouseIdentity } from "../../shared/warehouse";
import { ENV } from "../_core/env";

export const warehouseIconKey = (id: number) => `warehouse_icon:${id}`;
export const ICON_MAX_BYTES = 2 * 1024 * 1024;
export const ICON_MAX_PIXELS = 4 * 1024 * 1024;
export function safeWarehouseIconUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try { const u = new URL(value); return u.protocol === "https:" && u.hostname === "res.cloudinary.com" && !u.username && !u.password && !u.port && !u.search && !u.hash && /^\/[a-zA-Z0-9_-]+\/image\/upload\/(?:v\d+\/)?(?:staging\/)?warehouse-icons\/[1-9]\d*\/[a-f0-9-]+\.(png|jpg|jpeg|webp)$/.test(u.pathname); } catch { return false; }
}
function invalid(): never { throw new TRPCError({ code: "BAD_REQUEST", message: "倉庫圖標須為有效的 PNG、JPEG 或 WebP，最大 2MB、4096 邊長及 419 萬像素" }); }
/** Inspect dimensions before handing bytes to Cloudinary's full image decoder. Never accepts remote sources. */
export function validateWarehouseIcon(bytes: Buffer, mime: string, filename: string) {
  if (!bytes.length || bytes.length > ICON_MAX_BYTES) invalid();
  let width = 0, height = 0, format = "";
  try {
    if (mime === "image/png" && /\.png$/i.test(filename) && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && bytes.toString("ascii", 12, 16) === "IHDR") {
      width = bytes.readUInt32BE(16); height = bytes.readUInt32BE(20); format = "png";
    } else if (mime === "image/jpeg" && /\.jpe?g$/i.test(filename) && bytes[0] === 255 && bytes[1] === 216 && bytes.at(-2) === 255 && bytes.at(-1) === 217) {
      let at = 2;
      while (at < bytes.length - 4) {
        if (bytes[at++] !== 255) invalid(); while (bytes[at] === 255) at++;
        const marker = bytes[at++]; if (marker === 218 || marker === 217) break;
        const length = bytes.readUInt16BE(at); if (length < 2 || at + length > bytes.length) invalid();
        if ([192,193,194].includes(marker)) { height = bytes.readUInt16BE(at + 3); width = bytes.readUInt16BE(at + 5); format = "jpg"; break; }
        at += length;
      }
    } else if (mime === "image/webp" && /\.webp$/i.test(filename) && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP" && bytes.readUInt32LE(4) + 8 === bytes.length) {
      const kind = bytes.toString("ascii", 12, 16);
      if (kind === "VP8X") { if (bytes[20] & 2) invalid(); width = 1 + bytes.readUIntLE(24, 3); height = 1 + bytes.readUIntLE(27, 3); }
      else if (kind === "VP8 " && bytes.subarray(23, 26).equals(Buffer.from([157,1,42]))) { width = bytes.readUInt16LE(26) & 16383; height = bytes.readUInt16LE(28) & 16383; }
      else if (kind === "VP8L" && bytes[20] === 47) { const bits = bytes.readUInt32LE(21); width = (bits & 16383) + 1; height = ((bits >>> 14) & 16383) + 1; }
      format = "webp";
    }
  } catch { invalid(); }
  if (!format || !width || !height || width > 4096 || height > 4096 || width * height > ICON_MAX_PIXELS) invalid();
  return { width, height, format };
}
function sign(value: string) {
  if (!ENV.cookieSecret) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "圖標上傳驗證暫時無法使用" });
  return createHmac("sha256", ENV.cookieSecret).update(`warehouse-icon:${value}`).digest("base64url");
}
export function issueWarehouseIconReceipt(actorId: number, url: string, now = Date.now()) {
  if (!safeWarehouseIconUrl(url)) throw new Error("圖標上傳來源未確認");
  const payload = Buffer.from(JSON.stringify({ actorId, url, expires: now + 60 * 60 * 1000 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}
export function verifyWarehouseIconReceipt(actorId: number, url: string, token?: string, now = Date.now()) {
  try {
    if (!safeWarehouseIconUrl(url) || !token || token.length > 4096) throw Error();
    const parts = token.split("."); if (parts.length !== 2) throw Error();
    const a = Buffer.from(parts[1], "base64url"), b = Buffer.from(sign(parts[0]), "base64url");
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw Error();
    const value = JSON.parse(Buffer.from(parts[0], "base64url").toString());
    if (value.actorId !== actorId || value.url !== url || !Number.isSafeInteger(value.expires) || value.expires <= now || value.expires > now + 3600000) throw Error();
  } catch { throw new TRPCError({ code: "BAD_REQUEST", message: "圖標上傳未確認或已過期，請重新選擇圖片上傳" }); }
}
export async function withWarehouseIcons<T extends { id: number }>(db: any, rows: T[]): Promise<Array<T & { iconUrl?: string | null }>> {
  if (!rows.length) return [];
  const settings = await db.select({ key: systemSettings.key, value: systemSettings.value }).from(systemSettings).where(inArray(systemSettings.key, rows.map(w => warehouseIconKey(w.id))));
  const urls = new Map<string, string | null>(settings.map((s: any) => [s.key, safeWarehouseIconUrl(s.value?.iconUrl) ? s.value.iconUrl : null]));
  return rows.map(row => ({ ...row, ...(urls.has(warehouseIconKey(row.id)) ? { iconUrl: urls.get(warehouseIconKey(row.id)) ?? null } : {}) }));
}
export async function saveWarehouseIcon(tx: any, id: number, iconUrl: string | null) {
  const value = { iconUrl };
  await tx.insert(systemSettings).values({ key: warehouseIconKey(id), value, category: "warehouse_icons", type: "json", description: "倉庫圖標" }).onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
}
/** Only call after the original package ownership filter. No address or admin metadata in historical package identity. */
export async function enrichPackageWarehouseIdentity<T extends { warehouseId?: number | null }>(db: any, rows: T[]): Promise<Array<T & { warehouse: WarehouseIdentity | null }>> {
  const ids = Array.from(new Set(rows.map(r => r.warehouseId).filter((id): id is number => Number.isSafeInteger(id) && id! > 0)));
  if (!ids.length) return rows.map(row => ({ ...row, warehouse: null }));
  const found = await db.select({ id: warehouses.id, code: warehouses.code, name: warehouses.name }).from(warehouses).where(inArray(warehouses.id, ids));
  const all = await withWarehouseIcons(db, found);
  const byId = new Map(all.map(w => [w.id, w as WarehouseIdentity]));
  return rows.map(row => ({ ...row, warehouse: byId.get(row.warehouseId ?? 0) ?? null }));
}
