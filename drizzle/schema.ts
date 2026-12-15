import {
  integer,
  bigint,
  pgEnum,
  pgTable,
  text,
  timestamp,
  varchar,
  boolean,
  json,
  jsonb,
  uuid,
  primaryKey,
  real,
  numeric,
  uniqueIndex,
  index,
  serial,
  check,
  foreignKey,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { MallOrderStatus, MallPaymentStatus, MallFulfillmentStatus, MallExtraChargeStatus, MallQuoteStatus, MallReturnStatus, MallInvoiceStatus, DeliveryMode, SaleMode, RecipientSnapshot, InvoiceSnapshot, MallOrderItemSnapshot } from "../shared/mall";
import type { MallPromotionType } from "../shared/mallV397Pricing";
import type { MallMemberSnapshot } from "../shared/mallV397Checkout";
import type { MallItemProgressStatus, ShipmentCompletionActorRole } from "../shared/mallV397Lifecycle";
import type { MallInvoiceIntentPayload, MallInvoiceIntentState } from "../shared/mallV397Invoice";
import type { WarehouseSnapshot } from "../shared/warehouse";

// 大改版候選擴充；正式 DDL 需另行授權及結構驗收。
export * from "./extensions/membership";
export * from "./extensions/proofTracking";
export * from "./extensions/mall-deductions";
export * from "./extensions/piggyCoins";

// ─── Enums ───
export const roleEnum = pgEnum("role", ["user", "admin"]);
export const broadcastTargetTypeEnum = pgEnum("broadcast_target_type", ["all", "specific", "level"]);
export const broadcastStatusEnum = pgEnum("broadcast_status", ["draft", "sending", "sent", "failed"]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["issued", "voided", "allowance", "error"]);
export const invoiceAllowanceStatusEnum = pgEnum("invoice_allowance_status", ["issued", "voided", "error"]);
export const paymentRelatedTypeEnum = pgEnum("payment_related_type", ["shipment", "wallet_topup", "furniture"]);
export const paymentMethodEnum = pgEnum("payment_method", ["credit_card", "atm", "cvs_code", "barcode", "transfer", "newebpay_credit", "newebpay_vacc", "newebpay_cvs", "sinopac_credit", "sinopac_vacc"]);
export const paymentStatusEnum = pgEnum("payment_status", ["pending", "paid", "failed", "refunded", "expired"]);
export const bankTransferStatusEnum = pgEnum("bank_transfer_status", ["pending", "reviewing", "approved", "rejected"]);
export const referralRewardTypeEnum = pgEnum("referral_reward_type", ["signup", "first_shipment", "shipment"]);
export const referralRewardStatusEnum = pgEnum("referral_reward_status", ["pending", "credited", "expired"]);
export const linePushLogStatusEnum = pgEnum("line_push_log_status", ["sent", "failed", "disabled"]);

// ─── 1. Users ───
export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    openId: varchar("openId", { length: 64 }).notNull().unique(),
    piggyId: varchar("piggyId", { length: 64 }).unique(),
    email: varchar("email", { length: 320 }),
    invoiceEmail: varchar("invoiceEmail", { length: 320 }), // delivery only; never identity/ownership verification
    passwordHash: text("passwordHash"), // for email+password login
    name: text("name"),
    avatar: text("avatar"),
    phone: varchar("phone", { length: 32 }),
    defaultAddress: text("defaultAddress"),
    defaultTaxId: varchar("defaultTaxId", { length: 32 }),
    defaultInvoiceTitle: varchar("defaultInvoiceTitle", { length: 128 }),
    permissions: json("permissions").$type<string[]>(),
    isActive: boolean("isActive").default(true).notNull(),
    loginMethod: varchar("loginMethod", { length: 64 }),
    role: roleEnum("role").default("user").notNull(),
    level: varchar("level", { length: 16 }).default("NORMAL").notNull(),
    memberNo: varchar("memberNo", { length: 16 }).unique(),
    referralCode: varchar("referralCode", { length: 32 }).unique(),
    referrerId: integer("referrerId"),
    lineUserId: varchar("lineUserId", { length: 128 }),
    lineDisplayName: varchar("lineDisplayName", { length: 128 }),
    linePictureUrl: text("linePictureUrl"),
    lineLinkedAt: timestamp("lineLinkedAt"),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    emailVerifyToken: varchar("emailVerifyToken", { length: 128 }),
    emailVerifyExpiry: timestamp("emailVerifyExpiry"),
    passwordResetToken: varchar("passwordResetToken", { length: 128 }),
    passwordResetExpiry: timestamp("passwordResetExpiry"),
    notificationPrefs: json("notificationPrefs").$type<Record<string, boolean>>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
    lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  },
  (t) => [
    index("users_createdAt_idx").on(t.createdAt),
    index("users_isActive_idx").on(t.isActive, t.createdAt),
  ]
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// Additive candidate: public.users."ordinaryReferralBindingSnapshot" jsonb NULL.
// Deliberately not part of the default users projection before separately authorized DDL:
// Drizzle select(users) would otherwise break ordinary sharing/auth when the column is absent.
// Internal first-binding writer probes pg_attribute and uses explicit same-TX SQL only.
export const ordinaryReferralBindingCandidateColumns = {
  ordinaryReferralBindingSnapshot: jsonb("ordinaryReferralBindingSnapshot").$type<{
    version: 1; ownerId: number; customerId: number; relationKey: string; referredAt: string;
    evidenceReference: string; newCustomer: boolean; policyStartsAt: string | null;
    policyRevision: number | null; originalOrdinaryEarningApproved: boolean;
  }>(),
};

// ─── External login identities ───
// `users.id` remains the business owner for packages, shipments, wallets and invoices.
// Provider subjects are never merged based on email alone.
export const userExternalIdentities = pgTable(
  "user_external_identities",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    provider: varchar("provider", { length: 32 }).notNull(),
    subject: varchar("subject", { length: 255 }).notNull(),
    emailAtVerification: varchar("emailAtVerification", { length: 320 }),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    lastUsedAt: timestamp("lastUsedAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("user_external_identities_provider_subject_unique").on(t.provider, t.subject),
    uniqueIndex("user_external_identities_user_provider_unique").on(t.userId, t.provider),
    index("user_external_identities_userId_idx").on(t.userId),
  ]
);

// ─── App refresh token sessions (native iOS/Android only) ───
// Tokens themselves are never stored; tokenHash is SHA-256(token).
export const appRefreshTokens = pgTable(
  "app_refresh_tokens",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    tokenHash: varchar("tokenHash", { length: 64 }).notNull().unique(),
    familyId: varchar("familyId", { length: 64 }).notNull(),
    deviceName: varchar("deviceName", { length: 128 }),
    expiresAt: timestamp("expiresAt").notNull(),
    revokedAt: timestamp("revokedAt"),
    lastUsedAt: timestamp("lastUsedAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("app_refresh_tokens_userId_idx").on(t.userId, t.revokedAt),
    index("app_refresh_tokens_familyId_idx").on(t.familyId),
    index("app_refresh_tokens_expiresAt_idx").on(t.expiresAt),
  ]
);

// ─── Native OAuth handoffs (short-lived, one-time exchange codes) ───
// Neither access tokens nor refresh tokens are ever included in a deep link.
export const appOAuthHandoffs = pgTable(
  "app_oauth_handoffs",
  {
    id: serial("id").primaryKey(),
    provider: varchar("provider", { length: 16 }).notNull(),
    stateHash: varchar("stateHash", { length: 64 }).notNull().unique(),
    codeHash: varchar("codeHash", { length: 64 }).unique(),
    redirectUri: varchar("redirectUri", { length: 256 }).notNull(),
    deviceName: varchar("deviceName", { length: 128 }),
    refCode: varchar("refCode", { length: 32 }),
    intent: varchar("intent", { length: 24 }).notNull().default("login"),
    initiatorUserId: integer("initiatorUserId"),
    oauthVerifier: varchar("oauthVerifier", { length: 256 }),
    oauthNonce: varchar("oauthNonce", { length: 256 }),
    userId: integer("userId"),
    expiresAt: timestamp("expiresAt").notNull(),
    consumedAt: timestamp("consumedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("app_oauth_handoffs_provider_expiresAt_idx").on(t.provider, t.expiresAt),
    index("app_oauth_handoffs_userId_idx").on(t.userId, t.consumedAt),
    index("app_oauth_handoffs_initiatorUserId_idx").on(t.initiatorUserId, t.expiresAt),
  ]
);

// ─── App push device tokens (native iOS/Android only) ───
export const appPushDevices = pgTable(
  "app_push_devices",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    expoPushToken: varchar("expoPushToken", { length: 256 }).notNull().unique(),
    platform: varchar("platform", { length: 16 }).notNull(),
    deviceName: varchar("deviceName", { length: 128 }),
    revokedAt: timestamp("revokedAt"),
    lastSeenAt: timestamp("lastSeenAt").defaultNow().notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [index("app_push_devices_userId_idx").on(t.userId, t.revokedAt)]
);

// ─── 2. Packages ───
export const packages = pgTable(
  "packages",
  {
    id: serial("id").primaryKey(),
    trackingNumber: varchar("trackingNumber", { length: 128 }).notNull().unique(),
    productName: varchar("productName", { length: 256 }).notNull(),
    quantity: integer("quantity").default(1).notNull(),
    note: text("note"),
    productUrl: text("productUrl"),
    modelNumber: varchar("modelNumber", { length: 128 }),
    spec: text("spec"),
    productImages: json("productImages").$type<string[]>(),
    warehouseImages: json("warehouseImages").$type<string[]>(),
    warehouseThumbnails: json("warehouseThumbnails").$type<string[]>(),
    status: varchar("status", { length: 32 }).default("PENDING").notNull(),
    arrivedBoxesJson: json("arrivedBoxesJson").$type<any[]>(),
    totalCalculatedFee: real("totalCalculatedFee"),
    warehouseRemark: text("warehouseRemark"),
    shelfLocation: varchar("shelfLocation", { length: 80 }),
    claimProof: text("claimProof"),
    exceptionStatus: varchar("exceptionStatus", { length: 32 }),
    exceptionNote: text("exceptionNote"),
    billingCategory: varchar("billingCategory", { length: 64 }),
    claimReviewStatus: varchar("claimReviewStatus", { length: 32 }),
    claimInfoRevision: integer("claimInfoRevision").default(0).notNull(),
    claimRequestedAt: timestamp("claimRequestedAt", { withTimezone: true }),
    claimInfoSubmittedAt: timestamp("claimInfoSubmittedAt", { withTimezone: true }),
    claimInfoReviewedAt: timestamp("claimInfoReviewedAt", { withTimezone: true }),
    claimReviewedBy: integer("claimReviewedBy").references(() => users.id, { onDelete: "set null" }),
    claimPublicRejectReason: text("claimPublicRejectReason"),
    userId: integer("userId").notNull(),
    shipmentId: integer("shipmentId"),
    warehouseId: integer("warehouseId").references((): AnyPgColumn => warehouses.id, { onDelete: "restrict" }),
    sourceOrderId: integer("sourceOrderId").references((): AnyPgColumn => mallOrders.id, { onDelete: "restrict" }),
    sourceOrderItemId: integer("sourceOrderItemId").references((): AnyPgColumn => mallOrderItems.id, { onDelete: "restrict" }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    check("v402_packages_claim_revision_check", sql`${t.claimInfoRevision} >= 0`),
    index("packages_userId_idx").on(t.userId),
    index("packages_shipmentId_idx").on(t.shipmentId),
    index("packages_status_idx").on(t.status, t.createdAt),
    index("packages_userId_status_idx").on(t.userId, t.status),
    index("packages_warehouseId_status_idx").on(t.warehouseId, t.status),
    uniqueIndex("packages_sourceOrderItemId_unique").on(t.sourceOrderItemId),
    foreignKey({ name: "packages_mall_item_order_fk", columns: [t.sourceOrderItemId, t.sourceOrderId], foreignColumns: [mallOrderItems.id, mallOrderItems.orderId] }).onDelete("restrict"),
    foreignKey({ name: "packages_mall_item_warehouse_fk", columns: [t.sourceOrderItemId, t.warehouseId], foreignColumns: [mallOrderItems.id, mallOrderItems.warehouseId] }).onDelete("restrict"),
    check("packages_mall_source_check", sql`${t.sourceOrderItemId} IS NULL OR (${t.sourceOrderId} IS NOT NULL AND ${t.warehouseId} IS NOT NULL)`),
  ]
);

export type Package = typeof packages.$inferSelect;
export type InsertPackage = typeof packages.$inferInsert;

// ─── 3. Shipments ───
export const shipments = pgTable(
  "shipments",
  {
    id: serial("id").primaryKey(),
    shipmentNo: varchar("shipmentNo", { length: 64 }).unique(),
    numberScheme: varchar("numberScheme", { length: 32 }),
    taipeiBusinessDate: varchar("taipeiBusinessDate", { length: 10 }),
    dailySequence: integer("dailySequence"),
    recipientName: varchar("recipientName", { length: 128 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    shippingAddress: text("shippingAddress").notNull(),
    idNumber: varchar("idNumber", { length: 32 }).notNull(),
    taxId: varchar("taxId", { length: 32 }),
    invoiceTitle: varchar("invoiceTitle", { length: 128 }),
    note: text("note"),
    adminNote: text("adminNote"),
    additionalServices: json("additionalServices").$type<Record<string, any>>(),
    deliveryLocationRate: real("deliveryLocationRate"),
    deliveryLocationName: varchar("deliveryLocationName", { length: 64 }),
    status: varchar("status", { length: 32 }).default("AWAITING_REVIEW").notNull(),
    revision: integer("revision").default(1).notNull(),
    deliveredAt: timestamp("deliveredAt", { withTimezone: true }),
    completedAt: timestamp("completedAt", { withTimezone: true }),
    completedBy: integer("completedBy").references(() => users.id, { onDelete: "restrict" }),
    completedByRole: varchar("completedByRole", { length: 16 }).$type<ShipmentCompletionActorRole>(),
    completionRequestKey: varchar("completionRequestKey", { length: 128 }),
    // Candidate only: unconstrained numeric preserves legacy real::text values,
    // including non-cent historical residue. New COIN_V1 uses immutable cents
    // snapshots and verifies exact numeric text readback in the same transaction.
    totalCost: numeric("totalCost", { mode: "number" }),
    totalWeight: real("totalWeight").default(0),
    totalCbm: real("totalCbm").default(0),
    totalCai: real("totalCai").default(0),
    packageCount: integer("packageCount").default(0),
    trackingNumberTW: varchar("trackingNumberTW", { length: 128 }),
    paymentProof: text("paymentProof"),
    paymentProofUploadedAt: timestamp("paymentProofUploadedAt"),
    carrierType: varchar("carrierType", { length: 32 }).default("專車派送"),
    carrierId: varchar("carrierId", { length: 64 }),
    loadingDate: timestamp("loadingDate"),
    containerDate: timestamp("containerDate"),  // 自動記錄狀態變更為 PROCESSING 的時間（裝櫃日期）
    feeAdjustNote: text("feeAdjustNote"),
    originalFee: real("originalFee"),
    returnReason: text("returnReason"),
    invoiceNumber: varchar("invoiceNumber", { length: 64 }),
    invoiceDate: timestamp("invoiceDate"),
    invoiceRandomCode: varchar("invoiceRandomCode", { length: 16 }),
    invoiceStatus: varchar("invoiceStatus", { length: 32 }),
    productUrl: text("productUrl"),
    shipmentProductImages: json("shipmentProductImages").$type<string[]>(),
    paymentMethod: varchar("paymentMethod", { length: 32 }),
    pointsUsed: numeric("pointsUsed", { precision: 12, scale: 2 }).default("0"),
    pointsDiscount: numeric("pointsDiscount", { precision: 12, scale: 2 }).default("0"),
    paymentSurcharge: numeric("paymentSurcharge", { precision: 12, scale: 2 }).default("0"),
    breakdownJson: json("breakdownJson").$type<any>(),
    transactionId: integer("transactionId").unique(),
    appRequestKey: varchar("appRequestKey", { length: 128 }),
    userId: integer("userId").notNull(),
    disclaimerAgreedAt: timestamp("disclaimerAgreedAt"),
    warehouseId: integer("warehouseId").references((): AnyPgColumn => warehouses.id, { onDelete: "restrict" }),
    sourceOrderId: integer("sourceOrderId").references((): AnyPgColumn => mallOrders.id, { onDelete: "restrict" }),
    sourceOrderItemId: integer("sourceOrderItemId").references((): AnyPgColumn => mallOrderItems.id, { onDelete: "restrict" }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    check("shipments_revision_check", sql`${t.revision} > 0`),
    check("shipments_completion_check", sql`(${t.completedAt} IS NULL AND ${t.completedBy} IS NULL AND ${t.completedByRole} IS NULL AND ${t.completionRequestKey} IS NULL) OR (${t.completedAt} IS NOT NULL AND ${t.completedBy} IS NOT NULL AND ${t.completedByRole} IS NOT NULL AND ${t.completedByRole} IN ('MEMBER','STAFF') AND ${t.completionRequestKey} IS NOT NULL AND ${t.status} = 'DELIVERED' AND ${t.deliveredAt} IS NOT NULL AND ${t.completedAt} >= ${t.deliveredAt})`),
    index("shipments_completion_idx").on(t.userId, t.completedAt),
    index("shipments_userId_idx").on(t.userId),
    index("shipments_status_idx").on(t.status),
    index("shipments_userId_status_idx").on(t.userId, t.status),
    index("shipments_createdAt_idx").on(t.createdAt),
    uniqueIndex("shipments_taipeiBusinessDate_dailySequence_unique").on(t.taipeiBusinessDate, t.dailySequence),
    uniqueIndex("shipments_userId_appRequestKey_unique").on(t.userId, t.appRequestKey),
    index("shipments_warehouseId_status_idx").on(t.warehouseId, t.status),
    index("shipments_sourceOrderId_idx").on(t.sourceOrderId),
    foreignKey({ name: "shipments_mall_item_order_fk", columns: [t.sourceOrderItemId, t.sourceOrderId], foreignColumns: [mallOrderItems.id, mallOrderItems.orderId] }).onDelete("restrict"),
    check("shipments_mall_source_check", sql`${t.sourceOrderItemId} IS NULL OR (${t.sourceOrderId} IS NOT NULL AND ${t.warehouseId} IS NOT NULL)`),
  ]
);

export type Shipment = typeof shipments.$inferSelect;
export type InsertShipment = typeof shipments.$inferInsert;

// ─── 3a. Shipment status events ───
// Immutable history for client timelines, operational audits and reliable notification recovery.
export const shipmentStatusEvents = pgTable(
  "shipment_status_events",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipmentId").notNull(),
    userId: integer("userId").notNull(),
    previousStatus: varchar("previousStatus", { length: 32 }),
    status: varchar("status", { length: 32 }).notNull(),
    source: varchar("source", { length: 32 }).notNull(),
    actorUserId: integer("actorUserId"),
    reason: text("reason"),
    metadata: json("metadata").$type<Record<string, unknown>>(),
    dedupeKey: varchar("dedupeKey", { length: 128 }),
    shipmentRevision: integer("shipmentRevision"),
    action: varchar("action", { length: 32 }),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("shipmentStatusEvents_shipment_dedupe_unique").on(t.shipmentId, t.dedupeKey),
    index("shipmentStatusEvents_shipmentId_createdAt_idx").on(t.shipmentId, t.createdAt),
    index("shipmentStatusEvents_userId_createdAt_idx").on(t.userId, t.createdAt),
  ]
);
export type ShipmentStatusEvent = typeof shipmentStatusEvents.$inferSelect;
export type InsertShipmentStatusEvent = typeof shipmentStatusEvents.$inferInsert;

// ─── 3aa. Notification outbox ───
// A durable delivery queue for customer-facing shipment notifications. The
// in-app notification is created first; LINE delivery is then independently
// retried without losing the operational event when an external service fails.
export const notificationOutbox = pgTable(
  "notification_outbox",
  {
    id: serial("id").primaryKey(),
    notificationId: integer("notificationId").notNull(),
    userId: integer("userId").notNull(),
    lineUserId: varchar("lineUserId", { length: 128 }).notNull(),
    event: varchar("event", { length: 64 }).notNull(),
    message: text("message").notNull(),
    actionUrl: text("actionUrl"),
    status: varchar("status", { length: 16 }).default("PENDING").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    availableAt: timestamp("availableAt").defaultNow().notNull(),
    lockedAt: timestamp("lockedAt"),
    sentAt: timestamp("sentAt"),
    lastError: text("lastError"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("notificationOutbox_status_availableAt_idx").on(t.status, t.availableAt),
    index("notificationOutbox_userId_createdAt_idx").on(t.userId, t.createdAt),
    uniqueIndex("notificationOutbox_notificationId_unique").on(t.notificationId),
  ]
);
export type NotificationOutbox = typeof notificationOutbox.$inferSelect;
export type InsertNotificationOutbox = typeof notificationOutbox.$inferInsert;

// ─── 3a. Shipment Number Counters & Frozen Shipment Boxes ───
export const shipmentNumberCounters = pgTable("shipment_number_counters", {
  taipeiBusinessDate: varchar("taipeiBusinessDate", { length: 10 }).primaryKey(),
  lastSequence: integer("lastSequence").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});
export type ShipmentNumberCounter = typeof shipmentNumberCounters.$inferSelect;

export const shipmentBoxes = pgTable(
  "shipment_boxes",
  {
    id: serial("id").primaryKey(),
    shipmentId: integer("shipmentId").notNull(),
    packageId: integer("packageId").notNull(),
    sourceBoxNumber: integer("sourceBoxNumber").notNull(),
    displaySequence: integer("displaySequence").notNull(),
    shipmentBoxNo: varchar("shipmentBoxNo", { length: 80 }).notNull(),
    length: real("length"),
    width: real("width"),
    height: real("height"),
    weight: real("weight"),
    cbm: real("cbm"),
    type: varchar("type", { length: 32 }),
    remark: text("remark"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("shipmentBoxes_shipmentId_idx").on(t.shipmentId),
    index("shipmentBoxes_packageId_idx").on(t.packageId),
    uniqueIndex("shipmentBoxes_shipment_displaySequence_unique").on(t.shipmentId, t.displaySequence),
    uniqueIndex("shipmentBoxes_shipmentBoxNo_unique").on(t.shipmentBoxNo),
  ]
);
export type ShipmentBox = typeof shipmentBoxes.$inferSelect;
export type InsertShipmentBox = typeof shipmentBoxes.$inferInsert;

// ─── 4. CalculationQuotes ───
export const calculationQuotes = pgTable("calculation_quotes", {
  id: serial("id").primaryKey(),
  calculationResult: json("calculationResult").$type<any>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type CalculationQuote = typeof calculationQuotes.$inferSelect;

// ─── 5. ActivityLogs ───
export const activityLogs = pgTable(
  "activity_logs",
  {
    id: serial("id").primaryKey(),
    action: varchar("action", { length: 128 }).notNull(),
    targetId: varchar("targetId", { length: 512 }),
    details: text("details"),
    userId: integer("userId").notNull(),
    userEmail: varchar("userEmail", { length: 320 }).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("v402_activity_target_action_idx").on(t.targetId, t.action, t.createdAt, t.id),
    index("activityLogs_userId_idx").on(t.userId),
    index("activityLogs_action_idx").on(t.action),
    index("activityLogs_createdAt_idx").on(t.createdAt),
  ]
);

export type ActivityLog = typeof activityLogs.$inferSelect;

// ─── 6. SystemSettings ───
export const systemSettings = pgTable(
  "system_settings",
  {
    id: serial("id").primaryKey(),
    key: varchar("settingKey", { length: 128 }).notNull().unique(),
    value: json("value").$type<any>(),
    category: varchar("category", { length: 64 }),
    group: varchar("settingGroup", { length: 64 }),
    type: varchar("settingType", { length: 32 }),
    description: text("description"),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [index("systemSettings_category_idx").on(t.category)]
);

export type SystemSetting = typeof systemSettings.$inferSelect;

// ─── 7. Recipients ───
export const recipients = pgTable(
  "recipients",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    name: varchar("name", { length: 128 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    address: text("address").notNull(),
    idNumber: varchar("idNumber", { length: 32 }),
    taxId: varchar("taxId", { length: 32 }),
    invoiceTitle: varchar("invoiceTitle", { length: 128 }),
    isDefault: boolean("isDefault").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [index("recipients_userId_idx").on(t.userId)]
);

export type Recipient = typeof recipients.$inferSelect;

// ─── 8. Notifications ───
export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    title: varchar("title", { length: 256 }).notNull(),
    message: text("message").notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    isRead: boolean("isRead").default(false).notNull(),
    link: text("link"),
    memberHiddenAt: timestamp("memberHiddenAt", { withTimezone: true }),
    memberHideOperationId: uuid("memberHideOperationId"),
    memberUndoUntil: timestamp("memberUndoUntil", { withTimezone: true }),
    memberVisibilityRevision: integer("memberVisibilityRevision").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    check("v402_notifications_visibility_check", sql`${t.memberVisibilityRevision} >= 0 AND ((${t.memberHiddenAt} IS NULL AND ${t.memberHideOperationId} IS NULL AND ${t.memberUndoUntil} IS NULL) OR (${t.memberHiddenAt} IS NOT NULL AND ${t.memberHideOperationId} IS NOT NULL AND ${t.memberUndoUntil} IS NOT NULL))`),
    index("v402_notifications_visible_idx").on(t.userId, t.createdAt.desc(), t.id.desc()).where(sql`${t.memberHiddenAt} IS NULL`),
    index("notifications_userId_idx").on(t.userId),
    index("notifications_isRead_idx").on(t.isRead),
  ]
);

export type Notification = typeof notifications.$inferSelect;

// ─── 9. Wallets ───
export const wallets = pgTable("wallets", {
  id: serial("id").primaryKey(),
  userId: integer("userId").notNull().unique(),
  balance: numeric("balance", { precision: 12, scale: 2 }).default("0").notNull(),
  points: numeric("points", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type Wallet = typeof wallets.$inferSelect;

// ─── 10. Transactions ───
export const transactions = pgTable(
  "transactions",
  {
    id: serial("id").primaryKey(),
    walletId: integer("walletId").notNull(),
    amount: real("amount").notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    status: varchar("status", { length: 32 }).default("pending").notNull(),
    description: text("description"),
    relatedType: varchar("relatedType", { length: 32 }),
    relatedId: integer("relatedId"),
    proofImage: text("proofImage"),
    taxId: varchar("taxId", { length: 32 }),
    invoiceTitle: varchar("invoiceTitle", { length: 128 }),
    invoiceNumber: varchar("invoiceNumber", { length: 64 }),
    invoiceDate: timestamp("invoiceDate"),
    invoiceRandomCode: varchar("invoiceRandomCode", { length: 16 }),
    invoiceStatus: varchar("invoiceStatus", { length: 32 }),
    pointsChange: real("pointsChange").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("transactions_walletId_idx").on(t.walletId),
    index("transactions_status_idx").on(t.status),
    index("transactions_walletId_createdAt_idx").on(t.walletId, t.createdAt),
    index("transactions_type_status_idx").on(t.type, t.status),
  ]
);

export type Transaction = typeof transactions.$inferSelect;

// ─── 11. FurnitureOrders ───
export const furnitureOrders = pgTable(
  "furniture_orders",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    factoryName: varchar("factoryName", { length: 256 }).notNull(),
    productName: varchar("productName", { length: 256 }).notNull(),
    productUrl: text("productUrl"),
    quantity: integer("quantity").notNull(),
    priceRMB: real("priceRMB").notNull(),
    serviceFeeRMB: real("serviceFeeRMB").notNull(),
    exchangeRate: real("exchangeRate").notNull(),
    serviceFeeRate: real("serviceFeeRate").notNull(),
    totalAmountTWD: integer("totalAmountTWD").notNull(),
    status: varchar("status", { length: 32 }).default("PENDING").notNull(),
    note: text("note"),
    adminRemark: text("adminRemark"),
    quotedPrice: numeric("quotedPrice", { precision: 12, scale: 2 }),
    refImageUrl: text("refImageUrl"),
    invoiceUrl: text("invoiceUrl"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("furnitureOrders_userId_idx").on(t.userId),
    index("furnitureOrders_status_idx").on(t.status),
  ]
);

export type FurnitureOrder = typeof furnitureOrders.$inferSelect;

// ─── 12. ShipmentServiceItems ───
export const shipmentServiceItems = pgTable("shipment_service_items", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  remark: text("remark"),
  price: real("price").default(0).notNull(),
  unit: varchar("unit", { length: 16 }).default("PIECE").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type ShipmentServiceItem = typeof shipmentServiceItems.$inferSelect;

// ─── 13. News ───
export const news = pgTable(
  "news",
  {
    id: serial("id").primaryKey(),
    title: varchar("title", { length: 256 }).notNull(),
    content: text("content").notNull(),
    category: varchar("category", { length: 32 }).default("GENERAL").notNull(),
    isImportant: boolean("isImportant").default(false).notNull(),
    isPublished: boolean("isPublished").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [index("news_createdAt_idx").on(t.createdAt)]
);

export type News = typeof news.$inferSelect;

// ─── 14. StaticContent ───
export const staticContents = pgTable("static_contents", {
  id: serial("id").primaryKey(),
  key: varchar("contentKey", { length: 128 }).notNull().unique(),
  title: varchar("title", { length: 256 }).notNull(),
  content: text("content").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull(),
});

export type StaticContent = typeof staticContents.$inferSelect;

// ─── 15. FAQs ───
export const faqs = pgTable(
  "faqs",
  {
    id: serial("id").primaryKey(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    category: varchar("category", { length: 64 }),
    order: integer("sortOrder").default(0).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [index("faqs_category_idx").on(t.category)]
);

export type FAQ = typeof faqs.$inferSelect;

// ─── 16. UserNotes ───
export const userNotes = pgTable(
  "user_notes",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId"),
    userName: varchar("userName", { length: 128 }).notNull(),
    userAvatar: text("userAvatar"),
    title: varchar("title", { length: 256 }).notNull(),
    content: text("content").notNull(),
    images: json("images").$type<string[]>(),
    category: varchar("category", { length: 32 }).default("general").notNull(),
    viewCount: integer("viewCount").default(0).notNull(),
    likeCount: integer("likeCount").default(0).notNull(),
    isPublished: boolean("isPublished").default(false).notNull(),
    isFeatured: boolean("isFeatured").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("userNotes_isPublished_idx").on(t.isPublished, t.createdAt),
    index("userNotes_category_idx").on(t.category),
  ]
);

export type UserNote = typeof userNotes.$inferSelect;

// ─── 17. NoteLikes ───
export const noteLikes = pgTable(
  "note_likes",
  {
    id: serial("id").primaryKey(),
    noteId: integer("noteId").notNull(),
    userId: integer("userId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("noteLikes_noteId_userId_idx").on(t.noteId, t.userId),
    index("noteLikes_noteId_idx").on(t.noteId),
    index("noteLikes_userId_idx").on(t.userId),
  ]
);

export type NoteLike = typeof noteLikes.$inferSelect;

// ─── 18. Comments ───
export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    content: text("content").notNull(),
    userId: integer("userId").notNull(),
    noteId: integer("noteId"),
    newsId: integer("newsId"),
    parentId: integer("parentId"),
    likeCount: integer("likeCount").default(0).notNull(),
    isHidden: boolean("isHidden").default(false).notNull(),
    moderationReason: text("moderationReason"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("comments_noteId_idx").on(t.noteId),
    index("comments_newsId_idx").on(t.newsId),
    index("comments_userId_idx").on(t.userId),
    index("comments_parentId_idx").on(t.parentId),
    index("comments_createdAt_idx").on(t.createdAt),
  ]
);

export type Comment = typeof comments.$inferSelect;

// ─── 19. CommentLikes ───
export const commentLikes = pgTable(
  "comment_likes",
  {
    id: serial("id").primaryKey(),
    commentId: integer("commentId").notNull(),
    userId: integer("userId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("commentLikes_commentId_userId_idx").on(t.commentId, t.userId),
    index("commentLikes_commentId_idx").on(t.commentId),
    index("commentLikes_userId_idx").on(t.userId),
  ]
);

export type CommentLike = typeof commentLikes.$inferSelect;

// ─── 20. User Blocks (社群封鎖) ───
export const userBlocks = pgTable(
  "user_blocks",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    blockedUserId: integer("blockedUserId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("userBlocks_user_blocked_unique").on(t.userId, t.blockedUserId),
    index("userBlocks_userId_idx").on(t.userId),
    index("userBlocks_blockedUserId_idx").on(t.blockedUserId),
  ]
);
export type UserBlock = typeof userBlocks.$inferSelect;

// ─── 21. Content Reports (使用者內容檢舉) ───
export const contentReports = pgTable(
  "content_reports",
  {
    id: serial("id").primaryKey(),
    reporterId: integer("reporterId").notNull(),
    targetType: varchar("targetType", { length: 16 }).notNull(),
    targetId: integer("targetId").notNull(),
    reason: varchar("reason", { length: 32 }).notNull(),
    details: text("details"),
    status: varchar("status", { length: 16 }).default("pending").notNull(),
    reviewedBy: integer("reviewedBy"),
    reviewedAt: timestamp("reviewedAt"),
    resolutionNote: text("resolutionNote"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("contentReports_reporter_target_unique").on(t.reporterId, t.targetType, t.targetId),
    index("contentReports_status_createdAt_idx").on(t.status, t.createdAt),
    index("contentReports_target_idx").on(t.targetType, t.targetId),
  ]
);
export type ContentReport = typeof contentReports.$inferSelect;

// ─── 22. LINE Broadcasts ───
export const lineBroadcasts = pgTable(
  "line_broadcasts",
  {
    id: serial("id").primaryKey(),
    title: varchar("title", { length: 256 }).notNull(),
    message: text("message").notNull(),
    imageUrl: text("imageUrl"),
    targetType: broadcastTargetTypeEnum("targetType").default("all").notNull(),
    targetFilter: json("targetFilter").$type<any>(),
    sentCount: integer("sentCount").default(0).notNull(),
    failedCount: integer("failedCount").default(0).notNull(),
    status: broadcastStatusEnum("status").default("draft").notNull(),
    sentAt: timestamp("sentAt"),
    sentBy: integer("sentBy"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("lineBroadcasts_status_idx").on(t.status),
    index("lineBroadcasts_createdAt_idx").on(t.createdAt),
  ]
);

export type LineBroadcast = typeof lineBroadcasts.$inferSelect;
export type InsertLineBroadcast = typeof lineBroadcasts.$inferInsert;

// ─── 21. Invoices (光茂電子發票) ───
export const invoices = pgTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    orderId: varchar("orderId", { length: 64 }).notNull().unique(),
    userId: integer("userId"),
    shipmentId: integer("shipmentId"),
    invoiceNumber: varchar("invoiceNumber", { length: 20 }),
    invoiceDate: timestamp("invoiceDate"),
    randomNumber: varchar("randomNumber", { length: 10 }),
    buyerIdentifier: varchar("buyerIdentifier", { length: 20 }).default("0000000000").notNull(),
    buyerName: varchar("buyerName", { length: 128 }).default("消費者").notNull(),
    buyerEmail: varchar("buyerEmail", { length: 320 }),
    carrierType: varchar("carrierType", { length: 20 }),
    carrierId: varchar("carrierId", { length: 128 }),
    npoban: varchar("npoban", { length: 20 }),
    salesAmount: numeric("salesAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    taxAmount: numeric("taxAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    totalAmount: numeric("totalAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    items: json("items").$type<Array<{ description: string; quantity: number; unitPrice: number; amount: number }>>(),
    status: invoiceStatusEnum("status").default("issued").notNull(),
    amegoResponse: json("amegoResponse").$type<any>(),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("invoices_userId_idx").on(t.userId),
    index("invoices_shipmentId_idx").on(t.shipmentId),
    index("invoices_status_idx").on(t.status),
    index("invoices_invoiceNumber_idx").on(t.invoiceNumber),
  ]
);
export type Invoice = typeof invoices.$inferSelect;
export type InsertInvoice = typeof invoices.$inferInsert;

// ─── 22. Invoice Allowances (發票折讓) ───
export const invoiceAllowances = pgTable(
  "invoice_allowances",
  {
    id: serial("id").primaryKey(),
    invoiceId: integer("invoiceId").notNull(),
    invoiceNumber: varchar("invoiceNumber", { length: 20 }).notNull(),
    allowanceNumber: varchar("allowanceNumber", { length: 20 }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    reason: text("reason"),
    status: invoiceAllowanceStatusEnum("status").default("issued").notNull(),
    amegoResponse: json("amegoResponse").$type<any>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("invoiceAllowances_invoiceId_idx").on(t.invoiceId),
  ]
);
export type InvoiceAllowance = typeof invoiceAllowances.$inferSelect;

// ─── 23. Payments (綠界金流) ───
export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    merchantTradeNo: varchar("merchantTradeNo", { length: 64 }).notNull().unique(),
    userId: integer("userId").notNull(),
    relatedType: paymentRelatedTypeEnum("relatedType").notNull(),
    relatedId: integer("relatedId"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paymentMethod: paymentMethodEnum("paymentMethod").notNull(),
    status: paymentStatusEnum("status").default("pending").notNull(),
    ecpayTradeNo: varchar("ecpayTradeNo", { length: 64 }),
    paymentDate: timestamp("paymentDate"),
    expireDate: timestamp("expireDate"),
    bankCode: varchar("bankCode", { length: 10 }),
    vAccount: varchar("vAccount", { length: 20 }),
    paymentNo: varchar("paymentNo", { length: 20 }),
    barcode1: varchar("barcode1", { length: 20 }),
    barcode2: varchar("barcode2", { length: 20 }),
    barcode3: varchar("barcode3", { length: 20 }),
    refundAmount: numeric("refundAmount", { precision: 12, scale: 2 }),
    ecpayResponse: json("ecpayResponse").$type<any>(),
    // ─── 藍新金流欄位 ───
    newebpayTradeNo: varchar("newebpayTradeNo", { length: 64 }),
    newebpayResponse: json("newebpayResponse").$type<any>(),
    // ─── 豐收款（永豐銀行）欄位 ───
    sinopacPayToken: varchar("sinopacPayToken", { length: 128 }),
    sinopacResponse: json("sinopacResponse").$type<any>(),
    // ─── 付款平台識別 ───
    paymentGateway: varchar("paymentGateway", { length: 32 }).default("ecpay"),
    // ─── 前端 Origin（用於 ReturnURL redirect，解決前後端分離部署問題）───
    frontendOrigin: varchar("frontendOrigin", { length: 255 }),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("payments_userId_idx").on(t.userId),
    index("payments_status_idx").on(t.status),
    index("payments_relatedType_idx").on(t.relatedType, t.relatedId),
    index("payments_merchantTradeNo_idx").on(t.merchantTradeNo),
  ]
);
export type Payment = typeof payments.$inferSelect;
export type InsertPayment = typeof payments.$inferInsert;

// ─── 24. Bank Transfers (轉帳支付) ───
export const bankTransfers = pgTable(
  "bank_transfers",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    paymentId: integer("paymentId"),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    bankName: varchar("bankName", { length: 64 }),
    accountLast5: varchar("accountLast5", { length: 10 }),
    transferDate: timestamp("transferDate"),
    receiptImageUrl: text("receiptImageUrl"),
    status: bankTransferStatusEnum("status").default("pending").notNull(),
    reviewedBy: integer("reviewedBy"),
    reviewedAt: timestamp("reviewedAt"),
    rejectReason: text("rejectReason"),
    note: text("note"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("bankTransfers_userId_idx").on(t.userId),
    index("bankTransfers_status_idx").on(t.status),
    index("bankTransfers_paymentId_idx").on(t.paymentId),
  ]
);
export type BankTransfer = typeof bankTransfers.$inferSelect;
export type InsertBankTransfer = typeof bankTransfers.$inferInsert;

// ─── 25. Referral Rewards (推薦獎勵) ───
export const referralRewards = pgTable(
  "referral_rewards",
  {
    id: serial("id").primaryKey(),
    referrerId: integer("referrerId").notNull(),
    referredId: integer("referredId").notNull(),
    rewardType: referralRewardTypeEnum("rewardType").notNull(),
    points: numeric("points", { precision: 12, scale: 2 }).default("0").notNull(),
    relatedShipmentId: integer("relatedShipmentId"),
    status: referralRewardStatusEnum("status").default("pending").notNull(),
    creditedAt: timestamp("creditedAt"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("referralRewards_referrerId_idx").on(t.referrerId),
    index("referralRewards_referredId_idx").on(t.referredId),
  ]
);
export type ReferralReward = typeof referralRewards.$inferSelect;
export type InsertReferralReward = typeof referralRewards.$inferInsert;

// ─── 26. Member Levels (會員等級定義) ───
export const memberLevels = pgTable(
  "member_levels",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 64 }).notNull(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    sortOrder: integer("sortOrder").default(0).notNull(),
    color: varchar("color", { length: 16 }).default("#6B7280").notNull(),
    icon: varchar("icon", { length: 16 }).default("⭐").notNull(),
    minShipments: integer("minShipments").default(0).notNull(),
    minSpending: numeric("minSpending", { precision: 12, scale: 2 }).default("0").notNull(),
    discountRate: numeric("discountRate", { precision: 5, scale: 2 }).default("0").notNull(),
    pointsMultiplier: numeric("pointsMultiplier", { precision: 5, scale: 2 }).default("1.00").notNull(),
    freeInsurance: boolean("freeInsurance").default(false).notNull(),
    prioritySupport: boolean("prioritySupport").default(false).notNull(),
    description: text("description"),
    benefits: json("benefits").$type<string[]>(),
    isDefault: boolean("isDefault").default(false).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("memberLevels_sortOrder_idx").on(t.sortOrder),
    index("memberLevels_code_idx").on(t.code),
  ]
);
export type MemberLevel = typeof memberLevels.$inferSelect;
export type InsertMemberLevel = typeof memberLevels.$inferInsert;

// ─── 27. Admin Roles (管理員角色) ───
export const adminRoles = pgTable(
  "admin_roles",
  {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 64 }).notNull().unique(),
    description: text("description"),
    permissions: json("permissions").$type<string[]>().notNull(),
    isSystem: boolean("isSystem").default(false).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  }
);
export type AdminRole = typeof adminRoles.$inferSelect;
export type InsertAdminRole = typeof adminRoles.$inferInsert;

// ─── 28. Admin Role Assignments (管理員角色指派) ───
export const adminRoleAssignments = pgTable(
  "admin_role_assignments",
  {
    id: serial("id").primaryKey(),
    userId: integer("userId").notNull(),
    roleId: integer("roleId").notNull(),
    assignedBy: integer("assignedBy").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("adminRoleAssignments_userId_idx").on(t.userId),
    index("adminRoleAssignments_roleId_idx").on(t.roleId),
    uniqueIndex("adminRoleAssignments_unique_idx").on(t.userId, t.roleId),
  ]
);
export type AdminRoleAssignment = typeof adminRoleAssignments.$inferSelect;
export type InsertAdminRoleAssignment = typeof adminRoleAssignments.$inferInsert;

// ─── 29. Package Boxes (包裹分箱) ───
export const packageBoxes = pgTable(
  "package_boxes",
  {
    id: serial("id").primaryKey(),
    packageId: integer("packageId").notNull(),
    boxNumber: integer("boxNumber").default(1).notNull(),
    length: real("length"),
    width: real("width"),
    height: real("height"),
    weight: real("weight"),
    cbm: real("cbm"),
    type: varchar("type", { length: 32 }).default("general").notNull(),
    remark: text("remark"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("packageBoxes_packageId_idx").on(t.packageId),
  ]
);
export type PackageBox = typeof packageBoxes.$inferSelect;
export type InsertPackageBox = typeof packageBoxes.$inferInsert;

// ─── 30. LINE Push Logs (LINE 推播記錄) ───
export const linePushLogs = pgTable(
  "line_push_logs",
  {
    id: serial("id").primaryKey(),
    event: varchar("event", { length: 64 }).notNull(),
    lineUserId: varchar("lineUserId", { length: 128 }),
    userId: integer("userId"),
    packageId: integer("packageId").references(() => packages.id, { onDelete: "restrict" }),
    claimActivityId: integer("claimActivityId").references(() => activityLogs.id, { onDelete: "set null" }),
    message: text("message"),
    status: linePushLogStatusEnum("status").notNull(),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("v402_line_package_created_idx").on(t.packageId, t.createdAt),
    index("v402_line_claim_activity_idx").on(t.claimActivityId, t.userId, t.createdAt),
    index("linePushLogs_event_idx").on(t.event),
    index("linePushLogs_status_idx").on(t.status),
    index("linePushLogs_createdAt_idx").on(t.createdAt),
    index("linePushLogs_userId_idx").on(t.userId),
  ]
);
export type LinePushLog = typeof linePushLogs.$inferSelect;
export type InsertLinePushLog = typeof linePushLogs.$inferInsert;

// ─── 31. Email OTP (Email 驗證碼登入) ───
export const emailOtps = pgTable(
  "email_otps",
  {
    id: serial("id").primaryKey(),
    email: varchar("email", { length: 320 }).notNull(),
    otp: varchar("otp", { length: 6 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    used: boolean("used").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("emailOtps_email_idx").on(t.email),
    index("emailOtps_expiresAt_idx").on(t.expiresAt),
  ]
);
export type EmailOtp = typeof emailOtps.$inferSelect;

// ─── 32. LINE 推播模板 ───
export const linePushTemplates = pgTable(
  "line_push_templates",
  {
    id: serial("id").primaryKey(),
    event: varchar("event", { length: 64 }).notNull().unique(),
    title: varchar("title", { length: 128 }).notNull(),
    body: text("body").notNull(),
    isAdminTarget: boolean("isAdminTarget").default(false).notNull(),
    isEnabled: boolean("isEnabled").default(true).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [index("linePushTemplates_event_idx").on(t.event)]
);
export type LinePushTemplate = typeof linePushTemplates.$inferSelect;
export type InsertLinePushTemplate = typeof linePushTemplates.$inferInsert;

// ─── V394 mall / physical warehouses (additive; never registered for startup migration) ───
const mallDates = () => ({
  createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
});
const mallMoney = (name: string) => numeric(name, { precision: 14, scale: 2 });
const mallStateCheck = (name: string, column: AnyPgColumn, values: readonly string[]) => check(name, sql`${column} IN (${sql.raw(values.map(v => `'${v}'`).join(","))})`);
const mallMoneyCheck = (name: string, column: AnyPgColumn, positive = false) => check(name, sql`${column} ${sql.raw(positive ? ">" : ">=")} 0 AND ${column} <= 999999999999.99`);

export const warehouses = pgTable("warehouses", {
  id: serial("id").primaryKey(), code: varchar("code", { length: 32 }).notNull(), name: varchar("name", { length: 128 }).notNull(),
  recipient: varchar("recipient", { length: 128 }).notNull(), phone: varchar("phone", { length: 32 }).notNull(), postalCode: varchar("postalCode", { length: 16 }).default("").notNull(),
  address: text("address").notNull(), isActive: boolean("isActive").default(true).notNull(), isDefault: boolean("isDefault").default(false).notNull(),
  revision: integer("revision").default(1).notNull(), ...mallDates(),
}, t => [
  uniqueIndex("warehouses_code_unique").on(t.code),
  uniqueIndex("warehouses_single_default_unique").on(t.isDefault).where(sql`${t.isDefault} = true`),
  index("warehouses_active_idx").on(t.isActive),
  check("warehouses_default_active_check", sql`NOT ${t.isDefault} OR ${t.isActive}`),
  check("warehouses_revision_check", sql`${t.revision} > 0`),
  check("warehouses_required_check", sql`length(trim(${t.code})) > 0 AND length(trim(${t.name})) > 0 AND length(trim(${t.recipient})) > 0 AND length(trim(${t.phone})) > 0 AND length(trim(${t.address})) > 0`),
]);
export type Warehouse = typeof warehouses.$inferSelect;
export type InsertWarehouse = typeof warehouses.$inferInsert;

export const mallProducts = pgTable("mall_products", {
  id: serial("id").primaryKey(), name: varchar("name", { length: 256 }).notNull(), description: text("description").notNull(), youtubeUrl: text("youtubeUrl"), imageUrls: json("imageUrls").$type<string[]>().default([]).notNull(),
  warehouseId: integer("warehouseId").notNull().references(() => warehouses.id, { onDelete: "restrict" }),
  isActive: boolean("isActive").default(false).notNull(), sortOrder: integer("sortOrder").default(0).notNull(), revision: integer("revision").default(1).notNull(), ...mallDates(),
}, t => [check("mallProducts_youtube_check", sql`${t.youtubeUrl} IS NULL OR ${t.youtubeUrl} ~ '^https://www[.]youtube[.]com/watch[?]v=[A-Za-z0-9_-]{11}$'`), index("mallProducts_active_sort_idx").on(t.isActive, t.sortOrder, t.id), index("mallProducts_warehouseId_idx").on(t.warehouseId), check("mallProducts_name_revision_check", sql`length(trim(${t.name})) > 0 AND ${t.revision} > 0`)]);
export type MallProduct = typeof mallProducts.$inferSelect;
export type InsertMallProduct = typeof mallProducts.$inferInsert;

export const mallSkus = pgTable("mall_skus", {
  id: serial("id").primaryKey(), productId: integer("productId").notNull().references(() => mallProducts.id, { onDelete: "restrict" }),
  skuCode: varchar("skuCode", { length: 64 }).notNull(), combinationKey: text("combinationKey").notNull(),
  color: varchar("color", { length: 64 }).default("").notNull(), size: varchar("size", { length: 64 }).default("").notNull(), style: varchar("style", { length: 64 }).default("").notNull(), imageUrl: text("imageUrl"),
  swatchHex: varchar("swatchHex", { length: 7 }), appearanceSummary: varchar("appearanceSummary", { length: 500 }),
  warehousePrice: mallMoney("warehousePrice").notNull(), directPrice: mallMoney("directPrice").notNull(), saleMode: varchar("saleMode", { length: 16 }).$type<SaleMode>().notNull(),
  stockOnHand: integer("stockOnHand").default(0).notNull(), stockReserved: integer("stockReserved").default(0).notNull(), preorderLimit: integer("preorderLimit"), preorderReserved: integer("preorderReserved").default(0).notNull(),
  leadTimeDays: integer("leadTimeDays"), batchKey: varchar("batchKey", { length: 64 }).default("").notNull(), isActive: boolean("isActive").default(true).notNull(), revision: integer("revision").default(1).notNull(), ...mallDates(),
}, t => [
  check("v402_sku_swatch_check", sql`${t.swatchHex} IS NULL OR (${t.swatchHex} ~ '^#[0-9A-F]{6}$' AND length(trim(${t.color})) > 0)`),
  check("v402_sku_appearance_check", sql`${t.appearanceSummary} IS NULL OR length(trim(${t.appearanceSummary})) BETWEEN 1 AND 500`),
  uniqueIndex("mallSkus_skuCode_unique").on(t.skuCode), uniqueIndex("mallSkus_combination_unique").on(t.productId, t.combinationKey), uniqueIndex("mallSkus_id_product_unique").on(t.id, t.productId),
  index("mallSkus_product_active_idx").on(t.productId, t.isActive),
  mallStateCheck("mallSkus_saleMode_check", t.saleMode, ["IN_STOCK", "PREORDER"]), mallMoneyCheck("mallSkus_warehousePrice_check", t.warehousePrice, true), mallMoneyCheck("mallSkus_directPrice_check", t.directPrice, true),
  check("mallSkus_stock_check", sql`${t.stockOnHand} >= 0 AND ${t.stockReserved} >= 0 AND ${t.stockReserved} <= ${t.stockOnHand} AND ${t.preorderReserved} >= 0 AND (${t.preorderLimit} IS NULL OR (${t.preorderLimit} >= ${t.preorderReserved})) AND (${t.preorderLimit} IS NOT NULL OR ${t.preorderReserved} = 0)`),
  check("mallSkus_preorder_check", sql`(${t.saleMode} <> 'PREORDER' OR (${t.preorderLimit} IS NOT NULL AND ${t.leadTimeDays} IS NOT NULL)) AND (${t.leadTimeDays} IS NULL OR ${t.leadTimeDays} BETWEEN 1 AND 3650)`),
  check("mallSkus_revision_code_check", sql`${t.revision} > 0 AND length(trim(${t.skuCode})) > 0`),
]);
export type MallSku = typeof mallSkus.$inferSelect;
export type InsertMallSku = typeof mallSkus.$inferInsert;

export const mallCartItems = pgTable("mall_cart_items", {
  id: serial("id").primaryKey(), userId: integer("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  productId: integer("productId").notNull().references(() => mallProducts.id, { onDelete: "restrict" }), skuId: integer("skuId").notNull(),
  quantity: integer("quantity").notNull(), deliveryMode: varchar("deliveryMode", { length: 16 }).$type<DeliveryMode>().notNull(), selected: boolean("selected").default(true).notNull(), ...mallDates(),
}, t => [
  uniqueIndex("mallCartItems_user_sku_delivery_unique").on(t.userId, t.skuId, t.deliveryMode), index("mallCartItems_user_selected_idx").on(t.userId, t.selected),
  foreignKey({ name: "mallCartItems_sku_product_fk", columns: [t.skuId, t.productId], foreignColumns: [mallSkus.id, mallSkus.productId] }).onDelete("restrict"),
  check("mallCartItems_quantity_check", sql`${t.quantity} BETWEEN 1 AND 10000`), mallStateCheck("mallCartItems_deliveryMode_check", t.deliveryMode, ["WAREHOUSE", "DIRECT_TW"]),
]);
export type MallCartItem = typeof mallCartItems.$inferSelect;
export type InsertMallCartItem = typeof mallCartItems.$inferInsert;

export const mallOrders = pgTable("mall_orders", {
  id: serial("id").primaryKey(), orderNo: varchar("orderNo", { length: 64 }).notNull(), userId: integer("userId").references(() => users.id, { onDelete: "set null" }),
  idempotencyKey: varchar("idempotencyKey", { length: 128 }).notNull(), requestHash: varchar("requestHash", { length: 64 }).notNull(),
  status: varchar("status", { length: 32 }).$type<MallOrderStatus>().default("OPEN").notNull(), paymentStatus: varchar("paymentStatus", { length: 16 }).$type<MallPaymentStatus>().default("PENDING").notNull(),
  amount: mallMoney("amount").notNull(), currency: varchar("currency", { length: 3 }).$type<"TWD">().default("TWD").notNull(),
  recipientSnapshot: json("recipientSnapshot").$type<RecipientSnapshot>(), invoiceSnapshot: json("invoiceSnapshot").$type<InvoiceSnapshot>().notNull(), customerNote: text("customerNote"),
  memberSnapshot: json("memberSnapshot").$type<MallMemberSnapshot>(),
  pricingConfirmedAt: timestamp("pricingConfirmedAt", { withTimezone: true }),
  pricingTokenHash: varchar("pricingTokenHash", { length: 64 }),
  paymentWindowHours: integer("paymentWindowHours"), expiresAt: timestamp("expiresAt", { withTimezone: true }),
  invoiceStatus: varchar("invoiceStatus", { length: 16 }).$type<MallInvoiceStatus>().default("NONE").notNull(), invoiceId: integer("invoiceId").references(() => invoices.id, { onDelete: "restrict" }),
  invoiceNumber: varchar("invoiceNumber", { length: 64 }), invoiceRequestKey: varchar("invoiceRequestKey", { length: 128 }), revision: integer("revision").default(1).notNull(),
  cancelledAt: timestamp("cancelledAt", { withTimezone: true }), completedAt: timestamp("completedAt", { withTimezone: true }), ...mallDates(),
}, t => [
  uniqueIndex("mallOrders_orderNo_unique").on(t.orderNo), uniqueIndex("mallOrders_user_idempotency_unique").on(t.userId, t.idempotencyKey), uniqueIndex("mallOrders_id_user_unique").on(t.id, t.userId),
  uniqueIndex("mallOrders_invoiceId_unique").on(t.invoiceId), uniqueIndex("mallOrders_invoiceRequestKey_unique").on(t.invoiceRequestKey),
  index("mallOrders_user_created_idx").on(t.userId, t.createdAt), index("mallOrders_status_expiry_idx").on(t.status, t.expiresAt), index("mallOrders_payment_status_idx").on(t.paymentStatus),
  mallStateCheck("mallOrders_status_check", t.status, ["OPEN", "CANCELLED", "EXPIRED", "COMPLETED", "RETURN_REQUESTED", "RETURNED"]),
  mallStateCheck("mallOrders_paymentStatus_check", t.paymentStatus, ["PENDING", "REVIEWING", "APPROVED", "REJECTED", "REFUNDED"]),
  mallStateCheck("mallOrders_invoiceStatus_check", t.invoiceStatus, ["NONE", "ISSUING", "ISSUED", "ERROR", "VOIDED"]), mallMoneyCheck("mallOrders_amount_check", t.amount, true),
  check("mallOrders_currency_revision_check", sql`${t.currency} = 'TWD' AND ${t.revision} > 0`),
  check("mallOrders_paymentWindow_check", sql`(${t.paymentWindowHours} IS NULL AND ${t.expiresAt} IS NULL) OR (${t.paymentWindowHours} BETWEEN 1 AND 8760 AND ${t.expiresAt} IS NOT NULL AND ${t.expiresAt} > ${t.createdAt})`),
]);
export type MallOrder = typeof mallOrders.$inferSelect;
export type InsertMallOrder = typeof mallOrders.$inferInsert;

export const mallFulfillmentGroups = pgTable("mall_fulfillment_groups", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull().references(() => mallOrders.id, { onDelete: "restrict" }),
  deliveryMode: varchar("deliveryMode", { length: 16 }).$type<DeliveryMode>().notNull(), warehouseId: integer("warehouseId").notNull().references(() => warehouses.id, { onDelete: "restrict" }),
  saleMode: varchar("saleMode", { length: 16 }).$type<SaleMode>().notNull(), batchKey: varchar("batchKey", { length: 64 }).default("").notNull(), leadTimeDays: integer("leadTimeDays"),
  warehouseSnapshot: json("warehouseSnapshot").$type<WarehouseSnapshot>().notNull(), recipientSnapshot: json("recipientSnapshot").$type<RecipientSnapshot>(),
  status: varchar("status", { length: 32 }).$type<MallFulfillmentStatus>().default("PENDING").notNull(), extraChargeStatus: varchar("extraChargeStatus", { length: 16 }).$type<MallExtraChargeStatus>().notNull(),
  revision: integer("revision").default(1).notNull(),
  quoteRevision: integer("quoteRevision").default(0).notNull(), trackingNumber: varchar("trackingNumber", { length: 128 }), carrier: varchar("carrier", { length: 128 }),
  fulfilledAt: timestamp("fulfilledAt", { withTimezone: true }), completedAt: timestamp("completedAt", { withTimezone: true }), ...mallDates(),
}, t => [
  uniqueIndex("mallGroups_id_order_unique").on(t.id, t.orderId),
  uniqueIndex("mallGroups_batch_unique").on(t.orderId, t.deliveryMode, t.warehouseId, t.saleMode, t.batchKey, sql`coalesce(${t.leadTimeDays}, 0)`),
  index("mallGroups_warehouse_status_idx").on(t.warehouseId, t.status), index("mallGroups_orderId_idx").on(t.orderId),
  mallStateCheck("mallGroups_delivery_check", t.deliveryMode, ["WAREHOUSE", "DIRECT_TW"]), mallStateCheck("mallGroups_sale_check", t.saleMode, ["IN_STOCK", "PREORDER"]),
  mallStateCheck("mallGroups_status_check", t.status, ["PENDING", "READY", "PARTIALLY_FULFILLED", "FULFILLED", "COMPLETED", "CANCELLED"]),
  mallStateCheck("mallGroups_extra_check", t.extraChargeStatus, ["UNCONFIRMED", "QUOTED", "ACCEPTED", "PAID", "NOT_REQUIRED"]),
  check("mallGroups_revision_check", sql`${t.revision} > 0`),
  check("mallGroups_quoteRevision_check", sql`${t.quoteRevision} >= 0 AND (${t.deliveryMode} <> 'WAREHOUSE' OR ${t.extraChargeStatus} = 'NOT_REQUIRED') AND (${t.deliveryMode} <> 'DIRECT_TW' OR ${t.quoteRevision} > 0 OR ${t.extraChargeStatus} = 'UNCONFIRMED')`),
  check("mallGroups_leadTime_check", sql`(${t.leadTimeDays} IS NULL OR ${t.leadTimeDays} BETWEEN 1 AND 3650) AND (${t.saleMode} <> 'PREORDER' OR ${t.leadTimeDays} IS NOT NULL)`),
]);
export type MallFulfillmentGroup = typeof mallFulfillmentGroups.$inferSelect;
export type InsertMallFulfillmentGroup = typeof mallFulfillmentGroups.$inferInsert;

export const mallOrderItems = pgTable("mall_order_items", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull().references(() => mallOrders.id, { onDelete: "restrict" }), groupId: integer("groupId").notNull(),
  productId: integer("productId").notNull().references(() => mallProducts.id, { onDelete: "restrict" }), skuId: integer("skuId").notNull(),
  quantity: integer("quantity").notNull(), deliveryMode: varchar("deliveryMode", { length: 16 }).$type<DeliveryMode>().notNull(), saleMode: varchar("saleMode", { length: 16 }).$type<SaleMode>().notNull(),
  warehouseId: integer("warehouseId").notNull().references(() => warehouses.id, { onDelete: "restrict" }), leadTimeDays: integer("leadTimeDays"), batchKey: varchar("batchKey", { length: 64 }).default("").notNull(),
  unitPrice: mallMoney("unitPrice").notNull(), lineTotal: mallMoney("lineTotal").notNull(), snapshot: json("snapshot").$type<MallOrderItemSnapshot>().notNull(),
  reservationReleasedAt: timestamp("reservationReleasedAt", { withTimezone: true }), fulfilledAt: timestamp("fulfilledAt", { withTimezone: true }), receivedBackAt: timestamp("receivedBackAt", { withTimezone: true }), restockedAt: timestamp("restockedAt", { withTimezone: true }),
  revision: integer("revision").default(1).notNull(),
  progressStatus: varchar("progressStatus", { length: 32 }).$type<MallItemProgressStatus>(),
  orderedAt: timestamp("orderedAt", { withTimezone: true }), makingAt: timestamp("makingAt", { withTimezone: true }),
  chinaInTransitAt: timestamp("chinaInTransitAt", { withTimezone: true }), warehouseArrivedAt: timestamp("warehouseArrivedAt", { withTimezone: true }),
  directTwInTransitAt: timestamp("directTwInTransitAt", { withTimezone: true }), deliveredTwAt: timestamp("deliveredTwAt", { withTimezone: true }),
  warehouseScannedAt: timestamp("warehouseScannedAt", { withTimezone: true }),
  packageId: integer("packageId").references((): AnyPgColumn => packages.id, { onDelete: "restrict" }), trackingNumber: varchar("trackingNumber", { length: 128 }), carrier: varchar("carrier", { length: 128 }), ...mallDates(),
}, t => [
  uniqueIndex("mallItems_id_order_unique").on(t.id, t.orderId), uniqueIndex("mallItems_packageId_unique").on(t.packageId),
  uniqueIndex("mallItems_id_warehouse_unique").on(t.id, t.warehouseId),
  index("mallItems_orderId_idx").on(t.orderId), index("mallItems_groupId_idx").on(t.groupId), index("mallItems_skuId_idx").on(t.skuId), index("mallItems_warehouse_idx").on(t.warehouseId),
  foreignKey({ name: "mallItems_group_order_fk", columns: [t.groupId, t.orderId], foreignColumns: [mallFulfillmentGroups.id, mallFulfillmentGroups.orderId] }).onDelete("restrict"),
  foreignKey({ name: "mallItems_sku_product_fk", columns: [t.skuId, t.productId], foreignColumns: [mallSkus.id, mallSkus.productId] }).onDelete("restrict"),
  check("mallItems_revision_check", sql`${t.revision} > 0`),
  check("mallItems_progress_check", sql`${t.progressStatus} IS NULL OR (${t.deliveryMode} = 'WAREHOUSE' AND ${t.progressStatus} IN ('ORDERED','MAKING','CHINA_IN_TRANSIT','WAREHOUSE_ARRIVED')) OR (${t.deliveryMode} = 'DIRECT_TW' AND ${t.progressStatus} IN ('ORDERED','MAKING','DIRECT_TW_IN_TRANSIT','DELIVERED_TW'))`),
  check("mallItems_progress_evidence_check", sql`${t.progressStatus} IS NULL OR (${t.orderedAt} IS NOT NULL AND (${t.progressStatus} NOT IN ('MAKING','CHINA_IN_TRANSIT','WAREHOUSE_ARRIVED','DIRECT_TW_IN_TRANSIT','DELIVERED_TW') OR ${t.makingAt} IS NOT NULL) AND (${t.progressStatus} <> 'CHINA_IN_TRANSIT' OR ${t.chinaInTransitAt} IS NOT NULL) AND (${t.progressStatus} <> 'WAREHOUSE_ARRIVED' OR ${t.warehouseArrivedAt} IS NOT NULL) AND (${t.progressStatus} <> 'DIRECT_TW_IN_TRANSIT' OR ${t.directTwInTransitAt} IS NOT NULL) AND (${t.progressStatus} <> 'DELIVERED_TW' OR ${t.deliveredTwAt} IS NOT NULL))`),
  check("mallItems_progress_dates_check", sql`(${t.makingAt} IS NULL OR (${t.orderedAt} IS NOT NULL AND ${t.makingAt} >= ${t.orderedAt})) AND (${t.chinaInTransitAt} IS NULL OR (${t.makingAt} IS NOT NULL AND ${t.chinaInTransitAt} >= ${t.makingAt})) AND (${t.warehouseArrivedAt} IS NULL OR (${t.chinaInTransitAt} IS NOT NULL AND ${t.warehouseArrivedAt} >= ${t.chinaInTransitAt})) AND (${t.directTwInTransitAt} IS NULL OR (${t.makingAt} IS NOT NULL AND ${t.directTwInTransitAt} >= ${t.makingAt})) AND (${t.deliveredTwAt} IS NULL OR (${t.directTwInTransitAt} IS NOT NULL AND ${t.deliveredTwAt} >= ${t.directTwInTransitAt})) AND (${t.deliveryMode} <> 'DIRECT_TW' OR (${t.chinaInTransitAt} IS NULL AND ${t.warehouseArrivedAt} IS NULL AND ${t.warehouseScannedAt} IS NULL AND ${t.packageId} IS NULL)) AND (${t.deliveryMode} <> 'WAREHOUSE' OR (${t.directTwInTransitAt} IS NULL AND ${t.deliveredTwAt} IS NULL))`),
  index("mallItems_progress_idx").on(t.progressStatus, t.warehouseId),
  check("mallItems_quantity_check", sql`${t.quantity} BETWEEN 1 AND 10000`), mallMoneyCheck("mallItems_unitPrice_check", t.unitPrice, true), mallMoneyCheck("mallItems_lineTotal_check", t.lineTotal, true),
  check("mallItems_lineTotal_check_exact", sql`${t.lineTotal} = ${t.unitPrice} * ${t.quantity}`),
  mallStateCheck("mallItems_delivery_check", t.deliveryMode, ["WAREHOUSE", "DIRECT_TW"]), mallStateCheck("mallItems_sale_check", t.saleMode, ["IN_STOCK", "PREORDER"]),
  check("mallItems_restock_check", sql`(${t.restockedAt} IS NULL OR ${t.fulfilledAt} IS NULL OR ${t.receivedBackAt} IS NOT NULL) AND NOT (${t.restockedAt} IS NOT NULL AND ${t.reservationReleasedAt} IS NOT NULL)`),
  check("mallItems_leadTime_check", sql`(${t.leadTimeDays} IS NULL OR ${t.leadTimeDays} BETWEEN 1 AND 3650) AND (${t.saleMode} <> 'PREORDER' OR ${t.leadTimeDays} IS NOT NULL)`),
]);
export type MallOrderItem = typeof mallOrderItems.$inferSelect;
export type InsertMallOrderItem = typeof mallOrderItems.$inferInsert;

export const mallExtraChargeQuotes = pgTable("mall_extra_charge_quotes", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull().references(() => mallOrders.id, { onDelete: "restrict" }), groupId: integer("groupId").notNull(),
  revision: integer("revision").notNull(), amount: mallMoney("amount").notNull(), description: text("description").notNull(), status: varchar("status", { length: 16 }).$type<MallQuoteStatus>().default("QUOTED").notNull(),
  acceptedAt: timestamp("acceptedAt", { withTimezone: true }), acceptedBy: integer("acceptedBy").references(() => users.id, { onDelete: "set null" }),
  createdBy: integer("createdBy").references(() => users.id, { onDelete: "set null" }), createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex("mallQuotes_group_revision_unique").on(t.groupId, t.revision), uniqueIndex("mallQuotes_id_order_group_unique").on(t.id, t.orderId, t.groupId),
  uniqueIndex("mallQuotes_single_current_unique").on(t.groupId).where(sql`${t.status} <> 'SUPERSEDED'`),
  foreignKey({ name: "mallQuotes_group_order_fk", columns: [t.groupId, t.orderId], foreignColumns: [mallFulfillmentGroups.id, mallFulfillmentGroups.orderId] }).onDelete("restrict"),
  mallMoneyCheck("mallQuotes_amount_check", t.amount), mallStateCheck("mallQuotes_status_check", t.status, ["QUOTED", "ACCEPTED", "SUPERSEDED"]),
  check("mallQuotes_revision_description_check", sql`${t.revision} > 0 AND length(trim(${t.description})) > 0`),
  check("mallQuotes_acceptance_check", sql`${t.status} <> 'ACCEPTED' OR (${t.acceptedAt} IS NOT NULL )`),
]);
export type MallExtraChargeQuote = typeof mallExtraChargeQuotes.$inferSelect;
export type InsertMallExtraChargeQuote = typeof mallExtraChargeQuotes.$inferInsert;

export const mallPayments = pgTable("mall_payments", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull(), userId: integer("userId").references(() => users.id, { onDelete: "set null" }),
  groupId: integer("groupId"), quoteId: integer("quoteId"), purpose: varchar("purpose", { length: 8 }).$type<"BASE" | "EXTRA">().notNull(),
  amount: mallMoney("amount").notNull(), currency: varchar("currency", { length: 3 }).$type<"TWD">().default("TWD").notNull(), status: varchar("status", { length: 16 }).$type<MallPaymentStatus>().default("PENDING").notNull(),
  proofUrl: text("proofUrl"), bankLastFive: varchar("bankLastFive", { length: 5 }), note: text("note"), submittedAt: timestamp("submittedAt", { withTimezone: true }),
  reviewedBy: integer("reviewedBy").references(() => users.id, { onDelete: "set null" }), reviewedAt: timestamp("reviewedAt", { withTimezone: true }), reviewReason: text("reviewReason"), ...mallDates(),
}, t => [
  uniqueIndex("mallPayments_base_order_unique").on(t.orderId).where(sql`${t.purpose} = 'BASE'`), uniqueIndex("mallPayments_quote_unique").on(t.quoteId),
  index("mallPayments_status_created_idx").on(t.status, t.createdAt), index("mallPayments_orderId_idx").on(t.orderId), index("mallPayments_userId_idx").on(t.userId),
  foreignKey({ name: "mallPayments_order_user_fk", columns: [t.orderId, t.userId], foreignColumns: [mallOrders.id, mallOrders.userId] }).onDelete("restrict").onUpdate("cascade"),
  foreignKey({ name: "mallPayments_group_order_fk", columns: [t.groupId, t.orderId], foreignColumns: [mallFulfillmentGroups.id, mallFulfillmentGroups.orderId] }).onDelete("restrict"),
  foreignKey({ name: "mallPayments_quote_order_group_fk", columns: [t.quoteId, t.orderId, t.groupId], foreignColumns: [mallExtraChargeQuotes.id, mallExtraChargeQuotes.orderId, mallExtraChargeQuotes.groupId] }).onDelete("restrict"),
  check("mallPayments_purpose_check", sql`(${t.purpose} = 'BASE' AND ${t.groupId} IS NULL AND ${t.quoteId} IS NULL) OR (${t.purpose} = 'EXTRA' AND ${t.groupId} IS NOT NULL AND ${t.quoteId} IS NOT NULL)`),
  check("mallPayments_amount_check", sql`${t.amount} <= 999999999999.99 AND (${t.amount} > 0 OR (${t.amount} = 0 AND ${t.purpose} = 'BASE' AND ${t.note} IS NOT NULL AND ${t.note} = 'MALL_INTERNAL_FUNDING_NO_BANK_TRANSFER'))`), mallStateCheck("mallPayments_status_check", t.status, ["PENDING", "REVIEWING", "APPROVED", "REJECTED", "REFUNDED"]),
  check("mallPayments_currency_check", sql`${t.currency} = 'TWD'`), check("mallPayments_bankLastFive_check", sql`${t.bankLastFive} IS NULL OR ${t.bankLastFive} ~ '^[0-9]{5}$'`),
  check("mallPayments_proof_check", sql`${t.status} <> 'REVIEWING' OR (${t.proofUrl} IS NOT NULL AND ${t.submittedAt} IS NOT NULL)`),
  check("mallPayments_review_check", sql`${t.status} NOT IN ('APPROVED','REJECTED','REFUNDED') OR (${t.reviewedAt} IS NOT NULL)`),
]);
export type MallPayment = typeof mallPayments.$inferSelect;
export type InsertMallPayment = typeof mallPayments.$inferInsert;

export const mallOrderEvents = pgTable("mall_order_events", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull(), userId: integer("userId").references(() => users.id, { onDelete: "set null" }), groupId: integer("groupId"),
  type: varchar("type", { length: 64 }).notNull(), message: text("message").notNull(), actorUserId: integer("actorUserId").references(() => users.id, { onDelete: "set null" }),
  metadata: json("metadata").$type<Record<string, unknown>>(), dedupeKey: varchar("dedupeKey", { length: 128 }), createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  uniqueIndex("mallEvents_order_dedupe_unique").on(t.orderId, t.dedupeKey), index("mallEvents_order_created_idx").on(t.orderId, t.createdAt), index("mallEvents_user_created_idx").on(t.userId, t.createdAt),
  foreignKey({ name: "mallEvents_order_user_fk", columns: [t.orderId, t.userId], foreignColumns: [mallOrders.id, mallOrders.userId] }).onDelete("restrict").onUpdate("cascade"),
  foreignKey({ name: "mallEvents_group_order_fk", columns: [t.groupId, t.orderId], foreignColumns: [mallFulfillmentGroups.id, mallFulfillmentGroups.orderId] }).onDelete("restrict"),
  check("mallEvents_type_message_check", sql`length(trim(${t.type})) > 0 AND length(trim(${t.message})) > 0`),
]);
export type MallOrderEvent = typeof mallOrderEvents.$inferSelect;
export type InsertMallOrderEvent = typeof mallOrderEvents.$inferInsert;

export const mallReturns = pgTable("mall_returns", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull(), userId: integer("userId").references(() => users.id, { onDelete: "set null" }),
  status: varchar("status", { length: 16 }).$type<MallReturnStatus>().default("REQUESTED").notNull(), reason: text("reason").notNull(), reviewReason: text("reviewReason"),
  reviewedBy: integer("reviewedBy").references(() => users.id, { onDelete: "set null" }), refundedAmount: mallMoney("refundedAmount"), bankReference: varchar("bankReference", { length: 128 }),
  refundedAt: timestamp("refundedAt", { withTimezone: true }), refundRecordedBy: integer("refundRecordedBy").references(() => users.id, { onDelete: "set null" }),
  requestedAt: timestamp("requestedAt", { withTimezone: true }).defaultNow().notNull(), reviewedAt: timestamp("reviewedAt", { withTimezone: true }), receivedAt: timestamp("receivedAt", { withTimezone: true }),
  receivedItemIds: json("receivedItemIds").$type<number[]>().default([]).notNull(), restockedItemIds: json("restockedItemIds").$type<number[]>().default([]).notNull(), ...mallDates(),
}, t => [
  uniqueIndex("mallReturns_active_order_unique").on(t.orderId).where(sql`${t.status} <> 'REJECTED'`), uniqueIndex("mallReturns_bankReference_unique").on(t.bankReference),
  index("mallReturns_orderId_idx").on(t.orderId), index("mallReturns_status_requested_idx").on(t.status, t.requestedAt),
  foreignKey({ name: "mallReturns_order_user_fk", columns: [t.orderId, t.userId], foreignColumns: [mallOrders.id, mallOrders.userId] }).onDelete("restrict").onUpdate("cascade"),
  mallStateCheck("mallReturns_status_check", t.status, ["REQUESTED", "APPROVED", "REJECTED", "RECEIVED", "REFUNDED"]),
  check("mallReturns_reason_check", sql`length(trim(${t.reason})) > 0`),
  check("mallReturns_refund_amount_check", sql`${t.refundedAmount} IS NULL OR (${t.refundedAmount} > 0 AND ${t.refundedAmount} <= 999999999999.99)`),
  check("mallReturns_review_check", sql`${t.status} = 'REQUESTED' OR (${t.reviewedAt} IS NOT NULL)`),
  check("mallReturns_refund_check", sql`${t.status} <> 'REFUNDED' OR (${t.refundedAmount} IS NOT NULL AND ${t.bankReference} IS NOT NULL AND length(trim(${t.bankReference})) > 0 AND ${t.refundedAt} IS NOT NULL )`),
]);
export type MallReturn = typeof mallReturns.$inferSelect;
export type InsertMallReturn = typeof mallReturns.$inferInsert;

export const mallSettings = pgTable("mall_settings", {
  id: integer("id").primaryKey().default(1), enabled: boolean("enabled").default(false).notNull(), paymentWindowHours: integer("paymentWindowHours"),
  notices: json("notices").$type<string[]>().default([]).notNull(), revision: integer("revision").default(1).notNull(), updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [check("mallSettings_singleton_check", sql`${t.id} = 1 AND ${t.revision} > 0`), check("mallSettings_paymentWindow_check", sql`${t.paymentWindowHours} IS NULL OR ${t.paymentWindowHours} BETWEEN 1 AND 8760`)]);
export type MallSettings = typeof mallSettings.$inferSelect;
export type InsertMallSettings = typeof mallSettings.$inferInsert;

// ─── V397 additive contracts; manual SQL only, never startup ensure ───
export const mallPromotions = pgTable("mall_promotions", {
  id: serial("id").primaryKey(), skuId: integer("skuId").notNull().references(() => mallSkus.id, { onDelete: "restrict" }),
  deliveryMode: varchar("deliveryMode", { length: 16 }).$type<DeliveryMode>().notNull(), type: varchar("type", { length: 16 }).$type<MallPromotionType>().notNull(),
  value: numeric("value", { precision: 16, scale: 4 }).notNull(), startsAt: timestamp("startsAt", { withTimezone: true }).notNull(), endsAt: timestamp("endsAt", { withTimezone: true }).notNull(),
  isEnabled: boolean("isEnabled").default(false).notNull(), revision: integer("revision").default(1).notNull(),
  createdBy: integer("createdBy").notNull().references(() => users.id, { onDelete: "restrict" }), updatedBy: integer("updatedBy").notNull().references(() => users.id, { onDelete: "restrict" }), reason: text("reason").notNull(), ...mallDates(),
}, t => [
  index("mallPromotions_sku_delivery_period_idx").on(t.skuId, t.deliveryMode, t.startsAt, t.endsAt),
  check("mallPromotions_period_revision_check", sql`${t.startsAt} < ${t.endsAt} AND ${t.revision} > 0 AND length(trim(${t.reason})) > 0`),
  mallStateCheck("mallPromotions_delivery_check", t.deliveryMode, ["WAREHOUSE", "DIRECT_TW"]),
  check("mallPromotions_type_value_check", sql`${t.value} > 0 AND ((${t.type} = 'PERCENT_OFF' AND ${t.value} < 100) OR (${t.type} IN ('DIRECT_PRICE','AMOUNT_OFF') AND ${t.value} <= 999999999999.99 AND ${t.value} = round(${t.value}, 2)))`),
]);
// Manual SQL additionally installs native range EXCLUDE USING gist: no btree_gist extension required.
export type MallPromotion = typeof mallPromotions.$inferSelect;
export type InsertMallPromotion = typeof mallPromotions.$inferInsert;

export const mallSkuCosts = pgTable("mall_sku_costs", {
  skuId: integer("skuId").primaryKey().references(() => mallSkus.id, { onDelete: "restrict" }),
  productCostCny: numeric("productCostCny", { precision: 16, scale: 4 }), chinaFreightCny: numeric("chinaFreightCny", { precision: 16, scale: 4 }), reinforcementCny: numeric("reinforcementCny", { precision: 16, scale: 4 }), taiwanFreightTwd: numeric("taiwanFreightTwd", { precision: 16, scale: 4 }), exchangeRate: numeric("exchangeRate", { precision: 18, scale: 8 }),
  rateSource: varchar("rateSource", { length: 256 }), rateAsOf: timestamp("rateAsOf", { withTimezone: true }), revision: integer("revision").default(1).notNull(),
  createdBy: integer("createdBy").notNull().references(() => users.id, { onDelete: "restrict" }), updatedBy: integer("updatedBy").notNull().references(() => users.id, { onDelete: "restrict" }), reason: text("reason").notNull(), ...mallDates(),
}, t => [check("mallSkuCosts_amount_check", sql`(${t.productCostCny} IS NULL OR ${t.productCostCny} BETWEEN 0 AND 999999999999.9999) AND (${t.chinaFreightCny} IS NULL OR ${t.chinaFreightCny} BETWEEN 0 AND 999999999999.9999) AND (${t.reinforcementCny} IS NULL OR ${t.reinforcementCny} BETWEEN 0 AND 999999999999.9999) AND (${t.taiwanFreightTwd} IS NULL OR ${t.taiwanFreightTwd} BETWEEN 0 AND 999999999999.9999) AND (${t.exchangeRate} IS NULL OR ${t.exchangeRate} > 0 AND ${t.exchangeRate} <= 9999999999.99999999)`), check("mallSkuCosts_revision_check", sql`${t.revision} > 0 AND length(trim(${t.reason})) > 0`)]);
export type MallSkuCost = typeof mallSkuCosts.$inferSelect;
export type InsertMallSkuCost = typeof mallSkuCosts.$inferInsert;

export const mallOrderNumberCounters = pgTable("mall_order_number_counters", {
  taipeiMinute: varchar("taipeiMinute", { length: 12 }).primaryKey(), lastSequence: bigint("lastSequence", { mode: "bigint" }).notNull(), updatedAt: timestamp("updatedAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [check("mallOrderNumberCounters_format_check", sql`${t.taipeiMinute} ~ '^[0-9]{12}$' AND ${t.lastSequence} > 0`)]);
export type MallOrderNumberCounter = typeof mallOrderNumberCounters.$inferSelect;
export type InsertMallOrderNumberCounter = typeof mallOrderNumberCounters.$inferInsert;

export const mallInvoiceIntents = pgTable("mall_invoice_intents", {
  id: serial("id").primaryKey(), orderId: integer("orderId").notNull().references(() => mallOrders.id, { onDelete: "restrict" }), invoiceId: integer("invoiceId").references(() => invoices.id, { onDelete: "restrict" }),
  orderKey: varchar("orderKey", { length: 128 }).notNull(), merchantIdentity: varchar("merchantIdentity", { length: 128 }).notNull(), payload: json("payload").$type<MallInvoiceIntentPayload>().notNull(), payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
  state: varchar("state", { length: 32 }).$type<MallInvoiceIntentState>().default("PREPARED").notNull(), revision: integer("revision").default(1).notNull(),
  preparedBy: integer("preparedBy").notNull().references(() => users.id, { onDelete: "restrict" }), preparedAt: timestamp("preparedAt", { withTimezone: true }).defaultNow().notNull(), attemptedAt: timestamp("attemptedAt", { withTimezone: true }), confirmedAt: timestamp("confirmedAt", { withTimezone: true }), lastError: text("lastError"), ...mallDates(),
}, t => [uniqueIndex("mallInvoiceIntents_order_unique").on(t.orderId), uniqueIndex("mallInvoiceIntents_invoice_unique").on(t.invoiceId), uniqueIndex("mallInvoiceIntents_merchant_key_unique").on(t.merchantIdentity, t.orderKey), check("mallInvoiceIntents_identity_check", sql`${t.orderKey} = 'MALL-' || ${t.orderId}::text AND length(trim(${t.merchantIdentity})) > 0 AND ${t.payloadHash} ~ '^[a-f0-9]{64}$' AND ${t.revision} > 0`), mallStateCheck("mallInvoiceIntents_state_check", t.state, ["PREPARED", "SENDING", "UNKNOWN", "CONFIRMED", "REJECTED", "NOT_SENT", "FINANCE_REQUIRED"])]);
export type MallInvoiceIntent = typeof mallInvoiceIntents.$inferSelect;
export type InsertMallInvoiceIntent = typeof mallInvoiceIntents.$inferInsert;

// V402 additive models; migration is explicit and never run at application startup.
export const packageClaimSubmissionReceipts = pgTable("package_claim_submission_receipts", {
  packageId: integer("packageId").notNull().references(() => packages.id, { onDelete: "restrict" }),
  userId: integer("userId").notNull().references(() => users.id, { onDelete: "restrict" }),
  requestId: varchar("requestId", { length: 64 }).notNull(), payloadHash: varchar("payloadHash", { length: 64 }).notNull(),
  resultRevision: integer("resultRevision").notNull(), submittedAt: timestamp("submittedAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [primaryKey({ columns: [t.packageId, t.userId, t.requestId] }), check("v402_claim_receipt_check", sql`${t.resultRevision} >= 0 AND ${t.payloadHash} ~ '^[a-f0-9]{64}$' AND ${t.requestId} ~ '^[A-Za-z0-9_-]{8,64}$'`)]);

export const mallWishlistItems = pgTable("mall_wishlist_items", {
  id: serial("id").primaryKey(), userId: integer("userId").notNull().references(() => users.id, { onDelete: "cascade" }),
  productId: integer("productId").notNull().references(() => mallProducts.id, { onDelete: "restrict" }),
  preferredSkuId: integer("preferredSkuId").references(() => mallSkus.id, { onDelete: "set null" }),
  preferredDeliveryMode: varchar("preferredDeliveryMode", { length: 16 }).$type<DeliveryMode>(),
  savedProductName: varchar("savedProductName", { length: 256 }).notNull(), savedSkuLabel: varchar("savedSkuLabel", { length: 256 }), savedSkuCode: varchar("savedSkuCode", { length: 64 }),
  savedWarehousePrice: mallMoney("savedWarehousePrice"), savedDirectPrice: mallMoney("savedDirectPrice"), savedPriceAt: timestamp("savedPriceAt", { withTimezone: true }), ...mallDates(),
}, t => [uniqueIndex("v402_wishlist_user_product_unique").on(t.userId, t.productId), index("v402_wishlist_user_id_idx").on(t.userId, t.id.desc()),
  check("v402_wishlist_identity_check", sql`${t.userId} > 0 AND ${t.productId} > 0 AND length(trim(${t.savedProductName})) > 0 AND (${t.preferredSkuId} IS NULL OR ${t.preferredSkuId} > 0) AND (${t.preferredDeliveryMode} IS NULL OR ${t.preferredDeliveryMode} IN ('WAREHOUSE','DIRECT_TW'))`),
  check("v402_wishlist_price_check", sql`(${t.savedWarehousePrice} IS NULL OR ${t.savedWarehousePrice} BETWEEN 0 AND 999999999999.99) AND (${t.savedDirectPrice} IS NULL OR ${t.savedDirectPrice} BETWEEN 0 AND 999999999999.99) AND ((${t.savedWarehousePrice} IS NULL AND ${t.savedDirectPrice} IS NULL AND ${t.savedPriceAt} IS NULL) OR (${t.savedPriceAt} IS NOT NULL AND ${t.savedSkuCode} IS NOT NULL AND ${t.savedSkuLabel} IS NOT NULL))`),
]);

export const memberOnboardingProgress = pgTable("member_onboarding_progress", {
  userId: integer("userId").primaryKey().references(() => users.id, { onDelete: "cascade" }), tutorialRevision: varchar("tutorialRevision", { length: 32 }).default("v402-1").notNull(),
  status: varchar("status", { length: 16 }).default("not_started").notNull(), doneMask: integer("doneMask").default(0).notNull(), deferredMask: integer("deferredMask").default(0).notNull(),
  firstPrealertRecordedAt: timestamp("firstPrealertRecordedAt", { withTimezone: true }), revision: integer("revision").default(1).notNull(), ...mallDates(),
}, t => [check("v402_onboarding_check", sql`${t.revision} > 0 AND ${t.status} IN ('not_started','in_progress','paused','skipped','completed') AND ${t.doneMask} BETWEEN 0 AND 15 AND ${t.deferredMask} IN (0,4) AND (${t.doneMask} & ${t.deferredMask}) = 0 AND (${t.status} <> 'completed' OR (${t.doneMask} | ${t.deferredMask}) = 15) AND ((${t.doneMask} & 4) = 0 OR ${t.firstPrealertRecordedAt} IS NOT NULL)`)]);

export const warehouseExceptionCases = pgTable("warehouse_exception_cases", {
  id: serial("id").primaryKey(), packageId: integer("packageId").references(() => packages.id, { onDelete: "restrict" }), trackingNumber: varchar("trackingNumber", { length: 128 }), normalizedTracking: varchar("normalizedTracking", { length: 128 }).notNull(),
  originalWarehouseId: integer("originalWarehouseId").references(() => warehouses.id, { onDelete: "restrict" }), observedWarehouseId: integer("observedWarehouseId").references(() => warehouses.id, { onDelete: "restrict" }), responsibleWarehouseId: integer("responsibleWarehouseId").references(() => warehouses.id, { onDelete: "restrict" }),
  openedBy: integer("openedBy").notNull().references(() => users.id, { onDelete: "restrict" }), assigneeId: integer("assigneeId").references(() => users.id, { onDelete: "restrict" }),
  category: varchar("category", { length: 32 }).notNull(), reason: text("reason").notNull(), status: varchar("status", { length: 16 }).default("OPEN").notNull(), revision: integer("revision").default(0).notNull(),
  conclusion: text("conclusion"), resolvedAt: timestamp("resolvedAt", { withTimezone: true }), clientRequestId: varchar("clientRequestId", { length: 128 }).notNull(), requestHash: varchar("requestHash", { length: 64 }).notNull(), ...mallDates(),
}, t => [uniqueIndex("v402_exception_request_unique").on(t.openedBy, t.clientRequestId), uniqueIndex("v402_exception_open_tracking_unique").on(t.normalizedTracking).where(sql`${t.status} <> 'RESOLVED'`), index("v402_exception_queue_idx").on(t.status, t.responsibleWarehouseId, t.createdAt, t.id),
  check("v402_exception_case_check", sql`(${t.packageId} IS NOT NULL OR (${t.trackingNumber} IS NOT NULL AND length(trim(${t.trackingNumber})) > 0)) AND length(${t.normalizedTracking}) > 0 AND ${t.revision} >= 0 AND ${t.category} IN ('WRONG_WAREHOUSE','LABEL_MISMATCH','DAMAGED','MISSING','OTHER') AND length(trim(${t.reason})) > 0 AND ${t.status} IN ('OPEN','IN_PROGRESS','RESOLVED') AND ((${t.status} = 'RESOLVED' AND ${t.resolvedAt} IS NOT NULL AND ${t.conclusion} IS NOT NULL AND length(trim(${t.conclusion})) > 0) OR (${t.status} <> 'RESOLVED' AND ${t.resolvedAt} IS NULL AND ${t.conclusion} IS NULL)) AND ${t.requestHash} ~ '^[a-f0-9]{64}$'`),
]);
export const warehouseExceptionEvents = pgTable("warehouse_exception_events", {
  id: serial("id").primaryKey(), caseId: integer("caseId").notNull().references(() => warehouseExceptionCases.id, { onDelete: "restrict" }), actorUserId: integer("actorUserId").notNull().references(() => users.id, { onDelete: "restrict" }),
  eventType: varchar("eventType", { length: 32 }).notNull(), caseRevision: integer("caseRevision").notNull(), reason: text("reason").notNull(), details: text("details"), attachments: jsonb("attachments").$type<string[]>().default([]).notNull(),
  clientRequestId: varchar("clientRequestId", { length: 128 }).notNull(), requestHash: varchar("requestHash", { length: 64 }).notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("v402_exception_event_request_unique").on(t.actorUserId, t.clientRequestId), uniqueIndex("v402_exception_event_revision_unique").on(t.caseId, t.caseRevision), index("v402_exception_event_case_idx").on(t.caseId, t.createdAt, t.id), check("v402_exception_event_check", sql`${t.caseRevision} >= 0 AND ${t.eventType} IN ('OPENED','COMMENT','EVIDENCE','HANDOFF','ACCEPT','RESOLVE') AND length(trim(${t.reason})) > 0 AND jsonb_typeof(${t.attachments}) = 'array' AND jsonb_array_length(${t.attachments}) <= 5 AND ${t.requestHash} ~ '^[a-f0-9]{64}$'`)]);

export const paymentProofEvents = pgTable("payment_proof_events", {
  id: serial("id").primaryKey(), shipmentId: integer("shipmentId").references(() => shipments.id, { onDelete: "restrict" }), mallPaymentId: integer("mallPaymentId").references(() => mallPayments.id, { onDelete: "restrict" }), bankTransferId: integer("bankTransferId").references(() => bankTransfers.id, { onDelete: "restrict" }),
  eventType: varchar("eventType", { length: 24 }).notNull(), proofUrl: text("proofUrl"), originalSubmittedAt: timestamp("originalSubmittedAt", { withTimezone: true }), reasonCode: varchar("reasonCode", { length: 32 }), customerReason: varchar("customerReason", { length: 500 }),
  actorUserId: integer("actorUserId").references(() => users.id, { onDelete: "set null" }), operationKey: varchar("operationKey", { length: 128 }).notNull(), requestHash: varchar("requestHash", { length: 64 }).notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("v402_proof_shipment_key_unique").on(t.shipmentId, t.operationKey).where(sql`${t.shipmentId} IS NOT NULL`), uniqueIndex("v402_proof_mall_key_unique").on(t.mallPaymentId, t.operationKey).where(sql`${t.mallPaymentId} IS NOT NULL`), uniqueIndex("v402_proof_transfer_key_unique").on(t.bankTransferId, t.operationKey).where(sql`${t.bankTransferId} IS NOT NULL`),
  index("v402_proof_shipment_history_idx").on(t.shipmentId, t.createdAt, t.id), index("v402_proof_mall_history_idx").on(t.mallPaymentId, t.createdAt, t.id), index("v402_proof_transfer_history_idx").on(t.bankTransferId, t.createdAt, t.id),
  check("v402_proof_target_check", sql`num_nonnulls(${t.shipmentId}, ${t.mallPaymentId}, ${t.bankTransferId}) = 1 AND ${t.requestHash} ~ '^[a-f0-9]{64}$' AND ${t.eventType} IN ('SUBMITTED','REVIEW_STARTED','REJECTED','APPROVED','LEGACY_CAPTURE')`),
  check("v402_proof_type_check", sql`(${t.eventType} <> 'SUBMITTED' OR (${t.proofUrl} IS NOT NULL AND ${t.proofUrl} ~ '^https://' AND ${t.originalSubmittedAt} IS NOT NULL)) AND (${t.eventType} <> 'REJECTED' OR (${t.reasonCode} IS NOT NULL AND ${t.customerReason} IS NOT NULL AND ${t.reasonCode} IN ('UNREADABLE','DETAIL_MISMATCH','AMOUNT_MISMATCH','ACCOUNT_MISMATCH','OTHER') AND length(trim(${t.customerReason})) BETWEEN 1 AND 500))`),
]);

export const operationReceipts = pgTable("operation_receipts", {
  id: serial("id").primaryKey(), actorId: integer("actor_id").notNull().references(() => users.id, { onDelete: "restrict" }), operationKind: varchar("operation_kind", { length: 40 }).notNull(), operationKey: varchar("operation_key", { length: 128 }).notNull(),
  requestHash: varchar("request_hash", { length: 64 }).notNull(), resourceIds: jsonb("resource_ids").$type<number[]>().notNull(), committedAt: timestamp("committed_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [uniqueIndex("v402_operation_actor_kind_key_unique").on(t.actorId, t.operationKind, t.operationKey), check("v402_operation_receipt_check", sql`${t.actorId} > 0 AND ${t.operationKind} IN ('package_create','package_batch_create','package_update','mall_cart_add','mall_cart_update','mall_cart_remove') AND ${t.operationKey} ~ '^[A-Za-z0-9_-]{8,128}$' AND ${t.requestHash} ~ '^[a-f0-9]{64}$' AND jsonb_typeof(${t.resourceIds}) = 'array' AND jsonb_array_length(${t.resourceIds}) > 0 AND NOT jsonb_path_exists(${t.resourceIds}, '$[*] ? (@.type() != "number" || @ <= 0 || @ > 2147483647 || @.floor() != @)')`)]);
