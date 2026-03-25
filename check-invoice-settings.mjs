import pg from 'pg';
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });

try {
  const r = await pool.query(
    "SELECT \"settingKey\", value FROM system_settings WHERE \"settingKey\" LIKE 'auto_invoice%' OR \"settingKey\" LIKE 'invoice_default%' OR \"settingKey\" LIKE 'amego%' ORDER BY \"settingKey\""
  );
  console.log("=== Invoice Settings in PostgreSQL ===");
  r.rows.forEach(row => {
    console.log(`  ${row.settingKey}: ${JSON.stringify(row.value)} (type: ${typeof row.value})`);
  });

  // Also check invoices table
  const inv = await pool.query("SELECT COUNT(*) as total FROM invoices");
  console.log("\n=== Invoices table count ===");
  console.log(`  Total invoices: ${inv.rows[0].total}`);

  // Check recent invoices
  const recent = await pool.query("SELECT id, order_id, status, total_amount, created_at FROM invoices ORDER BY created_at DESC LIMIT 5");
  console.log("\n=== Recent Invoices ===");
  recent.rows.forEach(row => {
    console.log(`  #${row.id}: orderId=${row.order_id}, status=${row.status}, amount=${row.total_amount}, created=${row.created_at}`);
  });
} catch(e) {
  console.error("Error:", e.message);
} finally {
  await pool.end();
}
