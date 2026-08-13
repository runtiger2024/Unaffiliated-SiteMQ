/** V57：包裹建立時的分箱規格回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const packagesRouterPath = resolve(__dirname, "routers/admin/packages.ts");
const adminPackagesPath = resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx");
const adminUnclaimedPath = resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx");

describe("V57：建立包裹時保留分箱規格", () => {
  it("管理端包裹 router 接受單箱欄位與多分箱陣列", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain("boxLength: z.number().positive().optional()");
    expect(content).toContain("boxWidth: z.number().positive().optional()");
    expect(content).toContain("boxHeight: z.number().positive().optional()");
    expect(content).toContain("boxWeight: z.number().positive().optional()");
    expect(content).toContain("boxes: z");
  });

  it("建立流程會建立多分箱資料並同步 arrivedBoxesJson", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain("const { boxLength, boxWidth, boxHeight, boxWeight, boxes, matchForecastedId, ...packageData } = input;");
    expect(content).toContain("await createPackageBox(");
    expect(content).toContain("boxNumber: i + 1");
    expect(content).toContain("boxNumber: 1");
    expect(content).toContain("await syncArrivedBoxesJson(id)");
  });

  it("建立的分箱保留尺寸、重量與計費類別", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain("packageId: id");
    expect(content).toContain("length: b.length ?? null");
    expect(content).toContain("width: b.width ?? null");
    expect(content).toContain("height: b.height ?? null");
    expect(content).toContain("weight: b.weight ?? null");
    expect(content).toContain('type: b.type ?? "general"');
  });

  it("包裹管理建立表單將多分箱資料送至 mutation", () => {
    const content = readFileSync(adminPackagesPath, "utf-8");
    expect(content).toContain("boxes: createBoxes");
    expect(content).toContain("length: b.length ? parseFloat(b.length) : undefined");
    expect(content).toContain("width: b.width ? parseFloat(b.width) : undefined");
    expect(content).toContain("height: b.height ? parseFloat(b.height) : undefined");
    expect(content).toContain("weight: b.weight ? parseFloat(b.weight) : undefined");
  });

  it("無主包裹建立表單同樣支援多分箱", () => {
    const content = readFileSync(adminUnclaimedPath, "utf-8");
    expect(content).toContain("const [createBoxes, setCreateBoxes] = useState");
    expect(content).toContain("boxes: createBoxes");
    expect(content).toContain("setCreateBoxes(");
  });

  it("DB helper 會依長寬高自動計算 CBM", () => {
    const content = readFileSync(resolve(__dirname, "db.ts"), "utf-8");
    expect(content).toContain("const cbm = (data.length && data.width && data.height)");
    expect(content).toContain("data.length * data.width * data.height");
    expect(content).toContain("1000000");
  });
});
