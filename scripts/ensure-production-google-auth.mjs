import pg from "pg";

const confirmation = "YES_I_UNDERSTAND_GOOGLE_AUTH_MIGRATION";

if (process.env.STAGING_MODE === "true") {
  throw new Error("拒絕在 staging 模式執行 production Google auth migration");
}
if (process.env.RUN_PRODUCTION_GOOGLE_AUTH_MIGRATION !== confirmation) {
  throw new Error("需要明確認可：RUN_PRODUCTION_GOOGLE_AUTH_MIGRATION=YES_I_UNDERSTAND_GOOGLE_AUTH_MIGRATION");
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
    CREATE TABLE IF NOT EXISTS "user_external_identities" (
      "id" serial PRIMARY KEY NOT NULL,
      "userId" integer NOT NULL,
      "provider" varchar(32) NOT NULL,
      "subject" varchar(255) NOT NULL,
      "emailAtVerification" varchar(320),
      "emailVerified" boolean DEFAULT false NOT NULL,
      "createdAt" timestamp DEFAULT now() NOT NULL,
      "lastUsedAt" timestamp DEFAULT now() NOT NULL
    )
  `);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "user_external_identities_provider_subject_unique" ON "user_external_identities" ("provider", "subject")`);
  await client.query(`CREATE UNIQUE INDEX IF NOT EXISTS "user_external_identities_user_provider_unique" ON "user_external_identities" ("userId", "provider")`);
  await client.query(`CREATE INDEX IF NOT EXISTS "user_external_identities_userId_idx" ON "user_external_identities" ("userId")`);

  await client.query(`ALTER TABLE "app_oauth_handoffs" ADD COLUMN IF NOT EXISTS "intent" varchar(24) NOT NULL DEFAULT 'login'`);
  await client.query(`ALTER TABLE "app_oauth_handoffs" ADD COLUMN IF NOT EXISTS "initiatorUserId" integer`);
  await client.query(`ALTER TABLE "app_oauth_handoffs" ADD COLUMN IF NOT EXISTS "oauthVerifier" varchar(256)`);
  await client.query(`ALTER TABLE "app_oauth_handoffs" ADD COLUMN IF NOT EXISTS "oauthNonce" varchar(256)`);
  await client.query(`CREATE INDEX IF NOT EXISTS "app_oauth_handoffs_initiatorUserId_idx" ON "app_oauth_handoffs" ("initiatorUserId", "expiresAt")`);
  await client.query("COMMIT");
  console.log("Production Google identity and native LINE binding schema is present and verified.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
} finally {
  await client.end();
}
