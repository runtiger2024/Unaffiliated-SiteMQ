/**
 * 資料庫移轉腳本 V2：舊系統 (runpiggy_app_db) → 新系統 (runpiggy_db)
 * 修正：每筆獨立 transaction，openId 邏輯修正
 *
 * openId 策略：
 *   - 有 lineUserId → openId = lineUserId（LINE 登入用）
 *   - 無 lineUserId → openId = "email:" + email（Email 登入用，首次登入後自動更新）
 */

import pg from 'pg';
const { Pool } = pg;

const OLD_DB_URL = 'postgresql://runpiggy_app_db_user:1xEnYH8WYQzTHjD2eVOTDI4h6mLY7k08@dpg-d5f687c9c44c73emc450-a.singapore-postgres.render.com/runpiggy_app_db';
const NEW_DB_URL = 'postgresql://runpiggy_db_user:ZtTYM4C70He9M98NW54wpQepY5nKXSx6@dpg-d49c4uer433s73agtdmg-a.singapore-postgres.render.com/runpiggy_db';

const oldPool = new Pool({ connectionString: OLD_DB_URL, ssl: { rejectUnauthorized: false } });
const newPool = new Pool({ connectionString: NEW_DB_URL, ssl: { rejectUnauthorized: false } });

const PACKAGE_STATUS_MAP = {
  'PENDING': 'PENDING',
  'RECEIVED': 'RECEIVED',
  'ARRIVED': 'RECEIVED',
  'IN_SHIPMENT': 'IN_SHIPMENT',
  'SHIPPED': 'SHIPPED',
  'EXCEPTION': 'EXCEPTION',
  'UNCLAIMED': 'UNCLAIMED',
  'RETURNED': 'RETURNED',
};

const SHIPMENT_STATUS_MAP = {
  'AWAITING_REVIEW': 'AWAITING_REVIEW',
  'PENDING': 'PENDING',
  'PENDING_PAYMENT': 'PENDING_PAYMENT',
  'PROCESSING': 'PROCESSING',
  'ARRANGING_CONTAINER': 'PROCESSING',
  'UNSTUFFING': 'SHIPPED',
  'SHIPPED': 'SHIPPED',
  'DELIVERED': 'DELIVERED',
  'CANCELLED': 'CANCELLED',
  'RETURNED': 'RETURNED',
};

function log(msg) { console.log(`[${new Date().toISOString()}] ${msg}`); }
function warn(msg) { console.warn(`  ⚠️  ${msg}`); }
// 將 JS 值轉為 JSON 字串（若已是字串則直接用，若是物件/陣列則序列化，null 則用預設值）
function toJson(val, defaultVal = '[]') {
  if (val === null || val === undefined) return defaultVal;
  if (typeof val === 'string') return val;
  return JSON.stringify(val);
}

async function migrate() {
  log('=== 開始資料庫移轉 V2 ===');
  const stats = { users: 0, packages: 0, shipments: 0, wallets: 0, transactions: 0, recipients: 0, settings: 0, skipped: 0, errors: [] };

  // ── 步驟 1：清空新系統 ──
  log('步驟 1：清空新系統測試資料...');
  const newClient = await newPool.connect();
  try {
    await newClient.query('BEGIN');
    const tablesToClear = [
      'line_push_logs', 'referral_rewards', 'invoice_allowances', 'invoices',
      'payments', 'bank_transfers', 'package_boxes', 'notifications',
      'transactions', 'wallets', 'recipients', 'packages', 'shipments', 'users',
      'activity_logs', 'calculation_quotes', 'email_otps',
    ];
    for (const t of tablesToClear) {
      try {
        await newClient.query(`DELETE FROM "${t}"`);
        await newClient.query(`ALTER SEQUENCE IF EXISTS ${t}_id_seq RESTART WITH 1`);
      } catch(e) {
        // table might not exist or no sequence, ignore
      }
    }
    await newClient.query('COMMIT');
    log('清空完成');
  } catch(e) {
    await newClient.query('ROLLBACK');
    throw e;
  } finally {
    newClient.release();
  }

  // ── 步驟 2：讀取舊系統資料 ──
  log('步驟 2：讀取舊系統資料...');
  const oldClient = await oldPool.connect();
  let oldUsers, oldPackages, oldShipments, oldWallets, oldTransactions, oldRecipients, oldSettings;
  try {
    [oldUsers, oldPackages, oldShipments, oldWallets, oldTransactions, oldRecipients, oldSettings] = await Promise.all([
      oldClient.query('SELECT * FROM public."User" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."Package" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."Shipment" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."Wallet" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."Transaction" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."Recipient" ORDER BY "createdAt"'),
      oldClient.query('SELECT * FROM public."SystemSetting"'),
    ]);
  } finally {
    oldClient.release();
  }
  log(`讀取完成：${oldUsers.rows.length} 使用者, ${oldPackages.rows.length} 包裹, ${oldShipments.rows.length} 集運單, ${oldWallets.rows.length} 錢包, ${oldTransactions.rows.length} 交易, ${oldRecipients.rows.length} 收件人`);

  // ── 步驟 3：移轉 Users ──
  log('步驟 3：移轉使用者...');
  const userIdMap = new Map();

  for (const u of oldUsers.rows) {
    // openId：有 LINE ID 用 LINE ID，否則用 "email:xxx"
    const openId = (u.lineUserId && u.lineUserId.trim()) ? u.lineUserId.trim() : `email:${u.email}`;
    const role = u.isAdmin ? 'admin' : 'user';
    const level = u.level || 'NORMAL';
    const loginMethod = (u.lineUserId && u.lineUserId.trim()) ? 'line' : 'email';

    const c = await newPool.connect();
    try {
      const res = await c.query(`
        INSERT INTO users (
          "openId", "piggyId", email, "passwordHash", name, avatar, phone,
          "defaultAddress", "defaultTaxId", "defaultInvoiceTitle",
          permissions, "isActive", "loginMethod", role, level,
          "memberNo", "referralCode", "lineUserId", "lineDisplayName",
          "emailVerified", "createdAt", "updatedAt", "lastSignedIn"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
        RETURNING id
      `, [
        openId,
        u.piggyId || null,
        u.email || null,
        u.passwordHash || null,
        u.name || null,
        u.avatar || null,
        u.phone || null,
        u.defaultAddress || null,
        u.defaultTaxId || null,
        u.defaultInvoiceTitle || null,
        toJson(u.permissions),
        u.isActive !== false,
        loginMethod,
        role,
        level,
        u.piggyId || null,
        u.referralCode || null,
        (u.lineUserId && u.lineUserId.trim()) ? u.lineUserId.trim() : null,
        u.name || null,
        true,
        u.createdAt,
        u.updatedAt,
        u.createdAt,
      ]);
      userIdMap.set(u.id, res.rows[0].id);
      stats.users++;
      log(`  ✅ User [${res.rows[0].id}] ${u.email} (${u.piggyId})`);
    } catch (e) {
      warn(`User ${u.email} 移轉失敗: ${e.message}`);
      stats.errors.push(`User ${u.email}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`使用者移轉完成：${stats.users}/${oldUsers.rows.length} 筆`);

  // ── 步驟 4：移轉 Shipments ──
  log('步驟 4：移轉集運單...');
  const shipmentIdMap = new Map();

  for (const s of oldShipments.rows) {
    const newUserId = userIdMap.get(s.userId);
    if (!newUserId) { warn(`Shipment ${s.id} 找不到 userId，跳過`); stats.skipped++; continue; }
    const newStatus = SHIPMENT_STATUS_MAP[s.status] || s.status;

    const c = await newPool.connect();
    try {
      const res = await c.query(`
        INSERT INTO shipments (
          "shipmentNo", "recipientName", phone, "shippingAddress", "idNumber",
          "taxId", "invoiceTitle", note, "adminNote", "additionalServices",
          "deliveryLocationRate", "deliveryLocationName", status, "totalCost",
          "totalWeight", "totalCbm", "totalCai", "packageCount",
          "trackingNumberTW", "paymentProof", "carrierType", "carrierId",
          "loadingDate", "returnReason", "invoiceNumber", "invoiceDate",
          "invoiceRandomCode", "invoiceStatus", "shipmentProductImages",
          "userId", "createdAt", "updatedAt"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32)
        RETURNING id
      `, [
        s.shipmentNo || null, s.recipientName, s.phone, s.shippingAddress, s.idNumber,
        s.taxId || null, s.invoiceTitle || null, s.note || null, s.adminNote || null,
        toJson(s.additionalServices, '{}'), s.deliveryLocationRate || null, s.deliveryLocationName || null,
        newStatus, s.totalCost || null, s.totalWeight || 0, s.totalCbm || 0, s.totalCai || 0,
        s.packageCount || 0, s.trackingNumberTW || null, s.paymentProof || null,
        s.carrierType || '專車派送', s.carrierId || null, s.loadingDate || null,
        s.returnReason || null, s.invoiceNumber || null, s.invoiceDate || null,
        s.invoiceRandomCode || null, s.invoiceStatus || null, toJson(s.shipmentProductImages),
        newUserId, s.createdAt, s.updatedAt,
      ]);
      shipmentIdMap.set(s.id, res.rows[0].id);
      stats.shipments++;
      log(`  ✅ Shipment [${res.rows[0].id}] ${s.shipmentNo || s.id} → ${newStatus}`);
    } catch (e) {
      warn(`Shipment ${s.id} 移轉失敗: ${e.message}`);
      stats.errors.push(`Shipment ${s.id}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`集運單移轉完成：${stats.shipments}/${oldShipments.rows.length} 筆`);

  // ── 步驟 5：移轉 Packages ──
  log('步驟 5：移轉包裹...');
  const packageIdMap = new Map();

  for (const p of oldPackages.rows) {
    const newUserId = userIdMap.get(p.userId);
    if (!newUserId) { warn(`Package ${p.trackingNumber} 找不到 userId，跳過`); stats.skipped++; continue; }
    const newShipmentId = p.shipmentId ? (shipmentIdMap.get(p.shipmentId) || null) : null;
    const newStatus = PACKAGE_STATUS_MAP[p.status] || p.status;

    const c = await newPool.connect();
    try {
      const res = await c.query(`
        INSERT INTO packages (
          "trackingNumber", "productName", quantity, note, "productUrl",
          "modelNumber", spec, "productImages", "warehouseImages",
          "warehouseThumbnails", status, "arrivedBoxesJson",
          "totalCalculatedFee", "warehouseRemark", "claimProof",
          "exceptionStatus", "exceptionNote",
          "userId", "shipmentId", "createdAt", "updatedAt"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
        RETURNING id
      `, [
        p.trackingNumber, p.productName, p.quantity || 1, p.note || null, p.productUrl || null,
        p.modelNumber || null, p.spec || null, toJson(p.productImages), toJson(p.warehouseImages),
        toJson(p.warehouseThumbnails), newStatus, toJson(p.arrivedBoxesJson),
        p.totalCalculatedFee || null, p.warehouseRemark || null, p.claimProof || null,
        p.exceptionStatus || null, p.exceptionNote || null,
        newUserId, newShipmentId, p.createdAt, p.updatedAt,
      ]);
      packageIdMap.set(p.id, res.rows[0].id);
      stats.packages++;
      log(`  ✅ Package [${res.rows[0].id}] ${p.trackingNumber} → ${newStatus}`);
    } catch (e) {
      warn(`Package ${p.trackingNumber} 移轉失敗: ${e.message}`);
      stats.errors.push(`Package ${p.trackingNumber}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`包裹移轉完成：${stats.packages}/${oldPackages.rows.length} 筆`);

  // ── 步驟 6：移轉 Wallets ──
  log('步驟 6：移轉錢包...');
  const walletIdMap = new Map();

  for (const w of oldWallets.rows) {
    const newUserId = userIdMap.get(w.userId);
    if (!newUserId) { warn(`Wallet ${w.id} 找不到 userId，跳過`); stats.skipped++; continue; }

    const c = await newPool.connect();
    try {
      const res = await c.query(`
        INSERT INTO wallets ("userId", balance, points, "createdAt", "updatedAt")
        VALUES ($1, $2, $3, $4, $5) RETURNING id
      `, [newUserId, w.balance || 0, w.points || 0, w.createdAt, w.updatedAt]);
      walletIdMap.set(w.id, res.rows[0].id);
      stats.wallets++;
    } catch (e) {
      warn(`Wallet ${w.id} 移轉失敗: ${e.message}`);
      stats.errors.push(`Wallet ${w.id}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`錢包移轉完成：${stats.wallets}/${oldWallets.rows.length} 筆`);

  // ── 步驟 7：移轉 Transactions ──
  log('步驟 7：移轉交易紀錄...');

  for (const t of oldTransactions.rows) {
    const newWalletId = walletIdMap.get(t.walletId);
    if (!newWalletId) { warn(`Transaction ${t.id} 找不到 walletId，跳過`); stats.skipped++; continue; }
    const status = (t.status || 'completed').toLowerCase();

    const c = await newPool.connect();
    try {
      await c.query(`
        INSERT INTO transactions (
          "walletId", amount, type, status, description,
          "proofImage", "taxId", "invoiceTitle", "invoiceNumber",
          "invoiceDate", "invoiceRandomCode", "invoiceStatus",
          "pointsChange", "createdAt", "updatedAt"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
      `, [
        newWalletId, t.amount, t.type, status, t.description || null,
        t.proofImage || null, t.taxId || null, t.invoiceTitle || null, t.invoiceNumber || null,
        t.invoiceDate || null, t.invoiceRandomCode || null, t.invoiceStatus || null,
        t.pointsChange || 0, t.createdAt, t.updatedAt,
      ]);
      stats.transactions++;
    } catch (e) {
      warn(`Transaction ${t.id} 移轉失敗: ${e.message}`);
      stats.errors.push(`Transaction ${t.id}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`交易紀錄移轉完成：${stats.transactions}/${oldTransactions.rows.length} 筆`);

  // ── 步驟 8：移轉 Recipients ──
  log('步驟 8：移轉收件人...');

  for (const r of oldRecipients.rows) {
    const newUserId = userIdMap.get(r.userId);
    if (!newUserId) { warn(`Recipient ${r.id} 找不到 userId，跳過`); stats.skipped++; continue; }

    const c = await newPool.connect();
    try {
      await c.query(`
        INSERT INTO recipients ("userId", name, phone, address, "idNumber", "isDefault", "createdAt", "updatedAt")
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      `, [newUserId, r.name, r.phone, r.address, r.idNumber || null, r.isDefault || false, r.createdAt, r.updatedAt]);
      stats.recipients++;
    } catch (e) {
      warn(`Recipient ${r.id} 移轉失敗: ${e.message}`);
      stats.errors.push(`Recipient ${r.id}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`收件人移轉完成：${stats.recipients}/${oldRecipients.rows.length} 筆`);

  // ── 步驟 9：移轉 SystemSettings ──
  log('步驟 9：移轉系統設定...');
  const SETTINGS_TO_MIGRATE = ['rates_config', 'membership_discounts', 'remote_areas', 'reward_config', 'bank_info', 'furniture_config', 'note_categories'];

  for (const s of oldSettings.rows) {
    if (!SETTINGS_TO_MIGRATE.includes(s.key)) continue;
    const c = await newPool.connect();
    try {
      await c.query(`
        INSERT INTO system_settings ("settingKey", value, category, "settingGroup", "settingType", description, "updatedAt")
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        ON CONFLICT ("settingKey") DO UPDATE SET value = EXCLUDED.value, "updatedAt" = EXCLUDED."updatedAt"
      `, [s.key, s.value, s.category || null, s.group || null, s.type || null, s.description || null, s.updatedAt]);
      stats.settings++;
      log(`  ✅ Setting: ${s.key}`);
    } catch (e) {
      warn(`Setting ${s.key} 移轉失敗: ${e.message}`);
      stats.errors.push(`Setting ${s.key}: ${e.message}`);
    } finally {
      c.release();
    }
  }
  log(`系統設定移轉完成：${stats.settings} 筆`);

  // ── 步驟 10：重設序列 ──
  log('步驟 10：重設序列...');
  const seqTables = ['users', 'packages', 'shipments', 'wallets', 'transactions', 'recipients', 'system_settings'];
  for (const t of seqTables) {
    const c = await newPool.connect();
    try {
      await c.query(`SELECT setval('${t}_id_seq', COALESCE((SELECT MAX(id) FROM "${t}"), 1))`);
    } catch(e) { /* ignore */ } finally { c.release(); }
  }
  log('序列重設完成');

  // ── 最終報告 ──
  log('');
  log('╔══════════════════════════════╗');
  log('║        移轉完成報告           ║');
  log('╚══════════════════════════════╝');
  log(`✅ 使用者：    ${stats.users}/${oldUsers.rows.length} 筆`);
  log(`✅ 集運單：    ${stats.shipments}/${oldShipments.rows.length} 筆`);
  log(`✅ 包裹：      ${stats.packages}/${oldPackages.rows.length} 筆`);
  log(`✅ 錢包：      ${stats.wallets}/${oldWallets.rows.length} 筆`);
  log(`✅ 交易紀錄：  ${stats.transactions}/${oldTransactions.rows.length} 筆`);
  log(`✅ 收件人：    ${stats.recipients}/${oldRecipients.rows.length} 筆`);
  log(`✅ 系統設定：  ${stats.settings} 筆`);
  log(`⚠️  跳過：      ${stats.skipped} 筆`);
  if (stats.errors.length > 0) {
    log(`❌ 錯誤 ${stats.errors.length} 筆：`);
    stats.errors.forEach(e => log(`   - ${e}`));
  } else {
    log('✅ 無錯誤');
  }

  // ── 驗證 ──
  log('');
  log('=== 驗證新系統資料 ===');
  const verifyTables = ['users', 'packages', 'shipments', 'wallets', 'transactions', 'recipients'];
  for (const t of verifyTables) {
    const c = await newPool.connect();
    try {
      const r = await c.query(`SELECT COUNT(*) FROM "${t}"`);
      log(`  ${t}: ${r.rows[0].count} 筆`);
    } finally { c.release(); }
  }

  await oldPool.end();
  await newPool.end();
  log('=== 移轉腳本結束 ===');
}

migrate().catch(e => {
  console.error('移轉失敗：', e.message);
  console.error(e.stack);
  process.exit(1);
});
