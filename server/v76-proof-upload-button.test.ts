import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"), "utf-8");

describe("V76：付款憑證上傳按鈕", () => {
  it("以明確按鈕取代可見的原生檔案輸入，並保留圖片格式限制", () => {
    expect(source).toContain('type="file"');
    expect(source).toContain('accept="image/*"');
    expect(source).toContain('className="hidden"');
    expect(source).toContain("選擇憑證檔案");
    expect(source).toContain("proofInputRef.current?.click()");
  });

  it("選檔後顯示檔名與預覽，並在未選檔時禁止送出", () => {
    expect(source).toContain("setFileName(file.name)");
    expect(source).toContain('alt="付款憑證預覽"');
    expect(source).toContain("disabled={proofUploading || !previewUrl}");
    expect(source).toContain("確認上傳憑證");
  });
});
