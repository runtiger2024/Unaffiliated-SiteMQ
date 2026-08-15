import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const source = readFileSync(resolve(__dirname, "../client/src/pages/admin/AdminShipments.tsx"), "utf-8");

describe("V95：管理端批量集運單狀態更新進度", () => {
  it("逐筆重用既有 updateStatus mutation，保留每筆狀態轉換、通知與活動日誌規則", () => {
    expect(source).toContain("const batchSingleStatusMutation = trpc.admin.shipments.updateStatus.useMutation()");
    expect(source).toContain("await batchSingleStatusMutation.mutateAsync({");
    expect(source).toContain("for (const id of ids)");
    expect(source).not.toContain("batchUpdateStatusMutation.mutate(");
  });

  it("顯示已完成筆數、百分比進度與成功失敗摘要", () => {
    expect(source).toContain("正在更新 ${batchProgress.completed}/${batchProgress.total} 筆…");
    expect(source).toContain("<Progress value={(batchProgress.completed / batchProgress.total) * 100}");
    expect(source).toContain("成功 {batchProgress.succeeded} 筆／失敗 {batchProgress.failed.length} 筆");
    expect(source).toContain("檢視 {batchProgress.failed.length} 筆失敗原因");
  });

  it("可在目前請求完成後停止後續項目，並保留失敗與未處理項目供重試", () => {
    expect(source).toContain("const stopBatchUpdateRef = useRef(false)");
    expect(source).toContain("if (stopBatchUpdateRef.current) break");
    expect(source).toContain("目前完成後停止");
    expect(source).toContain("const retryIds = [...failed.map((item) => item.id), ...remainingIds]");
  });
});
