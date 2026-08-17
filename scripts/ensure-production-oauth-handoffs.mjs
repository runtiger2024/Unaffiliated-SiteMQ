import pg from "pg";

if (process.env.RUN_PRODUCTION_OAUTH_MIGRATION !== "YES_I_UNDERSTAND") {
  throw new Error("Refusing production migration without explicit RUN_PRODUCTION_OAUTH_MIGRATION confirmation.");
}
if (process.env.STAGING_MODE === "true") {
  throw new Error("Refusing to run production migration while STAGING_MODE is true.");
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required.");
}

const connectionString = process.env.DATABASE_URL;
const secureConnectionString = connectionString.includes("sslmode=")
  ? connectionString
  : `${connectionString}${connectionString.includes("?") ? "&" : "?"}sslmode=require`;
const client = new pg.Client({ connectionString: secureConnectionString });
await client.connect();

try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TABLE IF NOT EXISTS "app_oauth_handoffs" (
      "id" serial PRIMARY KEY NOT NULL,
      "provider" varchar(16) NOT NULL,
      "stateHash" varchar(64) NOT NULL,
      "codeHash" varchar(64),
      "redirectUri" varchar(256) NOT NULL,
      "deviceName" varchar(128),
      "refCode" varchar(32),
      "userId" integer,
      "expiresAt" timestamp NOT NULL,
      "consumedAt" timestamp,
      "createdAt" timestamp DEFAULT now() NOT NULL,
      CONSTRAINT "app_oauth_handoffs_stateHash_unique" UNIQUE("stateHash"),
      CONSTRAINT "app_oauth_handoffs_codeHash_unique" UNIQUE("codeHash")
    );
  `);
  await client.query(`
    CREATE INDEX IF NOT EXISTS "app_oauth_handoffs_provider_expiresAt_idx"
    ON "app_oauth_handoffs" ("provider", "expiresAt");
  `);
  await client.query(`
    CREATE INDEX IF NOT EXISTS "app_oauth_handoffs_userId_idx"
    ON "app_oauth_handoffs" ("userId", "consumedAt");
  `);
  const result = await client.query(`SELECT to_regclass('public.app_oauth_handoffs') AS table_name;`);
  if (result.rows[0]?.table_name !== "app_oauth_handoffs") {
    throw new Error("Production OAuth handoff table verification failed.");
  }
  await client.query("COMMIT");
  console.log("Production OAuth handoff table is present and verified.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}
