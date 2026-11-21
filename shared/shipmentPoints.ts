import { z } from "zod";
import { decimalUnits, unitsDecimal } from "./mallV397Pricing";
// Keep the full canonical decimal intent for confirmation/replay identity.
// The v2 calculator floors new redemption; never collapse 100.99 and 100 here.
export const pointsDecimalSchema = z.string().refine(value => { try { decimalUnits(value, 2, 10); return true; } catch { return false; } }, "積分須為精確數字，最多兩位小數").transform(value => unitsDecimal(decimalUnits(value, 2, 10), 2));
export const pointsOperationKeySchema = z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
export const pointsPreviewSchema = z.object({ shipmentId: z.number().int().positive(), usePoints: pointsDecimalSchema }).strict();
export const pointsSaveSchema = pointsPreviewSchema.extend({ expectedRevision: z.number().int().positive(), confirmationToken: z.string().regex(/^[a-f0-9]{64}$/), operationKey: pointsOperationKeySchema }).strict();
export const pointsReadbackSchema = z.object({ shipmentId: z.number().int().positive(), key: pointsOperationKeySchema }).strict();
export type PointsSaveInput = z.infer<typeof pointsSaveSchema>;
