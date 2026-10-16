/**
 * File upload endpoint: POST /api/upload
 * Accepts multipart/form-data with field name "file" (max 10MB)
 * Returns { url, key } after uploading to Cloudinary via storagePut
 * Requires authentication via sdk.authenticateRequest
 */
import { Router } from "express";
import multer from "multer";
import { storagePut } from "./storage";
import { sdk } from "./_core/sdk";
import { verifyAppAccessToken } from "./_core/appJwt";
import { getUserByOpenId } from "./db";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp|heic|heif|pdf|mp4|mov/;
    const mimeOk = allowed.test(file.mimetype);
    const extOk = allowed.test(file.originalname.split(".").pop()?.toLowerCase() ?? "");
    if (mimeOk || extOk) {
      cb(null, true);
    } else {
      cb(new Error("不支援的檔案格式，僅允許 JPG、PNG、WebP、HEIC、PDF 或影片"));
    }
  },
});

const uploadRouter = Router();

uploadRouter.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    // Check authentication
    let user;
    try {
      user = await sdk.authenticateRequest(req);
    } catch {
      const raw = req.headers.authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
      const claims = raw ? await verifyAppAccessToken(raw) : null;
      const bearerUser = claims ? await getUserByOpenId(claims.openId) : null;
      if (!claims || !bearerUser || bearerUser.id !== claims.userId || !bearerUser.isActive) {
        res.status(401).json({ error: "請先登入" });
        return;
      }
      user = bearerUser;
    }

    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "請選擇檔案" });
      return;
    }

    // Generate unique key
    const ext = file.originalname.split(".").pop()?.toLowerCase() ?? "bin";
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const key = `uploads/${user.openId ?? "unknown"}/${uniqueSuffix}.${ext}`;

    const { url } = await storagePut(key, file.buffer, file.mimetype);
    res.json({ url, key });
  } catch (err: any) {
    console.error("[Upload Error]", err);
    res.status(500).json({ error: err.message ?? "上傳失敗" });
  }
});

export { uploadRouter };
