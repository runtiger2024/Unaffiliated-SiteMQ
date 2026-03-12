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
import { packRequestsRouter } from "./routers/packRequests";

export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  packages: packagesRouter,
  shipments: shipmentsRouter,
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
  adminRoles: adminRolesRouter,
  impersonate: impersonateRouter,
  packageBoxes: packageBoxesRouter,
  packRequests: packRequestsRouter,
});

export type AppRouter = typeof appRouter;
