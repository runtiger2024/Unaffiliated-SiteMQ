/**
 * 臨時診斷腳本：查詢資料庫中藍新金流設定的實際值
 * 執行：npx tsx check_newebpay_settings.ts
 */
import { getSettingByKey } from "./server/db";

async function main() {
  console.log("=== 查詢藍新金流設定 ===");
  
  const keys = [
    "newebpay_merchant_id",
    "newebpay_hash_key", 
    "newebpay_hash_iv",
    "newebpay_mode",
    "newebpay_enabled",
  ];
  
  for (const key of keys) {
    const row = await getSettingByKey(key);
    const value = row?.value ? String(row.value) : "(未設定)";
    
    if (key === "newebpay_hash_key" || key === "newebpay_hash_iv") {
      // 遮罩顯示，但顯示長度和前後幾個字元
      const len = value.length;
      const preview = len > 6 ? `${value.substring(0, 3)}...${value.substring(len - 3)}` : value;
      console.log(`${key}: 長度=${len}, 值=${preview}`);
      
      // 檢查是否有空格或特殊字元
      const hasLeadingSpace = value !== value.trimStart();
      const hasTrailingSpace = value !== value.trimEnd();
      const hasNewline = value.includes('\n') || value.includes('\r');
      console.log(`  - 前導空格: ${hasLeadingSpace}, 尾部空格: ${hasTrailingSpace}, 換行: ${hasNewline}`);
    } else {
      console.log(`${key}: ${value}`);
    }
  }
  
  process.exit(0);
}

main().catch(console.error);
