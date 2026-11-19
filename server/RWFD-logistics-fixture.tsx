import React from "react";
import { vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { RWFSourceHooks, createRWFRequire } from "./RWF-test-helper";
import { createRWFDSourceFixture, rwfdLoad, rwfdText } from "./RWFD-test-helper";
import * as session from "../client/src/lib/v402W0/session";
import * as photoDisplay from "../client/src/lib/packagePhotoDisplay";
import * as quickFilter from "../client/src/lib/packageQuickFilter";
import * as timeline from "../client/src/lib/shipmentTimelineDisplay";
import * as statuses from "../client/src/lib/statusMaps";
import * as formats from "../client/src/lib/format";
import * as packing from "../shared/seaExpressPacking";
import * as freshness from "../shared/shipmentFreshness";

export function rwfdLogisticsFixture() {
  const fixture = createRWFDSourceFixture(); const hooks = RWFSourceHooks({ ...fixture, createElement: React.createElement });
  session.observeWebSessionAccount(11);
  let query: any = { data: { data: [], total: 0 }, isLoading: false, isFetching: false, isError: false, refetch: vi.fn(async () => undefined) };
  let detail: any = null;
  const mutation = () => ({ isPending: false, mutateAsync: () => { throw new Error("RWFD_UNEXPECTED_PAGE_WRITE"); } });
  const getById = { useQuery: () => ({ data: detail, isFetching: false, refetch: query.refetch }), fetch: () => { throw new Error("RWFD_UNEXPECTED_DETAIL_FETCH"); } };
  const trpc: any = { useUtils: () => ({ packages: { getById, list: { invalidate: vi.fn(), fetch: async () => query.data } }, recipients: { list: { fetch: async () => [] } } }), packages: { list: { useQuery: () => query }, getById, create: { useMutation: mutation }, delete: { useMutation: mutation }, searchUnclaimed: { useQuery: () => ({ data: [] }) }, claim: { useMutation: mutation } }, public: { getDisclaimer: { useQuery: () => ({ data: { clauses: [] } }) } }, warehouses: { list: { useQuery: () => ({ data: [] }) } }, auth: { me: { useQuery: () => ({ data: { id: 11 } }) } }, operationResults: { get: { useQuery: () => ({ data: null }) } } };
  trpc.auth.emailVerifyStatus = { useQuery: () => ({ data: { verified: true } }) };
  trpc.public.setting = { useQuery: () => ({ data: null }) };
  trpc.shipments = { listServiceItems: { useQuery: () => ({ data: [] }) }, preview: { useMutation: mutation }, create: { useMutation: mutation } };
  const host = (name: string) => { const component = ({ children, ...props }: any) => React.createElement(name, props, children); Object.defineProperty(component, "name", { value: `RWFD${name}` }); return component; };
  const button = ({ children, busy, ...props }: any) => React.createElement("button", { ...props, disabled: props.disabled || busy }, children);
  const dialog = ({ open, children }: any) => open ? React.createElement("Dialog", {}, children) : null;
  const imports: Record<string, any> = { react: hooks, "@/contexts/LanguageContext": { useLanguage: () => ({ t: (s: string) => s }) }, "@/_core/hooks/useAuth": { useAuth: () => ({ user: { id: 11 }, sessionScope: session.getWebSession() }) }, "@/lib/trpc": { trpc }, "@/lib/v402W0/session": session,
    "@/lib/packagePhotoDisplay": photoDisplay, "@/lib/packageQuickFilter": quickFilter, "@/lib/shipmentTimelineDisplay": timeline, "@/lib/statusMaps": statuses, "@/lib/format": formats,
    "@shared/seaExpressPacking": packing, "@shared/shipmentFreshness": freshness,
    "@/components/PackagePhoto": { PackagePhoto: host("PackagePhoto"), PackagePhotoGroups: host("PackagePhotoGroups") },
    "@/components/UserDashboardLayout": { default: host("Layout") }, "@/components/WarehousePicker": { WarehousePicker: host("WarehousePicker") }, "@/components/ui/button": { Button: button },
    "@/hooks/useBillingCategoryLabel": { useBillingCategoryLabel: () => (v: string) => v },
    "@/components/completionUI": { MemberShipmentCompletion: host("MemberShipmentCompletion") }, "@/components/SeaExpressShipmentPacking": { SeaExpressPendingCreate: host("PendingCreate"), SeaExpressShipmentSummary: host("SeaExpressShipmentSummary") },
    "@/components/AddressInput": { AddressInput: host("AddressInput") }, "@/components/RemoteAreaBadge": { RemoteAreaBadge: host("RemoteAreaBadge") },
    "@/components/PrealertSteps": { PrealertSteps: host("PrealertSteps") }, "@/components/MeasurementGuide": { MeasurementGuide: host("MeasurementGuide") }, "@/components/ImageUpload": { ImageUpload: host("ImageUpload") },
    "@/components/StatusBadge": { StatusBadge: host("StatusBadge"), PaginationBar: host("PaginationBar") },
    "wouter": { useSearch: () => "", useLocation: () => ["", vi.fn()] }, "sonner": { toast: { error: vi.fn(), success: vi.fn() } },
    "html2canvas": { default: () => { throw new Error("RWFD_UNEXPECTED_CANVAS"); } }, "jspdf": { jsPDF: class { constructor() { throw new Error("RWFD_UNEXPECTED_PDF"); } } },
  };
  for (const [path, names] of Object.entries({ "ui/card": ["Card", "CardContent"], "ui/input": ["Input"], "ui/label": ["Label"], "ui/textarea": ["Textarea"], "ui/checkbox": ["Checkbox"], "ui/slider": ["Slider"], "ui/select": ["Select", "SelectContent", "SelectItem", "SelectTrigger", "SelectValue"], "ui/alert-dialog": ["AlertDialog", "AlertDialogContent", "AlertDialogHeader", "AlertDialogTitle", "AlertDialogDescription", "AlertDialogFooter", "AlertDialogAction"], "ui/dialog": ["Dialog", "DialogContent", "DialogHeader", "DialogTitle", "DialogTrigger", "DialogFooter", "DialogClose", "DialogDescription"] })) imports[`@/components/${path}`] = Object.fromEntries(names.map(name => [name, ["Dialog", "AlertDialog"].includes(name) ? dialog : name === "Input" ? host("input") : host(name)]));
  const iconNames = new Set<string>();
  for (const file of ["Packages", "Shipments"]) {
    const path = `/home/ubuntu/piggy-code-review/client/src/pages/dashboard/${file}.tsx`, tree = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    for (const node of tree.statements) if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && node.moduleSpecifier.text === "lucide-react" && node.importClause?.namedBindings && ts.isNamedImports(node.importClause.namedBindings)) for (const element of node.importClause.namedBindings.elements) iconNames.add(element.name.text);
  }
  imports["lucide-react"] = Object.fromEntries(Array.from(iconNames).map(name => [name, host(name)]));
  const window: any = { location: { href: "https://example.invalid/dashboard/packages?prealert=1&keep=yes#anchor" }, history: { state: { original: true }, replaceState: vi.fn() }, addEventListener() {}, removeEventListener() {} };
  const document = { addEventListener() {}, removeEventListener() {}, visibilityState: "visible" };
  const requireSource = createRWFRequire(imports, { window, document });
  const components = requireSource("@/lib/v402WS/components");
  imports["@/lib/v402WS/components"] = { ...components, ShipmentProofPanel: host("ShipmentProofPanel") };
  imports["@/components/v402WP/SupplementDialog"] = { SupplementDialog: host("SupplementDialog") };
  imports["@/components/v402WP/ClaimProgress"] = { ClaimProgress: host("ClaimProgress") };
  imports["./Shipments"] = { CreateShipmentWizard: host("CreateShipmentWizard") };
  const recipients = rwfdLoad("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Recipients.tsx", imports, { window, document });
  const packages = rwfdLoad("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Packages.tsx", imports, { window, document });
  const shipments = rwfdLoad("/home/ubuntu/piggy-code-review/client/src/pages/dashboard/Shipments.tsx", imports, { window, document });
  return { fixture, packages, shipments, recipients, components, imports, window, document, setQuery: (next: any) => { query = { ...query, ...next }; }, setDetail: (next: any) => { detail = next; }, renderPackages: () => fixture.render(React.createElement(packages.default)), renderDetail: (value: any) => fixture.render(React.createElement(shipments.ShipmentDetail, { detail: value })), text: (nodes: any[]) => nodes.map(rwfdText).join(" ") };
}
