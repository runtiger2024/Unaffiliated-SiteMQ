/**
 * File storage using Cloudinary v2.
 * Replaces the Manus S3 proxy with Cloudinary upload API.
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
