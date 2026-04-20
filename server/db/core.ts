import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle<any>> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const dbUrl = process.env.DATABASE_URL;
      const needsSsl =
        dbUrl?.includes("render.com") ||
        dbUrl?.includes("sslmode=require") ||
        process.env.NODE_ENV === "production";
      _pool = new Pool({
        connectionString: dbUrl,
        ssl: needsSsl ? { rejectUnauthorized: false } : false,
      });
      _db = drizzle(_pool);
    } catch (e) {
      console.warn("[DB] connect failed:", e);
      _db = null;
    }
  }
  return _db;
}

/**
 * Run a callback inside a PostgreSQL transaction.
 * If the callback throws, the transaction is rolled back automatically.
 */
export async function withTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  return db.transaction(fn);
}
