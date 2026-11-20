import ts from "typescript";
import { readFileSync } from "node:fs";
import { dirname, posix } from "node:path";
import { runInNewContext } from "node:vm";
import type { MallAdminInputs, MallAdminOutputs } from "../shared/mall";
import type { ShipmentCompletionInput, ShipmentCompletionResultDTO, ShipmentCompletionView } from "../shared/shipmentCompletion";

/** Contract of the actual admin API methods exercised through this isolated VM.
 * Shared DTOs cross this boundary, not the native app's compiler/alias graph. */
export interface PAAdminApiPort {
  mallOrders(input?: MallAdminInputs["orders"]): Promise<MallAdminOutputs["orders"]>;
  mallOrder(id: number): Promise<MallAdminOutputs["order"]>;
  shipments(input?: Record<string, unknown>): Promise<Record<string, unknown>[] | { items?: Record<string, unknown>[]; data?: Record<string, unknown>[]; total?: number; page?: number; limit?: number; hasMore?: boolean; nextCursor?: string | null; asOf?: string }>;
  shipmentCompletionInfo(shipmentId: number): Promise<ShipmentCompletionView>;
  confirmShipmentComplete(input: ShipmentCompletionInput, expectedAccess?: string): Promise<ShipmentCompletionResultDTO>;
  returnShipment(id: number, reason: string, publicReasonCode?: "REVIEW_RETURNED"): Promise<{ success: true }>;
  batchCancelShipments(ids: number[], reason: string, publicReasonCode?: "CUSTOMER_REQUEST_CANCEL"): Promise<{ cancelled: number[]; skipped: Array<{ id: number; code: string; reason: string }> }>;
}
export interface PAAdminApiModulePort { adminApi: PAAdminApiPort }

const root = "/home/ubuntu/piggy-admin-mobile";
const allowed = new Set([
  "src/admin/adminApi.ts", "src/admin/v402TokenLifecycle.ts", "src/admin/v402Transport.ts", "src/admin/v402Session.ts", "src/admin/v402ReceiptLookup.ts", "src/admin/v402OperationState.ts",
  "src/admin/AdminFullScreenForm.tsx", "src/admin/AdminShell.tsx", "src/admin/SeaExpressPackingForm.tsx", "src/admin/shipmentLifecycle.ts", "src/admin/shipmentOwner.ts", "src/admin/labels.ts", "src/admin/pagedListState.ts", "src/admin/urlSafety.ts",
  "src/admin/v411Proof.ts", // Pure proof guards; runtime dependency urlSafety.ts is already enumerated.
  "src/admin/v411ProofBatch.tsx", // Actual shipments dependency; all of its imports remain explicitly enumerated/injected.
  "src/admin/ao/state.ts", "src/admin/ao/api.ts", "src/admin/ao/components.tsx", "src/admin/ao/ShipmentProofReview.tsx", "src/admin/ao/receipts.ts",
  "src/admin/af/ProofTimeline.tsx", "src/admin/af/Reconciliation.tsx", "src/admin/af/financeModel.ts", "src/admin/af/useAfFocus.ts",
  "src/ui/useAutomaticReconciliation.ts", // Actual v402OperationState dependency; React remains an explicit host port.
  "src/ui/PiggyScreen.tsx", "src/ui/RecoverableSection.tsx", "src/ui/OperationFeedback.tsx", "src/ui/piggy.ts", "src/support/SupportSummary.tsx", "src/support/supportSummary.ts", "src/shared/shipmentFreshness.ts",
  "app/admin/mall-orders.tsx", "app/admin/shipments.tsx",
]);
/** Only enumerated source files execute. Native IO is explicitly injected and unknown modules fail closed. */
export function paAdminLoader(ports: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  const cache = new Map<string, { exports: any }>();
  const resolve = (id: string, file: string) => {
    const path = id.startsWith("@/") ? id.slice(2) : id.startsWith(".") ? posix.normalize(posix.join(dirname(file), id)) : id;
    return [path, `${path}.ts`, `${path}.tsx`].find(p => allowed.has(p));
  };
  const load = <T,>(file: string): T => {
    if (!allowed.has(file)) throw new Error(`PA_ADMIN_SOURCE_NOT_ALLOWED:${file}`);
    if (cache.has(file)) return cache.get(file)!.exports;
    const module = { exports: {} as any }; cache.set(file, module);
    const code = ts.transpileModule(readFileSync(`${root}/${file}`, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    runInNewContext(code, { module, exports: module.exports, console, Error, Date, Math, URL, URLSearchParams, encodeURIComponent, setTimeout, clearTimeout, process: { env: {} }, fetch: () => { throw new Error("PA_ADMIN_NETWORK_FORBIDDEN"); },
      require(id: string) {
        if (Object.hasOwn(ports, id)) return ports[id];
        const resolved = resolve(id, file);
        if (resolved && Object.hasOwn(ports, resolved)) return ports[resolved];
        if (resolved) return load(resolved);
        throw new Error(`PA_ADMIN_UNMOCKED_IMPORT:${file}:${id}`);
      }, ...extra,
    }, { filename: `${root}/${file}` });
    return module.exports;
  };
  return { load, provide(file: string, value: unknown) { ports[file] = value; cache.set(file, { exports: value }); } };
}
