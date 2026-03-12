# API 規格摘要

## 光茂電子發票 API (invoice.amego.tw)
- Base URL: https://invoice-api.amego.tw
- Auth: App Key (統編 + App Key)
- 2025 新版端點:
  - POST /json/f0401 - 開立發票(自動配號)
  - POST /json/f0501 - 作廢發票
  - POST /json/invoice_status - 發票狀態
  - POST /json/invoice_query - 發票查詢
  - POST /json/invoice_list - 發票列表
  - POST /json/invoice_file - 發票檔案
  - POST /json/invoice_print - 發票列印
  - POST /json/g0401 - 開立折讓
  - POST /json/g0501 - 作廢折讓
  - POST /json/allowance_status - 折讓狀態
  - POST /json/allowance_query - 折讓查詢
  - POST /json/allowance_list - 折讓列表
  - POST /json/lottery_type - 獎項定義
  - POST /json/lottery_status - 中獎發票
  - POST /json/barcode - 手機條碼查詢
  - POST /json/ban_query - 公司名稱查詢

## 綠界 ECPay API
- 金流: 信用卡/ATM/超商代碼/超商條碼
- 發票: 也有電子發票 API
- 物流: 超商取貨/宅配

## 需要的 env 變數:
- AMEGO_COMPANY_ID (統編)
- AMEGO_APP_KEY
- ECPAY_MERCHANT_ID
- ECPAY_HASH_KEY
- ECPAY_HASH_IV
