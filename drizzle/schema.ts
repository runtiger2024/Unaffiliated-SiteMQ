import {
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
  boolean,
  json,
  float,
  decimal,
  uniqueIndex,
  index,
} from "drizzle-orm/mysql-core";

// ─── 1. Users ───
export const users = mysqlTable(
  "users",
  {
    id: int("id").autoincrement().primaryKey(),
    openId: varchar("openId", { length: 64 }).notNull().unique(),
    piggyId: varchar("piggyId", { length: 64 }).unique(),
    email: varchar("email", { length: 320 }),
    name: text("name"),
    avatar: text("avatar"),
    phone: varchar("phone", { length: 32 }),
    defaultAddress: text("defaultAddress"),
    defaultTaxId: varchar("defaultTaxId", { length: 32 }),
    defaultInvoiceTitle: varchar("defaultInvoiceTitle", { length: 128 }),
    permissions: json("permissions").$type<string[]>(),
    isActive: boolean("isActive").default(true).notNull(),
    loginMethod: varchar("loginMethod", { length: 64 }),
    role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
    level: varchar("level", { length: 16 }).default("NORMAL").notNull(),
    memberNo: varchar("memberNo", { length: 16 }).unique(),
    referralCode: varchar("referralCode", { length: 32 }).unique(),
    referrerId: int("referrerId"),
    lineUserId: varchar("lineUserId", { length: 128 }),
    lineDisplayName: varchar("lineDisplayName", { length: 128 }),
    linePictureUrl: text("linePictureUrl"),
    lineLinkedAt: timestamp("lineLinkedAt"),
    emailVerified: boolean("emailVerified").default(false).notNull(),
    emailVerifyToken: varchar("emailVerifyToken", { length: 128 }),
    emailVerifyExpiry: timestamp("emailVerifyExpiry"),
    notificationPrefs: json("notificationPrefs").$type<Record<string, boolean>>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
    lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
  },
  (t) => [
    index("users_createdAt_idx").on(t.createdAt),
    index("users_isActive_idx").on(t.isActive, t.createdAt),
  ]
);

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ─── 2. Packages ───
export const packages = mysqlTable(
  "packages",
  {
    id: int("id").autoincrement().primaryKey(),
    trackingNumber: varchar("trackingNumber", { length: 128 }).notNull().unique(),
    productName: varchar("productName", { length: 256 }).notNull(),
    quantity: int("quantity").default(1).notNull(),
    note: text("note"),
    productUrl: text("productUrl"),
    modelNumber: varchar("modelNumber", { length: 128 }),
    spec: text("spec"),
    productImages: json("productImages").$type<string[]>(),
    warehouseImages: json("warehouseImages").$type<string[]>(),
    warehouseThumbnails: json("warehouseThumbnails").$type<string[]>(),
    status: varchar("status", { length: 32 }).default("PENDING").notNull(),
    arrivedBoxesJson: json("arrivedBoxesJson").$type<any[]>(),
    totalCalculatedFee: float("totalCalculatedFee"),
    warehouseRemark: text("warehouseRemark"),
    claimProof: text("claimProof"),
    exceptionStatus: varchar("exceptionStatus", { length: 32 }),
    exceptionNote: text("exceptionNote"),
    userId: int("userId").notNull(),
    shipmentId: int("shipmentId"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const shipments = mysqlTable(
  "shipments",
  {
    id: int("id").autoincrement().primaryKey(),
    shipmentNo: varchar("shipmentNo", { length: 64 }).unique(),
    recipientName: varchar("recipientName", { length: 128 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    shippingAddress: text("shippingAddress").notNull(),
    idNumber: varchar("idNumber", { length: 32 }).notNull(),
    taxId: varchar("taxId", { length: 32 }),
    invoiceTitle: varchar("invoiceTitle", { length: 128 }),
    note: text("note"),
    adminNote: text("adminNote"),
    additionalServices: json("additionalServices").$type<Record<string, any>>(),
    deliveryLocationRate: float("deliveryLocationRate"),
    deliveryLocationName: varchar("deliveryLocationName", { length: 64 }),
    status: varchar("status", { length: 32 }).default("AWAITING_REVIEW").notNull(),
    totalCost: float("totalCost"),
    totalWeight: float("totalWeight").default(0),
    totalCbm: float("totalCbm").default(0),
    totalCai: float("totalCai").default(0),
    packageCount: int("packageCount").default(0),
    trackingNumberTW: varchar("trackingNumberTW", { length: 128 }),
    paymentProof: text("paymentProof"),
    paymentProofUploadedAt: timestamp("paymentProofUploadedAt"),
    carrierType: varchar("carrierType", { length: 32 }).default("專車派送"),
    carrierId: varchar("carrierId", { length: 64 }),
    loadingDate: timestamp("loadingDate"),
    feeAdjustNote: text("feeAdjustNote"),
    originalFee: float("originalFee"),  // 費用調整前的原始金額（有值表示費用曾被調整）
    returnReason: text("returnReason"),
    invoiceNumber: varchar("invoiceNumber", { length: 64 }),
    invoiceDate: timestamp("invoiceDate"),
    invoiceRandomCode: varchar("invoiceRandomCode", { length: 16 }),
    invoiceStatus: varchar("invoiceStatus", { length: 32 }),
    productUrl: text("productUrl"),
    shipmentProductImages: json("shipmentProductImages").$type<string[]>(),
    paymentMethod: varchar("paymentMethod", { length: 32 }),
    pointsUsed: decimal("pointsUsed", { precision: 12, scale: 2 }).default("0"),
    pointsDiscount: decimal("pointsDiscount", { precision: 12, scale: 2 }).default("0"),
    breakdownJson: json("breakdownJson").$type<any>(),
    transactionId: int("transactionId").unique(),
    userId: int("userId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("shipments_userId_idx").on(t.userId),
    index("shipments_status_idx").on(t.status),
    index("shipments_userId_status_idx").on(t.userId, t.status),
    index("shipments_createdAt_idx").on(t.createdAt),
  ]
);

export type Shipment = typeof shipments.$inferSelect;
export type InsertShipment = typeof shipments.$inferInsert;

// ─── 4. CalculationQuotes ───
export const calculationQuotes = mysqlTable("calculation_quotes", {
  id: int("id").autoincrement().primaryKey(),
  calculationResult: json("calculationResult").$type<any>(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type CalculationQuote = typeof calculationQuotes.$inferSelect;

// ─── 5. ActivityLogs ───
export const activityLogs = mysqlTable(
  "activity_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    action: varchar("action", { length: 128 }).notNull(),
    targetId: varchar("targetId", { length: 64 }),
    details: text("details"),
    userId: int("userId").notNull(),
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
export const systemSettings = mysqlTable(
  "system_settings",
  {
    id: int("id").autoincrement().primaryKey(),
    key: varchar("settingKey", { length: 128 }).notNull().unique(),
    value: json("value").$type<any>(),
    category: varchar("category", { length: 64 }),
    group: varchar("settingGroup", { length: 64 }),
    type: varchar("settingType", { length: 32 }),
    description: text("description"),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [index("systemSettings_category_idx").on(t.category)]
);

export type SystemSetting = typeof systemSettings.$inferSelect;

// ─── 7. Recipients ───
export const recipients = mysqlTable(
  "recipients",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    name: varchar("name", { length: 128 }).notNull(),
    phone: varchar("phone", { length: 32 }).notNull(),
    address: text("address").notNull(),
    idNumber: varchar("idNumber", { length: 32 }),
    isDefault: boolean("isDefault").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [index("recipients_userId_idx").on(t.userId)]
);

export type Recipient = typeof recipients.$inferSelect;

// ─── 8. Notifications ───
export const notifications = mysqlTable(
  "notifications",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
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
export const wallets = mysqlTable("wallets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull().unique(),
  balance: decimal("balance", { precision: 12, scale: 2 }).default("0").notNull(),
  points: decimal("points", { precision: 12, scale: 2 }).default("0").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Wallet = typeof wallets.$inferSelect;

// ─── 10. Transactions ───
export const transactions = mysqlTable(
  "transactions",
  {
    id: int("id").autoincrement().primaryKey(),
    walletId: int("walletId").notNull(),
    amount: float("amount").notNull(),
    type: varchar("type", { length: 32 }).notNull(),
    status: varchar("status", { length: 32 }).notNull(),
    description: text("description"),
    proofImage: text("proofImage"),
    taxId: varchar("taxId", { length: 32 }),
    invoiceTitle: varchar("invoiceTitle", { length: 128 }),
    invoiceNumber: varchar("invoiceNumber", { length: 64 }),
    invoiceDate: timestamp("invoiceDate"),
    invoiceRandomCode: varchar("invoiceRandomCode", { length: 16 }),
    invoiceStatus: varchar("invoiceStatus", { length: 32 }),
    pointsChange: float("pointsChange").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const furnitureOrders = mysqlTable(
  "furniture_orders",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    factoryName: varchar("factoryName", { length: 256 }).notNull(),
    productName: varchar("productName", { length: 256 }).notNull(),
    productUrl: text("productUrl"),
    quantity: int("quantity").notNull(),
    priceRMB: float("priceRMB").notNull(),
    serviceFeeRMB: float("serviceFeeRMB").notNull(),
    exchangeRate: float("exchangeRate").notNull(),
    serviceFeeRate: float("serviceFeeRate").notNull(),
    totalAmountTWD: int("totalAmountTWD").notNull(),
    status: varchar("status", { length: 32 }).default("PENDING").notNull(),
    note: text("note"),
    adminRemark: text("adminRemark"),
    refImageUrl: text("refImageUrl"),
    invoiceUrl: text("invoiceUrl"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("furnitureOrders_userId_idx").on(t.userId),
    index("furnitureOrders_status_idx").on(t.status),
  ]
);

export type FurnitureOrder = typeof furnitureOrders.$inferSelect;

// ─── 12. ShipmentServiceItems ───
export const shipmentServiceItems = mysqlTable("shipment_service_items", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 128 }).notNull(),
  description: text("description"),
  price: float("price").default(0).notNull(),
  unit: varchar("unit", { length: 16 }).default("PIECE").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ShipmentServiceItem = typeof shipmentServiceItems.$inferSelect;

// ─── 13. News ───
export const news = mysqlTable(
  "news",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 256 }).notNull(),
    content: text("content").notNull(),
    category: varchar("category", { length: 32 }).default("GENERAL").notNull(),
    isImportant: boolean("isImportant").default(false).notNull(),
    isPublished: boolean("isPublished").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [index("news_createdAt_idx").on(t.createdAt)]
);

export type News = typeof news.$inferSelect;

// ─── 14. StaticContent ───
export const staticContents = mysqlTable("static_contents", {
  id: int("id").autoincrement().primaryKey(),
  key: varchar("contentKey", { length: 128 }).notNull().unique(),
  title: varchar("title", { length: 256 }).notNull(),
  content: text("content").notNull(),
  isActive: boolean("isActive").default(true).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type StaticContent = typeof staticContents.$inferSelect;

// ─── 15. FAQs ───
export const faqs = mysqlTable(
  "faqs",
  {
    id: int("id").autoincrement().primaryKey(),
    question: text("question").notNull(),
    answer: text("answer").notNull(),
    category: varchar("category", { length: 64 }),
    order: int("sortOrder").default(0).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [index("faqs_category_idx").on(t.category)]
);

export type FAQ = typeof faqs.$inferSelect;

// ─── 16. UserNotes ───
export const userNotes = mysqlTable(
  "user_notes",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId"),
    userName: varchar("userName", { length: 128 }).notNull(),
    userAvatar: text("userAvatar"),
    title: varchar("title", { length: 256 }).notNull(),
    content: text("content").notNull(),
    images: json("images").$type<string[]>(),
    category: varchar("category", { length: 32 }).default("general").notNull(),
    viewCount: int("viewCount").default(0).notNull(),
    likeCount: int("likeCount").default(0).notNull(),
    isPublished: boolean("isPublished").default(false).notNull(),
    isFeatured: boolean("isFeatured").default(false).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("userNotes_isPublished_idx").on(t.isPublished, t.createdAt),
    index("userNotes_category_idx").on(t.category),
  ]
);

export type UserNote = typeof userNotes.$inferSelect;

// ─── 17. NoteLikes ───
export const noteLikes = mysqlTable(
  "note_likes",
  {
    id: int("id").autoincrement().primaryKey(),
    noteId: int("noteId").notNull(),
    userId: int("userId").notNull(),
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
export const comments = mysqlTable(
  "comments",
  {
    id: int("id").autoincrement().primaryKey(),
    content: text("content").notNull(),
    userId: int("userId").notNull(),
    noteId: int("noteId"),
    newsId: int("newsId"),
    parentId: int("parentId"),
    likeCount: int("likeCount").default(0).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const commentLikes = mysqlTable(
  "comment_likes",
  {
    id: int("id").autoincrement().primaryKey(),
    commentId: int("commentId").notNull(),
    userId: int("userId").notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("commentLikes_commentId_userId_idx").on(t.commentId, t.userId),
    index("commentLikes_commentId_idx").on(t.commentId),
    index("commentLikes_userId_idx").on(t.userId),
  ]
);

export type CommentLike = typeof commentLikes.$inferSelect;

// ─── 20. LINE Broadcasts ───
export const lineBroadcasts = mysqlTable(
  "line_broadcasts",
  {
    id: int("id").autoincrement().primaryKey(),
    title: varchar("title", { length: 256 }).notNull(),
    message: text("message").notNull(),
    imageUrl: text("imageUrl"),
    targetType: mysqlEnum("targetType", ["all", "specific", "level"]).default("all").notNull(),
    targetFilter: json("targetFilter").$type<any>(),
    sentCount: int("sentCount").default(0).notNull(),
    failedCount: int("failedCount").default(0).notNull(),
    status: mysqlEnum("status", ["draft", "sending", "sent", "failed"]).default("draft").notNull(),
    sentAt: timestamp("sentAt"),
    sentBy: int("sentBy"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("lineBroadcasts_status_idx").on(t.status),
    index("lineBroadcasts_createdAt_idx").on(t.createdAt),
  ]
);

export type LineBroadcast = typeof lineBroadcasts.$inferSelect;
export type InsertLineBroadcast = typeof lineBroadcasts.$inferInsert;


// ─── 21. Invoices (光茂電子發票) ───
export const invoices = mysqlTable(
  "invoices",
  {
    id: int("id").autoincrement().primaryKey(),
    orderId: varchar("orderId", { length: 64 }).notNull().unique(),
    userId: int("userId"),
    shipmentId: int("shipmentId"),
    invoiceNumber: varchar("invoiceNumber", { length: 20 }),
    invoiceDate: timestamp("invoiceDate"),
    randomNumber: varchar("randomNumber", { length: 10 }),
    buyerIdentifier: varchar("buyerIdentifier", { length: 20 }).default("0000000000").notNull(),
    buyerName: varchar("buyerName", { length: 128 }).default("消費者").notNull(),
    buyerEmail: varchar("buyerEmail", { length: 320 }),
    carrierType: varchar("carrierType", { length: 20 }),
    carrierId: varchar("carrierId", { length: 128 }),
    npoban: varchar("npoban", { length: 20 }),
    salesAmount: decimal("salesAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    taxAmount: decimal("taxAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    totalAmount: decimal("totalAmount", { precision: 12, scale: 2 }).default("0").notNull(),
    items: json("items").$type<Array<{ description: string; quantity: number; unitPrice: number; amount: number }>>(),
    status: mysqlEnum("status", ["issued", "voided", "allowance", "error"]).default("issued").notNull(),
    amegoResponse: json("amegoResponse").$type<any>(),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const invoiceAllowances = mysqlTable(
  "invoice_allowances",
  {
    id: int("id").autoincrement().primaryKey(),
    invoiceId: int("invoiceId").notNull(),
    invoiceNumber: varchar("invoiceNumber", { length: 20 }).notNull(),
    allowanceNumber: varchar("allowanceNumber", { length: 20 }),
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    reason: text("reason"),
    status: mysqlEnum("status", ["issued", "voided", "error"]).default("issued").notNull(),
    amegoResponse: json("amegoResponse").$type<any>(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
  },
  (t) => [
    index("invoiceAllowances_invoiceId_idx").on(t.invoiceId),
  ]
);
export type InvoiceAllowance = typeof invoiceAllowances.$inferSelect;

// ─── 23. Payments (綠界金流) ───
export const payments = mysqlTable(
  "payments",
  {
    id: int("id").autoincrement().primaryKey(),
    merchantTradeNo: varchar("merchantTradeNo", { length: 64 }).notNull().unique(),
    userId: int("userId").notNull(),
    relatedType: mysqlEnum("relatedType", ["shipment", "wallet_topup", "furniture"]).notNull(),
    relatedId: int("relatedId"),
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    paymentMethod: mysqlEnum("paymentMethod", [
      "credit_card", "atm", "cvs_code", "barcode", "transfer"
    ]).notNull(),
    status: mysqlEnum("status", [
      "pending", "paid", "failed", "refunded", "expired"
    ]).default("pending").notNull(),
    ecpayTradeNo: varchar("ecpayTradeNo", { length: 64 }),
    paymentDate: timestamp("paymentDate"),
    expireDate: timestamp("expireDate"),
    bankCode: varchar("bankCode", { length: 10 }),
    vAccount: varchar("vAccount", { length: 20 }),
    paymentNo: varchar("paymentNo", { length: 20 }),
    barcode1: varchar("barcode1", { length: 20 }),
    barcode2: varchar("barcode2", { length: 20 }),
    barcode3: varchar("barcode3", { length: 20 }),
    refundAmount: decimal("refundAmount", { precision: 12, scale: 2 }),
    ecpayResponse: json("ecpayResponse").$type<any>(),
    errorMessage: text("errorMessage"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const bankTransfers = mysqlTable(
  "bank_transfers",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    paymentId: int("paymentId"),
    amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
    bankName: varchar("bankName", { length: 64 }),
    accountLast5: varchar("accountLast5", { length: 10 }),
    transferDate: timestamp("transferDate"),
    receiptImageUrl: text("receiptImageUrl"),
    status: mysqlEnum("status", [
      "pending", "reviewing", "approved", "rejected"
    ]).default("pending").notNull(),
    reviewedBy: int("reviewedBy"),
    reviewedAt: timestamp("reviewedAt"),
    rejectReason: text("rejectReason"),
    note: text("note"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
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
export const referralRewards = mysqlTable(
  "referral_rewards",
  {
    id: int("id").autoincrement().primaryKey(),
    referrerId: int("referrerId").notNull(),
    referredId: int("referredId").notNull(),
    rewardType: mysqlEnum("rewardType", ["signup", "first_shipment", "shipment"]).notNull(),
    points: decimal("points", { precision: 12, scale: 2 }).default("0").notNull(),
    relatedShipmentId: int("relatedShipmentId"),
    status: mysqlEnum("status", ["pending", "credited", "expired"]).default("pending").notNull(),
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
export const memberLevels = mysqlTable(
  "member_levels",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 64 }).notNull(),
    code: varchar("code", { length: 32 }).notNull().unique(),
    sortOrder: int("sortOrder").default(0).notNull(),
    color: varchar("color", { length: 16 }).default("#6B7280").notNull(),
    icon: varchar("icon", { length: 16 }).default("⭐").notNull(),
    // 升級門檻條件
    minShipments: int("minShipments").default(0).notNull(),
    minSpending: decimal("minSpending", { precision: 12, scale: 2 }).default("0").notNull(),
    // 等級權益
    discountRate: decimal("discountRate", { precision: 5, scale: 2 }).default("0").notNull(),
    pointsMultiplier: decimal("pointsMultiplier", { precision: 5, scale: 2 }).default("1.00").notNull(),
    freeInsurance: boolean("freeInsurance").default(false).notNull(),
    prioritySupport: boolean("prioritySupport").default(false).notNull(),
    description: text("description"),
    benefits: json("benefits").$type<string[]>(),
    isDefault: boolean("isDefault").default(false).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("memberLevels_sortOrder_idx").on(t.sortOrder),
    index("memberLevels_code_idx").on(t.code),
  ]
);
export type MemberLevel = typeof memberLevels.$inferSelect;
export type InsertMemberLevel = typeof memberLevels.$inferInsert;

// ─── 27. Admin Roles (管理員角色) ───
export const adminRoles = mysqlTable(
  "admin_roles",
  {
    id: int("id").autoincrement().primaryKey(),
    name: varchar("name", { length: 64 }).notNull().unique(),
    description: text("description"),
    permissions: json("permissions").$type<string[]>().notNull(),
    isSystem: boolean("isSystem").default(false).notNull(),
    isActive: boolean("isActive").default(true).notNull(),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  }
);
export type AdminRole = typeof adminRoles.$inferSelect;
export type InsertAdminRole = typeof adminRoles.$inferInsert;

// ─── 28. Admin Role Assignments (管理員角色指派) ───
export const adminRoleAssignments = mysqlTable(
  "admin_role_assignments",
  {
    id: int("id").autoincrement().primaryKey(),
    userId: int("userId").notNull(),
    roleId: int("roleId").notNull(),
    assignedBy: int("assignedBy").notNull(),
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
export const packageBoxes = mysqlTable(
  "package_boxes",
  {
    id: int("id").autoincrement().primaryKey(),
    packageId: int("packageId").notNull(),
    boxNumber: int("boxNumber").default(1).notNull(),
    length: float("length"), // cm
    width: float("width"),   // cm
    height: float("height"), // cm
    weight: float("weight"), // kg
    cbm: float("cbm"),       // 材積 (自動計算)
    type: varchar("type", { length: 32 }).default("general").notNull(), // 計價類別: general, special_a, special_b, special_c
    remark: text("remark"),
    createdAt: timestamp("createdAt").defaultNow().notNull(),
    updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  },
  (t) => [
    index("packageBoxes_packageId_idx").on(t.packageId),
  ]
);
export type PackageBox = typeof packageBoxes.$inferSelect;
export type InsertPackageBox = typeof packageBoxes.$inferInsert;


// ─── 30. LINE Push Logs (LINE 推播記錄) ───
export const linePushLogs = mysqlTable(
  "line_push_logs",
  {
    id: int("id").autoincrement().primaryKey(),
    event: varchar("event", { length: 64 }).notNull(),        // e.g. status_pending, fee_adjusted
    lineUserId: varchar("lineUserId", { length: 128 }),        // LINE user ID (null if disabled)
    userId: int("userId"),                                      // Internal user ID (for reference)
    message: text("message"),                                   // Message content sent
    status: mysqlEnum("status", ["sent", "failed", "disabled"]).notNull(), // Result
    errorMessage: text("errorMessage"),                         // Error detail if failed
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
