import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import LineFloatingButton from "@/components/LineFloatingButton";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { LanguageProvider } from "./contexts/LanguageContext";
import { ImpersonationBanner } from "./components/ImpersonationBanner";
import { EmailRequiredModal } from "./components/EmailRequiredModal";
import { lazy, Suspense, useSyncExternalStore } from "react";
import { Loader2 } from "lucide-react";
import { WebConnectivityFeedback } from "./components/OperationFeedback";
import { MemberFeatureGate, HiddenMemberFeature } from "./components/MemberFeatureGate";
import { getWebSession, subscribeWebSession } from "./lib/v402W0/session";

// Public pages
const Home = lazy(() => import("./pages/Home"));
const Quote = lazy(() => import("./pages/Quote"));
const About = lazy(() => import("./pages/About"));
const NewsPage = lazy(() => import("./pages/News"));
const Mall = lazy(() => import("./pages/mall/Mall"));
const MallProduct = lazy(() => import("./pages/mall/Product"));
const MallCart = lazy(() => import("./pages/mall/Cart"));
const MallCheckout = lazy(() => import("./pages/mall/Checkout"));
const MallOrders = lazy(() => import("./pages/mall/Orders"));
const MallOrderDetail = lazy(() => import("./pages/mall/OrderDetail"));
const MallWishlist = lazy(() => import("./pages/mall/Wishlist"));
const MemberOnboarding = lazy(() => import("./components/MemberOnboarding"));
const AdminReconciliation = lazy(() => import("./pages/admin/v394/WMReconciliation"));
// User dashboard pages
const Dashboard = lazy(() => import("./pages/dashboard/Dashboard"));
const Packages = lazy(() => import("./pages/dashboard/Packages"));
const Shipments = lazy(() => import("./pages/dashboard/Shipments"));
const Wallet = lazy(() => import("./pages/dashboard/Wallet"));
const AgentSubscription = lazy(() => import("./pages/dashboard/AgentSubscription"));
const AgentRewards = lazy(() => import("./pages/dashboard/AgentRewards"));
const PrivateVerification = lazy(() => import("./pages/dashboard/PrivateVerification"));
const InviteCampaign = lazy(() => import("./pages/dashboard/InviteCampaign"));
const SeaExpressQuote = lazy(() => import("./pages/dashboard/SeaExpressQuote"));
const TransportProtectionCandidate = lazy(() => import("./pages/dashboard/TransportProtectionCandidate"));
const AdminTransportProtectionCandidate = lazy(() => import("./pages/admin/AdminTransportProtectionCandidate"));
const TransportProtectionDraft = lazy(() => import("./pages/dashboard/TransportProtectionDraft"));
const Recipients = lazy(() => import("./pages/dashboard/Recipients"));
const Notifications = lazy(() => import("./pages/dashboard/Notifications"));
const Profile = lazy(() => import("./pages/dashboard/Profile"));
const Furniture = lazy(() => import("./pages/dashboard/Furniture"));
const Notes = lazy(() => import("./pages/dashboard/Notes"));
const Invoices = lazy(() => import("./pages/dashboard/Invoices"));
const Payments = lazy(() => import("./pages/dashboard/Payments"));
const Referral = lazy(() => import("./pages/dashboard/Referral"));
const ClaimPackage = lazy(() => import("./pages/dashboard/ClaimPackage"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));

// Admin pages
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminPackages = lazy(() => import("./pages/admin/AdminPackages"));
const AdminShipments = lazy(() => import("./pages/admin/AdminShipments"));
const AdminUsers = lazy(() => import("./pages/admin/AdminUsers"));
const AdminMallProducts = lazy(() => import("./pages/admin/AdminMallProducts"));
const AdminMallOrders = lazy(() => import("./pages/admin/AdminMallOrders"));
const AdminWarehouses = lazy(() => import("./pages/admin/AdminWarehouses"));
const AdminWallet = lazy(() => import("./pages/admin/AdminWallet"));
const AdminAgentSubscriptions = lazy(() => import("./pages/admin/AdminAgentSubscriptions"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminAgentRewards = lazy(() => import("./pages/admin/AdminAgentRewards"));
const AdminPrivateVerification = lazy(() => import("./pages/admin/AdminPrivateVerification"));
const AdminInviteCampaigns = lazy(() => import("./pages/admin/AdminInviteCampaigns"));
const AdminWarehouseOperations = lazy(() => import("./pages/admin/AdminWarehouseOperations"));
const AdminTransportProtection = lazy(() => import("./pages/admin/AdminTransportProtection"));
const AdminNews = lazy(() => import("./pages/admin/AdminNews"));
const AdminFaq = lazy(() => import("./pages/admin/AdminFaq"));
const AdminFurniture = lazy(() => import("./pages/admin/AdminFurniture"));
const AdminNotes = lazy(() => import("./pages/admin/AdminNotes"));
const AdminRates = lazy(() => import("./pages/admin/AdminRates"));
const AdminUnclaimed = lazy(() => import("./pages/admin/AdminUnclaimed"));
const AdminLogs = lazy(() => import("./pages/admin/AdminLogs"));
const AdminLineBroadcast = lazy(() => import("./pages/admin/AdminLineBroadcast"));
const AdminLineSettings = lazy(() => import("./pages/admin/AdminLineSettings"));
const AdminStaticContent = lazy(() => import("./pages/admin/AdminStaticContent"));
const AdminServiceItems = lazy(() => import("./pages/admin/AdminServiceItems"));
const AdminInvoices = lazy(() => import("./pages/admin/AdminInvoices"));
const AdminPayments = lazy(() => import("./pages/admin/AdminPayments"));
const AdminPaymentRefundCompletion=lazy(()=>import("./pages/admin/AdminPaymentRefundCompletion"));
const AdminTransportProtectionOperations=lazy(()=>import("./pages/admin/AdminTransportProtectionOperations"));
const TransportProtectionOperations=lazy(()=>import("./pages/dashboard/TransportProtectionOperations"));
const AdminTransfers = lazy(() => import("./pages/admin/AdminTransfers"));
const AdminReferrals = lazy(() => import("./pages/admin/AdminReferrals"));
const AdminEcpaySettings = lazy(() => import("./pages/admin/AdminEcpaySettings"));
const AdminInvoiceSettings = lazy(() => import("./pages/admin/AdminInvoiceSettings"));
const AdminMemberLevels = lazy(() => import("./pages/admin/AdminMemberLevels"));
const AdminRoles = lazy(() => import("./pages/admin/AdminRoles"));
const AdminPiggyCoins = lazy(() => import("./pages/admin/AdminPiggyCoins"));
const WarehouseScan = lazy(() => import("./pages/admin/WarehouseScan"));
const WarehouseFind = lazy(() => import("./pages/admin/WarehouseFind"));
const AdminProductLinks = lazy(() => import("./pages/admin/AdminProductLinks"));
const Privacy = lazy(() => import("./pages/Privacy"));
const AccountDeletion = lazy(() => import("./pages/AccountDeletion"));
const PaymentResult = lazy(() => import("./pages/PaymentResult"));

function LoadingFallback() {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-3 items-center justify-center min-h-screen text-base leading-6">
      <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-primary" />
      <p>正在載入頁面，請稍候…</p>
    </div>
  );
}

function Router() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <Switch>
        {/* Public pages */}
        <Route path="/" component={Home} />
        <Route path="/quote" component={Quote} />
        <Route path="/about" component={About} />
        <Route path="/news" component={NewsPage} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/account-deletion" component={AccountDeletion} />
        <Route path="/mall" component={Mall} />
        <Route path="/mall/product/:id" component={MallProduct} />
        <Route path="/mall/cart" component={MallCart} />
        <Route path="/mall/checkout" component={MallCheckout} />
        <Route path="/mall/orders" component={MallOrders} />
        <Route path="/mall/orders/:id" component={MallOrderDetail} />
        <Route path="/mall/wishlist" component={MallWishlist} />

        {/* User dashboard */}
        <Route path="/dashboard" component={Dashboard} />
        <Route path="/dashboard/onboarding" component={MemberOnboarding} />
        <Route path="/dashboard/packages" component={Packages} />
        <Route path="/dashboard/shipments" component={Shipments} />
        <Route path="/dashboard/wallet" component={Wallet} />
        <Route path="/dashboard/agent-subscription"><MemberFeatureGate feature="agentSubscriptionEnabled"><AgentSubscription /></MemberFeatureGate></Route>
        <Route path="/dashboard/agent-rewards"><MemberFeatureGate feature="agentLeaderboardEnabled"><AgentRewards /></MemberFeatureGate></Route>
        <Route path="/dashboard/private-verification"><MemberFeatureGate feature="agentWithdrawalEnabled"><PrivateVerification /></MemberFeatureGate></Route>
        <Route path="/dashboard/invite-campaign"><MemberFeatureGate feature="inviteCampaignEnabled"><InviteCampaign /></MemberFeatureGate></Route>
        <Route path="/dashboard/sea-express-quote"><MemberFeatureGate feature="seaExpressQuoteEnabled"><SeaExpressQuote /></MemberFeatureGate></Route>
        <Route path="/dashboard/transport-protection-operations" component={HiddenMemberFeature} />
        <Route path="/dashboard/transport-protection-candidate" component={HiddenMemberFeature} />
        <Route path="/dashboard/transport-protection" component={HiddenMemberFeature} />
        <Route path="/dashboard/recipients" component={Recipients} />
        <Route path="/dashboard/notifications" component={Notifications} />
        <Route path="/dashboard/profile" component={Profile} />
        <Route path="/dashboard/furniture" component={Furniture} />
        <Route path="/dashboard/notes" component={Notes} />
        <Route path="/dashboard/invoices" component={Invoices} />
        <Route path="/dashboard/payments" component={Payments} />
        <Route path="/dashboard/referral" component={Referral} />
        <Route path="/dashboard/claim-package" component={ClaimPackage} />
        <Route path="/payment/result" component={PaymentResult} />
        <Route path="/verify-email" component={VerifyEmail} />
        <Route path="/forgot-password" component={ForgotPassword} />
        <Route path="/reset-password" component={ResetPassword} />

        {/* Admin pages */}
        <Route path="/admin" component={AdminDashboard} />
        <Route path="/admin/packages" component={AdminPackages} />
        <Route path="/admin/shipments" component={AdminShipments} />
        <Route path="/admin/users" component={AdminUsers} />
        <Route path="/admin/mall/products" component={AdminMallProducts} />
        <Route path="/admin/mall/orders" component={AdminMallOrders} />
        <Route path="/admin/reconciliation" component={AdminReconciliation} />
        <Route path="/admin/warehouses" component={AdminWarehouses} />
        <Route path="/admin/wallet" component={AdminWallet} />
        <Route path="/admin/agent-subscriptions" component={AdminAgentSubscriptions} />
        <Route path="/admin/agent-rewards" component={AdminAgentRewards} />
        <Route path="/admin/private-verification" component={AdminPrivateVerification} />
        <Route path="/admin/invite-campaigns" component={AdminInviteCampaigns} />
        <Route path="/admin/warehouse-operations" component={AdminWarehouseOperations} />
        <Route path="/admin/transport-protection-candidate" component={AdminTransportProtectionCandidate} />
        <Route path="/admin/transport-protection" component={AdminTransportProtection} />
        <Route path="/admin/settings" component={AdminSettings} />
        <Route path="/admin/news" component={AdminNews} />
        <Route path="/admin/faq" component={AdminFaq} />
        <Route path="/admin/furniture" component={AdminFurniture} />
        <Route path="/admin/notes" component={AdminNotes} />
        <Route path="/admin/rates" component={AdminRates} />
        <Route path="/admin/unclaimed" component={AdminUnclaimed} />
        <Route path="/admin/logs" component={AdminLogs} />
        <Route path="/admin/line-broadcast" component={AdminLineBroadcast} />
        <Route path="/admin/line-settings" component={AdminLineSettings} />
        <Route path="/admin/static-content" component={AdminStaticContent} />
        <Route path="/admin/service-items" component={AdminServiceItems} />
        <Route path="/admin/invoices" component={AdminInvoices} />
        <Route path="/admin/payments" component={AdminPayments} />
        <Route path="/admin/payment-refund-completion" component={AdminPaymentRefundCompletion} />
        <Route path="/admin/transport-protection-operations" component={AdminTransportProtectionOperations} />
        <Route path="/admin/transfers" component={AdminTransfers} />
        <Route path="/admin/referrals" component={AdminReferrals} />
        <Route path="/admin/ecpay-settings" component={AdminEcpaySettings} />
        <Route path="/admin/invoice-settings" component={AdminInvoiceSettings} />
        <Route path="/admin/member-levels" component={AdminMemberLevels} />
        <Route path="/admin/roles" component={AdminRoles} />
        <Route path="/admin/piggy-coins" component={AdminPiggyCoins} />
        <Route path="/admin/warehouse-scan" component={WarehouseScan} />
        <Route path="/admin/warehouse-find" component={WarehouseFind} />
        <Route path="/admin/product-links" component={AdminProductLinks} />

        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </Suspense>
  );
}

function App() {
  const session = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return (
    <ErrorBoundary resetKey={session.epoch}>
      <LanguageProvider>
        <ThemeProvider defaultTheme="light">
          <TooltipProvider>
            <Toaster richColors />
            <WebConnectivityFeedback />
            <ImpersonationBanner />
            <EmailRequiredModal />
            <ErrorBoundary key={session.epoch} resetKey={session.epoch}><Router /></ErrorBoundary>
            <LineFloatingButton />
          </TooltipProvider>
        </ThemeProvider>
      </LanguageProvider>
    </ErrorBoundary>
  );
}

export default App;
