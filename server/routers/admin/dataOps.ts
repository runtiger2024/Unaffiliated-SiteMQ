import { z } from "zod";
import { adminProcedure, router } from "../../_core/trpc";
import { createActivityLog, createPackage, getUserByMemberNo, listAllPackages, listUsers } from "../../db";

const csvCell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const toCsv = (headers: string[], rows: unknown[][]) => [headers.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n");
const pageItems = (page: any) => Array.isArray(page) ? page : page?.data ?? page?.items ?? [];

const forecastRow = z.object({
  memberNo: z.string().trim().min(1).max(32),
  trackingNumber: z.string().trim().min(3).max(128),
  productName: z.string().trim().min(1).max(256),
  quantity: z.number().int().min(1).max(999).default(1),
  note: z.string().trim().max(1000).optional(),
  productUrl: z.string().trim().url().optional(),
  modelNumber: z.string().trim().max(128).optional(),
  spec: z.string().trim().max(500).optional(),
});

export const dataOpsRouter = router({
  exportCsv: adminProcedure
    .input(z.object({ entity: z.enum(["users", "packages"]), search: z.string().max(100).optional(), status: z.string().max(64).optional() }))
    .query(async ({ ctx, input }) => {
      const generatedAt = new Date().toISOString().slice(0, 10);
      let csv = "";
      let count = 0;
      if (input.entity === "users") {
        const rows = pageItems(await listUsers({ page: 1, limit: 5000, ...(input.search ? { search: input.search } : {}) } as any));
        count = rows.length;
        csv = toCsv(["會員編號", "姓名", "Email", "電話", "會員等級", "LINE 已綁定", "帳號狀態", "建立時間"], rows.map((row: any) => [row.memberNo, row.name, row.email, row.phone, row.level, row.lineUserId ? "是" : "否", row.isActive === false ? "停用" : "啟用", row.createdAt]));
      } else {
        const rows = pageItems(await listAllPackages({ page: 1, limit: 5000, ...(input.search ? { search: input.search } : {}), ...(input.status ? { status: input.status } : {}) } as any));
        count = rows.length;
        csv = toCsv(["物流編號", "會員編號", "會員姓名", "商品名稱", "數量", "狀態", "計費類別", "商品連結", "型號", "規格", "建立時間"], rows.map((row: any) => [row.trackingNumber, row.memberNo, row.userName, row.productName, row.quantity, row.status, row.billingCategory, row.productUrl, row.modelNumber, row.spec, row.createdAt]));
      }
      await createActivityLog({ action: "EXPORT_ADMIN_CSV", targetId: input.entity, details: JSON.stringify({ count, hasSearch: Boolean(input.search), status: input.status ?? null }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { base64: Buffer.from(`\uFEFF${csv}`, "utf8").toString("base64"), filename: `小跑豬_${input.entity}_${generatedAt}.csv`, count };
    }),
  importForecastPackages: adminProcedure
    .input(z.object({ rows: z.array(forecastRow).min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const trackingInFile = new Set<string>();
      const errors: Array<{ row: number; message: string }> = [];
      let imported = 0;
      for (let index = 0; index < input.rows.length; index += 1) {
        const row = input.rows[index];
        const trackingNumber = row.trackingNumber.trim().toUpperCase();
        if (trackingInFile.has(trackingNumber)) {
          errors.push({ row: index + 2, message: `物流編號 ${trackingNumber} 在檔案中重複` });
          continue;
        }
        trackingInFile.add(trackingNumber);
        const user = await getUserByMemberNo(row.memberNo.trim().toUpperCase());
        if (!user || !user.isActive) {
          errors.push({ row: index + 2, message: `找不到或已停用會員編號 ${row.memberNo}` });
          continue;
        }
        try {
          const id = await createPackage({ userId: user.id, trackingNumber, productName: row.productName.trim(), quantity: row.quantity, note: row.note || "", productUrl: row.productUrl || "", modelNumber: row.modelNumber || "", spec: row.spec || "", status: "PENDING", warehouseImages: [] } as any);
          await createActivityLog({ action: "IMPORT_FORECAST_PACKAGE", targetId: String(id), details: JSON.stringify({ trackingNumber, memberNo: user.memberNo, sourceRow: index + 2 }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
          imported += 1;
        } catch (error: any) {
          errors.push({ row: index + 2, message: error?.message?.includes("duplicate") ? `物流編號 ${trackingNumber} 已存在` : "無法建立預報包裹" });
        }
      }
      await createActivityLog({ action: "BULK_IMPORT_FORECAST_PACKAGES", targetId: "packages", details: JSON.stringify({ requested: input.rows.length, imported, failed: errors.length }), userId: ctx.user.id, userEmail: ctx.user.email ?? "" });
      return { imported, failed: errors.length, errors };
    }),
});
