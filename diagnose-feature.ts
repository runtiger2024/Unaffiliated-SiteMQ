import "dotenv/config";
import { getDb } from "./server/db";
import { systemSettings } from "./drizzle/schema";
import { eq } from "drizzle-orm";

async function main() {
  const db = await getDb();
  const r = await db.select().from(systemSettings).where(eq(systemSettings.key, "feature_config")).limit(1);
  console.log("feature_config:", JSON.stringify(r[0]?.value, null, 2));
  process.exit(0);
}
main().catch(console.error);
