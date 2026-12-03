/**
 * V60 Feature Tests
 * 1. Quick entry (Zap button) auto-sets package status to RECEIVED
 * 2. LINE official URL setting already exists in AdminSettings (company_info)
 * 3. Client Packages.tsx delegates warehouseImages to the real shared photo components
 * Compatibility only: preserve all 14 cases; no product/provider/database mocks or calls.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { packagePhotoCandidates, warehousePhotoCandidates, nextPhotoCandidate } from "../client/src/lib/packagePhotoDisplay";
import { assignClaimInput } from "../shared/claimQueue";

// ─── Test 1: Direct intake creates RECEIVED package ───
describe("AdminPackages - direct intake RECEIVED status", () => {
  it("should create packages through the admin package create mutation", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain("const createMutation = trpc.admin.packages.create.useMutation(");
    expect(content).toContain("await createMutation.mutateAsync(payload)");
    const intakeSubmit = content.slice(content.indexOf("const submitIntake = async () =>"), content.indexOf("const searchUserForAssign = async"));
    expect(intakeSubmit.length).toBeGreaterThan(0);
    expect(intakeSubmit.match(/createMutation\.mutateAsync\(payload\)/g)).toHaveLength(1);
  });

  it("should submit RECEIVED status directly with the create request", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain('status: "RECEIVED"');
  });

  it("should require a verified member and required package fields before intake", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain("Number(createForm.userId) !== memberNoResult.id");
    expect(content).toContain("matched.userId !== memberNoResult.id");
    expect(content).toContain("請確認有效的會員編號及預報原會員。");
    expect(content).toContain("請填寫物流、商品名稱與正整數商品數量。");
  });

  it("should show a success message after creating or forecast-matching the package", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminPackages.tsx"),
      "utf-8"
    );
    expect(content).toContain("包裹已新增");
    expect(content).toContain("已配對入庫，商品照片保留於原包裹。");
    expect(content).toContain("result.id !== matched.id");
  });
});

// ─── Test 2: LINE URL in AdminSettings ───
describe("AdminSettings - LINE official URL", () => {
  it("should have lineOfficialUrl field in companyInfo state", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain("lineOfficialUrl: \"\"");
  });

  it("should have input field for lineOfficialUrl", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain("companyInfo.lineOfficialUrl");
    expect(content).toContain("lineOfficialUrl: e.target.value");
  });

  it("should save lineOfficialUrl as part of company_info", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
      "utf-8"
    );
    expect(content).toContain('saveSection("company_info", companyInfo');
  });

  it("should return lineOfficialUrl from calculator.config", () => {
    const content = readFileSync(
      path.resolve(__dirname, "routers/calculator.ts"),
      "utf-8"
    );
    expect(content).toContain("lineOfficialUrl:");
    expect(content).toContain("companyInfo?.lineOfficialUrl");
  });

  it("should use the specified official LINE URL in LineFloatingButton", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/components/LineFloatingButton.tsx"),
      "utf-8"
    );
    expect(content).toContain('const LINE_OFFICIAL_URL = "https://lin.ee/Z7Tv87f"');
    expect(content).toContain("const lineUrl = LINE_OFFICIAL_URL");
    // Original L92: a native anchor now performs the same safe external navigation.
    // Scope href/target/rel to that anchor; neither drag release nor click may double-open it.
    const anchor = content.match(/<a\s[\s\S]*?<\/a>/)?.[0] ?? "";
    expect(anchor).toContain("href={lineUrl}");
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer"');
    expect(content).not.toContain("window.open(");
    expect(anchor).toContain("if (moved.current) e.preventDefault()");
  });
});

// ─── Test 3: warehouseImages displayed in client Packages.tsx ───
describe("Client Packages - warehouseImages display", () => {
  it("should display warehouseImages in package list card", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/dashboard/Packages.tsx"),
      "utf-8"
    );
    // Original L103/L104: the card passes this exact package to the real photo selector.
    // Assert warehouse data and its label by executing the selector, not searching another page.
    expect(content).toMatch(/<PackagePhoto\s+candidates=\{packagePhotoCandidates\(pkg\)\}\s+expandable/);
    const item = Object.freeze({ warehouseImages: Object.freeze(["https://example.invalid/warehouse-v60.jpg"]) });
    const candidates = packagePhotoCandidates(item);
    expect(candidates).toEqual([{ uri: "https://example.invalid/warehouse-v60.jpg", kind: "warehouse", caption: "倉庫入庫照片" }]);
    expect(nextPhotoCandidate(candidates, [])).toEqual(candidates[0]);
    expect(nextPhotoCandidate(candidates, [candidates[0].uri])).toBeNull();
    expect(item.warehouseImages).toEqual(["https://example.invalid/warehouse-v60.jpg"]);
    expect(packagePhotoCandidates({ warehouseImages: ["javascript:alert(1)", "data:image/png;base64,AA==", "https://user:secret@example.invalid/x", null] })).toEqual([]);
  });

  it("should display warehouseImages in package detail dialog", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/dashboard/Packages.tsx"),
      "utf-8"
    );
    // Original L112: detail passes viewPkg to PackagePhotoGroups, which keeps warehouse
    // originals/thumbnails separate from product photos and uses their real captions.
    expect(content).toContain("<PackagePhotoGroups item={viewPkg} />");
    const groups = readFileSync(path.resolve(__dirname, "../client/src/components/PackagePhoto.tsx"), "utf-8");
    const groupFunction = groups.slice(groups.indexOf("export function PackagePhotoGroups("));
    expect(groupFunction).toContain("warehouse = warehousePhotoCandidates(item)");
    expect(groupFunction).toContain("title: '倉庫入庫照片', candidates: warehouse");
    expect(groupFunction).toContain("candidates={[candidate]}");
    expect(groupFunction).toContain("expandable");
    expect(warehousePhotoCandidates({ productImages: ["https://example.invalid/product.jpg"], warehouseImages: ["https://example.invalid/original.jpg"], warehouseThumbnails: ["https://example.invalid/thumb.jpg"] })).toEqual([
      { uri: "https://example.invalid/original.jpg", kind: "warehouse", caption: "倉庫入庫照片" },
      { uri: "https://example.invalid/thumb.jpg", kind: "thumbnail", caption: "倉庫入庫縮圖" },
    ]);
    expect(warehousePhotoCandidates({ warehouseImages: "not-an-array", warehouseThumbnails: ["file:///private/photo.jpg"] })).toEqual([]);
  });

  it("should pass warehouseImages when creating unclaimed package in AdminUnclaimed", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    expect(content).toContain("warehouseImages: warehouseImages.length > 0 ? warehouseImages : undefined");
  });

  it("should set status to RECEIVED when assigning unclaimed package", () => {
    const content = readFileSync(
      path.resolve(__dirname, "../client/src/pages/admin/AdminUnclaimed.tsx"),
      "utf-8"
    );
    // Original L128: status is now server-owned, not a client-selected assignment field.
    // Follow the actual admin UI -> assignUser -> assignClaimTx chain; retain RECEIVED.
    expect(content).toMatch(/<ClaimActionPanel\s+key=\{assignDialog\.packageId\}\s+packageId=\{assignDialog\.packageId\}\s+mode="assign"/);
    const panel = readFileSync(path.resolve(__dirname, "../client/src/pages/admin/v402WA/ClaimActionPanel.tsx"), "utf-8");
    expect(panel).toContain("utils.client.admin.packages.assignUser.mutate(assignClaimInput.parse(payload))");
    expect(panel).toContain("requestId: requestKey(), expectedRevision: now.row.claimInfoRevision");
    expect(panel).toContain("a.state !== 'not_sent' || !previewMatches()");
    const router = readFileSync(path.resolve(__dirname, "routers/admin/packages.ts"), "utf-8");
    expect(router).toContain("assignUser: adminProcedure.input(assignClaimInput).mutation(async ({ctx,input})=>notifyClaimResult(await assignClaim(ctx.user.id,input),'assign'))");
    const service = readFileSync(path.resolve(__dirname, "services/claimQueue.ts"), "utf-8");
    const assignment = service.slice(service.indexOf("export async function assignClaimTx("), service.indexOf("export async function reviewClaimTx("));
    expect(assignment).toContain("requireFullActor(tx,actorId)");
    expect(assignment).toContain("lockClaimPackage(tx,input.packageId,input.warehouseId,true)");
    expect(assignment).toContain("if(previous)return previous");
    expect(assignment).toContain("checkRevision(pkg,input.expectedRevision)");
    expect(assignment).toContain("if(!(pkg.status==='UNCLAIMED'||pkg.userId===0&&['RECEIVED','ARRIVED'].includes(pkg.status)))conflict()");
    expect(assignment).toContain("if(!target?.isActive)throw");
    expect(assignment).toContain("{userId:input.userId,status:'RECEIVED'");
    expect(service).toContain("return withTransaction(tx=>assignClaimTx(tx,actorId,input))");
    // Strict real payload schema rejects the historical arbitrary status escape hatch.
    const input = { packageId: 60, userId: 160, warehouseId: 3, reason: "synthetic v60 assignment", requestId: "v60-assign-1824", expectedRevision: 4 };
    expect(assignClaimInput.parse(input)).toEqual(input);
    expect(assignClaimInput.safeParse({ ...input, status: "RECEIVED" }).success).toBe(false);
    expect(assignClaimInput.safeParse({ ...input, reason: " " }).success).toBe(false);
    expect(assignClaimInput.safeParse({ ...input, requestId: "" }).success).toBe(false);
    expect(assignClaimInput.safeParse({ ...input, expectedRevision: -1 }).success).toBe(false);
    expect(assignClaimInput.safeParse({ ...input, userId: 0 }).success).toBe(false);
  });

  it("should include warehouseImages in listPackagesByUser query (full select)", () => {
    const content = readFileSync(
      path.resolve(__dirname, "db.ts"),
      "utf-8"
    );
    // listPackagesByUser uses db.select() which returns all columns including warehouseImages
    expect(content).toContain("db.select().from(packages)");
  });
});
