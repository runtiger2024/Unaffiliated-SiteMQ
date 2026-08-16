import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const createScreen = readFileSync("/home/ubuntu/piggy-mobile/app/shipment-create.tsx", "utf8");

describe("V146 客戶端建立集運單逐步分頁精靈", () => {
  it("將長表單拆分為包裹、配送、附加服務與費用確認四步，並顯示目前進度", () => {
    expect(createScreen).toContain('const wizardSteps = ["選擇包裹", "配送資料", "附加服務", "費用確認"]');
    expect(createScreen).toContain("wizardSteps[step]");
    expect(createScreen).toContain("step === 0");
    expect(createScreen).toContain("step === 1");
    expect(createScreen).toContain("step === 2");
    expect(createScreen).toContain("step === 3");
  });

  it("每一步就地驗證並保留包裹、地址、服務與正式費用預覽資料，提供上一步與下一步導覽", () => {
    expect(createScreen).toContain("請先選擇至少一件可集運包裹。");
    expect(createScreen).toContain("請完整填寫收件人、手機、地址與身分證字號。");
    expect(createScreen).toContain("setStep((current) => Math.min(current + 1, wizardSteps.length - 1))");
    expect(createScreen).toContain("setStep((current) => Math.max(0, current - 1))");
    expect(createScreen).toContain("下一步：查看費用與確認");
    expect(createScreen).toContain("<FeePreview preview={preview} />");
    expect(createScreen).toContain("disclaimerAgreed");
  });
});
