/** V57：包裹建立時的分箱規格回歸測試。 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";
import { adminIntakeInput, intakeBoxes } from "./services/pkg-intake-1203";

const packagesRouterPath = resolve(__dirname, "routers/admin/packages.ts");
const adminPackagesPath = resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx");
const adminUnclaimedPath = resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx");
const base = { userId: 57, trackingNumber: "SYNTHETIC-V57", productName: "合成分箱" };

describe("V57：建立包裹時保留分箱規格", () => {
  it("管理端包裹 router 接受單箱欄位與多分箱陣列", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain(".input(adminIntakeInput)");
    const legacy = adminIntakeInput.parse({ ...base, boxLength: 100, boxWidth: 50, boxHeight: 40, boxWeight: 8 });
    expect(legacy).toMatchObject({ boxLength: 100, boxWidth: 50, boxHeight: 40, boxWeight: 8 });
    expect(adminIntakeInput.parse({ ...base, boxes: [{ length: 100, width: 50, height: 40, weight: 8 }] }).boxes).toHaveLength(1);
    for (const key of ["boxLength", "boxWidth", "boxHeight", "boxWeight"]) expect(adminIntakeInput.safeParse({ ...legacy, [key]: 0 }).success).toBe(false);
  });

  it("建立流程會建立多分箱資料並同步 arrivedBoxesJson", () => {
    const content = readFileSync(packagesRouterPath, "utf-8");
    expect(content).toContain("await createAdminIntake(input, ctx.user)");
    const service = readFileSync(resolve(__dirname, "services/pkg-intake-1203.ts"), "utf-8");
    expect(service).toContain("return await withTransaction(async tx =>");
    expect(service).toContain("await tx.insert(packageBoxes).values(boxes.map(box => ({ ...box, packageId: id })))");
    expect(service).toContain(".set({ arrivedBoxesJson: boxes })");
    const rows = intakeBoxes(adminIntakeInput.parse({ ...base, boxes: [{ weight: 2 }, { weight: 3 }] }));
    expect(rows.map(row => row.boxNumber)).toEqual([1, 2]);
    expect(intakeBoxes(adminIntakeInput.parse({ ...base, boxWeight: 2 }))[0].boxNumber).toBe(1);
  });

  it("建立的分箱保留尺寸、重量與計費類別", () => {
    const rows = intakeBoxes(adminIntakeInput.parse({ ...base, boxes: [{ length: 100, width: 50, height: 40, weight: 8, type: "special_a" }, { weight: 3 }] }));
    expect(rows).toEqual([
      { boxNumber: 1, length: 100, width: 50, height: 40, weight: 8, cbm: 0.2, type: "special_a" },
      { boxNumber: 2, length: null, width: null, height: null, weight: 3, cbm: null, type: "pending_review" },
    ]);
  });

  it("包裹管理建立表單將多分箱資料送至 mutation", () => {
    const content = readFileSync(adminPackagesPath, "utf-8");
    expect(content).toContain("boxes: activeCreateBoxes.flatMap(box => Array.from({ length: Number(box.qty) }");
    for (const dim of ["length", "width", "height"]) expect(content).toContain(`${dim}: box.${dim}.trim() ? Number(box.${dim}) : undefined`);
    expect(content).toContain('weight: Number(box.weight), type: box.type || "general"');
    expect(content).toContain("await createMutation.mutateAsync(payload)");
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
