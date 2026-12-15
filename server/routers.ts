import { systemRouter } from "./_core/systemRouter";
import { router } from "./_core/trpc";
import { authRouter } from "./routers/auth";
import { packagesRouter } from "./routers/packages";
import { shipmentsRouter } from "./routers/shipments";
import { walletRouter } from "./routers/wallet";
import { recipientsRouter } from "./routers/recipients";
import { notificationsRouter } from "./routers/notifications";
import { publicRouter } from "./routers/public";
import { notesRouter } from "./routers/notes";
import { furnitureRouter } from "./routers/furniture";
import { adminRouter } from "./routers/admin";
import { calculatorRouter } from "./routers/calculator";
import { lineRouter } from "./routers/line";
import { invoiceRouter } from "./routers/invoice";
import { paymentRouter } from "./routers/payment";
import { referralRouter } from "./routers/referral";
import { memberLevelsRouter } from "./routers/memberLevels";
import { adminRolesRouter } from "./routers/adminRoles";
import { impersonateRouter } from "./routers/impersonate";
import { packageBoxesRouter } from "./routers/packageBoxes";
import { warehouseOverviewRouter } from "./routers/warehouseOverview";
import { warehouseRouter } from "./routers/warehouse";
import { memberSummaryRouter } from "./routers/memberSummary";
import { warehousesRouter } from "./routers/warehouses";
import { mallRouter } from "./routers/mall";
import { mallAdminRouter } from "./routers/mallAdmin";

import { onboardingRouter } from "./routers/onboarding";
import { operationResultsRouter } from "./routers/operationResults";
import { agentSubscriptionsRouter } from "./routers/agentSubscriptions";
import { completeStageRuntime,selectCompleteStageRuntime } from "./services/completeStageSelection";
import type {ApprovedCompleteStageBootstrap} from "./services/completeStageBootstrap";
import {paymentRefundCompletionRouter} from "./routers/paymentRefundCompletion";
import {warehouseCompletionRouter} from "./routers/warehouseCompletion";
import { warehouseOperationsRouter } from "./routers/warehouseOperations";
import { transportProtectionServiceRouter } from "./routers/transportProtectionService";
import { transportProtectionDraftRouter } from "./routers/transportProtectionDraft";
import { cashWalletRouter } from "./routers/cashWallet";
import { installCashWalletIntegration } from "./services/cashWalletComposition";
import { businessMembershipRouter } from "./routers/businessMembership";
import { proofTrackingRouter } from "./routers/proofTracking";
import { piggyCoinsRouter } from "./routers/piggyCoins";
import { installMallDeductionFunding } from "./services/mallDeductionPolicy";
import { mallZeroFulfillmentRouter } from "./routers/mallZeroFulfillment";

export function createApplicationRouter(runtime=completeStageRuntime) { installCashWalletIntegration(); installMallDeductionFunding(); return router({
  mallZeroFulfillment: mallZeroFulfillmentRouter,
  ...runtime.routers,
  paymentRefundCompletion:paymentRefundCompletionRouter,
  warehouseCompletion:warehouseCompletionRouter,

  transportProtectionDraft: transportProtectionDraftRouter,
  transportProtectionService: transportProtectionServiceRouter,
  onboarding: onboardingRouter,
  operationResults: operationResultsRouter,

  system: systemRouter,
  auth: authRouter,
  packages: packagesRouter,
  shipments: shipmentsRouter,
  businessMembership: businessMembershipRouter,
  proofTracking: proofTrackingRouter,
  piggyCoins: piggyCoinsRouter,
  cashWallet: cashWalletRouter,
  wallet: walletRouter,
  recipients: recipientsRouter,
  notifications: notificationsRouter,
  public: publicRouter,
  notes: notesRouter,
  furniture: furnitureRouter,
  admin: adminRouter,
  calculator: calculatorRouter,
  line: lineRouter,
  invoice: invoiceRouter,
  payment: paymentRouter,
  referral: referralRouter,
  memberLevels: memberLevelsRouter,
  memberSummary: memberSummaryRouter,
  adminRoles: adminRolesRouter,
  impersonate: impersonateRouter,
  packageBoxes: packageBoxesRouter,
  warehouseOverview: warehouseOverviewRouter,
  warehouse: warehouseRouter,
  warehouses: warehousesRouter,
  mall: mallRouter,
  mallAdmin: mallAdminRouter,
});
}

export let appRouter=createApplicationRouter();
export function configureApplicationRouter(input?:ApprovedCompleteStageBootstrap){appRouter=createApplicationRouter(selectCompleteStageRuntime(input));return {runtime:completeStageRuntime,router:appRouter};}
export type AppRouter = typeof appRouter;
