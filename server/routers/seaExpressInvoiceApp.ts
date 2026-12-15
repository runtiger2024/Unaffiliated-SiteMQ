import type { Router, Response, Request } from "express";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { readSeaExpressInvoiceAppProjection } from "../services/seaExpressInvoiceApp";
const id = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const query = z.object({ expectedRevision: id.optional(), expectedQuoteRevision: id.optional(), expectedQuoteDigest: z.string().regex(/^[a-f0-9]{64}$/).optional() }).strict().refine(v => (v.expectedQuoteRevision === undefined) === (v.expectedQuoteDigest === undefined));
type Helpers = { ok: (res: Response, data: unknown) => unknown; callerError: (res: Response, error: unknown, fallback: string) => unknown };
/** Install after the existing /api/v1 session/Bearer guard. Defense in depth also
 * rejects an absent/inactive appUser here. Client owner/role/amount are forbidden. */
export function registerSeaExpressInvoiceAppRoutes(router: Router, helpers: Helpers) {
  router.get("/api/v1/shipments/:id/sea-express/invoice-checkout", async (req: Request & { appUser?: { id: number; isActive: boolean } }, res) => {
    res.set("Cache-Control", "no-store, private");
    res.set("Vary", "Authorization, Cookie");
    try {
      if (!req.appUser?.isActive || !Number.isSafeInteger(req.appUser.id) || req.appUser.id < 1) throw new TRPCError({ code: "UNAUTHORIZED", message: "需要有效會員登入" });
      const shipmentId = id.safeParse(req.params.id), expected = query.safeParse(req.query);
      if (!shipmentId.success || !expected.success) throw new TRPCError({ code: "BAD_REQUEST", message: "海快原單或版本資料無效" });
      return helpers.ok(res, await readSeaExpressInvoiceAppProjection({ shipmentId: shipmentId.data, ...expected.data }, req.appUser.id));
    } catch (error) { return helpers.callerError(res, error, "海快實付開票金額待核對，未知不是零元"); }
  });
}
