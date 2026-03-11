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
    referralCode: varchar("referralCode", { length: 32 }).unique(),
    referrerId: int("referrerId"),
    lineUserId: varchar("lineUserId", { length: 128 }),
    lineDisplayName: varchar("lineDisplayName", { length: 128 }),
    linePictureUrl: text("linePictureUrl"),
    lineLinkedAt: timestamp("lineLinkedAt"),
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
    carrierType: varchar("carrierType", { length: 32 }).default("專車派送"),
    carrierId: varchar("carrierId", { length: 64 }),
    loadingDate: timestamp("loadingDate"),
    returnReason: text("returnReason"),
    invoiceNumber: varchar("invoiceNumber", { length: 64 }),
    invoiceDate: timestamp("invoiceDate"),
    invoiceRandomCode: varchar("invoiceRandomCode", { length: 16 }),
    invoiceStatus: varchar("invoiceStatus", { length: 32 }),
    productUrl: text("productUrl"),
    shipmentProductImages: json("shipmentProductImages").$type<string[]>(),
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
