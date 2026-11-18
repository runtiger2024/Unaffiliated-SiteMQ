import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createHash } from "node:crypto";
import ts from "typescript";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import * as orm from "drizzle-orm";
import * as schema from "../drizzle/schema";
import * as packageSupplement from "../shared/packageSupplement";
import * as paymentProof from "../shared/paymentProof";
import * as invoiceReview from "../shared/invoiceReview";
import { readShipmentFreshness } from "./services/shipmentFreshness";

type Forbidden = (...args: any[]) => never;
/** Named, fail-closed boundaries only. No unknown import, DB or provider can succeed. */
function boundary(forbidden: Forbidden, names: readonly string[]) {
  return Object.fromEntries(names.map(name => [name, forbidden]));
}
function actualModule(relative: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync(new URL(relative, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  runInNewContext(code, {
    module, exports: module.exports, URL, Date, Map, Set, Buffer,
    require(id: string) {
      if (!Object.hasOwn(imports, id)) throw new Error(`RBN_UNLISTED_IMPORT:${relative}:${id}`);
      return imports[id];
    },
  });
  return module.exports;
}
export function rbnPackageRouterImports(forbidden: Forbidden) {
  return {
    "../../shared/packageSupplement": packageSupplement,
    "../services/operationReceipts": boundary(forbidden, ["canonicalRequestHash", "getOperationResult"]),
    "../services/memberOnboarding": boundary(forbidden, ["recordFirstPrealert"]),
    "../services/claimQueue": boundary(forbidden, ["requestMemberClaim", "submitMemberClaim"]),
  };
}
export function rbnRestImports(forbidden: Forbidden) {
  const centralProof = actualModule("./services/v402CentralProof.ts", {
    "node:crypto": { createHash }, "@trpc/server": { TRPCError }, zod: { z },
    "../../shared/paymentProof": paymentProof,
    "../db": boundary(forbidden, ["getShipmentById"]),
    "../storage": boundary(forbidden, ["storagePut", "toCloudinaryPublicId"]),
    "./mallCore": boundary(forbidden, ["database"]),
    "./paymentProofHistory": boundary(forbidden, ["readProofHistory", "checkProofAttempt", "currentProofEvent", "proofConflict"]),
    "./seaExpressSettlement": boundary(forbidden, ["assertSeaSettlementReady"]),
  });
  return {
    "../shared/invoiceReview": invoiceReview,
    "./services/v402CentralProof": centralProof,
    "./routers/notifications": { notificationsRouter: boundary(forbidden, ["createCaller"]) },
    "./routers/onboarding": { onboardingRouter: boundary(forbidden, ["createCaller"]) },
    "./routers/operationResults": { operationResultsRouter: boundary(forbidden, ["createCaller"]) },
    "./services/notificationChannels": boundary(forbidden, ["updateNotificationChannels"]),
  };
}
export function rbnAdminRouterImports(forbidden: Forbidden) {
  const lineDiagnostics = actualModule("./services/lineDiagnostics.ts", {
    "drizzle-orm": orm, zod: { z }, "@trpc/server": { TRPCError }, "../../drizzle/schema": schema,
    "../db": boundary(forbidden, ["getDb"]),
  });
  const cfReads = actualModule("./services/v402CFReads.ts", {
    zod: { z }, "drizzle-orm": orm, "@trpc/server": { TRPCError }, "../../drizzle/schema": schema,
    "./mallCore": boundary(forbidden, ["database"]),
    "./paymentProofHistory": boundary(forbidden, ["readProofHistoryBatch", "projectProofReview"]),
    "./paymentProofReceipt": boundary(forbidden, ["paymentProofReceipt"]),
    "./seaExpressSettlement": boundary(forbidden, ["readSeaSettlementContext"]),
    "./adminPermissionMatrix": boundary(forbidden, ["requireFullActor"]),
    "../../shared/packageSupplement": packageSupplement, "../../shared/paymentProof": paymentProof,
  });
  return {
    "../../../shared/paymentProof": paymentProof,
    "../../services/transferProofOperations": boundary(forbidden, ["transferProofOperation"]),
    "../../services/lineDiagnostics": lineDiagnostics,
    "../../services/shipmentFreshness": { readShipmentFreshness },
    "../../services/mallCore": boundary(forbidden, ["database"]),
    "../../services/v402CFReads": cfReads,
  };
}
