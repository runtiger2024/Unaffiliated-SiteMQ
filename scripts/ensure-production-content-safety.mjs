import pg from "pg";

const confirmation = "YES_I_UNDERSTAND_CONTENT_SAFETY_MIGRATION";

if (process.env.STAGING_MODE === "true") {
  throw new Error("拒絕在 staging 模式執行 production content safety migration");
}
if (process.env.RUN_PRODUCTION_CONTENT_SAFETY_MIGRATION !== confirmation) {
  throw new Error("需要明確認可：RUN_PRODUCTION_CONTENT_SAFETY_MIGRATION=YES_I_UNDERSTAND_CONTENT_SAFETY_MIGRATION");
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL 未設定");

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS "user_blocks" (
      "id" serial PRIMARY KEY NOT NULL,
      "userId" integer NOT NULL,
      "blockedUserId" integer NOT NULL,
      "createdAt" timestamp DEFAULT now() NOT NULL
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS "content_reports" (
      "id" serial PRIMARY KEY NOT NULL,
      "reporterId" integer NOT NULL,
      "targetType" varchar(16) NOT NULL,
      "targetId" integer NOT NULL,
      "reason" varchar(32) NOT NULL,
      "details" text,
      "status" varchar(16) DEFAULT 'pending' NOT NULL,
      "reviewedBy" integer,
      "reviewedAt" timestamp,
      "resolutionNote" text,
      "createdAt" timestamp DEFAULT now() NOT NULL
    )
  `);
  await client.query(`ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "isHidden" boolean DEFAULT false NOT NULL`);
  await client.query(`ALTER TABLE "comments" ADD COLUMN IF NOT EXISTS "moderationReason" text`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "userBlocks_user_blocked_unique" ON "user_blocks" ("userId", "blockedUserId")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "userBlocks_userId_idx" ON "user_blocks" ("userId")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "userBlocks_blockedUserId_idx" ON "user_blocks" ("blockedUserId")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "contentReports_reporter_target_unique" ON "content_reports" ("reporterId", "targetType", "targetId")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "contentReports_status_createdAt_idx" ON "content_reports" ("status", "createdAt")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "contentReports_target_idx" ON "content_reports" ("targetType", "targetId")`);
  await client.query("COMMIT");
  console.log("Production content safety schema is present and verified.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
