/**
 * File storage using Cloudinary v2.
 * Uses the Cloudinary upload API.
 * Credentials priority: DB settings > ENV vars
 * DB keys: cloudinary_cloud_name, cloudinary_api_key, cloudinary_api_secret
 * ENV vars: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 */
import { v2 as cloudinary } from "cloudinary";
import { ENV } from "./_core/env";

const STAGING_CLOUDINARY_PREFIX = "staging/";

/**
 * Converts an application-relative file key into a Cloudinary public ID.
 * Staging is deliberately namespaced so its uploads cannot overwrite or
 * collide with production assets in the same Cloudinary account.
 */
export function toCloudinaryPublicId(relKey: string): string {
  const normalizedKey = relKey.replace(/^\/+/, "");
  const isolatedKey = ENV.isStaging && !normalizedKey.startsWith(STAGING_CLOUDINARY_PREFIX)
    ? `${STAGING_CLOUDINARY_PREFIX}${normalizedKey}`
    : normalizedKey;

  return isolatedKey.replace(/\.[^/.]+$/, "");
}

/** Fetch Cloudinary credentials from DB settings (fallback to env vars) */
async function getCloudinaryCredentials(): Promise<{ cloudName: string; apiKey: string; apiSecret: string }> {
  try {
    const { getSettingByKey } = await import("./db");
    const [cloudNameSetting, apiKeySetting, apiSecretSetting] = await Promise.all([
      getSettingByKey("cloudinary_cloud_name"),
      getSettingByKey("cloudinary_api_key"),
      getSettingByKey("cloudinary_api_secret"),
    ]);
    const cloudName = cloudNameSetting?.value || ENV.cloudinaryCloudName;
    const apiKey = apiKeySetting?.value || ENV.cloudinaryApiKey;
    const apiSecret = apiSecretSetting?.value || ENV.cloudinaryApiSecret;
    return { cloudName, apiKey, apiSecret };
  } catch {
    return { cloudName: ENV.cloudinaryCloudName, apiKey: ENV.cloudinaryApiKey, apiSecret: ENV.cloudinaryApiSecret };
  }
}

async function ensureConfigured() {
  const creds = await getCloudinaryCredentials();
  if (!creds.cloudName || !creds.apiKey || !creds.apiSecret) {
    throw new Error(
      "Cloudinary credentials missing: configure in admin settings or set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET"
    );
  }
  cloudinary.config({
    cloud_name: creds.cloudName,
    api_key: creds.apiKey,
    api_secret: creds.apiSecret,
    secure: true,
  });
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream"
): Promise<{ key: string; url: string }> {
  await ensureConfigured();
  const publicId = toCloudinaryPublicId(relKey);
  const resourceType: "image" | "video" | "raw" = contentType.startsWith("image/")
    ? "image"
    : contentType.startsWith("video/")
    ? "video"
    : "raw";
  // iPhone 相簿常見 HEIC／HEIF。Cloudinary 可接收該格式，但 Android、網頁
  // 與部分後台預覽器未必能直接顯示，因此在受控儲存時統一交付 JPEG。
  const deliverAsJpeg = /^image\/hei[cf]$/i.test(contentType);
  let uploadSource: string;
  if (typeof data === "string") {
    uploadSource = data;
  } else {
    const base64 = Buffer.from(data).toString("base64");
    uploadSource = `data:${contentType};base64,${base64}`;
  }
  const result = await cloudinary.uploader.upload(uploadSource, {
    public_id: publicId,
    resource_type: resourceType,
    overwrite: true,
    ...(deliverAsJpeg ? { format: "jpg" } : {}),
  });
  return { key: relKey, url: result.secure_url };
}

export async function storageGet(
  relKey: string
): Promise<{ key: string; url: string }> {
  await ensureConfigured();
  const publicId = toCloudinaryPublicId(relKey);
  const url = cloudinary.url(publicId, { secure: true });
  return { key: relKey, url };
}

async function privateCashOptions() {
  const credentials = await getCloudinaryCredentials();
  const globals = cloudinary.config();
  // The SDK uses global OAuth/proxy as fallback even when empty call options are supplied.
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(credentials.cloudName) ||
      !credentials.apiKey || !credentials.apiSecret || globals?.oauth_token || globals?.api_proxy) {
    throw new Error("私有附件服務設定無效，請聯絡管理員。");
  }
  return {
    cloud_name: credentials.cloudName, api_key: credentials.apiKey, api_secret: credentials.apiSecret,
    resource_type: "raw", type: "authenticated", upload_prefix: "https://api.cloudinary.com",
    secure: true, signature_algorithm: "sha256", timeout: 15000,
  } as const;
}

/** Sensitive financial evidence is never stored as public image/upload. */
export async function storagePutPrivateCashEvidence(relKey: string, data: Buffer): Promise<{ key: string }> {
  if (!/^cash-overpayment\/[1-9][0-9]*\/[0-9a-f-]{36}$/.test(relKey)) throw new Error("附件儲存識別無效，請重新上傳。");
  const options = await privateCashOptions();
  await cloudinary.uploader.upload(`data:application/octet-stream;base64,${data.toString("base64")}`, {
    ...options, public_id: toCloudinaryPublicId(relKey),
    overwrite: false, backup: false,
  });
  return { key: relKey };
}

/** Called only after persistent full-admin authorization; URLs stay server-side. */
export async function storageReadPrivateCashEvidence(relKey: string): Promise<Buffer> {
  if (!/^cash-overpayment\/[1-9][0-9]*\/[0-9a-f-]{36}$/.test(relKey)) throw new Error("附件識別無效。");
  const options = await privateCashOptions();
  const publicId = toCloudinaryPublicId(relKey);
  const timestamp = Math.floor(Date.now() / 1000);
  const downloadOptions = {
    ...options, timestamp, expires_at: timestamp + 30, attachment: true,
  } as const;
  let url: URL;
  try {
    url = new URL(cloudinary.utils.private_download_url(publicId, "", downloadOptions));
  } catch {
    throw new Error("附件讀取位置無效。");
  }
  const query = url.searchParams;
  const allowed = new Set(["timestamp", "public_id", "format", "type", "attachment", "expires_at", "signature", "api_key"]);
  if (url.protocol !== "https:" || url.hostname !== "api.cloudinary.com" || url.port || url.username || url.password || url.hash ||
      url.pathname !== `/v1_1/${options.cloud_name}/raw/download` ||
      Array.from(query.keys()).some(k => !allowed.has(k) || query.getAll(k).length !== 1) ||
      query.get("public_id") !== publicId || query.get("type") !== "authenticated" || query.get("api_key") !== options.api_key ||
      query.get("timestamp") !== String(timestamp) || query.get("expires_at") !== String(timestamp + 30) ||
      query.get("attachment") !== "true" || !/^[a-f0-9]{64}$/.test(query.get("signature") ?? "") ||
      (query.has("format") && query.get("format") !== "")) throw new Error("附件讀取位置無效。");
  const response = await fetch(url.href, { redirect: "error", signal: AbortSignal.timeout(15000), cache: "no-store" });
  if (!response.ok || response.redirected || (response.url && response.url !== url.href)) throw new Error("附件暫時無法讀取，請稍後重試。");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("附件讀取失敗。");
  const chunks: Buffer[] = []; let size = 0;
  while (true) {
    const next = await reader.read(); if (next.done) break;
    size += next.value.length;
    if (size > 10 * 1024 * 1024) { await reader.cancel(); throw new Error("附件大小不符，請核對原紀錄。"); }
    chunks.push(Buffer.from(next.value));
  }
  return Buffer.concat(chunks);
}

/** Test Cloudinary connection with given credentials */
export async function testCloudinaryConnection(cloudName: string, apiKey: string, apiSecret: string): Promise<{ success: boolean; message: string }> {
  try {
    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
    const result = await cloudinary.api.ping();
    return { success: true, message: `連線成功 (${result.status})` };
  } catch (err: any) {
    return { success: false, message: err?.message ?? "連線失敗" };
  }
}

/** Public warehouse artwork only. Never accepts remote URLs or arbitrary MIME. */
export async function storagePutWarehouseIcon(relKey: string, data: Buffer, contentType: string): Promise<{ key: string; url: string }> {
  if (!/^warehouse-icons\/[1-9]\d*\/[a-f0-9-]+\.(png|jpg|webp)$/.test(relKey) || !["image/png", "image/jpeg", "image/webp"].includes(contentType) || !Buffer.isBuffer(data)) throw new Error("圖標上傳資料無效");
  if (process.env.NODE_ENV === "test") throw new Error("TEST_REAL_CLOUDINARY_FORBIDDEN");
  const creds = await getCloudinaryCredentials();
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(creds.cloudName) || !creds.apiKey || !creds.apiSecret || cloudinary.config().oauth_token || cloudinary.config().api_proxy) throw new Error("圖標圖片服務暫時無法使用");
  const { validateWarehouseIcon, ICON_MAX_PIXELS, safeWarehouseIconUrl } = await import("./services/warehouseIcons");
  const expected = validateWarehouseIcon(data, contentType, relKey);
  const publicId = toCloudinaryPublicId(relKey);
  const result = await cloudinary.uploader.upload(`data:${contentType};base64,${data.toString("base64")}`, {
    cloud_name: creds.cloudName, api_key: creds.apiKey, api_secret: creds.apiSecret,
    upload_prefix: "https://api.cloudinary.com", resource_type: "image", type: "upload",
    public_id: publicId, overwrite: false, allowed_formats: ["png", "jpg", "jpeg", "webp"],
    timeout: 20000,
  });
  const suffix = `/${publicId}.${result.format}`;
  if (result.public_id !== publicId || result.resource_type !== "image" || result.type !== "upload" || !result.asset_id || !result.version || !["png", "jpg", "jpeg", "webp"].includes(result.format) || result.pages > 1 || !(result.width === expected.width && result.height === expected.height && result.width <= 4096 && result.height <= 4096 && result.width * result.height <= ICON_MAX_PIXELS) || (expected.format === "jpg" ? !["jpg", "jpeg"].includes(result.format) : result.format !== expected.format) || !safeWarehouseIconUrl(result.secure_url) || !new URL(result.secure_url).pathname.startsWith(`/${creds.cloudName}/image/upload/`) || !new URL(result.secure_url).pathname.endsWith(suffix)) throw new Error("圖標上傳結果未確認，請重新選擇圖片");
  return { key: relKey, url: result.secure_url };
}
