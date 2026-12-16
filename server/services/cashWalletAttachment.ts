import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { ENV } from "../_core/env";
import {
  storagePutPrivateCashEvidence,
  storageReadPrivateCashEvidence,
} from "../storage";
import { cashHash } from "./cashWalletMath";
import type { UploadOverpaymentAttachmentInput } from "../../shared/cashWalletOverpayment";

export interface CashAttachment {
  version: 1;
  actorId: number;
  sourceId: number;
  key: string;
  sha256: string;
  byteLength: number;
  mimeType: string;
  fileName: string;
}
export interface CashAttachmentStorage {
  put(key: string, data: Buffer): Promise<{ key: string }>;
  read(key: string): Promise<Buffer>;
}
export const cashAttachmentStorage: CashAttachmentStorage = {
  put: storagePutPrivateCashEvidence,
  read: storageReadPrivateCashEvidence,
};
const fail = (): never => {
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "轉帳憑證無效或不屬於本次來源，請重新選擇檔案上傳。",
  });
};
function secret() {
  // Reuse the existing JWT signing authority; attachment signatures are domain-separated below.
  if (!ENV.cookieSecret)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "安全附件服務尚未完成設定，請聯絡管理員。",
    });
  return ENV.cookieSecret;
}
export function signCashAttachment(value: CashAttachment): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${createHmac("sha256", secret()).update(`cash-overpayment-attachment-v1:${payload}`).digest("hex")}`;
}
export function verifyCashAttachment(
  token: string,
  actorId: number,
  sourceId: number
): CashAttachment {
  const [payload, signature, extra] = token.split(".");
  if (extra || !payload || !/^[a-f0-9]{64}$/.test(signature ?? ""))
    return fail();
  const expected = createHmac("sha256", secret())
    .update(`cash-overpayment-attachment-v1:${payload}`)
    .digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return fail();
  let row: CashAttachment;
  try {
    row = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return fail();
  }
  if (
    row.version !== 1 ||
    row.actorId !== actorId ||
    row.sourceId !== sourceId ||
    !/^cash-overpayment\/[1-9][0-9]*\/[0-9a-f-]{36}$/.test(row.key) ||
    !row.key.startsWith(`cash-overpayment/${actorId}/`) ||
    !/^[a-f0-9]{64}$/.test(row.sha256) ||
    !Number.isSafeInteger(row.byteLength) ||
    row.byteLength < 1 ||
    row.byteLength > 10 * 1024 * 1024 ||
    !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(
      row.mimeType
    ) ||
    typeof row.fileName !== "string" ||
    !row.fileName.trim() ||
    row.fileName.length > 160
  )
    return fail();
  return row;
}
export function decodeCashAttachment(
  input: Pick<
    UploadOverpaymentAttachmentInput,
    "base64" | "mimeType" | "fileName"
  >
): Buffer {
  if (
    !/^[A-Za-z0-9+/]+={0,2}$/.test(input.base64) ||
    input.base64.length % 4 !== 0
  )
    return fail();
  const data = Buffer.from(input.base64, "base64");
  if (
    !data.length ||
    data.length > 10 * 1024 * 1024 ||
    data.toString("base64") !== input.base64
  )
    return fail();
  const header = data.subarray(0, 12);
  const valid =
    input.mimeType === "image/jpeg"
      ? header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff
      : input.mimeType === "image/png"
        ? header
            .subarray(0, 8)
            .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : input.mimeType === "image/webp"
          ? header.subarray(0, 4).toString() === "RIFF" &&
            header.subarray(8, 12).toString() === "WEBP"
          : header.subarray(0, 5).toString() === "%PDF-";
  if (!valid || /[\x00-\x1f\x7f/\\]/.test(input.fileName)) return fail();
  return data;
}
export async function putCashAttachment(
  input: UploadOverpaymentAttachmentInput,
  actorId: number,
  storage: CashAttachmentStorage
) {
  secret(); // Fail before any provider write when signing is unavailable.
  const data = decodeCashAttachment(input),
    key = `cash-overpayment/${actorId}/${randomUUID()}`;
  const saved = await storage.put(key, data);
  if (saved.key !== key)
    throw new TRPCError({
      code: "CONFLICT",
      message: "憑證儲存結果不符，未送出結轉，請重新上傳。",
    });
  const value: CashAttachment = {
    version: 1,
    actorId,
    sourceId: input.sourceId,
    key,
    sha256: cashHash(data.toString("base64")),
    byteLength: data.length,
    mimeType: input.mimeType,
    fileName: input.fileName,
  };
  return {
    attachmentToken: signCashAttachment(value),
    fileName: value.fileName,
  };
}
