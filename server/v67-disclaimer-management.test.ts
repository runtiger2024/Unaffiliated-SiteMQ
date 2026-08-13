/**
 * V67 Tests: Disclaimer Management System
 * 1. Admin Settings - Disclaimer editor UI (AdminSettings.tsx)
 * 2. Client-side - Dynamic disclaimer fetch (Shipments.tsx)
 * 3. Admin Shipments - disclaimerAgreedAt display (AdminShipments.tsx)
 * 4. Backend - public.getDisclaimer procedure (public.ts)
 * 5. Backend - admin.settings.getDisclaimer & upsertDisclaimer (admin.ts)
 * 6. Backend - shipment.create records disclaimerAgreedAt (shipments.ts)
 * 7. DB Schema - disclaimerAgreedAt field in shipments table
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const adminSettingsCode = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminSettings.tsx"),
  "utf-8"
);
const shipmentsCode = readFileSync(
  resolve(__dirname, "../client/src/pages/dashboard/Shipments.tsx"),
  "utf-8"
);
const adminShipmentsCode = readFileSync(
  resolve(__dirname, "../client/src/pages/admin/AdminShipments.tsx"),
  "utf-8"
);
const publicRouterCode = readFileSync(
  resolve(__dirname, "routers/public.ts"),
  "utf-8"
);
const adminRouterCode = readFileSync(
  resolve(__dirname, "routers/admin/index.ts"),
  "utf-8"
);
const shipmentsRouterCode = readFileSync(
  resolve(__dirname, "routers/shipments.ts"),
  "utf-8"
);
const schemaCode = readFileSync(
  resolve(__dirname, "../drizzle/schema.ts"),
  "utf-8"
);

// ─── 1. Admin Settings - Disclaimer Editor UI ───
describe("V67 - AdminSettings Disclaimer Editor", () => {
  it("should have a disclaimer tab in settings", () => {
    expect(adminSettingsCode).toContain('value="disclaimer"');
    expect(adminSettingsCode).toContain("免責聲明");
  });

  it("should fetch disclaimer clauses from admin.settings.get", () => {
    expect(adminSettingsCode).toContain('trpc.admin.settings.get.useQuery');
    expect(adminSettingsCode).toContain('"disclaimer_clauses"');
  });

  it("should use admin.settings.upsert mutation to save disclaimer", () => {
    expect(adminSettingsCode).toContain('trpc.admin.settings.upsert.useMutation');
  });

  it("should allow adding new clauses", () => {
    expect(adminSettingsCode).toContain("addClause");
    expect(adminSettingsCode).toContain("新增條款");
  });

  it("should allow removing clauses", () => {
    expect(adminSettingsCode).toContain("removeClause");
  });

  it("should have a save button for disclaimer", () => {
    expect(adminSettingsCode).toContain("儲存免責聲明");
  });

  it("should show loading state while saving", () => {
    expect(adminSettingsCode).toContain("upsertMutation.isPending");
  });

  it("should have default clauses as fallback", () => {
    expect(adminSettingsCode).toContain("DEFAULT_CLAUSES");
  });
});

// ─── 2. Client-side - Dynamic Disclaimer Fetch ───
describe("V67 - Shipments Dynamic Disclaimer", () => {
  it("should fetch disclaimer from trpc.public.getDisclaimer", () => {
    expect(shipmentsCode).toContain("trpc.public.getDisclaimer.useQuery");
  });

  it("should use disclaimerData from query instead of hardcoded array", () => {
    expect(shipmentsCode).toContain("disclaimerData?.clauses");
    expect(shipmentsCode).toContain("disclaimerClauses");
  });

  it("should show loading spinner while disclaimer is loading", () => {
    expect(shipmentsCode).toContain("disclaimerLoading");
    expect(shipmentsCode).toContain("animate-spin");
  });

  it("should have fallback clauses when API is unavailable", () => {
    // The ?? operator with default clauses array
    expect(shipmentsCode).toContain("disclaimerData?.clauses ??");
  });

  it("should pass disclaimerAgreedByUser=true to CreateShipmentWizard", () => {
    expect(shipmentsCode).toContain("disclaimerAgreedByUser={true}");
  });

  it("should pass disclaimerAgreed to createMutation", () => {
    expect(shipmentsCode).toContain("disclaimerAgreed: disclaimerAgreedByUser");
  });

  it("CreateShipmentWizard should accept disclaimerAgreedByUser prop", () => {
    expect(shipmentsCode).toContain("disclaimerAgreedByUser = false");
  });
});

// ─── 3. Admin Shipments - disclaimerAgreedAt Display ───
describe("V67 - AdminShipments disclaimerAgreedAt Display", () => {
  it("should display 免責聲明同意時間 label", () => {
    expect(adminShipmentsCode).toContain("免責聲明同意時間");
  });

  it("should access disclaimerAgreedAt from detail object", () => {
    expect(adminShipmentsCode).toContain("disclaimerAgreedAt");
  });

  it("should show formatted date when disclaimerAgreedAt is present", () => {
    expect(adminShipmentsCode).toContain('toLocaleString("zh-TW")');
  });

  it("should show 未記錄 when disclaimerAgreedAt is null", () => {
    expect(adminShipmentsCode).toContain("未記錄");
  });

  it("should use green color for agreed timestamp", () => {
    expect(adminShipmentsCode).toContain("text-green-600");
  });
});

// ─── 4. Backend - public.getDisclaimer procedure ───
describe("V67 - Backend public.getDisclaimer", () => {
  it("should have getDisclaimer in public router", () => {
    expect(publicRouterCode).toContain("getDisclaimer");
    expect(publicRouterCode).toContain("publicProcedure");
  });

  it("should return clauses array", () => {
    expect(publicRouterCode).toContain("clauses:");
  });

  it("should read from disclaimer_clauses setting key", () => {
    expect(publicRouterCode).toContain('"disclaimer_clauses"');
  });

  it("should have default clauses fallback", () => {
    expect(publicRouterCode).toContain("DEFAULT_CLAUSES");
  });
});

// ─── 5. Backend - admin.settings.getDisclaimer & upsertDisclaimer ───
describe("V67 - Backend admin.settings disclaimer procedures", () => {
  it("should have getDisclaimer in admin settings", () => {
    expect(adminRouterCode).toContain("getDisclaimer");
    expect(adminRouterCode).toContain("adminProcedure");
  });

  it("should have upsertDisclaimer mutation", () => {
    expect(adminRouterCode).toContain("upsertDisclaimer");
  });

  it("upsertDisclaimer should validate clauses array", () => {
    expect(adminRouterCode).toContain("z.array(z.object(");
    expect(adminRouterCode).toContain("num: z.number()");
    expect(adminRouterCode).toContain("text: z.string().min(1)");
  });

  it("upsertDisclaimer should log activity", () => {
    expect(adminRouterCode).toContain("createActivityLog");
    expect(adminRouterCode).toContain("disclaimer_clauses");
  });
});

// ─── 6. Backend - shipment.create records disclaimerAgreedAt ───
describe("V67 - Backend shipment.create disclaimerAgreedAt", () => {
  it("should require disclaimerAgreed in input schema", () => {
    expect(shipmentsRouterCode).toContain("disclaimerAgreed");
    expect(shipmentsRouterCode).toContain("z.boolean()");
  });

  it("should validate disclaimerAgreed must be true", () => {
    expect(shipmentsRouterCode).toContain(".refine(v => v === true");
  });

  it("should record disclaimerAgreedAt timestamp when agreed", () => {
    expect(shipmentsRouterCode).toContain("disclaimerAgreedAt: disclaimerAgreed ? new Date() : null");
  });
});

// ─── 7. DB Schema ───
describe("V67 - DB Schema disclaimerAgreedAt", () => {
  it("should have disclaimerAgreedAt in shipments table schema", () => {
    expect(schemaCode).toContain("disclaimerAgreedAt");
    expect(schemaCode).toContain('timestamp("disclaimerAgreedAt")');
  });

  it("should be nullable (no .notNull())", () => {
    // The field should not have .notNull() so existing records can have null
    const match = schemaCode.match(/disclaimerAgreedAt[^,\n]+/);
    expect(match).toBeTruthy();
    expect(match![0]).not.toContain(".notNull()");
  });
});
