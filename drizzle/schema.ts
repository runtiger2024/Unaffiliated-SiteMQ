import {
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  varchar,
  boolean,
  json,
  real,
  numeric,
  uniqueIndex,
  index,
  serial,
} from "drizzle-orm/pg-core";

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
    claimProof: text("claimProof"),
    exceptionStatus: varchar("exceptionStatus", { length: 32 }),
    exceptionNote: text("exceptionNote"),
    billingCategory: varchar("billingCategory", { length: 64 }),
    claimReviewStatus: varchar("claimReviewStatus", { length: 32 }),
    userId: integer("userId").notNull(),
    shipmentId: integer("shipmentId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("packages_userId_idx").on(t.userId),
    index("packages_shipmentId_idx").on(t.shipmentId),
    index("packages_status_idx").on(t.status, t.createdAt),
    index("packages_userId_status_idx").on(t.userId, t.status),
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
    totalCost: real("totalCost"),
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
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().notNull(),
  },
  (t) => [
    index("shipments_userId_idx").on(t.userId),
    index("shipments_status_idx").on(t.status),
    index("shipments_userId_status_idx").on(t.userId, t.status),
    index("shipments_createdAt_idx").on(t.createdAt),
    uniqueIndex("shipments_taipeiBusinessDate_dailySequence_unique").on(t.taipeiBusinessDate, t.dailySequence),
    uniqueIndex("shipments_userId_appRequestKey_unique").on(t.userId, t.appRequestKey),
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
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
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
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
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
    message: text("message"),
    status: linePushLogStatusEnum("status").notNull(),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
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
