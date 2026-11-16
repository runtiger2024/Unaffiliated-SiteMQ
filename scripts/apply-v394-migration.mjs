import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

/** Pure authorization validation: never defaults to DATABASE_URL or loads .env. */
export function validateV394MigrationAuthorization(args, env) {
  if (!args.includes("--apply") || env.V394_MIGRATION_APPROVAL !== "I_HAVE_SEPARATE_V394_MIGRATION_AUTHORIZATION") throw new Error("需要明確的人工遷移授權");
  const option = name => args.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const target = option("target");
  if (!["isolated", "production"].includes(target)) throw new Error("請明確指定 isolated 或 production 目標");
  if (!env.V394_DATABASE_URL) throw new Error("請明確提供 V394_DATABASE_URL，不使用應用程式連線備援");
  let url;
  try { url = new URL(env.V394_DATABASE_URL); } catch { throw new Error("資料庫連線格式無效"); }
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("僅支援 PostgreSQL");
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!database || option("confirm-database") !== database) throw new Error("資料庫名稱未明確確認");
  if (target === "isolated" && (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || !/^v394_[A-Za-z0-9_]+$/.test(database))) throw new Error("隔離驗證僅允許本機 v394_ 專屬資料庫");
  if (target === "production" && (!args.includes("--production") || env.V394_PRODUCTION_APPROVAL !== "I_HAVE_SEPARATE_PRODUCTION_V394_AUTHORIZATION")) throw new Error("正式環境需要另外的正式遷移授權");
  const importWarehouse = args.includes("--import-warehouse-info");
  if (importWarehouse && env.V394_WAREHOUSE_IMPORT_APPROVAL !== "I_HAVE_SEPARATE_LEGACY_WAREHOUSE_IMPORT_AUTHORIZATION") throw new Error("既有倉庫承接需要另外授權");
  const code = option("warehouse-code");
  const name = option("warehouse-name");
  if (importWarehouse && (!code || !/^[A-Z0-9_-]{1,32}$/.test(code) || !name || name.trim().length > 128)) throw new Error("既有倉庫承接須指定受控代碼與名稱");
  const effectiveFallback = args.includes("--allow-effective-warehouse-fallback");
  if (effectiveFallback) {
    if (!importWarehouse || !env.V394_EFFECTIVE_WAREHOUSE_INFO || !/^[a-f0-9]{64}$/.test(env.V394_EFFECTIVE_WAREHOUSE_SHA256 || "")) throw new Error("有效預設倉承接須提供明確快照與指紋");
    const canonical = JSON.stringify(parseLegacyWarehouseInfo(env.V394_EFFECTIVE_WAREHOUSE_INFO));
    if (createHash("sha256").update(canonical).digest("hex") !== env.V394_EFFECTIVE_WAREHOUSE_SHA256) throw new Error("有效預設倉快照指紋不一致");
  }
  return { target, database, importWarehouse, code, name, makeDefault: args.includes("--make-default"), effectiveFallback };
}

export function parseLegacyWarehouseInfo(value) {
  let source = value;
  if (typeof source === "string") {
    try { source = JSON.parse(source); } catch { throw new Error("原有倉庫設定格式無效"); }
  }
  if (!source || typeof source !== "object" || Array.isArray(source)) throw new Error("原有倉庫設定不存在或格式無效");
  const required = (key, max) => {
    const text = typeof source[key] === "string" ? source[key].trim() : "";
    if (!text || text.length > max) throw new Error("原有倉庫設定資料不完整");
    return text;
  };
  const postalCode = typeof source.zip === "string" ? source.zip.trim() : "";
  if (postalCode.length > 16) throw new Error("原有倉庫郵遞區號無效");
  return { recipient: required("recipient", 128), phone: required("phone", 32), address: required("address", 2000), postalCode };
}

/** All execution is on one explicit client and one transaction; not a startup hook. */
export async function applyV394Migration(args, env, clientFactory) {
  const approved = validateV394MigrationAuthorization(args, env);
  const sql = await readFile(new URL("../drizzle/0025_v394_mall_warehouses_manual.sql", import.meta.url), "utf8");
  const makeClient = clientFactory ?? (async () => { const { Client } = await import("pg"); return new Client({ connectionString: env.V394_DATABASE_URL }); });
  const client = await makeClient();
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('v394.migration_authorized', 'approved', true), set_config('v394.migration_target', $1, true), set_config('v394.production_authorized', $2, true)", [approved.target, approved.target === "production" ? "approved" : "no"]);
    await client.query(sql);
    if (approved.importWarehouse) {
      const setting = await client.query('SELECT "value" FROM "system_settings" WHERE "settingKey" = $1 FOR UPDATE', ["warehouse_info"]);
      if (setting.rows.length > 1 || (setting.rows.length === 0 && !approved.effectiveFallback)) throw new Error("原有倉庫設定不存在");
      const original = parseLegacyWarehouseInfo(setting.rows.length === 1 ? setting.rows[0].value : env.V394_EFFECTIVE_WAREHOUSE_INFO);
      if (approved.effectiveFallback && createHash("sha256").update(JSON.stringify(original)).digest("hex") !== env.V394_EFFECTIVE_WAREHOUSE_SHA256) throw new Error("目前倉庫資料已變更，請重新核對承接快照");
      if (approved.makeDefault) {
        const defaults = await client.query('SELECT "id" FROM "warehouses" WHERE "isDefault" = true FOR UPDATE');
        if (defaults.rows.length) throw new Error("已有預設倉庫，請由後台明確切換");
      }
      await client.query('INSERT INTO "warehouses" ("code","name","recipient","phone","postalCode","address","isActive","isDefault") VALUES ($1,$2,$3,$4,$5,$6,true,$7)', [approved.code, approved.name.trim(), original.recipient, original.phone, original.postalCode, original.address, approved.makeDefault]);
      // Deliberately do not UPDATE warehouse_info, packages, shipments or historical snapshots.
    }
    await client.query("COMMIT");
    return { applied: true, target: approved.target, importedWarehouse: approved.importWarehouse };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  applyV394Migration(process.argv.slice(2), process.env)
    .then(() => console.log("V394 人工遷移完成。未回填歷史包裹或改寫原有倉庫設定。"))
    .catch(() => { console.error("V394 人工遷移未完成。請確認授權、目標及資料；連線與原始錯誤資訊不輸出。"); process.exitCode = 1; });
}
