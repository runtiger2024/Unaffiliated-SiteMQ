/**
 * File storage using Cloudinary v2.
 * Replaces the Manus S3 proxy with Cloudinary upload API.
 * Credentials: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET
 */
import { v2 as cloudinary } from "cloudinary";
import { ENV } from "./_core/env";

let _configured = false;

function ensureConfigured() {
  if (_configured) return;
  if (!ENV.cloudinaryCloudName || !ENV.cloudinaryApiKey || !ENV.cloudinaryApiSecret) {
    throw new Error(
      "Cloudinary credentials missing: set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET"
    );
  }
  cloudinary.config({
    cloud_name: ENV.cloudinaryCloudName,
    api_key: ENV.cloudinaryApiKey,
    api_secret: ENV.cloudinaryApiSecret,
    secure: true,
  });
  _configured = true;
}

export async function storagePut(
  relKey: string,
  data: Buffer | Uint8Array | string,
  contentType = "application/octet-stream"
): Promise<{ key: string; url: string }> {
  ensureConfigured();
  const publicId = relKey.replace(/\.[^/.]+$/, "").replace(/^\/+/, "");
  const resourceType: "image" | "video" | "raw" = contentType.startsWith("image/")
    ? "image"
    : contentType.startsWith("video/")
    ? "video"
    : "raw";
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
  });
  return { key: relKey, url: result.secure_url };
}

export async function storageGet(
  relKey: string
): Promise<{ key: string; url: string }> {
  ensureConfigured();
  const publicId = relKey.replace(/\.[^/.]+$/, "").replace(/^\/+/, "");
  const url = cloudinary.url(publicId, { secure: true });
  return { key: relKey, url };
}
