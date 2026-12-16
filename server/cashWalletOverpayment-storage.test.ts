import { beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({
  upload: vi.fn(),
  config: vi.fn(),
  download: vi.fn(),
  setting: vi.fn(),
}));
vi.mock("cloudinary", () => ({
  v2: {
    config: h.config,
    uploader: { upload: h.upload },
    utils: { private_download_url: h.download },
  },
}));
vi.mock("./db", () => ({ getSettingByKey: h.setting }));
import {
  storagePutPrivateCashEvidence,
  storageReadPrivateCashEvidence,
} from "./storage";
import { ENV } from "./_core/env";
const key = "cash-overpayment/2/11111111-1111-4111-8111-111111111111";
function downloadUrl(publicId: string, _format: string, options: any) {
  const url = new URL(`https://api.cloudinary.com/v1_1/${options.cloud_name}/raw/download`);
  for (const [k, value] of Object.entries({
    public_id: publicId, timestamp: options.timestamp, expires_at: options.expires_at,
    type: options.type, attachment: String(options.attachment), api_key: options.api_key,
    signature: "a".repeat(64),
  })) url.searchParams.set(k, String(value));
  return url.href;
}
beforeEach(() => {
  vi.clearAllMocks();
  ENV.isStaging = false;
  ENV.cloudinaryCloudName = "synthetic";
  ENV.cloudinaryApiKey = "synthetic-key";
  ENV.cloudinaryApiSecret = "synthetic-secret";
  h.setting.mockResolvedValue(null);
  h.config.mockReturnValue({});
  h.download.mockImplementation(downloadUrl);
  h.upload.mockResolvedValue({ secure_url: "https://public.invalid/should-not-leak" });
});
describe("cash evidence private storage", () => {
  it("writes authenticated raw with explicit per-call credentials, pinned API and no public URL", async () => {
    expect(await storagePutPrivateCashEvidence(key, Buffer.from("synthetic"))).toEqual({ key });
    expect(h.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^data:application\/octet-stream;base64,/),
      expect.objectContaining({
        public_id: key, resource_type: "raw", type: "authenticated", overwrite: false,
        backup: false, cloud_name: "synthetic", api_key: "synthetic-key", api_secret: "synthetic-secret",
        upload_prefix: "https://api.cloudinary.com", signature_algorithm: "sha256",
      })
    );
    // Private operations only inspect SDK globals; they never mutate other uploads' configuration.
    expect(h.config.mock.calls.every(call => call.length === 0)).toBe(true);
  });
  it("refuses arbitrary paths before provider", async () => {
    await expect(storagePutPrivateCashEvidence("uploads/public.png", Buffer.from("x"))).rejects.toThrow("附件儲存識別無效");
    await expect(storageReadPrivateCashEvidence("../secret")).rejects.toThrow("附件識別無效");
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
  });
  it.each(["oauth_token", "api_proxy"])("refuses global %s authority fallback before provider", async field => {
    h.config.mockReturnValue({ [field]: "synthetic-global-override" });
    await expect(storagePutPrivateCashEvidence(key, Buffer.from("x"))).rejects.toThrow("服務設定無效");
    await expect(storageReadPrivateCashEvidence(key)).rejects.toThrow("服務設定無效");
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
  });
  it("keeps signed URL inside server with no-store, timeout and redirects rejected", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(Buffer.from("synthetic"), { status: 200 }));
    try {
      expect(await storageReadPrivateCashEvidence(key)).toEqual(Buffer.from("synthetic"));
      expect(h.download).toHaveBeenCalledWith(key, "", expect.objectContaining({
        resource_type: "raw", type: "authenticated", attachment: true,
        upload_prefix: "https://api.cloudinary.com", signature_algorithm: "sha256",
      }));
      expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/api\.cloudinary\.com\/v1_1\/synthetic\/raw\/download\?/), expect.objectContaining({ redirect: "error", cache: "no-store", signal: expect.any(AbortSignal) }));
    } finally { fetch.mockRestore(); }
  });
  it.each(["loopback", "http", "userinfo", "wrong-account", "wrong-key", "wrong-type", "duplicate", "extra", "bad-signature"])("rejects %s URL before fetch", async mode => {
    h.download.mockImplementation((publicId, format, options) => {
      const url = new URL(downloadUrl(publicId, format, options));
      if (mode === "loopback") url.hostname = "127.0.0.1";
      if (mode === "http") url.protocol = "http:";
      if (mode === "userinfo") url.username = "user";
      if (mode === "wrong-account") url.pathname = "/v1_1/other/raw/download";
      if (mode === "wrong-key") url.searchParams.set("public_id", "other");
      if (mode === "wrong-type") url.searchParams.set("type", "upload");
      if (mode === "duplicate") url.searchParams.append("public_id", publicId);
      if (mode === "extra") url.searchParams.set("redirect", "https://evil.invalid");
      if (mode === "bad-signature") url.searchParams.set("signature", "bad");
      return url.href;
    });
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("must not reach network"));
    try {
      await expect(storageReadPrivateCashEvidence(key)).rejects.toThrow("讀取位置無效");
      expect(fetch).not.toHaveBeenCalled();
    } finally { fetch.mockRestore(); }
  });
  it("rejects provider redirects and response URL substitution without exposing URLs", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    try {
      fetch.mockResolvedValue(new Response(null, { status: 302, headers: { location: "http://127.0.0.1/private" } }));
      await expect(storageReadPrivateCashEvidence(key)).rejects.toThrow("暫時無法讀取");
      const response = new Response("synthetic");
      Object.defineProperty(response, "url", { value: "https://other.invalid" });
      fetch.mockResolvedValue(response);
      await expect(storageReadPrivateCashEvidence(key)).rejects.toThrow("暫時無法讀取");
    } finally { fetch.mockRestore(); }
  });
  it("uses the installed Cloudinary SDK's real authenticated raw contract without network", async () => {
    const actual = await vi.importActual<typeof import("cloudinary")>("cloudinary");
    const sdk = actual.v2;
    const old = { ...sdk.config() };
    sdk.config({ upload_prefix: "http://127.0.0.1:12345", cloud_name: "other-account" });
    h.download.mockImplementation((publicId, format, options) => sdk.utils.private_download_url(publicId, format, options));
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("synthetic"));
    try {
      expect(await storageReadPrivateCashEvidence(key)).toEqual(Buffer.from("synthetic"));
      const url = new URL(String(fetch.mock.calls[0][0]));
      expect(url.origin).toBe("https://api.cloudinary.com");
      expect(url.pathname).toBe("/v1_1/synthetic/raw/download");
      expect(url.searchParams.get("public_id")).toBe(key);
      expect(url.searchParams.get("type")).toBe("authenticated");
      expect(url.searchParams.get("signature")).toMatch(/^[a-f0-9]{64}$/);
      const params = (sdk.utils as typeof sdk.utils & {
        build_upload_params(options: Record<string, unknown>): Record<string, unknown>;
      }).build_upload_params({ public_id: key, type: "authenticated", overwrite: false, backup: false });
      expect(params).toMatchObject({ public_id: key, type: "authenticated", overwrite: 0, backup: 0 });
    } finally { fetch.mockRestore(); sdk.config(true); sdk.config(old); }
  });
});
