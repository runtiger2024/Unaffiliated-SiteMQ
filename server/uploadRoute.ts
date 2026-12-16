/**
 * File upload endpoint: POST /api/upload
 * Accepts multipart/form-data with field name "file" (max 10MB)
 * Returns { url, key } after uploading to Cloudinary via storagePut
 * Requires authentication via sdk.authenticateRequest
 */
import { Router } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { storagePutWarehouseIcon, storagePut } from "./storage";
import { sdk } from "./_core/sdk";
import { verifyAppAccessToken } from "./_core/appJwt";
import { validateWarehouseIcon, issueWarehouseIconReceipt } from "./services/warehouseIcons";
import { requireWarehouseActor } from "./services/adminPermissionMatrix";
import { getDb, getUserByOpenId } from "./db";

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

    if (req.body?.purpose === "warehouse-icon") {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "暫時無法確認倉庫管理權限" });
      await requireWarehouseActor(db, user.id);
      const image = validateWarehouseIcon(file.buffer, file.mimetype, file.originalname);
      const key = `warehouse-icons/${user.id}/${randomUUID()}.${image.format}`;
      const { url } = await storagePutWarehouseIcon(key, file.buffer, file.mimetype);
      const iconUploadToken = issueWarehouseIconReceipt(user.id, url);
      res.json({ url, key, iconUploadToken });
      return;
    }

    // Generate unique key
    const ext = file.originalname.split(".").pop()?.toLowerCase() ?? "bin";
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const key = `uploads/${user.openId ?? "unknown"}/${uniqueSuffix}.${ext}`;

    const { url } = await storagePut(key, file.buffer, file.mimetype);
    res.json({ url, key });
  } catch (err: any) {
    if (req.body?.purpose === "warehouse-icon") {
      const status = err instanceof TRPCError ? err.code === "FORBIDDEN" ? 403 : err.code === "BAD_REQUEST" ? 400 : 503 : 502;
      res.status(status).json({ error: err instanceof TRPCError ? err.message : "圖標上傳結果未確認，請重新選擇圖片；尚未變更倉庫圖標。" });
      return;
    }
    console.error("[Upload Error]", err);
    res.status(500).json({ error: err.message ?? "上傳失敗" });
  }
});

export { uploadRouter };
