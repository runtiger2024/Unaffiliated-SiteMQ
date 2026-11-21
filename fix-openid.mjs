/**
 * 批量修正 openId 格式
 * 有 lineUserId 的帳號，openId 必須是 line_Uxxxxxxx 格式
 * 才能在 LINE 登入時正確對應到舊帳號
 */
import pg from 'pg';
const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required; no default database connection is permitted.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function run() {
  const client = await pool.connect();
  try {
    // 查詢所有帳號
    const { rows } = await client.query('SELECT id, email, "openId", "lineUserId" FROM users ORDER BY id');

    const needsFix = rows.filter(u => u.lineUserId && !u.openId.startsWith('line_'));
    const alreadyOk = rows.filter(u => u.lineUserId && u.openId.startsWith('line_'));
    const emailOnly = rows.filter(u => !u.lineUserId);

    console.log(`需要修正（有 LINE ID 但 openId 格式錯誤）：${needsFix.length} 筆`);
    console.log(`已正確（line_ 前綴）：${alreadyOk.length} 筆`);
    console.log(`純 Email 帳號（無 LINE ID）：${emailOnly.length} 筆`);
    console.log('');

    if (needsFix.length === 0) {
      console.log('✅ 所有帳號 openId 格式已正確，無需修正');
      return;
    }

    // 顯示即將修正的帳號
    needsFix.forEach(u => {
      console.log(`  待修正: id=${u.id} ${u.email || '(無email)'} | ${u.openId} → line_${u.lineUserId}`);
    });
    console.log('');

    // 執行批量修正
    await client.query('BEGIN');
    let fixed = 0;
    for (const u of needsFix) {
      const newOpenId = `line_${u.lineUserId}`;
      await client.query(
        'UPDATE users SET "openId" = $1, "loginMethod" = $2, "updatedAt" = NOW() WHERE id = $3',
        [newOpenId, 'line', u.id]
      );
      console.log(`  ✅ 修正 id=${u.id} ${u.email || '(無email)'}: ${u.openId} → ${newOpenId}`);
      fixed++;
    }
    await client.query('COMMIT');

    console.log('');
    console.log(`✅ 批量修正完成：${fixed} 筆`);

    // 驗證
    const verify = await pool.query('SELECT COUNT(*) as cnt FROM users WHERE "lineUserId" IS NOT NULL AND "openId" NOT LIKE \'line_%\'');
    console.log(`驗證：仍有格式錯誤的帳號數 = ${verify.rows[0].cnt}（應為 0）`);

  } catch (e) {
    await client.query('ROLLBACK');
    console.error('失敗：', e.message);
  } finally {
    client.release();
    pool.end();
  }
}

run();
