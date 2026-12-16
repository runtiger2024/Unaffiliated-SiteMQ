export const UI_TEXT_SETTING_KEY = "ui_text_content_v1";
export type UiTextEntry = { id: string; label: string; group: string; audience: "client" | "admin" | "both"; defaultTitle: string; defaultBody: string; mode: "editable" | "linked"; ownerPath?: string; sourceRefs?: readonly { file: string; line: number; kind: string }[] };
export const UI_TEXT_CATALOG: readonly UiTextEntry[] = [
  {
    "id": "copy.f1b765f467eb93aa2a69",
    "label": "請補齊縣市、行政區與門牌；村里巷弄地址也可使用。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請補齊縣市、行政區與門牌；村里巷弄地址也可使用。",
    "defaultBody": "請補齊縣市、行政區與門牌；村里巷弄地址也可使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 61,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b444556cd76b213316fb",
    "label": "地址已變更，派送費需重新確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "地址已變更，派送費需重新確認。",
    "defaultBody": "地址已變更，派送費需重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 62,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9109c11d68df4b96d2cf",
    "label": "派送費尚未確認，請重新判別或聯絡客服。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "派送費尚未確認，請重新判別或聯絡客服。",
    "defaultBody": "派送費尚未確認，請重新判別或聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 62,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.10a4a73d45cc455db749",
    "label": "派送費尚未確認，請補充完整地址、重新判別或聯絡客服。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "派送費尚未確認，請補充完整地址、重新判別或聯絡客服。",
    "defaultBody": "派送費尚未確認，請補充完整地址、重新判別或聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 62,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9a2c7b80a70d53f88618",
    "label": "派送費率已更新，請重新判別地址或重新選擇派送地區。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "派送費率已更新，請重新判別地址或重新選擇派送地區。",
    "defaultBody": "派送費率已更新，請重新判別地址或重新選擇派送地區。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 63,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6cc5a8ad356a17f4e8d9",
    "label": "/CBM；正式費用依本單預覽。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "/CBM；正式費用依本單預覽。",
    "defaultBody": "/CBM；正式費用依本單預覽。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 63,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ea66ddfe25b82d49cab",
    "label": "手動選擇派送地區（自行核對後確認）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "手動選擇派送地區（自行核對後確認）",
    "defaultBody": "手動選擇派送地區（自行核對後確認）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AddressInput.tsx",
        "line": 65,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4ffe42b4fe04dc5bb477",
    "label": "僅限目前有效的完整管理員。請由有權限的管理員登入後操作。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "僅限目前有效的完整管理員。請由有權限的管理員登入後操作。",
    "defaultBody": "僅限目前有效的完整管理員。請由有權限的管理員登入後操作。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 251,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eb34b6310ab4333bf626",
    "label": "核對原訂單的銀行溢繳，一次結轉現金供下次運費抵用；不辦理銀行退款，也不修",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對原訂單的銀行溢繳，一次結轉現金供下次運費抵用；不辦理銀行退款，也不修改原付款與發票。",
    "defaultBody": "核對原訂單的銀行溢繳，一次結轉現金供下次運費抵用；不辦理銀行退款，也不修改原付款與發票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 259,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7f393be453b7fbfd4104",
    "label": "先搜尋會員，再選擇要核對的原訂單來源。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "先搜尋會員，再選擇要核對的原訂單來源。",
    "defaultBody": "先搜尋會員，再選擇要核對的原訂單來源。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 266,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c038228110cafc69db8f",
    "label": "找不到會員，請核對 RP 編號或姓名後重試。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "找不到會員，請核對 RP 編號或姓名後重試。",
    "defaultBody": "找不到會員，請核對 RP 編號或姓名後重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 267,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cdb37315dacbba9c4132",
    "label": "此會員沒有可核對的銀行轉帳原單，請先回原訂單確認付款與轉帳紀錄。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "此會員沒有可核對的銀行轉帳原單，請先回原訂單確認付款與轉帳紀錄。",
    "defaultBody": "此會員沒有可核對的銀行轉帳原單，請先回原訂單確認付款與轉帳紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 268,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3d2e23da6c44ced9aef2",
    "label": "實收 − 原應收 − 已退",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "實收 − 原應收 − 已退",
    "defaultBody": "實收 − 原應收 − 已退 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 272,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ab24b2b0525a182715b",
    "label": "JPG、PNG、WebP 或 PDF，最大 10 MiB。上傳後仍須人工",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "JPG、PNG、WebP 或 PDF，最大 10 MiB。上傳後仍須人工核對銀行實收。",
    "defaultBody": "JPG、PNG、WebP 或 PDF，最大 10 MiB。上傳後仍須人工核對銀行實收。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 274,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9428f6c5ed23aedfc749",
    "label": "原來源完整對照・尚未入帳",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原來源完整對照・尚未入帳",
    "defaultBody": "原來源完整對照・尚未入帳",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 280,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6192b1539d3c8012b581",
    "label": "我已核對實收、原應收、已退款及歷史入帳，確認未重複，本次結轉現金而非銀行",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "我已核對實收、原應收、已退款及歷史入帳，確認未重複，本次結轉現金而非銀行退款。送出後結果不明時只查原收據，不重新送出。",
    "defaultBody": "我已核對實收、原應收、已退款及歷史入帳，確認未重複，本次結轉現金而非銀行退款。送出後結果不明時只查原收據，不重新送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 282,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.57b96b95050ee4119d67",
    "label": "逾時、拒絕或查無收據，都不是「未入帳」。來源持續鎖定，禁止更換來源、管理",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "逾時、拒絕或查無收據，都不是「未入帳」。來源持續鎖定，禁止更換來源、管理員或新操作重送。",
    "defaultBody": "逾時、拒絕或查無收據，都不是「未入帳」。來源持續鎖定，禁止更換來源、管理員或新操作重送。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 283,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ce7742d9a965b0852c8d",
    "label": "只查原操作收據（不入帳）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "只查原操作收據（不入帳）",
    "defaultBody": "只查原操作收據（不入帳）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 283,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c56c96b6214a8a04e1e6",
    "label": "建立另一來源草稿（此來源仍防重）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "建立另一來源草稿（此來源仍防重）",
    "defaultBody": "建立另一來源草稿（此來源仍防重）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminCashOverpayment1211.tsx",
        "line": 284,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fd41de733074f7f126a4",
    "label": "登入後將依帳號職務顯示可操作的管理模組。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "登入後將依帳號職務顯示可操作的管理模組。",
    "defaultBody": "登入後將依帳號職務顯示可操作的管理模組。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminDashboardLayout.tsx",
        "line": 147,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.19094642e7dd21654577",
    "label": "此帳號沒有被指派可使用的管理模組。請聯絡系統管理員協助設定職務。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此帳號沒有被指派可使用的管理模組。請聯絡系統管理員協助設定職務。",
    "defaultBody": "此帳號沒有被指派可使用的管理模組。請聯絡系統管理員協助設定職務。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminDashboardLayout.tsx",
        "line": 296,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6e55f126637eabb13152",
    "label": "暫時無法確認管理權限，請重新載入。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "暫時無法確認管理權限，請重新載入。",
    "defaultBody": "暫時無法確認管理權限，請重新載入。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminDashboardLayout.tsx",
        "line": 334,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f9a9d50c80330e9eb18b",
    "label": "沒有符合的已授權管理功能",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沒有符合的已授權管理功能",
    "defaultBody": "沒有符合的已授權管理功能",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminDashboardLayout.tsx",
        "line": 335,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e793694f66c0c4172413",
    "label": "依職務進入作業，待辦與原始訂單保持連結。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "依職務進入作業，待辦與原始訂單保持連結。",
    "defaultBody": "依職務進入作業，待辦與原始訂單保持連結。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/AdminDashboardLayout.tsx",
        "line": 437,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2b28403aa5e9cf1046a4",
    "label": "正在讀取倉庫，請稍候；尚未送出預報。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在讀取倉庫，請稍候；尚未送出預報。",
    "defaultBody": "正在讀取倉庫，請稍候；尚未送出預報。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 102,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fdb7f753258f79491054",
    "label": "請選擇可用的收貨倉庫後再提交；原選倉若已停用，請聯絡客服確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請選擇可用的收貨倉庫後再提交；原選倉若已停用，請聯絡客服確認。",
    "defaultBody": "請選擇可用的收貨倉庫後再提交；原選倉若已停用，請聯絡客服確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 107,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.44fede7f435272860d83",
    "label": "本批收貨倉庫已固定；未完成的資料會保留，重試不會再送出已完成的包裹。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本批收貨倉庫已固定；未完成的資料會保留，重試不會再送出已完成的包裹。",
    "defaultBody": "本批收貨倉庫已固定；未完成的資料會保留，重試不會再送出已完成的包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 519,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a493c70e1377e2b533c4",
    "label": "一次最多 20 筆，每筆均須商品名稱與至少 1 張照片。收起或關閉不會清",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "一次最多 20 筆，每筆均須商品名稱與至少 1 張照片。收起或關閉不會清除本次結果與未完成資料。",
    "defaultBody": "一次最多 20 筆，每筆均須商品名稱與至少 1 張照片。收起或關閉不會清除本次結果與未完成資料。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 535,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1c419548d3e0c18ca9cd",
    "label": "商品型號 (電器類必填)",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "商品型號 (電器類必填)",
    "defaultBody": "商品型號 (電器類必填)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 640,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 405,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 745,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.60e2fdf63904fb0ef9c0",
    "label": "商品規格 (電器類必填)",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "商品規格 (電器類必填)",
    "defaultBody": "商品規格 (電器類必填)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 653,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 409,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 754,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a01cf85e70e2cdda76db",
    "label": "商品購買連結 (電器類報關必填)",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "商品購買連結 (電器類報關必填)",
    "defaultBody": "商品購買連結 (電器類報關必填)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 664,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 414,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c618e6fb73c40a9649f8",
    "label": "已達每次 20 筆上限，請完成本次預報後另開一批。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已達每次 20 筆上限，請完成本次預報後另開一批。",
    "defaultBody": "已達每次 20 筆上限，請完成本次預報後另開一批。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 751,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bec474ce800db97a8bfb",
    "label": "查看外箱量測說明（預報不用填尺寸）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查看外箱量測說明（預報不用填尺寸）",
    "defaultBody": "查看外箱量測說明（預報不用填尺寸）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BatchPrealertForm.tsx",
        "line": 756,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 428,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b04652c843b65b7eb6a8",
    "label": "歷史申請未留存本版告知同意證據，不以今日告知補記或視為已同意。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "歷史申請未留存本版告知同意證據，不以今日告知補記或視為已同意。",
    "defaultBody": "歷史申請未留存本版告知同意證據，不以今日告知補記或視為已同意。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipActions.tsx",
        "line": 6,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.62950d7d78bd0d4478c6",
    "label": "商業會員生效／到期與必要例外退費",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "商業會員生效／到期與必要例外退費",
    "defaultBody": "商業會員生效／到期與必要例外退費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 491,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6385a59d1e70e9e0fd9f",
    "label": "；起日含、迄日不含。即將到期為30天內。本頁沒有批量變更、自動續扣或到期",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "；起日含、迄日不含。即將到期為30天內。本頁沒有批量變更、自動續扣或到期自動退款。",
    "defaultBody": "；起日含、迄日不含。即將到期為30天內。本頁沒有批量變更、自動續扣或到期自動退款。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 494,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e22b2af6005268c07eea",
    "label": "停用僅停商業優惠，不停一般會員帳號；既有付款、報價收據與歷史幣不回改。開",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "停用僅停商業優惠，不停一般會員帳號；既有付款、報價收據與歷史幣不回改。開通後原則不接受任意退費，但依法解除／終止／退款或未依約提供服務之權利保留。",
    "defaultBody": "停用僅停商業優惠，不停一般會員帳號；既有付款、報價收據與歷史幣不回改。開通後原則不接受任意退費，但依法解除／終止／退款或未依約提供服務之權利保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 497,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7cb94c7d2d4bae022d02",
    "label": "搜尋會員編號／申請ID／期別",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "搜尋會員編號／申請ID／期別",
    "defaultBody": "搜尋會員編號／申請ID／期別",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 501,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.64ded825caeadf5d91e2",
    "label": "名單讀取失敗，停止寫入：",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "名單讀取失敗，停止寫入：",
    "defaultBody": "名單讀取失敗，停止寫入：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 532,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.72c0e0f0026afd9bc301",
    "label": "。 此流程僅原人工銀行年費，不可借用物流／商城付款或小豬幣。",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "。 此流程僅原人工銀行年費，不可借用物流／商城付款或小豬幣。",
    "defaultBody": "。 此流程僅原人工銀行年費，不可借用物流／商城付款或小豬幣。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 596,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e42074193d46845c5d4c",
    "label": "停用／例外退費／審核與銀行核對原因",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "停用／例外退費／審核與銀行核對原因",
    "defaultBody": "停用／例外退費／審核與銀行核對原因",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 600,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94da7e0aee38f5b00816",
    "label": "登錄原來源必要例外退費申請",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "登錄原來源必要例外退費申請",
    "defaultBody": "登錄原來源必要例外退費申請",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 636,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0b2279c0c8ae959e0ea5",
    "label": "。審核核准不代表銀行已退款。",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "。審核核准不代表銀行已退款。",
    "defaultBody": "。審核核准不代表銀行已退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 647,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a310b3e6b48247d55463",
    "label": "原銀行退款對帳檔 SHA256（64位小寫）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "原銀行退款對帳檔 SHA256（64位小寫）",
    "defaultBody": "原銀行退款對帳檔 SHA256（64位小寫）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 675,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00dba324ba53727b9dde",
    "label": "銀行實際完成時間（含時區，如 2026-12-15T09:00:00+0",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "銀行實際完成時間（含時區，如 2026-12-15T09:00:00+08:00）",
    "defaultBody": "銀行實際完成時間（含時區，如 2026-12-15T09:00:00+08:00）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 683,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9fcb8e2866ab021ecfe6",
    "label": "僅人工核對原銀行已完成且精確",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "僅人工核對原銀行已完成且精確",
    "defaultBody": "僅人工核對原銀行已完成且精確 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 691,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.49775ca766a8164c3c78",
    "label": "的證據後登錄。缺權威保持 UNKNOWN；不會發出任何銀行付款指令。",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "的證據後登錄。缺權威保持 UNKNOWN；不會發出任何銀行付款指令。",
    "defaultBody": "的證據後登錄。缺權威保持 UNKNOWN；不會發出任何銀行付款指令。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 692,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6aac2c27113df8614ba0",
    "label": "保存已核對銀行證據（不代表完成）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "保存已核對銀行證據（不代表完成）",
    "defaultBody": "保存已核對銀行證據（不代表完成）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 720,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b8b7f904e8d412bed193",
    "label": "依原銀行證據確認完成／無證據待確認",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "依原銀行證據確認完成／無證據待確認",
    "defaultBody": "依原銀行證據確認完成／無證據待確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 726,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cc83f4f2f62e937a6ae5",
    "label": "查原操作收據／原退款證據",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "查原操作收據／原退款證據",
    "defaultBody": "查原操作收據／原退款證據",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/BusinessMembershipLifecycleAdmin.tsx",
        "line": 750,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.542486b50fa63f4018c8",
    "label": "登入身分已變更，請重新確認。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "登入身分已變更，請重新確認。",
    "defaultBody": "登入身分已變更，請重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 155,
        "kind": "visible_text"
      },
      {
        "file": "client/src/components/CashWalletPanel1211.tsx",
        "line": 122,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cbb06916cb48f26d756e",
    "label": "只適用已存在、已核價、未付的集運單。已有積分先依原規則折抵，再以現金付款",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "只適用已存在、已核價、未付的集運單。已有積分先依原規則折抵，再以現金付款；現金不改變原應收與付款金額。抵用後不可新增積分折抵或修改抵用額。",
    "defaultBody": "只適用已存在、已核價、未付的集運單。已有積分先依原規則折抵，再以現金付款；現金不改變原應收與付款金額。抵用後不可新增積分折抵或修改抵用額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 188,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.db13cc8b5c59048fcf8e",
    "label": "現金抵用金額（NT$，最多兩位小數）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "現金抵用金額（NT$，最多兩位小數）",
    "defaultBody": "現金抵用金額（NT$，最多兩位小數）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 205,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00541e3622135ec0398a",
    "label": "請輸入有效台幣金額，最多兩位小數；不會自動四捨五入。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請輸入有效台幣金額，最多兩位小數；不會自動四捨五入。",
    "defaultBody": "請輸入有效台幣金額，最多兩位小數；不會自動四捨五入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 219,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.27079effdb648167f6a9",
    "label": "重新讀取並預覽抵用（尚未扣款）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "重新讀取並預覽抵用（尚未扣款）",
    "defaultBody": "重新讀取並預覽抵用（尚未扣款）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 230,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4ce1a8f16dc26192d1d7",
    "label": "原應收 D（既有積分折抵後）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "原應收 D（既有積分折抵後）",
    "defaultBody": "原應收 D（既有積分折抵後）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 238,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17639113ed06cda00646",
    "label": "本單不符合現金抵用資格：",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "本單不符合現金抵用資格：",
    "defaultBody": "本單不符合現金抵用資格：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 261,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cd1852d71943e4caf65e",
    "label": "此預覽未選用現金，尚未扣款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "此預覽未選用現金，尚未扣款。",
    "defaultBody": "此預覽未選用現金，尚未扣款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 264,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.351b4b5b57b91034c5a4",
    "label": "請核對 D = C + T。確認後即扣除現金；部分抵用仍須轉帳餘款，不能",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請核對 D = C + T。確認後即扣除現金；部分抵用仍須轉帳餘款，不能以預覽視為已付款。",
    "defaultBody": "請核對 D = C + T。確認後即扣除現金；部分抵用仍須轉帳餘款，不能以預覽視為已付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 268,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.64526f1f836d85104dee",
    "label": "我已核對抵用金額與餘款，同意最後確認扣款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "我已核對抵用金額與餘款，同意最後確認扣款。",
    "defaultBody": "我已核對抵用金額與餘款，同意最後確認扣款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 277,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7937e8adc0834c8773f7",
    "label": "正在送出原現金抵用，請勿再次付款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "正在送出原現金抵用，請勿再次付款。",
    "defaultBody": "正在送出原現金抵用，請勿再次付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 292,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e3c9c9111bb61b284ac6",
    "label": "此款使用現金，並非銀行轉帳；不需建立轉帳憑證。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "此款使用現金，並非銀行轉帳；不需建立轉帳憑證。",
    "defaultBody": "此款使用現金，並非銀行轉帳；不需建立轉帳憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 322,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ab96b9e264cc464d5b18",
    "label": "請待原集運單重新讀取後，依原轉帳／憑證流程繳付餘款；本面板不提交憑證。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請待原集運單重新讀取後，依原轉帳／憑證流程繳付餘款；本面板不提交憑證。",
    "defaultBody": "請待原集運單重新讀取後，依原轉帳／憑證流程繳付餘款；本面板不提交憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 325,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a2222fe7e047f28ad22e",
    "label": "查看原付款結果（不重新扣款）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "查看原付款結果（不重新扣款）",
    "defaultBody": "查看原付款結果（不重新扣款）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashShipmentPayPanel1211.tsx",
        "line": 354,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.606600cd6e131d948d18",
    "label": "已核准的溢繳款可抵用下一張已核價、未付的集運單運費。現金與積分分開計算，",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "已核准的溢繳款可抵用下一張已核價、未付的集運單運費。現金與積分分開計算，不提供儲值、提款或轉出。",
    "defaultBody": "已核准的溢繳款可抵用下一張已核價、未付的集運單運費。現金與積分分開計算，不提供儲值、提款或轉出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashWalletPanel1211.tsx",
        "line": 134,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5f50821f120ad6aa657f",
    "label": "尚無新現金交易紀錄；此處不代替舊積分紀錄。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "尚無新現金交易紀錄；此處不代替舊積分紀錄。",
    "defaultBody": "尚無新現金交易紀錄；此處不代替舊積分紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CashWalletPanel1211.tsx",
        "line": 165,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.86fb7aae0f1009545b4a",
    "label": "搜尋會員後，可增加或扣減小豬幣，不影響現金錢包與舊積分。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "搜尋會員後，可增加或扣減小豬幣，不影響現金錢包與舊積分。",
    "defaultBody": "搜尋會員後，可增加或扣減小豬幣，不影響現金錢包與舊積分。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinManualAdjustmentAdmin.tsx",
        "line": 553,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0a8bf43b80670d708bf3",
    "label": "調整備註（必填 1 至 1000 字）",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "調整備註（必填 1 至 1000 字）",
    "defaultBody": "調整備註（必填 1 至 1000 字）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinManualAdjustmentAdmin.tsx",
        "line": 651,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6260f9343d36529666cd",
    "label": "幣數須為正整數、不可為零或小數，備註必填；扣減後不可為負。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "幣數須為正整數、不可為零或小數，備註必填；扣減後不可為負。",
    "defaultBody": "幣數須為正整數、不可為零或小數，備註必填；扣減後不可為負。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinManualAdjustmentAdmin.tsx",
        "line": 674,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eb5677c6c5e0bbbea332",
    "label": "請查詢原操作結果，勿重複送出。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "請查詢原操作結果，勿重複送出。",
    "defaultBody": "請查詢原操作結果，勿重複送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinManualAdjustmentAdmin.tsx",
        "line": 843,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9ffb4f6a29ed5151c042",
    "label": "操作紀錄未確認，暫時無法送出，請聯繫管理員。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "操作紀錄未確認，暫時無法送出，請聯繫管理員。",
    "defaultBody": "操作紀錄未確認，暫時無法送出，請聯繫管理員。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinManualAdjustmentAdmin.tsx",
        "line": 854,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.430933949a7c9b9a8c5c",
    "label": "日常推薦固定按合格實付基本運費計算：一般 0.5%、商業資格 1%，前三",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "日常推薦固定按合格實付基本運費計算：一般 0.5%、商業資格 1%，前三單上限為 200／300／500 幣及 400／600／1,000 幣；取較優、不相乘。",
    "defaultBody": "日常推薦固定按合格實付基本運費計算：一般 0.5%、商業資格 1%，前三單上限為 200／300／500 幣及 400／600／1,000 幣；取較優、不相乘。完成並核實的原運單才發放，無手動補發入口。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 126,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a34c500039987eff2c9",
    "label": "原推薦倍率仍於商業會員設定管理，僅適用原推薦政策，不更改日常比例、上限或",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "原推薦倍率仍於商業會員設定管理，僅適用原推薦政策，不更改日常比例、上限或歷史承諾。",
    "defaultBody": "原推薦倍率仍於商業會員設定管理，僅適用原推薦政策，不更改日常比例、上限或歷史承諾。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1748f4bf1ef9426cdf8a",
    "label": "商業會員與原推薦倍率設定",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "商業會員與原推薦倍率設定",
    "defaultBody": "商業會員與原推薦倍率設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 134,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.50931d2ca1f4ccac1557",
    "label": "推薦資料讀取失敗，請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "推薦資料讀取失敗，請重新讀取。",
    "defaultBody": "推薦資料讀取失敗，請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d0fbf326787c8c46ad11",
    "label": "以下查核小豬幣原推薦來源，不修改歷史積分。依下方流水月份同步篩選，每次最",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "以下查核小豬幣原推薦來源，不修改歷史積分。依下方流水月份同步篩選，每次最多 100 筆；未發放與零幣已核實分開顯示。",
    "defaultBody": "以下查核小豬幣原推薦來源，不修改歷史積分。依下方流水月份同步篩選，每次最多 100 筆；未發放與零幣已核實分開顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 144,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e76a7142bfc49017ad83",
    "label": "推薦來源讀取失敗，不代表沒有獎勵。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "推薦來源讀取失敗，不代表沒有獎勵。",
    "defaultBody": "推薦來源讀取失敗，不代表沒有獎勵。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 163,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cc976eb7066a49108e27",
    "label": "此篩選目前沒有小豬幣推薦來源。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "此篩選目前沒有小豬幣推薦來源。",
    "defaultBody": "此篩選目前沒有小豬幣推薦來源。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 170,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a0c175952cee14e0294a",
    "label": "僅查詢目前登入管理員本人的小豬幣，不代查其他會員、不合併歷史積分或可提領",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "僅查詢目前登入管理員本人的小豬幣，不代查其他會員、不合併歷史積分或可提領餘額。",
    "defaultBody": "僅查詢目前登入管理員本人的小豬幣，不代查其他會員、不合併歷史積分或可提領餘額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 207,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1b07303f42dfd9a12901",
    "label": "本人餘額讀取失敗，不代表零。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "本人餘額讀取失敗，不代表零。",
    "defaultBody": "本人餘額讀取失敗，不代表零。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 210,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.644e40f694cfda6d5575",
    "label": "本人流水讀取失敗，請重新讀取；未確認資料不代表零。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "本人流水讀取失敗，請重新讀取；未確認資料不代表零。",
    "defaultBody": "本人流水讀取失敗，請重新讀取；未確認資料不代表零。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 242,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.555c7e9a47ee2e6c5053",
    "label": "每次最多顯示 100 筆，請依月份與收支類別查核。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "每次最多顯示 100 筆，請依月份與收支類別查核。",
    "defaultBody": "每次最多顯示 100 筆，請依月份與收支類別查核。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 280,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4da8f861814f4741811c",
    "label": "週月榜與完整榜單統一在系統設定核對，沿原帳本唯讀查詢，不發放獎勵或更改會",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "週月榜與完整榜單統一在系統設定核對，沿原帳本唯讀查詢，不發放獎勵或更改會員資格。",
    "defaultBody": "週月榜與完整榜單統一在系統設定核對，沿原帳本唯讀查詢，不發放獎勵或更改會員資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 290,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.07b3ba4da8621351522b",
    "label": "先查詢會員已完成並核實的原運費來源，再預留全部期數成本。只能使用原來源固",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "先查詢會員已完成並核實的原運費來源，再預留全部期數成本。只能使用原來源固定 3% 內尚可分配額度；不由前端估算、不發放小豬幣。新會員免費券與大使首發獨立，不在此",
    "defaultBody": "先查詢會員已完成並核實的原運費來源，再預留全部期數成本。只能使用原來源固定 3% 內尚可分配額度；不由前端估算、不發放小豬幣。新會員免費券與大使首發獨立，不在此分攤。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 342,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.605d593af3a520716d96",
    "label": "此為既有日常活動申請的預留流程，並非新增會員付費門檻。須由管理員核對原來",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "此為既有日常活動申請的預留流程，並非新增會員付費門檻。須由管理員核對原來源並確認；沒有原來源時不可分配，亦不可繞過資格提交。",
    "defaultBody": "此為既有日常活動申請的預留流程，並非新增會員付費門檻。須由管理員核對原來源並確認；沒有原來源時不可分配，亦不可繞過資格提交。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 346,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b297b8256382a1bf5fe",
    "label": "會員搜尋失敗，請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "會員搜尋失敗，請重新讀取。",
    "defaultBody": "會員搜尋失敗，請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 374,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4fc242b7f64d80c03f0d",
    "label": "原來源讀取失敗，無法預留；請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "原來源讀取失敗，無法預留；請重新讀取。",
    "defaultBody": "原來源讀取失敗，無法預留；請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 380,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9cd6b8492a7e710a52f3",
    "label": "目前沒有可供查核的已完成原來源。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "目前沒有可供查核的已完成原來源。",
    "defaultBody": "目前沒有可供查核的已完成原來源。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 386,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.588fb19600c7d062c84b",
    "label": "系統會保留本次活動申請識別，會員於活動頁讀取已分配資格後提交。請先填寫上",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "系統會保留本次活動申請識別，會員於活動頁讀取已分配資格後提交。請先填寫上方人工核實證據／理由。",
    "defaultBody": "系統會保留本次活動申請識別，會員於活動頁讀取已分配資格後提交。請先填寫上方人工核實證據／理由。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 426,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c768c574a6ee54847cce",
    "label": "確認分配申請資格並預留成本",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "確認分配申請資格並預留成本",
    "defaultBody": "確認分配申請資格並預留成本",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 466,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6f1bce4ff9d3a4dee6f",
    "label": "活動成本預留已確認，尚未發幣。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "活動成本預留已確認，尚未發幣。",
    "defaultBody": "活動成本預留已確認，尚未發幣。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinOperationsAdmin.tsx",
        "line": 471,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fcd6692303df7bf80cff",
    "label": "修改僅影響後續活動與兌換，原核准活動、已取得品項及歷史優惠保留。日常回饋",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "修改僅影響後續活動與兌換，原核准活動、已取得品項及歷史優惠保留。日常回饋比例與固定 3% 預留不在此調整。",
    "defaultBody": "修改僅影響後續活動與兌換，原核准活動、已取得品項及歷史優惠保留。日常回饋比例與固定 3% 預留不在此調整。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.93fd4155cc7db0c8225e",
    "label": "此活動尚未開放，不可啟用或提交；填寫核實事件不會開放活動。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "此活動尚未開放，不可啟用或提交；填寫核實事件不會開放活動。",
    "defaultBody": "此活動尚未開放，不可啟用或提交；填寫核實事件不會開放活動。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 103,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.db9f21bc19a4273c807f",
    "label": "Threads 每期 1,000 幣、共 3 期；小紅書每期 1,000",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "Threads 每期 1,000 幣、共 3 期；小紅書每期 1,000 幣、共 6 期，幣數與期數固定。每一期均須人工核實。",
    "defaultBody": "Threads 每期 1,000 幣、共 3 期；小紅書每期 1,000 幣、共 6 期，幣數與期數固定。每一期均須人工核實。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 160,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.454ac5896c81ca2cb711",
    "label": "核實事件僅供記錄，不會自動監測貼文或替代人工查驗。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "核實事件僅供記錄，不會自動監測貼文或替代人工查驗。",
    "defaultBody": "核實事件僅供記錄，不會自動監測貼文或替代人工查驗。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 174,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6350248191e2574da4af",
    "label": "新兌換品項僅提供抵用券。原運費折扣卡保留原條件，僅可停用，不新增無上限折",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "新兌換品項僅提供抵用券。原運費折扣卡保留原條件，僅可停用，不新增無上限折扣卡或補庫存。",
    "defaultBody": "新兌換品項僅提供抵用券。原運費折扣卡保留原條件，僅可停用，不新增無上限折扣卡或補庫存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 229,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e50d806d210fddc043ac",
    "label": "人工交付尚未開放，保留原資料。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "人工交付尚未開放，保留原資料。",
    "defaultBody": "人工交付尚未開放，保留原資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 238,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e0c094bc2bf653754550",
    "label": "金額請填整數元；歷史精確金額可填元分格式，例如 101元1分。運費折扣卡",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "金額請填整數元；歷史精確金額可填元分格式，例如 101元1分。運費折扣卡填 90 代表九折，僅供集運使用。",
    "defaultBody": "金額請填整數元；歷史精確金額可填元分格式，例如 101元1分。運費折扣卡填 90 代表九折，僅供集運使用。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/CoinProgramAdmin.tsx",
        "line": 331,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a76a4e7208b6880af5e",
    "label": "您使用 LINE 帳號登入，請設定 Email 以完成帳號設定。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您使用 LINE 帳號登入，請設定 Email 以完成帳號設定。",
    "defaultBody": "您使用 LINE 帳號登入，請設定 Email 以完成帳號設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/EmailRequiredModal.tsx",
        "line": 75,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.80151953084380b6b1e7",
    "label": "集運完成後，發票將寄送至此 Email，請務必填寫正確。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "集運完成後，發票將寄送至此 Email，請務必填寫正確。",
    "defaultBody": "集運完成後，發票將寄送至此 Email，請務必填寫正確。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/EmailRequiredModal.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a9b5f07a63d97e382b9a",
    "label": "包裹狀態更新、帳單通知等重要訊息將透過 Email 告知。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "包裹狀態更新、帳單通知等重要訊息將透過 Email 告知。",
    "defaultBody": "包裹狀態更新、帳單通知等重要訊息將透過 Email 告知。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/EmailRequiredModal.tsx",
        "line": 95,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4f0db323afd1b5508355",
    "label": "，請點擊信中連結完成驗證（24 小時內有效）。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "，請點擊信中連結完成驗證（24 小時內有效）。",
    "defaultBody": "，請點擊信中連結完成驗證（24 小時內有效）。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/EmailRequiredModal.tsx",
        "line": 148,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.05b071ceeef86163c6d8",
    "label": "較大照片暫時無法載入，請閱讀公告文字。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "較大照片暫時無法載入，請閱讀公告文字。",
    "defaultBody": "較大照片暫時無法載入，請閱讀公告文字。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/HomeAnnouncement.tsx",
        "line": 72,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d59df155be3811ca7b3d",
    "label": "支援 JPG、PNG、GIF、WebP、HEIC，單檔最大 10MB",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "支援 JPG、PNG、GIF、WebP、HEIC，單檔最大 10MB",
    "defaultBody": "支援 JPG、PNG、GIF、WebP、HEIC，單檔最大 10MB",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ImageUpload.tsx",
        "line": 129,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cefa7cdc4dc78fdf6271",
    "label": "的身份操作（模擬登入中）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "的身份操作（模擬登入中）",
    "defaultBody": "的身份操作（模擬登入中）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ImpersonationBanner.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3429fa0acaefe96a71e7",
    "label": "僅限尚未確認倉庫、未連結集運或商城履約的包裹。此操作會永久記錄實際倉庫及",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "僅限尚未確認倉庫、未連結集運或商城履約的包裹。此操作會永久記錄實際倉庫及理由；不會更改會員歸戶、照片或價格。請先核對實物位置，不能依預設倉庫猜測。",
    "defaultBody": "僅限尚未確認倉庫、未連結集運或商城履約的包裹。此操作會永久記錄實際倉庫及理由；不會更改會員歸戶、照片或價格。請先核對實物位置，不能依預設倉庫猜測。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LegacyWarehouseAssignment.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1ed919539e2ce60dfbd9",
    "label": "請明確選擇目標倉庫；資料若已更新，系統會停止操作，不會自動重試。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "請明確選擇目標倉庫；資料若已更新，系統會停止操作，不會自動重試。",
    "defaultBody": "請明確選擇目標倉庫；資料若已更新，系統會停止操作，不會自動重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LegacyWarehouseAssignment.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bfe6e9577aafd91a7cc6",
    "label": "我已核對此包裹尚未登記所屬倉庫，並確認實物位於指定的啟用倉庫",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "我已核對此包裹尚未登記所屬倉庫，並確認實物位於指定的啟用倉庫",
    "defaultBody": "我已核對此包裹尚未登記所屬倉庫，並確認實物位於指定的啟用倉庫",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LegacyWarehouseAssignment.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.765413abaca7cfb628b3",
    "label": "教學圖片暫時無法顯示，請參考文字說明。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "教學圖片暫時無法顯示，請參考文字說明。",
    "defaultBody": "教學圖片暫時無法顯示，請參考文字說明。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LogisticsTutorial.tsx",
        "line": 9,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e01303936635088e69b5",
    "label": "此步驟目前沒有補充教學內容。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此步驟目前沒有補充教學內容。",
    "defaultBody": "此步驟目前沒有補充教學內容。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LogisticsTutorial.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00154e43d3bb1c199104",
    "label": "物流教學內容暫時無法讀取；已讀取內容如有顯示可能尚未更新。其他服務仍可使",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "物流教學內容暫時無法讀取；已讀取內容如有顯示可能尚未更新。其他服務仍可使用。",
    "defaultBody": "物流教學內容暫時無法讀取；已讀取內容如有顯示可能尚未更新。其他服務仍可使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/LogisticsTutorial.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1915dff96b071457a5f1",
    "label": "會員編號、帳號或 Email",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "會員編號、帳號或 Email",
    "defaultBody": "會員編號、帳號或 Email",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ManagementPasswordLogin.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1821f31153e1e4780b51",
    "label": "不需要 LINE。帳號必須由系統管理員建立或在原會員帳號上指派職務；此處",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "不需要 LINE。帳號必須由系統管理員建立或在原會員帳號上指派職務；此處不提供管理員自助註冊。",
    "defaultBody": "不需要 LINE。帳號必須由系統管理員建立或在原會員帳號上指派職務；此處不提供管理員自助註冊。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ManagementPasswordLogin.tsx",
        "line": 50,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7223aeb6de11692f3ae2",
    "label": "忘記密碼（已設定 Email）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "忘記密碼（已設定 Email）",
    "defaultBody": "忘記密碼（已設定 Email）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ManagementPasswordLogin.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.991d1ef6cd332ff1f8df",
    "label": "L 長、W 寬、H 高，皆填 cm；H 是垂直高度。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "L 長、W 寬、H 高，皆填 cm；H 是垂直高度。",
    "defaultBody": "L 長、W 寬、H 高，皆填 cm；H 是垂直高度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MeasurementGuide.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.234ed421314f23832d97",
    "label": "量外箱最外緣，重量填 kg。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "量外箱最外緣，重量填 kg。",
    "defaultBody": "量外箱最外緣，重量填 kg。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MeasurementGuide.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17c1dcd18ebfde5187a9",
    "label": "實際費用須倉庫量測核對。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "實際費用須倉庫量測核對。",
    "defaultBody": "實際費用須倉庫量測核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MeasurementGuide.tsx",
        "line": 22,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c34721e0390c5cb639bd",
    "label": "開放狀態尚未確認時，不會提供申請或付款操作。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "開放狀態尚未確認時，不會提供申請或付款操作。",
    "defaultBody": "開放狀態尚未確認時，不會提供申請或付款操作。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberFeatureGate.tsx",
        "line": 9,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.b7b8317433073b55c640",
    "label": "您仍可返回個人資料，查看目前可使用的會員服務。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "您仍可返回個人資料，查看目前可使用的會員服務。",
    "defaultBody": "您仍可返回個人資料，查看目前可使用的會員服務。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberFeatureGate.tsx",
        "line": 9,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e92829c1500f1c89fcf",
    "label": "暫時無法讀取教學進度，請稍後再試。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "暫時無法讀取教學進度，請稍後再試。",
    "defaultBody": "暫時無法讀取教學進度，請稍後再試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0c0da5f3613daf5740e",
    "label": "教學可跳過或稍後繼續；看完教學不代表已預報、付款或收貨。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "教學可跳過或稍後繼續；看完教學不代表已預報、付款或收貨。",
    "defaultBody": "教學可跳過或稍後繼續；看完教學不代表已預報、付款或收貨。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8d4fec16a49b97d693e2",
    "label": "教學已暫停／跳過，可繼續學習。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "教學已暫停／跳過，可繼續學習。",
    "defaultBody": "教學已暫停／跳過，可繼續學習。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 57,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c9e587c6efea287f96c5",
    "label": "請如實預報商品；費用以實際量測與打包核對為準，運送時間仍需確認。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "請如實預報商品；費用以實際量測與打包核對為準，運送時間仍需確認。",
    "defaultBody": "請如實預報商品；費用以實際量測與打包核對為準，運送時間仍需確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 57,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.045310bedc9f9b82504f",
    "label": "請確認預報紀錄。只開啟表單、填寫資料或上傳照片，還不算送出預報。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "請確認預報紀錄。只開啟表單、填寫資料或上傳照片，還不算送出預報。",
    "defaultBody": "請確認預報紀錄。只開啟表單、填寫資料或上傳照片，還不算送出預報。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 57,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0acc4defdb6bab67255a",
    "label": "包裹到倉可集運後，請選擇同倉包裹並確認狀態。通知標為已讀，不代表 LIN",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "包裹到倉可集運後，請選擇同倉包裹並確認狀態。通知標為已讀，不代表 LINE 已送達；App 推播通知尚未啟用。",
    "defaultBody": "包裹到倉可集運後，請選擇同倉包裹並確認狀態。通知標為已讀，不代表 LINE 已送達；App 推播通知尚未啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 57,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d537017d3fb8ed9bcacc",
    "label": "重新查看會重設教學進度。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "重新查看會重設教學進度。",
    "defaultBody": "重新查看會重設教學進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/MemberOnboarding.tsx",
        "line": 58,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.be928ede3b3650f5112f",
    "label": "正在更新，可繼續查看目前內容。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在更新，可繼續查看目前內容。",
    "defaultBody": "正在更新，可繼續查看目前內容。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/OperationFeedback.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d05458fb0817b353d061",
    "label": "部分資料未更新，請重新整理。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "部分資料未更新，請重新整理。",
    "defaultBody": "部分資料未更新，請重新整理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/OperationFeedback.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ab5cca1faea4731b0561",
    "label": "預設關閉；本服務不是保險，不承諾法定承保，不包含商品價值。系統不能代替您",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "預設關閉；本服務不是保險，不承諾法定承保，不包含商品價值。系統不能代替您的書面責任核准；操作不會向銀行送出收款或匯款指令，也不代表付款成功。外部服務驗證僅使用測",
    "defaultBody": "預設關閉；本服務不是保險，不承諾法定承保，不包含商品價值。系統不能代替您的書面責任核准；操作不會向銀行送出收款或匯款指令，也不代表付款成功。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f07338a6396924ab5773",
    "label": "私有附件上傳（非公開網址）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "私有附件上傳（非公開網址）",
    "defaultBody": "私有附件上傳（非公開網址）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.be30011c421d292ab467",
    "label": "獨立服務費建立 → 本人憑證 → 管理員人工核款",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "獨立服務費建立 → 本人憑證 → 管理員人工核款",
    "defaultBody": "獨立服務費建立 → 本人憑證 → 管理員人工核款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 30,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.86f26c377507d16a566b",
    "label": "書面責任批准 registry（保留舊版）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "書面責任批准 registry（保留舊版）",
    "defaultBody": "書面責任批准 registry（保留舊版）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8d914ed95d8904102d22",
    "label": "僅管理員可核對；保存書面責任批准不會開啟旗標。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅管理員可核對；保存書面責任批准不會開啟旗標。",
    "defaultBody": "僅管理員可核對；保存書面責任批准不會開啟旗標。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.98a8a042f7be7de23096",
    "label": "本人已讀書面文件，明確批准本版本與已付運費責任；不是程式替我批准。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本人已讀書面文件，明確批准本版本與已付運費責任；不是程式替我批准。",
    "defaultBody": "本人已讀書面文件，明確批准本版本與已付運費責任；不是程式替我批准。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7e8cfe482355d7da02fb",
    "label": "保存本人書面責任批准（不開旗標）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "保存本人書面責任批准（不開旗標）",
    "defaultBody": "保存本人書面責任批准（不開旗標）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.51c64c42f6bb11ab77ac",
    "label": "可信倉物流事件 → 管理核定遺失",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "可信倉物流事件 → 管理核定遺失",
    "defaultBody": "可信倉物流事件 → 管理核定遺失",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.22a258924316dfc40b7f",
    "label": "只查原 batch／service key 的可信銀行資料。CONFIR",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只查原 batch／service key 的可信銀行資料。CONFIRMED 必須是 settled、金額／本人／私有憑證 hash／reference 完全",
    "defaultBody": "只查原 batch／service key 的可信銀行資料。CONFIRMED 必須是 settled、金額／本人／私有憑證 hash／reference 完全相符；accepted 不算。FAILED 不改成成功；UNKNOWN 不放開保留，不換 key 重送。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3ccc0cd9634ebe62a062",
    "label": "非海快 FINAL-UNIT 分配草稿",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "非海快 FINAL-UNIT 分配草稿",
    "defaultBody": "非海快 FINAL-UNIT 分配草稿",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.93cbb5e827b0e045781a",
    "label": "缺原 FINAL-UNIT 仍拒絕計價。下方只保存明確分配草稿，驗原版本",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "缺原 FINAL-UNIT 仍拒絕計價。下方只保存明確分配草稿，驗原版本與現金／折抵／主運費加總；不自動成為 financial authority。",
    "defaultBody": "缺原 FINAL-UNIT 仍拒絕計價。下方只保存明確分配草稿，驗原版本與現金／折抵／主運費加總；不自動成為 financial authority。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c54fe4e57cf7a9eca3ef",
    "label": "驗加總／版本並保存分配草稿（不寫原價）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "驗加總／版本並保存分配草稿（不寫原價）",
    "defaultBody": "驗加總／版本並保存分配草稿（不寫原價）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9085ae13723b3c20cde2",
    "label": "依原父交易核定分配版本（不改原價）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "依原父交易核定分配版本（不改原價）",
    "defaultBody": "依原父交易核定分配版本（不改原價）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b1db6cf9a24b8ef7584e",
    "label": "營運持久資料未配置／待確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "營運持久資料未配置／待確認。",
    "defaultBody": "營運持久資料未配置／待確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/ProtectionOperationsPanel.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.28cb337b9e240c00110a",
    "label": "最後打包出貨包（海快專用）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "最後打包出貨包（海快專用）",
    "defaultBody": "最後打包出貨包（海快專用）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressPackingFields.tsx",
        "line": 14,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cf207c542e20f3ec9246",
    "label": "每張卡請填一個打包後的出貨外箱，可包含多件商品。請填外箱長、寬、高與含包",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "每張卡請填一個打包後的出貨外箱，可包含多件商品。請填外箱長、寬、高與含包材總重量；運費以每個打包外箱計算。",
    "defaultBody": "每張卡請填一個打包後的出貨外箱，可包含多件商品。請填外箱長、寬、高與含包材總重量；運費以每個打包外箱計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressPackingFields.tsx",
        "line": 15,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1b83a8e8c1b538803fba",
    "label": "尚未打包可先留空，金額將顯示待量測／客服確認；已填估計尺寸仍僅供預估，實",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "尚未打包可先留空，金額將顯示待量測／客服確認；已填估計尺寸仍僅供預估，實際費用須由倉庫與客服核對。",
    "defaultBody": "尚未打包可先留空，金額將顯示待量測／客服確認；已填估計尺寸仍僅供預估，實際費用須由倉庫與客服核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressPackingFields.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.82bc8d32c60acc3b8586",
    "label": "kg，請拆包或聯絡客服；不適用家具超重費。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "kg，請拆包或聯絡客服；不適用家具超重費。",
    "defaultBody": "kg，請拆包或聯絡客服；不適用家具超重費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressPackingFields.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.53e453d2fcc474fd0da1",
    "label": "此箱包含上方全部商品；若分成多個外箱寄送，請新增外箱並逐箱分配商品。每箱",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此箱包含上方全部商品；若分成多個外箱寄送，請新增外箱並逐箱分配商品。每箱派送費各自依實重判定。",
    "defaultBody": "此箱包含上方全部商品；若分成多個外箱寄送，請新增外箱並逐箱分配商品。每箱派送費各自依實重判定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressPackingFields.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4009c7c6cf40053744d6",
    "label": "倉庫打包後會核對最後外箱尺寸與整包重量，確認費用後才需付款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "倉庫打包後會核對最後外箱尺寸與整包重量，確認費用後才需付款。",
    "defaultBody": "倉庫打包後會核對最後外箱尺寸與整包重量，確認費用後才需付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 10,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f10dc0f6f083a416e816",
    "label": "依最後打包的出貨包計費，商品與入庫箱尺寸僅供辨識；已確認費用不因新費率重",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "依最後打包的出貨包計費，商品與入庫箱尺寸僅供辨識；已確認費用不因新費率重新計算。",
    "defaultBody": "依最後打包的出貨包計費，商品與入庫箱尺寸僅供辨識；已確認費用不因新費率重新計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 10,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.11720c96390568c86808",
    "label": "海快待打包核對（尚無報價）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "海快待打包核對（尚無報價）",
    "defaultBody": "海快待打包核對（尚無報價）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e2046751723158f899f6",
    "label": "送出後由倉庫核對最後外箱尺寸與整包重量，確認費用後再通知付款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "送出後由倉庫核對最後外箱尺寸與整包重量，確認費用後再通知付款。",
    "defaultBody": "送出後由倉庫核對最後外箱尺寸與整包重量，確認費用後再通知付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a1037b27bcd8a08f50c9",
    "label": "目前不需匯款，也不會收取費用。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "目前不需匯款，也不會收取費用。",
    "defaultBody": "目前不需匯款，也不會收取費用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17f3e5286f3c99eb46ff",
    "label": "請現場量測最後外箱 cm 與含包材整包總實重 kg；表單不從來源尺寸自動",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請現場量測最後外箱 cm 與含包材整包總實重 kg；表單不從來源尺寸自動填入。每個來源恰好分配一次，同包須同類。",
    "defaultBody": "請現場量測最後外箱 cm 與含包材整包總實重 kg；表單不從來源尺寸自動填入。每個來源恰好分配一次，同包須同類。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 23,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fa6b6194efecadf621a8",
    "label": "我已在原倉庫量測整包與外箱，非來源箱加總；確認後才產生正式待付款金額。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "我已在原倉庫量測整包與外箱，非來源箱加總；確認後才產生正式待付款金額。",
    "defaultBody": "我已在原倉庫量測整包與外箱，非來源箱加總；確認後才產生正式待付款金額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 23,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcff98173ef5331b76bc",
    "label": "已付款／核款／開票／有付款單不可重測；衝突請重新載入，勿以費用手改繞過。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "已付款／核款／開票／有付款單不可重測；衝突請重新載入，勿以費用手改繞過。",
    "defaultBody": "已付款／核款／開票／有付款單不可重測；衝突請重新載入，勿以費用手改繞過。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SeaExpressShipmentPacking.tsx",
        "line": 23,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cedc4baf09f79396cee1",
    "label": "可直接使用原 LINE 客服，不必填寫摘要。摘要僅在目前畫面保留，不會自",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "可直接使用原 LINE 客服，不必填寫摘要。摘要僅在目前畫面保留，不會自動傳送。",
    "defaultBody": "可直接使用原 LINE 客服，不必填寫摘要。摘要僅在目前畫面保留，不會自動傳送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SupportSummary.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cf9a1d029499cb137f7d",
    "label": "請勿填寫密碼、驗證碼、銀行帳號、轉帳憑證、地址電話或其他個資。僅填寫您自",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請勿填寫密碼、驗證碼、銀行帳號、轉帳憑證、地址電話或其他個資。僅填寫您自己的案件編號。",
    "defaultBody": "請勿填寫密碼、驗證碼、銀行帳號、轉帳憑證、地址電話或其他個資。僅填寫您自己的案件編號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SupportSummary.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dcdd3210fbc2fb30337a",
    "label": "此編號由您填寫，未經核對，不代表案件已成立。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此編號由您填寫，未經核對，不代表案件已成立。",
    "defaultBody": "此編號由您填寫，未經核對，不代表案件已成立。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SupportSummary.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dbca10f9f24eeb20c237",
    "label": "若未能開啟，可重試官方連結，或手動複製摘要後到既有 LINE 對話貼上。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "若未能開啟，可重試官方連結，或手動複製摘要後到既有 LINE 對話貼上。",
    "defaultBody": "若未能開啟，可重試官方連結，或手動複製摘要後到既有 LINE 對話貼上。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/SupportSummary.tsx",
        "line": 41,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4f41f36476362b6a0a31",
    "label": "可調啟停、費率、分類賠付倍數及條款；舊訂單沿原快照，不重新計價。",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "可調啟停、費率、分類賠付倍數及條款；舊訂單沿原快照，不重新計價。",
    "defaultBody": "可調啟停、費率、分類賠付倍數及條款；舊訂單沿原快照，不重新計價。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 114,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b2030df0644ea83f24c3",
    "label": "？ 如何計費與確認操作結果",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "？ 如何計費與確認操作結果",
    "defaultBody": "？ 如何計費與確認操作結果",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 115,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ab26e0b120eaf5815dd1",
    "label": "保障預設為純基本運費 5%，不含低消補差、偏遠、派送或其他附加費。分類賠",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "保障預設為純基本運費 5%，不含低消補差、偏遠、派送或其他附加費。分類賠付預設為普貨 3 倍、特殊貨 2 倍、高價貨 1 倍。更改比例、倍率或文字必須更換條款版",
    "defaultBody": "保障預設為純基本運費 5%，不含低消補差、偏遠、派送或其他附加費。分類賠付預設為普貨 3 倍、特殊貨 2 倍、高價貨 1 倍。更改比例、倍率或文字必須更換條款版本。操作回應不明時鎖定，不自動重送；下拉只讀取資料並保留草稿。",
    "mode": "linked",
    "ownerPath": "/admin/service-items",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 115,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.db3a8b5e0ed99b97c68b",
    "label": "保障設定讀取失敗、無效或已更新，禁止儲存。請重新讀取後再編輯。",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "保障設定讀取失敗、無效或已更新，禁止儲存。請重新讀取後再編輯。",
    "defaultBody": "保障設定讀取失敗、無效或已更新，禁止儲存。請重新讀取後再編輯。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 118,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc1e012b566a6a2d0567",
    "label": "重新讀取保障設定（唯讀）",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "重新讀取保障設定（唯讀）",
    "defaultBody": "重新讀取保障設定（唯讀）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 119,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.856f08b56c50d156628d",
    "label": "採用已讀取設定（清除草稿）",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "採用已讀取設定（清除草稿）",
    "defaultBody": "採用已讀取設定（清除草稿）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 120,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c5e205b81320b80b8f49",
    "label": "原條款沒有可辨識的分類倍數，保留原文；請人工確認條款後再保存。",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "原條款沒有可辨識的分類倍數，保留原文；請人工確認條款後再保存。",
    "defaultBody": "原條款沒有可辨識的分類倍數，保留原文；請人工確認條款後再保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 125,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c6e17dca5788bb1e24a2",
    "label": "費率、倍數或條款變更時，必須更新版本。",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "費率、倍數或條款變更時，必須更新版本。",
    "defaultBody": "費率、倍數或條款變更時，必須更新版本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 126,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ca3c2a8ce161c9e6e0c1",
    "label": "只改本附加服務啟停，不自動變更會員功能開關。比例定價不能用一般固定價格表",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "只改本附加服務啟停，不自動變更會員功能開關。比例定價不能用一般固定價格表單修改。",
    "defaultBody": "只改本附加服務啟停，不自動變更會員功能開關。比例定價不能用一般固定價格表單修改。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3615e4d9d509d0d5b5ea",
    "label": "首次儲存會建立停用中的服務；不會自動啟用。",
    "group": "管理操作",
    "audience": "client",
    "defaultTitle": "首次儲存會建立停用中的服務；不會自動啟用。",
    "defaultBody": "首次儲存會建立停用中的服務；不會自動啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/TransportProtectionServiceSettings.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4da26be732b3f7d6ee5b",
    "label": "登入即表示同意我們的服務條款與隱私政策",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "登入即表示同意我們的服務條款與隱私政策",
    "defaultBody": "登入即表示同意我們的服務條款與隱私政策",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/UserDashboardLayout.tsx",
        "line": 105,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8460879f1ef5813b778a",
    "label": "倉庫登入帳號由完整系統管理員設定；用戶管理權限不包含此授權。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "倉庫登入帳號由完整系統管理員設定；用戶管理權限不包含此授權。",
    "defaultBody": "倉庫登入帳號由完整系統管理員設定；用戶管理權限不包含此授權。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 90,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41fd780f61f212962d72",
    "label": "設定不用 LINE 的倉庫登入帳號",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "設定不用 LINE 的倉庫登入帳號",
    "defaultBody": "設定不用 LINE 的倉庫登入帳號",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b4d2c81d6936f0345d5e",
    "label": "選擇新增員工或沿用會員，再明確指定倉庫作業範圍。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "選擇新增員工或沿用會員，再明確指定倉庫作業範圍。",
    "defaultBody": "選擇新增員工或沿用會員，再明確指定倉庫作業範圍。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.634fa04d80a2e9477a3a",
    "label": "僅完整系統管理員可操作。新帳號保留一般會員身份，僅新增到貨入庫、倉庫查件",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "僅完整系統管理員可操作。新帳號保留一般會員身份，僅新增到貨入庫、倉庫查件及指定倉庫範圍；可在原倉做開箱驗貨與海快報價，不授予全站包裹管理、集運單管理／核款或完整",
    "defaultBody": "僅完整系統管理員可操作。新帳號保留一般會員身份，僅新增到貨入庫、倉庫查件及指定倉庫範圍；可在原倉做開箱驗貨與海快報價，不授予全站包裹管理、集運單管理／核款或完整管理員權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f294f52ea90bb817ab33",
    "label": "新增倉庫員工（不需會員編號）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "新增倉庫員工（不需會員編號）",
    "defaultBody": "新增倉庫員工（不需會員編號）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 93,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3bbe88927a826f62bac0",
    "label": "不需輸入 RP 會員編號，系統會自動產生；不會修改或補發舊 runpig",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "不需輸入 RP 會員編號，系統會自動產生；不會修改或補發舊 runpiggy 帳號的編號，也不會自動提升其權限。",
    "defaultBody": "不需輸入 RP 會員編號，系統會自動產生；不會修改或補發舊 runpiggy 帳號的編號，也不會自動提升其權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3d43476876fc23d4b99e",
    "label": "現有 RP 會員編號（必須先核對成功）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "現有 RP 會員編號（必須先核對成功）",
    "defaultBody": "現有 RP 會員編號（必須先核對成功）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9f86c8b2c74d0900b6ce",
    "label": "，不建立第二個帳號。原有其他權限及職務不會撤銷，包含既有倉庫範圍；此操作",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "，不建立第二個帳號。原有其他權限及職務不會撤銷，包含既有倉庫範圍；此操作不會將原會員縮減為最小權限，請先核對其既有授權。",
    "defaultBody": "，不建立第二個帳號。原有其他權限及職務不會撤銷，包含既有倉庫範圍；此操作不會將原會員縮減為最小權限，請先核對其既有授權。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a8fd74bf21b52c600b7a",
    "label": "3–64 位，以英文字母開頭，可用英數字、底線或連字號。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "3–64 位，以英文字母開頭，可用英數字、底線或連字號。",
    "defaultBody": "3–64 位，以英文字母開頭，可用英數字、底線或連字號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 96,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.75289304a4564eb99fed",
    "label": "登入帳號格式不符，請勿輸入空白或中文。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "登入帳號格式不符，請勿輸入空白或中文。",
    "defaultBody": "登入帳號格式不符，請勿輸入空白或中文。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 96,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7d95e7cd62c9c0da990",
    "label": "新密碼（至少 8 字元，請安全交付本人）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "新密碼（至少 8 字元，請安全交付本人）",
    "defaultBody": "新密碼（至少 8 字元，請安全交付本人）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.73d8d901503bce6f991a",
    "label": "不提供固定預設密碼，不顯示儲存內容。沿用會員時會更換該會員登入密碼，請先",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "不提供固定預設密碼，不顯示儲存內容。沿用會員時會更換該會員登入密碼，請先確認本人。",
    "defaultBody": "不提供固定預設密碼，不顯示儲存內容。沿用會員時會更換該會員登入密碼，請先確認本人。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.67c2f0ed04a082274e6d",
    "label": "可操作的倉庫範圍（至少選擇一個）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "可操作的倉庫範圍（至少選擇一個）",
    "defaultBody": "可操作的倉庫範圍（至少選擇一個）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.81610c38d471383ccaac",
    "label": "沒有啟用的倉庫，請先由管理員設定。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "沒有啟用的倉庫，請先由管理員設定。",
    "defaultBody": "沒有啟用的倉庫，請先由管理員設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseAccountDialog.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.076fe1f32328196bcae8",
    "label": "正在確認異常包裹處理權限…",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "正在確認異常包裹處理權限…",
    "defaultBody": "正在確認異常包裹處理權限…",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 24,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.822d2ebf7b1b08c3c5f2",
    "label": "異常件請交由有倉庫管理權限的人員處理",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "異常件請交由有倉庫管理權限的人員處理",
    "defaultBody": "異常件請交由有倉庫管理權限的人員處理",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4b6390de0da77f36edc0",
    "label": "記錄破損、缺件、標籤不符等問題，並交接給處理人員。不會移轉包裹、變更原倉",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "記錄破損、缺件、標籤不符等問題，並交接給處理人員。不會移轉包裹、變更原倉、歸戶或入庫狀態；處理倉庫與人員需自行選擇。",
    "defaultBody": "記錄破損、缺件、標籤不符等問題，並交接給處理人員。不會移轉包裹、變更原倉、歸戶或入庫狀態；處理倉庫與人員需自行選擇。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.276a30659565eb0c950d",
    "label": "」，仍可記錄異常與交接，不代表包裹放錯倉。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "」，仍可記錄異常與交接，不代表包裹放錯倉。",
    "defaultBody": "」，仍可記錄異常與交接，不代表包裹放錯倉。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 71,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ba24bacd3cc5a3479b07",
    "label": "既有受控舊件指派已另行完成",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "既有受控舊件指派已另行完成",
    "defaultBody": "既有受控舊件指派已另行完成",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 84,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.66d526a03d66073fc4ad",
    "label": "引用包裹照片需具包裹管理權限，請交由有權限的人員處理。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "引用包裹照片需具包裹管理權限，請交由有權限的人員處理。",
    "defaultBody": "引用包裹照片需具包裹管理權限，請交由有權限的人員處理。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e69cd578cc000514a020",
    "label": "尚無包裹管理權限可核對此包裹，請交由有權限的人員登記。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "尚無包裹管理權限可核對此包裹，請交由有權限的人員登記。",
    "defaultBody": "尚無包裹管理權限可核對此包裹，請交由有權限的人員登記。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.175ae5c28b64e8ca3115",
    "label": "原倉與觀察倉保持原值；責任倉：",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "原倉與觀察倉保持原值；責任倉：",
    "defaultBody": "原倉與觀察倉保持原值；責任倉：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 90,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dcc2b711d05cccebfeeb",
    "label": "這不是實物移轉或入庫放行。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "這不是實物移轉或入庫放行。",
    "defaultBody": "這不是實物移轉或入庫放行。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 90,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d4e24e8d726c6f313e51",
    "label": "案件或權限已更新，請重新讀取再確認；目前輸入保留。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "案件或權限已更新，請重新讀取再確認；目前輸入保留。",
    "defaultBody": "案件或權限已更新，請重新讀取再確認；目前輸入保留。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseExceptionPanel.tsx",
        "line": 90,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d73fd10a2dad0ac4aac2",
    "label": "實際作業倉庫（入庫必填）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "實際作業倉庫（入庫必填）",
    "defaultBody": "實際作業倉庫（入庫必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 64,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9ef0009890d3dc3fe94d",
    "label": "倉庫資訊讀取失敗，請重新讀取後再操作。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "倉庫資訊讀取失敗，請重新讀取後再操作。",
    "defaultBody": "倉庫資訊讀取失敗，請重新讀取後再操作。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f9a2a68a286d4a909c2e",
    "label": "目前沒有可用的實際作業倉庫。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "目前沒有可用的實際作業倉庫。",
    "defaultBody": "目前沒有可用的實際作業倉庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7ea1d4623e94a3caf49",
    "label": "所選倉庫已停用或不存在，請重新選擇。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "所選倉庫已停用或不存在，請重新選擇。",
    "defaultBody": "所選倉庫已停用或不存在，請重新選擇。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 71,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c07f5146a2d7d9ba2267",
    "label": "選倉不會變更既有包裹所屬倉庫。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "選倉不會變更既有包裹所屬倉庫。",
    "defaultBody": "選倉不會變更既有包裹所屬倉庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 72,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c94d99f3dc0214aa8f2b",
    "label": "舊件不會自動綁定新倉；多倉須先由管理員確認實物位置並指派。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "舊件不會自動綁定新倉；多倉須先由管理員確認實物位置並指派。",
    "defaultBody": "舊件不會自動綁定新倉；多倉須先由管理員確認實物位置並指派。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehouseOperationPicker.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.57f86fa1d3163587ff5e",
    "label": "倉庫資訊暫時無法讀取，請稍後重試。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "倉庫資訊暫時無法讀取，請稍後重試。",
    "defaultBody": "倉庫資訊暫時無法讀取，請稍後重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehousePicker.tsx",
        "line": 24,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0b099e2ef286c2c55206",
    "label": "目前沒有可使用的收貨倉庫，請聯絡客服。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "目前沒有可使用的收貨倉庫，請聯絡客服。",
    "defaultBody": "目前沒有可使用的收貨倉庫，請聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehousePicker.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcacd4cea25ee6722810",
    "label": "請使用所選倉庫的地址寄送，收件人會自動帶入您的會員編號。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "請使用所選倉庫的地址寄送，收件人會自動帶入您的會員編號。",
    "defaultBody": "請使用所選倉庫的地址寄送，收件人會自動帶入您的會員編號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/WarehousePicker.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.43adbca7538a126e0d12",
    "label": "依原帳本與完成事件唯讀核算；不發放獎勵、不調整會員資格。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "依原帳本與完成事件唯讀核算；不發放獎勵、不調整會員資格。",
    "defaultBody": "依原帳本與完成事件唯讀核算；不發放獎勵、不調整會員資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/AdminCoinRankingPanel.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d76b928e10396e30a49c",
    "label": "月榜及週榜採台灣時間，週一 00:00 起算；同分先達成者在前，同秒以穩",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "月榜及週榜採台灣時間，週一 00:00 起算；同分先達成者在前，同秒以穩定識別排序，不並列。金銀銅僅表示本次前三名，不提供永久資格或回饋倍率。",
    "defaultBody": "月榜及週榜採台灣時間，週一 00:00 起算；同分先達成者在前，同秒以穩定識別排序，不並列。金銀銅僅表示本次前三名，不提供永久資格或回饋倍率。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/AdminCoinRankingPanel.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fb6fce165478df1c6a9d",
    "label": "榜單讀取未確認，請重新讀取；不顯示過期資料。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "榜單讀取未確認，請重新讀取；不顯示過期資料。",
    "defaultBody": "榜單讀取未確認，請重新讀取；不顯示過期資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/AdminCoinRankingPanel.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8cd49d04786eb00d323a",
    "label": "網站與公開 App 共用一份持久設定。以純文字呈現，不執行 HTML。四",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "網站與公開 App 共用一份持久設定。以純文字呈現，不執行 HTML。四步教學進度與真實預報紀錄維持 V402 規則；可在各步新增多段說明並排序。此處不提供影片",
    "defaultBody": "網站與公開 App 共用一份持久設定。以純文字呈現，不執行 HTML。四步教學進度與真實預報紀錄維持 V402 規則；可在各步新增多段說明並排序。此處不提供影片播放器。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 56,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b4f2a15d42b3fb186afa",
    "label": "物流教學讀取失敗或沒有設定權限；草稿如有保留，尚未保存。請重試或聯絡管理",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "物流教學讀取失敗或沒有設定權限；草稿如有保留，尚未保存。請重試或聯絡管理員。",
    "defaultBody": "物流教學讀取失敗或沒有設定權限；草稿如有保留，尚未保存。請重試或聯絡管理員。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 58,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.705c2cbfdb0b715e327f",
    "label": "只接受完整 http(s) 網址；不接受 javascript、data",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只接受完整 http(s) 網址；不接受 javascript、data、相對網址或帶帳密網址。不會上傳資源。",
    "defaultBody": "只接受完整 http(s) 網址；不接受 javascript、data、相對網址或帶帳密網址。不會上傳資源。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 71,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c544d1af32f33a10518c",
    "label": "草稿含無效欄位或不安全網址，請修正後預覽。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "草稿含無效欄位或不安全網址，請修正後預覽。",
    "defaultBody": "草稿含無效欄位或不安全網址，請修正後預覽。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b270576de41647259ce5",
    "label": "保存結果不明時不會自動重送，請先使用「重新讀取目前教學」。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保存結果不明時不會自動重送，請先使用「重新讀取目前教學」。",
    "defaultBody": "保存結果不明時不會自動重送，請先使用「重新讀取目前教學」。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 78,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8436402ab94282179b6c",
    "label": "核對目前已讀取的持久內容（不覆蓋草稿）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "核對目前已讀取的持久內容（不覆蓋草稿）",
    "defaultBody": "核對目前已讀取的持久內容（不覆蓋草稿）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/admin/LogisticsTutorialEditor.tsx",
        "line": 79,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e65c51c3fdfa48ea506",
    "label": "運費積分服務尚未確認開放，不能在此折抵。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "運費積分服務尚未確認開放，不能在此折抵。",
    "defaultBody": "運費積分服務尚未確認開放，不能在此折抵。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/MemberSummary.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a99ac0d48dcc8bf006f",
    "label": "（臺北時間，結束時間起不再有效）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "（臺北時間，結束時間起不再有效）",
    "defaultBody": "（臺北時間，結束時間起不再有效）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 38,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.916ab075f71ced0b46ae",
    "label": "完整來源、資格與到期規則",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "完整來源、資格與到期規則",
    "defaultBody": "完整來源、資格與到期規則",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b1ce6d5b086bb1989ce6",
    "label": "一般會員也可透過推薦累積折運費點。只有有效星星老闆期間的新推薦回饋才可能",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "一般會員也可透過推薦累積折運費點。只有有效星星老闆期間的新推薦回饋才可能具可提現來源；其他來源、歷史與活動點永久只供折抵，不會因訂閱或續年升級，團購購物金不能轉",
    "defaultBody": "一般會員也可透過推薦累積折運費點。只有有效星星老闆期間的新推薦回饋才可能具可提現來源；其他來源、歷史與活動點永久只供折抵，不會因訂閱或續年升級，團購購物金不能轉現。同一筆回饋可折抵或提領但不能兩領，凍結案件不能再折抵。到期前取得可提領來源的待確認、可用及凍結積分保留；續訂不追溯補點、不重發、不重分類。身分文件採公司人工核對本人證件與本人銀行資料，不是政府或銀行驗真；私有文件、本人銀行或稅務覆核未完成時仍不能提領，文件審核通過也不代表已匯款。待確認不是零，不遷移或清零原積分。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ba5dd82c6f401fca2302",
    "label": "；門檻設定不代表已具備提領資格。到期後不能提出新的提領申請，餘額與已受理",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "；門檻設定不代表已具備提領資格。到期後不能提出新的提領申請，餘額與已受理案件仍保留。",
    "defaultBody": "；門檻設定不代表已具備提領資格。到期後不能提出新的提領申請，餘額與已受理案件仍保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.585e13c8b2e2731be93e",
    "label": "來源分組尚待查詢，不將未知視為零；星星老闆積分頁以真帳本列出永久只折運費",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "來源分組尚待查詢，不將未知視為零；星星老闆積分頁以真帳本列出永久只折運費與有效星星老闆來源，續訂不重分類。",
    "defaultBody": "來源分組尚待查詢，不將未知視為零；星星老闆積分頁以真帳本列出永久只折運費與有效星星老闆來源，續訂不重分類。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 48,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4548dc53f62b843d1f46",
    "label": "查看來源積分／貢獻排行榜／申請案件",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查看來源積分／貢獻排行榜／申請案件",
    "defaultBody": "查看來源積分／貢獻排行榜／申請案件",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 50,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.04e77db01bcbb837b58a",
    "label": "查看此筆訂單的條款與權益快照（名稱僅展示對應，原版本不變）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查看此筆訂單的條款與權益快照（名稱僅展示對應，原版本不變）",
    "defaultBody": "查看此筆訂單的條款與權益快照（名稱僅展示對應，原版本不變）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 62,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6cdf7f4078ce3d436cee",
    "label": "。規則快照不代表已入帳或可提領。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。規則快照不代表已入帳或可提領。",
    "defaultBody": "。規則快照不代表已入帳或可提領。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/Presentation.tsx",
        "line": 62,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5dbcae0102027f6008b8",
    "label": "僅真管理員可人工執行文件清理。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅真管理員可人工執行文件清理。",
    "defaultBody": "僅真管理員可人工執行文件清理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9b408bb6a0a91a6ae6b8",
    "label": "依核准且已向本人告知的保存期限，由授權管理員按鍵有限人工執行。期限到期不",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "依核准且已向本人告知的保存期限，由授權管理員按鍵有限人工執行。期限到期不等於已完成實體刪除；只有原收據確認後才說明本次結果，不承諾自動物理刪除。",
    "defaultBody": "依核准且已向本人告知的保存期限，由授權管理員按鍵有限人工執行。期限到期不等於已完成實體刪除；只有原收據確認後才說明本次結果，不承諾自動物理刪除。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0077ee7858dbab4a6dd",
    "label": "只處理逾期身分與本人銀行文件；金融、稅務與稽核紀錄不刪除。不會自動開啟既",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只處理逾期身分與本人銀行文件；金融、稅務與稽核紀錄不刪除。不會自動開啟既有控制或建立新排程。",
    "defaultBody": "只處理逾期身分與本人銀行文件；金融、稅務與稽核紀錄不刪除。不會自動開啟既有控制或建立新排程。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 138,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ee9619f93c98752028d",
    "label": "原操作紀錄無法讀取或保存，禁止新清理；請由授權人員核對原收據。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "原操作紀錄無法讀取或保存，禁止新清理；請由授權人員核對原收據。",
    "defaultBody": "原操作紀錄無法讀取或保存，禁止新清理；請由授權人員核對原收據。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 139,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8390b5dda8e6aa23cea4",
    "label": "這次最多清理幾份（1–25）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "這次最多清理幾份（1–25）",
    "defaultBody": "這次最多清理幾份（1–25）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 141,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.52a956113fb054482cd9",
    "label": "我已取得營運授權，核對告知期限與這次上限；金融、稅務與稽核紀錄不刪除",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我已取得營運授權，核對告知期限與這次上限；金融、稅務與稽核紀錄不刪除",
    "defaultBody": "我已取得營運授權，核對告知期限與這次上限；金融、稅務與稽核紀錄不刪除",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 142,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3175fafe72ae283a125b",
    "label": "只查原清理收據（不重送）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只查原清理收據（不重送）",
    "defaultBody": "只查原清理收據（不重送）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 145,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.611dfdb8f2f0e3acdbf8",
    "label": "既有應用控制（相容保留，不建立新排程）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "既有應用控制（相容保留，不建立新排程）",
    "defaultBody": "既有應用控制（相容保留，不建立新排程）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 146,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2241843abd59911d5ff0",
    "label": "既有控制狀態待確認，不假裝已啟用或已關閉。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "既有控制狀態待確認，不假裝已啟用或已關閉。",
    "defaultBody": "既有控制狀態待確認，不假裝已啟用或已關閉。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 147,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fd6b70e2d15830efc674",
    "label": "。外部執行尚未確認，不代表文件已刪除。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。外部執行尚未確認，不代表文件已刪除。",
    "defaultBody": "。外部執行尚未確認，不代表文件已刪除。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 148,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5fb5c85e50363ee6fcb5",
    "label": "既有執行條件待營運人員核對；這裡不建立或驗證外部排程。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "既有執行條件待營運人員核對；這裡不建立或驗證外部排程。",
    "defaultBody": "既有執行條件待營運人員核對；這裡不建立或驗證外部排程。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 149,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7ea2d20270aa30519146",
    "label": "關閉既有控制（不建立新排程）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "關閉既有控制（不建立新排程）",
    "defaultBody": "關閉既有控制（不建立新排程）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateCleanupControl.tsx",
        "line": 152,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7209a7234dec02f962a9",
    "label": "身分文件與本人銀行資料告知",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "身分文件與本人銀行資料告知",
    "defaultBody": "身分文件與本人銀行資料告知",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateConsentNotice.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.342874816fc43a28ed3c",
    "label": "告知內容待確認，暫時無法收件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "告知內容待確認，暫時無法收件。",
    "defaultBody": "告知內容待確認，暫時無法收件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateConsentNotice.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ae781e0fc3a874ad06e",
    "label": "以下為尚待確認的告知內容，目前未開放收件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "以下為尚待確認的告知內容，目前未開放收件。",
    "defaultBody": "以下為尚待確認的告知內容，目前未開放收件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateConsentNotice.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.828b75e74268fe9779d5",
    "label": "我已閱讀上述蒐集用途、保存期限與權利說明，同意提供本次申請的身分文件與本",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我已閱讀上述蒐集用途、保存期限與權利說明，同意提供本次申請的身分文件與本人銀行證明，交由獲授權人員人工核對。",
    "defaultBody": "我已閱讀上述蒐集用途、保存期限與權利說明，同意提供本次申請的身分文件與本人銀行證明，交由獲授權人員人工核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateConsentNotice.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d5d6c1103934cd2af94c",
    "label": "授權讀取本次申請的私有文件",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "授權讀取本次申請的私有文件",
    "defaultBody": "授權讀取本次申請的私有文件",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateDocumentViewer.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5816ef1be2628e7664c3",
    "label": "限時授權，禁止下載、相簿保存及永久快取；關閉即釋放影像。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "限時授權，禁止下載、相簿保存及永久快取；關閉即釋放影像。",
    "defaultBody": "限時授權，禁止下載、相簿保存及永久快取；關閉即釋放影像。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/PrivateDocumentViewer.tsx",
        "line": 13,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.57667457be2861cbcb97",
    "label": "這是獨立星星老闆帳本，不是舊錢包或團購購物金，不把歷史積分轉成現金。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "這是獨立星星老闆帳本，不是舊錢包或團購購物金，不把歷史積分轉成現金。",
    "defaultBody": "這是獨立星星老闆帳本，不是舊錢包或團購購物金，不把歷史積分轉成現金。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 8,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3235a2fd9da8b39f573c",
    "label": "；以已保存的後台設定為準，預設草稿為 1,000 點。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "；以已保存的後台設定為準，預設草稿為 1,000 點。",
    "defaultBody": "；以已保存的後台設定為準，預設草稿為 1,000 點。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 8,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.443fcadf6437a74b62a3",
    "label": "有效訂閱待確認或已到期，不能據此授予申請資格。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "有效訂閱待確認或已到期，不能據此授予申請資格。",
    "defaultBody": "有效訂閱待確認或已到期，不能據此授予申請資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 8,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.719a676a07a45ca20c5a",
    "label": "。文件、本人銀行或稅務未確認時禁止支付。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。文件、本人銀行或稅務未確認時禁止支付。",
    "defaultBody": "。文件、本人銀行或稅務未確認時禁止支付。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 8,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.40eb26019d729de51b63",
    "label": "直推貢獻資料待確認，不會顯示示範客戶或假積分。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "直推貢獻資料待確認，不會顯示示範客戶或假積分。",
    "defaultBody": "直推貢獻資料待確認，不會顯示示範客戶或假積分。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17a591dd3e95ef95e04a",
    "label": "此條件目前沒有直推貢獻。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此條件目前沒有直推貢獻。",
    "defaultBody": "此條件目前沒有直推貢獻。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.70cc50907f0f346ebecb",
    "label": "排行榜與本人名次待確認，不顯示 0 分或假名次。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "排行榜與本人名次待確認，不顯示 0 分或假名次。",
    "defaultBody": "排行榜與本人名次待確認，不顯示 0 分或假名次。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e3469adf3b6757b4e5d",
    "label": "排行榜目前由後台關閉，這不改變提款規則。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "排行榜目前由後台關閉，這不改變提款規則。",
    "defaultBody": "排行榜目前由後台關閉，這不改變提款規則。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0eb3167307b0e0e84e60",
    "label": "（不含終點），含最新退款沖銷。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "（不含終點），含最新退款沖銷。",
    "defaultBody": "（不含終點），含最新退款沖銷。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.df3c38d3c314a65de1b4",
    "label": "本期公開榜目前沒有成績，沒有示範排名。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本期公開榜目前沒有成績，沒有示範排名。",
    "defaultBody": "本期公開榜目前沒有成績，沒有示範排名。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.493ed4f9bb1b26d07f9a",
    "label": "僅計入已核定且於有效星星老闆期間取得的直推淨積分；折抵及提款不降低成績。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅計入已核定且於有效星星老闆期間取得的直推淨積分；折抵及提款不降低成績。待核定、舊點、贈點、團購與斷訂回饋不計。並列同分同名次，榜單不提供提款權、不增加獎金或保",
    "defaultBody": "僅計入已核定且於有效星星老闆期間取得的直推淨積分；折抵及提款不降低成績。待核定、舊點、贈點、團購與斷訂回饋不計。並列同分同名次，榜單不提供提款權、不增加獎金或保證收入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7c245bb2cc1b51061f7",
    "label": "原銀行結果未知，不能當作失敗重付，也不能用換操作識別再次付款。只核對原銀",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "原銀行結果未知，不能當作失敗重付，也不能用換操作識別再次付款。只核對原銀行結果證據。",
    "defaultBody": "原銀行結果未知，不能當作失敗重付，也不能用換操作識別再次付款。只核對原銀行結果證據。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/agentSubscription/RewardsPresentation.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5cc47772962518c987f3",
    "label": "收到貨物後，您或工作人員都可確認收貨。付款與包裹資料須已核對，送出後保留",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "收到貨物後，您或工作人員都可確認收貨。付款與包裹資料須已核對，送出後保留首次確認紀錄。",
    "defaultBody": "收到貨物後，您或工作人員都可確認收貨。付款與包裹資料須已核對，送出後保留首次確認紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/completionUI.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1ea53d4aa3005b2421e1",
    "label": "送出後保留第一次確認者與時間，無法撤銷。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "送出後保留第一次確認者與時間，無法撤銷。",
    "defaultBody": "送出後保留第一次確認者與時間，無法撤銷。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/completionUI.tsx",
        "line": 90,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d5bef233251239671452",
    "label": "選規格 · 查看詳情 →",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "選規格 · 查看詳情 →",
    "defaultBody": "選規格 · 查看詳情 →",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/mallCatalog.tsx",
        "line": 67,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87866c741919705f7b26",
    "label": "逐一核對原單、原付款、申請原因與原發票。核准取消不代表已退款；發票結果不",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "逐一核對原單、原付款、申請原因與原發票。核准取消不代表已退款；發票結果不明只能查核原票。",
    "defaultBody": "逐一核對原單、原付款、申請原因與原發票。核准取消不代表已退款；發票結果不明只能查核原票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 125,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ed0fcf12139d4eca91c1",
    "label": "目前沒有待處理取消申請。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "目前沒有待處理取消申請。",
    "defaultBody": "目前沒有待處理取消申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 136,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.633a624df64beec4d0a1",
    "label": "查無交易或未付款不代表付款頁已終止。若尚未取得藍新對所有原付款入口的關閉",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "查無交易或未付款不代表付款頁已終止。若尚未取得藍新對所有原付款入口的關閉確認，請勿登錄或勾選。",
    "defaultBody": "查無交易或未付款不代表付款頁已終止。若尚未取得藍新對所有原付款入口的關閉確認，請勿登錄或勾選。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 454,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.355891dff73cf0530088",
    "label": "本單已取消，包裹已恢復「已入庫」，可重新下單。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "本單已取消，包裹已恢復「已入庫」，可重新下單。",
    "defaultBody": "本單已取消，包裹已恢復「已入庫」，可重新下單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 484,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4f34c95ac5285d62f245",
    "label": "尚未完成取消；原付款結果未明前，保留原單與包裹綁定，不可重新使用包裹。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "尚未完成取消；原付款結果未明前，保留原單與包裹綁定，不可重新使用包裹。",
    "defaultBody": "尚未完成取消；原付款結果未明前，保留原單與包裹綁定，不可重新使用包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 488,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.26afee44ce8812f2a9e0",
    "label": "此入口只查核原發票作廢結果，不執行藍新原付款查核，也不送退款。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "此入口只查核原發票作廢結果，不執行藍新原付款查核，也不送退款。",
    "defaultBody": "此入口只查核原發票作廢結果，不執行藍新原付款查核，也不送退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 492,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f580178dc60f2350e923",
    "label": "正在審核此原單的取消申請。核准不代表已完成取消或退款。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "正在審核此原單的取消申請。核准不代表已完成取消或退款。",
    "defaultBody": "正在審核此原單的取消申請。核准不代表已完成取消或退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 495,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5640a9d2091a6d1c493c",
    "label": "原審核待確認，現在只查詢狀態，不重送審核。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "原審核待確認，現在只查詢狀態，不重送審核。",
    "defaultBody": "原審核待確認，現在只查詢狀態，不重送審核。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 508,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4684b27a8046f6ac8f0d",
    "label": "查核原付款／發票作廢結果",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "查核原付款／發票作廢結果",
    "defaultBody": "查核原付款／發票作廢結果",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 558,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4544aecf80913a15454a",
    "label": "只查核藍新原付款，不送退款，也不建立新付款。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "只查核藍新原付款，不送退款，也不建立新付款。",
    "defaultBody": "只查核藍新原付款，不送退款，也不建立新付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 586,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ad45f23b82a5c6a1c13b",
    "label": "僅原付款已確定終止且未付款、無開票／實體出貨時，才取消原單並將包裹恢復「",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "僅原付款已確定終止且未付款、無開票／實體出貨時，才取消原單並將包裹恢復「已入庫」，可重新下單。",
    "defaultBody": "僅原付款已確定終止且未付款、無開票／實體出貨時，才取消原單並將包裹恢復「已入庫」，可重新下單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 588,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8a7d6e8fea8a4d62ec26",
    "label": "結果不明時保留原單與包裹綁定，不宣稱取消成功；若查到有付款，回已付款取消",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "結果不明時保留原單與包裹綁定，不宣稱取消成功；若查到有付款，回已付款取消審核，不在此直接取消或退款。",
    "defaultBody": "結果不明時保留原單與包裹綁定，不宣稱取消成功；若查到有付款，回已付款取消審核，不在此直接取消或退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 591,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fa3b97a794ad900fa3b6",
    "label": "確認查核此原付款並依結果取消",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "確認查核此原付款並依結果取消",
    "defaultBody": "確認查核此原付款並依結果取消",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 610,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3ac26673703f2e525cf3",
    "label": "這是人工核對取得的藍新確認依據，不是 API 自動關閉付款。尚未取得藍新",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "這是人工核對取得的藍新確認依據，不是 API 自動關閉付款。尚未取得藍新完整關閉確認，請不要勾選或送出。",
    "defaultBody": "這是人工核對取得的藍新確認依據，不是 API 自動關閉付款。尚未取得藍新完整關閉確認，請不要勾選或送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 639,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.baa3e986a5503bb80954",
    "label": "僅完整管理員可登錄。伺服器仍會再查官方原交易；若已付款、退款結果不符、原",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "僅完整管理員可登錄。伺服器仍會再查官方原交易；若已付款、退款結果不符、原付款未確定終止或有開票／實體出貨，均不在此直接取消。查核不送退款；結果不明仍保留原單與包",
    "defaultBody": "僅完整管理員可登錄。伺服器仍會再查官方原交易；若已付款、退款結果不符、原付款未確定終止或有開票／實體出貨，均不在此直接取消。查核不送退款；結果不明仍保留原單與包裹綁定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 643,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.868a7b121cc2736769da",
    "label": "藍新客服案件／書面確認編號（必填）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "藍新客服案件／書面確認編號（必填）",
    "defaultBody": "藍新客服案件／書面確認編號（必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 646,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8523058fd1d1b3f8a6a",
    "label": "藍新確認時間（本地時間，必填）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "藍新確認時間（本地時間，必填）",
    "defaultBody": "藍新確認時間（本地時間，必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 659,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f7d83dd62fb4ea3fec42",
    "label": "藍新確認內容（必填 30～1000 字）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "藍新確認內容（必填 30～1000 字）",
    "defaultBody": "藍新確認內容（必填 30～1000 字）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 670,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.42d0f9dba02651f8ca46",
    "label": "原付款核對與登錄原因（必填）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "原付款核對與登錄原因（必填）",
    "defaultBody": "原付款核對與登錄原因（必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 682,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1bcc70832a24b2b6704c",
    "label": "藍新已確認原商店訂單所有舊付款頁、銀行3D驗證及同單號付款均已關閉，不會",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "藍新已確認原商店訂單所有舊付款頁、銀行3D驗證及同單號付款均已關閉，不會再成功扣款；不是僅查無交易或顧客口頭未付款",
    "defaultBody": "藍新已確認原商店訂單所有舊付款頁、銀行3D驗證及同單號付款均已關閉，不會再成功扣款；不是僅查無交易或顧客口頭未付款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 705,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.80efe17d8a514e82c518",
    "label": "核准須先完成原票作廢確認，才可完成取消；退款仍需人工核對。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "核准須先完成原票作廢確認，才可完成取消；退款仍需人工核對。",
    "defaultBody": "核准須先完成原票作廢確認，才可完成取消；退款仍需人工核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminCancellationWorkspace.tsx",
        "line": 742,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8e4ad6d69b9b673f611e",
    "label": "取消訂單、作廢發票與退款是不同進度；請在這裡核對原付款後辦理。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "取消訂單、作廢發票與退款是不同進度；請在這裡核對原付款後辦理。",
    "defaultBody": "取消訂單、作廢發票與退款是不同進度；請在這裡核對原付款後辦理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminShipmentRefundPanel.tsx",
        "line": 132,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.172fd868587f0339fd15",
    "label": "原刷退仍待確認，請只查詢原交易，不要再次送出。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原刷退仍待確認，請只查詢原交易，不要再次送出。",
    "defaultBody": "原刷退仍待確認，請只查詢原交易，不要再次送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminShipmentRefundPanel.tsx",
        "line": 143,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.08e06a1f3975366277e8",
    "label": "。不會轉入會員錢包。發卡銀行實際入帳時間依銀行作業。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "。不會轉入會員錢包。發卡銀行實際入帳時間依銀行作業。",
    "defaultBody": "。不會轉入會員錢包。發卡銀行實際入帳時間依銀行作業。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminShipmentRefundPanel.tsx",
        "line": 146,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.595f1d363f307aa6a59e",
    "label": "我已核對原單、原付款及退款金額，確認辦理原路刷退。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "我已核對原單、原付款及退款金額，確認辦理原路刷退。",
    "defaultBody": "我已核對原單、原付款及退款金額，確認辦理原路刷退。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/AdminShipmentRefundPanel.tsx",
        "line": 147,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b10d95129e542cd6d0e1",
    "label": "每單選一張；選券僅更新原報價，不先扣券。確認付款才沿原交易抵用。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "每單選一張；選券僅更新原報價，不先扣券。確認付款才沿原交易抵用。",
    "defaultBody": "每單選一張；選券僅更新原報價，不先扣券。確認付款才沿原交易抵用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/SeaBenefitSelection.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.19b6ab33feea166def6c",
    "label": "本人可用券暫時無法讀取，不代表沒有券。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "本人可用券暫時無法讀取，不代表沒有券。",
    "defaultBody": "本人可用券暫時無法讀取，不代表沒有券。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/SeaBenefitSelection.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.45e1759ee4b990240b88",
    "label": "目前沒有可用的集運抵用券。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "目前沒有可用的集運抵用券。",
    "defaultBody": "目前沒有可用的集運抵用券。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/SeaBenefitSelection.tsx",
        "line": 32,
        "kind": "visible_text"
      },
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 66,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b686598c5e4769174334",
    "label": "重新讀取本人可用券（唯讀）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "重新讀取本人可用券（唯讀）",
    "defaultBody": "重新讀取本人可用券（唯讀）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/SeaBenefitSelection.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3b231e7c16fe07b3c4dc",
    "label": "本單已全額抵用，請於原付款介面確認完成；不建立外部零元收款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "本單已全額抵用，請於原付款介面確認完成；不建立外部零元收款。",
    "defaultBody": "本單已全額抵用，請於原付款介面確認完成；不建立外部零元收款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/SeaBenefitSelection.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f691f9c133f722dc8616",
    "label": "登入身分已變更，請重新開啟本單。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "登入身分已變更，請重新開啟本單。",
    "defaultBody": "登入身分已變更，請重新開啟本單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 63,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8f87036d679c90378db4",
    "label": "每單選一張，與原運費優惠擇優；先預覽適用金額，再確認使用。不另設新客券滿",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "每單選一張，與原運費優惠擇優；先預覽適用金額，再確認使用。不另設新客券滿額或期限。",
    "defaultBody": "每單選一張，與原運費優惠擇優；先預覽適用金額，再確認使用。不另設新客券滿額或期限。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 64,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.91982373101d0e9f912d",
    "label": "確認後沿原全額抵用流程完成，不建立外部零元收款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "確認後沿原全額抵用流程完成，不建立外部零元收款。",
    "defaultBody": "確認後沿原全額抵用流程完成，不建立外部零元收款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 67,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c24ae0cf024efe6f58f9",
    "label": "。已包含於本單費用，不會再重扣。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "。已包含於本單費用，不會再重扣。",
    "defaultBody": "。已包含於本單費用，不會再重扣。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 68,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7e00ab16132f2eae5236",
    "label": "查詢原抵用券結果（唯讀）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "查詢原抵用券結果（唯讀）",
    "defaultBody": "查詢原抵用券結果（唯讀）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentBenefitPanel.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.45c2a3ef09b9bf169a28",
    "label": "取消申請待審核；尚未完成取消。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "取消申請待審核；尚未完成取消。",
    "defaultBody": "取消申請待審核；尚未完成取消。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentCancellationPanel.tsx",
        "line": 48,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eaffb5544d7cd275e743",
    "label": "原發票作廢結果待確認；尚未完成取消。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "原發票作廢結果待確認；尚未完成取消。",
    "defaultBody": "原發票作廢結果待確認；尚未完成取消。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentCancellationPanel.tsx",
        "line": 49,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.22c4dd7acc5ce5008c7b",
    "label": "取消操作待確認；只查詢同一原單與原申請，不重複送出。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "取消操作待確認；只查詢同一原單與原申請，不重複送出。",
    "defaultBody": "取消操作待確認；只查詢同一原單與原申請，不重複送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentCancellationPanel.tsx",
        "line": 282,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a6528f2a926e95779df",
    "label": "請登入後查看本人原付款。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "請登入後查看本人原付款。",
    "defaultBody": "請登入後查看本人原付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentPaymentPanel.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6bb180dc8bbbde9bf839",
    "label": "只處理本單原付款。關閉付款頁或返回本站不代表已付款，結果以伺服器原付款紀",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "只處理本單原付款。關閉付款頁或返回本站不代表已付款，結果以伺服器原付款紀錄為準。",
    "defaultBody": "只處理本單原付款。關閉付款頁或返回本站不代表已付款，結果以伺服器原付款紀錄為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentPaymentPanel.tsx",
        "line": 348,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c83248b2eb0236e57dac",
    "label": "本單原付款已確認付款，請勿再次支付。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "本單原付款已確認付款，請勿再次支付。",
    "defaultBody": "本單原付款已確認付款，請勿再次支付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentPaymentPanel.tsx",
        "line": 354,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f34db31c95932551af3a",
    "label": "銀行資訊暫未取得，請先重新查詢，不要使用未核對帳號。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "銀行資訊暫未取得，請先重新查詢，不要使用未核對帳號。",
    "defaultBody": "銀行資訊暫未取得，請先重新查詢，不要使用未核對帳號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentPaymentPanel.tsx",
        "line": 544,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6f6b3fac0f63573526ff",
    "label": "轉帳後請使用本頁既有憑證上傳；仍須人工核款。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "轉帳後請使用本頁既有憑證上傳；仍須人工核款。",
    "defaultBody": "轉帳後請使用本頁既有憑證上傳；仍須人工核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/shipmentActions/ShipmentPaymentPanel.tsx",
        "line": 555,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f9dc6308ca64e615bce9",
    "label": "登入後可查看本人通知；紅點代表未讀。已讀不代表 LINE 已送達。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "登入後可查看本人通知；紅點代表未讀。已讀不代表 LINE 已送達。",
    "defaultBody": "登入後可查看本人通知；紅點代表未讀。已讀不代表 LINE 已送達。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WH/NotificationChannels.tsx",
        "line": 41,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.886a4c154dfda7ff026c",
    "label": "商城訂單的 LINE 提醒",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "商城訂單的 LINE 提醒",
    "defaultBody": "商城訂單的 LINE 提醒",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WH/NotificationChannels.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41062c8c5df70636d9ba",
    "label": "。開啟設定不代表提醒已啟用或送達。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。開啟設定不代表提醒已啟用或送達。",
    "defaultBody": "。開啟設定不代表提醒已啟用或送達。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WH/NotificationChannels.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.687258593fdb0b3333ae",
    "label": "保存商城 LINE 提醒",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "保存商城 LINE 提醒",
    "defaultBody": "保存商城 LINE 提醒",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WH/NotificationChannels.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bd0242fb21632cf81b13",
    "label": "目前不提供裝置推播提醒。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前不提供裝置推播提醒。",
    "defaultBody": "目前不提供裝置推播提醒。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WH/NotificationChannels.tsx",
        "line": 47,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ad790d4a79be87b3b577",
    "label": "請先補充商品資訊並送審；審核通過前不可付款或打包集運。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先補充商品資訊並送審；審核通過前不可付款或打包集運。",
    "defaultBody": "請先補充商品資訊並送審；審核通過前不可付款或打包集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/ClaimProgress.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cbfd61c42466fd101edf",
    "label": "資料已送審；審核通過前不可付款或打包集運。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "資料已送審；審核通過前不可付款或打包集運。",
    "defaultBody": "資料已送審；審核通過前不可付款或打包集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/ClaimProgress.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.56efee6cd931b2750c67",
    "label": "以目前狀態為準；尚未確認的審核時間不作承諾。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "以目前狀態為準；尚未確認的審核時間不作承諾。",
    "defaultBody": "以目前狀態為準；尚未確認的審核時間不作承諾。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/ClaimProgress.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3fa24085da3e30c65eff",
    "label": "/5）；照片加入畫面不等於補件已送出。",
    "group": "會員與權益",
    "audience": "client",
    "defaultTitle": "/5）；照片加入畫面不等於補件已送出。",
    "defaultBody": "/5）；照片加入畫面不等於補件已送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/MemberPackageImageUpload.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.32a846bd994aabbbc8f8",
    "label": "目前不能補交資料，請返回重新確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前不能補交資料，請返回重新確認。",
    "defaultBody": "目前不能補交資料，請返回重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/SupplementDialog.tsx",
        "line": 392,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cfeb0431ae76fa02603f",
    "label": "未送出的照片與備註僅保留本次畫面，不存入草稿。商品型號與規格選填；不承諾",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "未送出的照片與備註僅保留本次畫面，不存入草稿。商品型號與規格選填；不承諾審核時間。",
    "defaultBody": "未送出的照片與備註僅保留本次畫面，不存入草稿。商品型號與規格選填；不承諾審核時間。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/SupplementDialog.tsx",
        "line": 444,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ca1068c1cb92428fca48",
    "label": "僅可補交商品照片與連結。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅可補交商品照片與連結。",
    "defaultBody": "僅可補交商品照片與連結。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/SupplementDialog.tsx",
        "line": 454,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e64643d6ad665baa328c",
    "label": "備註（選填，不保存在草稿）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "備註（選填，不保存在草稿）",
    "defaultBody": "備註（選填，不保存在草稿）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/SupplementDialog.tsx",
        "line": 557,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3fd665c047734a96a270",
    "label": "目前資料已齊，可確認送出；尚未送審。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前資料已齊，可確認送出；尚未送審。",
    "defaultBody": "目前資料已齊，可確認送出；尚未送審。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/v402WP/SupplementDialog.tsx",
        "line": 575,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aab3f923e49e3943a523",
    "label": "先核對實際作業倉與原集運單。只有已核款、尚未出庫的同倉原箱可作業。掃描器",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "先核對實際作業倉與原集運單。只有已核款、尚未出庫的同倉原箱可作業。掃描器送出 Enter 可核對；人工確認一定要真的找到實物，不能只看畫面勾完。",
    "defaultBody": "先核對實際作業倉與原集運單。只有已核款、尚未出庫的同倉原箱可作業。掃描器送出 Enter 可核對；人工確認一定要真的找到實物，不能只看畫面勾完。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.504a518f265f85948a44",
    "label": "集運單資料 ID（開箱／海快查詢用）：",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "集運單資料 ID（開箱／海快查詢用）：",
    "defaultBody": "集運單資料 ID（開箱／海快查詢用）：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.32cb52ee08780dd38bb5",
    "label": "；這是本次授權查詢回傳的數字 ID，不是完整單號。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "；這是本次授權查詢回傳的數字 ID，不是完整單號。",
    "defaultBody": "；這是本次授權查詢回傳的數字 ID，不是完整單號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.244199261a701793bf06",
    "label": "建立逐箱揀貨清單（不自動完成）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "建立逐箱揀貨清單（不自動完成）",
    "defaultBody": "建立逐箱揀貨清單（不自動完成）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fc8e89828fc21be5b097",
    "label": "我已在此倉找到這箱實物，並核對物流單號、原箱號與箱標",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "我已在此倉找到這箱實物，並核對物流單號、原箱號與箱標",
    "defaultBody": "我已在此倉找到這箱實物，並核對物流單號、原箱號與箱標",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.38588e6dff57f653a5b9",
    "label": "查詢上次操作結果（不重送）",
    "group": "倉庫作業",
    "audience": "both",
    "defaultTitle": "查詢上次操作結果（不重送）",
    "defaultBody": "查詢上次操作結果（不重送）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 88,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 64,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1228640c429c9dbd2c63",
    "label": "此紀錄只是倉作業證據，原出庫／裝櫃流程仍須再次核款、權限與同倉確認。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "此紀錄只是倉作業證據，原出庫／裝櫃流程仍須再次核款、權限與同倉確認。",
    "defaultBody": "此紀錄只是倉作業證據，原出庫／裝櫃流程仍須再次核款、權限與同倉確認。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.342d9d4cba314672964f",
    "label": "回集運單管理辦理原出庫／裝櫃",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "回集運單管理辦理原出庫／裝櫃",
    "defaultBody": "回集運單管理辦理原出庫／裝櫃",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/PickingPanel.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.47001790b7c64d3c5b68",
    "label": "只顯示本單已保存資料，不用目前費率回算舊單；預估費以客服確認報價為準，未",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "只顯示本單已保存資料，不用目前費率回算舊單；預估費以客服確認報價為準，未知不是零元。",
    "defaultBody": "只顯示本單已保存資料，不用目前費率回算舊單；預估費以客服確認報價為準，未知不是零元。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/Presentation.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1cb79d7cfef1d68d720b",
    "label": "（拆成多外箱仍一次，合箱不減原包數）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "（拆成多外箱仍一次，合箱不減原包數）",
    "defaultBody": "（拆成多外箱仍一次，合箱不減原包數）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/Presentation.tsx",
        "line": 24,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dad260ab91dcfecc99fb",
    "label": "每箱尺寸：長×寬×高（cm）",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "每箱尺寸：長×寬×高（cm）",
    "defaultBody": "每箱尺寸：長×寬×高（cm）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/Presentation.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.01a582aaa65a881dd4a2",
    "label": "到貨原箱不是最後外箱。客戶同意本版後才建立待付款；上傳憑證仍不等於核款。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "到貨原箱不是最後外箱。客戶同意本版後才建立待付款；上傳憑證仍不等於核款。通知不是已讀／同意。",
    "defaultBody": "到貨原箱不是最後外箱。客戶同意本版後才建立待付款；上傳憑證仍不等於核款。通知不是已讀／同意。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOperations/Presentation.tsx",
        "line": 41,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f408b6e386277b4dd2d6",
    "label": "請重新登入以讀取倉庫總覽。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "請重新登入以讀取倉庫總覽。",
    "defaultBody": "請重新登入以讀取倉庫總覽。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverview.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6f8d22e6a73376e3f30a",
    "label": "請先選擇實際作業倉庫，再讀取入庫歷史與在庫統計。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "請先選擇實際作業倉庫，再讀取入庫歷史與在庫統計。",
    "defaultBody": "請先選擇實際作業倉庫，再讀取入庫歷史與在庫統計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverview.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d7ef1d450fa9439b0e3f",
    "label": "無法確認目前倉庫權限，舊資料已清除。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "無法確認目前倉庫權限，舊資料已清除。",
    "defaultBody": "無法確認目前倉庫權限，舊資料已清除。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverview.tsx",
        "line": 223,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.308d3799d812ba600cbd",
    "label": "目前沒有已授權的啟用倉庫。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "目前沒有已授權的啟用倉庫。",
    "defaultBody": "目前沒有已授權的啟用倉庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverview.tsx",
        "line": 225,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cf4fcf013fc27a90b610",
    "label": "目前無法讀取此區資料，請重新確認登入與倉庫權限。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "目前無法讀取此區資料，請重新確認登入與倉庫權限。",
    "defaultBody": "目前無法讀取此區資料，請重新確認登入與倉庫權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a7a94505330831a8be44",
    "label": "以下為目前可確認的在庫量。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "以下為目前可確認的在庫量。",
    "defaultBody": "以下為目前可確認的在庫量。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 56,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.26c3adc18872edf2db2e",
    "label": "目前沒有可確認的在庫包裹。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "目前沒有可確認的在庫包裹。",
    "defaultBody": "目前沒有可確認的在庫包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.667197c8442232ae248a",
    "label": "僅加總原箱長×寬×高（公分換算），未量測箱與未建箱包裹未計入。這是部分已",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "僅加總原箱長×寬×高（公分換算），未量測箱與未建箱包裹未計入。這是部分已量測材積；不含材積重。工作狀態可重疊。",
    "defaultBody": "僅加總原箱長×寬×高（公分換算），未量測箱與未建箱包裹未計入。這是部分已量測材積；不含材積重。工作狀態可重疊。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 114,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3726bcea11d38dabe2b7",
    "label": "此範圍尚無掃碼入庫紀錄。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "此範圍尚無掃碼入庫紀錄。",
    "defaultBody": "此範圍尚無掃碼入庫紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 141,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.55edba80f68bbdb34fcf",
    "label": "僅列入實際掃碼日誌，預報建立時間不列入。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "僅列入實際掃碼日誌，預報建立時間不列入。",
    "defaultBody": "僅列入實際掃碼日誌，預報建立時間不列入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 143,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c75aa3ca169381a791e4",
    "label": "筆實際掃碼日誌，依入庫時間排序。",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "筆實際掃碼日誌，依入庫時間排序。",
    "defaultBody": "筆實際掃碼日誌，依入庫時間排序。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehouseOverview/WarehouseOverviewCards.tsx",
        "line": 149,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f7d7db57736104cae3ec",
    "label": "拍照／選圖只在本機辨識，不上傳、不保存，也不是入庫證據；查詢後須人工核對",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "拍照／選圖只在本機辨識，不上傳、不保存，也不是入庫證據；查詢後須人工核對、勾選並確認，絕不自動入庫。",
    "defaultBody": "拍照／選圖只在本機辨識，不上傳、不保存，也不是入庫證據；查詢後須人工核對、勾選並確認，絕不自動入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b0d54903bde841dd1800",
    "label": "進階說明：圖片限制與入庫安全",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "進階說明：圖片限制與入庫安全",
    "defaultBody": "進階說明：圖片限制與入庫安全",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 101,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7cde814e38d771bb19f9",
    "label": "PNG／JPG／WebP 靜態圖片，單張 10 MB、2,400 萬像素",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "PNG／JPG／WebP 靜態圖片，單張 10 MB、2,400 萬像素內。方向依圖片資訊讀取，再依比例縮小辨識。HEIC／HEIF 不支援。照片僅於本機記憶體",
    "defaultBody": "PNG／JPG／WebP 靜態圖片，單張 10 MB、2,400 萬像素內。方向依圖片資訊讀取，再依比例縮小辨識。HEIC／HEIF 不支援。照片僅於本機記憶體處理，不上傳、不保存；選圖與連續入庫模式無關，絕不自動入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 102,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d59fd14410bb7e36cd37",
    "label": "選取設備相簿圖片（非入庫證據）。「上傳照片入庫」只開啟設備選圖，不會將照",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "選取設備相簿圖片（非入庫證據）。「上傳照片入庫」只開啟設備選圖，不會將照片上傳伺服器；「拍照辨識入庫」會請求後置相機，實際入口依設備支援而定。",
    "defaultBody": "選取設備相簿圖片（非入庫證據）。「上傳照片入庫」只開啟設備選圖，不會將照片上傳伺服器；「拍照辨識入庫」會請求後置相機，實際入口依設備支援而定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 103,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87b287ec25c8ed240b1b",
    "label": "辨識結果尚未核對；請選一個物流單號查詢",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "辨識結果尚未核對；請選一個物流單號查詢",
    "defaultBody": "辨識結果尚未核對；請選一個物流單號查詢",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 108,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.904919f3a1d825d094d1",
    "label": "無碼或辨識不準：人工輸入物流單號",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "無碼或辨識不準：人工輸入物流單號",
    "defaultBody": "無碼或辨識不準：人工輸入物流單號",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 112,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a26eda00b8ad90431cf",
    "label": "位置可選填；留白不會清除原有位置，不需要先建立貨架。",
    "group": "倉庫作業",
    "audience": "both",
    "defaultTitle": "位置可選填；留白不會清除原有位置，不需要先建立貨架。",
    "defaultBody": "位置可選填；留白不會清除原有位置，不需要先建立貨架。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 128,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 400,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f488a1264dfee1922b2e",
    "label": "我已現場核對實物物流標籤、原歸戶會員及實際同倉位置。設備／客戶照片只用於",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "我已現場核對實物物流標籤、原歸戶會員及實際同倉位置。設備／客戶照片只用於辨識，不是倉庫到貨或入庫證據。",
    "defaultBody": "我已現場核對實物物流標籤、原歸戶會員及實際同倉位置。設備／客戶照片只用於辨識，不是倉庫到貨或入庫證據。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1774e7bad7c0ef1dfabf",
    "label": "真正入庫沿既有伺服器倉權與狀態檢查；不強制、不跨倉、不新增未預報包裹。送",
    "group": "倉庫作業",
    "audience": "client",
    "defaultTitle": "真正入庫沿既有伺服器倉權與狀態檢查；不強制、不跨倉、不新增未預報包裹。送出結果未知時不可重送，請查詢最新包裹狀態核對。",
    "defaultBody": "真正入庫沿既有伺服器倉權與狀態檢查；不強制、不跨倉、不新增未預報包裹。送出結果未知時不可重送，請查詢最新包裹狀態核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/components/warehousePhotoScan/WarehousePhotoScan.tsx",
        "line": 135,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fccb798c5713761a3af7",
    "label": "仍須人工核對，請勿重複轉帳。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "仍須人工核對，請勿重複轉帳。",
    "defaultBody": "仍須人工核對，請勿重複轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/lib/v402WS/components.tsx",
        "line": 58,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.34051202d2e0ef9d27ef",
    "label": "（依目前取得資料，非核款承諾）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "（依目前取得資料，非核款承諾）",
    "defaultBody": "（依目前取得資料，非核款承諾）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/lib/v402WS/components.tsx",
        "line": 61,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eefe865f81831b9ad02b",
    "label": "上傳不代表核款完成；請勿重複轉帳。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "上傳不代表核款完成；請勿重複轉帳。",
    "defaultBody": "上傳不代表核款完成；請勿重複轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/lib/v402WS/components.tsx",
        "line": 119,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4870e6378c2fa15cfa5a",
    "label": "了解小跑豬海運的服務理念、團隊介紹和公司資訊。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "了解小跑豬海運的服務理念、團隊介紹和公司資訊。",
    "defaultBody": "了解小跑豬海運的服務理念、團隊介紹和公司資訊。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/About.tsx",
        "line": 125,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.39276069cad35aae47da",
    "label": "以透明計價、專業包裝與台灣在地服務，讓每一件傢俱跨境運輸都有清楚依據。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "以透明計價、專業包裝與台灣在地服務，讓每一件傢俱跨境運輸都有清楚依據。",
    "defaultBody": "以透明計價、專業包裝與台灣在地服務，讓每一件傢俱跨境運輸都有清楚依據。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/About.tsx",
        "line": 141,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8d5d2665a28422ea48f8",
    "label": "請前往隱私權政策頁，查看最新的資料處理、帳號與資料刪除說明。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請前往隱私權政策頁，查看最新的資料處理、帳號與資料刪除說明。",
    "defaultBody": "請前往隱私權政策頁，查看最新的資料處理、帳號與資料刪除說明。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/About.tsx",
        "line": 162,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eb3b04d67fade338e9bc",
    "label": "您可提出帳號停用、個人資料刪除或資料權利申請。本頁提供 App Stor",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您可提出帳號停用、個人資料刪除或資料權利申請。本頁提供 App Store 與 Google Play 使用者都可匿名開啟的申請方式。",
    "defaultBody": "您可提出帳號停用、個人資料刪除或資料權利申請。本頁提供 App Store 與 Google Play 使用者都可匿名開啟的申請方式。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9db449339cecd4b65f96",
    "label": "最後更新日期：2026 年 8 月 17 日",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "最後更新日期：2026 年 8 月 17 日",
    "defaultBody": "最後更新日期：2026 年 8 月 17 日",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.39ebdeea36bb3563b9f5",
    "label": "停止帳號登入與一般會員服務，並依核准範圍刪除或匿名化可處理資料。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "停止帳號登入與一般會員服務，並依核准範圍刪除或匿名化可處理資料。",
    "defaultBody": "停止帳號登入與一般會員服務，並依核准範圍刪除或匿名化可處理資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.83fe4f12dabc07821494",
    "label": "查詢、閱覽、取得副本，或更正不正確的帳號與收件資料。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查詢、閱覽、取得副本，或更正不正確的帳號與收件資料。",
    "defaultBody": "查詢、閱覽、取得副本，或更正不正確的帳號與收件資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c43a3a3b69471ddffdd9",
    "label": "請求停止特定用途，或刪除在法令與服務義務允許範圍內的資料。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請求停止特定用途，或刪除在法令與服務義務允許範圍內的資料。",
    "defaultBody": "請求停止特定用途，或刪除在法令與服務義務允許範圍內的資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06b64b8eeb1a308e73b8",
    "label": "寄送刪除申請至 2runtigers@gmail.com",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "寄送刪除申請至 2runtigers@gmail.com",
    "defaultBody": "寄送刪除申請至 2runtigers@gmail.com",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.187ddeee3d3fb1c45a94",
    "label": "若有未完成的包裹、集運、付款、退款、發票、爭議或法律／會計義務，我們可能",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "若有未完成的包裹、集運、付款、退款、發票、爭議或法律／會計義務，我們可能需要在完成服務、履行義務或處理爭議前保留與該事項相關的最小必要資料。已開立的發票、付款、",
    "defaultBody": "若有未完成的包裹、集運、付款、退款、發票、爭議或法律／會計義務，我們可能需要在完成服務、履行義務或處理爭議前保留與該事項相關的最小必要資料。已開立的發票、付款、交易與安全稽核資料亦可能依適用法令或防詐需要保留。此類資料不會再用於與保留目的不相容的行銷用途。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ff7463dbedf3bfd6ea9",
    "label": "為避免帳號遭他人惡意刪除，我們不會只依單一公開資訊執行刪除。請勿在申請 ",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "為避免帳號遭他人惡意刪除，我們不會只依單一公開資訊執行刪除。請勿在申請 Email 中提供密碼、完整身分證號、付款卡號、OTP 或其他不必要的敏感資料。我們會在",
    "defaultBody": "為避免帳號遭他人惡意刪除，我們不會只依單一公開資訊執行刪除。請勿在申請 Email 中提供密碼、完整身分證號、付款卡號、OTP 或其他不必要的敏感資料。我們會在安全核驗後回覆處理範圍與結果。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e43fb2428addc7268d61",
    "label": "一併閱讀；如您有資料保護疑問，亦可直接聯繫客服。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "一併閱讀；如您有資料保護疑問，亦可直接聯繫客服。",
    "defaultBody": "一併閱讀；如您有資料保護疑問，亦可直接聯繫客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/AccountDeletion.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c94bdc5c7cf287a23451",
    "label": "小跑豬海運常見問題解答，包含集運流程、費用計算、包裝要求、配送時間等。",
    "group": "內容與通知",
    "audience": "client",
    "defaultTitle": "小跑豬海運常見問題解答，包含集運流程、費用計算、包裝要求、配送時間等。",
    "defaultBody": "小跑豬海運常見問題解答，包含集運流程、費用計算、包裝要求、配送時間等。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Faq.tsx",
        "line": 16,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.a7a88f400093b9b7bdca",
    "label": "整理集運、費用、包裝與配送常見疑問；找不到答案時，可透過官方 LINE ",
    "group": "內容與通知",
    "audience": "client",
    "defaultTitle": "整理集運、費用、包裝與配送常見疑問；找不到答案時，可透過官方 LINE 聯繫客服。",
    "defaultBody": "整理集運、費用、包裝與配送常見疑問；找不到答案時，可透過官方 LINE 聯繫客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Faq.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4628ccb9b2e1c993489e",
    "label": "如需協助，請透過官方 LINE 與客服聯繫。",
    "group": "內容與通知",
    "audience": "client",
    "defaultTitle": "如需協助，請透過官方 LINE 與客服聯繫。",
    "defaultBody": "如需協助，請透過官方 LINE 與客服聯繫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Faq.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d945bbdbb31f343c5409",
    "label": "請輸入已設定密碼的登入 Email，以申請密碼重設連結。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請輸入已設定密碼的登入 Email，以申請密碼重設連結。",
    "defaultBody": "請輸入已設定密碼的登入 Email，以申請密碼重設連結。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ForgotPassword.tsx",
        "line": 47,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b8950d68e8a08b570e59",
    "label": "原使用 LINE、Apple 或 Google 且未設定密碼，請沿用原本",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "原使用 LINE、Apple 或 Google 且未設定密碼，請沿用原本的登入方式。 發票寄送 Email 不等於登入 Email；此功能不會建立登入密碼或合併",
    "defaultBody": "原使用 LINE、Apple 或 Google 且未設定密碼，請沿用原本的登入方式。 發票寄送 Email 不等於登入 Email；此功能不會建立登入密碼或合併帳號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ForgotPassword.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.935b8e4b097215c127d6",
    "label": "若此登入 Email 已設定密碼，您將收到密碼重設郵件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "若此登入 Email 已設定密碼，您將收到密碼重設郵件。",
    "defaultBody": "若此登入 Email 已設定密碼，您將收到密碼重設郵件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ForgotPassword.tsx",
        "line": 66,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.899175eddbaeffa13901",
    "label": "請檢查垃圾郵件資料夾，連結有效期為 2 小時。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請檢查垃圾郵件資料夾，連結有效期為 2 小時。",
    "defaultBody": "請檢查垃圾郵件資料夾，連結有效期為 2 小時。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ForgotPassword.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f9fb84043a0cf626028d",
    "label": "選擇您的手機系統前往正式下載頁面；下載後可使用帳號管理包裹、集運與通知。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "選擇您的手機系統前往正式下載頁面；下載後可使用帳號管理包裹、集運與通知。",
    "defaultBody": "選擇您的手機系統前往正式下載頁面；下載後可使用帳號管理包裹、集運與通知。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 78,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.198109f3209723b7cf24",
    "label": "這裡只適用於已設定登入 Email 與密碼的會員。原本使用 LINE、A",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "這裡只適用於已設定登入 Email 與密碼的會員。原本使用 LINE、Apple 或 Google 且未設定密碼，請沿用原登入方式；發票寄送 Email 不會自",
    "defaultBody": "這裡只適用於已設定登入 Email 與密碼的會員。原本使用 LINE、Apple 或 Google 且未設定密碼，請沿用原登入方式；發票寄送 Email 不會自動成為登入帳號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 217,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5673e18e10e9fde7d0d7",
    "label": "LINE 帳號登入（設定中）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "LINE 帳號登入（設定中）",
    "defaultBody": "LINE 帳號登入（設定中）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 376,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.39e6a0d22628d42ace43",
    "label": "/kg，材積重與實重取較高者。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "/kg，材積重與實重取較高者。",
    "defaultBody": "/kg，材積重與實重取較高者。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 488,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c912b1967e1b0b39dc25",
    "label": "最後外箱體積 cm³ ÷",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "最後外箱體積 cm³ ÷",
    "defaultBody": "最後外箱體積 cm³ ÷ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 488,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.241b432e886114cbaf7a",
    "label": "換算材積重 kg；每個打包外箱的實重上限",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "換算材積重 kg；每個打包外箱的實重上限",
    "defaultBody": "換算材積重 kg；每個打包外箱的實重上限",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 488,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0610819b4b456d812247",
    "label": "海快整筆最低運費：NT$",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "海快整筆最低運費：NT$",
    "defaultBody": "海快整筆最低運費：NT$ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 490,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.31bf461f34696e976a7b",
    "label": "家具按各分箱比較重量費與材積費，取較高者計費。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "家具按各分箱比較重量費與材積費，取較高者計費。",
    "defaultBody": "家具按各分箱比較重量費與材積費，取較高者計費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 494,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4b4d5f5e3d1476b8b002",
    "label": "材積（材）＝長 × 寬 × 高（cm）÷",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "材積（材）＝長 × 寬 × 高（cm）÷",
    "defaultBody": "材積（材）＝長 × 寬 × 高（cm）÷ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 494,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ed795d9c7b53e9604f85",
    "label": "家具整筆最低運費 NT$",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "家具整筆最低運費 NT$",
    "defaultBody": "家具整筆最低運費 NT$ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 495,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e904393066198f9b68e8",
    "label": "；超長費及超重費各僅收取一次，詳細級距以試算明細為準。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "；超長費及超重費各僅收取一次，詳細級距以試算明細為準。",
    "defaultBody": "；超長費及超重費各僅收取一次，詳細級距以試算明細為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 495,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.651ca3b9e64e6e3a67f7",
    "label": "選擇分享方式，將試算結果傳送給朋友或客戶",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "選擇分享方式，將試算結果傳送給朋友或客戶",
    "defaultBody": "選擇分享方式，將試算結果傳送給朋友或客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 692,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cedd8c53092e3a7419f9",
    "label": "兩種計費方式比較（取較高者）：",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "兩種計費方式比較（取較高者）：",
    "defaultBody": "兩種計費方式比較（取較高者）：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 781,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a505589ba3d3deb0a69",
    "label": "此商品尺寸達超長門檻，整單將依全單最長邊採最高級距加收一次",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此商品尺寸達超長門檻，整單將依全單最長邊採最高級距加收一次",
    "defaultBody": "此商品尺寸達超長門檻，整單將依全單最長邊採最高級距加收一次",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 806,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ca9a0a735ed46d5562f5",
    "label": "kg），整單將加收超重費",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "kg），整單將加收超重費",
    "defaultBody": "kg），整單將加收超重費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 811,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ffe2b6c49725a432dc29",
    "label": "超長／超材尺寸費（最長邊 ≥",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "超長／超材尺寸費（最長邊 ≥",
    "defaultBody": "超長／超材尺寸費（最長邊 ≥ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 872,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1dfb74b6e832fdbf86c8",
    "label": "⚠️ 該貨物超重（單件 ≥",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "⚠️ 該貨物超重（單件 ≥",
    "defaultBody": "⚠️ 該貨物超重（單件 ≥ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 903,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e1f6c6421cbc8c1a1a03",
    "label": "kg），請客戶於台灣端自行安排堆高機。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "kg），請客戶於台灣端自行安排堆高機。",
    "defaultBody": "kg），請客戶於台灣端自行安排堆高機。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 903,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0d5ec23bf7dcff5fdd5a",
    "label": "點擊「前往包裹預報」，選擇倉庫並補上商品照片後再送出",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "點擊「前往包裹預報」，選擇倉庫並補上商品照片後再送出",
    "defaultBody": "點擊「前往包裹預報」，選擇倉庫並補上商品照片後再送出",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 925,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7205496d8ee04d3d418b",
    "label": "小跑豬海運提供專業的海運集運、傢俱代購服務。即時運費試算、透明報價、安全",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "小跑豬海運提供專業的海運集運、傢俱代購服務。即時運費試算、透明報價、安全包裝、快速送達。",
    "defaultBody": "小跑豬海運提供專業的海運集運、傢俱代購服務。即時運費試算、透明報價、安全包裝、快速送達。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1102,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.6ec5458a0784c485cdca",
    "label": "預報、查件與運費試算，一站掌握。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "預報、查件與運費試算，一站掌握。",
    "defaultBody": "預報、查件與運費試算，一站掌握。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1111,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d321438f9ee04e8b996e",
    "label": "先了解收費與服務，再登入管理包裹。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "先了解收費與服務，再登入管理包裹。",
    "defaultBody": "先了解收費與服務，再登入管理包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1116,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.678501de0af020568447",
    "label": "海快只填來源商品與重量，不需填最後外箱。運費待倉庫打包實測報價；本人接受",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "海快只填來源商品與重量，不需填最後外箱。運費待倉庫打包實測報價；本人接受最新版本後才產生待付款，待量測不是零元。",
    "defaultBody": "海快只填來源商品與重量，不需填最後外箱。運費待倉庫打包實測報價；本人接受最新版本後才產生待付款，待量測不是零元。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1136,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cca1698ee74e0a2fa021",
    "label": "（系統自動判別偏遠地區）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "（系統自動判別偏遠地區）",
    "defaultBody": "（系統自動判別偏遠地區）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1159,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1783540449d53614fdd1",
    "label": "正在同步倉庫與費率資訊…",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在同步倉庫與費率資訊…",
    "defaultBody": "正在同步倉庫與費率資訊…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1231,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.638ebea425de38671534",
    "label": "下載 App 與服務說明",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "下載 App 與服務說明",
    "defaultBody": "下載 App 與服務說明",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1239,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.12d725698f1b478b6104",
    "label": "下載小跑豬 App，隨時掌握包裹進度",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "下載小跑豬 App，隨時掌握包裹進度",
    "defaultBody": "下載小跑豬 App，隨時掌握包裹進度",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1244,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b84154e22cc4419959ad",
    "label": "使用 App 可管理預報包裹、集運單與物流通知；網頁與 App 使用同一",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "使用 App 可管理預報包裹、集運單與物流通知；網頁與 App 使用同一個帳號管理包裹。",
    "defaultBody": "使用 App 可管理預報包裹、集運單與物流通知；網頁與 App 使用同一個帳號管理包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1245,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f29b6506f7285838c865",
    "label": "運費試算為預估，實際費用以倉庫量測與打包後核對為準。特殊派送、上樓與組裝",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "運費試算為預估，實際費用以倉庫量測與打包後核對為準。特殊派送、上樓與組裝請先聯絡客服確認。",
    "defaultBody": "運費試算為預估，實際費用以倉庫量測與打包後核對為準。特殊派送、上樓與組裝請先聯絡客服確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1251,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.42f06fc58c0cbdfcf0f4",
    "label": "兩隻老虎國際貿易有限公司",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "兩隻老虎國際貿易有限公司",
    "defaultBody": "兩隻老虎國際貿易有限公司",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Home.tsx",
        "line": 1266,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f5430ed45724e16f1ffa",
    "label": "三天暫停僅影響首頁自動顯示；此處仍可查閱有效公告，關閉不代表規則同意。",
    "group": "內容與通知",
    "audience": "client",
    "defaultTitle": "三天暫停僅影響首頁自動顯示；此處仍可查閱有效公告，關閉不代表規則同意。",
    "defaultBody": "三天暫停僅影響首頁自動顯示；此處仍可查閱有效公告，關閉不代表規則同意。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/News.tsx",
        "line": 14,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5b165312aa66e71326fa",
    "label": "小跑豬海運服務公告與消息",
    "group": "內容與通知",
    "audience": "client",
    "defaultTitle": "小跑豬海運服務公告與消息",
    "defaultBody": "小跑豬海運服務公告與消息",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/News.tsx",
        "line": 26,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.e2875b387f1cdabe10c4",
    "label": "請至 ATM 或網路銀行轉帳，完成繳費後系統將自動確認",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "請至 ATM 或網路銀行轉帳，完成繳費後系統將自動確認",
    "defaultBody": "請至 ATM 或網路銀行轉帳，完成繳費後系統將自動確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 144,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.52b38765237a9a02d585",
    "label": "豐收款（永豐銀行）ATM 繳費資訊",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "豐收款（永豐銀行）ATM 繳費資訊",
    "defaultBody": "豐收款（永豐銀行）ATM 繳費資訊",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 162,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a200085a64cc01eea5ef",
    "label": "▸ ATM 轉帳 / 網路銀行",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "▸ ATM 轉帳 / 網路銀行",
    "defaultBody": "▸ ATM 轉帳 / 網路銀行",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 201,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cd225db62703997f9d84",
    "label": "帳號：輸入上方 14 碼虛擬帳號（854 開頭）",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "帳號：輸入上方 14 碼虛擬帳號（854 開頭）",
    "defaultBody": "帳號：輸入上方 14 碼虛擬帳號（854 開頭）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 205,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cdda745b50db623e0533",
    "label": "帳號名稱：豐收款服務專戶",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "帳號名稱：豐收款服務專戶",
    "defaultBody": "帳號名稱：豐收款服務專戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 214,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d96d0f43993923e67e11",
    "label": "帳號號碼：填寫上方虛擬帳號",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "帳號號碼：填寫上方虛擬帳號",
    "defaultBody": "帳號號碼：填寫上方虛擬帳號",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 215,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5c19c98018b30e27f079",
    "label": "繳費完成後系統將自動確認並更新集運單狀態",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "繳費完成後系統將自動確認並更新集運單狀態",
    "defaultBody": "繳費完成後系統將自動確認並更新集運單狀態",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 221,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2f72f7cea53de430a40e",
    "label": "如逾期未繳費，集運單將自動取消",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "如逾期未繳費，集運單將自動取消",
    "defaultBody": "如逾期未繳費，集運單將自動取消",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 222,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc77fde1d243c6fbf09f",
    "label": "如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫",
    "defaultBody": "如有任何問題，請透過 LINE 官方帳號或客服信箱與我們聯繫",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 251,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 366,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fd45ab83cc1091076d0d",
    "label": "發票將於付款確認後自動開立，可至「我的發票」查詢",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "發票將於付款確認後自動開立，可至「我的發票」查詢",
    "defaultBody": "發票將於付款確認後自動開立，可至「我的發票」查詢",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/PaymentResult.tsx",
        "line": 325,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.73347281e0d5deb77a7c",
    "label": "本政策說明小跑豬物流如何在網站、客戶端 App 與管理端 App 蒐集、",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本政策說明小跑豬物流如何在網站、客戶端 App 與管理端 App 蒐集、使用、保護及處理您的個人資料。",
    "defaultBody": "本政策說明小跑豬物流如何在網站、客戶端 App 與管理端 App 蒐集、使用、保護及處理您的個人資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 30,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.73329e99fe1abca171c8",
    "label": "生效與最後更新日期：2026 年 8 月 17 日",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "生效與最後更新日期：2026 年 8 月 17 日",
    "defaultBody": "生效與最後更新日期：2026 年 8 月 17 日",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 30,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.34cfe6a890e5823b5e49",
    "label": "）。如您對資料處理、資料存取、更正、停止使用或刪除有疑問，請來信",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "）。如您對資料處理、資料存取、更正、停止使用或刪除有疑問，請來信",
    "defaultBody": "）。如您對資料處理、資料存取、更正、停止使用或刪除有疑問，請來信 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6de66d8bcc9a925cef1",
    "label": "我們僅在提供物流、集運、付款、發票、會員及管理作業所必要的範圍內處理資料",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我們僅在提供物流、集運、付款、發票、會員及管理作業所必要的範圍內處理資料。實際資料類別依您使用的功能、選擇的付款方式與授權內容而不同。",
    "defaultBody": "我們僅在提供物流、集運、付款、發票、會員及管理作業所必要的範圍內處理資料。實際資料類別依您使用的功能、選擇的付款方式與授權內容而不同。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dabb5d343925175bd11f",
    "label": "您可選擇是否上傳包裹、商品、付款憑證或入庫照片；若拒絕提供某些必要資料，",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您可選擇是否上傳包裹、商品、付款憑證或入庫照片；若拒絕提供某些必要資料，我們可能無法完成對應的物流、付款、發票或倉儲服務。",
    "defaultBody": "您可選擇是否上傳包裹、商品、付款憑證或入庫照片；若拒絕提供某些必要資料，我們可能無法完成對應的物流、付款、發票或倉儲服務。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcd4cf830e1384f4a0f5",
    "label": "我們不出售您的個人資料，也不將 App 資料用於跨 App 或跨網站廣告",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我們不出售您的個人資料，也不將 App 資料用於跨 App 或跨網站廣告追蹤。我們僅會在必要範圍內，向下列對象提供或由其代為處理資料：",
    "defaultBody": "我們不出售您的個人資料，也不將 App 資料用於跨 App 或跨網站廣告追蹤。我們僅會在必要範圍內，向下列對象提供或由其代為處理資料：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dd80b183764655311cf1",
    "label": "合作物流、倉儲與配送單位：用以安排倉儲、集運、報關或末端派送所需的收件及",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "合作物流、倉儲與配送單位：用以安排倉儲、集運、報關或末端派送所需的收件及貨運資料。",
    "defaultBody": "合作物流、倉儲與配送單位：用以安排倉儲、集運、報關或末端派送所需的收件及貨運資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f7db2f17b60546bcf1a4",
    "label": "您於付款流程選擇的金流服務提供者：用以建立、完成、查詢或退款交易；支付卡",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您於付款流程選擇的金流服務提供者：用以建立、完成、查詢或退款交易；支付卡完整資料由付款頁面的金流服務依其機制處理。",
    "defaultBody": "您於付款流程選擇的金流服務提供者：用以建立、完成、查詢或退款交易；支付卡完整資料由付款頁面的金流服務依其機制處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.59268c0b90a80a816821",
    "label": "電子發票服務提供者：用以開立、查詢、作廢或折讓電子發票，可能處理買受人資",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "電子發票服務提供者：用以開立、查詢、作廢或折讓電子發票，可能處理買受人資料、發票載具、Email 與交易品項。",
    "defaultBody": "電子發票服務提供者：用以開立、查詢、作廢或折讓電子發票，可能處理買受人資料、發票載具、Email 與交易品項。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0aa2267bdf2097899815",
    "label": "LINE 與 Apple：分別用於您選擇的登入／身分驗證，以及 LINE",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "LINE 與 Apple：分別用於您選擇的登入／身分驗證，以及 LINE 訊息通知。",
    "defaultBody": "LINE 與 Apple：分別用於您選擇的登入／身分驗證，以及 LINE 訊息通知。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4282ac1b781647d1f4a8",
    "label": "雲端基礎設施、資料庫、媒體儲存與 App 發行更新服務：用以安全儲存系統",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "雲端基礎設施、資料庫、媒體儲存與 App 發行更新服務：用以安全儲存系統資料、使用者主動上傳的圖片，以及提供受簽名保護的 App 更新。",
    "defaultBody": "雲端基礎設施、資料庫、媒體儲存與 App 發行更新服務：用以安全儲存系統資料、使用者主動上傳的圖片，以及提供受簽名保護的 App 更新。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.04fd1200a5f2083787ae",
    "label": "依法有權機關、法院或為保護本服務、使用者與第三人權益所必要的對象。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "依法有權機關、法院或為保護本服務、使用者與第三人權益所必要的對象。",
    "defaultBody": "依法有權機關、法院或為保護本服務、使用者與第三人權益所必要的對象。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5e39bc5da6c94a47f078",
    "label": "我們採取合理的權限控管、加密傳輸、工作階段管理與稽核措施。原生 App ",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我們採取合理的權限控管、加密傳輸、工作階段管理與稽核措施。原生 App 的更新憑證僅以雜湊方式保存，且不會將 App JWT 或 refresh token 放",
    "defaultBody": "我們採取合理的權限控管、加密傳輸、工作階段管理與稽核措施。原生 App 的更新憑證僅以雜湊方式保存，且不會將 App JWT 或 refresh token 放入 LINE／Apple 深連結。任何系統均無法保證絕對安全；如發現疑似未授權存取，請立即來信通知我們。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.86e02b92a63c5cee913e",
    "label": "網站會使用維持登入與安全所需的 Cookie、伺服器請求紀錄及網站流量分",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "網站會使用維持登入與安全所需的 Cookie、伺服器請求紀錄及網站流量分析工具。您可以透過瀏覽器管理 Cookie；停用後，登入或部分互動功能可能無法正常使用。",
    "defaultBody": "網站會使用維持登入與安全所需的 Cookie、伺服器請求紀錄及網站流量分析工具。您可以透過瀏覽器管理 Cookie；停用後，登入或部分互動功能可能無法正常使用。管理端相機僅在獲得系統授權並由使用者主動開啟掃碼或拍攝功能時使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.979620c631a547b0db0c",
    "label": "我們會於達成蒐集目的、履行契約、處理爭議、維護安全及遵守適用法令所必要的",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我們會於達成蒐集目的、履行契約、處理爭議、維護安全及遵守適用法令所必要的期間內保存資料。當您請求刪除帳號或個人資料時，若資料受未完成的物流、付款、發票、稅務、會",
    "defaultBody": "我們會於達成蒐集目的、履行契約、處理爭議、維護安全及遵守適用法令所必要的期間內保存資料。當您請求刪除帳號或個人資料時，若資料受未完成的物流、付款、發票、稅務、會計、反詐騙、爭議處理或法律義務限制，我們可能保留必要的最小範圍資料，並停止其不再必要的使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41ae8db6bed1b9de5ef5",
    "label": "您可以依法請求查詢、閱覽、製給複製本、補充或更正、停止蒐集／處理／利用，",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您可以依法請求查詢、閱覽、製給複製本、補充或更正、停止蒐集／處理／利用，以及刪除您的個人資料。請參閱",
    "defaultBody": "您可以依法請求查詢、閱覽、製給複製本、補充或更正、停止蒐集／處理／利用，以及刪除您的個人資料。請參閱 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7d3e1cb553d7c8e59c5",
    "label": "，或直接寄信至客服信箱；我們會先核驗申請人身分，以保護帳號安全。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "，或直接寄信至客服信箱；我們會先核驗申請人身分，以保護帳號安全。",
    "defaultBody": "，或直接寄信至客服信箱；我們會先核驗申請人身分，以保護帳號安全。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fc534b863b1e9582abf1",
    "label": "本服務並非特別為兒童設計。未成年人使用本服務前，請由法定代理人或監護人閱",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本服務並非特別為兒童設計。未成年人使用本服務前，請由法定代理人或監護人閱讀本政策並協助判斷是否同意提供必要資料。當服務、法令或資料處理方式有重大變動時，我們會更",
    "defaultBody": "本服務並非特別為兒童設計。未成年人使用本服務前，請由法定代理人或監護人閱讀本政策並協助判斷是否同意提供必要資料。當服務、法令或資料處理方式有重大變動時，我們會更新本頁的日期與內容，必要時亦以 App、網站或其他適當方式通知。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 38,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3eb09c1639157adc1823",
    "label": "隱私、資料權利、帳號或刪除申請請優先以 Email 聯絡，並避免在信件中",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "隱私、資料權利、帳號或刪除申請請優先以 Email 聯絡，並避免在信件中寄送密碼、完整身分證號或付款卡資料。",
    "defaultBody": "隱私、資料權利、帳號或刪除申請請優先以 Email 聯絡，並避免在信件中寄送密碼、完整身分證號或付款卡資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Privacy.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dbaf6765a9790330405e",
    "label": "即時計算海運集運費用，支援多種商品類別、偏遠地區加價、添加服務費用計算。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "即時計算海運集運費用，支援多種商品類別、偏遠地區加價、添加服務費用計算。",
    "defaultBody": "即時計算海運集運費用，支援多種商品類別、偏遠地區加價、添加服務費用計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 151,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.5c4bff5079266782104a",
    "label": "家具逐箱比較材積費與重量費；海快以最後出貨包的材積重與整包實重比較，取得",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "家具逐箱比較材積費與重量費；海快以最後出貨包的材積重與整包實重比較，取得運費預估。",
    "defaultBody": "家具逐箱比較材積費與重量費；海快以最後出貨包的材積重與整包實重比較，取得運費預估。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 175,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.19ac52b005c815492fdd",
    "label": "海快請另填打包後的外箱尺寸與含包材總重量，運費以每個打包外箱計算。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "海快請另填打包後的外箱尺寸與含包材總重量，運費以每個打包外箱計算。",
    "defaultBody": "海快請另填打包後的外箱尺寸與含包材總重量，運費以每個打包外箱計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 227,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a2df1ad9219ea969e674",
    "label": "（手動確認），參考費率 NT$",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "（手動確認），參考費率 NT$",
    "defaultBody": "（手動確認），參考費率 NT$",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 260,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ff8a7b3ff80483684725",
    "label": "此商品尺寸超長，整單將加收超長費",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此商品尺寸超長，整單將加收超長費",
    "defaultBody": "此商品尺寸超長，整單將加收超長費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 437,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8665328b13a0d1949379",
    "label": "此商品單件超重，整單將加收超重費",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此商品單件超重，整單將加收超重費",
    "defaultBody": "此商品單件超重，整單將加收超重費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 442,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.257af32a0b624d547612",
    "label": "該貨物超重(單件>=",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "該貨物超重(單件>=",
    "defaultBody": "該貨物超重(單件>=",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 457,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.156bbe2cb403e35c1beb",
    "label": "kg)，請客戶於台灣端自行安排堆高機。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "kg)，請客戶於台灣端自行安排堆高機。",
    "defaultBody": "kg)，請客戶於台灣端自行安排堆高機。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/Quote.tsx",
        "line": 457,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcc6e9a2870b5ad53a43",
    "label": "此密碼重設連結無效或已過期，請重新申請。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "此密碼重設連結無效或已過期，請重新申請。",
    "defaultBody": "此密碼重設連結無效或已過期，請重新申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ResetPassword.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.acd693e5297ed4b844a5",
    "label": "您的密碼已重設完成，3 秒後自動返回首頁...",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您的密碼已重設完成，3 秒後自動返回首頁...",
    "defaultBody": "您的密碼已重設完成，3 秒後自動返回首頁...",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/ResetPassword.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.de854e58b0736527011b",
    "label": "正在驗證您的 Email，請稍候...",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在驗證您的 Email，請稍候...",
    "defaultBody": "正在驗證您的 Email，請稍候...",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/VerifyEmail.tsx",
        "line": 63,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.99ea8a34a5fe3cd58d19",
    "label": "您的電子發票將寄送至此信箱，感謝您完成驗證。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您的電子發票將寄送至此信箱，感謝您完成驗證。",
    "defaultBody": "您的電子發票將寄送至此信箱，感謝您完成驗證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/VerifyEmail.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1b24598dd459ab9aea9d",
    "label": "您的 Email 已完成驗證，無需重複操作。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您的 Email 已完成驗證，無需重複操作。",
    "defaultBody": "您的 Email 已完成驗證，無需重複操作。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/VerifyEmail.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.21be196e5af01e0325d5",
    "label": "沒有金融管理權限；星星老闆、員工均不因此取得審核權。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沒有金融管理權限；星星老闆、員工均不因此取得審核權。",
    "defaultBody": "沒有金融管理權限；星星老闆、員工均不因此取得審核權。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1f888dd703a3de3bdf05",
    "label": "獨立帳本、人工覆核；不呼銀行 API，不把未知結果當失敗重付。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "獨立帳本、人工覆核；不呼銀行 API，不把未知結果當失敗重付。",
    "defaultBody": "獨立帳本、人工覆核；不呼銀行 API，不把未知結果當失敗重付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 27,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.274cb6420a40f23761df",
    "label": "本人身分、購買人、申請人及銀行戶名必須一致，不可人工豁免。影像只能由授權",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本人身分、購買人、申請人及銀行戶名必須一致，不可人工豁免。影像只能由授權角色在私有文件頁取得並稽核；稅務所得類別與全額計算未覆核時禁止支付。核准或匯出都不是付款",
    "defaultBody": "本人身分、購買人、申請人及銀行戶名必須一致，不可人工豁免。影像只能由授權角色在私有文件頁取得並稽核；稅務所得類別與全額計算未覆核時禁止支付。核准或匯出都不是付款結果。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17eb199811b3c052f1fd",
    "label": "私有身分／本人銀行／稅務覆核",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "私有身分／本人銀行／稅務覆核",
    "defaultBody": "私有身分／本人銀行／稅務覆核",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3536f29da43c5f5fca8b",
    "label": "案件待確認，不能視為空列表。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件待確認，不能視為空列表。",
    "defaultBody": "案件待確認，不能視為空列表。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 30,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e793e29471007410edc6",
    "label": "匯出選取案件人工對帳表（非付款檔）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "匯出選取案件人工對帳表（非付款檔）",
    "defaultBody": "匯出選取案件人工對帳表（非付款檔）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c7d6c41c8a343a4abefd",
    "label": "我已核對本人一致與稅務快照（伺服器仍再次覆核）。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "我已核對本人一致與稅務快照（伺服器仍再次覆核）。",
    "defaultBody": "我已核對本人一致與稅務快照（伺服器仍再次覆核）。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.686aa6482d8c0799255d",
    "label": "人工銀行結果證據識別（不可自行填結果或金額）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "人工銀行結果證據識別（不可自行填結果或金額）",
    "defaultBody": "人工銀行結果證據識別（不可自行填結果或金額）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6fdfa2a57600d244444",
    "label": "可信證據需綁定原案件、本人銀行、總額扣除淨額、唯一銀行識別與覆核人；UN",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "可信證據需綁定原案件、本人銀行、總額扣除淨額、唯一銀行識別與覆核人；UNKNOWN只核對原結果，不再次匯款。",
    "defaultBody": "可信證據需綁定原案件、本人銀行、總額扣除淨額、唯一銀行識別與覆核人；UNKNOWN只核對原結果，不再次匯款。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3bab13265b77d216c37b",
    "label": "依可信原銀行證據回寫結果",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "依可信原銀行證據回寫結果",
    "defaultBody": "依可信原銀行證據回寫結果",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c38feafa8b1274c82e74",
    "label": "排行榜草稿開關（不改提領政策）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "排行榜草稿開關（不改提領政策）",
    "defaultBody": "排行榜草稿開關（不改提領政策）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6c4a020728149a7ec16c",
    "label": "不補發歷史、不改原錢包；缺政策或觀察期保持拒絕／待確認。稅率由本人案件人",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "不補發歷史、不改原錢包；缺政策或觀察期保持拒絕／待確認。稅率由本人案件人工分類與證據確認，此頁不套固定法定率。",
    "defaultBody": "不補發歷史、不改原錢包；缺政策或觀察期保持拒絕／待確認。稅率由本人案件人工分類與證據確認，此頁不套固定法定率。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentRewards.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5d4a6bcbce94074aaa62",
    "label": "此帳號沒有訂閱管理權限。星星老闆資格不會授予後台權限，委派職務目前不開放",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此帳號沒有訂閱管理權限。星星老闆資格不會授予後台權限，委派職務目前不開放此頁。",
    "defaultBody": "此帳號沒有訂閱管理權限。星星老闆資格不會授予後台權限，委派職務目前不開放此頁。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3d3a9ca9d3245a866bfe",
    "label": "此帳號沒有訂閱管理權限。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此帳號沒有訂閱管理權限。",
    "defaultBody": "此帳號沒有訂閱管理權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 47,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b01b2aded3026defd6ac",
    "label": "設定資料待確認，不能以預設草稿冒充已保存設定。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定資料待確認，不能以預設草稿冒充已保存設定。",
    "defaultBody": "設定資料待確認，不能以預設草稿冒充已保存設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6ba683692d650f057f9",
    "label": "這裡不會修改開放階段開關。草稿開啟方案，不等於會員可購買；只以會員接口的",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "這裡不會修改開放階段開關。草稿開啟方案，不等於會員可購買；只以會員接口的購買能力為準。",
    "defaultBody": "這裡不會修改開放階段開關。草稿開啟方案，不等於會員可購買；只以會員接口的購買能力為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 57,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a4a90df5d567c6b148d8",
    "label": "重新讀取設定（不會保存）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "重新讀取設定（不會保存）",
    "defaultBody": "重新讀取設定（不會保存）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 61,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d0fcfdcfd96a79910152",
    "label": "銀行申請須核對本次申請的原轉帳憑證、快照應收額與銀行實際入帳；積分申請核",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "銀行申請須核對本次申請的原轉帳憑證、快照應收額與銀行實際入帳；積分申請核對真實申請事件與已鎖定點數，不需銀行憑證。一鍵通過後由伺服器同一交易核款／消耗積分並自動",
    "defaultBody": "銀行申請須核對本次申請的原轉帳憑證、快照應收額與銀行實際入帳；積分申請核對真實申請事件與已鎖定點數，不需銀行憑證。一鍵通過後由伺服器同一交易核款／消耗積分並自動開通或接續星星老闆期間；不改管理角色，不自動續扣。未知結果只查原收據，不能重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 65,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.334b82a3d09b902949bb",
    "label": "訂單資料待確認，不能視為沒有待審案件。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "訂單資料待確認，不能視為沒有待審案件。",
    "defaultBody": "訂單資料待確認，不能視為沒有待審案件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a6476d24daf50b71689c",
    "label": "此頁目前沒有符合篩選的訂單。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此頁目前沒有符合篩選的訂單。",
    "defaultBody": "此頁目前沒有符合篩選的訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b4a714beb386695bc86",
    "label": "重新讀取案件（不會核款）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "重新讀取案件（不會核款）",
    "defaultBody": "重新讀取案件（不會核款）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b46a169627ac0a309053",
    "label": "。客戶只見年費 NT$3,600／12 個臺北曆月；月、季方案只保留歷史",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "。客戶只見年費 NT$3,600／12 個臺北曆月；月、季方案只保留歷史，不作新申請。保存不會正式啟用收費。",
    "defaultBody": "。客戶只見年費 NT$3,600／12 個臺北曆月；月、季方案只保留歷史，不作新申請。保存不會正式啟用收費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ff18084941942436c7c1",
    "label": "訂閱資格總開關草稿（未通過獨立開放階段時不可開啟，只能保存關閉草稿）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "訂閱資格總開關草稿（未通過獨立開放階段時不可開啟，只能保存關閉草稿）",
    "defaultBody": "訂閱資格總開關草稿（未通過獨立開放階段時不可開啟，只能保存關閉草稿）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8fbdfc8fd3547981edbc",
    "label": "回饋比例（%，最多兩位小數）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "回饋比例（%，最多兩位小數）",
    "defaultBody": "回饋比例（%，最多兩位小數）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 97,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5096bb75694e1340903d",
    "label": "一般會員推薦可累積折運費點；只有有效星星老闆期間的新推薦回饋才可能具可提",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "一般會員推薦可累積折運費點；只有有效星星老闆期間的新推薦回饋才可能具可提現來源，其他來源永久只折抵。此頁不能改變來源分類或追溯升級歷史積分；規則變更須核對新條款",
    "defaultBody": "一般會員推薦可累積折運費點；只有有效星星老闆期間的新推薦回饋才可能具可提現來源，其他來源永久只折抵。此頁不能改變來源分類或追溯升級歷史積分；規則變更須核對新條款版本，不會改寫舊訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.df13e1079e909fc1875a",
    "label": "本人身分與銀行流程政策草稿",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本人身分與銀行流程政策草稿",
    "defaultBody": "本人身分與銀行流程政策草稿",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 100,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7e92c3b2952c5d39308b",
    "label": "規劃需本人身分及銀行驗證（並非已驗證）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "規劃需本人身分及銀行驗證（並非已驗證）",
    "defaultBody": "規劃需本人身分及銀行驗證（並非已驗證）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 101,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d3b3eb81c903a1da4a68",
    "label": "來源規則已確認，不代表獨立帳本、提領、私有身分資料、本人銀行與稅務服務已",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "來源規則已確認，不代表獨立帳本、提領、私有身分資料、本人銀行與稅務服務已串接。比例與門檻只保存規則草稿，不能假造入帳或銀行驗證成功；不以「保障」名稱取代合規確認",
    "defaultBody": "來源規則已確認，不代表獨立帳本、提領、私有身分資料、本人銀行與稅務服務已串接。比例與門檻只保存規則草稿，不能假造入帳或銀行驗證成功；不以「保障」名稱取代合規確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 102,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.654b0c868f19a84730c2",
    "label": "條款版本（變更價格或規則須換版）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "條款版本（變更價格或規則須換版）",
    "defaultBody": "條款版本（變更價格或規則須換版）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 103,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17caa8917049c31fa725",
    "label": "會員可見條款與權益（此編輯欄保留原文；名稱展示映射不會自動回寫）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "會員可見條款與權益（此編輯欄保留原文；名稱展示映射不會自動回寫）",
    "defaultBody": "會員可見條款與權益（此編輯欄保留原文；名稱展示映射不會自動回寫）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 104,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.66651c48f0a6371ed0b7",
    "label": "驗證並預覽草稿（不保存）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "驗證並預覽草稿（不保存）",
    "defaultBody": "驗證並預覽草稿（不保存）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 105,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0f555b5b439cffefc3f7",
    "label": "保存草稿，等待伺服器確認",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保存草稿，等待伺服器確認",
    "defaultBody": "保存草稿，等待伺服器確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 106,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2982ee1a28a120b1e79a",
    "label": "待保存預覽（不是保存結果）・基準版本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "待保存預覽（不是保存結果）・基準版本",
    "defaultBody": "待保存預覽（不是保存結果）・基準版本 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 108,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e113e9382f5e5e3d2c1",
    "label": "不以猜測網址或會員本機圖片替代。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "不以猜測網址或會員本機圖片替代。",
    "defaultBody": "不以猜測網址或會員本機圖片替代。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 130,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4edbfc5d518306866369",
    "label": "（圖片不代表銀行實際入帳）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "（圖片不代表銀行實際入帳）",
    "defaultBody": "（圖片不代表銀行實際入帳）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ce2400b19c7c7778c401",
    "label": "金融階段或收費開關尚未開放，不會核准星星老闆資格。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "金融階段或收費開關尚未開放，不會核准星星老闆資格。",
    "defaultBody": "金融階段或收費開關尚未開放，不會核准星星老闆資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 133,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3bf742de2f1823782f8f",
    "label": "（訂單快照，不使用目前方案價）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "（訂單快照，不使用目前方案價）",
    "defaultBody": "（訂單快照，不使用目前方案價）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ad3fafeb9ba335bacbc",
    "label": "實際入帳金額（NT$，請人工輸入）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "實際入帳金額（NT$，請人工輸入）",
    "defaultBody": "實際入帳金額（NT$，請人工輸入）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 139,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.744aaefe176f766b1ed0",
    "label": "銀行核款識別（不可重複使用）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "銀行核款識別（不可重複使用）",
    "defaultBody": "銀行核款識別（不可重複使用）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 140,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a7eee957c41035530141",
    "label": "我已從銀行紀錄獨立確認全額入帳，非僅查看圖片。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "我已從銀行紀錄獨立確認全額入帳，非僅查看圖片。",
    "defaultBody": "我已從銀行紀錄獨立確認全額入帳，非僅查看圖片。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 141,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.18bbdc11f693753cb9e6",
    "label": "退回／補件原因（會員看得懂的繁中文句）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "退回／補件原因（會員看得懂的繁中文句）",
    "defaultBody": "退回／補件原因（會員看得懂的繁中文句）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 142,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9db88f1dcd1f18d8226f",
    "label": "通過並自動開通／續年星星老闆",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "通過並自動開通／續年星星老闆",
    "defaultBody": "通過並自動開通／續年星星老闆",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminAgentSubscriptions.tsx",
        "line": 143,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.933a0c0662f407939a5d",
    "label": "管理綠界、藍新金流串接設定；付款方式開關請至系統設定管理。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理綠界、藍新金流串接設定；付款方式開關請至系統設定管理。",
    "defaultBody": "管理綠界、藍新金流串接設定；付款方式開關請至系統設定管理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bfbf189a8066676ea149",
    "label": "支付方式開關由系統設定集中管理",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "支付方式開關由系統設定集中管理",
    "defaultBody": "支付方式開關由系統設定集中管理",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 115,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.790751fc96d7ab27340a",
    "label": "本頁只保存金流商店 API 設定；付款方式總開關與現有 feature_",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本頁只保存金流商店 API 設定；付款方式總開關與現有 feature_config 鍵由系統設定頁唯一管理，避免多入口覆寫其他功能開關。",
    "defaultBody": "本頁只保存金流商店 API 設定；付款方式總開關與現有 feature_config 鍵由系統設定頁唯一管理，避免多入口覆寫其他功能開關。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 116,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.48d6a5ca35594a963a6b",
    "label": "前往系統設定管理付款方式開關",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "前往系統設定管理付款方式開關",
    "defaultBody": "前往系統設定管理付款方式開關",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 119,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9de5e398fd008a1d8229",
    "label": "設定綠界金流特店編號與金鑰",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定綠界金流特店編號與金鑰",
    "defaultBody": "設定綠界金流特店編號與金鑰",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 133,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0f3980b5a3d457698ae0",
    "label": "目前為正式環境—真實金流已啟用",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目前為正式環境—真實金流已啟用",
    "defaultBody": "目前為正式環境—真實金流已啟用",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 146,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 227,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1910,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2009,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2110,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d5f9b2b206ab4f570040",
    "label": "正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。",
    "defaultBody": "正式環境的付款會真實扣款。請確認所有金鑰均為正式帳號資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 147,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 228,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1911,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2010,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2111,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1b8cdae00dd445ac6f32",
    "label": "從「帳號管理 → API 金鑰管理」取得正式",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "從「帳號管理 → API 金鑰管理」取得正式",
    "defaultBody": "從「帳號管理 → API 金鑰管理」取得正式 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 161,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1925,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b0c4a5b5c5531d365441",
    "label": "填入下方表單，並切換環境模式為「正式環境」",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "填入下方表單，並切換環境模式為「正式環境」",
    "defaultBody": "填入下方表單，並切換環境模式為「正式環境」",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 162,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 244,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1926,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2026,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e6395c1deaf33581997e",
    "label": "點擊儲存後，以小額訂單測試跳轉至綠界付款頁面",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "點擊儲存後，以小額訂單測試跳轉至綠界付款頁面",
    "defaultBody": "點擊儲存後，以小額訂單測試跳轉至綠界付款頁面",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 163,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1927,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.59b390149d6fd4e236ae",
    "label": "藍新金流 NewebPay 設定",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "藍新金流 NewebPay 設定",
    "defaultBody": "藍新金流 NewebPay 設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 212,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b4d5bf6b7b840099ac5f",
    "label": "設定藍新金流商店代號與金鑰",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定藍新金流商店代號與金鑰",
    "defaultBody": "設定藍新金流商店代號與金鑰",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 214,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2eb0d4ab031fe7740841",
    "label": "從「商店管理 → 商店資料」取得",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "從「商店管理 → 商店資料」取得",
    "defaultBody": "從「商店管理 → 商店資料」取得 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 242,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2024,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fff512fe6b0b9c79c097",
    "label": "從「商店管理 → 商店資料 → API 串接金鑰」取得",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "從「商店管理 → 商店資料 → API 串接金鑰」取得",
    "defaultBody": "從「商店管理 → 商店資料 → API 串接金鑰」取得 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 243,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2025,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a567dae2fc6d6039a238",
    "label": "確認後端 NotifyURL 已設定為：",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確認後端 NotifyURL 已設定為：",
    "defaultBody": "確認後端 NotifyURL 已設定為：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 245,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2027,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4bd9d42a55a7f042c7f6",
    "label": "點擊儲存後，以小額訂單測試跳轉至藍新付款頁面",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "點擊儲存後，以小額訂單測試跳轉至藍新付款頁面",
    "defaultBody": "點擊儲存後，以小額訂單測試跳轉至藍新付款頁面",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminEcpaySettings.tsx",
        "line": 246,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2028,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c2d7ee93e18660231e23",
    "label": "FAQ 尚未確認，已暫停編輯；讀取失敗不視為沒有資料。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "FAQ 尚未確認，已暫停編輯；讀取失敗不視為沒有資料。",
    "defaultBody": "FAQ 尚未確認，已暫停編輯；讀取失敗不視為沒有資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminFaq.tsx",
        "line": 101,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.726e47bee23755aa3a59",
    "label": "管理用戶的傢俱代購需求，更新狀態與報價",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理用戶的傢俱代購需求，更新狀態與報價",
    "defaultBody": "管理用戶的傢俱代購需求，更新狀態與報價",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminFurniture.tsx",
        "line": 54,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3b2e7ce73048068e1ee7",
    "label": "核對獨立活動配置、SKU 映射、可信事件與人工對帳。保存活動草稿不等於開",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "核對獨立活動配置、SKU 映射、可信事件與人工對帳。保存活動草稿不等於開放金融操作。",
    "defaultBody": "核對獨立活動配置、SKU 映射、可信事件與人工對帳。保存活動草稿不等於開放金融操作。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.8acc1e3515501c23596d",
    "label": "此處保存活動獨立配置與SKU映射，不修改全商城價格、庫存或星星老闆積分。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此處保存活動獨立配置與SKU映射，不修改全商城價格、庫存或星星老闆積分。保存OPEN不等於開金融flag。批次只匯出人工對帳CSV，UNKNOWN不自動重付。私",
    "defaultBody": "此處保存活動獨立配置與SKU映射，不修改全商城價格、庫存或星星老闆積分。保存OPEN不等於開金融flag。批次只匯出人工對帳CSV，UNKNOWN不自動重付。私有文件查閱請走原授權審核服務。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87af82b9e09336932fba",
    "label": "活動persistence未確認；未知不是空資料。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "活動persistence未確認；未知不是空資料。",
    "defaultBody": "活動persistence未確認；未知不是空資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e692920ae06d6af6b03b",
    "label": "600／200／15／700／5000僅獨立預設；invite3；總量與",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "600／200／15／700／5000僅獨立預設；invite3；總量與每日配額、開始／結束／出庫／申請期限皆須配置。修改規則須更換條款版本。",
    "defaultBody": "600／200／15／700／5000僅獨立預設；invite3；總量與每日配額、開始／結束／出庫／申請期限皆須配置。修改規則須更換條款版本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.15b42932fa1648fd4d57",
    "label": "只能引用原核款／海外出庫同交易內保存的eventId，不輸入會員、金額或",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只能引用原核款／海外出庫同交易內保存的eventId，不輸入會員、金額或時間。",
    "defaultBody": "只能引用原核款／海外出庫同交易內保存的eventId，不輸入會員、金額或時間。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4fb1ffae96bf0012a5a5",
    "label": "共倉不當作同人，IP與多訊號重合只是送審；非共倉地址≥5單送審。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "共倉不當作同人，IP與多訊號重合只是送審；非共倉地址≥5單送審。",
    "defaultBody": "共倉不當作同人，IP與多訊號重合只是送審；非共倉地址≥5單送審。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ce34f1f017d7c7eb279",
    "label": "匯出選定案件人工對帳CSV",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "匯出選定案件人工對帳CSV",
    "defaultBody": "匯出選定案件人工對帳CSV",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eee25f595a801ba15ede",
    "label": "提列不是現金支出，不能拿提列與付現＋購物金硬等同。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "提列不是現金支出，不能拿提列與付現＋購物金硬等同。",
    "defaultBody": "提列不是現金支出，不能拿提列與付現＋購物金硬等同。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInviteCampaigns.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f4b0dcaa0b4c310d2c2e",
    "label": "設定光茂電子發票 API 和自動開立規則",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "設定光茂電子發票 API 和自動開立規則",
    "defaultBody": "設定光茂電子發票 API 和自動開立規則",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 153,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1aad22de57fd0ac87d28",
    "label": "設定光茂電子發票的 API 認證資訊。認證方式：表單編碼與 MD5 簽名",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "設定光茂電子發票的 API 認證資訊。認證方式：表單編碼與 MD5 簽名。",
    "defaultBody": "設定光茂電子發票的 API 認證資訊。認證方式：表單編碼與 MD5 簽名。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 185,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6a77b143743692aca9dd",
    "label": "請先填寫公司統一編號和 App Key 後再測試連線",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "請先填寫公司統一編號和 App Key 後再測試連線",
    "defaultBody": "請先填寫公司統一編號和 App Key 後再測試連線",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 254,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a0dd43c36dfa505c2f81",
    "label": "每次簽名 API 請求會以表單格式傳送：",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "每次簽名 API 請求會以表單格式傳送：",
    "defaultBody": "每次簽名 API 請求會以表單格式傳送：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 264,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7897bc75ea201275414d",
    "label": "：公司統一編號（8 碼）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "：公司統一編號（8 碼）",
    "defaultBody": "：公司統一編號（8 碼）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 267,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.73d32dfc58c8bd4b7eb4",
    "label": "：系統會以 App Key 計算",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "：系統會以 App Key 計算",
    "defaultBody": "：系統會以 App Key 計算 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 268,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.671994edc8611b8742c0",
    "label": "系統會自動同步官方時間以維持時間戳記誤差；API Base URL：",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "系統會自動同步官方時間以維持時間戳記誤差；API Base URL：",
    "defaultBody": "系統會自動同步官方時間以維持時間戳記誤差；API Base URL：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 270,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5e5b3fdd34cf02962594",
    "label": "設定哪些付款完成後自動開立電子發票。請確保 API 設定正確後再啟用。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "設定哪些付款完成後自動開立電子發票。請確保 API 設定正確後再啟用。",
    "defaultBody": "設定哪些付款完成後自動開立電子發票。請確保 API 設定正確後再啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 280,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dd329b8266a9fbc135d4",
    "label": "自動開立發票需先完成 API 設定並測試連線成功",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "自動開立發票需先完成 API 設定並測試連線成功",
    "defaultBody": "自動開立發票需先完成 API 設定並測試連線成功",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 300,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f8d4180870cfe9d28afa",
    "label": "測試環境下的發票不會實際開立，請切換至正式環境後再啟用",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "測試環境下的發票不會實際開立，請切換至正式環境後再啟用",
    "defaultBody": "測試環境下的發票不會實際開立，請切換至正式環境後再啟用",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 301,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.645b9a94d83e43a9bdb4",
    "label": "發票開立失敗時，系統將記錄錯誤，可至「發票管理」頁面手動重試",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "發票開立失敗時，系統將記錄錯誤，可至「發票管理」頁面手動重試",
    "defaultBody": "發票開立失敗時，系統將記錄錯誤，可至「發票管理」頁面手動重試",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 302,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.04cc96fe2ae34667ebe1",
    "label": "錢包付款集運單不重複開立（儲值時已開立），避免重複發票",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "錢包付款集運單不重複開立（儲值時已開立），避免重複發票",
    "defaultBody": "錢包付款集運單不重複開立（儲值時已開立），避免重複發票",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 303,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41c068c7a67f58dcbc9a",
    "label": "設定自動開立發票時的預設值，可在開立時個別覆蓋",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "設定自動開立發票時的預設值，可在開立時個別覆蓋",
    "defaultBody": "設定自動開立發票時的預設值，可在開立時個別覆蓋",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 313,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a73f24a12a00c5d04840",
    "label": "會員載具：發票存入光茂會員帳號，可在電子發票平台查詢",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "會員載具：發票存入光茂會員帳號，可在電子發票平台查詢",
    "defaultBody": "會員載具：發票存入光茂會員帳號，可在電子發票平台查詢",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 329,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ad75ff7794a98e3eed1",
    "label": "一般商品服務使用「應稅（含稅）」，稅額計算：TotalAmount - ",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "一般商品服務使用「應稅（含稅）」，稅額計算：TotalAmount - Round(TotalAmount / 1.05)",
    "defaultBody": "一般商品服務使用「應稅（含稅）」，稅額計算：TotalAmount - Round(TotalAmount / 1.05)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoiceSettings.tsx",
        "line": 345,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.be78365332b0974255fe",
    "label": "核對原票面、核款與結果；核對不代表重新開票或已配號。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對原票面、核款與結果；核對不代表重新開票或已配號。",
    "defaultBody": "核對原票面、核款與結果；核對不代表重新開票或已配號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoices.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.560000af018b8501a2fd",
    "label": "原作業結果尚未確認，保留本次表單並鎖定重送。請先核對原發票紀錄；查無不代",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原作業結果尚未確認，保留本次表單並鎖定重送。請先核對原發票紀錄；查無不代表未送出。",
    "defaultBody": "原作業結果尚未確認，保留本次表單並鎖定重送。請先核對原發票紀錄；查無不代表未送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoices.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.60e3e2bd4692d7818142",
    "label": "發票結果待核對，勿盲目重試。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "發票結果待核對，勿盲目重試。",
    "defaultBody": "發票結果待核對，勿盲目重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoices.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.472aace58ad6132c298c",
    "label": "這是既有受控入口；商城失敗案件須使用原資料核對，不可任意手填商城金額，不",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "這是既有受控入口；商城失敗案件須使用原資料核對，不可任意手填商城金額，不修改既有權限或金融守衛。",
    "defaultBody": "這是既有受控入口；商城失敗案件須使用原資料核對，不可任意手填商城金額，不修改既有權限或金融守衛。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoices.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0c61d74a6f8a51961a12",
    "label": "原品項：理貨費（不可改為商城票面）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原品項：理貨費（不可改為商城票面）",
    "defaultBody": "原品項：理貨費（不可改為商城票面）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminInvoices.tsx",
        "line": 99,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.565f35ca5a0f0050340d",
    "label": "管理 LINE 推播訊息，向綁定 LINE 的會員發送通知",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "管理 LINE 推播訊息，向綁定 LINE 的會員發送通知",
    "defaultBody": "管理 LINE 推播訊息，向綁定 LINE 的會員發送通知",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 65,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.da4a2f6ce201bf518104",
    "label": "尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。",
    "defaultBody": "尚無推播紀錄，點擊「新增推播」建立第一則推播訊息。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ccbbff3ecce65e6523f2",
    "label": "此操作無法撤銷，請確認以下資訊後再發送。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "此操作無法撤銷，請確認以下資訊後再發送。",
    "defaultBody": "此操作無法撤銷，請確認以下資訊後再發送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 175,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ed1f7f58f337b1218dff",
    "label": "目前沒有符合條件的已綁定 LINE 會員，發送後不會有人收到訊息。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "目前沒有符合條件的已綁定 LINE 會員，發送後不會有人收到訊息。",
    "defaultBody": "目前沒有符合條件的已綁定 LINE 會員，發送後不會有人收到訊息。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 205,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a978f7e5021fbfa4db23",
    "label": "建立後為草稿狀態，確認內容後再手動發送。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "建立後為草稿狀態，確認內容後再手動發送。",
    "defaultBody": "建立後為草稿狀態，確認內容後再手動發送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 246,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ea1b0257c284eb97ed7c",
    "label": "全部已綁定 LINE 會員",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "全部已綁定 LINE 會員",
    "defaultBody": "全部已綁定 LINE 會員",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineBroadcast.tsx",
        "line": 266,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d4da2df52e926977fbbc",
    "label": "設定 LINE Login 和 Messaging API 的金鑰，啟用",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能",
    "defaultBody": "設定 LINE Login 和 Messaging API 的金鑰，啟用 LINE 綁定和推播功能",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 181,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ad54769f2f17d1ef635",
    "label": "目前設定讀取未確認，暫停保存；請重新讀取後核對。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "目前設定讀取未確認，暫停保存；請重新讀取後核對。",
    "defaultBody": "目前設定讀取未確認，暫停保存；請重新讀取後核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 185,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.03e83924749141680267",
    "label": "取得以下設定值。您需要建立一個 LINE Login Channel 和",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "取得以下設定值。您需要建立一個 LINE Login Channel 和一個 Messaging API Channel。",
    "defaultBody": "取得以下設定值。您需要建立一個 LINE Login Channel 和一個 Messaging API Channel。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 209,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.203e58534f07e394a4db",
    "label": "發送一則測試訊息給指定的 LINE 用戶，確認推播格式與品牌 Logo ",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "發送一則測試訊息給指定的 LINE 用戶，確認推播格式與品牌 Logo 是否正確顯示。",
    "defaultBody": "發送一則測試訊息給指定的 LINE 用戶，確認推播格式與品牌 Logo 是否正確顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 259,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6da12fc2037626df4e0c",
    "label": "可在《會員管理》頁面查看會員的 LINE User ID，或輸入您自己的",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "可在《會員管理》頁面查看會員的 LINE User ID，或輸入您自己的 LINE User ID。",
    "defaultBody": "可在《會員管理》頁面查看會員的 LINE User ID，或輸入您自己的 LINE User ID。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 277,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dd6086af0bdf276137f0",
    "label": "用於會員綁定 LINE 帳號。在 LINE Developers Con",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "用於會員綁定 LINE 帳號。在 LINE Developers Console 建立 LINE Login Channel，取得 Channel ID 和 C",
    "defaultBody": "用於會員綁定 LINE 帳號。在 LINE Developers Console 建立 LINE Login Channel，取得 Channel ID 和 Channel Secret。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 309,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2c6c8b793b9d23463f40",
    "label": "用於推播訊息給已綁定 LINE 的會員。在 LINE Developer",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "用於推播訊息給已綁定 LINE 的會員。在 LINE Developers Console 建立 Messaging API Channel，取得 Channe",
    "defaultBody": "用於推播訊息給已綁定 LINE 的會員。在 LINE Developers Console 建立 Messaging API Channel，取得 Channel Access Token（長效）。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 313,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94319d1d3243a7d1a4bb",
    "label": "在 LINE Login Channel 的設定中，將 Callback",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "在 LINE Login Channel 的設定中，將 Callback URL 設為：",
    "defaultBody": "在 LINE Login Channel 的設定中，將 Callback URL 設為：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 317,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1425e46878acd24a85cc",
    "label": "控制哪些事件要推播 LINE 訊息。客戶通知已啟用",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "控制哪些事件要推播 LINE 訊息。客戶通知已啟用",
    "defaultBody": "控制哪些事件要推播 LINE 訊息。客戶通知已啟用 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 334,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc23923b506f46091c54",
    "label": "管理員推播會發送給所有已綁定 LINE 的管理員帳號（角色為 admin",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "管理員推播會發送給所有已綁定 LINE 的管理員帳號（角色為 admin 的會員）",
    "defaultBody": "管理員推播會發送給所有已綁定 LINE 的管理員帳號（角色為 admin 的會員）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 408,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.65365ac285c192e4c5bb",
    "label": "系統每天早上 09:00（台灣時間）自動檢查逾期未付款的集運單，並推播 ",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "系統每天早上 09:00（台灣時間）自動檢查逾期未付款的集運單，並推播 LINE 提醒給已綁定 LINE 的客戶。",
    "defaultBody": "系統每天早上 09:00（台灣時間）自動檢查逾期未付款的集運單，並推播 LINE 提醒給已綁定 LINE 的客戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 478,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6fc9d6b82358b227d64a",
    "label": "每天 09:00 自動執行，推播給逾期未付款的客戶",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "每天 09:00 自動執行，推播給逾期未付款的客戶",
    "defaultBody": "每天 09:00 自動執行，推播給逾期未付款的客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 491,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.81c81a65ca1b156ed8b3",
    "label": "集運單狀態為「待付款」超過幾天後才發送提醒",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "集運單狀態為「待付款」超過幾天後才發送提醒",
    "defaultBody": "集運單狀態為「待付款」超過幾天後才發送提醒",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 502,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a74572a8838c5c64b205",
    "label": "• 每天台灣時間 09:00 自動執行一次",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "• 每天台灣時間 09:00 自動執行一次",
    "defaultBody": "• 每天台灣時間 09:00 自動執行一次",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 518,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87f0f174c48ec53d5e87",
    "label": "• 僅推播給已綁定 LINE 帳號的客戶",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "• 僅推播給已綁定 LINE 帳號的客戶",
    "defaultBody": "• 僅推播給已綁定 LINE 帳號的客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 519,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.445caf2f65aebc3e0660",
    "label": "• 需同時啟用「推播開關」中的「逾期付款提醒」",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "• 需同時啟用「推播開關」中的「逾期付款提醒」",
    "defaultBody": "• 需同時啟用「推播開關」中的「逾期付款提醒」",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 520,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2b2c115d5774cbe882bf",
    "label": "• 推播記錄可在「推播記錄」Tab 查詢",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "• 推播記錄可在「推播記錄」Tab 查詢",
    "defaultBody": "• 推播記錄可在「推播記錄」Tab 查詢",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 521,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.03d0e4195aca12f24957",
    "label": "為避免重複建立草稿或意外發送，LINE 群發的建立、審閱、發送與紀錄查詢",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "為避免重複建立草稿或意外發送，LINE 群發的建立、審閱、發送與紀錄查詢僅在唯一入口處理。",
    "defaultBody": "為避免重複建立草稿或意外發送，LINE 群發的建立、審閱、發送與紀錄查詢僅在唯一入口處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 549,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.542cfd45c37f815f7d19",
    "label": "此頁僅保留相容導向，不會在設定頁建立或發送群發。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "此頁僅保留相容導向，不會在設定頁建立或發送群發。",
    "defaultBody": "此頁僅保留相容導向，不會在設定頁建立或發送群發。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 555,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f702f92f2c11a6ef71fe",
    "label": "設定、事件開關、排程與推播診斷仍留在本頁。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "設定、事件開關、排程與推播診斷仍留在本頁。",
    "defaultBody": "設定、事件開關、排程與推播診斷仍留在本頁。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLineSettings.tsx",
        "line": 556,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e8bd51580c3022e18f2",
    "label": "追蹤所有管理員操作記錄，方便追蹤責任歸屬",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "追蹤所有管理員操作記錄，方便追蹤責任歸屬",
    "defaultBody": "追蹤所有管理員操作記錄，方便追蹤責任歸屬",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminLogs.tsx",
        "line": 129,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0d10e8c3186ca7c159e7",
    "label": "核對銀行轉帳、客服附加費、採購訂單與分批配送進度。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "核對銀行轉帳、客服附加費、採購訂單與分批配送進度。",
    "defaultBody": "核對銀行轉帳、客服附加費、採購訂單與分批配送進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallOrders.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e03b5b3718886463b9d4",
    "label": "等待最久優先（未知時間最後）",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "等待最久優先（未知時間最後）",
    "defaultBody": "等待最久優先（未知時間最後）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallOrders.tsx",
        "line": 174,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminTransfers.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.663b085745407d868bda",
    "label": "顯示任何款項待核准的訂單，包含配送附加費；每張訂單只列一次。紅色數字為待",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "顯示任何款項待核准的訂單，包含配送附加費；每張訂單只列一次。紅色數字為待核款筆數。",
    "defaultBody": "顯示任何款項待核准的訂單，包含配送附加費；每張訂單只列一次。紅色數字為待核款筆數。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallOrders.tsx",
        "line": 182,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2d326fcfbb34ae7d64b6",
    "label": "管理商品圖片、規格、兩種配送售價與可售數量。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "管理商品圖片、規格、兩種配送售價與可售數量。",
    "defaultBody": "管理商品圖片、規格、兩種配送售價與可售數量。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallProducts.tsx",
        "line": 82,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b75e1820cc12e058b187",
    "label": "新商品先儲存取得SKU ID，再設定獨立活動與有權限的私有成本；不混入批",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "新商品先儲存取得SKU ID，再設定獨立活動與有權限的私有成本；不混入批次售價／庫存。",
    "defaultBody": "新商品先儲存取得SKU ID，再設定獨立活動與有權限的私有成本；不混入批次售價／庫存。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallProducts.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e20cd9f6b7fd7faffbe7",
    "label": "請先在倉庫管理建立並啟用倉庫，再新增或上架商品。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "請先在倉庫管理建立並啟用倉庫，再新增或上架商品。",
    "defaultBody": "請先在倉庫管理建立並啟用倉庫，再新增或上架商品。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMallProducts.tsx",
        "line": 115,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.95676f96df707be649c6",
    "label": "設定會員等級、升級門檻和等級權益",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "設定會員等級、升級門檻和等級權益",
    "defaultBody": "設定會員等級、升級門檻和等級權益",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMemberLevels.tsx",
        "line": 124,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f5c48791ecdaf83cac5c",
    "label": "最低累計消費 (NT$)",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "最低累計消費 (NT$)",
    "defaultBody": "最低累計消費 (NT$)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMemberLevels.tsx",
        "line": 265,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.74ccbb07675fa975115a",
    "label": "預設等級（新用戶自動指派）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "預設等級（新用戶自動指派）",
    "defaultBody": "預設等級（新用戶自動指派）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMemberLevels.tsx",
        "line": 320,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c593ef2d664a97a53f13",
    "label": "確定要刪除此會員等級嗎？此操作無法復原。已指派此等級的用戶將需要重新指派",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "確定要刪除此會員等級嗎？此操作無法復原。已指派此等級的用戶將需要重新指派。",
    "defaultBody": "確定要刪除此會員等級嗎？此操作無法復原。已指派此等級的用戶將需要重新指派。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminMemberLevels.tsx",
        "line": 344,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e442559aaa48ede612b9",
    "label": "用戶發布的筆記將顯示在這裡",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "用戶發布的筆記將顯示在這裡",
    "defaultBody": "用戶發布的筆記將顯示在這裡",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminNotes.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.08d2ac192345aba10399",
    "label": "確定要刪除這篇筆記嗎？此操作無法復原。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確定要刪除這篇筆記嗎？此操作無法復原。",
    "defaultBody": "確定要刪除這篇筆記嗎？此操作無法復原。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminNotes.tsx",
        "line": 176,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.0d37c3b0ef9c52c1857f",
    "label": "管理所有用戶的包裹，支援批量操作",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "管理所有用戶的包裹，支援批量操作",
    "defaultBody": "管理所有用戶的包裹，支援批量操作",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 547,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e86d7cca4521293dd30c",
    "label": "點擊可管理與查看完整分箱資訊",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "點擊可管理與查看完整分箱資訊",
    "defaultBody": "點擊可管理與查看完整分箱資訊",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 651,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.413b737cedfc110f2237",
    "label": "已完成目前物流與會員的查詢，未找到可配對預報；後端仍會再次檢查，避免重複",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "已完成目前物流與會員的查詢，未找到可配對預報；後端仍會再次檢查，避免重複新增。",
    "defaultBody": "已完成目前物流與會員的查詢，未找到可配對預報；後端仍會再次檢查，避免重複新增。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 778,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7e396e7f8d97245f4780",
    "label": "正在確認目前物流與會員的預報…",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "正在確認目前物流與會員的預報…",
    "defaultBody": "正在確認目前物流與會員的預報…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 779,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.90e6d841ac4682a8ac1d",
    "label": "使用原預報入庫會保留會員商品照片、商品連結及規格。上方是商品照片，不是入",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "使用原預報入庫會保留會員商品照片、商品連結及規格。上方是商品照片，不是入庫照片；實物入庫照片請在下方另外上傳。",
    "defaultBody": "使用原預報入庫會保留會員商品照片、商品連結及規格。上方是商品照片，不是入庫照片；實物入庫照片請在下方另外上傳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 796,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2c3d790aeda90d50c69c",
    "label": "配對入庫，保留商品照片，不另建同物流包裹。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "配對入庫，保留商品照片，不另建同物流包裹。",
    "defaultBody": "配對入庫，保留商品照片，不另建同物流包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 837,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a3df793a183b710d177",
    "label": "已選擇不使用原預報；不可另建同物流包裹。請重新查詢並核對會員與物流，或取",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "已選擇不使用原預報；不可另建同物流包裹。請重新查詢並核對會員與物流，或取消入庫。",
    "defaultBody": "已選擇不使用原預報；不可另建同物流包裹。請重新查詢並核對會員與物流，或取消入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 838,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.babdc6749c91cfa53e39",
    "label": "計價類別尚未讀取成功，請重新讀取費率設定。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "計價類別尚未讀取成功，請重新讀取費率設定。",
    "defaultBody": "計價類別尚未讀取成功，請重新讀取費率設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 902,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5c566585dad6f9c1ceff",
    "label": "採購來源包裹的商品、物流與貨態由採購／倉庫流程處理；此處僅補充照片、連結",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "採購來源包裹的商品、物流與貨態由採購／倉庫流程處理；此處僅補充照片、連結及倉庫備註。",
    "defaultBody": "採購來源包裹的商品、物流與貨態由採購／倉庫流程處理；此處僅補充照片、連結及倉庫備註。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1167,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.83e478c27cb9354a6424",
    "label": "拍照上傳包裹入庫照片，客戶可在「我的包裹」中查看",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "拍照上傳包裹入庫照片，客戶可在「我的包裹」中查看",
    "defaultBody": "拍照上傳包裹入庫照片，客戶可在「我的包裹」中查看",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1226,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a0b232d404da9d589f7",
    "label": "活動認領案件不可使用通用貨態更新。請先保存商品／照片證據，再以最新案件版",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "活動認領案件不可使用通用貨態更新。請先保存商品／照片證據，再以最新案件版本逐筆審核；待補件與待審核不可直接打包。",
    "defaultBody": "活動認領案件不可使用通用貨態更新。請先保存商品／照片證據，再以最新案件版本逐筆審核；待補件與待審核不可直接打包。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1232,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.77f7705723e52e346bb3",
    "label": "已歸戶，等待會員補件；此階段只能安全修改證據，尚不可核准貨態或再次指派會",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "已歸戶，等待會員補件；此階段只能安全修改證據，尚不可核准貨態或再次指派會員。",
    "defaultBody": "已歸戶，等待會員補件；此階段只能安全修改證據，尚不可核准貨態或再次指派會員。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1236,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d9cfcee33a050404e1bb",
    "label": "活動認領案件不會批量變更貨態，會保留選取供逐筆計費審核；其餘合法包裹照常",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "活動認領案件不會批量變更貨態，會保留選取供逐筆計費審核；其餘合法包裹照常處理。",
    "defaultBody": "活動認領案件不會批量變更貨態，會保留選取供逐筆計費審核；其餘合法包裹照常處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1286,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2521b67cbb0ec526abfd",
    "label": "。請開啟各案件完成計費審核。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "。請開啟各案件完成計費審核。",
    "defaultBody": "。請開啟各案件完成計費審核。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1287,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a811d6e838fbc7a6452",
    "label": "批次入庫會重新讀取每個 packageId 的所屬倉庫；跨倉、legac",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "批次入庫會重新讀取每個 packageId 的所屬倉庫；跨倉、legacy 混合或多倉 legacy 必須先分開處理。",
    "defaultBody": "批次入庫會重新讀取每個 packageId 的所屬倉庫；跨倉、legacy 混合或多倉 legacy 必須先分開處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1296,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bade6d11ffd14fa5b43f",
    "label": "管理員確認並指派 legacy 倉庫",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "管理員確認並指派 legacy 倉庫",
    "defaultBody": "管理員確認並指派 legacy 倉庫",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1296,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b151320a8f2b4f219423",
    "label": "此操作無法復原。已加入集運單的包裹將被跳過。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "此操作無法復原。已加入集運單的包裹將被跳過。",
    "defaultBody": "此操作無法復原。已加入集運單的包裹將被跳過。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1334,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aaa5e5d1ac4abaed62d4",
    "label": "分箱與版本資料未確認，或本次結果待核對；目前不可修改。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "分箱與版本資料未確認，或本次結果待核對；目前不可修改。",
    "defaultBody": "分箱與版本資料未確認，或本次結果待核對；目前不可修改。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1549,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4a630cf2e7efcd5305c",
    "label": "待補件／待審核：管理員可先選定分箱計價類別；包裹仍須完成補件與審核，才可",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "待補件／待審核：管理員可先選定分箱計價類別；包裹仍須完成補件與審核，才可付款或申請集運。",
    "defaultBody": "待補件／待審核：管理員可先選定分箱計價類別；包裹仍須完成補件與審核，才可付款或申請集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1550,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.72055df99c948761eaa6",
    "label": "目前帳號可處理分箱量測；調整計價類別需有包裹管理權限的人員操作。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "目前帳號可處理分箱量測；調整計價類別需有包裹管理權限的人員操作。",
    "defaultBody": "目前帳號可處理分箱量測；調整計價類別需有包裹管理權限的人員操作。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1551,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f6076eb2c594d6224228",
    "label": "費率設定尚未確認，暫不可選定新類別。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "費率設定尚未確認，暫不可選定新類別。",
    "defaultBody": "費率設定尚未確認，暫不可選定新類別。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1552,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c9fe700da4e2301534e3",
    "label": "單箱可在下方編輯類別。若全部分箱使用同一類別，可一次調整整個包裹；已核定",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "單箱可在下方編輯類別。若全部分箱使用同一類別，可一次調整整個包裹；已核定費用不會重新計算。",
    "defaultBody": "單箱可在下方編輯類別。若全部分箱使用同一類別，可一次調整整個包裹；已核定費用不會重新計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1554,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c40a8c6c7d3c61d42dc9",
    "label": "箱的類別；不改貨態、審核結果或既有費用。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "箱的類別；不改貨態、審核結果或既有費用。",
    "defaultBody": "箱的類別；不改貨態、審核結果或既有費用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1561,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1ecca010dd5df2390f1e",
    "label": "新增箱數（整數，最多剩餘",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "新增箱數（整數，最多剩餘",
    "defaultBody": "新增箱數（整數，最多剩餘 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1723,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.19493b400171eaacdb37",
    "label": "每箱重量 (kg)，不是總重量",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "每箱重量 (kg)，不是總重量",
    "defaultBody": "每箱重量 (kg)，不是總重量",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPackages.tsx",
        "line": 1744,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c2d44cd530f64f6522db",
    "label": "信用卡退款・批准與原交易查證",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "信用卡退款・批准與原交易查證",
    "defaultBody": "信用卡退款・批准與原交易查證",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1cb798a41432f5af2790",
    "label": "這裡只核定原主運費與查原退款。已開發票、已出貨、無權限或未知金融結果都會",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "這裡只核定原主運費與查原退款。已開發票、已出貨、無權限或未知金融結果都會擋住。不把按鈕或綠界動作接受當成銀行入帳。",
    "defaultBody": "這裡只核定原主運費與查原退款。已開發票、已出貨、無權限或未知金融結果都會擋住。不把按鈕或綠界動作接受當成銀行入帳。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00b27c235bc2df6eac18",
    "label": "從原訂單處理退款，系統沿用原付款、退貨與發票證據。下方付款編號工具只適用",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "從原訂單處理退款，系統沿用原付款、退貨與發票證據。下方付款編號工具只適用本頁原有的部分退款批准／未知退款查證。",
    "defaultBody": "從原訂單處理退款，系統沿用原付款、退貨與發票證據。下方付款編號工具只適用本頁原有的部分退款批准／未知退款查證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 39,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1fd83f0f88daea05da8c",
    "label": "物流退款：集運單詳情 → 取消與原款退款",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "物流退款：集運單詳情 → 取消與原款退款",
    "defaultBody": "物流退款：集運單詳情 → 取消與原款退款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1ac3cfae3c6a513492ad",
    "label": "商城退款：商城訂單詳情 → 退貨核准與原金流退款",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "商城退款：商城訂單詳情 → 退貨核准與原金流退款",
    "defaultBody": "商城退款：商城訂單詳情 → 退貨核准與原金流退款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 41,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1a21f4716386b3c4415f",
    "label": "付款管理：查原付款及物流退款",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "付款管理：查原付款及物流退款",
    "defaultBody": "付款管理：查原付款及物流退款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 42,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2c7bf49f52c95a693696",
    "label": "讀取原付款、終包與剩餘金額",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "讀取原付款、終包與剩餘金額",
    "defaultBody": "讀取原付款、終包與剩餘金額",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.70a6662eda1c6dd8c676",
    "label": "。沒有讀到不當成零或已通過。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "。沒有讀到不當成零或已通過。",
    "defaultBody": "。沒有讀到不當成零或已通過。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0f964ec52405475de614",
    "label": "批准部分退款（保存後不可修改，不執行退刷）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "批准部分退款（保存後不可修改，不執行退刷）",
    "defaultBody": "批准部分退款（保存後不可修改，不執行退刷）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 47,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.27cf7bf1cf3552256100",
    "label": "逐箱必須明確填金額；不退款的箱填 0。合計須等於主運費，不能平均猜分或跨",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "逐箱必須明確填金額；不退款的箱填 0。合計須等於主運費，不能平均猜分或跨箱超退。",
    "defaultBody": "逐箱必須明確填金額；不退款的箱填 0。合計須等於主運費，不能平均猜分或跨箱超退。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 48,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.24eee3b37b75002d200b",
    "label": "向可信商戶查原交易（不退刷、不解除鎖）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "向可信商戶查原交易（不退刷、不解除鎖）",
    "defaultBody": "向可信商戶查原交易（不退刷、不解除鎖）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 50,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.47052bd9713ed744d690",
    "label": "。精確新增原負向關帳紀錄已吻合，不代表持卡人入帳。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "。精確新增原負向關帳紀錄已吻合，不代表持卡人入帳。",
    "defaultBody": "。精確新增原負向關帳紀錄已吻合，不代表持卡人入帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1bf2ba3532c5dfe67c75",
    "label": "我已核對原查證，明確確認退刷動作接受，了解不是銀行入帳",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "我已核對原查證，明確確認退刷動作接受，了解不是銀行入帳",
    "defaultBody": "我已核對原查證，明確確認退刷動作接受，了解不是銀行入帳",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c386a4f2763dd903c9fc",
    "label": "明確確認原動作接受（同交易記帳）",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "明確確認原動作接受（同交易記帳）",
    "defaultBody": "明確確認原動作接受（同交易記帳）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.61d298784f5a865444c6",
    "label": "需要目前仍有效的完整管理員，其他職務不能批准金融退款。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "需要目前仍有效的完整管理員，其他職務不能批准金融退款。",
    "defaultBody": "需要目前仍有效的完整管理員，其他職務不能批准金融退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPaymentRefundCompletion.tsx",
        "line": 56,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0d543590d68683fbf8d",
    "label": "核對付款、轉帳憑證與原路刷退進度。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對付款、轉帳憑證與原路刷退進度。",
    "defaultBody": "核對付款、轉帳憑證與原路刷退進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPayments.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5c1b072198bd86151cb4",
    "label": "付款與退款依原交易結果確認，不能直接改成已付款或已退款。信用卡取消單請先",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "付款與退款依原交易結果確認，不能直接改成已付款或已退款。信用卡取消單請先完成取消與原票作廢，再從原單辦理刷退。",
    "defaultBody": "付款與退款依原交易結果確認，不能直接改成已付款或已退款。信用卡取消單請先完成取消與原票作廢，再從原單辦理刷退。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPayments.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ccf5bd4fd59ff41b3469",
    "label": "付款結果需核對，請查看原紀錄。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "付款結果需核對，請查看原紀錄。",
    "defaultBody": "付款結果需核對，請查看原紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPayments.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.10a95f4d208cf04115f5",
    "label": "請以管理員身分登入後操作。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "請以管理員身分登入後操作。",
    "defaultBody": "請以管理員身分登入後操作。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 67,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f6580eaf50f483d495b6",
    "label": "已保存生效時間（台灣）：",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "已保存生效時間（台灣）：",
    "defaultBody": "已保存生效時間（台灣）：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 100,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.407edd51ff56c62ecd93",
    "label": "生效時間（台灣 UTC+08:00）",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "生效時間（台灣 UTC+08:00）",
    "defaultBody": "生效時間（台灣 UTC+08:00）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 120,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c4f95aa14b2f908a09f5",
    "label": "首次生效時間已固定，僅可切換啟用狀態。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "首次生效時間已固定，僅可切換啟用狀態。",
    "defaultBody": "首次生效時間已固定，僅可切換啟用狀態。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 135,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f8e04edcb4c02df56dbf",
    "label": "註冊免費取得 5 張各 NT$100 的券，每單限用 1 張；無使用期限",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "註冊免費取得 5 張各 NT$100 的券，每單限用 1 張；無使用期限、無最低消費門檻。適用集運及商城。",
    "defaultBody": "註冊免費取得 5 張各 NT$100 的券，每單限用 1 張；無使用期限、無最低消費門檻。適用集運及商城。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 140,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e66fd599843c10f045c9",
    "label": "免費申請，不需商業會員資格或消費達標。首發固定 10,000 幣、1 期",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "免費申請，不需商業會員資格或消費達標。首發固定 10,000 幣、1 期； 作品須為至少 500 字文章或至少 180 秒影片，由管理員人工核實後發放。 支援痞",
    "defaultBody": "免費申請，不需商業會員資格或消費達標。首發固定 10,000 幣、1 期； 作品須為至少 500 字文章或至少 180 秒影片，由管理員人工核實後發放。 支援痞客邦、YouTube、TikTok、小紅書，不含 Facebook、Instagram。 開關僅控制新申請，不取消已受理申請、已核准資格或歷史獎勵；不受日常回饋及新會員免費券開關影響。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 146,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.474ddbaa8cfb6b86a8bf",
    "label": "固定規則：一般自用 0%、商業自用 0.5%；一般推薦 0.5%、高階推",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "固定規則：一般自用 0%、商業自用 0.5%；一般推薦 0.5%、高階推薦 1%。前三單上限分別為 200／300／500 幣及 400／600／1,000 幣",
    "defaultBody": "固定規則：一般自用 0%、商業自用 0.5%；一般推薦 0.5%、高階推薦 1%。前三單上限分別為 200／300／500 幣及 400／600／1,000 幣。原基本運費 3% 固定預留；取較優、不相乘。日常推薦固定 0.5%／1%，不疊乘會員推薦倍率。以上比例與上限不可調整。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 154,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ec9cc33d91cde29b0823",
    "label": "10 幣折 NT$1，僅供折抵；不與既有積分或可提款餘額合併。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "10 幣折 NT$1，僅供折抵；不與既有積分或可提款餘額合併。",
    "defaultBody": "10 幣折 NT$1，僅供折抵；不與既有積分或可提款餘額合併。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 529,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.42c8c4a2c9b8c28b81f3",
    "label": "確認本人原創作品、公開網址及文章字數或影片秒數，記錄人工核實證據後才可核",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "確認本人原創作品、公開網址及文章字數或影片秒數，記錄人工核實證據後才可核准首發 10,000 幣。申請提交本身不發幣。",
    "defaultBody": "確認本人原創作品、公開網址及文章字數或影片秒數，記錄人工核實證據後才可核准首發 10,000 幣。申請提交本身不發幣。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 560,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.647473feadf93cbdb868",
    "label": "Threads 每篇1000幣×3期、小紅書1000幣×6期。每月須重新",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "Threads 每篇1000幣×3期、小紅書1000幣×6期。每月須重新人工核實有效才發一期，不自動監測社群貼文。刪文只停後續，不追扣已發。",
    "defaultBody": "Threads 每篇1000幣×3期、小紅書1000幣×6期。每月須重新人工核實有效才發一期，不自動監測社群貼文。刪文只停後續，不追扣已發。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 561,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.24d793b2245c94a39fab",
    "label": "管理核實證據／理由（所有核實必填）",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "管理核實證據／理由（所有核實必填）",
    "defaultBody": "管理核實證據／理由（所有核實必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 569,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3b353c25eadefb57662f",
    "label": "申請資料讀取失敗，不代表沒有申請；請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "申請資料讀取失敗，不代表沒有申請；請重新讀取。",
    "defaultBody": "申請資料讀取失敗，不代表沒有申請；請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 580,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.58ff7efa5e742cb7217a",
    "label": "申請資料尚未確認，暫不可審核；請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "申請資料尚未確認，暫不可審核；請重新讀取。",
    "defaultBody": "申請資料尚未確認，暫不可審核；請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 583,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.29b888bb5a796b281c61",
    "label": "此分組及狀態目前沒有申請。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "此分組及狀態目前沒有申請。",
    "defaultBody": "此分組及狀態目前沒有申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 589,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4b1b8adede21fe70dc5",
    "label": "結果待查核，禁止自動重送",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "結果待查核，禁止自動重送",
    "defaultBody": "結果待查核，禁止自動重送",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 691,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a4e820c813b9d3944c12",
    "label": "；查無收據不等於操作失敗。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "；查無收據不等於操作失敗。",
    "defaultBody": "；查無收據不等於操作失敗。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 703,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ae5b9a7c726af4394ab0",
    "label": "已核對確認收據，解除操作鎖",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "已核對確認收據，解除操作鎖",
    "defaultBody": "已核對確認收據，解除操作鎖",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 707,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.773da0f52e2ad5fce88e",
    "label": "原操作鎖無法確認，請聯繫客服，不得重送。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "原操作鎖無法確認，請聯繫客服，不得重送。",
    "defaultBody": "原操作鎖無法確認，請聯繫客服，不得重送。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 717,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ff948f47693fb8483f35",
    "label": "兌換目錄讀取失敗，請重新讀取。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "兌換目錄讀取失敗，請重新讀取。",
    "defaultBody": "兌換目錄讀取失敗，請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 730,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aaf728bbd11226744742",
    "label": "。首次生效時間不可變更，關閉不撤銷已核准來源。活動須保留人工核實。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "。首次生效時間不可變更，關閉不撤銷已核准來源。活動須保留人工核實。",
    "defaultBody": "。首次生效時間不可變更，關閉不撤銷已核准來源。活動須保留人工核實。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 742,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6e6aac3eff817d127da6",
    "label": "進階設定 JSON（活動與兌換目錄）",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "進階設定 JSON（活動與兌換目錄）",
    "defaultBody": "進階設定 JSON（活動與兌換目錄）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 763,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94bd12fdb30408c22493",
    "label": "暱稱、許願與延倉兌換尚未開放。原免費客服不收幣。券與商業優惠只取較優，不",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "暱稱、許願與延倉兌換尚未開放。原免費客服不收幣。券與商業優惠只取較優，不重複疊加。",
    "defaultBody": "暱稱、許願與延倉兌換尚未開放。原免費客服不收幣。券與商業優惠只取較優，不重複疊加。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 808,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c089120de9f11ad4749d",
    "label": "以下設定可獨立保存，不需填寫 JSON；每次使用最新版本，保留其他設定。",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "以下設定可獨立保存，不需填寫 JSON；每次使用最新版本，保留其他設定。未配置的方案預設關閉。小豬幣基本功能控制原活動、兌換與推薦；新會員免費券、日常回饋及推廣",
    "defaultBody": "以下設定可獨立保存，不需填寫 JSON；每次使用最新版本，保留其他設定。未配置的方案預設關閉。小豬幣基本功能控制原活動、兌換與推薦；新會員免費券、日常回饋及推廣大使申請獨立啟用，不受此開關影響。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPiggyCoins.tsx",
        "line": 814,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e59ed2372499b5ff24e4",
    "label": "僅真管理員可讀私有文件；員工、星星老闆及擁有人 email 不授予此權限",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅真管理員可讀私有文件；員工、星星老闆及擁有人 email 不授予此權限。",
    "defaultBody": "僅真管理員可讀私有文件；員工、星星老闆及擁有人 email 不授予此權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.258ab4e6cd32df1da52f",
    "label": "只讀授權本次申請的影像，稽核每次存取；不公開、不快取、不匯出個資。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只讀授權本次申請的影像，稽核每次存取；不公開、不快取、不匯出個資。",
    "defaultBody": "只讀授權本次申請的影像，稽核每次存取；不公開、不快取、不匯出個資。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 19,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.b198b3a89141de14bc5d",
    "label": "影像不等於身分通過。本次申請由公司人工核對三份證明文件，第三方簽章來源為",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "影像不等於身分通過。本次申請由公司人工核對三份證明文件，第三方簽章來源為選配，不是必備；公司人工紀錄不是政府或銀行驗真。購買人／申請人／核實本人／銀行戶名須一致",
    "defaultBody": "影像不等於身分通過。本次申請由公司人工核對三份證明文件，第三方簽章來源為選配，不是必備；公司人工紀錄不是政府或銀行驗真。購買人／申請人／核實本人／銀行戶名須一致，mismatch 不提供人工豁免。公司人工模式仍須正式批准、加密與私有儲存。依本人已同意的告知版本核對保存期限；期限到期就停止文件讀取並交由清理流程處理，確認刪除完成前不宣稱已刪除。未確認政策或逾期案件不可核准。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06880e7d249b55b6e34a",
    "label": "案件資料待確認，不是假空列表。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件資料待確認，不是假空列表。",
    "defaultBody": "案件資料待確認，不是假空列表。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.893ed4b43b949066d0a3",
    "label": "稽核讀取此案件最新私有資料",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "稽核讀取此案件最新私有資料",
    "defaultBody": "稽核讀取此案件最新私有資料",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f55cc2f3954924b1d6a4",
    "label": "選配：核對已設定的可信原購買來源（不採表單身分）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "選配：核對已設定的可信原購買來源（不採表單身分）",
    "defaultBody": "選配：核對已設定的可信原購買來源（不採表單身分）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5996e18feec12fb4c4c0",
    "label": "原人工來源待確認；只查原識別，不重新記錄、不先核准。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原人工來源待確認；只查原識別，不重新記錄、不先核准。",
    "defaultBody": "原人工來源待確認；只查原識別，不重新記錄、不先核准。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b4d08c97c45e2895feb",
    "label": "查原人工來源收據（不重送）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "查原人工來源收據（不重送）",
    "defaultBody": "查原人工來源收據（不重送）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e76cbb8f548891ed6cd7",
    "label": "原人工來源紀錄無法讀取，禁止新操作；請由授權人員核對原收據。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原人工來源紀錄無法讀取，禁止新操作；請由授權人員核對原收據。",
    "defaultBody": "原人工來源紀錄無法讀取，禁止新操作；請由授權人員核對原收據。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4804a4728a6071983be9",
    "label": "本次申請保存期限已到或待確認，不可核准；請以原因退回並重新收件。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本次申請保存期限已到或待確認，不可核准；請以原因退回並重新收件。",
    "defaultBody": "本次申請保存期限已到或待確認，不可核准；請以原因退回並重新收件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.308cff648b3fda7e25bb",
    "label": "本視窗成功讀取本次申請的文件：",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本視窗成功讀取本次申請的文件：",
    "defaultBody": "本視窗成功讀取本次申請的文件：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b34a9dc8e64845be4c93",
    "label": "／3。讀取成功仍須人工看清內容，不會自動核准。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "／3。讀取成功仍須人工看清內容，不會自動核准。",
    "defaultBody": "／3。讀取成功仍須人工看清內容，不會自動核准。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.93d701427825b3ce1dd7",
    "label": "已看清三張本次申請的文件，核對申請人、購買人、本人與銀行戶名一致",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "已看清三張本次申請的文件，核對申請人、購買人、本人與銀行戶名一致",
    "defaultBody": "已看清三張本次申請的文件，核對申請人、購買人、本人與銀行戶名一致",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e79a54d3fc900f2192f",
    "label": "保存公司人工本人／三證核實來源（不自動核准）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保存公司人工本人／三證核實來源（不自動核准）",
    "defaultBody": "保存公司人工本人／三證核實來源（不自動核准）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6c32c680b053a89c12ae",
    "label": "不是銀行付款 API，不虛構銀行執行格式。稅務分類、明確稅率（可未指定但",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "不是銀行付款 API，不虛構銀行執行格式。稅務分類、明確稅率（可未指定但須完整計算證據）、總額扣除淨額須精確覆核；未知不是零。結果 UNKNOWN 不能重付。",
    "defaultBody": "不是銀行付款 API，不虛構銀行執行格式。稅務分類、明確稅率（可未指定但須完整計算證據）、總額扣除淨額須精確覆核；未知不是零。結果 UNKNOWN 不能重付。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ad56efee84aaa4cdeac1",
    "label": "我已核對可信人工證據與總額／扣除／淨額",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "我已核對可信人工證據與總額／扣除／淨額",
    "defaultBody": "我已核對可信人工證據與總額／扣除／淨額",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.34b30f8bbc93f233efdd",
    "label": "保存原銀行結果證據（不付款）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保存原銀行結果證據（不付款）",
    "defaultBody": "保存原銀行結果證據（不付款）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminPrivateVerification.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8101ad4684bc4f3ea93b",
    "label": "列出所有客戶填寫了商品連結的包裹，共",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "列出所有客戶填寫了商品連結的包裹，共",
    "defaultBody": "列出所有客戶填寫了商品連結的包裹，共 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminProductLinks.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.76913faa4c0adf424a1b",
    "label": "管理貨物品類、海運運費費率、計費常數和偏遠地區派送費",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理貨物品類、海運運費費率、計費常數和偏遠地區派送費",
    "defaultBody": "管理貨物品類、海運運費費率、計費常數和偏遠地區派送費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 586,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.59df91d43ce51bf51471",
    "label": "管理貨物品類，每個品類分別設定「公斤重」和「材積重」費率，計費時取兩者較",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理貨物品類，每個品類分別設定「公斤重」和「材積重」費率，計費時取兩者較高者",
    "defaultBody": "管理貨物品類，每個品類分別設定「公斤重」和「材積重」費率，計費時取兩者較高者",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 596,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.34fd67be7e5905de04f6",
    "label": "點擊「新增品類」開始建立貨物品類",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "點擊「新增品類」開始建立貨物品類",
    "defaultBody": "點擊「新增品類」開始建立貨物品類",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 613,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06c58eae0ac0a95d865a",
    "label": "海快使用 max(最後外箱材積重，整包總實重) × 此品類現有公斤單價；",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "海快使用 max(最後外箱材積重，整包總實重) × 此品類現有公斤單價；上方材費欄位僅保留原設定，不參與海快計價。",
    "defaultBody": "海快使用 max(最後外箱材積重，整包總實重) × 此品類現有公斤單價；上方材費欄位僅保留原設定，不參與海快計價。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 671,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.14ef40913de744cbdf5a",
    "label": "家具計費方式：每件商品分別計算「總重量 × 公斤單價」和「總材積 × 材",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "家具計費方式：每件商品分別計算「總重量 × 公斤單價」和「總材積 × 材積單價」，取兩者較高者為該件運費。只有在編輯品類中明確選擇海快模式，才採最後出貨包的海快",
    "defaultBody": "家具計費方式：每件商品分別計算「總重量 × 公斤單價」和「總材積 × 材積單價」，取兩者較高者為該件運費。只有在編輯品類中明確選擇海快模式，才採最後出貨包的海快規則；不依名稱或 ID 猜測。品類順序即為前台顯示順序。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 695,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bbcd631a37afa8817fb6",
    "label": "單筆低消、超長費、超重費和材積換算常數",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "單筆低消、超長費、超重費和材積換算常數",
    "defaultBody": "單筆低消、超長費、超重費和材積換算常數",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 706,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1e5ed2f3fe21b7251e1b",
    "label": "（整筆訂單的最低運費金額）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "（整筆訂單的最低運費金額）",
    "defaultBody": "（整筆訂單的最低運費金額）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 719,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.45269fb98afad2f999ca",
    "label": "當整筆訂單的基本運費加總低於此金額時，以此金額計費",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "當整筆訂單的基本運費加總低於此金額時，以此金額計費",
    "defaultBody": "當整筆訂單的基本運費加總低於此金額時，以此金額計費",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 731,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6d0a98dd427a52c37a5f",
    "label": "（整筆訂單僅收最高級距一次）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "（整筆訂單僅收最高級距一次）",
    "defaultBody": "（整筆訂單僅收最高級距一次）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 743,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d45ff86454891c1dd58f",
    "label": "；若命中多個級距，系統自動採用最高金額。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "；若命中多個級距，系統自動採用最高金額。",
    "defaultBody": "；若命中多個級距，系統自動採用最高金額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 771,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a61dd6e3c2449b2ab436",
    "label": "最高級距後每增加 (cm)",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "最高級距後每增加 (cm)",
    "defaultBody": "最高級距後每增加 (cm)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 774,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.db0d84fd9ace1c06eba4",
    "label": "每級距增加金額 (TWD)",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "每級距增加金額 (TWD)",
    "defaultBody": "每級距增加金額 (TWD)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 778,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ae58345bde5ad558f473",
    "label": "單件重量大於或等於此值即為超重件，整筆訂單僅收一次",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "單件重量大於或等於此值即為超重件，整筆訂單僅收一次",
    "defaultBody": "單件重量大於或等於此值即為超重件，整筆訂單僅收一次",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 803,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.765adfb7a39c6aec8178",
    "label": "依已確認全區郵碼或詳細地址規則收取額外派送費用（每立方米起價）；不從群組",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "依已確認全區郵碼或詳細地址規則收取額外派送費用（每立方米起價）；不從群組標籤推算涵蓋範圍。",
    "defaultBody": "依已確認全區郵碼或詳細地址規則收取額外派送費用（每立方米起價）；不從群組標籤推算涵蓋範圍。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 860,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.43760f90ef3c3e4d4549",
    "label": "正在載入完整地區設定，載入成功前不能編輯或保存。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "正在載入完整地區設定，載入成功前不能編輯或保存。",
    "defaultBody": "正在載入完整地區設定，載入成功前不能編輯或保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 876,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aca9c6a47046c03419e0",
    "label": "偏遠地區設定載入失敗，禁止保存；不會使用預設值覆蓋已儲存設定。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "偏遠地區設定載入失敗，禁止保存；不會使用預設值覆蓋已儲存設定。",
    "defaultBody": "偏遠地區設定載入失敗，禁止保存；不會使用預設值覆蓋已儲存設定。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 879,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.24525962f751b711a607",
    "label": "請重新載入。尚未儲存的草稿不會自動覆蓋。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "請重新載入。尚未儲存的草稿不會自動覆蓋。",
    "defaultBody": "請重新載入。尚未儲存的草稿不會自動覆蓋。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 881,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.891cc6825a4c52548451",
    "label": "伺服器尚未支援詳細地址規則；規則表單已停用，包含規則的設定禁止儲存。請待",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "伺服器尚未支援詳細地址規則；規則表單已停用，包含規則的設定禁止儲存。請待相容程式上線後重新載入，不會假儲存成功。",
    "defaultBody": "伺服器尚未支援詳細地址規則；規則表單已停用，包含規則的設定禁止儲存。請待相容程式上線後重新載入，不會假儲存成功。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 884,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.014f8787d6f0a90bec02",
    "label": "；同價群組仍保留各自 ID、名稱、地名和郵碼。新增／編輯後需按「儲存地區",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "；同價群組仍保留各自 ID、名稱、地名和郵碼。新增／編輯後需按「儲存地區」才會生效。",
    "defaultBody": "；同價群組仍保留各自 ID、名稱、地名和郵碼。新增／編輯後需按「儲存地區」才會生效。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 885,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.51b1598127f0a999d329",
    "label": "地區編輯視窗尚未套用，請先更新或取消，再儲存地區。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "地區編輯視窗尚未套用，請先更新或取消，再儲存地區。",
    "defaultBody": "地區編輯視窗尚未套用，請先更新或取消，再儲存地區。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 886,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c1c95ace5371d527b43f",
    "label": "設定警告／待營運確認（保留現有費率與範圍）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定警告／待營運確認（保留現有費率與範圍）",
    "defaultBody": "設定警告／待營運確認（保留現有費率與範圍）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 889,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0cc4e6181baaec3dcc77",
    "label": "包含載入時既有警告及草稿驗證。草稿尚未生效；已儲存設定的警告會在保存成功",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "包含載入時既有警告及草稿驗證。草稿尚未生效；已儲存設定的警告會在保存成功或重新載入後更新。",
    "defaultBody": "包含載入時既有警告及草稿驗證。草稿尚未生效；已儲存設定的警告會在保存成功或重新載入後更新。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 890,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0605a12f6c14ff7a9240",
    "label": "草稿已保留。若版本已變更，請重新載入並核對差異，不要直接覆寫他人的設定。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "草稿已保留。若版本已變更，請重新載入並核對差異，不要直接覆寫他人的設定。",
    "defaultBody": "草稿已保留。若版本已變更，請重新載入並核對差異，不要直接覆寫他人的設定。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 899,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.566fc21edd79b075347e",
    "label": "空全區郵碼收費群組可保留並儲存：有完整詳細規則時僅比對該細範圍，沒有規則",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "空全區郵碼收費群組可保留並儲存：有完整詳細規則時僅比對該細範圍，沒有規則時僅供手動選擇／人工確認，不是一般地區。多義地名、香山／300、陽明山、梨山、宜蘭其他地",
    "defaultBody": "空全區郵碼收費群組可保留並儲存：有完整詳細規則時僅比對該細範圍，沒有規則時僅供手動選擇／人工確認，不是一般地區。多義地名、香山／300、陽明山、梨山、宜蘭其他地區與全縣例外，請先確認範圍；系統不會推測或自動補郵碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 901,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6133476976e7d352b368",
    "label": "沒有全區郵碼涵蓋：僅依完整詳細規則判別，其他範圍仍須手動選擇／人工確認；",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沒有全區郵碼涵蓋：僅依完整詳細規則判別，其他範圍仍須手動選擇／人工確認；不會把細規則郵碼當成全區收費。",
    "defaultBody": "沒有全區郵碼涵蓋：僅依完整詳細規則判別，其他範圍仍須手動選擇／人工確認；不會把細規則郵碼當成全區收費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 923,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a978a70513b8baf41c3",
    "label": "地址判別測試（已儲存設定）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "地址判別測試（已儲存設定）",
    "defaultBody": "地址判別測試（已儲存設定）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 953,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e1e1224617a5d584c06e",
    "label": "此測試只讀伺服器目前已儲存設定，不套用本頁尚未儲存的草稿。需先儲存地區，",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此測試只讀伺服器目前已儲存設定，不套用本頁尚未儲存的草稿。需先儲存地區，才可驗證變更；未知或待確認結果不能視為免收派送費。",
    "defaultBody": "此測試只讀伺服器目前已儲存設定，不套用本頁尚未儲存的草稿。需先儲存地區，才可驗證變更；未知或待確認結果不能視為免收派送費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 955,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3ec62f013a9539babaa6",
    "label": "目前有未儲存草稿，以下結果仍是已儲存設定。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目前有未儲存草稿，以下結果仍是已儲存設定。",
    "defaultBody": "目前有未儲存草稿，以下結果仍是已儲存設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 956,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94f484019bd2d7b5e2de",
    "label": "需要人工確認，不能判為一般地區或免收派送費。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "需要人工確認，不能判為一般地區或免收派送費。",
    "defaultBody": "需要人工確認，不能判為一般地區或免收派送費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 984,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a59065a513405b7b2702",
    "label": "原家具模式費率計算說明（海快依上方獨立規則）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原家具模式費率計算說明（海快依上方獨立規則）",
    "defaultBody": "原家具模式費率計算說明（海快依上方獨立規則）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1007,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a566d6cbf501464e3ec2",
    "label": "1. 每件商品分別計算「重量費 = 總重(kg) × 公斤單價」和「材積",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "1. 每件商品分別計算「重量費 = 總重(kg) × 公斤單價」和「材積費 = 總材積(材) × 材積單價」，取兩者較高者。",
    "defaultBody": "1. 每件商品分別計算「重量費 = 總重(kg) × 公斤單價」和「材積費 = 總材積(材) × 材積單價」，取兩者較高者。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1009,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b839e690067d7acacacd",
    "label": "2. 整筆訂單所有商品運費加總後，若低於單筆低消 NT$",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "2. 整筆訂單所有商品運費加總後，若低於單筆低消 NT$",
    "defaultBody": "2. 整筆訂單所有商品運費加總後，若低於單筆低消 NT$",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1010,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c53add74bcf1ce004a1e",
    "label": "3. 超長費：訂單最長單一邊依設定級距採 ≥ 判定；命中多個級距時採最高",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "3. 超長費：訂單最長單一邊依設定級距採 ≥ 判定；命中多個級距時採最高金額，整筆訂單僅收一次。",
    "defaultBody": "3. 超長費：訂單最長單一邊依設定級距採 ≥ 判定；命中多個級距時採最高金額，整筆訂單僅收一次。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1011,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1a4dd0f9fab6ce13788d",
    "label": "4. 超重費：訂單中任一商品單件重量 ≥",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "4. 超重費：訂單中任一商品單件重量 ≥",
    "defaultBody": "4. 超重費：訂單中任一商品單件重量 ≥ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1012,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7881045bdc1ef3ed6b6f",
    "label": "kg，整筆訂單加收 NT$",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "kg，整筆訂單加收 NT$",
    "defaultBody": "kg，整筆訂單加收 NT$",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1012,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ca82d10daba2e816e2a4",
    "label": "5. 偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)，",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "5. 偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)，另外加計。",
    "defaultBody": "5. 偏遠地區派送費 = 總材積(CBM) × 地區費率(TWD/方)，另外加計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1013,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.30d98919a070c1e8e8c9",
    "label": "計價模式（須明確選擇海快）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "計價模式（須明確選擇海快）",
    "defaultBody": "計價模式（須明確選擇海快）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1048,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d9882dbfbcdbd95a3193",
    "label": "沿用原家具（未指定模式）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沿用原家具（未指定模式）",
    "defaultBody": "沿用原家具（未指定模式）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1054,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.824f726c67dec5e33e92",
    "label": "變更模式不更動此品類單價、材費、名稱或家具常數。更新品類後仍需按「儲存費",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "變更模式不更動此品類單價、材費、名稱或家具常數。更新品類後仍需按「儲存費率」。",
    "defaultBody": "變更模式不更動此品類單價、材費、名稱或家具常數。更新品類後仍需按「儲存費率」。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1058,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0b586c4986f1a3a4aa0d",
    "label": "未覆寫欄位沿用已載入的共用海快設定；只改此品類規則，不修改家具。若此處已",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "未覆寫欄位沿用已載入的共用海快設定；只改此品類規則，不修改家具。若此處已有覆寫，保存共用規則不會自動蓋掉它。",
    "defaultBody": "未覆寫欄位沿用已載入的共用海快設定；只改此品類規則，不修改家具。若此處已有覆寫，保存共用規則不會自動蓋掉它。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1062,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.35d6c33dbe843981dab6",
    "label": "確認套用此品類五項海快草稿",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確認套用此品類五項海快草稿",
    "defaultBody": "確認套用此品類五項海快草稿",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1070,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6c11fa522895785ffd9b",
    "label": "(在客戶端收費標準顯示)",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "(在客戶端收費標準顯示)",
    "defaultBody": "(在客戶端收費標準顯示)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1116,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.35799c3ad92f84cf0fac",
    "label": "刪除後需點擊「儲存費率」才會生效。如果有客戶的訂單使用了此品類，歷史紀錄",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "刪除後需點擊「儲存費率」才會生效。如果有客戶的訂單使用了此品類，歷史紀錄不會受到影響。",
    "defaultBody": "刪除後需點擊「儲存費率」才會生效。如果有客戶的訂單使用了此品類，歷史紀錄不會受到影響。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1181,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.46baf889a2e10d845984",
    "label": "將取代本頁偏遠設定草稿，不會立即修改正式資料。必須含目前expected",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "將取代本頁偏遠設定草稿，不會立即修改正式資料。必須含目前expectedRevision、完整zones與規則確認欄位；核對全部群組後再按「儲存地區」。不會更改",
    "defaultBody": "將取代本頁偏遠設定草稿，不會立即修改正式資料。必須含目前expectedRevision、完整zones與規則確認欄位；核對全部群組後再按「儲存地區」。不會更改貨物品類或其他費率。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1194,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4175807a5a040f81da8",
    "label": "派送費起價（TWD/方）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "派送費起價（TWD/方）",
    "defaultBody": "派送費起價（TWD/方）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1232,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c1dd8ea7d3d2ef01a83f",
    "label": "全區郵遞區號（整個行政區涵蓋）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "全區郵遞區號（整個行政區涵蓋）",
    "defaultBody": "全區郵遞區號（整個行政區涵蓋）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1241,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9c7395662d4181b91ac8",
    "label": "輸入已確認的有效 3 碼郵遞區號，用逗號、空格或換行分隔。格式錯誤、組內",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "輸入已確認的有效 3 碼郵遞區號，用逗號、空格或換行分隔。格式錯誤、組內或跨組重複都不能保存，不會自動移除錯字。",
    "defaultBody": "輸入已確認的有效 3 碼郵遞區號，用逗號、空格或換行分隔。格式錯誤、組內或跨組重複都不能保存，不會自動移除錯字。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1242,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b3c663c52c0f5e9bf9a2",
    "label": "局部里／道路／地標的郵碼請只填下方詳細規則，不能加入此全區欄位；同郵碼的",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "局部里／道路／地標的郵碼請只填下方詳細規則，不能加入此全區欄位；同郵碼的其他地址不會因此收取此群組費率。",
    "defaultBody": "局部里／道路／地標的郵碼請只填下方詳細規則，不能加入此全區欄位；同郵碼的其他地址不會因此收取此群組費率。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1243,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d0ffc3335ebe9d58f96f",
    "label": "筆郵碼；更新時會驗證格式、有效郵碼及重複情形。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "筆郵碼；更新時會驗證格式、有效郵碼及重複情形。",
    "defaultBody": "筆郵碼；更新時會驗證格式、有效郵碼及重複情形。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1254,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a39d29706425e14f074",
    "label": "可保留空全區郵碼並儲存此收費群組；僅依完整詳細規則判別，其餘範圍須手動選",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "可保留空全區郵碼並儲存此收費群組；僅依完整詳細規則判別，其餘範圍須手動選擇／人工確認，不是一般地區。不會從下方地名或細規則自動補全區郵碼。",
    "defaultBody": "可保留空全區郵碼並儲存此收費群組；僅依完整詳細規則判別，其餘範圍須手動選擇／人工確認，不是一般地區。不會從下方地名或細規則自動補全區郵碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1257,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c4fc50393723b8a84f1f",
    "label": "包含地區名稱（保留逐項手動選擇地名）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "包含地區名稱（保留逐項手動選擇地名）",
    "defaultBody": "包含地區名稱（保留逐項手動選擇地名）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1260,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.873bca9e844206a1a95e",
    "label": "多個地區請用逗號、頓號或換行分隔。群組名稱只作標籤，不會取代這些地名或拆",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "多個地區請用逗號、頓號或換行分隔。群組名稱只作標籤，不會取代這些地名或拆斜線推算郵碼。",
    "defaultBody": "多個地區請用逗號、頓號或換行分隔。群組名稱只作標籤，不會取代這些地名或拆斜線推算郵碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1261,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4b5fe5b8cee7bcb6834f",
    "label": "規則郵碼只限制此條詳細地址，絕不加入全區郵碼涵蓋。不同細規則可共用三碼郵",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "規則郵碼只限制此條詳細地址，絕不加入全區郵碼涵蓋。不同細規則可共用三碼郵碼；相同細度不同費率的重疊命中需客服確認。",
    "defaultBody": "規則郵碼只限制此條詳細地址，絕不加入全區郵碼涵蓋。不同細規則可共用三碼郵碼；相同細度不同費率的重疊命中需客服確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1308,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.797fb10ac427614233cd",
    "label": "請填已核對的縣市與行政區。比對詞是里名、路名、地名字面詞，不是正規表示式",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "請填已核對的縣市與行政區。比對詞是里名、路名、地名字面詞，不是正規表示式；不編造未確認路段或六碼門牌。邊界未決請勾選需客服確認並註明來源。",
    "defaultBody": "請填已核對的縣市與行政區。比對詞是里名、路名、地名字面詞，不是正規表示式；不編造未確認路段或六碼門牌。邊界未決請勾選需客服確認並註明來源。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1309,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bea44f24cadc18167468",
    "label": "伺服器尚未支援詳細地址規則，表單已停用；請待相容程式上線後重新載入。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "伺服器尚未支援詳細地址規則，表單已停用；請待相容程式上線後重新載入。",
    "defaultBody": "伺服器尚未支援詳細地址規則，表單已停用；請待相容程式上線後重新載入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1310,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.79b43d8fbc5cbe9809c7",
    "label": "尚無詳細規則。局部地名請新增規則，不要將整個行政區郵碼加入全區欄位。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "尚無詳細規則。局部地名請新增規則，不要將整個行政區郵碼加入全區欄位。",
    "defaultBody": "尚無詳細規則。局部地名請新增規則，不要將整個行政區郵碼加入全區欄位。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1311,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.698ac8f4bd717cac63c2",
    "label": "全設定唯一；既有 ID 請勿任意更換。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "全設定唯一；既有 ID 請勿任意更換。",
    "defaultBody": "全設定唯一；既有 ID 請勿任意更換。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1325,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8835ff4b74dac1014a85",
    "label": "用逗號、空格分隔；不自動從縣市／行政區或比對詞補郵碼。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "用逗號、空格分隔；不自動從縣市／行政區或比對詞補郵碼。",
    "defaultBody": "用逗號、空格分隔；不自動從縣市／行政區或比對詞補郵碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1355,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c7e0ac34dbb2f4593d21",
    "label": "需客服確認（邊界／價格未決，不能當有效免收選擇）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "需客服確認（邊界／價格未決，不能當有效免收選擇）",
    "defaultBody": "需客服確認（邊界／價格未決，不能當有效免收選擇）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRates.tsx",
        "line": 1364,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7cb928a391d9db9c5716",
    "label": "管理用戶推薦獎勵和查看介紹人網絡",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "管理用戶推薦獎勵和查看介紹人網絡",
    "defaultBody": "管理用戶推薦獎勵和查看介紹人網絡",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminReferrals.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7b53b7a0cce281c25b8",
    "label": "當有用戶使用推薦碼加入後，介紹關係將顯示於此",
    "group": "小豬幣與推廣",
    "audience": "admin",
    "defaultTitle": "當有用戶使用推薦碼加入後，介紹關係將顯示於此",
    "defaultBody": "當有用戶使用推薦碼加入後，介紹關係將顯示於此",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminReferrals.tsx",
        "line": 165,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0b252ddaf10b636affe5",
    "label": "建立管理員角色並分配功能模組存取權限",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "建立管理員角色並分配功能模組存取權限",
    "defaultBody": "建立管理員角色並分配功能模組存取權限",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 134,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.950ff4e588f7e2f4af15",
    "label": "倉庫員工模板僅完整系統管理員可建立。新模板只包含到貨入庫、倉庫查件，不含",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "倉庫員工模板僅完整系統管理員可建立。新模板只包含到貨入庫、倉庫查件，不含全站包裹管理；倉庫範圍需另行明確設定或透過新增員工指定。同名角色已存在時沿用原設定，不變",
    "defaultBody": "倉庫員工模板僅完整系統管理員可建立。新模板只包含到貨入庫、倉庫查件，不含全站包裹管理；倉庫範圍需另行明確設定或透過新增員工指定。同名角色已存在時沿用原設定，不變更權限、倉庫範圍或啟停狀態。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 155,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.db46648d6d18f0374a45",
    "label": "本頁維護角色能做的工作與指定倉庫；人員一律從用戶管理選取後，在「角色權限",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本頁維護角色能做的工作與指定倉庫；人員一律從用戶管理選取後，在「角色權限」分頁指派。此處不另設第二套指派表單。",
    "defaultBody": "本頁維護角色能做的工作與指定倉庫；人員一律從用戶管理選取後，在「角色權限」分頁指派。此處不另設第二套指派表單。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 160,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a5da2c2e2437e4c4290f",
    "label": "逐倉授權，不提供所有倉庫或萬用範圍。功能權限全選不會選取或清除倉庫範圍。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "逐倉授權，不提供所有倉庫或萬用範圍。功能權限全選不會選取或清除倉庫範圍。",
    "defaultBody": "逐倉授權，不提供所有倉庫或萬用範圍。功能權限全選不會選取或清除倉庫範圍。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 290,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.36600818247f56dd6525",
    "label": "商城貨態需另選「商城訂單管理」；後續入庫／集運作業仍需「掃碼入庫」或「集",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "商城貨態需另選「商城訂單管理」；後續入庫／集運作業仍需「掃碼入庫」或「集運單管理」。範圍選擇不會自動增加功能權限。停用倉庫不可新授權，原有範圍可保留或移除。",
    "defaultBody": "商城貨態需另選「商城訂單管理」；後續入庫／集運作業仍需「掃碼入庫」或「集運單管理」。範圍選擇不會自動增加功能權限。停用倉庫不可新授權，原有範圍可保留或移除。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 291,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.759f8c4914abd8c6e239",
    "label": "— 倉庫不存在或範圍無效，請移除後儲存",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "— 倉庫不存在或範圍無效，請移除後儲存",
    "defaultBody": "— 倉庫不存在或範圍無效，請移除後儲存",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 307,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.25ea515ba57d5495fb0c",
    "label": "未授予任何指定倉庫作業範圍。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "未授予任何指定倉庫作業範圍。",
    "defaultBody": "未授予任何指定倉庫作業範圍。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 311,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.578b802f08c957c54867",
    "label": "確定要刪除此角色嗎？已指派此角色的管理員將失去對應權限。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確定要刪除此角色嗎？已指派此角色的管理員將失去對應權限。",
    "defaultBody": "確定要刪除此角色嗎？已指派此角色的管理員將失去對應權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminRoles.tsx",
        "line": 330,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.909321e8d7d85f333669",
    "label": "管理集運附加服務項目（如加固包裝、拍照驗貨等）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理集運附加服務項目（如加固包裝、拍照驗貨等）",
    "defaultBody": "管理集運附加服務項目（如加固包裝、拍照驗貨等）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminServiceItems.tsx",
        "line": 42,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.76040bac0e96c0334df1",
    "label": "若某項附加服務的費用需由客戶現場直接支付給司機或師傅（非由本司收取），請",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "若某項附加服務的費用需由客戶現場直接支付給司機或師傅（非由本司收取），請在「客戶提示備註」欄位填寫說明，系統會在客戶選擇該服務時以橙色警示框顯示。",
    "defaultBody": "若某項附加服務的費用需由客戶現場直接支付給司機或師傅（非由本司收取），請在「客戶提示備註」欄位填寫說明，系統會在客戶選擇該服務時以橙色警示框顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminServiceItems.tsx",
        "line": 54,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8e86d9528795935fa13b",
    "label": "尚無服務項目，點擊「新增服務」建立第一個服務項目。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "尚無服務項目，點擊「新增服務」建立第一個服務項目。",
    "defaultBody": "尚無服務項目，點擊「新增服務」建立第一個服務項目。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminServiceItems.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ea295d04b1b877964974",
    "label": "填寫後，客戶在集運精靈選擇此服務時會看到橙色警示提示。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "填寫後，客戶在集運精靈選擇此服務時會看到橙色警示提示。",
    "defaultBody": "填寫後，客戶在集運精靈選擇此服務時會看到橙色警示提示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminServiceItems.tsx",
        "line": 173,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e1a2ce496f9937d30b40",
    "label": "管理系統各項配置參數，所有設定修改後即時生效",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理系統各項配置參數，所有設定修改後即時生效",
    "defaultBody": "管理系統各項配置參數，所有設定修改後即時生效",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 279,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fb16e94769aa1c2bca0b",
    "label": "設定公司名稱、聯絡方式和社群連結，這些資訊會顯示在網站各處",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定公司名稱、聯絡方式和社群連結，這些資訊會顯示在網站各處",
    "defaultBody": "設定公司名稱、聯絡方式和社群連結，這些資訊會顯示在網站各處",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 308,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.655e6434725a16108f16",
    "label": "LINE 推播「查看詳情」連結的基底網址，請填入您的正式網域（例如 ht",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "LINE 推播「查看詳情」連結的基底網址，請填入您的正式網域（例如 https://run-piggy.com）",
    "defaultBody": "LINE 推播「查看詳情」連結的基底網址，請填入您的正式網域（例如 https://run-piggy.com）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 341,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eee7bd09d83ff6a5f294",
    "label": "會員寄送包裹的收件地址，顯示在首頁和會員面板中",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "會員寄送包裹的收件地址，顯示在首頁和會員面板中",
    "defaultBody": "會員寄送包裹的收件地址，顯示在首頁和會員面板中",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 373,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bdae062c07be62e97a63",
    "label": "修改倉庫地址後，首頁和會員面板中的倉庫資訊會即時更新。請確保地址正確，以",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "修改倉庫地址後，首頁和會員面板中的倉庫資訊會即時更新。請確保地址正確，以免會員寄錯地址。",
    "defaultBody": "修改倉庫地址後，首頁和會員面板中的倉庫資訊會即時更新。請確保地址正確，以免會員寄錯地址。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 392,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3836e9c93fc7cdea0321",
    "label": "會員使用銀行轉帳付款時顯示的收款帳戶資訊",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "會員使用銀行轉帳付款時顯示的收款帳戶資訊",
    "defaultBody": "會員使用銀行轉帳付款時顯示的收款帳戶資訊",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 408,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5b3219ba0f448aef3ebe",
    "label": "在首頁頂部顯示重要公告訊息，適合通知運費調整、休假公告等",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "在首頁頂部顯示重要公告訊息，適合通知運費調整、休假公告等",
    "defaultBody": "在首頁頂部顯示重要公告訊息，適合通知運費調整、休假公告等",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 444,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.74b55ace71748759fdd2",
    "label": "目前已讀取公告（草稿保留在上方）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目前已讀取公告（草稿保留在上方）",
    "defaultBody": "目前已讀取公告（草稿保留在上方）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 453,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a3b92859570417ddaa70",
    "label": "控制傢俱代購相關功能的顯示與隱藏，關閉後客戶端和公開頁面將完全隱藏傢俱代",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "控制傢俱代購相關功能的顯示與隱藏，關閉後客戶端和公開頁面將完全隱藏傢俱代採入口",
    "defaultBody": "控制傢俱代購相關功能的顯示與隱藏，關閉後客戶端和公開頁面將完全隱藏傢俱代採入口",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 475,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8272db57e97b216e3ce2",
    "label": "關閉後，公開導航列、客戶端側邊欄和 Dashboard 快捷入口將隱藏「",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，公開導航列、客戶端側邊欄和 Dashboard 快捷入口將隱藏「傢俱代採」選項，直接訪問頁面將被重導向",
    "defaultBody": "關閉後，公開導航列、客戶端側邊欄和 Dashboard 快捷入口將隱藏「傢俱代採」選項，直接訪問頁面將被重導向",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 481,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41a4f9cc7869b1d59dbf",
    "label": "傢俱代購功能已關閉。公開導航列、客戶端側邊欄和 Dashboard 快捷",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "傢俱代購功能已關閉。公開導航列、客戶端側邊欄和 Dashboard 快捷入口將不顯示傢俱代採選項。管理端傢俱訂單管理仍可正常使用。",
    "defaultBody": "傢俱代購功能已關閉。公開導航列、客戶端側邊欄和 Dashboard 快捷入口將不顯示傢俱代採選項。管理端傢俱訂單管理仍可正常使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 491,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ad6d0b7ba23eddd115c6",
    "label": "設定傢俱代購服務的匯率、服務費率等計算參數",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定傢俱代購服務的匯率、服務費率等計算參數",
    "defaultBody": "設定傢俱代購服務的匯率、服務費率等計算參數",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 505,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e9e086e4d3ae106dcef2",
    "label": "用於將人民幣商品價格換算為台幣",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "用於將人民幣商品價格換算為台幣",
    "defaultBody": "用於將人民幣商品價格換算為台幣",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 509,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.be0be74a9b908631357b",
    "label": "代購總費用 = 商品價格(RMB) × 匯率 + MAX(商品價格(TW",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "代購總費用 = 商品價格(RMB) × 匯率 + MAX(商品價格(TWD) × 服務費率, 最低服務費)",
    "defaultBody": "代購總費用 = 商品價格(RMB) × 匯率 + MAX(商品價格(TWD) × 服務費率, 最低服務費)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 524,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d3e1f798801d256d1b55",
    "label": "星星老闆預設關閉。獨立前置審核與資料準備完成後，本人管理員明確開啟主開關",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "星星老闆預設關閉。獨立前置審核與資料準備完成後，本人管理員明確開啟主開關並儲存，同次開啟原積分使用；子入口仍可單獨限制。",
    "defaultBody": "星星老闆預設關閉。獨立前置審核與資料準備完成後，本人管理員明確開啟主開關並儲存，同次開啟原積分使用；子入口仍可單獨限制。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 539,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4fb6f273558f82bc6cdb",
    "label": "主開關預設關閉、points 未啟用；只有本人管理員明確 false→t",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "主開關預設關閉、points 未啟用；只有本人管理員明確 false→true 的本次保存會開啟 pointsEnabled。此處不修改金融／schema／bu",
    "defaultBody": "主開關預設關閉、points 未啟用；只有本人管理員明確 false→true 的本次保存會開啟 pointsEnabled。此處不修改金融／schema／business／provider 核准、transferEnabled、錢包或 member_config.enableReferral。原積分開關目前關閉時，續年積分與運費折抵仍不可用；運費另需原轉帳開關及每點 NT$1、20% 上限政策。新推薦回饋比例請至 ",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 543,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.72840dc38a7248c00212",
    "label": "星星老闆回饋管理的直推回饋比例設定（commissionBps）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "星星老闆回饋管理的直推回饋比例設定（commissionBps）",
    "defaultBody": "星星老闆回饋管理的直推回饋比例設定（commissionBps）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 543,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f5924f6ae8a83b133f2a",
    "label": "調整；新政策／觀察期未確認時仍拒絕／等待。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "調整；新政策／觀察期未確認時仍拒絕／等待。",
    "defaultBody": "調整；新政策／觀察期未確認時仍拒絕／等待。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 543,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.07fc873d99e499f3b28f",
    "label": "保障草案、版本核准及文件對帳頁僅供管理端核對，不提供會員入口。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保障草案、版本核准及文件對帳頁僅供管理端核對，不提供會員入口。",
    "defaultBody": "保障草案、版本核准及文件對帳頁僅供管理端核對，不提供會員入口。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 544,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8916ddd9a8c9f67cde8a",
    "label": "控制錢包相關功能的顯示與隱藏，關閉後客戶端將看不到錢包、儲值、積分等功能",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "控制錢包相關功能的顯示與隱藏，關閉後客戶端將看不到錢包、儲值、積分等功能",
    "defaultBody": "控制錢包相關功能的顯示與隱藏，關閉後客戶端將看不到錢包、儲值、積分等功能",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 552,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dcdc72d3f05dec978ceb",
    "label": "關閉後，客戶端側邊欄將隱藏「錢包」選項，集運單付款也不會顯示「錢包扣款」",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，客戶端側邊欄將隱藏「錢包」選項，集運單付款也不會顯示「錢包扣款」選項",
    "defaultBody": "關閉後，客戶端側邊欄將隱藏「錢包」選項，集運單付款也不會顯示「錢包扣款」選項",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 558,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.64803b49863c26dcda17",
    "label": "錢包功能已關閉。客戶端將無法看到錢包餘額、儲值功能和積分資訊。集運單付款",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "錢包功能已關閉。客戶端將無法看到錢包餘額、儲值功能和積分資訊。集運單付款將只顯示銀行轉帳和綠界支付選項。",
    "defaultBody": "錢包功能已關閉。客戶端將無法看到錢包餘額、儲值功能和積分資訊。集運單付款將只顯示銀行轉帳和綠界支付選項。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 568,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.11b6e03bc4485c96364c",
    "label": "信用卡與虛擬帳號必須同時開啟此總開關及各金流開關才會對會員顯示；預設關閉",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "信用卡與虛擬帳號必須同時開啟此總開關及各金流開關才會對會員顯示；預設關閉，避免未完成服務出現在網站、iOS 或 Android。",
    "defaultBody": "信用卡與虛擬帳號必須同時開啟此總開關及各金流開關才會對會員顯示；預設關閉，避免未完成服務出現在網站、iOS 或 Android。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 582,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.55e8fa247b33a459db47",
    "label": "啟用線上信用卡與虛擬帳號付款",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "啟用線上信用卡與虛擬帳號付款",
    "defaultBody": "啟用線上信用卡與虛擬帳號付款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 587,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d05ff55246e3b9796359",
    "label": "關閉時會員端只保留銀行轉帳；即使舊版 App 或網頁直接呼叫金流 API",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉時會員端只保留銀行轉帳；即使舊版 App 或網頁直接呼叫金流 API，伺服器也會拒絕。",
    "defaultBody": "關閉時會員端只保留銀行轉帳；即使舊版 App 或網頁直接呼叫金流 API，伺服器也會拒絕。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 588,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a1baf5cfe4fb26d237c0",
    "label": "線上付款總開關已關閉。會員端不會顯示信用卡、ATM 虛擬帳號或超商代碼付",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "線上付款總開關已關閉。會員端不會顯示信用卡、ATM 虛擬帳號或超商代碼付款；既有交易紀錄與管理端對帳不受影響。",
    "defaultBody": "線上付款總開關已關閉。會員端不會顯示信用卡、ATM 虛擬帳號或超商代碼付款；既有交易紀錄與管理端對帳不受影響。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 598,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5ef0af7af090624f0b1d",
    "label": "控制會員端的我的筆記與社群入口。關閉後，網站、iOS 與 Android",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "控制會員端的我的筆記與社群入口。關閉後，網站、iOS 與 Android 會員端都會隱藏入口並由伺服器拒絕讀寫。",
    "defaultBody": "控制會員端的我的筆記與社群入口。關閉後，網站、iOS 與 Android 會員端都會隱藏入口並由伺服器拒絕讀寫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 612,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bac6845eb8dd59922cf2",
    "label": "關閉後會員不能瀏覽、發布、留言、按讚或操作社群內容；管理端仍可維護既有內",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後會員不能瀏覽、發布、留言、按讚或操作社群內容；管理端仍可維護既有內容與內容安全。",
    "defaultBody": "關閉後會員不能瀏覽、發布、留言、按讚或操作社群內容；管理端仍可維護既有內容與內容安全。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 618,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.59cb688b94e959a99942",
    "label": "筆記與社群已關閉。會員端入口、直接頁面與 API 皆會停止使用；管理端內",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "筆記與社群已關閉。會員端入口、直接頁面與 API 皆會停止使用；管理端內容審核不受影響。",
    "defaultBody": "筆記與社群已關閉。會員端入口、直接頁面與 API 皆會停止使用；管理端內容審核不受影響。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 628,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d16c792c7ca7b2c5de21",
    "label": "一鍵開啟或關閉所有綠界相關功能，包含信用卡、ATM、超商付款選項及金流設",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "一鍵開啟或關閉所有綠界相關功能，包含信用卡、ATM、超商付款選項及金流設定頁面",
    "defaultBody": "一鍵開啟或關閉所有綠界相關功能，包含信用卡、ATM、超商付款選項及金流設定頁面",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 642,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.97aadcd17045543d3d90",
    "label": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有綠界付款選項，管理端側欄也將",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有綠界付款選項，管理端側欄也將隱藏「金流設定」項目",
    "defaultBody": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有綠界付款選項，管理端側欄也將隱藏「金流設定」項目",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 648,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3a07ecf7b5798265345b",
    "label": "綠界支付已關閉。客戶端集運單和錢包儲值頁面將不顯示綠界付款選項，管理端側",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "綠界支付已關閉。客戶端集運單和錢包儲值頁面將不顯示綠界付款選項，管理端側欄也將隱藏「金流設定」項目。即使客戶端嘗試呼叫綠界 API，後端也會拒絕處理。",
    "defaultBody": "綠界支付已關閉。客戶端集運單和錢包儲值頁面將不顯示綠界付款選項，管理端側欄也將隱藏「金流設定」項目。即使客戶端嘗試呼叫綠界 API，後端也會拒絕處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 658,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eff3f40f9c4669b561b7",
    "label": "設定使用綠界支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定使用綠界支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "defaultBody": "設定使用綠界支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 672,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a729b556820250d86ad6",
    "label": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,00",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 3% = NT$30，客戶實際付款 NT$1,030。",
    "defaultBody": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 3% = NT$30，客戶實際付款 NT$1,030。",
    "mode": "linked",
    "ownerPath": "/admin/settings#features",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 694,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.728c7c9e3a8edda652f3",
    "label": "此費率適用於：集運單綠界支付、錢包儲值綠界支付。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此費率適用於：集運單綠界支付、錢包儲值綠界支付。",
    "defaultBody": "此費率適用於：集運單綠界支付、錢包儲值綠界支付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 695,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.daa58a0a5c146fccfbf0",
    "label": "一鍵開啟或關閉藍新金流付款選項，包含信用卡、ATM 轉帳、超商代碼",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "一鍵開啟或關閉藍新金流付款選項，包含信用卡、ATM 轉帳、超商代碼",
    "defaultBody": "一鍵開啟或關閉藍新金流付款選項，包含信用卡、ATM 轉帳、超商代碼",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 710,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c8b3dfe755810653be02",
    "label": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有藍新付款選項",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有藍新付款選項",
    "defaultBody": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有藍新付款選項",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 716,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4c7fe266f4c9120e061f",
    "label": "藍新金流已關閉。客戶端集運單和錢包儲值頁面將不顯示藍新付款選項。即使客戶",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "藍新金流已關閉。客戶端集運單和錢包儲值頁面將不顯示藍新付款選項。即使客戶端嘗試呼叫藍新 API，後端也會拒絕處理。",
    "defaultBody": "藍新金流已關閉。客戶端集運單和錢包儲值頁面將不顯示藍新付款選項。即使客戶端嘗試呼叫藍新 API，後端也會拒絕處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 726,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5957243aee010791cd90",
    "label": "設定使用藍新支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定使用藍新支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "defaultBody": "設定使用藍新支付時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 741,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2f654fcd1bbfc0ea10fc",
    "label": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,00",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 2% = NT$20，客戶實際付款 NT$1,020。",
    "defaultBody": "手續費 = 原始金額 × 手續費率，四捨五入至整數。例如：NT$1,000 × 2% = NT$20，客戶實際付款 NT$1,020。",
    "mode": "linked",
    "ownerPath": "/admin/settings#features",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 763,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 832,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.969edae8b51c8f1c0cf5",
    "label": "此費率適用於：集運單藍新支付、錢包儲值藍新支付。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此費率適用於：集運單藍新支付、錢包儲值藍新支付。",
    "defaultBody": "此費率適用於：集運單藍新支付、錢包儲值藍新支付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 764,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.018750497543fdfeaa70",
    "label": "一鍵開啟或關閉永豐銀行豐收款付款選項，包含信用卡、帳號轉帳",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "一鍵開啟或關閉永豐銀行豐收款付款選項，包含信用卡、帳號轉帳",
    "defaultBody": "一鍵開啟或關閉永豐銀行豐收款付款選項，包含信用卡、帳號轉帳",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 779,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f6dd0b1b867c99341620",
    "label": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有豐收款付款選項",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有豐收款付款選項",
    "defaultBody": "關閉後，客戶端集運單和錢包儲值頁面將隱藏所有豐收款付款選項",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 785,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2ba08b4dfefe6d28475f",
    "label": "豐收款已關閉。客戶端集運單和錢包儲值頁面將不顯示豐收款付款選項。即使客戶",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "豐收款已關閉。客戶端集運單和錢包儲值頁面將不顯示豐收款付款選項。即使客戶端嘗試呼叫豐收款 API，後端也會拒絕處理。",
    "defaultBody": "豐收款已關閉。客戶端集運單和錢包儲值頁面將不顯示豐收款付款選項。即使客戶端嘗試呼叫豐收款 API，後端也會拒絕處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 795,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b4bcc7df34f808eea779",
    "label": "設定使用豐收款時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定使用豐收款時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "defaultBody": "設定使用豐收款時加收的手續費率，此費率會在付款頁面明確告知客戶",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 810,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f21dff3c150af140e308",
    "label": "此費率適用於：集運單豐收款支付、錢包儲值豐收款支付。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此費率適用於：集運單豐收款支付、錢包儲值豐收款支付。",
    "defaultBody": "此費率適用於：集運單豐收款支付、錢包儲值豐收款支付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 833,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e2f9e348a29b2a21b678",
    "label": "控制銀行轉帳付款選項的顯示，關閉後客戶無法選擇手動上傳轉帳憑證",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "控制銀行轉帳付款選項的顯示，關閉後客戶無法選擇手動上傳轉帳憑證",
    "defaultBody": "控制銀行轉帳付款選項的顯示，關閉後客戶無法選擇手動上傳轉帳憑證",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 848,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c3988464b4fc1dabb86b",
    "label": "關閉後，客戶端集運單和錢包儲值頁面將隱藏銀行轉帳選項",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉後，客戶端集運單和錢包儲值頁面將隱藏銀行轉帳選項",
    "defaultBody": "關閉後，客戶端集運單和錢包儲值頁面將隱藏銀行轉帳選項",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 854,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.da1c8cc00c4c23043dd5",
    "label": "銀行轉帳已關閉。客戶端將不顯示銀行轉帳付款選項。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "銀行轉帳已關閉。客戶端將不顯示銀行轉帳付款選項。",
    "defaultBody": "銀行轉帳已關閉。客戶端將不顯示銀行轉帳付款選項。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 864,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cf8592cb44052717581d",
    "label": "設定一般推薦分享、真服務完成回饋平額與個人月總上限；星星老闆回饋比例另由",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定一般推薦分享、真服務完成回饋平額與個人月總上限；星星老闆回饋比例另由專屬規則管理",
    "defaultBody": "設定一般推薦分享、真服務完成回饋平額與個人月總上限；星星老闆回饋比例另由專屬規則管理",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 882,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bc50294bd4595a384afb",
    "label": "啟用一般推薦碼分享與綁定",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "啟用一般推薦碼分享與綁定",
    "defaultBody": "啟用一般推薦碼分享與綁定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 908,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ffee7eb8e0557e834c41",
    "label": "member_config.enableReferral 只有布林 tr",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "member_config.enableReferral 只有布林 true 允許一般分享／綁碼。普通新回饋還須 pointsEnabled、既有金融／sche",
    "defaultBody": "member_config.enableReferral 只有布林 true 允許一般分享／綁碼。普通新回饋還須 pointsEnabled、既有金融／schema 核准、新欄位及統一政策起點；正式金融開關仍關閉。關閉不清除原綁定與積分，也不阻擋既受理來源維護；可與星星分享並存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 909,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e78ae379e31d206dbf08",
    "label": "註冊不贈點，不補發歷史。一般會員推薦回饋僅限原綁定時符合資格的新客；可信",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "註冊不贈點，不補發歷史。一般會員推薦回饋僅限原綁定時符合資格的新客；可信主運費核款確認後先預留積分，集運服務確認完成後才入帳；任何完成前成功退款（含部分退款）取",
    "defaultBody": "註冊不贈點，不補發歷史。一般會員推薦回饋僅限原綁定時符合資格的新客；可信主運費核款確認後先預留積分，集運服務確認完成後才入帳；任何完成前成功退款（含部分退款）取消該單預留。普通／歷史積分僅折運費，不付年費或提現。原資格合格星星同單優先只走 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 912,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8c0617fa1a1aa3535b56",
    "label": "星星老闆直推比例（commissionBps）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "星星老闆直推比例（commissionBps）",
    "defaultBody": "星星老闆直推比例（commissionBps）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 912,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d21b47ae2f1d5a15d3e3",
    "label": "，即使 B 為 0 也不另送普通平額。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "，即使 B 為 0 也不另送普通平額。",
    "defaultBody": "，即使 B 為 0 也不另送普通平額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 912,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7e22c78dd0641dffbb05",
    "label": "member_config.referrerPoints；舊發點已停用，",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "member_config.referrerPoints；舊發點已停用，不參與新星星老闆回饋",
    "defaultBody": "member_config.referrerPoints；舊發點已停用，不參與新星星老闆回饋",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 914,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.1c9e525ea17c5acdb11c",
    "label": "member_config.refereePoints；舊發點已停用，不",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "member_config.refereePoints；舊發點已停用，不承諾新用戶贈點",
    "defaultBody": "member_config.refereePoints；舊發點已停用，不承諾新用戶贈點",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 917,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.aa32b70302891e7adb8c",
    "label": "member_config.pointsPerShipment；核款並真",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "member_config.pointsPerShipment；核款並真完成才入點，整數平額，0／未設定不發，無 100／50 預設",
    "defaultBody": "member_config.pointsPerShipment；核款並真完成才入點，整數平額，0／未設定不發，無 100／50 預設",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 920,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.5dd8ca0a4c3357c5333b",
    "label": "maxMonthlyReferralPoints；Asia/Taipei",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "maxMonthlyReferralPoints；Asia/Taipei 各新客合計，pending＋credited 占額，expired 釋放；0／缺值不限",
    "defaultBody": "maxMonthlyReferralPoints；Asia/Taipei 各新客合計，pending＋credited 占額，expired 釋放；0／缺值不限，正小數 floor0 是零上限",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 923,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.e97131dc30081587c41f",
    "label": "member_config.monthlyMaxPoints；舊writ",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "member_config.monthlyMaxPoints；舊writer已停止，0／未設定不會啟用發點，不參與新回饋",
    "defaultBody": "member_config.monthlyMaxPoints；舊writer已停止，0／未設定不會啟用發點，不參與新回饋",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 926,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.23a4f79bdff90ea9e8f7",
    "label": "上述欄位全都保存在 member_config。reward_confi",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "上述欄位全都保存在 member_config。reward_config 的 points_to_cash_rate、max_redeem_percent 是",
    "defaultBody": "上述欄位全都保存在 member_config。reward_config 的 points_to_cash_rate、max_redeem_percent 是另一套積分折抵設定，此開關不會啟用、修改它們或現金錢包。兩個每月欄位不會自動同步或遷移；修改的積分欄位只接受非負整數。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 930,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.07eb644557e8535b0e0a",
    "label": "SMTP 郵件伺服器設定",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "SMTP 郵件伺服器設定",
    "defaultBody": "SMTP 郵件伺服器設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1032,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b9f6f5157662f32e53c6",
    "label": "設定 SMTP 伺服器後，系統可寄送 Email 驗證信、發票通知等。支",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定 SMTP 伺服器後，系統可寄送 Email 驗證信、發票通知等。支援 Gmail SMTP、Outlook、自架 SMTP 等。",
    "defaultBody": "設定 SMTP 伺服器後，系統可寄送 Email 驗證信、發票通知等。支援 Gmail SMTP、Outlook、自架 SMTP 等。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1035,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ddab7c6a6a374efa5bad",
    "label": "SMTP 登入使用的郵件地址",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "SMTP 登入使用的郵件地址",
    "defaultBody": "SMTP 登入使用的郵件地址",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1055,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.e62a6ea2a0027eb5ea5a",
    "label": "Gmail 請使用《應用程式密碼》，非登入密碼",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "Gmail 請使用《應用程式密碼》，非登入密碼",
    "defaultBody": "Gmail 請使用《應用程式密碼》，非登入密碼",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1063,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.4b21ce924763c19c287f",
    "label": "顧客收到郵件時看到的發件地址",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "顧客收到郵件時看到的發件地址",
    "defaultBody": "顧客收到郵件時看到的發件地址",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1071,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.2b6013ef7ee7a6140f40",
    "label": "顧客收到郵件時看到的發件人名稱",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "顧客收到郵件時看到的發件人名稱",
    "defaultBody": "顧客收到郵件時看到的發件人名稱",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1079,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.049423dd50990cb6248f",
    "label": "啟用 SSL/TLS（連接埠 465 時選擇）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "啟用 SSL/TLS（連接埠 465 時選擇）",
    "defaultBody": "啟用 SSL/TLS（連接埠 465 時選擇）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1093,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aee5e0a121df32986566",
    "label": "登入 Google 帳號，前往《帳戶設定》 → 《安全性》",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "登入 Google 帳號，前往《帳戶設定》 → 《安全性》",
    "defaultBody": "登入 Google 帳號，前往《帳戶設定》 → 《安全性》",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1129,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.641a562367c54b01eee2",
    "label": "前往《應用程式密碼》，產生一組密碼",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "前往《應用程式密碼》，產生一組密碼",
    "defaultBody": "前往《應用程式密碼》，產生一組密碼",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bba579f759adcbf7c00e",
    "label": "將應用程式密碼填入上方《登入密碼》欄位",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "將應用程式密碼填入上方《登入密碼》欄位",
    "defaultBody": "將應用程式密碼填入上方《登入密碼》欄位",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1132,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1763fa9985ad59e74d9c",
    "label": "未設定 SMTP 時的行為",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "未設定 SMTP 時的行為",
    "defaultBody": "未設定 SMTP 時的行為",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.42dba74398b9628f80ce",
    "label": "若 SMTP 未設定，系統將不寄送 Email 驗證信，但不影響其他功能",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "若 SMTP 未設定，系統將不寄送 Email 驗證信，但不影響其他功能。客戶仍可正常使用系統，僅 Email 驗證狀態會顯示「未驗證」。",
    "defaultBody": "若 SMTP 未設定，系統將不寄送 Email 驗證信，但不影響其他功能。客戶仍可正常使用系統，僅 Email 驗證狀態會顯示「未驗證」。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1138,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6cb9dea4a073c1e134a7",
    "label": "客戶建立集運單前必須閱讀並同意的免責聲明。修改後即時生效，客戶下次建立集",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "客戶建立集運單前必須閱讀並同意的免責聲明。修改後即時生效，客戶下次建立集運單時將看到最新版本。",
    "defaultBody": "客戶建立集運單前必須閱讀並同意的免責聲明。修改後即時生效，客戶下次建立集運單時將看到最新版本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1228,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.601e0c5a52d74713ecd6",
    "label": "• 客戶每次建立集運單時，系統會顯示最新版本的免責聲明，客戶必須勾選同意",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "• 客戶每次建立集運單時，系統會顯示最新版本的免責聲明，客戶必須勾選同意後才能繼續。",
    "defaultBody": "• 客戶每次建立集運單時，系統會顯示最新版本的免責聲明，客戶必須勾選同意後才能繼續。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1279,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a86fc362ec76a94f700d",
    "label": "• 每筆集運單的同意時間戳會記錄在資料庫中，可在集運單詳情頁查閱，作為日",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "• 每筆集運單的同意時間戳會記錄在資料庫中，可在集運單詳情頁查閱，作為日後糾紛處理的佐證。",
    "defaultBody": "• 每筆集運單的同意時間戳會記錄在資料庫中，可在集運單詳情頁查閱，作為日後糾紛處理的佐證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1280,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.526b3523e4da29777319",
    "label": "• 條款順序即為顯示順序，可透過刪除後重新新增的方式調整順序。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "• 條款順序即為顯示順序，可透過刪除後重新新增的方式調整順序。",
    "defaultBody": "• 條款順序即為顯示順序，可透過刪除後重新新增的方式調整順序。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1281,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.35613118facfcb1d90a2",
    "label": "• 建議修改條款後通知客戶，讓客戶有機會重新閱讀最新版本。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "• 建議修改條款後通知客戶，讓客戶有機會重新閱讀最新版本。",
    "defaultBody": "• 建議修改條款後通知客戶，讓客戶有機會重新閱讀最新版本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1282,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3485c989950353ffee48",
    "label": "客戶每次點選儲值時必須閱讀並勾選同意，才可進入付款與轉帳憑證流程。修改後",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "客戶每次點選儲值時必須閱讀並勾選同意，才可進入付款與轉帳憑證流程。修改後立即對後續儲值生效。",
    "defaultBody": "客戶每次點選儲值時必須閱讀並勾選同意，才可進入付款與轉帳憑證流程。修改後立即對後續儲值生效。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1355,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dda6a10931f47d2fbdf1",
    "label": "管理集運單費用調整時的快選按鈕文字，管理員可在此新增或刪除常用原因，無需",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理集運單費用調整時的快選按鈕文字，管理員可在此新增或刪除常用原因，無需修改程式碼",
    "defaultBody": "管理集運單費用調整時的快選按鈕文字，管理員可在此新增或刪除常用原因，無需修改程式碼",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1424,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6cc8b95ef799e95eb9ab",
    "label": "以下原因會顯示在集運單費用調整對話框中，點選可快速填入調整備註",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "以下原因會顯示在集運單費用調整對話框中，點選可快速填入調整備註",
    "defaultBody": "以下原因會顯示在集運單費用調整對話框中，點選可快速填入調整備註",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1429,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e418a55500dc79737f0",
    "label": "尚無快選原因，請在下方新增",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "尚無快選原因，請在下方新增",
    "defaultBody": "尚無快選原因，請在下方新增",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1432,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.89f1d9eea78d3fc3c72d",
    "label": "設定 Cloudinary 圖片上傳憑證，管理員在此填寫後即可覆蓋環境變",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定 Cloudinary 圖片上傳憑證，管理員在此填寫後即可覆蓋環境變數設定",
    "defaultBody": "設定 Cloudinary 圖片上傳憑證，管理員在此填寫後即可覆蓋環境變數設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1537,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b35f1ebfc93f78579c2d",
    "label": "API Secret 為高度敏感資訊，儲存後不會顯示於畫面。請確保只有授",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "API Secret 為高度敏感資訊，儲存後不會顯示於畫面。請確保只有授權人員可存取此頁面。",
    "defaultBody": "API Secret 為高度敏感資訊，儲存後不會顯示於畫面。請確保只有授權人員可存取此頁面。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1542,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f8982e0e780dfa7ccbf7",
    "label": "Cloudinary API Secret（填寫後才能儲存）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "Cloudinary API Secret（填寫後才能儲存）",
    "defaultBody": "Cloudinary API Secret（填寫後才能儲存）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1559,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.a27d59de0d9ed6fcbd5d",
    "label": "推播模板讀取未確認，請重新讀取後再編輯。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "推播模板讀取未確認，請重新讀取後再編輯。",
    "defaultBody": "推播模板讀取未確認，請重新讀取後再編輯。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1652,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a5c1a76b10098947b54",
    "label": "自訂各類 LINE 推播通知的標題和內容。未自訂的事件將使用系統預設模板",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "自訂各類 LINE 推播通知的標題和內容。未自訂的事件將使用系統預設模板。",
    "defaultBody": "自訂各類 LINE 推播通知的標題和內容。未自訂的事件將使用系統預設模板。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1661,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.df7fff56bbe272a503fa",
    "label": "- 原事件通知完整內容；請保留此變數以顯示原付款、憑證與狀態資訊。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "- 原事件通知完整內容；請保留此變數以顯示原付款、憑證與狀態資訊。",
    "defaultBody": "- 原事件通知完整內容；請保留此變數以顯示原付款、憑證與狀態資訊。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1666,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7827bf53f0668cc4f990",
    "label": "可使用 {{message}} 保留原事件完整內容",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "可使用 {{message}} 保留原事件完整內容",
    "defaultBody": "可使用 {{message}} 保留原事件完整內容",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1728,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.99e6b3de79eb2e9d49dd",
    "label": "綠界 ECPay 金鑰設定",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "綠界 ECPay 金鑰設定",
    "defaultBody": "綠界 ECPay 金鑰設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1895,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.becc4df7a5456e02f089",
    "label": "設定綠界金流特店編號與加密金鑰",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定綠界金流特店編號與加密金鑰",
    "defaultBody": "設定綠界金流特店編號與加密金鑰",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1897,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8fa22edbbb5181d204bf",
    "label": "藍新金流 NewebPay 金鑰設定",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "藍新金流 NewebPay 金鑰設定",
    "defaultBody": "藍新金流 NewebPay 金鑰設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1994,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b402b94e2faa92b8a03b",
    "label": "設定藍新金流商店代號與加密金鑰",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定藍新金流商店代號與加密金鑰",
    "defaultBody": "設定藍新金流商店代號與加密金鑰",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 1996,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9c00ae4aa839c34c320e",
    "label": "設定永豐銀行豐收款商店編號與加密金鑰（A1/A2/B1/B2 + X-K",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "設定永豐銀行豐收款商店編號與加密金鑰（A1/A2/B1/B2 + X-Key）",
    "defaultBody": "設定永豐銀行豐收款商店編號與加密金鑰（A1/A2/B1/B2 + X-Key）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2097,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1ace884748497e398e79",
    "label": "永豐銀行豐收款測試環境資訊",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "永豐銀行豐收款測試環境資訊",
    "defaultBody": "永豐銀行豐收款測試環境資訊",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2119,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8855fd7cd0caa09545aa",
    "label": "填入下方表單，並切換環境模式為「測試環境」",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "填入下方表單，並切換環境模式為「測試環境」",
    "defaultBody": "填入下方表單，並切換環境模式為「測試環境」",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2126,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b93234b28b6557957d96",
    "label": "確認後端 BackendURL 已設定為：",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確認後端 BackendURL 已設定為：",
    "defaultBody": "確認後端 BackendURL 已設定為：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2127,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a43f6dd49352b8833835",
    "label": "點擊儲存後，以小額訂單測試跳轉至豐收款付款頁面",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "點擊儲存後，以小額訂單測試跳轉至豐收款付款頁面",
    "defaultBody": "點擊儲存後，以小額訂單測試跳轉至豐收款付款頁面",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2128,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dff169cc80dbacb9d18e",
    "label": "先選取下方文字區塊，再調整字級、粗體或顏色。樣式模板只調整外觀，不會新增",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "先選取下方文字區塊，再調整字級、粗體或顏色。樣式模板只調整外觀，不會新增或改寫營運內容。全文與圖片說明合計最多 2,500 字。",
    "defaultBody": "先選取下方文字區塊，再調整字級、粗體或顏色。樣式模板只調整外觀，不會新增或改寫營運內容。全文與圖片說明合計最多 2,500 字。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2237,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4fc64ea8b80dccddc5ae",
    "label": "關閉僅表示本次不顯示，不建立會員確認紀錄、不阻擋其他功能。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "關閉僅表示本次不顯示，不建立會員確認紀錄、不阻擋其他功能。",
    "defaultBody": "關閉僅表示本次不顯示，不建立會員確認紀錄、不阻擋其他功能。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2240,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a300e9e1a354e876fc3",
    "label": "首頁與彈窗先顯示摘要；完整正文仍可閱讀。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "首頁與彈窗先顯示摘要；完整正文仍可閱讀。",
    "defaultBody": "首頁與彈窗先顯示摘要；完整正文仍可閱讀。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2244,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.aa87cc8d24ecc0be821e",
    "label": "保留單張 JPG、PNG 或 WebP 上傳，單檔不超過 10MB。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "保留單張 JPG、PNG 或 WebP 上傳，單檔不超過 10MB。",
    "defaultBody": "保留單張 JPG、PNG 或 WebP 上傳，單檔不超過 10MB。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2253,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.17f5825775986d1270cd",
    "label": "有圖片時必填，請確保必要訊息可用文字閱讀。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "有圖片時必填，請確保必要訊息可用文字閱讀。",
    "defaultBody": "有圖片時必填，請確保必要訊息可用文字閱讀。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminSettings.tsx",
        "line": 2256,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.e7932e7ba529f7bacd6e",
    "label": "僅合法物流下一站；不核款、不取消；各筆不適用會列出原因",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "僅合法物流下一站；不核款、不取消；各筆不適用會列出原因",
    "defaultBody": "僅合法物流下一站；不核款、不取消；各筆不適用會列出原因",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 345,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d9354f4757a93fdfe94c",
    "label": "天未上傳憑證的客戶發送 LINE 提醒",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "天未上傳憑證的客戶發送 LINE 提醒",
    "defaultBody": "天未上傳憑證的客戶發送 LINE 提醒",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 458,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f4eb514c51f4cd0df026",
    "label": "物流時間缺少可靠資料時顯示「未提供」；資料讀取不代表物流異動。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "物流時間缺少可靠資料時顯示「未提供」；資料讀取不代表物流異動。",
    "defaultBody": "物流時間缺少可靠資料時顯示「未提供」；資料讀取不代表物流異動。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 570,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0d646a5a050e10b816b3",
    "label": "費用調整與物流分開儲存；已付款或已出貨單仍須通過原金融守衛。未改欄位不會",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "費用調整與物流分開儲存；已付款或已出貨單仍須通過原金融守衛。未改欄位不會送出。",
    "defaultBody": "費用調整與物流分開儲存；已付款或已出貨單仍須通過原金融守衛。未改欄位不會送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 582,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.839935d49299d23c040a",
    "label": "退回與取消請使用原專用入口明選公開原因；不從內部備註推定，也不經此通用入",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "退回與取消請使用原專用入口明選公開原因；不從內部備註推定，也不經此通用入口繞過核驗。",
    "defaultBody": "退回與取消請使用原專用入口明選公開原因；不從內部備註推定，也不經此通用入口繞過核驗。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 594,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4cd9f82ae7a6e90d82af",
    "label": "物流編輯不會核款或退憑證；付款請關閉編輯後使用專用憑證核對入口，編輯內容",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "物流編輯不會核款或退憑證；付款請關閉編輯後使用專用憑證核對入口，編輯內容不會帶入核款。",
    "defaultBody": "物流編輯不會核款或退憑證；付款請關閉編輯後使用專用憑證核對入口，編輯內容不會帶入核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 595,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.85486e5e684de6f27495",
    "label": "原裝櫃日期未更動即保留；首次轉入已裝櫃且無日期時才記錄操作當下時間。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "原裝櫃日期未更動即保留；首次轉入已裝櫃且無日期時才記錄操作當下時間。",
    "defaultBody": "原裝櫃日期未更動即保留；首次轉入已裝櫃且無日期時才記錄操作當下時間。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 619,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7442ec17ae517a6a6115",
    "label": "此為建立集運單的會員帳戶，與下方收件人資訊分開顯示。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "此為建立集運單的會員帳戶，與下方收件人資訊分開顯示。",
    "defaultBody": "此為建立集運單的會員帳戶，與下方收件人資訊分開顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 738,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f58af43b80096083aa30",
    "label": "此訂單已通過錢包餘額付款",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "此訂單已通過錢包餘額付款",
    "defaultBody": "此訂單已通過錢包餘額付款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 804,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9235b5ed5ff4e09dcbcf",
    "label": "綠界線上付款成功（自動確認）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "綠界線上付款成功（自動確認）",
    "defaultBody": "綠界線上付款成功（自動確認）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 807,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a3bab0aac88c578902d",
    "label": "藍新金流線上付款成功（自動確認）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "藍新金流線上付款成功（自動確認）",
    "defaultBody": "藍新金流線上付款成功（自動確認）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 817,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f036ba6565d280760b31",
    "label": "付款憑證／原操作結果核對",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "付款憑證／原操作結果核對",
    "defaultBody": "付款憑證／原操作結果核對",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 922,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9fc6a67401bc304dc4d9",
    "label": "小跑豬家具專線 — 集運單",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "小跑豬家具專線 — 集運單",
    "defaultBody": "小跑豬家具專線 — 集運單",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1416,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e350f670c909261bb87",
    "label": "件包裹，包裹詳細資料將在系統完成同步後顯示。如需查看包裹明細，請至集運單",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "件包裹，包裹詳細資料將在系統完成同步後顯示。如需查看包裹明細，請至集運單詳情頁確認。",
    "defaultBody": "件包裹，包裹詳細資料將在系統完成同步後顯示。如需查看包裹明細，請至集運單詳情頁確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1461,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0df30c0e12daf87694ad",
    "label": "本單據由系統自動產生 · 列印日期：",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "本單據由系統自動產生 · 列印日期：",
    "defaultBody": "本單據由系統自動產生 · 列印日期：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1570,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c13a00cbb14bfc481cb1",
    "label": "小跑豬家具專線 — 報關明細表",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "小跑豬家具專線 — 報關明細表",
    "defaultBody": "小跑豬家具專線 — 報關明細表",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1630,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f560819706fb92b507cd",
    "label": "件包裹，包裹詳細資料將在系統完成同步後顯示。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "件包裹，包裹詳細資料將在系統完成同步後顯示。",
    "defaultBody": "件包裹，包裹詳細資料將在系統完成同步後顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1665,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dfe2675f1609714d1c6d",
    "label": "* 本報關明細僅供參考，實際報關以海關核定為準。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "* 本報關明細僅供參考，實際報關以海關核定為準。",
    "defaultBody": "* 本報關明細僅供參考，實際報關以海關核定為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1736,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ed03dacf798eb2d75d4a",
    "label": "* 所有進口貨物均依中華民國海關規定辦理報關手續。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "* 所有進口貨物均依中華民國海關規定辦理報關手續。",
    "defaultBody": "* 所有進口貨物均依中華民國海關規定辦理報關手續。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1737,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.63bfad3ac5b9fb87c1ed",
    "label": "小跑豬物流 — 批量報關清單",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "小跑豬物流 — 批量報關清單",
    "defaultBody": "小跑豬物流 — 批量報關清單",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1810,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9faef00c6be4847be84b",
    "label": "* 本報關清單由系統自動產生，如有疑問請聯繫客服。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "* 本報關清單由系統自動產生，如有疑問請聯繫客服。",
    "defaultBody": "* 本報關清單由系統自動產生，如有疑問請聯繫客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminShipments.tsx",
        "line": 1893,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6a42b8d4cbc3a647839d",
    "label": "上傳不代表核款完成，核款與發票分別核對。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "上傳不代表核款完成，核款與發票分別核對。",
    "defaultBody": "上傳不代表核款完成，核款與發票分別核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransfers.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17c57777d8b02a8bcd2d",
    "label": "轉帳須先讀取本次申請的完整條件並二次確認，不會直接核准；海快保留集運憑證",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "轉帳須先讀取本次申請的完整條件並二次確認，不會直接核准；海快保留集運憑證受控入口。無可靠關聯的歷史付款保持唯讀。",
    "defaultBody": "轉帳須先讀取本次申請的完整條件並二次確認，不會直接核准；海快保留集運憑證受控入口。無可靠關聯的歷史付款保持唯讀。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransfers.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6bafa66e9fad75b20708",
    "label": "此為既有付款紀錄唯讀核對，不提供新增線上付款入口。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "此為既有付款紀錄唯讀核對，不提供新增線上付款入口。",
    "defaultBody": "此為既有付款紀錄唯讀核對，不提供新增線上付款入口。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransfers.tsx",
        "line": 63,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.655d5b5b9c4d33d357ff",
    "label": "請核對原付款身份、憑證與入帳證據；不承諾發票一定完成。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "請核對原付款身份、憑證與入帳證據；不承諾發票一定完成。",
    "defaultBody": "請核對原付款身份、憑證與入帳證據；不承諾發票一定完成。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransfers.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e11fca072fc2263c7fa1",
    "label": "此功能僅真管理員可用，星星老闆或委派職務不授予權限。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此功能僅真管理員可用，星星老闆或委派職務不授予權限。",
    "defaultBody": "此功能僅真管理員可用，星星老闆或委派職務不授予權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f574b5d757509a7d821b",
    "label": "管理員專用・僅持久化草案。未開放、不收費、不承保、不付款。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理員專用・僅持久化草案。未開放、不收費、不承保、不付款。",
    "defaultBody": "管理員專用・僅持久化草案。未開放、不收費、不承保、不付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 25,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.fb4b790d60b36d56d3c7",
    "label": "僅持久化草案，未開放／不收費／不承保／不付款。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅持久化草案，未開放／不收費／不承保／不付款。",
    "defaultBody": "僅持久化草案，未開放／不收費／不承保／不付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e34ef64b81190dcd212d",
    "label": "書面商品授權與服務提供者驗證尚未完成設定；上層核准或送審狀態不能作為合法",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "書面商品授權與服務提供者驗證尚未完成設定；上層核准或送審狀態不能作為合法商品的書面證據。不得以改名、布林或不賠商品價值跳過合規。",
    "defaultBody": "書面商品授權與服務提供者驗證尚未完成設定；上層核准或送審狀態不能作為合法商品的書面證據。不得以改名、布林或不賠商品價值跳過合規。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ed23891e955114c2d632",
    "label": "未加購客戶仍保有法律與原運送契約責任，不能削減。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "未加購客戶仍保有法律與原運送契約責任，不能削減。",
    "defaultBody": "未加購客戶仍保有法律與原運送契約責任，不能削減。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fbf2cd464cb1ec5d5006",
    "label": "草案儲存狀態待確認；不允許保存。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "草案儲存狀態待確認；不允許保存。",
    "defaultBody": "草案儲存狀態待確認；不允許保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5090cb0f54fd5a4f51f8",
    "label": "合成主運費試算（不是正式報價）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "合成主運費試算（不是正式報價）",
    "defaultBody": "合成主運費試算（不是正式報價）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0be21d4addae663f2ac1",
    "label": "只接受明確SYNTHETIC_LOCAL與完整主運費拆分，不可貼真客資、",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只接受明確SYNTHETIC_LOCAL與完整主運費拆分，不可貼真客資、商品總額或運單。",
    "defaultBody": "只接受明確SYNTHETIC_LOCAL與完整主運費拆分，不可貼真客資、商品總額或運單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.67b3932ce6aea7961046",
    "label": "以此快照建立管理員本人合成案件",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "以此快照建立管理員本人合成案件",
    "defaultBody": "以此快照建立管理員本人合成案件",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bf7851fe343ae1c81dbe",
    "label": "人工說明（必填，不得當合規核准證據）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "人工說明（必填，不得當合規核准證據）",
    "defaultBody": "人工說明（必填，不得當合規核准證據）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a4cd8b84bb99b62f4882",
    "label": "案件草案／退款offset與歷程",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件草案／退款offset與歷程",
    "defaultBody": "案件草案／退款offset與歷程",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.52a7e417d0c876f1c371",
    "label": "未知既有退款、已賠付與保留一律保持null。僅完整終包合成數學支援；終包",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "未知既有退款、已賠付與保留一律保持null。僅完整終包合成數學支援；終包內部分商品內容範圍未定義。不付款。",
    "defaultBody": "未知既有退款、已賠付與保留一律保持null。僅完整終包合成數學支援；終包內部分商品內容範圍未定義。不付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a76e8278b1d2786f27b5",
    "label": "原終包既有claimed/refunded/reserved現金及積分價",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原終包既有claimed/refunded/reserved現金及積分價值JSON（未知填null）",
    "defaultBody": "原終包既有claimed/refunded/reserved現金及積分價值JSON（未知填null）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.82bf50bdb5b1ca2ced56",
    "label": "完整遺失終包識別（逗號分隔）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "完整遺失終包識別（逗號分隔）",
    "defaultBody": "完整遺失終包識別（逗號分隔）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.08959c9622862c5f494a",
    "label": "案件資料待確認，不是沒有案件。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件資料待確認，不是沒有案件。",
    "defaultBody": "案件資料待確認，不是沒有案件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cad8f97cd26f2ae3e021",
    "label": "版本化費率與條款草案（目前revision",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "版本化費率與條款草案（目前revision",
    "defaultBody": "版本化費率與條款草案（目前revision ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 49,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.754f9481f9abda008d87",
    "label": "改費率需新費率及條款版本；歷史版本不可重用不同內容。送審不是啟用。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "改費率需新費率及條款版本；歷史版本不可重用不同內容。送審不是啟用。",
    "defaultBody": "改費率需新費率及條款版本；歷史版本不可重用不同內容。送審不是啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 49,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1e3cad2bb229d3a5603e",
    "label": "記錄請求送審（非書面授權／非provider驗證）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "記錄請求送審（非書面授權／非provider驗證）",
    "defaultBody": "記錄請求送審（非書面授權／非provider驗證）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtection.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ddd1c119b3ee81294b03",
    "label": "核對待核准版本與可信書面批准；保存不代表啟用、收費或付款。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "核對待核准版本與可信書面批准；保存不代表啟用、收費或付款。",
    "defaultBody": "核對待核准版本與可信書面批准；保存不代表啟用、收費或付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 14,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.08e7ce40ef4b19725500",
    "label": "待核准版本資料未配置／待確認，不顯示已啟用。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "待核准版本資料未配置／待確認，不顯示已啟用。",
    "defaultBody": "待核准版本資料未配置／待確認，不顯示已啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 15,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e230ffebcfd5e16344b",
    "label": "。這些不是已收費或已補償。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "。這些不是已收費或已補償。",
    "defaultBody": "。這些不是已收費或已補償。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 15,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.68c24fd4b3f8ba6bf104",
    "label": "主運費百分比及條款（需新版本，不覆寫歷史）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "主運費百分比及條款（需新版本，不覆寫歷史）",
    "defaultBody": "主運費百分比及條款（需新版本，不覆寫歷史）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b16807f5ca1417709e4f",
    "label": "儲存待核准版本（不啟用）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "儲存待核准版本（不啟用）",
    "defaultBody": "儲存待核准版本（不啟用）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e55691d1911523ba25e",
    "label": "管理批准（必須已配置可信書面責任）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理批准（必須已配置可信書面責任）",
    "defaultBody": "管理批准（必須已配置可信書面責任）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.43e240735d1c40d8afbc",
    "label": "輸入已由可信後端保存、對應本版 digest 的書面商品批准識別。無 a",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "輸入已由可信後端保存、對應本版 digest 的書面商品批准識別。無 adapter／未批准會拒絕，不接受「verified」勾選或自填承保商。",
    "defaultBody": "輸入已由可信後端保存、對應本版 digest 的書面商品批准識別。無 adapter／未批准會拒絕，不接受「verified」勾選或自填承保商。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fddee261202ef92f207b",
    "label": "遺失案件・補償待人工確認",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "遺失案件・補償待人工確認",
    "defaultBody": "遺失案件・補償待人工確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionCandidate.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.727f2f4da30521610717",
    "label": "需要真正管理員才能核對書面責任、銀行憑證與結果。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "需要真正管理員才能核對書面責任、銀行憑證與結果。",
    "defaultBody": "需要真正管理員才能核對書面責任、銀行憑證與結果。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminTransportProtectionOperations.tsx",
        "line": 4,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.728267f442a2ac9f808d",
    "label": "管理無人認領包裹，以及審核客戶認領後補充的商品資訊與計費類型",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理無人認領包裹，以及審核客戶認領後補充的商品資訊與計費類型",
    "defaultBody": "管理無人認領包裹，以及審核客戶認領後補充的商品資訊與計費類型",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 210,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b467ea8bea3072e07594",
    "label": "等待最久優先；未知等待時間如實留空，未設定處理時限。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "等待最久優先；未知等待時間如實留空，未設定處理時限。",
    "defaultBody": "等待最久優先；未知等待時間如實留空，未設定處理時限。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 249,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a4bbfcc3c18adfb0786b",
    "label": "以下包裹已到達倉庫但尚未被任何用戶認領。客戶可在「我的包裹」頁面透過完整",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "以下包裹已到達倉庫但尚未被任何用戶認領。客戶可在「我的包裹」頁面透過完整物流單號搜尋認領，或由管理員手動指派。",
    "defaultBody": "以下包裹已到達倉庫但尚未被任何用戶認領。客戶可在「我的包裹」頁面透過完整物流單號搜尋認領，或由管理員手動指派。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 267,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b9cdef42369bd8dab978",
    "label": "此列表包含兩種狀態的認領包裹：",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此列表包含兩種狀態的認領包裹：",
    "defaultBody": "此列表包含兩種狀態的認領包裹：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 383,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6dc1be6fe3e58f0dcd16",
    "label": "《等待客戶補充》 — 客戶已認領但尚未填寫商品資訊，請聯絡客戶盡快補充。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "《等待客戶補充》 — 客戶已認領但尚未填寫商品資訊，請聯絡客戶盡快補充。",
    "defaultBody": "《等待客戶補充》 — 客戶已認領但尚未填寫商品資訊，請聯絡客戶盡快補充。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 384,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5d00b2c2e93cec8e54f8",
    "label": "《待審核計費》 — 客戶已補充商品資訊，請審核計費類型後核准入庫或拒絕。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "《待審核計費》 — 客戶已補充商品資訊，請審核計費類型後核准入庫或拒絕。",
    "defaultBody": "《待審核計費》 — 客戶已補充商品資訊，請審核計費類型後核准入庫或拒絕。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUnclaimed.tsx",
        "line": 385,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f03dabc020358fa0c26c",
    "label": "管理所有註冊用戶、會員等級和管理員角色",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "管理所有註冊用戶、會員等級和管理員角色",
    "defaultBody": "管理所有註冊用戶、會員等級和管理員角色",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 197,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8c0a87486f0c37dce4e",
    "label": "新增倉庫員工不需會員編號；沿用會員必須核對 RP 編號成功。既有無編號的",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "新增倉庫員工不需會員編號；沿用會員必須核對 RP 編號成功。既有無編號的 runpiggy 帳號不會自動補號、另建身份或提升權限。",
    "defaultBody": "新增倉庫員工不需會員編號；沿用會員必須核對 RP 編號成功。既有無編號的 runpiggy 帳號不會自動補號、另建身份或提升權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 198,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.948065882b6d6f65e090",
    "label": "左右滑動表格查看完整資料與操作",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "左右滑動表格查看完整資料與操作",
    "defaultBody": "左右滑動表格查看完整資料與操作",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 233,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2df6bf6514907566d403",
    "label": "請指派工作所需職務與倉庫範圍，不需另外建立身份。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "請指派工作所需職務與倉庫範圍，不需另外建立身份。",
    "defaultBody": "請指派工作所需職務與倉庫範圍，不需另外建立身份。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 373,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5b14861443369873c26e",
    "label": "完整管理員具有全域存取；倉庫人員請保留「用戶」並指派職務及倉庫範圍",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "完整管理員具有全域存取；倉庫人員請保留「用戶」並指派職務及倉庫範圍",
    "defaultBody": "完整管理員具有全域存取；倉庫人員請保留「用戶」並指派職務及倉庫範圍",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 373,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0f3a6c94e16bf60edd5d",
    "label": "倉庫職務可指派給一般會員身份；僅勾選工作所需模組及倉庫範圍。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "倉庫職務可指派給一般會員身份；僅勾選工作所需模組及倉庫範圍。",
    "defaultBody": "倉庫職務可指派給一般會員身份；僅勾選工作所需模組及倉庫範圍。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 457,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94f973416625017ecba9",
    "label": "此操作將永久刪除以下資料：",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此操作將永久刪除以下資料：",
    "defaultBody": "此操作將永久刪除以下資料：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 480,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8e785a9bd5aceeca81b7",
    "label": "通知、收件人、錢包與交易記錄",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "通知、收件人、錢包與交易記錄",
    "defaultBody": "通知、收件人、錢包與交易記錄",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 483,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.37ba791f13760061a8d4",
    "label": "包裹與集運單將保留但解除關聯",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "包裹與集運單將保留但解除關聯",
    "defaultBody": "包裹與集運單將保留但解除關聯",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 485,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d68d132fba77bef7a289",
    "label": "資料已匯出完成，可安全刪除",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "資料已匯出完成，可安全刪除",
    "defaultBody": "資料已匯出完成，可安全刪除",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 494,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b79a5ea3bd9f71262b79",
    "label": "匯出集運單與交易記錄為 CSV，方便日後查帳",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "匯出集運單與交易記錄為 CSV，方便日後查帳",
    "defaultBody": "匯出集運單與交易記錄為 CSV，方便日後查帳",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 499,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.92d583b99dc40e07dae6",
    "label": "系統將產生不可預測的隨機臨時密碼，不使用固定預設密碼，也不在此顯示。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "系統將產生不可預測的隨機臨時密碼，不使用固定預設密碼，也不在此顯示。",
    "defaultBody": "系統將產生不可預測的隨機臨時密碼，不使用固定預設密碼，也不在此顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 543,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.89124658048e2fc4aca7",
    "label": "系統將自動發送 Email 通知客戶，提醒其盡快修改密碼。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "系統將自動發送 Email 通知客戶，提醒其盡快修改密碼。",
    "defaultBody": "系統將自動發送 Email 通知客戶，提醒其盡快修改密碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 545,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ef16737967f98748eb02",
    "label": "此用戶沒有 Email，請由完整管理員使用「新增／沿用倉庫帳號」設定密碼",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "此用戶沒有 Email，請由完整管理員使用「新增／沿用倉庫帳號」設定密碼。",
    "defaultBody": "此用戶沒有 Email，請由完整管理員使用「新增／沿用倉庫帳號」設定密碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 547,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.afe2693ee2dba61ab5b0",
    "label": "將「來源帳號」的所有包裹、集運單、錢包餘額、收件人等資料，全部轉移到「目",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "將「來源帳號」的所有包裹、集運單、錢包餘額、收件人等資料，全部轉移到「目標帳號」，並刪除來源帳號。任一帳號有現金帳本或非零現金餘額時不可自動合併，請聯絡客服核對",
    "defaultBody": "將「來源帳號」的所有包裹、集運單、錢包餘額、收件人等資料，全部轉移到「目標帳號」，並刪除來源帳號。任一帳號有現金帳本或非零現金餘額時不可自動合併，請聯絡客服核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 577,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c696cb07cc0661225b0c",
    "label": "目標帳號（資料保留到此帳號）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目標帳號（資料保留到此帳號）",
    "defaultBody": "目標帳號（資料保留到此帳號）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 621,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f447ab62b7f92d8e8750",
    "label": "，並永久刪除來源帳號。此操作無法復原。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "，並永久刪除來源帳號。此操作無法復原。",
    "defaultBody": "，並永久刪除來源帳號。此操作無法復原。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 662,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e639e6021bfc5d79c97",
    "label": "⚠️ 來源帳號與目標帳號不能相同",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "⚠️ 來源帳號與目標帳號不能相同",
    "defaultBody": "⚠️ 來源帳號與目標帳號不能相同",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminUsers.tsx",
        "line": 666,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.46cf3d08fe8f5682e0a0",
    "label": "核對原溢繳結轉、提款與歷史交易；點數沿用原流程",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對原溢繳結轉、提款與歷史交易；點數沿用原流程",
    "defaultBody": "核對原溢繳結轉、提款與歷史交易；點數沿用原流程",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWallet.tsx",
        "line": 128,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.af38f7c74a1bd20c56d2",
    "label": "舊現金通用調整與儲值核款入口已停用。歷史紀錄保留查閱，不可將儲值重新核款",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "舊現金通用調整與儲值核款入口已停用。歷史紀錄保留查閱，不可將儲值重新核款作溢繳結轉；點數規則與開關不變。",
    "defaultBody": "舊現金通用調整與儲值核款入口已停用。歷史紀錄保留查閱，不可將儲值重新核款作溢繳結轉；點數規則與開關不變。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWallet.tsx",
        "line": 158,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.458a21f1d176277d18fe",
    "label": "請登入可使用倉庫作業的帳號。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "請登入可使用倉庫作業的帳號。",
    "defaultBody": "請登入可使用倉庫作業的帳號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7f43a03a2aa320a9ee35",
    "label": "依原集運單核對包裹，完成開箱照片與每箱實測後才可保存。沿用本單費率，不改",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "依原集運單核對包裹，完成開箱照片與每箱實測後才可保存。沿用本單費率，不改舊單運費；照片未成功保存時不能完成開箱。",
    "defaultBody": "依原集運單核對包裹，完成開箱照片與每箱實測後才可保存。沿用本單費率，不改舊單運費；照片未成功保存時不能完成開箱。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 35,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.5ce80ad35c2d857566f4",
    "label": "輸入完整 LH 集運單號或 RP 會員編號，即可選單作業；只顯示你有權限",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "輸入完整 LH 集運單號或 RP 會員編號，即可選單作業；只顯示你有權限的倉庫，不需要知道內部 ID。",
    "defaultBody": "輸入完整 LH 集運單號或 RP 會員編號，即可選單作業；只顯示你有權限的倉庫，不需要知道內部 ID。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6c47a2f9be67148d39cd",
    "label": "依完整單號／會員編號查詢",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "依完整單號／會員編號查詢",
    "defaultBody": "依完整單號／會員編號查詢",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b513d32fef6277b8499a",
    "label": "依客戶已選購的包裹執行；開箱前、內容物及重封後各需留存照片。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "依客戶已選購的包裹執行；開箱前、內容物及重封後各需留存照片。",
    "defaultBody": "依客戶已選購的包裹執行；開箱前、內容物及重封後各需留存照片。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a20e7385751ad1549da2",
    "label": "沒有客戶已同意的開箱任務，不能代客戶選購。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "沒有客戶已同意的開箱任務，不能代客戶選購。",
    "defaultBody": "沒有客戶已同意的開箱任務，不能代客戶選購。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e2ade8b6cbf4e717cc71",
    "label": "站內通知已保存；LINE：",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "站內通知已保存；LINE：",
    "defaultBody": "站內通知已保存；LINE：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.86ad48c6e81778406177",
    "label": "。填入裝箱完成後每箱尺寸（cm）與含包材重量（kg），並列出內含原包裹／",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "。填入裝箱完成後每箱尺寸（cm）與含包材重量（kg），並列出內含原包裹／原箱號。每個原箱只能分配一次，不能把到貨尺寸直接當作最終外箱。",
    "defaultBody": "。填入裝箱完成後每箱尺寸（cm）與含包材重量（kg），並列出內含原包裹／原箱號。每個原箱只能分配一次，不能把到貨尺寸直接當作最終外箱。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e797d8093ec65588bd1",
    "label": "檢視／管理後台海快費率（本單仍沿已保存費率，不回算舊單）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "檢視／管理後台海快費率（本單仍沿已保存費率，不回算舊單）",
    "defaultBody": "檢視／管理後台海快費率（本單仍沿已保存費率，不回算舊單）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d52cb088b7740a3e103a",
    "label": "實測／調整報價理由（必填）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "實測／調整報價理由（必填）",
    "defaultBody": "實測／調整報價理由（必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 53,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e3e24377a247b80e44a",
    "label": "保存後待客戶同意最新報價；不代表已建立付款、已核款或已出貨。通知是否收到",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "保存後待客戶同意最新報價；不代表已建立付款、已核款或已出貨。通知是否收到仍需核對。",
    "defaultBody": "保存後待客戶同意最新報價；不代表已建立付款、已核款或已出貨。通知是否收到仍需核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 58,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.516c6821062565f6b7d3",
    "label": "請以完整單號或會員編號查詢，再選擇原單；沒有示範訂單。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "請以完整單號或會員編號查詢，再選擇原單；沒有示範訂單。",
    "defaultBody": "請以完整單號或會員編號查詢，再選擇原單；沒有示範訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 60,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.506592916ed969e8dd5d",
    "label": "每件原包裹開箱費以台幣輸入；更新價格或說明時請填新說明版號。報價有效時間",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "每件原包裹開箱費以台幣輸入；更新價格或說明時請填新說明版號。報價有效時間未設定時不能報價。保存會更新此作業價格／開放狀態，但不會變更全站功能旗標；仍受資料表、權",
    "defaultBody": "每件原包裹開箱費以台幣輸入；更新價格或說明時請填新說明版號。報價有效時間未設定時不能報價。保存會更新此作業價格／開放狀態，但不會變更全站功能旗標；仍受資料表、權限與原流程守衛限制。",
    "mode": "linked",
    "ownerPath": "/admin/settings",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a216d14d1f42936e29ca",
    "label": "報價有效時間（分鐘；未設定可留白）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "報價有效時間（分鐘；未設定可留白）",
    "defaultBody": "報價有效時間（分鐘；未設定可留白）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9e5d67ba9ade2278b562",
    "label": "允許開箱作業（仍需客戶選購）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "允許開箱作業（仍需客戶選購）",
    "defaultBody": "允許開箱作業（仍需客戶選購）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.50bd30ca9373f6ad8c0c",
    "label": "允許海快報價（仍需外部啟用條件）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "允許海快報價（仍需外部啟用條件）",
    "defaultBody": "允許海快報價（仍需外部啟用條件）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 70,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.247e57abf74f07d2b91f",
    "label": "只接受成功保存的作業照片，不需手動貼代碼。手機是否開啟相機依裝置支援；不",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "只接受成功保存的作業照片，不需手動貼代碼。手機是否開啟相機依裝置支援；不能用設備預覽代替已保存照片。",
    "defaultBody": "只接受成功保存的作業照片，不需手動貼代碼。手機是否開啟相機依裝置支援；不能用設備預覽代替已保存照片。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 105,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.270a04d08c7c0464444f",
    "label": "查原照片保存結果（不重新上傳）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "查原照片保存結果（不重新上傳）",
    "defaultBody": "查原照片保存結果（不重新上傳）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 105,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5b0b55b118ae5ffa9b0f",
    "label": "照片加入後尚需保存紀錄；完成前系統會再次核對。既有照片保留不覆寫。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "照片加入後尚需保存紀錄；完成前系統會再次核對。既有照片保留不覆寫。",
    "defaultBody": "照片加入後尚需保存紀錄；完成前系統會再次核對。既有照片保留不覆寫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 107,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.97b8cb6845b1a6f8bb25",
    "label": "已重封（仍需重封後照片）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "已重封（仍需重封後照片）",
    "defaultBody": "已重封（仍需重封後照片）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 110,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.63850a343332844f0530",
    "label": "查詢上次作業結果（不重送）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "查詢上次作業結果（不重送）",
    "defaultBody": "查詢上次作業結果（不重送）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouseOperations.tsx",
        "line": 112,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.71fc3054c75fb5f6a6b1",
    "label": "維護客戶寄貨使用的收件倉址。新增或設為預設只影響後續選倉，不會搬移舊包裹",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "維護客戶寄貨使用的收件倉址。新增或設為預設只影響後續選倉，不會搬移舊包裹。",
    "defaultBody": "維護客戶寄貨使用的收件倉址。新增或設為預設只影響後續選倉，不會搬移舊包裹。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 70,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.07789043742b51a6914c",
    "label": "切換預設倉庫不會改動已成立訂單的收件地址。預設倉、仍有商品或未完成作業的",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "切換預設倉庫不會改動已成立訂單的收件地址。預設倉、仍有商品或未完成作業的倉庫不能停用。停用只是不再提供新選倉，不刪除舊紀錄、不自動改倉。",
    "defaultBody": "切換預設倉庫不會改動已成立訂單的收件地址。預設倉、仍有商品或未完成作業的倉庫不能停用。停用只是不再提供新選倉，不刪除舊紀錄、不自動改倉。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 86,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5cc6b6b20479d3b91b5b",
    "label": "下列收件人、電話、郵遞區號與地址會提供給客戶寄貨。請填倉庫收件資料，不是",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "下列收件人、電話、郵遞區號與地址會提供給客戶寄貨。請填倉庫收件資料，不是會員在台灣的到府收貨地址。會員寄貨時需沿既有收件卡規則附上會員編號。",
    "defaultBody": "下列收件人、電話、郵遞區號與地址會提供給客戶寄貨。請填倉庫收件資料，不是會員在台灣的到府收貨地址。會員寄貨時需沿既有收件卡規則附上會員編號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 108,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00eb7dab28b6c2f9b200",
    "label": "倉庫代碼、啟用狀態與預設選倉供後台作業使用；新增倉庫不會自動替舊件歸倉。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "倉庫代碼、啟用狀態與預設選倉供後台作業使用；新增倉庫不會自動替舊件歸倉。",
    "defaultBody": "倉庫代碼、啟用狀態與預設選倉供後台作業使用；新增倉庫不會自動替舊件歸倉。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c54d8b1515e35cc44652",
    "label": "尚未建立倉庫。請新增確認過的收件資訊後再安排商品。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "尚未建立倉庫。請新增確認過的收件資訊後再安排商品。",
    "defaultBody": "尚未建立倉庫。請新增確認過的收件資訊後再安排商品。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 235,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b4bc9614c8008d58a1bc",
    "label": "以下複製的是完整倉庫收件資料；客戶請使用本人收件卡附上會員編號，不能用此",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "以下複製的是完整倉庫收件資料；客戶請使用本人收件卡附上會員編號，不能用此卡代替本人收件卡。",
    "defaultBody": "以下複製的是完整倉庫收件資料；客戶請使用本人收件卡附上會員編號，不能用此卡代替本人收件卡。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/AdminWarehouses.tsx",
        "line": 273,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d023e6400a0f0f41f3da",
    "label": "一般等級、免費推廣大使與付費商業會員獨立。空白數值代表未設定，不收費、不",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "一般等級、免費推廣大使與付費商業會員獨立。空白數值代表未設定，不收費、不套舊年費。新版本不覆寫已核准權益快照。",
    "defaultBody": "一般等級、免費推廣大使與付費商業會員獨立。空白數值代表未設定，不收費、不套舊年費。新版本不覆寫已核准權益快照。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 413,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.016ad15336b714d520b2",
    "label": "年費與滿額門檻請輸入整數元；舊有非整元金額以元分讀回（如 101元1分）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "年費與滿額門檻請輸入整數元；舊有非整元金額以元分讀回（如 101元1分），可精確保留，不四捨五入。運費減免仍可在後台調整，與普通等級取較優、不疊加；推薦倍率僅適",
    "defaultBody": "年費與滿額門檻請輸入整數元；舊有非整元金額以元分讀回（如 101元1分），可精確保留，不四捨五入。運費減免仍可在後台調整，與普通等級取較優、不疊加；推薦倍率僅適用原小豬幣推薦政策。新版日常推薦固定 0.5%／1%，不疊乘會員推薦倍率。折扣最多兩位、倍率最多四位小數。設定完整才能啟用；新版滿額只核對單筆基本運費，不作開通前消費資格；舊版累計資格按原設定及申請快照保留。不改歷史積分、不新增提領。",
    "mode": "linked",
    "ownerPath": "/admin/member-levels",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 420,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1cf1766dc3c7b1091fc7",
    "label": "歷史累計申請資格 V1（保留原快照）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "歷史累計申請資格 V1（保留原快照）",
    "defaultBody": "歷史累計申請資格 V1（保留原快照）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 486,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.24f21fd3833de63463db",
    "label": "單筆基本運費折扣門檻 V2（無開通前消費門檻）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "單筆基本運費折扣門檻 V2（無開通前消費門檻）",
    "defaultBody": "單筆基本運費折扣門檻 V2（無開通前消費門檻）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 489,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4cf5ac1d709e9f4c046a",
    "label": "啟用新申請（必須所有設定完整）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "啟用新申請（必須所有設定完整）",
    "defaultBody": "啟用新申請（必須所有設定完整）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 509,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc1acd194501c40d5f29",
    "label": "方案生效時間（台灣 UTC+08:00）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "方案生效時間（台灣 UTC+08:00）",
    "defaultBody": "方案生效時間（台灣 UTC+08:00）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 512,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eee8247a821c592d220e",
    "label": "。已有生效時間不可變更。",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "。已有生效時間不可變更。",
    "defaultBody": "。已有生效時間不可變更。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 529,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.62c4b6239cac5afd9b72",
    "label": "操作結果待確認，禁止重送。識別：",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "操作結果待確認，禁止重送。識別：",
    "defaultBody": "操作結果待確認，禁止重送。識別：",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 561,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.12819b2a96e2c17e8630",
    "label": "本人申請／銀行憑證核款（最近100筆）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "本人申請／銀行憑證核款（最近100筆）",
    "defaultBody": "本人申請／銀行憑證核款（最近100筆）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 584,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a83eaa1e990f50ee7b6",
    "label": "開啟本人原憑證（僅人工核對，不自動判付款）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "開啟本人原憑證（僅人工核對，不自動判付款）",
    "defaultBody": "開啟本人原憑證（僅人工核對，不自動判付款）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 637,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cd119743b0f06773a87d",
    "label": "銀行唯一入款流水（不得借用已付訂單）",
    "group": "會員與權益",
    "audience": "admin",
    "defaultTitle": "銀行唯一入款流水（不得借用已付訂單）",
    "defaultBody": "銀行唯一入款流水（不得借用已付訂單）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/BusinessMembershipAdmin.tsx",
        "line": 642,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6135d67ba754ee4022a7",
    "label": "在用戶頁統一指派人員；角色權限頁只維護職務及指定倉庫範圍。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "在用戶頁統一指派人員；角色權限頁只維護職務及指定倉庫範圍。",
    "defaultBody": "在用戶頁統一指派人員；角色權限頁只維護職務及指定倉庫範圍。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/RoleAssignmentPanel.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c7d1f96daf853e6b1c3f",
    "label": "角色、現有指派或有效權限讀取失敗，暫停所有指派。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "角色、現有指派或有效權限讀取失敗，暫停所有指派。",
    "defaultBody": "角色、現有指派或有效權限讀取失敗，暫停所有指派。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/RoleAssignmentPanel.tsx",
        "line": 75,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.318ec4b51727fe60c6da",
    "label": "正在核對角色與目前指派…",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "正在核對角色與目前指派…",
    "defaultBody": "正在核對角色與目前指派…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/RoleAssignmentPanel.tsx",
        "line": 75,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.938bedc09c071fda5aa6",
    "label": "尚未建立角色。請先至角色權限頁建立。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "尚未建立角色。請先至角色權限頁建立。",
    "defaultBody": "尚未建立角色。請先至角色權限頁建立。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/RoleAssignmentPanel.tsx",
        "line": 76,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d2dbda796acda64b2f65",
    "label": "以客戶打包完成的每一個最後出貨包為單位，外箱材積重與整包總實重取較高者；",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "以客戶打包完成的每一個最後出貨包為單位，外箱材積重與整包總實重取較高者；不是來源商品逐件計費。",
    "defaultBody": "以客戶打包完成的每一個最後出貨包為單位，外箱材積重與整包總實重取較高者；不是來源商品逐件計費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 51,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f348aa5453d83069cdf5",
    "label": "專用海快入口每公斤單價 (TWD/kg)",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "專用海快入口每公斤單價 (TWD/kg)",
    "defaultBody": "專用海快入口每公斤單價 (TWD/kg)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a12824513aee2f54259",
    "label": "整筆海快最低計費重量 (kg)",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "整筆海快最低計費重量 (kg)",
    "defaultBody": "整筆海快最低計費重量 (kg)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2602236109c3dfafc25c",
    "label": "目前沿用原最低運費 NT$",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目前沿用原最低運費 NT$",
    "defaultBody": "目前沿用原最低運費 NT$",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.be223fd6358c87f423f6",
    "label": "套用整筆5kg低消（不儲存）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "套用整筆5kg低消（不儲存）",
    "defaultBody": "套用整筆5kg低消（不儲存）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 78,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a67afebd918fb915fc0f",
    "label": "低消只套整筆海快一次，以最低公斤數 × 共用每公斤單價換算，取代原最低金",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "低消只套整筆海快一次，以最低公斤數 × 共用每公斤單價換算，取代原最低金額；各外箱仍以實重與材積重取高計費。單價及其他費率不變。",
    "defaultBody": "低消只套整筆海快一次，以最低公斤數 × 共用每公斤單價換算，取代原最低金額；各外箱仍以實重與材積重取高計費。單價及其他費率不變。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c5d1e6608b3c2ef85cf7",
    "label": "海快計費邏輯（以下為尚待保存的共用規則）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "海快計費邏輯（以下為尚待保存的共用規則）",
    "defaultBody": "海快計費邏輯（以下為尚待保存的共用規則）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.99264c0083d4b1417144",
    "label": "1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(cm) ÷",
    "defaultBody": "1. 計費重量 = max(最後外箱長(cm) × 寬(cm) × 高(cm) ÷ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 86,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0321fc8fa3b33cc47f18",
    "label": "，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用既有進位。",
    "defaultBody": "，整包總實重(kg))，每包運費 = 計費重量 × 現有每公斤單價；沿用既有進位。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 86,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.38d7c2dd18272e60db54",
    "label": "2. 每一最後出貨包整包實重 <",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "2. 每一最後出貨包整包實重 <",
    "defaultBody": "2. 每一最後出貨包整包實重 < ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.773c804c64f80528f664",
    "label": "一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。",
    "defaultBody": "一次；等於門檻不加。不逐包內原始商品加收，也不把不同出貨包重量合計免收。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1c81b552f9987a0fbea4",
    "label": "3. 單一最後出貨包整包實重 ≤",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "3. 單一最後出貨包整包實重 ≤",
    "defaultBody": "3. 單一最後出貨包整包實重 ≤ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0d79df5b3f730235a057",
    "label": "kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。",
    "defaultBody": "kg；超過拒絕海快出貨包，請拆包或聯絡客服，不套用家具超重費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cbceb24b4538cafd16e2",
    "label": "4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷",
    "defaultBody": "4. 最後外箱材數 = 最後外箱長 × 寬 × 高 ÷ ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 89,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.da78f737cbaa762f7be6",
    "label": "；材與材積重 kg 分開。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "；材與材積重 kg 分開。",
    "defaultBody": "；材與材積重 kg 分開。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 89,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a9469e4417eb74347991",
    "label": "5. 整筆最低公斤數不逐箱重複收取；偏遠費另計，歷史費用不重新計算，家具",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "5. 整筆最低公斤數不逐箱重複收取；偏遠費另計，歷史費用不重新計算，家具設定不變。",
    "defaultBody": "5. 整筆最低公斤數不逐箱重複收取；偏遠費另計，歷史費用不重新計算，家具設定不變。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1b84f378648312fb6a17",
    "label": "來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫核對最後外箱及含外箱／包材的整包總實重。",
    "defaultBody": "來源商品外箱體積不能加總冒充最後外箱。客戶估填只能作預估，正式結算須倉庫核對最後外箱及含外箱／包材的整包總實重。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.16aa635d911efd9756a9",
    "label": "確認套用本次海快規則草稿",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確認套用本次海快規則草稿",
    "defaultBody": "確認套用本次海快規則草稿",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.afb4912b79c6915be262",
    "label": "kg（含）；最後外箱超過",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "kg（含）；最後外箱超過",
    "defaultBody": "kg（含）；最後外箱超過 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 100,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3b99a81538ff2a971343",
    "label": "材才提醒新竹貨運如收轉板費實報實銷。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "材才提醒新竹貨運如收轉板費實報實銷。",
    "defaultBody": "材才提醒新竹貨運如收轉板費實報實銷。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 100,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5f02ea8223f84d3086cf",
    "label": "僅套入以上五項共用規則草稿，不修改每公斤單價、低消、材換算除數、其他家具",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅套入以上五項共用規則草稿，不修改每公斤單價、低消、材換算除數、其他家具常數或品類覆寫。套用後仍須按「儲存海快費率」才會保存。",
    "defaultBody": "僅套入以上五項共用規則草稿，不修改每公斤單價、低消、材換算除數、其他家具常數或品類覆寫。套用後仍須按「儲存海快費率」才會保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/SeaExpressAdminSettings.tsx",
        "line": 101,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2536a3340ce50279d0d5",
    "label": "用會員編號、姓名或物流單號查詢本倉全部包裹。先選作業倉，再選一件核對照片",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "用會員編號、姓名或物流單號查詢本倉全部包裹。先選作業倉，再選一件核對照片與原箱；查件不會入庫或更正歸戶。",
    "defaultBody": "用會員編號、姓名或物流單號查詢本倉全部包裹。先選作業倉，再選一件核對照片與原箱；查件不會入庫或更正歸戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 259,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.8c55faa5225251a5af63",
    "label": "貨架位置關鍵字（獨立搜尋）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "貨架位置關鍵字（獨立搜尋）",
    "defaultBody": "貨架位置關鍵字（獨立搜尋）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 310,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1c487c47088ee3c3319d",
    "label": "本倉符合條件的位置（最多 20 個；不是只查當頁）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "本倉符合條件的位置（最多 20 個；不是只查當頁）",
    "defaultBody": "本倉符合條件的位置（最多 20 個；不是只查當頁）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 313,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.97d9c8ab8b9b30629172",
    "label": "貨架與會員／物流條件同時成立才顯示。%、_ 及反斜線只按文字搜尋。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "貨架與會員／物流條件同時成立才顯示。%、_ 及反斜線只按文字搜尋。",
    "defaultBody": "貨架與會員／物流條件同時成立才顯示。%、_ 及反斜線只按文字搜尋。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 314,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.344798deaef4b5814025",
    "label": "只顯示您目前有權查看的作業倉，不限待入庫包裹。掃描器送出 Enter 後",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "只顯示您目前有權查看的作業倉，不限待入庫包裹。掃描器送出 Enter 後查詢，查件不會入庫，也不會更正會員歸戶。",
    "defaultBody": "只顯示您目前有權查看的作業倉，不限待入庫包裹。掃描器送出 Enter 後查詢，查件不會入庫，也不會更正會員歸戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 318,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8cc2d59aee706edaf0d",
    "label": "本倉沒有符合的包裹，請核對會員、物流及貨架條件。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "本倉沒有符合的包裹，請核對會員、物流及貨架條件。",
    "defaultBody": "本倉沒有符合的包裹，請核對會員、物流及貨架條件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 351,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ebc60aef3517b8bff291",
    "label": "請選一件查看照片與原箱，沒有自動替您挑件。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "請選一件查看照片與原箱，沒有自動替您挑件。",
    "defaultBody": "請選一件查看照片與原箱，沒有自動替您挑件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 357,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.749c38240b050f026342",
    "label": "已找到包裹；請核對物流單號、會員與箱數。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "已找到包裹；請核對物流單號、會員與箱數。",
    "defaultBody": "已找到包裹；請核對物流單號、會員與箱數。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 364,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4e10bfa1f533d12cf79",
    "label": "建立時間（非入庫時間）：",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "建立時間（非入庫時間）：",
    "defaultBody": "建立時間（非入庫時間）：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 452,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cb43d69f381bcc780a57",
    "label": "此包裹尚無入庫照片或商品照片",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "此包裹尚無入庫照片或商品照片",
    "defaultBody": "此包裹尚無入庫照片或商品照片",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 580,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.009cf15e497c199b176f",
    "label": "選作業倉，再輸入會員編號、姓名或物流單號",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "選作業倉，再輸入會員編號、姓名或物流單號",
    "defaultBody": "選作業倉，再輸入會員編號、姓名或物流單號",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 599,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7232778dc1bf081962c4",
    "label": "支援條碼掃描器直接掃描輸入",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "支援條碼掃描器直接掃描輸入",
    "defaultBody": "支援條碼掃描器直接掃描輸入",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseFind.tsx",
        "line": 600,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.33e92376b4da59a4983b",
    "label": "更正所屬會員（管理員選填）",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "更正所屬會員（管理員選填）",
    "defaultBody": "更正所屬會員（管理員選填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 403,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2feff528deb30384fc4a",
    "label": "）。先核對會員編號／姓名，再填更正原因。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "）。先核對會員編號／姓名，再填更正原因。",
    "defaultBody": "）。先核對會員編號／姓名，再填更正原因。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 475,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8b243c238518c23eda70",
    "label": "此為既有到貨照片功能；開箱作業照片請使用倉庫作業頁，不能把本機預覽當作已",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "此為既有到貨照片功能；開箱作業照片請使用倉庫作業頁，不能把本機預覽當作已保存證據。",
    "defaultBody": "此為既有到貨照片功能；開箱作業照片請使用倉庫作業頁，不能把本機預覽當作已保存證據。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 481,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e34e208a98b5936dae2f",
    "label": "照片尚未成功保存；請移除照片後繼續，或重新選取照片。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "照片尚未成功保存；請移除照片後繼續，或重新選取照片。",
    "defaultBody": "照片尚未成功保存；請移除照片後繼續，或重新選取照片。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 687,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.62c8c37431d047af1bb7",
    "label": "填寫實際到貨資料後登記待認領；須經會員認領審核，不能直接歸戶。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "填寫實際到貨資料後登記待認領；須經會員認領審核，不能直接歸戶。",
    "defaultBody": "填寫實際到貨資料後登記待認領；須經會員認領審核，不能直接歸戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 825,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5947fd86dd6e1781cf32",
    "label": "未預報包裹一律登記為「待認領」，不會直接指定會員或計費類別。請在既有包裹",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "未預報包裹一律登記為「待認領」，不會直接指定會員或計費類別。請在既有包裹認領流程核對後處理。",
    "defaultBody": "未預報包裹一律登記為「待認領」，不會直接指定會員或計費類別。請在既有包裹認領流程核對後處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 831,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0362e2e6e38e732f4d08",
    "label": "位置可選填，不需要先建立貨架。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "位置可選填，不需要先建立貨架。",
    "defaultBody": "位置可選填，不需要先建立貨架。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 836,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.67de05233594d153eaff",
    "label": "照片尚未成功保存；請重新選取或移除後繼續。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "照片尚未成功保存；請重新選取或移除後繼續。",
    "defaultBody": "照片尚未成功保存；請重新選取或移除後繼續。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 971,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7a0042c743bad321d213",
    "label": "拍下或選取物流條碼照片，核對後入庫。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "拍下或選取物流條碼照片，核對後入庫。",
    "defaultBody": "拍下或選取物流條碼照片，核對後入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 1539,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.785a2fec8a20abd2acbf",
    "label": "— 只辨識與查詢，每件仍須人工核對確認，不會自動入庫。",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "— 只辨識與查詢，每件仍須人工核對確認，不會自動入庫。",
    "defaultBody": "— 只辨識與查詢，每件仍須人工核對確認，不會自動入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 1555,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8b0e3c43eecc53d39e00",
    "label": "將開啟全螢幕相機，對準條碼即可自動識別",
    "group": "倉庫作業",
    "audience": "admin",
    "defaultTitle": "將開啟全螢幕相機，對準條碼即可自動識別",
    "defaultBody": "將開啟全螢幕相機，對準條碼即可自動識別",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/WarehouseScan.tsx",
        "line": 1699,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3f64f30000e5db4e6b1c",
    "label": "銀行帳戶沿用「系統設定 → 銀行帳戶」，此處不另建帳戶資料。關閉商城不影",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "銀行帳戶沿用「系統設定 → 銀行帳戶」，此處不另建帳戶資料。關閉商城不影響既有訂單紀錄。",
    "defaultBody": "銀行帳戶沿用「系統設定 → 銀行帳戶」，此處不另建帳戶資料。關閉商城不影響既有訂單紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/CommerceSettings.tsx",
        "line": 113,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c803f4d44b54d743f8f2",
    "label": "建立會員預報後，須由倉庫實際掃碼才入庫；後續集運另計。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "建立會員預報後，須由倉庫實際掃碼才入庫；後續集運另計。",
    "defaultBody": "建立會員預報後，須由倉庫實際掃碼才入庫；後續集運另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 125,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a167d98173b0d0adb72e",
    "label": "售價已含物流；偏遠、上樓、組裝另行報價，不重收已含運費。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "售價已含物流；偏遠、上樓、組裝另行報價，不重收已含運費。",
    "defaultBody": "售價已含物流；偏遠、上樓、組裝另行報價，不重收已含運費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 135,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cd5a09d3520e19783d60",
    "label": "直送台灣收件快照缺失，請聯絡客服核對；不猜填收件地址。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "直送台灣收件快照缺失，請聯絡客服核對；不猜填收件地址。",
    "defaultBody": "直送台灣收件快照缺失，請聯絡客服核對；不猜填收件地址。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1a2fd1b54507d691fdec",
    "label": "尚未報價；未知費用不視為零。無附加費也須明確報價 0 元，由客戶同意。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "尚未報價；未知費用不視為零。無附加費也須明確報價 0 元，由客戶同意。",
    "defaultBody": "尚未報價；未知費用不視為零。無附加費也須明確報價 0 元，由客戶同意。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 231,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.686a249525121c21b537",
    "label": "歷史品項登記配送／分批出貨",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "歷史品項登記配送／分批出貨",
    "defaultBody": "歷史品項登記配送／分批出貨",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 297,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.39a6457c0aff685a49f2",
    "label": "選擇本批配送品項（依訂單品項整筆配送）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "選擇本批配送品項（依訂單品項整筆配送）",
    "defaultBody": "選擇本批配送品項（依訂單品項整筆配送）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 334,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.20b69816a197bd8bec3c",
    "label": "確認此批次全部配送已完成，並結案？",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "確認此批次全部配送已完成，並結案？",
    "defaultBody": "確認此批次全部配送已完成，並結案？",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 378,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b683ce2e12cbc356ff3a",
    "label": "歷史貨態未提供；僅顯示既有配送紀錄，不推測製作、到倉或送達時間。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "歷史貨態未提供；僅顯示既有配送紀錄，不推測製作、到倉或送達時間。",
    "defaultBody": "歷史貨態未提供；僅顯示既有配送紀錄，不推測製作、到倉或送達時間。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 411,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e03fdadc97ff0a877b8d",
    "label": "品項貨態與配送分支不一致，請重新載入核對。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "品項貨態與配送分支不一致，請重新載入核對。",
    "defaultBody": "品項貨態與配送分支不一致，請重新載入核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 413,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.459a1719532639663f47",
    "label": "中國到倉 ≠ 掃碼入庫 ≠ 台灣收貨完成。入庫須由倉庫實際掃碼作業登記。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "中國到倉 ≠ 掃碼入庫 ≠ 台灣收貨完成。入庫須由倉庫實際掃碼作業登記。",
    "defaultBody": "中國到倉 ≠ 掃碼入庫 ≠ 台灣收貨完成。入庫須由倉庫實際掃碼作業登記。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 417,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2f4b12a60a5393b0fc62",
    "label": "歷史品項缺新貨態證據，不開放任意遷移；沿用既有追蹤與來源核對。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "歷史品項缺新貨態證據，不開放任意遷移；沿用既有追蹤與來源核對。",
    "defaultBody": "歷史品項缺新貨態證據，不開放任意遷移；沿用既有追蹤與來源核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 557,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4b3940907b84f3872412",
    "label": "逐品項相鄰貨態／分批登記",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "逐品項相鄰貨態／分批登記",
    "defaultBody": "逐品項相鄰貨態／分批登記",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 559,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1a77ece8511003ba22d9",
    "label": "只操作選取的完整品項，不拆同一品項數量；伺服器再驗權限、付款、revis",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只操作選取的完整品項，不拆同一品項數量；伺服器再驗權限、付款、revision、證據、來源同倉。服務不支援或資料衝突時會拒絕，不會略過貨態。",
    "defaultBody": "只操作選取的完整品項，不拆同一品項數量；伺服器再驗權限、付款、revision、證據、來源同倉。服務不支援或資料衝突時會拒絕，不會略過貨態。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 560,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c9f180bd50a097059b6a",
    "label": "沒有可採用此步驟的品項；不略過中間貨態。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沒有可採用此步驟的品項；不略過中間貨態。",
    "defaultBody": "沒有可採用此步驟的品項；不略過中間貨態。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 563,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bdbcf16a6b7499437428",
    "label": "送倉派送須一次選一品項、填該品項物流單號，建立同倉會員來源預報。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "送倉派送須一次選一品項、填該品項物流單號，建立同倉會員來源預報。",
    "defaultBody": "送倉派送須一次選一品項、填該品項物流單號，建立同倉會員來源預報。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 567,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a8f42f745381975cfb8d",
    "label": "。任何品項版本／證據不符全批拒絕，不作部分成功。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "。任何品項版本／證據不符全批拒絕，不作部分成功。",
    "defaultBody": "。任何品項版本／證據不符全批拒絕，不作部分成功。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 569,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ae6132a82b063e3c7a51",
    "label": "僅查核原請求結果；未確認前保持鎖定，不重送登記。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅查核原請求結果；未確認前保持鎖定，不重送登記。",
    "defaultBody": "僅查核原請求結果；未確認前保持鎖定，不重送登記。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/FulfillmentGroup.tsx",
        "line": 570,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.12647990fb58763ea88d",
    "label": "只供核對海外實際出庫原證據；一般送達、updatedAt、到倉掃碼都不替",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "只供核對海外實際出庫原證據；一般送達、updatedAt、到倉掃碼都不替代。已出庫只能異常，不回退歷史。",
    "defaultBody": "只供核對海外實際出庫原證據；一般送達、updatedAt、到倉掃碼都不替代。已出庫只能異常，不回退歷史。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallCampaignEvidence.tsx",
        "line": 14,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c4a618cf987284d423fb",
    "label": "本款非原線上付款，或無目前有效的完整財務權限；銀行款維持原人工財務鏈，本",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "本款非原線上付款，或無目前有效的完整財務權限；銀行款維持原人工財務鏈，本頁不代造退款證據。",
    "defaultBody": "本款非原線上付款，或無目前有效的完整財務權限；銀行款維持原人工財務鏈，本頁不代造退款證據。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 40,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.93e7346c2c124fc4732e",
    "label": "原付款資料不一致，請重新讀取原訂單。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原付款資料不一致，請重新讀取原訂單。",
    "defaultBody": "原付款資料不一致，請重新讀取原訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 42,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.51a95cb9458d4b4ffa7b",
    "label": "須已核准、全部出貨商品實收、無多付款／部分退款，發票 NONE 或有真作",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "須已核准、全部出貨商品實收、無多付款／部分退款，發票 NONE 或有真作廢證據，伺服器將再次核對。",
    "defaultBody": "須已核准、全部出貨商品實收、無多付款／部分退款，發票 NONE 或有真作廢證據，伺服器將再次核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e0aef731ed0738c84447",
    "label": "核對並首次派送原全額退款",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對並首次派送原全額退款",
    "defaultBody": "核對並首次派送原全額退款",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06277eecfcee4a953acf",
    "label": "先核准退貨並登記實收；本卡不會自行建立退貨單。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "先核准退貨並登記實收；本卡不會自行建立退貨單。",
    "defaultBody": "先核准退貨並登記實收；本卡不會自行建立退貨單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bf405401e500adc7476b",
    "label": "本次曾嘗試送出，請只重新讀取原狀態，勿再派送。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "本次曾嘗試送出，請只重新讀取原狀態，勿再派送。",
    "defaultBody": "本次曾嘗試送出，請只重新讀取原狀態，勿再派送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallOriginalRefundStatus.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cdd2606e491661df392c",
    "label": "核准不等於已退款。已出貨商品須逐件實收，發票須 NONE 或有原商家確認",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "核准不等於已退款。已出貨商品須逐件實收，發票須 NONE 或有原商家確認整張作廢證據；部分退款、多付款及活動商品仍按原限制。",
    "defaultBody": "核准不等於已退款。已出貨商品須逐件實收，發票須 NONE 或有原商家確認整張作廢證據；部分退款、多付款及活動商品仍按原限制。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallReturnWorkflow.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.184c1fef37ffc30b011f",
    "label": "退貨審核須目前有效的商城訂單管理權限；請重新讀取權限與原訂單。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "退貨審核須目前有效的商城訂單管理權限；請重新讀取權限與原訂單。",
    "defaultBody": "退貨審核須目前有效的商城訂單管理權限；請重新讀取權限與原訂單。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallReturnWorkflow.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4f1ce8337a1d5e022ef4",
    "label": "只勾選已真實收到的原出貨品項",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "只勾選已真實收到的原出貨品項",
    "defaultBody": "只勾選已真實收到的原出貨品項",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/MallReturnWorkflow.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fd52af1c37b2753f65a2",
    "label": "會員完整資料須獨立會員管理權限；本單收件資料依原訂單快照。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "會員完整資料須獨立會員管理權限；本單收件資料依原訂單快照。",
    "defaultBody": "會員完整資料須獨立會員管理權限；本單收件資料依原訂單快照。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 67,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.732336a61fcacca73ad8",
    "label": "送倉配送，無台灣收件資料",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "送倉配送，無台灣收件資料",
    "defaultBody": "送倉配送，無台灣收件資料",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 69,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06971943c7d20f3d06d3",
    "label": "BASE 全額核准與所有附加費確定、補款核准後，伺服器自動保留完整訂單開",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "BASE 全額核准與所有附加費確定、補款核准後，伺服器自動保留完整訂單開票意圖。外部未確認不撤銷已核款結果；請核對下方發票與操作紀錄。",
    "defaultBody": "BASE 全額核准與所有附加費確定、補款核准後，伺服器自動保留完整訂單開票意圖。外部未確認不撤銷已核款結果；請核對下方發票與操作紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8a50ed4cdef095da201d",
    "label": "原退款查核須目前有效的完整財務管理員；倉庫履約不代查或派送退款。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原退款查核須目前有效的完整財務管理員；倉庫履約不代查或派送退款。",
    "defaultBody": "原退款查核須目前有效的完整財務管理員；倉庫履約不代查或派送退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3f3ba93cc287a0d8b1a7",
    "label": "新商城發票仍使用「商品一批」；原規格見購買明細附件，歷史已開發票不改寫。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "新商城發票仍使用「商品一批」；原規格見購買明細附件，歷史已開發票不改寫。企業抬頭是買方，不是商品品名。未知／查無／超期只查原商家、原 key；已配號永不再次開立",
    "defaultBody": "新商城發票仍使用「商品一批」；原規格見購買明細附件，歷史已開發票不改寫。企業抬頭是買方，不是商品品名。未知／查無／超期只查原商家、原 key；已配號永不再次開立。小數金額不湊整數，交財務處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1c190277e6d818693e6b",
    "label": "發票同步及財務操作須獨立發票權限；核款職務不因此取得任意開票權限。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "發票同步及財務操作須獨立發票權限；核款職務不因此取得任意開票權限。",
    "defaultBody": "發票同步及財務操作須獨立發票權限；核款職務不因此取得任意開票權限。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6e4263d929342bb9ba96",
    "label": "結果不明，只同步原單；查無或超期不代表未開票。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "結果不明，只同步原單；查無或超期不代表未開票。",
    "defaultBody": "結果不明，只同步原單；查無或超期不代表未開票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 127,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.31dde414033655701b25",
    "label": "有未送出／可靠拒絕紀錄。須由財務使用原 key 與意圖版本的受控流程，不",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "有未送出／可靠拒絕紀錄。須由財務使用原 key 與意圖版本的受控流程，不以此頁的狀態同步重送。",
    "defaultBody": "有未送出／可靠拒絕紀錄。須由財務使用原 key 與意圖版本的受控流程，不以此頁的狀態同步重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 128,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.880ac698c8162a0b126d",
    "label": "需財務處理；不修改應收款湊整數、不盲目開票。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "需財務處理；不修改應收款湊整數、不盲目開票。",
    "defaultBody": "需財務處理；不修改應收款湊整數、不盲目開票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 129,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f995682a97f86d011e10",
    "label": "。本頁不提供退款；逐項折讓需完整原品項來源及商城專用接口，不能自由填品名",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "。本頁不提供退款；逐項折讓需完整原品項來源及商城專用接口，不能自由填品名。",
    "defaultBody": "。本頁不提供退款；逐項折讓需完整原品項來源及商城專用接口，不能自由填品名。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 130,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.11ad5c34d0c56ea75283",
    "label": "二次確認原發票及原因；結果不明保留原申請，不重開、不退款。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "二次確認原發票及原因；結果不明保留原申請，不重開、不退款。",
    "defaultBody": "二次確認原發票及原因；結果不明保留原申請，不重開、不退款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 133,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8889f265e5db2abff33",
    "label": "帳戶已移除；訂單與財務紀錄依規定保留。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "帳戶已移除；訂單與財務紀錄依規定保留。",
    "defaultBody": "帳戶已移除；訂單與財務紀錄依規定保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 142,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.78093fe6cfc0a11792bb",
    "label": "找不到會員資料 · 會員識別",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "找不到會員資料 · 會員識別",
    "defaultBody": "找不到會員資料 · 會員識別 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/OrderDetail.tsx",
        "line": 142,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.45bebdec8a476df1c725",
    "label": "請先儲存商品及新規格，取得伺服器SKU ID與revision；回到清單",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "請先儲存商品及新規格，取得伺服器SKU ID與revision；回到清單再逐SKU設定雙配送活動及（有獨立權限時）私有成本。",
    "defaultBody": "請先儲存商品及新規格，取得伺服器SKU ID與revision；回到清單再逐SKU設定雙配送活動及（有獨立權限時）私有成本。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ProductEditor.tsx",
        "line": 127,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4d6cd054952fb05f0e26",
    "label": "商品儲存不等於成本或活動已儲存。新規格尚無ID，不提供假設定入口；任何失",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "商品儲存不等於成本或活動已儲存。新規格尚無ID，不提供假設定入口；任何失敗須明確處理，不以0代填成本。",
    "defaultBody": "商品儲存不等於成本或活動已儲存。新規格尚無ID，不提供假設定入口；任何失敗須明確處理，不以0代填成本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ProductEditor.tsx",
        "line": 131,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4854c109bc91dc4527ea",
    "label": "送倉價：商品＋工廠到指定倉庫的派送費；後續集運另計。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "送倉價：商品＋工廠到指定倉庫的派送費；後續集運另計。",
    "defaultBody": "送倉價：商品＋工廠到指定倉庫的派送費；後續集運另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ProductEditor.tsx",
        "line": 135,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a322b2746da6e6da3c38",
    "label": "直送台灣價：商品＋已含物流全包；偏遠、上樓、組裝由客服另行確認報價。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "直送台灣價：商品＋已含物流全包；偏遠、上樓、組裝由客服另行確認報價。",
    "defaultBody": "直送台灣價：商品＋已含物流全包；偏遠、上樓、組裝由客服另行確認報價。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ProductEditor.tsx",
        "line": 137,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5691e2a653b1967b010b",
    "label": "既有規格須停用保留，不可刪除已成立訂單的商品關聯。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "既有規格須停用保留，不可刪除已成立訂單的商品關聯。",
    "defaultBody": "既有規格須停用保留，不可刪除已成立訂單的商品關聯。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ProductEditor.tsx",
        "line": 293,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dca16016fadfd8259156",
    "label": "核准申請不代表已退款。已出貨商品須實際收回，才可登記回庫。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "核准申請不代表已退款。已出貨商品須實際收回，才可登記回庫。",
    "defaultBody": "核准申請不代表已退款。已出貨商品須實際收回，才可登記回庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ReturnReview.tsx",
        "line": 222,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ce51e376640055c68f7",
    "label": "請先完成銀行退款，再登記金額與交易參考。本操作不會自動從銀行退款，不可超",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "請先完成銀行退款，再登記金額與交易參考。本操作不會自動從銀行退款，不可超過已核准實收",
    "defaultBody": "請先完成銀行退款，再登記金額與交易參考。本操作不會自動從銀行退款，不可超過已核准實收",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ReturnReview.tsx",
        "line": 278,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d7e9a3746008a6926343",
    "label": "已開發票須先於商城財務入口完成整張作廢確認；折讓不代表整單作廢。不論是否",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "已開發票須先於商城財務入口完成整張作廢確認；折讓不代表整單作廢。不論是否勾選回庫，退款完成後原送倉包裹均不可再集運。",
    "defaultBody": "已開發票須先於商城財務入口完成整張作廢確認；折讓不代表整單作廢。不論是否勾選回庫，退款完成後原送倉包裹均不可再集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ReturnReview.tsx",
        "line": 281,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9692c05f049af0c1ba6a",
    "label": "本次確認回庫品項（可不選）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "本次確認回庫品項（可不選）",
    "defaultBody": "本次確認回庫品項（可不選）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ReturnReview.tsx",
        "line": 312,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.54d3dea7305ecb128638",
    "label": "僅列未出貨或已實收退貨、且尚未釋放／回庫的品項；回庫不會重複增加庫存。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅列未出貨或已實收退貨、且尚未釋放／回庫的品項；回庫不會重複增加庫存。",
    "defaultBody": "僅列未出貨或已實收退貨、且尚未釋放／回庫的品項；回庫不會重複增加庫存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/ReturnReview.tsx",
        "line": 314,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e1ddd5890488cd091040",
    "label": "歷史未完整記錄，不能還原缺失的派送結果。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "歷史未完整記錄，不能還原缺失的派送結果。",
    "defaultBody": "歷史未完整記錄，不能還原缺失的派送結果。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMInvoiceReview.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5a21ce4cbf4c0e28f37b",
    "label": "已核對原票面與實際核款依據，確認以上原因",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "已核對原票面與實際核款依據，確認以上原因",
    "defaultBody": "已核對原票面與實際核款依據，確認以上原因",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMInvoiceReview.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.43d9283c308a172d1e55",
    "label": "只使用原商家、原識別與原內容；不改票面，不建立第二張。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "只使用原商家、原識別與原內容；不改票面，不建立第二張。",
    "defaultBody": "只使用原商家、原識別與原內容；不改票面，不建立第二張。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMInvoiceReview.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2cfb689a743bc5d7eb07",
    "label": "僅查詢保存的交易資料，不核款、調價、履約、收貨、退款或開票。共用集運費只",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅查詢保存的交易資料，不核款、調價、履約、收貨、退款或開票。共用集運費只列在集運，不分攤至商城訂單。",
    "defaultBody": "僅查詢保存的交易資料，不核款、調價、履約、收貨、退款或開票。共用集運費只列在集運，不分攤至商城訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c5fd206293094d7410d1",
    "label": "明確包含目前 SKU 參考成本（不是成交實支）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "明確包含目前 SKU 參考成本（不是成交實支）",
    "defaultBody": "明確包含目前 SKU 參考成本（不是成交實支）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e133b535076a9cd6106c",
    "label": "匯出完整篩選 CSV（最多5000筆）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "匯出完整篩選 CSV（最多5000筆）",
    "defaultBody": "匯出完整篩選 CSV（最多5000筆）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c1edc9ae0f16e8f050fd",
    "label": "實際金流成本、人工成本及商城分攤物流費：未知",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "實際金流成本、人工成本及商城分攤物流費：未知",
    "defaultBody": "實際金流成本、人工成本及商城分攤物流費：未知",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fa58cd88ec1a53208886",
    "label": "查看目前 SKU 參考成本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "查看目前 SKU 參考成本",
    "defaultBody": "查看目前 SKU 參考成本",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8cb2fcc32d9b6b3e49cb",
    "label": "目前 SKU 參考成本，非成交實際成本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "目前 SKU 參考成本，非成交實際成本",
    "defaultBody": "目前 SKU 參考成本，非成交實際成本",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2db26fe10e638e45f0f1",
    "label": "採購實支、人工及實際承運成本未知；不提供毛利或假成本合計。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "採購實支、人工及實際承運成本未知；不提供毛利或假成本合計。",
    "defaultBody": "採購實支、人工及實際承運成本未知；不提供毛利或假成本合計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v394/WMReconciliation.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17cd48fa41bc3e7befc1",
    "label": "缺少成本回應，未以零代填。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "缺少成本回應，未以零代填。",
    "defaultBody": "缺少成本回應，未以零代填。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.28e8a1d4ab31873d51bf",
    "label": "。空白保存為 NULL，明確 0 才代表免費。僅內部估算，完全不更改售價",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "。空白保存為 NULL，明確 0 才代表免費。僅內部估算，完全不更改售價。",
    "defaultBody": "。空白保存為 NULL，明確 0 才代表免費。僅內部估算，完全不更改售價。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 151,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0e36c981064e91a407d",
    "label": "三項CNY合計 × 匯率 ＋ 赴台TWD；總額以未四捨五入每件值乘數量，",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "三項CNY合計 × 匯率 ＋ 赴台TWD；總額以未四捨五入每件值乘數量，最後取TWD兩位。",
    "defaultBody": "三項CNY合計 × 匯率 ＋ 赴台TWD；總額以未四捨五入每件值乘數量，最後取TWD兩位。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 202,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6ee8d4ceb27d5372e904",
    "label": "估算不完整（NULL），尚缺：",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "估算不完整（NULL），尚缺：",
    "defaultBody": "估算不完整（NULL），尚缺：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 208,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.399ac6bb44790a8335e8",
    "label": "。總額未計算，不默算0。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "。總額未計算，不默算0。",
    "defaultBody": "。總額未計算，不默算0。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 210,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.35c8df5608be104481bb",
    "label": "；未宣稱儲存成功。若版號衝突請重新載入並重填。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "；未宣稱儲存成功。若版號衝突請重新載入並重填。",
    "defaultBody": "；未宣稱儲存成功。若版號衝突請重新載入並重填。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 216,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9cd304d55f215a4a841f",
    "label": "缺少活動回應，不能提交。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "缺少活動回應，不能提交。",
    "defaultBody": "缺少活動回應，不能提交。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 269,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.136a7152c12f31e414dd",
    "label": "原價不覆寫；開始包含、結束不包含（UTC半開期間）。畫面使用台灣時間，儲",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "原價不覆寫；開始包含、結束不包含（UTC半開期間）。畫面使用台灣時間，儲存轉UTC。同SKU同配送啟用活動不可重疊。",
    "defaultBody": "原價不覆寫；開始包含、結束不包含（UTC半開期間）。畫面使用台灣時間，儲存轉UTC。同SKU同配送啟用活動不可重疊。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 282,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.eb7174627d31ceea52e2",
    "label": "尚無活動；依原雙售價販售。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "尚無活動；依原雙售價販售。",
    "defaultBody": "尚無活動；依原雙售價販售。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 298,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.22380c90bec34fc6fb62",
    "label": "。未儲存活動；請處理錯誤或重新載入版本。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "。未儲存活動；請處理錯誤或重新載入版本。",
    "defaultBody": "。未儲存活動；請處理錯誤或重新載入版本。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productSpecialForms.tsx",
        "line": 508,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.29979bf5af1817b5c1dd",
    "label": "原值 → 新值；版本與預留量將在提交交易再次檢查。任何一筆錯誤，全批不寫",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "原值 → 新值；版本與預留量將在提交交易再次檢查。任何一筆錯誤，全批不寫入，不會部分成功。",
    "defaultBody": "原值 → 新值；版本與預留量將在提交交易再次檢查。任何一筆錯誤，全批不寫入，不會部分成功。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productTable.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.71df1cd793204e05337f",
    "label": "全批拒絕；請修正全部錯誤後重新預覽。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "全批拒絕；請修正全部錯誤後重新預覽。",
    "defaultBody": "全批拒絕；請修正全部錯誤後重新預覽。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productTable.tsx",
        "line": 89,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c481749d20d83d9fa704",
    "label": "商品。庫存預設「差額」；選取時凍結原值和雙版號，背景重載不自動合併。圖片",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "商品。庫存預設「差額」；選取時凍結原值和雙版號，背景重載不自動合併。圖片、影片、描述、倉、活動與成本使用專用編輯器。",
    "defaultBody": "商品。庫存預設「差額」；選取時凍結原值和雙版號，背景重載不自動合併。圖片、影片、描述、倉、活動與成本使用專用編輯器。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productTable.tsx",
        "line": 264,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0170d98192b31a5e501d",
    "label": "套用到已選SKU草稿（未儲存）",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "套用到已選SKU草稿（未儲存）",
    "defaultBody": "套用到已選SKU草稿（未儲存）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productTable.tsx",
        "line": 353,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f345d88f5616a1aa1278",
    "label": "版號或庫存衝突請取消並重新載入，不自動合併。",
    "group": "商城",
    "audience": "admin",
    "defaultTitle": "版號或庫存衝突請取消並重新載入，不自動合併。",
    "defaultBody": "版號或庫存衝突請取消並重新載入，不自動合併。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v397/productTable.tsx",
        "line": 383,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b694536b859eb96f3982",
    "label": "僅修改商品與照片證據，不經此入口歸戶、改貨態或計價；保存會更新案件版本，",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "僅修改商品與照片證據，不經此入口歸戶、改貨態或計價；保存會更新案件版本，審核必須使用最新資料。",
    "defaultBody": "僅修改商品與照片證據，不經此入口歸戶、改貨態或計價；保存會更新案件版本，審核必須使用最新資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ActiveClaimEditPanel.tsx",
        "line": 101,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0202ec521757a4706282",
    "label": "案件版本已改變，請載入最新內容；不可提交舊表單。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件版本已改變，請載入最新內容；不可提交舊表單。",
    "defaultBody": "案件版本已改變，請載入最新內容；不可提交舊表單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ActiveClaimEditPanel.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.969df2521b89a5b428bd",
    "label": "結果尚未確認，請查詢原操作保存紀錄；不自動重送，也不把目前內容相同當作本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "結果尚未確認，請查詢原操作保存紀錄；不自動重送，也不把目前內容相同當作本次已成功。查無紀錄不代表未送出。",
    "defaultBody": "結果尚未確認，請查詢原操作保存紀錄；不自動重送，也不把目前內容相同當作本次已成功。查無紀錄不代表未送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ActiveClaimEditPanel.tsx",
        "line": 125,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cb775259735b98b1ee5a",
    "label": "計費審核與入庫：選擇正式計費類別後，完成計費審核並入庫；駁回會退回補充資",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "計費審核與入庫：選擇正式計費類別後，完成計費審核並入庫；駁回會退回補充資料。待審核不等於已核准，不可直接打包。",
    "defaultBody": "計費審核與入庫：選擇正式計費類別後，完成計費審核並入庫；駁回會退回補充資料。待審核不等於已核准，不可直接打包。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimActionPanel.tsx",
        "line": 102,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.17f43d9e61c34d9f0ccf",
    "label": "案件資料不符，請重新讀取最新案件。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "案件資料不符，請重新讀取最新案件。",
    "defaultBody": "案件資料不符，請重新讀取最新案件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimActionPanel.tsx",
        "line": 106,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f0d73b2efc9e8628d9e0",
    "label": "會員搜尋暫時無法完成，請重試。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "會員搜尋暫時無法完成，請重試。",
    "defaultBody": "會員搜尋暫時無法完成，請重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimActionPanel.tsx",
        "line": 119,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8eccf2b642b9e4c3ee6",
    "label": "正在確認正式計費設定，未確認前不能核准。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "正在確認正式計費設定，未確認前不能核准。",
    "defaultBody": "正在確認正式計費設定，未確認前不能核准。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimActionPanel.tsx",
        "line": 124,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cb82194b03241d4109d6",
    "label": "成功不等於 LINE 已送達或已讀。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "成功不等於 LINE 已送達或已讀。",
    "defaultBody": "成功不等於 LINE 已送達或已讀。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimActionPanel.tsx",
        "line": 127,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.62c0e073eedb43dc6c89",
    "label": "無精確關聯通知紀錄，結果待確認。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "無精確關聯通知紀錄，結果待確認。",
    "defaultBody": "無精確關聯通知紀錄，結果待確認。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimHistoryPanel.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ffc6d9849fa0dd6edfb1",
    "label": "原生 Push 尚未啟用；不提供人工重寄。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原生 Push 尚未啟用；不提供人工重寄。",
    "defaultBody": "原生 Push 尚未啟用；不提供人工重寄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ClaimHistoryPanel.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.737f875c4cdf481e72e5",
    "label": "LINE 記錄與排程（唯讀）",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "LINE 記錄與排程（唯讀）",
    "defaultBody": "LINE 記錄與排程（唯讀）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 23,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.de756fc2a6fa8542f4d9",
    "label": "頁內已讀不代表 LINE 送達或已讀；原生 Push 尚未啟用。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "頁內已讀不代表 LINE 送達或已讀；原生 Push 尚未啟用。",
    "defaultBody": "頁內已讀不代表 LINE 送達或已讀；原生 Push 尚未啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 24,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fa7e37c8b34f6ff29d83",
    "label": "日誌與排程分開查詢，無精確關聯不能推定某筆日誌有重試排程；查無不代表未送",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "日誌與排程分開查詢，無精確關聯不能推定某筆日誌有重試排程；查無不代表未送出。不提供人工重送。",
    "defaultBody": "日誌與排程分開查詢，無精確關聯不能推定某筆日誌有重試排程；查無不代表未送出。不提供人工重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 25,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.879190189a1aec628845",
    "label": "事件代碼僅接受小寫英文字母與底線，請清除或重新填寫。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "事件代碼僅接受小寫英文字母與底線，請清除或重新填寫。",
    "defaultBody": "事件代碼僅接受小寫英文字母與底線，請清除或重新填寫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.08cbb4ee1b68166bb9da",
    "label": "重新讀取 LINE 診斷",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "重新讀取 LINE 診斷",
    "defaultBody": "重新讀取 LINE 診斷",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 30,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a3662f0bba80ff0aed9",
    "label": "送達／已讀：待確認 · 排程關聯：未確認",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "送達／已讀：待確認 · 排程關聯：未確認",
    "defaultBody": "送達／已讀：待確認 · 排程關聯：未確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 32,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5f0816efda1f5cce2362",
    "label": "送達／已讀：待確認 · 日誌關聯：未確認",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "送達／已讀：待確認 · 日誌關聯：未確認",
    "defaultBody": "送達／已讀：待確認 · 日誌關聯：未確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f9fa963016ceb5fb7533",
    "label": "目前沒有符合條件的 LINE 記錄；不代表未送出。",
    "group": "內容與通知",
    "audience": "admin",
    "defaultTitle": "目前沒有符合條件的 LINE 記錄；不代表未送出。",
    "defaultBody": "目前沒有符合條件的 LINE 記錄；不代表未送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/LineDiagnosticsPanel.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5ee9fe695177426b0751",
    "label": "只將此包裹標記為待補充資訊，不合併其他欄位更動；原會員、照片、倉庫與分箱",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "只將此包裹標記為待補充資訊，不合併其他欄位更動；原會員、照片、倉庫與分箱保持不變。會員須補件送審，審核通過前不可付款或打包。",
    "defaultBody": "只將此包裹標記為待補充資訊，不合併其他欄位更動；原會員、照片、倉庫與分箱保持不變。會員須補件送審，審核通過前不可付款或打包。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PendingInformationPanel.tsx",
        "line": 88,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a7cb6b56b64923cc4287",
    "label": "請確認最新包裹、案件版本、管理權限與原倉。僅無採購來源、無集運關聯的已歸",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "請確認最新包裹、案件版本、管理權限與原倉。僅無採購來源、無集運關聯的已歸戶一般已入庫包裹可標記待補件；資料變動請取消並重新開啟。",
    "defaultBody": "請確認最新包裹、案件版本、管理權限與原倉。僅無採購來源、無集運關聯的已歸戶一般已入庫包裹可標記待補件；資料變動請取消並重新開啟。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PendingInformationPanel.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.52ee532e8c7d97779086",
    "label": "改為待補充資訊，案件版本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "改為待補充資訊，案件版本",
    "defaultBody": "改為待補充資訊，案件版本 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PendingInformationPanel.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f18c4ae3e6e4314ed390",
    "label": "結果尚未確認，可能已保存。請查詢原操作紀錄，勿重送；查無紀錄不代表未送出",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "結果尚未確認，可能已保存。請查詢原操作紀錄，勿重送；查無紀錄不代表未送出。",
    "defaultBody": "結果尚未確認，可能已保存。請查詢原操作紀錄，勿重送；查無紀錄不代表未送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PendingInformationPanel.tsx",
        "line": 97,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a190a1f57a4764ff38de",
    "label": "查詢待補件原操作結果（不重送）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "查詢待補件原操作結果（不重送）",
    "defaultBody": "查詢待補件原操作結果（不重送）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PendingInformationPanel.tsx",
        "line": 97,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f392b9a54a3e9d5334ac",
    "label": "現有職務權限矩陣（唯讀）",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "現有職務權限矩陣（唯讀）",
    "defaultBody": "現有職務權限矩陣（唯讀）",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PermissionMatrixPanel.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.06ebed662e60b15be2d9",
    "label": "以實際角色及啟用狀態顯示；角色自身授權不等於帳號多角色與直接權限聯集。具",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "以實際角色及啟用狀態顯示；角色自身授權不等於帳號多角色與直接權限聯集。具入口資格仍須原後端條件核驗，不代表可立即核款或放行。",
    "defaultBody": "以實際角色及啟用狀態顯示；角色自身授權不等於帳號多角色與直接權限聯集。具入口資格仍須原後端條件核驗，不代表可立即核款或放行。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PermissionMatrixPanel.tsx",
        "line": 12,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4d70c8f265b748b185d",
    "label": "現有動作入口、附加條件及各角色授權",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "現有動作入口、附加條件及各角色授權",
    "defaultBody": "現有動作入口、附加條件及各角色授權",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PermissionMatrixPanel.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7bce59cf250be5c02f0c",
    "label": "沒有已確認的角色資料；不建立預設角色。",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "沒有已確認的角色資料；不建立預設角色。",
    "defaultBody": "沒有已確認的角色資料；不建立預設角色。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PermissionMatrixPanel.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c4fbe1c060d583c52b87",
    "label": "原因、二次確認及稽核要求依各動作原服務；未逐端核實者不推定具備。商城成本",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "原因、二次確認及稽核要求依各動作原服務；未逐端核實者不推定具備。商城成本、發票及履約仍有獨立權限／倉範圍守衛。此頁的退款、錢包、點數、優惠券、刷卡與虛擬帳號未開",
    "defaultBody": "原因、二次確認及稽核要求依各動作原服務；未逐端核實者不推定具備。商城成本、發票及履約仍有獨立權限／倉範圍守衛。此頁的退款、錢包、點數、優惠券、刷卡與虛擬帳號未開放。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/PermissionMatrixPanel.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.537874a598feac90b31d",
    "label": "依已記錄物流異動顯示；讀取時間不代表物流發生時間。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "依已記錄物流異動顯示；讀取時間不代表物流發生時間。",
    "defaultBody": "依已記錄物流異動顯示；讀取時間不代表物流發生時間。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ShipmentDisplay.tsx",
        "line": 5,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4e3faa0801a42a9b5257",
    "label": "客戶可見原因（可不填，不由內部備註推定）",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "客戶可見原因（可不填，不由內部備註推定）",
    "defaultBody": "客戶可見原因（可不填，不由內部備註推定）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ShipmentDisplay.tsx",
        "line": 9,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c4fc93d3b08676e55cbe",
    "label": "內部原因不會自動轉為公開原因；客戶說明僅使用下方明選的受控文字。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "內部原因不會自動轉為公開原因；客戶說明僅使用下方明選的受控文字。",
    "defaultBody": "內部原因不會自動轉為公開原因；客戶說明僅使用下方明選的受控文字。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ShipmentReasonDialog.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aef29ab8b3ab26329778",
    "label": "尚未確認本次操作結果，已停止再次送出。關閉或重讀目前狀態都不能證明本次成",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "尚未確認本次操作結果，已停止再次送出。關閉或重讀目前狀態都不能證明本次成功或未送出；請核對原操作紀錄，不要盲目重送。",
    "defaultBody": "尚未確認本次操作結果，已停止再次送出。關閉或重讀目前狀態都不能證明本次成功或未送出；請核對原操作紀錄，不要盲目重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WA/ShipmentReasonDialog.tsx",
        "line": 81,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4507e16a12c480bcda3e",
    "label": "原品項未完整提供，待財務核對",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原品項未完整提供，待財務核對",
    "defaultBody": "原品項未完整提供，待財務核對",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/InvoiceReviewPanel.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ebf41db92c27c17fbf16",
    "label": "核對紀錄不是配號或未送出證據；未知結果不重開，海快／歷史案件保持封閉並交",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "核對紀錄不是配號或未送出證據；未知結果不重開，海快／歷史案件保持封閉並交接。",
    "defaultBody": "核對紀錄不是配號或未送出證據；未知結果不重開，海快／歷史案件保持封閉並交接。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/InvoiceReviewPanel.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b64a6e1bf8c70b408954",
    "label": "歷史未完整記錄，未提供的結束時間不會補造。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "歷史未完整記錄，未提供的結束時間不會補造。",
    "defaultBody": "歷史未完整記錄，未提供的結束時間不會補造。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/InvoiceReviewPanel.tsx",
        "line": 79,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.84382ad39cfeaaec86d4",
    "label": "已核對原票面、核款與差異",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "已核對原票面、核款與差異",
    "defaultBody": "已核對原票面、核款與差異",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/InvoiceReviewPanel.tsx",
        "line": 84,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3a8545dcf1ba302de55c",
    "label": "再次確認：只追加核對紀錄，不會重新開票或修改款項。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "再次確認：只追加核對紀錄，不會重新開票或修改款項。",
    "defaultBody": "再次確認：只追加核對紀錄，不會重新開票或修改款項。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/InvoiceReviewPanel.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fe3a74b9640cd3d326fc",
    "label": "只核對原發票識別、商家與原票面；未知只查原結果，查無不代表未送出。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "只核對原發票識別、商家與原票面；未知只查原結果，查無不代表未送出。",
    "defaultBody": "只核對原發票識別、商家與原票面；未知只查原結果，查無不代表未送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 50,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.836cdf5c81df814b5c10",
    "label": "已有原結果，不得再次開票。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "已有原結果，不得再次開票。",
    "defaultBody": "已有原結果，不得再次開票。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5a746563b1deedf926fa",
    "label": "服務已確認此原意圖可同 key 受控重送；不變更商家、票面或金額。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "服務已確認此原意圖可同 key 受控重送；不變更商家、票面或金額。",
    "defaultBody": "服務已確認此原意圖可同 key 受控重送；不變更商家、票面或金額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cabd0381ae45269f7eb1",
    "label": "已核對原資料與可靠未送出／拒絕條件",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "已核對原資料與可靠未送出／拒絕條件",
    "defaultBody": "已核對原資料與可靠未送出／拒絕條件",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.260484d8487b2fc46ca5",
    "label": "再次確認：只送出這筆原發票申請。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "再次確認：只送出這筆原發票申請。",
    "defaultBody": "再次確認：只送出這筆原發票申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.63d9c22df192ca2387be",
    "label": "確認同 key 重送原申請",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "確認同 key 重送原申請",
    "defaultBody": "確認同 key 重送原申請",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9f5f5edfb5d4d7cbc27c",
    "label": "目前沒有可安全重送條件，保持封閉並核對／交接；未配號不代表未送出。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "目前沒有可安全重送條件，保持封閉並核對／交接；未配號不代表未送出。",
    "defaultBody": "目前沒有可安全重送條件，保持封閉並核對／交接；未配號不代表未送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 52,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.92e0d775917094872b48",
    "label": "原發票結果尚未確認，禁止再次重送；只有原意圖為未知時可查詢原結果。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "原發票結果尚未確認，禁止再次重送；只有原意圖為未知時可查詢原結果。",
    "defaultBody": "原發票結果尚未確認，禁止再次重送；只有原意圖為未知時可查詢原結果。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/MallInvoiceOriginalActions.tsx",
        "line": 54,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3a685f1bb0e28952b9cf",
    "label": "憑證上傳不代表核款完成；核款完成不代表發票已配號。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "憑證上傳不代表核款完成；核款完成不代表發票已配號。",
    "defaultBody": "憑證上傳不代表核款完成；核款完成不代表發票已配號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/ShipmentReviewPanel.tsx",
        "line": 76,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cfd91a254476556a6471",
    "label": "目前不可核款或退憑證，請更新後核對；缺少核對條件不會送出。",
    "group": "包裹與集運",
    "audience": "admin",
    "defaultTitle": "目前不可核款或退憑證，請更新後核對；缺少核對條件不會送出。",
    "defaultBody": "目前不可核款或退憑證，請更新後核對；缺少核對條件不會送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/ShipmentReviewPanel.tsx",
        "line": 81,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9002966af7891705d86f",
    "label": "目前狀態只供核對，不是本次操作成功證據。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "目前狀態只供核對，不是本次操作成功證據。",
    "defaultBody": "目前狀態只供核對，不是本次操作成功證據。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/TransferReviewPanel.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.22591e2e536bf136dd20",
    "label": "海快只由集運憑證受控入口核款；轉帳入口不提供拒絕或繞過金融核對。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "海快只由集運憑證受控入口核款；轉帳入口不提供拒絕或繞過金融核對。",
    "defaultBody": "海快只由集運憑證受控入口核款；轉帳入口不提供拒絕或繞過金融核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/TransferReviewPanel.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d8fbd5848e60122968c2",
    "label": "只按原轉帳條件核對；不新增錢包、退款或發票操作。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "只按原轉帳條件核對；不新增錢包、退款或發票操作。",
    "defaultBody": "只按原轉帳條件核對；不新增錢包、退款或發票操作。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/TransferReviewPanel.tsx",
        "line": 78,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9c8ffc1c90d071ae40fa",
    "label": "缺少完整核對條件或目前不可處理，請重新讀取；不會直接變更款項。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "缺少完整核對條件或目前不可處理，請重新讀取；不會直接變更款項。",
    "defaultBody": "缺少完整核對條件或目前不可處理，請重新讀取；不會直接變更款項。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/TransferReviewPanel.tsx",
        "line": 79,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.04aedeee151eea0dc817",
    "label": "再次確認這筆轉帳與原憑證；本次核款不承諾發票結果。",
    "group": "付款與發票",
    "audience": "admin",
    "defaultTitle": "再次確認這筆轉帳與原憑證；本次核款不承諾發票結果。",
    "defaultBody": "再次確認這筆轉帳與原憑證；本次核款不承諾發票結果。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v402WF/TransferReviewPanel.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ded2c03ecbd9425dca95",
    "label": "張。每張須讀取最新憑證並人工確認；切換或關閉不會核款，也不代表批量審核成",
    "group": "管理操作",
    "audience": "admin",
    "defaultTitle": "張。每張須讀取最新憑證並人工確認；切換或關閉不會核款，也不代表批量審核成功。",
    "defaultBody": "張。每張須讀取最新憑證並人工確認；切換或關閉不會核款，也不代表批量審核成功。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/admin/v411ProofReviewDialog.tsx",
        "line": 22,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4b7a97a8c711004daf3a",
    "label": "請先登入，再查看本人的星星老闆積分。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入，再查看本人的星星老闆積分。",
    "defaultBody": "請先登入，再查看本人的星星老闆積分。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 16,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8a2822bfbfa639c8c5bd",
    "label": "核對真實積分來源、直推貢獻與案件進度；可用餘額不等於已具備提領資格。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "核對真實積分來源、直推貢獻與案件進度；可用餘額不等於已具備提領資格。",
    "defaultBody": "核對真實積分來源、直推貢獻與案件進度；可用餘額不等於已具備提領資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 32,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.0c73e3d4491d28a7b61b",
    "label": "客戶查對碼（非姓名／會員編號）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "客戶查對碼（非姓名／會員編號）",
    "defaultBody": "客戶查對碼（非姓名／會員編號）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b0326d9605b3bc21e34",
    "label": "榜內容更新時請從第一頁重查，不沿舊分頁跨期。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "榜內容更新時請從第一頁重查，不沿舊分頁跨期。",
    "defaultBody": "榜內容更新時請從第一頁重查，不沿舊分頁跨期。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ce93ed1c5b3cab1a97f6",
    "label": "非敏感暱稱（選填，勿填姓名、電話、證號）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "非敏感暱稱（選填，勿填姓名、電話、證號）",
    "defaultBody": "非敏感暱稱（選填，勿填姓名、電話、證號）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5f20772038d4cfd0ac27",
    "label": "申請須有效訂閱、整數積分達門檻、本人身分及本人銀行一致且稅務人工快照確認",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "申請須有效訂閱、整數積分達門檻、本人身分及本人銀行一致且稅務人工快照確認；受理後凍結，不能再折抵。申請不是立即匯款。",
    "defaultBody": "申請須有效訂閱、整數積分達門檻、本人身分及本人銀行一致且稅務人工快照確認；受理後凍結，不能再折抵。申請不是立即匯款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.40bace36f5ab58758756",
    "label": "查看私有文件／本人銀行驗證流程",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查看私有文件／本人銀行驗證流程",
    "defaultBody": "查看私有文件／本人銀行驗證流程",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.58be0dc99b9eb4da9427",
    "label": "我確認申請本次積分並暫時凍結，款項以人工稅務與銀行覆核結果為準。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我確認申請本次積分並暫時凍結，款項以人工稅務與銀行覆核結果為準。",
    "defaultBody": "我確認申請本次積分並暫時凍結，款項以人工稅務與銀行覆核結果為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aca7714b51aff15d0a88",
    "label": "尚未具備申請條件；不以可用餘額、圖片或已繳費畫面推算資格。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "尚未具備申請條件；不以可用餘額、圖片或已繳費畫面推算資格。",
    "defaultBody": "尚未具備申請條件；不以可用餘額、圖片或已繳費畫面推算資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 37,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.05db4967bc2ee45a98f9",
    "label": "案件資料待確認，不代表沒有申請。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "案件資料待確認，不代表沒有申請。",
    "defaultBody": "案件資料待確認，不代表沒有申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentRewards.tsx",
        "line": 38,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.55258cf98f5ff1d44a47",
    "label": "請先登入，再查看自己的星星老闆訂閱。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入，再查看自己的星星老闆訂閱。",
    "defaultBody": "請先登入，再查看自己的星星老闆訂閱。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.62268a3d268eeb2ca29b",
    "label": "不會以本機角色或餘額推算資格。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "不會以本機角色或餘額推算資格。",
    "defaultBody": "不會以本機角色或餘額推算資格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 72,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.acc340b1a6f09e1c3b11",
    "label": "正在讀取資格與會員積分…",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在讀取資格與會員積分…",
    "defaultBody": "正在讀取資格與會員積分…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6705286a42a37375992",
    "label": "年費 NT$3,600／12 個臺北曆月，不自動續扣。首次銀行轉帳且截圖",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "年費 NT$3,600／12 個臺北曆月，不自動續扣。首次銀行轉帳且截圖必填；新續年僅能以可用合規星星回饋全額 3,600 點，不足則全額轉帳，不部分折抵。人工",
    "defaultBody": "年費 NT$3,600／12 個臺北曆月，不自動續扣。首次銀行轉帳且截圖必填；新續年僅能以可用合規星星回饋全額 3,600 點，不足則全額轉帳，不部分折抵。人工核准後自動開通／接續星星老闆期間，提前續年接現有最晚到期日；過期從審核日續起。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2c586fbfd83cc0a55641",
    "label": "星星老闆訂閱尚未開放或方案資料待確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "星星老闆訂閱尚未開放或方案資料待確認。",
    "defaultBody": "星星老闆訂閱尚未開放或方案資料待確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 78,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bda96834e44f34c41f72",
    "label": "年費方案尚未開放或資料待確認，目前尚未開放，請勿轉帳。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "年費方案尚未開放或資料待確認，目前尚未開放，請勿轉帳。",
    "defaultBody": "年費方案尚未開放或資料待確認，目前尚未開放，請勿轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 79,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1bdca2a9270e02edf17a",
    "label": "全額銀行轉帳 NT$3,600（截圖必填）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "全額銀行轉帳 NT$3,600（截圖必填）",
    "defaultBody": "全額銀行轉帳 NT$3,600（截圖必填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 83,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.972c69dde284cc3e22e8",
    "label": "全額會員積分 3,600 點（不需轉帳或截圖，限合規星星回饋）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "全額會員積分 3,600 點（不需轉帳或截圖，限合規星星回饋）",
    "defaultBody": "全額會員積分 3,600 點（不需轉帳或截圖，限合規星星回饋）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 83,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.36ac4dbaf1fdc45a269d",
    "label": "積分不足或待確認時只可全額轉帳，不部分折抵。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "積分不足或待確認時只可全額轉帳，不部分折抵。",
    "defaultBody": "積分不足或待確認時只可全額轉帳，不部分折抵。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 83,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.89f2087c3f294d0a6fda",
    "label": "首次申請僅銀行轉帳，截圖必填；人工核款後才開通。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "首次申請僅銀行轉帳，截圖必填；人工核款後才開通。",
    "defaultBody": "首次申請僅銀行轉帳，截圖必填；人工核款後才開通。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 83,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.de41e8b9a2dd43457503",
    "label": "本期條款與權益・名稱僅展示對應（",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本期條款與權益・名稱僅展示對應（",
    "defaultBody": "本期條款與權益・名稱僅展示對應（",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 84,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b2091f53838946562383",
    "label": "我已閱讀此版本條款，同意本次全額付款方式及人工核准；積分預留不是核准，不",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我已閱讀此版本條款，同意本次全額付款方式及人工核准；積分預留不是核准，不自動續扣。提領須另經有效資格、來源、門檻、本人銀行及稅務確認。",
    "defaultBody": "我已閱讀此版本條款，同意本次全額付款方式及人工核准；積分預留不是核准，不自動續扣。提領須另經有效資格、來源、門檻、本人銀行及稅務確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 85,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d3b8aa275889648947bf",
    "label": "。保存價格或條款變更後，須重新確認，不能沿用先前同意。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。保存價格或條款變更後，須重新確認，不能沿用先前同意。",
    "defaultBody": "。保存價格或條款變更後，須重新確認，不能沿用先前同意。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 87,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e8d5386d2a2b55d3ab04",
    "label": "收款帳號待確認，請勿自行轉帳。目前不會建立新的付款訂單。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "收款帳號待確認，請勿自行轉帳。目前不會建立新的付款訂單。",
    "defaultBody": "收款帳號待確認，請勿自行轉帳。目前不會建立新的付款訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 91,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.96cd38c230c0b31ae458",
    "label": "憑證只限原付款用途，請遮蔽無關資訊，勿上傳身分證；付款圖片不等於已入帳。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "憑證只限原付款用途，請遮蔽無關資訊，勿上傳身分證；付款圖片不等於已入帳。這是既有收款資訊，不會建立銀行扣款、信用卡付款或自動續扣。",
    "defaultBody": "憑證只限原付款用途，請遮蔽無關資訊，勿上傳身分證；付款圖片不等於已入帳。這是既有收款資訊，不會建立銀行扣款、信用卡付款或自動續扣。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a2d25d161229ae313dd",
    "label": "訂單紀錄待確認，不能視為沒有歷史訂單。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "訂單紀錄待確認，不能視為沒有歷史訂單。",
    "defaultBody": "訂單紀錄待確認，不能視為沒有歷史訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.46f078ce43f4384cf60f",
    "label": "正在等待人工核對，不需要重複轉帳；送審不代表核准或星星老闆資格有效。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "正在等待人工核對，不需要重複轉帳；送審不代表核准或星星老闆資格有效。",
    "defaultBody": "正在等待人工核對，不需要重複轉帳；送審不代表核准或星星老闆資格有效。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 102,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3c1c39e313ef732ac3f8",
    "label": "只上傳此筆真實轉帳的收據，請遮蔽無關資訊。此沿用圖片服務不是私有文件服務",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只上傳此筆真實轉帳的收據，請遮蔽無關資訊。此沿用圖片服務不是私有文件服務，請勿上傳身分證或實名文件；圖片不代表銀行已入帳。",
    "defaultBody": "只上傳此筆真實轉帳的收據，請遮蔽無關資訊。此沿用圖片服務不是私有文件服務，請勿上傳身分證或實名文件；圖片不代表銀行已入帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 116,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fd02cb1343aed9fb1134",
    "label": "上傳回傳的圖片參照無法確認，請重新由系統上傳，不會提交可疑參照。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "上傳回傳的圖片參照無法確認，請重新由系統上傳，不會提交可疑參照。",
    "defaultBody": "上傳回傳的圖片參照無法確認，請重新由系統上傳，不會提交可疑參照。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/AgentSubscription.tsx",
        "line": 118,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.362f20e1393115db5f0d",
    "label": "輸入完整物流編號搜尋倉庫中的無主包裹，確認後提交商品資訊完成認領。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "輸入完整物流編號搜尋倉庫中的無主包裹，確認後提交商品資訊完成認領。",
    "defaultBody": "輸入完整物流編號搜尋倉庫中的無主包裹，確認後提交商品資訊完成認領。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 143,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1f41e2889420b07692e5",
    "label": "輸入完整物流編號搜尋無主包裹",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "輸入完整物流編號搜尋無主包裹",
    "defaultBody": "輸入完整物流編號搜尋無主包裹",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 153,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9036acb1b0b8ac2c993f",
    "label": "確認是您的包裹後點擊「認領此包裹」",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "確認是您的包裹後點擊「認領此包裹」",
    "defaultBody": "確認是您的包裹後點擊「認領此包裹」",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 154,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b79801deea8eeef14bb",
    "label": "補充商品資訊（商品名稱、計費類型等）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "補充商品資訊（商品名稱、計費類型等）",
    "defaultBody": "補充商品資訊（商品名稱、計費類型等）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 155,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.88210ab45f4cbcbf9bf2",
    "label": "等待管理員審核，通過後可建立集運單",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "等待管理員審核，通過後可建立集運單",
    "defaultBody": "等待管理員審核，通過後可建立集運單",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 156,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e80c7fef24dd99ffd516",
    "label": "請輸入完整的物流追蹤編號（如：SF1234567890）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請輸入完整的物流追蹤編號（如：SF1234567890）",
    "defaultBody": "請輸入完整的物流追蹤編號（如：SF1234567890）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 169,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.46f619e99e59d7d80545",
    "label": "找不到符合此物流編號的無主包裹。請確認編號是否正確，或聯絡客服協助。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "找不到符合此物流編號的無主包裹。請確認編號是否正確，或聯絡客服協助。",
    "defaultBody": "找不到符合此物流編號的無主包裹。請確認編號是否正確，或聯絡客服協助。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 235,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8944dbd34d52ac0b2dc3",
    "label": "請填寫商品詳細資訊，以便管理員審核計費類型",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請填寫商品詳細資訊，以便管理員審核計費類型",
    "defaultBody": "請填寫商品詳細資訊，以便管理員審核計費類型",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 250,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ea8ed9e3e3d8b502d657",
    "label": "管理員將審核您提交的商品資訊與計費類型，審核通過後您可在「我的包裹」頁面",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "管理員將審核您提交的商品資訊與計費類型，審核通過後您可在「我的包裹」頁面查看並建立集運單。",
    "defaultBody": "管理員將審核您提交的商品資訊與計費類型，審核通過後您可在「我的包裹」頁面查看並建立集運單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/ClaimPackage.tsx",
        "line": 346,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a51acd530acefb1b1e60",
    "label": "輸入您的包裹物流編號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "輸入您的包裹物流編號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "defaultBody": "輸入您的包裹物流編號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 490,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e90645a57dd8ceed091c",
    "label": "沒有找到符合的未認領包裹",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "沒有找到符合的未認領包裹",
    "defaultBody": "沒有找到符合的未認領包裹",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 538,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1755,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.809f86a4ea4415de9532",
    "label": "請確認物流編號是否正確，或聯繫客服",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請確認物流編號是否正確，或聯繫客服",
    "defaultBody": "請確認物流編號是否正確，或聯繫客服",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Dashboard.tsx",
        "line": 539,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.747200831a8998b825e2",
    "label": "填寫以下表單，我們將為您代為採購傢俱並安排海運回台。 推薦廠家優惠服務費",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "填寫以下表單，我們將為您代為採購傢俱並安排海運回台。 推薦廠家優惠服務費 8%（聯繫客服修改）。",
    "defaultBody": "填寫以下表單，我們將為您代為採購傢俱並安排海運回台。 推薦廠家優惠服務費 8%（聯繫客服修改）。",
    "mode": "linked",
    "ownerPath": "/admin/settings#procurement",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Furniture.tsx",
        "line": 121,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9f79bc2c1549564a5155",
    "label": "服務費（含 5% 品項發票）：",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "服務費（含 5% 品項發票）：",
    "defaultBody": "服務費（含 5% 品項發票）：",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Furniture.tsx",
        "line": 229,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3694e3ee05796f752c34",
    "label": "預計支付總額 (TWD)：",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "預計支付總額 (TWD)：",
    "defaultBody": "預計支付總額 (TWD)：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Furniture.tsx",
        "line": 233,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c82ae0e613223f3f609f",
    "label": "* 實際支付總額以管理員審核結果為準",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "* 實際支付總額以管理員審核結果為準",
    "defaultBody": "* 實際支付總額以管理員審核結果為準",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Furniture.tsx",
        "line": 239,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9ace36d3b8b9c5349d97",
    "label": "選擇本期活動、閱讀條款，再核對自己的直接邀請進度。回饋依真實訂單與人工複",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "選擇本期活動、閱讀條款，再核對自己的直接邀請進度。回饋依真實訂單與人工複核，不保證取得。",
    "defaultBody": "選擇本期活動、閱讀條款，再核對自己的直接邀請進度。回饋依真實訂單與人工複核，不保證取得。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 11,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.f4e785d5d22152e085cd",
    "label": "請先登入查看自己的進度。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入查看自己的進度。",
    "defaultBody": "請先登入查看自己的進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 11,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d9e65a8bf28b372fe209",
    "label": "只計同一期直接邀請的首購新客，核款且可靠海外出庫、複核通過後成立。每期跨",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只計同一期直接邀請的首購新客，核款且可靠海外出庫、複核通過後成立。每期跨規格／配送限一件；正常商城價格不變。不保證取得回饋。",
    "defaultBody": "只計同一期直接邀請的首購新客，核款且可靠海外出庫、複核通過後成立。每期跨規格／配送限一件；正常商城價格不變。不保證取得回饋。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2e1a511d5832e8d207ec",
    "label": "活動資料待確認，不能當作零名額。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "活動資料待確認，不能當作零名額。",
    "defaultBody": "活動資料待確認，不能當作零名額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 20,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.150e31690b9e76f7ff8b",
    "label": "。海外中轉倉交付，後續集運另計；下單沿原商城簽名價格確認及付款流程。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "。海外中轉倉交付，後續集運另計；下單沿原商城簽名價格確認及付款流程。",
    "defaultBody": "。海外中轉倉交付，後續集運另計；下單沿原商城簽名價格確認及付款流程。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0d294f49cf5543b25fe7",
    "label": "已閱讀本期條款，理解年度互斥與本人驗證。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已閱讀本期條款，理解年度互斥與本人驗證。",
    "defaultBody": "已閱讀本期條款，理解年度互斥與本人驗證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.79ce4ae2c229acd40937",
    "label": "改領購物金・同占年度名額",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "改領購物金・同占年度名額",
    "defaultBody": "改領購物金・同占年度名額",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 22,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8d8ac0478a505a1b00c1",
    "label": "現金資料沿私有本人文件／銀行審核服務，不在此上傳公開影像。購物金也須可靠",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "現金資料沿私有本人文件／銀行審核服務，不在此上傳公開影像。購物金也須可靠同人年度去重，未配置不發放。",
    "defaultBody": "現金資料沿私有本人文件／銀行審核服務，不在此上傳公開影像。購物金也須可靠同人年度去重，未配置不發放。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/InviteCampaign.tsx",
        "line": 22,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.243b8aa53a86db833767",
    "label": "只顯示本人已記錄的票面；開立結果未確認時請聯絡客服。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "只顯示本人已記錄的票面；開立結果未確認時請聯絡客服。",
    "defaultBody": "只顯示本人已記錄的票面；開立結果未確認時請聯絡客服。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Invoices.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5cfe5760fda3344d8c76",
    "label": "搜尋本頁發票號碼或買受人",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "搜尋本頁發票號碼或買受人",
    "defaultBody": "搜尋本頁發票號碼或買受人",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Invoices.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f022774780eecbdd0efa",
    "label": "資訊尚未完成；請確認補件與審核進度，不可付款或打包集運。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "資訊尚未完成；請確認補件與審核進度，不可付款或打包集運。",
    "defaultBody": "資訊尚未完成；請確認補件與審核進度，不可付款或打包集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 121,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.990f67e7e5d4b42c3b24",
    "label": "請務必在購物平台收件人後方加上您的會員姓名或 ID，以免包裹無法識別。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請務必在購物平台收件人後方加上您的會員姓名或 ID，以免包裹無法識別。",
    "defaultBody": "請務必在購物平台收件人後方加上您的會員姓名或 ID，以免包裹無法識別。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 698,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.84c67b320a1c34fd5718",
    "label": "請在購物平台中【關閉】號碼保護功能，避免入庫時無法正確顯示您的收件資訊，",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請在購物平台中【關閉】號碼保護功能，避免入庫時無法正確顯示您的收件資訊，造成無法入庫。",
    "defaultBody": "請在購物平台中【關閉】號碼保護功能，避免入庫時無法正確顯示您的收件資訊，造成無法入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 706,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7fa282657a6774139f08",
    "label": "商品連結 (電器類報關必填)",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "商品連結 (電器類報關必填)",
    "defaultBody": "商品連結 (電器類報關必填)",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 758,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b02c2b5e9cf36757111f",
    "label": "先前預報結果尚未確認，請勿重複送出。照片不會恢復。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "先前預報結果尚未確認，請勿重複送出。照片不會恢復。",
    "defaultBody": "先前預報結果尚未確認，請勿重複送出。照片不會恢復。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 824,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.53346a0d0a5b80496077",
    "label": "筆結果待確認；查無不代表未送出。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "筆結果待確認；查無不代表未送出。",
    "defaultBody": "筆結果待確認；查無不代表未送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 825,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.30f6ef365a0bb9140488",
    "label": "可在此確認上次結果；查無紀錄或紀錄已過期，都不代表未送出。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "可在此確認上次結果；查無紀錄或紀錄已過期，都不代表未送出。",
    "defaultBody": "可在此確認上次結果；查無紀錄或紀錄已過期，都不代表未送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 832,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.337dd37a5542fce7bc95",
    "label": "暫時無法載入包裹，請稍後重試。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "暫時無法載入包裹，請稍後重試。",
    "defaultBody": "暫時無法載入包裹，請稍後重試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1038,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.50c2bcbac0cddce3edd5",
    "label": "下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。",
    "defaultBody": "下單前請務必詳閱以下條款，訂單提交並完成付款即視為您已充分閱讀、理解並同意本聲明全部內容。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1292,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 187,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.49ef11150ff2409468a8",
    "label": "我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。",
    "defaultBody": "我已詳細閱讀並充分理解以上免責聲明，同意接受上述所有條款約定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1327,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 207,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.df184864dc4f57d72b0d",
    "label": "選擇包裹並填寫收件人資訊以建立集運單",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "選擇包裹並填寫收件人資訊以建立集運單",
    "defaultBody": "選擇包裹並填寫收件人資訊以建立集運單",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1377,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 227,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.72070871af0a1c7de84a",
    "label": "輸入您的包裹完整物流單號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "輸入您的包裹完整物流單號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "defaultBody": "輸入您的包裹完整物流單號，搜尋倉庫中尚未認領的包裹並將其加入您的帳戶。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1635,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7816eca9a68e20bcd6ca",
    "label": "包裹已認領，請重新取得補件資料。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "包裹已認領，請重新取得補件資料。",
    "defaultBody": "包裹已認領，請重新取得補件資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1665,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.feb977c033f16e3d3c2c",
    "label": "認領結果尚未確認，請到包裹列表重新整理或聯絡客服，勿重複送出。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "認領結果尚未確認，請到包裹列表重新整理或聯絡客服，勿重複送出。",
    "defaultBody": "認領結果尚未確認，請到包裹列表重新整理或聯絡客服，勿重複送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1694,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8fe5b15d97e58ded12e0",
    "label": "暫時無法取得認領搜尋結果，請重新搜尋。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "暫時無法取得認領搜尋結果，請重新搜尋。",
    "defaultBody": "暫時無法取得認領搜尋結果，請重新搜尋。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1705,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aeaff3ae8eaf70315195",
    "label": "請確認物流單號是否正確，或聯繫客服",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請確認物流單號是否正確，或聯繫客服",
    "defaultBody": "請確認物流單號是否正確，或聯繫客服",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Packages.tsx",
        "line": 1758,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.61eb1384be31b9b30e0a",
    "label": "請先登入，再查看本人私有文件流程。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入，再查看本人私有文件流程。",
    "defaultBody": "請先登入，再查看本人私有文件流程。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ac89e0cb2bf85e0653bc",
    "label": "先核對告知與收件條件，再建立本人申請；文件由授權人員人工覆核。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "先核對告知與收件條件，再建立本人申請；文件由授權人員人工覆核。",
    "defaultBody": "先核對告知與收件條件，再建立本人申請；文件由授權人員人工覆核。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 33,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.a0e023307de176c53e4a",
    "label": "文件會由獲授權人員人工核對，不代表政府或銀行已驗真，也不要求使用第三方服",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "文件會由獲授權人員人工核對，不代表政府或銀行已驗真，也不要求使用第三方服務。申請人、購買人、本人與銀行戶名必須一致。請先閱讀文件用途與保存期限；收件條件尚未確認",
    "defaultBody": "文件會由獲授權人員人工核對，不代表政府或銀行已驗真，也不要求使用第三方服務。申請人、購買人、本人與銀行戶名必須一致。請先閱讀文件用途與保存期限；收件條件尚未確認時，暫時無法上傳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 33,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.996d2d87a55acd30e4bc",
    "label": "目前無法確認本人驗證資料，請稍後重新查詢。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前無法確認本人驗證資料，請稍後重新查詢。",
    "defaultBody": "目前無法確認本人驗證資料，請稍後重新查詢。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1c014a858b276eb12a0e",
    "label": "收件條件尚未確認，暫時無法建立或上傳文件；您仍可重新查詢既有案件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "收件條件尚未確認，暫時無法建立或上傳文件；您仍可重新查詢既有案件。",
    "defaultBody": "收件條件尚未確認，暫時無法建立或上傳文件；您仍可重新查詢既有案件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2bccc5a047dd632aa790",
    "label": "這一輪待審保存期限已到，請聯絡客服退回後重新申請，不會自動沿用舊文件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "這一輪待審保存期限已到，請聯絡客服退回後重新申請，不會自動沿用舊文件。",
    "defaultBody": "這一輪待審保存期限已到，請聯絡客服退回後重新申請，不會自動沿用舊文件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0e3f3bb451bf747a01d",
    "label": "這一輪保存期限待確認，暫時不能核准；請聯絡客服協助。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "這一輪保存期限待確認，暫時不能核准；請聯絡客服協助。",
    "defaultBody": "這一輪保存期限待確認，暫時不能核准；請聯絡客服協助。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ec13051397ca9d92725f",
    "label": "新一輪須重新填寫本人資料並上傳完整三張文件，不沿用上一輪核准；建立後，舊",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "新一輪須重新填寫本人資料並上傳完整三張文件，不沿用上一輪核准；建立後，舊輪身分／銀行核准不再作為目前有效依據。",
    "defaultBody": "新一輪須重新填寫本人資料並上傳完整三張文件，不沿用上一輪核准；建立後，舊輪身分／銀行核准不再作為目前有效依據。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.484c53a71416693437eb",
    "label": "您的證件號碼與完整銀行資料只會暫時顯示在本頁，建立成功後會清空，不存入這",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "您的證件號碼與完整銀行資料只會暫時顯示在本頁，建立成功後會清空，不存入這台裝置的操作紀錄。年費申請依據由伺服器核對，無須填寫內部識別碼。",
    "defaultBody": "您的證件號碼與完整銀行資料只會暫時顯示在本頁，建立成功後會清空，不存入這台裝置的操作紀錄。年費申請依據由伺服器核對，無須填寫內部識別碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 35,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.025669bdf33f407bc562",
    "label": "選擇私有文件（JPEG／PNG／PDF，至多5MB）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "選擇私有文件（JPEG／PNG／PDF，至多5MB）",
    "defaultBody": "選擇私有文件（JPEG／PNG／PDF，至多5MB）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/PrivateVerification.tsx",
        "line": 36,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.adb61296bef1051af848",
    "label": "管理您的帳號資訊和偏好設定",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "管理您的帳號資訊和偏好設定",
    "defaultBody": "管理您的帳號資訊和偏好設定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 47,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4a9650268ce00c38a880",
    "label": "分享會員編號或邀請連結，好友註冊並使用集運服務後，依規則回饋積分折運費。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "分享會員編號或邀請連結，好友註冊並使用集運服務後，依規則回饋積分折運費。",
    "defaultBody": "分享會員編號或邀請連結，好友註冊並使用集運服務後，依規則回饋積分折運費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 64,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a78e32ded5aa2ce23343",
    "label": "提現須有星星老闆資格，且限有效期間的新推薦回饋；資格、年費與排行榜都在邀",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "提現須有星星老闆資格，且限有效期間的新推薦回饋；資格、年費與排行榜都在邀請中心查看。",
    "defaultBody": "提現須有星星老闆資格，且限有效期間的新推薦回饋；資格、年費與排行榜都在邀請中心查看。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 64,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c5438b2162c0c85b858a",
    "label": "僅企業客戶需要填寫；自然人請保留空白。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅企業客戶需要填寫；自然人請保留空白。",
    "defaultBody": "僅企業客戶需要填寫；自然人請保留空白。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 159,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.95f3f6bb13a3b9d39d8c",
    "label": "建立集運單時可快速選用的完整收件人資料（姓名、電話、地址、身分證、統編）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "建立集運單時可快速選用的完整收件人資料（姓名、電話、地址、身分證、統編）",
    "defaultBody": "建立集運單時可快速選用的完整收件人資料（姓名、電話、地址、身分證、統編）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 259,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcae625aab23efb111c5",
    "label": "請填寫常用 Email，電子發票會寄到這裡。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請填寫常用 Email，電子發票會寄到這裡。",
    "defaultBody": "請填寫常用 Email，電子發票會寄到這裡。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 364,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fe2c6e7fc09a7d235ae0",
    "label": "若您記得目前密碼，可在此直接修改",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "若您記得目前密碼，可在此直接修改",
    "defaultBody": "若您記得目前密碼，可在此直接修改",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 473,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.03a754046586892e3cd4",
    "label": "管理 LINE 通知；重要進度請以通知中心與訂單紀錄為準",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "管理 LINE 通知；重要進度請以通知中心與訂單紀錄為準",
    "defaultBody": "管理 LINE 通知；重要進度請以通知中心與訂單紀錄為準",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 657,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f0154d64063c7ad4a463",
    "label": "暫時無法確認 LINE 綁定狀態，請重新確認。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "暫時無法確認 LINE 綁定狀態，請重新確認。",
    "defaultBody": "暫時無法確認 LINE 綁定狀態，請重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 666,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.021cb18877bf2228fee6",
    "label": "重新確認 LINE 綁定",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "重新確認 LINE 綁定",
    "defaultBody": "重新確認 LINE 綁定",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 666,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c59c20a855488b9b3645",
    "label": "已綁定 LINE。訊息接收仍受 LINE 與通知設定影響，請在通知中心查",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已綁定 LINE。訊息接收仍受 LINE 與通知設定影響，請在通知中心查看完整進度。",
    "defaultBody": "已綁定 LINE。訊息接收仍受 LINE 與通知設定影響，請在通知中心查看完整進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 694,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.18e7ec91fa27851c09fa",
    "label": "尚未綁定 LINE。綁定後可接收物流提醒；包裹、集運與付款資訊仍可在通知",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "尚未綁定 LINE。綁定後可接收物流提醒；包裹、集運與付款資訊仍可在通知中心查看。",
    "defaultBody": "尚未綁定 LINE。綁定後可接收物流提醒；包裹、集運與付款資訊仍可在通知中心查看。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 700,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.197a1a07c51baa4000b3",
    "label": "LINE 綁定暫時無法使用，請聯絡小跑豬客服。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "LINE 綁定暫時無法使用，請聯絡小跑豬客服。",
    "defaultBody": "LINE 綁定暫時無法使用，請聯絡小跑豬客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Profile.tsx",
        "line": 714,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.90163d72713e4e742f8b",
    "label": "請登入後查看本人收件簿。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請登入後查看本人收件簿。",
    "defaultBody": "請登入後查看本人收件簿。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Recipients.tsx",
        "line": 14,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0bb255f2c22e4a296416",
    "label": "可保存完整地址；快速帶入。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "可保存完整地址；快速帶入。",
    "defaultBody": "可保存完整地址；快速帶入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Recipients.tsx",
        "line": 31,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2fd0e9badf1923f90d33",
    "label": "派送費還未確認，也可先儲存地址；建立集運單前請再次確認地址。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "派送費還未確認，也可先儲存地址；建立集運單前請再次確認地址。",
    "defaultBody": "派送費還未確認，也可先儲存地址；建立集運單前請再次確認地址。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Recipients.tsx",
        "line": 42,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9bb038e03c073eac8f2a",
    "label": "分享便利的集運服務，好友核款且集運完成後依規則回饋整數積分。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "分享便利的集運服務，好友核款且集運完成後依規則回饋整數積分。",
    "defaultBody": "分享便利的集運服務，好友核款且集運完成後依規則回饋整數積分。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 80,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.2987ebbe1607f98781cd",
    "label": "好友點連結註冊時會帶入您的會員編號；也能手動輸入會員編號綁定。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "好友點連結註冊時會帶入您的會員編號；也能手動輸入會員編號綁定。",
    "defaultBody": "好友點連結註冊時會帶入您的會員編號；也能手動輸入會員編號綁定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 86,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9d9248ad9135d4c4d8ac",
    "label": "邀請連結待確認，確認前暫時無法分享。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "邀請連結待確認，確認前暫時無法分享。",
    "defaultBody": "邀請連結待確認，確認前暫時無法分享。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 92,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7235811201b5d80c9bf2",
    "label": "星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留。",
    "defaultBody": "星星老闆資格申請目前尚未開放，已累積的積分與紀錄仍保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 98,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2d9bb3faa530701cb9c2",
    "label": "每位會員只能綁定一次。註冊綁定不會立即贈點，後續使用集運服務後依規則回饋",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "每位會員只能綁定一次。註冊綁定不會立即贈點，後續使用集運服務後依規則回饋。",
    "defaultBody": "每位會員只能綁定一次。註冊綁定不會立即贈點，後續使用集運服務後依規則回饋。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 108,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5456ce1b28bf53aae392",
    "label": "已綁定，不再提供綁定表單。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "已綁定，不再提供綁定表單。",
    "defaultBody": "已綁定，不再提供綁定表單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.94b9c16114273c209e5b",
    "label": "介紹人資料待確認，暫時不能綁定。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "介紹人資料待確認，暫時不能綁定。",
    "defaultBody": "介紹人資料待確認，暫時不能綁定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6a3edced5f3060dc1d1c",
    "label": "1 點折 1 元，運費折抵上限 20%；待入帳、凍結與歷史累計都不是可用",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "1 點折 1 元，運費折抵上限 20%；待入帳、凍結與歷史累計都不是可用餘額。普通與歷史點永久只折運費，不追溯升級；到期保點，已受理案件仍保留辦理。",
    "defaultBody": "1 點折 1 元，運費折抵上限 20%；待入帳、凍結與歷史累計都不是可用餘額。普通與歷史點永久只折運費，不追溯升級；到期保點，已受理案件仍保留辦理。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 114,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87a4a2bf8c74bdea9ac2",
    "label": "一般邀請回饋尚未開放，可先分享會員編號與連結。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "一般邀請回饋尚未開放，可先分享會員編號與連結。",
    "defaultBody": "一般邀請回饋尚未開放，可先分享會員編號與連結。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 115,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9ffaec499c95f3ae7ba9",
    "label": "註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用。",
    "defaultBody": "註冊不立即贈點，完成服務後以入帳紀錄為準；設定值不代表功能已啟用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 121,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ae3be69c0a9939fefa99",
    "label": "推薦紀錄暫時無法讀取，請稍後再試。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "推薦紀錄暫時無法讀取，請稍後再試。",
    "defaultBody": "推薦紀錄暫時無法讀取，請稍後再試。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 124,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.af0572f8d376b2cf0456",
    "label": "可先分享會員編號給好友。",
    "group": "小豬幣與推廣",
    "audience": "client",
    "defaultTitle": "可先分享會員編號給好友。",
    "defaultBody": "可先分享會員編號給好友。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Referral.tsx",
        "line": 124,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3a81865b2a851137ce3c",
    "label": "請先登入，只可核對本人的報價。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入，只可核對本人的報價。",
    "defaultBody": "請先登入，只可核對本人的報價。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 17,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ba94f6f655706cb6aef3",
    "label": "請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；報價",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；報價通知不等於你已同意，也不代表已核款。",
    "defaultBody": "請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；報價通知不等於你已同意，也不代表已核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 25,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.935dc3fbb74c1a760566",
    "label": "可選開箱驗貨（每原始包裹）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "可選開箱驗貨（每原始包裹）",
    "defaultBody": "可選開箱驗貨（每原始包裹）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0358003d26ae86e24c0c",
    "label": "；伺服器重算去重，不按外箱。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "；伺服器重算去重，不按外箱。",
    "defaultBody": "；伺服器重算去重，不按外箱。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.99e16468164c5a43a265",
    "label": "我明示授權按本條款開箱、照片核對與重封",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "我明示授權按本條款開箱、照片核對與重封",
    "defaultBody": "我明示授權按本條款開箱、照片核對與重封",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.41182d3c4643e104ca11",
    "label": "已接受，返回原單付款／憑證頁",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已接受，返回原單付款／憑證頁",
    "defaultBody": "已接受，返回原單付款／憑證頁",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.080db6e6e5684c8e27dc",
    "label": "舊報價已失效，請重查最新版。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "舊報價已失效，請重查最新版。",
    "defaultBody": "舊報價已失效，請重查最新版。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc0c42a6cf6cebd0b94a",
    "label": "待倉庫實測與報價，費用尚未核定，不能付款。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "待倉庫實測與報價，費用尚未核定，不能付款。",
    "defaultBody": "待倉庫實測與報價，費用尚未核定，不能付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b35fb78fbf869a030b01",
    "label": "選擇本人的原集運單，查看開箱進度、照片與最新版海快報價；不需輸入資料ID",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "選擇本人的原集運單，查看開箱進度、照片與最新版海快報價；不需輸入資料ID。",
    "defaultBody": "選擇本人的原集運單，查看開箱進度、照片與最新版海快報價；不需輸入資料ID。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/SeaExpressQuote.tsx",
        "line": 32,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.b1b3e7d295b41451bae9",
    "label": "請登入後查看本人集運單。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請登入後查看本人集運單。",
    "defaultBody": "請登入後查看本人集運單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 72,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.856dc92f34bd621b1da1",
    "label": "尚無可顯示的物流歷程，請依目前狀態查看進度。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "尚無可顯示的物流歷程，請依目前狀態查看進度。",
    "defaultBody": "尚無可顯示的物流歷程，請依目前狀態查看進度。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 79,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.64464869a852a8965853",
    "label": "此集運單已退回或取消，請到包裹清單確認後續安排。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "此集運單已退回或取消，請到包裹清單確認後續安排。",
    "defaultBody": "此集運單已退回或取消，請到包裹清單確認後續安排。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e01f2805c782c204b145",
    "label": "寄送地址確認不等於身份 Email 驗證，亦不代表本單已付款或已開票。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "寄送地址確認不等於身份 Email 驗證，亦不代表本單已付款或已開票。",
    "defaultBody": "寄送地址確認不等於身份 Email 驗證，亦不代表本單已付款或已開票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 532,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7dda1e33fc3fd4139cc6",
    "label": "目前沒有已入庫的包裹可以集運",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "目前沒有已入庫的包裹可以集運",
    "defaultBody": "目前沒有已入庫的包裹可以集運",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 607,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4ecb95bedbd08827f4f6",
    "label": "已保存為常用收件人，未變更預設收件人。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "已保存為常用收件人，未變更預設收件人。",
    "defaultBody": "已保存為常用收件人，未變更預設收件人。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 641,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f7a187caada7eba76363",
    "label": "先前送出的收件資料已保存；目前表單內容不同，尚未保存。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "先前送出的收件資料已保存；目前表單內容不同，尚未保存。",
    "defaultBody": "先前送出的收件資料已保存；目前表單內容不同，尚未保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 642,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.90f4473a6feaeae9d8b7",
    "label": "保存結果尚未確認，請勿重複新增。僅能重新讀取本人清單，確認剛才送出的完整",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "保存結果尚未確認，請勿重複新增。僅能重新讀取本人清單，確認剛才送出的完整收件資料；找不到也不會自動重送。",
    "defaultBody": "保存結果尚未確認，請勿重複新增。僅能重新讀取本人清單，確認剛才送出的完整收件資料；找不到也不會自動重送。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 644,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a176687e06ad17078914",
    "label": "企業發票資料（自然人免填）",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "企業發票資料（自然人免填）",
    "defaultBody": "企業發票資料（自然人免填）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 685,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ff4fbe95805b226f705c",
    "label": "只有需要開立公司發票時才填寫；統一編號須為 8 碼數字，並需同時填寫公司",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "只有需要開立公司發票時才填寫；統一編號須為 8 碼數字，並需同時填寫公司抬頭。",
    "defaultBody": "只有需要開立公司發票時才填寫；統一編號須為 8 碼數字，並需同時填寫公司抬頭。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 686,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.00dd1f1229dfad2a73c7",
    "label": "逐包開箱價格／條款未配置或未啟用，現在不收開箱費。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "逐包開箱價格／條款未配置或未啟用，現在不收開箱費。",
    "defaultBody": "逐包開箱價格／條款未配置或未啟用，現在不收開箱費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 696,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.66e9d646c9ec510b0484",
    "label": "目前無可選附加服務，請聯繫客服",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "目前無可選附加服務，請聯繫客服",
    "defaultBody": "目前無可選附加服務，請聯繫客服",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 699,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7920e9208a9828ca97e0",
    "label": "資料或保障設定已變更，舊預覽不可送出。請重新核對服務與條款。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "資料或保障設定已變更，舊預覽不可送出。請重新核對服務與條款。",
    "defaultBody": "資料或保障設定已變更，舊預覽不可送出。請重新核對服務與條款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 762,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b340d3997927cabfdf47",
    "label": "待倉庫實測核定純基本運費後，由後端計算保障費；現在不是零元。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "待倉庫實測核定純基本運費後，由後端計算保障費；現在不是零元。",
    "defaultBody": "待倉庫實測核定純基本運費後，由後端計算保障費；現在不是零元。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 764,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7c169ce59e392f50c4c3",
    "label": "本次保障／賠付標準（版本",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "本次保障／賠付標準（版本",
    "defaultBody": "本次保障／賠付標準（版本 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 848,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b5c0ff35cd65f2128d3f",
    "label": "• 每件包裹依「材積重量」與「實際重量」取較高者計費，確保公平計算。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "• 每件包裹依「材積重量」與「實際重量」取較高者計費，確保公平計算。",
    "defaultBody": "• 每件包裹依「材積重量」與「實際重量」取較高者計費，確保公平計算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 869,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.608f1eed48f5988cca72",
    "label": "• 材積計算公式：長(cm) × 寬(cm) × 高(cm) ÷ 28,",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "• 材積計算公式：長(cm) × 寬(cm) × 高(cm) ÷ 28,317 = 材數",
    "defaultBody": "• 材積計算公式：長(cm) × 寬(cm) × 高(cm) ÷ 28,317 = 材數",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 870,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.46eae61cd98e43321257",
    "label": "• 偏遠地區附加費依派送地址自動判別，以實際材積(CBM)計算。偏遠地區",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "• 偏遠地區附加費依派送地址自動判別，以實際材積(CBM)計算。偏遠地區費用僅供參考，實際派送依客服提供為準。",
    "defaultBody": "• 偏遠地區附加費依派送地址自動判別，以實際材積(CBM)計算。偏遠地區費用僅供參考，實際派送依客服提供為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 871,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.744030d287eef5214e2c",
    "label": "• 超重（單箱 ≥100kg）或超長（單邊 ≥300cm）將加收附加費。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "• 超重（單箱 ≥100kg）或超長（單邊 ≥300cm）將加收附加費。",
    "defaultBody": "• 超重（單箱 ≥100kg）或超長（單邊 ≥300cm）將加收附加費。",
    "mode": "linked",
    "ownerPath": "/admin/rates",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 872,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4cd11ceb01b0d4299c6c",
    "label": "• 單筆低消：未達最低消費金額時，補足至低消金額。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "• 單筆低消：未達最低消費金額時，補足至低消金額。",
    "defaultBody": "• 單筆低消：未達最低消費金額時，補足至低消金額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 873,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6e1b068bf7a42f458d8d",
    "label": "7-11 / 全家 / 萊爾富 / OK 超商",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "7-11 / 全家 / 萊爾富 / OK 超商",
    "defaultBody": "7-11 / 全家 / 萊爾富 / OK 超商",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 955,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.108c7bd688110580368c",
    "label": "錢包餘額不足，請先儲值或選擇其他付款方式",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "錢包餘額不足，請先儲值或選擇其他付款方式",
    "defaultBody": "錢包餘額不足，請先儲值或選擇其他付款方式",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 986,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.babe1a5b18c86f50a2b2",
    "label": "請聯繫客服取得收款帳號資訊",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "請聯繫客服取得收款帳號資訊",
    "defaultBody": "請聯繫客服取得收款帳號資訊",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1039,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.abbe46f71ab47956625a",
    "label": "轉帳完成後，請在下方上傳轉帳憑證，管理員審核後將確認訂單",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "轉帳完成後，請在下方上傳轉帳憑證，管理員審核後將確認訂單",
    "defaultBody": "轉帳完成後，請在下方上傳轉帳憑證，管理員審核後將確認訂單",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1041,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e6e7511da2672632f029",
    "label": "點擊「前往付款」後將跳轉至綠界信用卡付款頁面，支援 VISA / Mas",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "點擊「前往付款」後將跳轉至綠界信用卡付款頁面，支援 VISA / MasterCard / JCB，可分期付款。",
    "defaultBody": "點擊「前往付款」後將跳轉至綠界信用卡付款頁面，支援 VISA / MasterCard / JCB，可分期付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1052,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bbd32375a53c884be521",
    "label": "系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。",
    "defaultBody": "系統將產生虛擬帳號，請於 3 天內至任意 ATM 轉帳，付款後自動確認。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1053,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1067,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fae07bb6794b1e8133c5",
    "label": "系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。",
    "defaultBody": "系統將產生超商繳費代碼，可至 7-11、全家、萊爾富、OK 超商繳費，有效期 3 天。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1054,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1068,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9d44b5af914cdf096a56",
    "label": "⚡ 付款完成後系統自動確認，無需上傳憑證。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "⚡ 付款完成後系統自動確認，無需上傳憑證。",
    "defaultBody": "⚡ 付款完成後系統自動確認，無需上傳憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1055,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1069,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1082,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d808db49c816a221a2b8",
    "label": "點擊「前往付款」後將跳轉至藍新金流信用卡付款頁面，支援 VISA / M",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "點擊「前往付款」後將跳轉至藍新金流信用卡付款頁面，支援 VISA / MasterCard / JCB。",
    "defaultBody": "點擊「前往付款」後將跳轉至藍新金流信用卡付款頁面，支援 VISA / MasterCard / JCB。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1066,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4270edb072f6ae8f7d4",
    "label": "點擊「前往付款」後將跳轉至永豐銀行豐收款信用卡付款頁面，支援 VISA ",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "點擊「前往付款」後將跳轉至永豐銀行豐收款信用卡付款頁面，支援 VISA / MasterCard / JCB。",
    "defaultBody": "點擊「前往付款」後將跳轉至永豐銀行豐收款信用卡付款頁面，支援 VISA / MasterCard / JCB。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1080,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.551bd076512803161b30",
    "label": "系統將產生永豐虛擬帳號，請於指定期限內至任意 ATM 轉帳，付款後自動確",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "系統將產生永豐虛擬帳號，請於指定期限內至任意 ATM 轉帳，付款後自動確認。",
    "defaultBody": "系統將產生永豐虛擬帳號，請於指定期限內至任意 ATM 轉帳，付款後自動確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1081,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.80c9b80ddfa7c349c731",
    "label": "保障費待確認；只保存本單所選條款，現在不是零元。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "保障費待確認；只保存本單所選條款，現在不是零元。",
    "defaultBody": "保障費待確認；只保存本單所選條款，現在不是零元。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1187,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bcb73b53dedfb44fcdc3",
    "label": "只讀本單保存快照，不以今日設定取代。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "只讀本單保存快照，不以今日設定取代。",
    "defaultBody": "只讀本單保存快照，不以今日設定取代。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1187,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.07422cc5fc7f0526d6ad",
    "label": "現金操作結果確認中，請查詢原操作收據；暫停轉帳與憑證送出。",
    "group": "包裹與集運",
    "audience": "client",
    "defaultTitle": "現金操作結果確認中，請查詢原操作收據；暫停轉帳與憑證送出。",
    "defaultBody": "現金操作結果確認中，請查詢原操作收據；暫停轉帳與憑證送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Shipments.tsx",
        "line": 1278,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ffce51b3b1155de6f0a",
    "label": "，不包含商品價值、不自動付款。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "，不包含商品價值、不自動付款。",
    "defaultBody": "，不包含商品價值、不自動付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d9eacad0c01c3f25f003",
    "label": "目前未開放，僅供條款與資料核對；不執行收費或補償。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前未開放，僅供條款與資料核對；不執行收費或補償。",
    "defaultBody": "目前未開放，僅供條款與資料核對；不執行收費或補償。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 41,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.fb4f34afe6def67c8d4c",
    "label": "讀取可信主運費與條款（不選購）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "讀取可信主運費與條款（不選購）",
    "defaultBody": "讀取可信主運費與條款（不選購）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 43,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f20989e6950fa37557ff",
    "label": "本人自願逐單選用（未預選）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本人自願逐單選用（未預選）",
    "defaultBody": "本人自願逐單選用（未預選）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.87cdda26e5e10e8da09d",
    "label": "已讀本版條款、有償性質、僅運費及既有運送責任",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已讀本版條款、有償性質、僅運費及既有運送責任",
    "defaultBody": "已讀本版條款、有償性質、僅運費及既有運送責任",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 44,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b7a87efdec60a06e60f3",
    "label": "本人選用紀錄待確認，不當成空紀錄。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "本人選用紀錄待確認，不當成空紀錄。",
    "defaultBody": "本人選用紀錄待確認，不當成空紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 45,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f303a5adf5bacb3c9d45",
    "label": "附件只能填本人私有上傳文件識別；不接受公開網址，不以圖片自判遺失。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "附件只能填本人私有上傳文件識別；不接受公開網址，不以圖片自判遺失。",
    "defaultBody": "附件只能填本人私有上傳文件識別；不接受公開網址，不以圖片自判遺失。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3ad736df2e743750cb63",
    "label": "提交人工審查，不自動補償",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "提交人工審查，不自動補償",
    "defaultBody": "提交人工審查，不自動補償",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionCandidate.tsx",
        "line": 46,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.99bdd1a5888b779a75a0",
    "label": "未開放／未承保／未要求付款。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "未開放／未承保／未要求付款。",
    "defaultBody": "未開放／未承保／未要求付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 54,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e6261231a07fa38befad",
    "label": "請先登入，僅可查看本人案件草案。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "請先登入，僅可查看本人案件草案。",
    "defaultBody": "請先登入，僅可查看本人案件草案。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 61,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.aa3022d2ecc2dc032b15",
    "label": "目前僅預覽與保存案件草案，不收費、不承保、不核款、不賠付。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "目前僅預覽與保存案件草案，不收費、不承保、不核款、不賠付。",
    "defaultBody": "目前僅預覽與保存案件草案，不收費、不承保、不核款、不賠付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 71,
        "kind": "description_attribute"
      }
    ]
  },
  {
    "id": "copy.57dd56159e1cbd75b684",
    "label": "僅預覽運費範圍；不包含商品價值，不代表可免除合規確認。終包內部分商品範圍",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅預覽運費範圍；不包含商品價值，不代表可免除合規確認。終包內部分商品範圍未定義。",
    "defaultBody": "僅預覽運費範圍；不包含商品價值，不代表可免除合規確認。終包內部分商品範圍未定義。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 73,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fe2a55f577be4f0a0b6e",
    "label": "已保存條款待確認；不以預設值冒充已保存。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "已保存條款待確認；不以預設值冒充已保存。",
    "defaultBody": "已保存條款待確認；不以預設值冒充已保存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d8862398a9275ec96eb3",
    "label": "查詢草案報價預覽（不加購）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "查詢草案報價預覽（不加購）",
    "defaultBody": "查詢草案報價預覽（不加購）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 75,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9430821bdbd349d3d152",
    "label": "建立客服案件草案（不是理賠申請）",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "建立客服案件草案（不是理賠申請）",
    "defaultBody": "建立客服案件草案（不是理賠申請）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 76,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.35f130ce7d979726727e",
    "label": "只收件與人工處理，不會核款、承保或賠付。私有文件服務未配置前請勿貼公開文",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "只收件與人工處理，不會核款、承保或賠付。私有文件服務未配置前請勿貼公開文件網址或個資。",
    "defaultBody": "只收件與人工處理，不會核款、承保或賠付。私有文件服務未配置前請勿貼公開文件網址或個資。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 76,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c0011a751ef417b95017",
    "label": "案件紀錄待確認，不是沒有案件。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "案件紀錄待確認，不是沒有案件。",
    "defaultBody": "案件紀錄待確認，不是沒有案件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 80,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a018b8a95ffbe16ddf9e",
    "label": "僅最新20件；完整歷程可由案件參照向客服查核。",
    "group": "一般頁面",
    "audience": "client",
    "defaultTitle": "僅最新20件；完整歷程可由案件參照向客服查核。",
    "defaultBody": "僅最新20件；完整歷程可由案件參照向客服查核。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/TransportProtectionDraft.tsx",
        "line": 81,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9daa76f6479b06913a50",
    "label": "正在確認我的錢包登入身分…",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "正在確認我的錢包登入身分…",
    "defaultBody": "正在確認我的錢包登入身分…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Wallet.tsx",
        "line": 28,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6e67d8b386c34281bf9e",
    "label": "現金與積分各自列示，不合併為同一餘額。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "現金與積分各自列示，不合併為同一餘額。",
    "defaultBody": "現金與積分各自列示，不合併為同一餘額。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Wallet.tsx",
        "line": 34,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b3252e650a5b7d61d3a4",
    "label": "沿用原積分規則與獨立帳本；此頁不建立新的積分折抵功能。已有積分須先依原流",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "沿用原積分規則與獨立帳本；此頁不建立新的積分折抵功能。已有積分須先依原流程處理，再抵用現金。",
    "defaultBody": "沿用原積分規則與獨立帳本；此頁不建立新的積分折抵功能。已有積分須先依原流程處理，再抵用現金。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Wallet.tsx",
        "line": 74,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.53a6261b4719275ef2b0",
    "label": "積分資料未更新，請重新讀取；現金資料仍獨立可查。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "積分資料未更新，請重新讀取；現金資料仍獨立可查。",
    "defaultBody": "積分資料未更新，請重新讀取；現金資料仍獨立可查。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Wallet.tsx",
        "line": 77,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0c233feb096a30f1c114",
    "label": "積分交易資料未更新，請重新讀取。",
    "group": "付款與發票",
    "audience": "client",
    "defaultTitle": "積分交易資料未更新，請重新讀取。",
    "defaultBody": "積分交易資料未更新，請重新讀取。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/dashboard/Wallet.tsx",
        "line": 94,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.37e45c7b3b06a0c47edd",
    "label": "購物車與您的會員帳號同步；登入網站或 App 都可接續選購。結帳時會再次",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "購物車與您的會員帳號同步；登入網站或 App 都可接續選購。結帳時會再次確認價格與可售數量。",
    "defaultBody": "購物車與您的會員帳號同步；登入網站或 App 都可接續選購。結帳時會再次確認價格與可售數量。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Cart.tsx",
        "line": 133,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.051d2a1dd362efe437bc",
    "label": "送倉後續集運另計；直送另計費用待客服確認，不計入此次商品款。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "送倉後續集運另計；直送另計費用待客服確認，不計入此次商品款。",
    "defaultBody": "送倉後續集運另計；直送另計費用待客服確認，不計入此次商品款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Cart.tsx",
        "line": 203,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9afde13eb07567ffd0cd",
    "label": "立即購買：本次只結帳此規格，其他購物車商品保留；若已有相同規格，數量已合",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "立即購買：本次只結帳此規格，其他購物車商品保留；若已有相同規格，數量已合併，請核對明細。",
    "defaultBody": "立即購買：本次只結帳此規格，其他購物車商品保留；若已有相同規格，數量已合併，請核對明細。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 457,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e4838da2a42fa13a0af4",
    "label": "一次全額銀行轉帳，訂單成立後顯示付款帳戶。成立時會再次確認售價與可售數量",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "一次全額銀行轉帳，訂單成立後顯示付款帳戶。成立時會再次確認售價與可售數量。",
    "defaultBody": "一次全額銀行轉帳，訂單成立後顯示付款帳戶。成立時會再次確認售價與可售數量。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 461,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e7000e0756fd9afdee99",
    "label": "活動模式：本次分單一件，條款",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "活動模式：本次分單一件，條款",
    "defaultBody": "活動模式：本次分單一件，條款 ",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 463,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bffba4eb5de88583f8d4",
    "label": "；只使用server簽名活動價格。一般商品價格不變。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "；只使用server簽名活動價格。一般商品價格不變。",
    "defaultBody": "；只使用server簽名活動價格。一般商品價格不變。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 463,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.883b5e5d4896441ba24b",
    "label": "購物金折抵已列入本次簽名明細；只扣原來源購物金，不扣星星老闆帳本或舊wa",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "購物金折抵已列入本次簽名明細；只扣原來源購物金，不扣星星老闆帳本或舊wallet，剩餘BASE款須人工全額核款。",
    "defaultBody": "購物金折抵已列入本次簽名明細；只扣原來源購物金，不扣星星老闆帳本或舊wallet，剩餘BASE款須人工全額核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 464,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fdfc4c1b6d99151ce007",
    "label": "購物金折抵（NT$，需重新讀取簽名明細）",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "購物金折抵（NT$，需重新讀取簽名明細）",
    "defaultBody": "購物金折抵（NT$，需重新讀取簽名明細）",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 465,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0cc4a2c9ca8207d6665c",
    "label": "商品送達指定倉庫後，將依您的會員編號辦理入庫。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "商品送達指定倉庫後，將依您的會員編號辦理入庫。",
    "defaultBody": "商品送達指定倉庫後，將依您的會員編號辦理入庫。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 491,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b6ceac1d839ca5db8836",
    "label": "同一份台灣收件資料僅供本次直送商品；送倉群組不保存，後續集運另行安排。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "同一份台灣收件資料僅供本次直送商品；送倉群組不保存，後續集運另行安排。",
    "defaultBody": "同一份台灣收件資料僅供本次直送商品；送倉群組不保存，後續集運另行安排。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 547,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.0ee8923d25fabe2e5795",
    "label": "送倉配送，無台灣收件資料。商品送至各指定倉庫，後續集運另行安排收件及運費",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "送倉配送，無台灣收件資料。商品送至各指定倉庫，後續集運另行安排收件及運費。",
    "defaultBody": "送倉配送，無台灣收件資料。商品送至各指定倉庫，後續集運另行安排收件及運費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 552,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5cdc7ff01b4fd83b5732",
    "label": "企業發票必填：8 碼統編＋公司抬頭",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "企業發票必填：8 碼統編＋公司抬頭",
    "defaultBody": "企業發票必填：8 碼統編＋公司抬頭",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 575,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.bd315ab455893a2be9b6",
    "label": "僅供個人發票，不是配送地址。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "僅供個人發票，不是配送地址。",
    "defaultBody": "僅供個人發票，不是配送地址。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 619,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.27bfcad1cb898e3cbd6d",
    "label": "發票寄送預設暫未取得，可手動填寫；這不代表登入 Email 已驗證。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "發票寄送預設暫未取得，可手動填寫；這不代表登入 Email 已驗證。",
    "defaultBody": "發票寄送預設暫未取得，可手動填寫；這不代表登入 Email 已驗證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 635,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d917c9aaadd8380cfc16",
    "label": "成立訂單後保留此次發票資料，核款及費用確認後的開立進度可在訂單查看。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "成立訂單後保留此次發票資料，核款及費用確認後的開立進度可在訂單查看。",
    "defaultBody": "成立訂單後保留此次發票資料，核款及費用確認後的開立進度可在訂單查看。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 638,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.47980e59c719755dd2ca",
    "label": "最多 2000 字，成立後不可編輯；客服可查看此備註。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "最多 2000 字，成立後不可編輯；客服可查看此備註。",
    "defaultBody": "最多 2000 字，成立後不可編輯；客服可查看此備註。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 652,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f8ffda338fb2ad6f8a1c",
    "label": "正在確認同一筆訂單結果，請勿重複建立其他訂單。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "正在確認同一筆訂單結果，請勿重複建立其他訂單。",
    "defaultBody": "正在確認同一筆訂單結果，請勿重複建立其他訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 694,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f775008a4c266ea39946",
    "label": "直送另計費用尚待客服確認，不視為零元；後續報價需您同意，非零費用須全額補",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "直送另計費用尚待客服確認，不視為零元；後續報價需您同意，非零費用須全額補款核准。",
    "defaultBody": "直送另計費用尚待客服確認，不視為零元；後續報價需您同意，非零費用須全額補款核准。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 698,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.501a619d9f28614c918b",
    "label": "我已核對最新商品、規格、數量、配送方式、原價／活動有效價與費用包含範圍，",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "我已核對最新商品、規格、數量、配送方式、原價／活動有效價與費用包含範圍，並確認收件及發票資料。",
    "defaultBody": "我已核對最新商品、規格、數量、配送方式、原價／活動有效價與費用包含範圍，並確認收件及發票資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Checkout.tsx",
        "line": 722,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.f0da7bc8ab02196294b2",
    "label": "請依本頁款項金額全額轉帳，並將憑證提供於對應款項。上傳不代表已核款，核款",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請依本頁款項金額全額轉帳，並將憑證提供於對應款項。上傳不代表已核款，核款結果以訂單狀態為準。",
    "defaultBody": "請依本頁款項金額全額轉帳，並將憑證提供於對應款項。上傳不代表已核款，核款結果以訂單狀態為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 109,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.674be689f2145f83f16e",
    "label": "・請全額補款，不分訂金／尾款。 補款不適用商品款付款期限，請依此筆款項狀",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "・請全額補款，不分訂金／尾款。 補款不適用商品款付款期限，請依此筆款項狀態提供憑證。",
    "defaultBody": "・請全額補款，不分訂金／尾款。 補款不適用商品款付款期限，請依此筆款項狀態提供憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 198,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b50002cffbc8ce2353d3",
    "label": "請重新取得付款資料後再提交憑證。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請重新取得付款資料後再提交憑證。",
    "defaultBody": "請重新取得付款資料後再提交憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 203,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.5f89105942180119e1fe",
    "label": "憑證已收件，不代表已核款。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "憑證已收件，不代表已核款。",
    "defaultBody": "憑證已收件，不代表已核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 204,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.24a773c7ca305892c2f0",
    "label": "暫時無法確認憑證結果，請查看原付款紀錄，勿重複送出。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "暫時無法確認憑證結果，請查看原付款紀錄，勿重複送出。",
    "defaultBody": "暫時無法確認憑證結果，請查看原付款紀錄，勿重複送出。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 205,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.ca054784b330d6d6672a",
    "label": "付款憑證已送出，目前等待客服核對款項，請勿重複上傳或重複轉帳。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "付款憑證已送出，目前等待客服核對款項，請勿重複上傳或重複轉帳。",
    "defaultBody": "付款憑證已送出，目前等待客服核對款項，請勿重複上傳或重複轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 221,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9d3547f129816f713b2c",
    "label": "此訂單目前無法提交付款憑證，如需協助請聯絡客服。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "此訂單目前無法提交付款憑證，如需協助請聯絡客服。",
    "defaultBody": "此訂單目前無法提交付款憑證，如需協助請聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 287,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3679a66a59aae5c0a5ab",
    "label": "各品項進度不同，請以下方逐品項貨態為準。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "各品項進度不同，請以下方逐品項貨態為準。",
    "defaultBody": "各品項進度不同，請以下方逐品項貨態為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 336,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.73dfa7c9123c413a42d3",
    "label": "商品送至指定倉庫後，仍需另行安排台灣集運，運費另計。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "商品送至指定倉庫後，仍需另行安排台灣集運，運費另計。",
    "defaultBody": "商品送至指定倉庫後，仍需另行安排台灣集運，運費另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 402,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1fc7f6e7a569279ab7f7",
    "label": "直送收件資料未提供，請聯絡客服確認。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "直送收件資料未提供，請聯絡客服確認。",
    "defaultBody": "直送收件資料未提供，請聯絡客服確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 413,
        "kind": "visible_text"
      },
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 762,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.57121a6afabc3888fd0d",
    "label": "請於付款區查看此配送組的補款金額並上傳全額轉帳憑證。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請於付款區查看此配送組的補款金額並上傳全額轉帳憑證。",
    "defaultBody": "請於付款區查看此配送組的補款金額並上傳全額轉帳憑證。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 446,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a7f8659a2d7e12e2f6d5",
    "label": "偏遠、上樓、組裝需求由客服確認，目前未確認的費用不視為零元。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "偏遠、上樓、組裝需求由客服確認，目前未確認的費用不視為零元。",
    "defaultBody": "偏遠、上樓、組裝需求由客服確認，目前未確認的費用不視為零元。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 452,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b2ec613f4f9620b6bc6c",
    "label": "直送台灣物流已包含於商品直送價，不需另建集運單支付相同運費。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "直送台灣物流已包含於商品直送價，不需另建集運單支付相同運費。",
    "defaultBody": "直送台灣物流已包含於商品直送價，不需另建集運單支付相同運費。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 456,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e5ba58762529118092e8",
    "label": "請完整查看客服說明。若報價需另付費用，同意後仍須全額補款，並經核款通過後",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請完整查看客服說明。若報價需另付費用，同意後仍須全額補款，並經核款通過後才會安排配送。",
    "defaultBody": "請完整查看客服說明。若報價需另付費用，同意後仍須全額補款，並經核款通過後才會安排配送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 477,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b5e091fde9ee49744e1d",
    "label": "我已閱讀並同意這份客服報價與另計服務內容。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "我已閱讀並同意這份客服報價與另計服務內容。",
    "defaultBody": "我已閱讀並同意這份客服報價與另計服務內容。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 497,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8ca94eed9deccccf298e",
    "label": "完成核款後安排採購，請付款前確認規格及配送方式；供貨或訂單問題請聯絡客服",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "完成核款後安排採購，請付款前確認規格及配送方式；供貨或訂單問題請聯絡客服。",
    "defaultBody": "完成核款後安排採購，請付款前確認規格及配送方式；供貨或訂單問題請聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 568,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8978caf5ebb6413e953a",
    "label": "取消後不再保留商品數量，若要購買請重新下單。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "取消後不再保留商品數量，若要購買請重新下單。",
    "defaultBody": "取消後不再保留商品數量，若要購買請重新下單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 598,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.33b95b0f18b7b20803cf",
    "label": "商品款付款期限（不適用客服補款）：",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "商品款付款期限（不適用客服補款）：",
    "defaultBody": "商品款付款期限（不適用客服補款）：",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 695,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.49e924d0eebc553badb8",
    "label": "目前尚無可處理款項，請聯絡客服確認。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "目前尚無可處理款項，請聯絡客服確認。",
    "defaultBody": "目前尚無可處理款項，請聯絡客服確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 724,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.dc55868dc7b596750407",
    "label": "目前尚無配送安排，請稍後更新訂單或聯絡客服。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "目前尚無配送安排，請稍後更新訂單或聯絡客服。",
    "defaultBody": "目前尚無配送安排，請稍後更新訂單或聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 741,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b048909f46cc636273b3",
    "label": "送倉配送，無台灣收件資料；指定倉詳見各配送組。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "送倉配送，無台灣收件資料；指定倉詳見各配送組。",
    "defaultBody": "送倉配送，無台灣收件資料；指定倉詳見各配送組。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 764,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.467401671e5e42259c72",
    "label": "找不到此訂單，請返回訂單列表。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "找不到此訂單，請返回訂單列表。",
    "defaultBody": "找不到此訂單，請返回訂單列表。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/OrderDetail.tsx",
        "line": 832,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6bf13de03e08efa7a58a",
    "label": "尚未取得商品明細，請查看訂單詳情。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "尚未取得商品明細，請查看訂單詳情。",
    "defaultBody": "尚未取得商品明細，請查看訂單詳情。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Orders.tsx",
        "line": 54,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c03cb59618dd4787fb20",
    "label": "訂單成立後以全額銀行轉帳付款，上傳憑證後等待人工核款。商城暫停購物時，既",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "訂單成立後以全額銀行轉帳付款，上傳憑證後等待人工核款。商城暫停購物時，既有訂單仍可繼續處理。",
    "defaultBody": "訂單成立後以全額銀行轉帳付款，上傳憑證後等待人工核款。商城暫停購物時，既有訂單仍可繼續處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Orders.tsx",
        "line": 103,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3a95f6bade8866f2207f",
    "label": "筆訂單 · 狀態切換僅篩選本頁，顯示",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "筆訂單 · 狀態切換僅篩選本頁，顯示",
    "defaultBody": "筆訂單 · 狀態切換僅篩選本頁，顯示",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Orders.tsx",
        "line": 108,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c875297f7b530d3759ad",
    "label": "可切換「全部」或查看其他頁，不代表所有訂單皆無此狀態。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "可切換「全部」或查看其他頁，不代表所有訂單皆無此狀態。",
    "defaultBody": "可切換「全部」或查看其他頁，不代表所有訂單皆無此狀態。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Orders.tsx",
        "line": 123,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.01ecb1ebe2b1c2f486a2",
    "label": "；每期跨SKU一件，結帳確認本期條款。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "；每期跨SKU一件，結帳確認本期條款。",
    "defaultBody": "；每期跨SKU一件，結帳確認本期條款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 444,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9a1ab180bdb54614232f",
    "label": "請選擇可售範圍內的整數數量。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請選擇可售範圍內的整數數量。",
    "defaultBody": "請選擇可售範圍內的整數數量。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 467,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.6871dd2e3a34badafa4d",
    "label": "此規格目前無法選購，請重新選擇；不會自動替換其他規格。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "此規格目前無法選購，請重新選擇；不會自動替換其他規格。",
    "defaultBody": "此規格目前無法選購，請重新選擇；不會自動替換其他規格。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 473,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.04a0c70f78e198d6e32d",
    "label": "無法確認登入狀態，請重新整理。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "無法確認登入狀態，請重新整理。",
    "defaultBody": "無法確認登入狀態，請重新整理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 478,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a8e1527a3d1a0d09978b",
    "label": "點圖放大，可用按鈕縮放 1–4 倍。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "點圖放大，可用按鈕縮放 1–4 倍。",
    "defaultBody": "點圖放大，可用按鈕縮放 1–4 倍。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 515,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2ba912b7db1d8d229757",
    "label": "保存本次選擇規格／配送偏好",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "保存本次選擇規格／配送偏好",
    "defaultBody": "保存本次選擇規格／配送偏好",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 584,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.26acbc98bc2683ac86d5",
    "label": "收藏資料暫時無法取得，不會自動替換偏好。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "收藏資料暫時無法取得，不會自動替換偏好。",
    "defaultBody": "收藏資料暫時無法取得，不會自動替換偏好。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 587,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.669fe7895be980a6446b",
    "label": "原購物車品項無效，請返回購物車。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "原購物車品項無效，請返回購物車。",
    "defaultBody": "原購物車品項無效，請返回購物車。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 589,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.75d80795812c272169a4",
    "label": "暫時無法確認原品項，請返回購物車重新整理。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "暫時無法確認原品項，請返回購物車重新整理。",
    "defaultBody": "暫時無法確認原品項，請返回購物車重新整理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 590,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.8cf5fd31852381d95adb",
    "label": "上次購物車變更尚待確認；請勿重複加入或購買。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "上次購物車變更尚待確認；請勿重複加入或購買。",
    "defaultBody": "上次購物車變更尚待確認；請勿重複加入或購買。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 592,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.51ff0f78c4fdd9e8f092",
    "label": "在 YouTube 外部觀看商品影片",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "在 YouTube 外部觀看商品影片",
    "defaultBody": "在 YouTube 外部觀看商品影片",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 613,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.cb252d95efc809c23e82",
    "label": "原操作尚待核對，請勿重複加入。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "原操作尚待核對，請勿重複加入。",
    "defaultBody": "原操作尚待核對，請勿重複加入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 687,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4102c1966b8f4854283e",
    "label": "本次僅結帳此規格；購物車已有同規格會合併數量，請在結帳頁核對。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "本次僅結帳此規格；購物車已有同規格會合併數量，請在結帳頁核對。",
    "defaultBody": "本次僅結帳此規格；購物車已有同規格會合併數量，請在結帳頁核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 691,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d6a68eec10d1e3020f31",
    "label": "找不到此商品，請返回商城重新選購。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "找不到此商品，請返回商城重新選購。",
    "defaultBody": "找不到此商品，請返回商城重新選購。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Product.tsx",
        "line": 728,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.242a47bc80a6edc9364c",
    "label": "從原快照取得規格、數量、單價、配送、折抵與含費實付；非發票，不改寫已開立",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "從原快照取得規格、數量、單價、配送、折抵與含費實付；非發票，不改寫已開立內容。附件含私人收件資料，請確認分享對象。",
    "defaultBody": "從原快照取得規格、數量、單價、配送、折抵與含費實付；非發票，不改寫已開立內容。附件含私人收件資料，請確認分享對象。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/PurchaseDetail.tsx",
        "line": 24,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2a2eaae97314e7d5c507",
    "label": "螢幕顯示可能有色差，請依文字規格確認。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "螢幕顯示可能有色差，請依文字規格確認。",
    "defaultBody": "螢幕顯示可能有色差，請依文字規格確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMFeatures.tsx",
        "line": 15,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.3af30c5e243dfb4c6e68",
    "label": "配送費單獨金額：未單列，無法拆出金額",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "配送費單獨金額：未單列，無法拆出金額",
    "defaultBody": "配送費單獨金額：未單列，無法拆出金額",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMFeatures.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.60efc170933acb2b4c3e",
    "label": "以上金額未含所有到貨費用；尚待確認的費用不是免費。另計服務須先同意報價；",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "以上金額未含所有到貨費用；尚待確認的費用不是免費。另計服務須先同意報價；如需補款，須全額付款並經核款通過後才會安排配送。",
    "defaultBody": "以上金額未含所有到貨費用；尚待確認的費用不是免費。另計服務須先同意報價；如需補款，須全額付款並經核款通過後才會安排配送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMFeatures.tsx",
        "line": 19,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.b03d3403786632e15677",
    "label": "查看變更不代表同意價格或下單；請重新核對商品與配送明細。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "查看變更不代表同意價格或下單；請重新核對商品與配送明細。",
    "defaultBody": "查看變更不代表同意價格或下單；請重新核對商品與配送明細。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMFeatures.tsx",
        "line": 21,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.86096df7efb1c7094fc5",
    "label": "目前無法購買，請確認商品或聯絡客服。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "目前無法購買，請確認商品或聯絡客服。",
    "defaultBody": "目前無法購買，請確認商品或聯絡客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMFeatures.tsx",
        "line": 29,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.a3beb72c577a07d77acc",
    "label": "憑證歷程未提供，請重新取得付款資料。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "憑證歷程未提供，請重新取得付款資料。",
    "defaultBody": "憑證歷程未提供，請重新取得付款資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/WMProof.tsx",
        "line": 26,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.fe9c45e91f8cb838d64f",
    "label": "收藏不保留庫存或鎖定價格，購買時請重新確認。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "收藏不保留庫存或鎖定價格，購買時請重新確認。",
    "defaultBody": "收藏不保留庫存或鎖定價格，購買時請重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/Wishlist.tsx",
        "line": 27,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.c104d6644ec281eeded2",
    "label": "核對原扣抵收據與零票財務待辦…",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "核對原扣抵收據與零票財務待辦…",
    "defaultBody": "核對原扣抵收據與零票財務待辦…",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/ZeroFulfillment.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.9c5cb7b5f3d3b24335da",
    "label": "核對暫時無法取得，請只更新原訂單；不據此開放履約。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "核對暫時無法取得，請只更新原訂單；不據此開放履約。",
    "defaultBody": "核對暫時無法取得，請只更新原訂單；不據此開放履約。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/ZeroFulfillment.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.50575400f7627c58b9ed",
    "label": "稅務待辦：FINANCE_REQUIRED。未開立、未作廢，無須再轉帳；",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "稅務待辦：FINANCE_REQUIRED。未開立、未作廢，無須再轉帳；不派送外部零元收款或零元電子發票。",
    "defaultBody": "稅務待辦：FINANCE_REQUIRED。未開立、未作廢，無須再轉帳；不派送外部零元收款或零元電子發票。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/ZeroFulfillment.tsx",
        "line": 18,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.e70992b6cf39e0d8daa6",
    "label": "既有訂單仍可查看、轉帳及處理。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "既有訂單仍可查看、轉帳及處理。",
    "defaultBody": "既有訂單仍可查看、轉帳及處理。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 242,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.4f2316c4cc993bd3d0b9",
    "label": "含商品及工廠到倉運費，台灣集運另計。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "含商品及工廠到倉運費，台灣集運另計。",
    "defaultBody": "含商品及工廠到倉運費，台灣集運另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 257,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.d81bba995ef2acc4eb6c",
    "label": "直送台灣價｜加值服務需確認",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "直送台灣價｜加值服務需確認",
    "defaultBody": "直送台灣價｜加值服務需確認",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 263,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.1702a3bc3830f4782429",
    "label": "含商品及台灣端物流；偏遠、上樓、組裝費需客服確認，同意報價並完成所需補款",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "含商品及台灣端物流；偏遠、上樓、組裝費需客服確認，同意報價並完成所需補款核准後安排配送。",
    "defaultBody": "含商品及台灣端物流；偏遠、上樓、組裝費需客服確認，同意報價並完成所需補款核准後安排配送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 264,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.2af9eb9bc41ef43cb5fe",
    "label": "此品項目前無法結帳，請調整數量或移除。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "此品項目前無法結帳，請調整數量或移除。",
    "defaultBody": "此品項目前無法結帳，請調整數量或移除。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 399,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.683e167ad76bbb87a0e8",
    "label": "請輸入可售範圍內的整數。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "請輸入可售範圍內的整數。",
    "defaultBody": "請輸入可售範圍內的整數。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/components.tsx",
        "line": 435,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "copy.7b9522d56b6799b80490",
    "label": "。中國到倉不等於掃碼入庫或台灣收貨完成。",
    "group": "商城",
    "audience": "client",
    "defaultTitle": "。中國到倉不等於掃碼入庫或台灣收貨完成。",
    "defaultBody": "。中國到倉不等於掃碼入庫或台灣收貨完成。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "client/src/pages/mall/v397.tsx",
        "line": 142,
        "kind": "visible_text"
      }
    ]
  },
  {
    "id": "owner.coin-policy",
    "label": "小豬幣推薦、消費回饋與活動規則",
    "group": "小豬幣與推廣",
    "ownerPath": "/admin/piggy-coins",
    "audience": "admin",
    "defaultTitle": "小豬幣推薦、消費回饋與活動規則",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.business-policy",
    "label": "商業會員價格、期限與優惠",
    "group": "會員與權益",
    "ownerPath": "/admin/member-levels",
    "audience": "admin",
    "defaultTitle": "商業會員價格、期限與優惠",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.protection-policy",
    "label": "運輸保障費率、理賠倍數與條款",
    "group": "包裹與集運",
    "ownerPath": "/admin/service-items",
    "audience": "admin",
    "defaultTitle": "運輸保障費率、理賠倍數與條款",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.rates",
    "label": "運費與偏遠地區計費規則",
    "group": "包裹與集運",
    "ownerPath": "/admin/rates",
    "audience": "admin",
    "defaultTitle": "運費與偏遠地區計費規則",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.static-content",
    "label": "關於我們、聯絡資訊、集運指南與服務條款",
    "group": "內容與通知",
    "ownerPath": "/admin/static-content",
    "audience": "admin",
    "defaultTitle": "關於我們、聯絡資訊、集運指南與服務條款",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.news",
    "label": "公告與新聞文章",
    "group": "內容與通知",
    "ownerPath": "/admin/news",
    "audience": "admin",
    "defaultTitle": "公告與新聞文章",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.faq",
    "label": "常見問題與答案",
    "group": "內容與通知",
    "ownerPath": "/admin/faq",
    "audience": "admin",
    "defaultTitle": "常見問題與答案",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.line-templates",
    "label": "LINE 自動通知文字",
    "group": "內容與通知",
    "ownerPath": "/admin/settings#push_templates",
    "audience": "admin",
    "defaultTitle": "LINE 自動通知文字",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.announcement",
    "label": "首頁即時公告",
    "group": "內容與通知",
    "ownerPath": "/admin/settings#announcement",
    "audience": "admin",
    "defaultTitle": "首頁即時公告",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "owner.tutorial",
    "label": "物流操作教學",
    "group": "內容與通知",
    "ownerPath": "/admin/settings#logistics_tutorial",
    "audience": "admin",
    "defaultTitle": "物流操作教學",
    "defaultBody": "此內容由原設定管理，請前往設定查看及修改。",
    "mode": "linked",
    "sourceRefs": []
  },
  {
    "id": "copy.033a9ba305e3de6713d5",
    "label": "教學看過不代表已完成預報、付款或收貨。點圖片放大 · 可分享原圖",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "教學看過不代表已完成預報、付款或收貨。點圖片放大 · 可分享原圖",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/engagement/content.tsx",
        "line": 90,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/app/public-content.tsx",
        "line": 75,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.036a5b3efedd8a985c5a",
    "label": "基本資料",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "基本資料",
    "defaultBody": "請核對商品名稱與申報件數。申報件數與倉庫分箱數分開記錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/package-edit.tsx",
        "line": 257,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.0c2fa62a95b635524c1a",
    "label": "錢包餘額・NT$",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "錢包餘額・NT$",
    "defaultBody": "確認入帳的溢繳款會存入錢包，可在本人已核費的集運單使用。錢包餘額與小豬幣分開記錄，目前不提供儲值或提款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/wallet.tsx",
        "line": 67,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.124b85e61f2f21196927",
    "label": "兌換說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "兌換說明",
    "defaultBody": "確認兌換後，會以當時可用小豬幣與庫存完成兌換。成功品項可在背包核對。未開放品項無法兌換；客服維持免費。若結果待確認，下拉只查核原收據，請勿再次送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coin-shop.tsx",
        "line": 138,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.13ab0c98934740889153",
    "label": "月／季／年排行榜",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "月／季／年排行榜",
    "defaultBody": "以有效星星老闆期間內已核定的直推淨取得量排名；折抵／提款不降低成績。待核定、斷訂、舊點、贈點及團購不計；退款歸原取得期，同分同名次。榜不授提款權。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/member/agentRewardsScreen.tsx",
        "line": 35,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.1531912fd568cbe082b1",
    "label": "發票寄送 Email",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "發票寄送 Email",
    "defaultBody": "只設定發票寄送地址，不更改登入 Email 或登入方式。請輸入兩次防止打錯字，不需驗證信或驗證碼，也不影響登入。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/email-setup.tsx",
        "line": 73,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/components.tsx",
        "line": 100,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.15ec7813c09e692e9126",
    "label": "原選用核款後的遺失案件",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "原選用核款後的遺失案件",
    "defaultBody": "只填本人私有上傳文件識別；不接受公開網址。沒有私有附件配置時不能提交證據案件。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/transportProtectionCandidateScreen.tsx",
        "line": 22,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.160c4e7a023fca39f69d",
    "label": "常見問題",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "常見問題",
    "defaultBody": "包裹內有海快/海運計費重疊，請聯繫客服人員",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/public-content.tsx",
        "line": 47,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.193e0668d017109d1e89",
    "label": "所選包裹",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "所選包裹",
    "defaultBody": "確認時重新核對本人、倉庫、狀態與商品資料。只會選取已成功載入的包裹，不包含尚未載入的歷史紀錄。勾選包裹可跨頁保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/packages/pages.tsx",
        "line": 86,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.1c6a67f9ff42b43542df",
    "label": "大使首發核實說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "大使首發核實說明",
    "defaultBody": "須作品審核通過，不即時入帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 213,
        "kind": "explicit-rule-fragment"
      },
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 83,
        "kind": "presentation-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.1d9a7d782e5c62aa5340",
    "label": "小豬幣與折抵",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "小豬幣與折抵",
    "defaultBody": "NT$1＝10 小豬幣，每幣為 NT$0元10分。僅用於運費折抵與已開放活動，不提供提領。待審或預計獎勵不是可用餘額；原有 POINTS 紀錄另行保留、不併入小豬幣。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 205,
        "kind": "explicit-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.2268f37da3ea861c7e5d",
    "label": "附加服務費用",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "附加服務費用",
    "defaultBody": "以下為本單已選服務的原費用或計費基礎；實際應付以核定費用明細為準。作業進度與結果請查看下方紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 341,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.22d0a5cc4ffd1838dea1",
    "label": "提交本人作品",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "提交本人作品",
    "defaultBody": "作品需為本人原創，並依活動規則核實。下拉與切換步驟會保留輸入。操作結果待確認時，請下拉查核原收據，不要重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coin-task.tsx",
        "line": 202,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.235778c6ec8e69d21c71",
    "label": "付款方式說明",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "付款方式說明",
    "defaultBody": "先確認原折抵，再取得系統付款方式與含費實付。尚未完成設定的方式不開放；已送出的線上付款只能查核原付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-cashier.tsx",
        "line": 191,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.242572f015949bd0527f",
    "label": "付款截圖 *（10 MB 以內）",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "付款截圖 *（10 MB 以內）",
    "defaultBody": "選圖不會送出，確認後再按下方送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-proof.tsx",
        "line": 38,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.24e0daa36ec9bb18d6df",
    "label": "餘額與小豬幣",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "餘額與小豬幣",
    "defaultBody": "先使用適用的運費券，再選擇小豬幣與錢包餘額。填寫金額不會直接扣款，請先預覽再確認。舊積分獨立保留，不會轉入新幣餘額或改變原本可用額。發票依折抵後的實付金額開立。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/ShipmentCoinRedemptionPanel.tsx",
        "line": 36,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.2af931790f69c5ebd1c5",
    "label": "保存本人客服案件草案",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "保存本人客服案件草案",
    "defaultBody": "請勿貼公開文件網址或個資。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/transportProtectionScreen.tsx",
        "line": 25,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.2b321cd51e22c0a5e4c0",
    "label": "上次線上付款",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "上次線上付款",
    "defaultBody": "只查詢本單原付款。返回 App 或關閉付款視窗後，仍以本單確認的付款紀錄為準。結果未確認前，請勿重新付款或改用轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 314,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.2b9738131ef2c1d01901",
    "label": "商品照片",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "商品照片",
    "defaultBody": "點圖放大",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/components.tsx",
        "line": 68,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.37d7118c4558464215f6",
    "label": "此服務目前未開放",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "此服務目前未開放",
    "defaultBody": "功能開放狀態仍以會員權限與系統確認為準。\\n可返回個人資料查看目前提供的會員服務。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/ui/MemberFeatureGate.tsx",
        "line": 14,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.39d2a1051807148bd161",
    "label": "1 點折 1 元，運費折抵上限 20%。普通、活動與歷史點不因此變成可提",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "1 點折 1 元，運費折抵上限 20%。普通、活動與歷史點不因此變成可提現，只能折運費；具可提領來源不代表已符合提現資格。凍結、提現中與已用積分不能重複使用，到期保點。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/member/agentSubscriptionMemberSummary.tsx",
        "line": 13,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.3b585b7df74045ca3424",
    "label": "請依本單顯示的剩餘金額轉帳，再上傳付款憑證供人工核款。使用錢包後，只需轉",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "請依本單顯示的剩餘金額轉帳，再上傳付款憑證供人工核款。使用錢包後，只需轉帳剩餘金額，請勿重複轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 320,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.3b9d63207909d86c1b7b",
    "label": "本次使用選擇",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "本次使用選擇",
    "defaultBody": "小豬幣可用於運費或指定活動。本筆小豬幣可用範圍由系統確認；新客消費券可抵商城商品款，每單限一張，不找零。付款結果仍在確認時，請勿重複付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/MallDeductions.tsx",
        "line": 96,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.3bed072a40d85beddb73",
    "label": "選擇推廣平台",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "選擇推廣平台",
    "defaultBody": "先選平台，再選活動。提交作品後由管理核實；通過後依當期規則發放。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 234,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.3ce5f05cf7089555a9c9",
    "label": "選擇規格，確認價格與交期",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "選擇規格，確認價格與交期",
    "defaultBody": "可選送集運倉或包郵到台。起價依商品規格；購買前請核對價格、可售數量與交期。付款依商城原有方式；送集運倉的後續集運費另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall.tsx",
        "line": 73,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.3d1a358c38b92b3fc610",
    "label": "付款憑證圖片",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "付款憑證圖片",
    "defaultBody": "請選擇 5 MB 以內的 JPEG、PNG 或 HEIC 付款截圖，再按「送出付款憑證」。核款完成前，請勿重複轉帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 321,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.40f17b13702628e9a39b",
    "label": "選擇這次的活動",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "選擇這次的活動",
    "defaultBody": "2 選活動 · 作品審核後發放",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 274,
        "kind": "CoinSocialHeading.subtitle"
      }
    ]
  },
  {
    "id": "copy.45354df23348616d725b",
    "label": "活動參與方式",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "活動參與方式",
    "defaultBody": "核對本期活動與邀請進度；訂單價格與商品付款仍於商城確認，本頁不另建立付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/invite-campaign.tsx",
        "line": 30,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.45c1b9c3af48f9d0fffa",
    "label": "目前僅供查看",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "目前僅供查看",
    "defaultBody": "若需修改請聯繫客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/packages/pages.tsx",
        "line": 66,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.4d62ed3925b47ebf97b1",
    "label": "月／季／年排行榜",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "月／季／年排行榜",
    "defaultBody": "以有效星星老闆期間內已核定的直推淨取得量排名；折抵／提領不降低成績。待核定、斷訂、舊點、贈點及團購不計；退款歸原取得期，同分同名次。榜不授提領權。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/agent-rewards.tsx",
        "line": 45,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.4ecf68623cd571cb2885",
    "label": "包裹與規格",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "包裹與規格",
    "defaultBody": "箱體示意；以本單真實量測資料為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 325,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 335,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.50cb085cef6fb37c5810",
    "label": "倉庫實測外箱明細",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "倉庫實測外箱明細",
    "defaultBody": "下列尺寸與重量均依本版報價，不以圖片推算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/sea-express-quote.tsx",
        "line": 122,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/shipping/warehouseOperationsScreen.tsx",
        "line": 40,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.5285b7bf5f80be0dc3ad",
    "label": "大使申請說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "大使申請說明",
    "defaultBody": "推廣大使免費申請，不等於付費商業會員，也不依舊星星資格。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 510,
        "kind": "explicit-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.52ea994764147795a070",
    "label": "保留完整地址。新增後可帶入集運資料；返回不會儲存。偏遠配送費於建立集運時",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "保留完整地址。新增後可帶入集運資料；返回不會儲存。偏遠配送費於建立集運時重新確認。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 48,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.5913b0a72a8091d74772",
    "label": "配送進度",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "配送進度",
    "defaultBody": "左右滑動查看每一步。標示「目前」的是本單目前的物流階段；沒有發生時間的步驟不代表已完成。已送達與已確認收貨分開記錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/detail.tsx",
        "line": 44,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.5983c99fbd2ab1e81be1",
    "label": "我的訂閱申請",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "我的訂閱申請",
    "defaultBody": "建立申請、送出憑證與人工核准為不同步驟。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/agent-subscription.tsx",
        "line": 74,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/agentSubscriptionScreen.tsx",
        "line": 68,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.5b64675094c155ae0de5",
    "label": "選擇常用收件人",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "選擇常用收件人",
    "defaultBody": "請核對完整地址與發票資料，帶入後仍可修改。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/RecipientSelector.tsx",
        "line": 12,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.61e8bfa2e6fd81eb2df0",
    "label": "錢包餘額",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "錢包餘額",
    "defaultBody": "錢包餘額與小豬幣分開記錄。確認入帳的溢繳款可在本人已核費的集運單使用，目前不提供儲值或提款；可用餘額不代表本單可全額使用，以收銀台預覽為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 128,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.658fc6dbe701c3c68516",
    "label": "作品發放說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "作品發放說明",
    "defaultBody": "管理核實通過才發放，提交不代表已入帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 261,
        "kind": "explicit-rule-fragment"
      },
      {
        "file": "app/app/piggy-coin-task.tsx",
        "line": 128,
        "kind": "presentation-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.66cbff53c3b40b357712",
    "label": "商品款說明",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "商品款說明",
    "defaultBody": "依實際勾選計算；後續集運費另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/components.tsx",
        "line": 103,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.675801dd0a78ec7fc2fd",
    "label": "LINE 綁定",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "LINE 綁定",
    "defaultBody": "綁定不代表每則提醒都已送達，完整進度請看通知中心。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 143,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/components.tsx",
        "line": 25,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.67869e747208aca3b094",
    "label": "聯絡資料設定",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "聯絡資料設定",
    "defaultBody": "發票寄送 Email 請至獨立設定。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 155,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.6882f6691cace94a2c5c",
    "label": "寄倉與複製",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "寄倉與複製",
    "defaultBody": "完整地址與會員識別一次複製",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 153,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.a3817a0585192630233d",
    "label": "同輪三張文件（每張5 MB以內）",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "同輪三張文件（每張5 MB以內）",
    "defaultBody": "iCloud 文件請先下載到裝置。選圖不會上傳。每次上傳都會重新核對本次資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/member/privateVerificationScreen.tsx",
        "line": 108,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.73e299057de5ce49a4f8",
    "label": "收件人身分",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "收件人身分",
    "defaultBody": "請核對收件人本人的身分證字號。返回上一步會保留已填資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 83,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.7417f5e1dafa4937c5e4",
    "label": "把心意用在下一趟",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "把心意用在下一趟",
    "defaultBody": "使用申請送出後會顯示待核實。實際折抵以適用訂單結帳結果為準。已完成使用的道具不能再次使用。操作結果待確認時，請下拉查核原收據，不要重送。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coin-inventory.tsx",
        "line": 85,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.743dbe031d0b3e422acf",
    "label": "核對與接受報價",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "核對與接受報價",
    "defaultBody": "請先核對倉庫量好的外箱與費用，再勾選接受這一版。還沒核價就不用付款；收到報價不等於已同意。上傳憑證不等於核款；報價不是品質保證。偏遠估費以客服確認為準，不回算舊單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/warehouseOperationsScreen.tsx",
        "line": 33,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.77fc388aea628a9e5905",
    "label": "自訂專屬口令",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "自訂專屬口令",
    "defaultBody": "請輸入 3～32 個字元，限英文字母、數字、底線（_）及連字號（-），不可含中文或空白。例如：PIGGY_888。英文字母會統一轉為大寫。\n\n推廣大使申請審核通過後，可將此口令分享給新會員，在「新人綁定」輸入口令，建立與你的推薦關係。此口令不是登入密碼。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 753,
        "kind": "CoinField.help"
      }
    ]
  },
  {
    "id": "copy.7b90c7001b3950676591",
    "label": "新人綁定推薦",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "新人綁定推薦",
    "defaultBody": "普通好友推薦與大使口令互斥，不可疊領；綁定後不能自行更換。大使口令限註冊後24小時內，限政策生效後新帳戶、無舊推薦與歷史訂單，資格由服務核實。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 652,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.7ebf6d2868c5d142aaa0",
    "label": "錢包紀錄",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "錢包紀錄",
    "defaultBody": "這裡列出錢包入帳、集運使用及取消未付款集運後的退還紀錄。可用上一頁、下一頁查看較早的紀錄。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/wallet.tsx",
        "line": 68,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/cashWallet/components.tsx",
        "line": 44,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.82048cace1a2550d2eaf",
    "label": "錢包餘額",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "錢包餘額",
    "defaultBody": "確認入帳的溢繳款會存入錢包，可在本人已核費的集運單使用。錢包餘額與積分分開記錄，目前不提供儲值或提款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/cashWallet/components.tsx",
        "line": 39,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.85369b6b279d4b3ea262",
    "label": "小豬幣與運費折抵",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "小豬幣與運費折抵",
    "defaultBody": "待入帳回饋不計入可用小豬幣，累計回饋不是目前餘額。於本人已核價集運單確認資格與可用小豬幣後選用。先確認折抵，再選付款方式；原應收已含折抵，不重複扣減。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/wallet.tsx",
        "line": 87,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.86c40504a6d58b8e4b3e",
    "label": "箱體尺寸圖解",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "箱體尺寸圖解",
    "defaultBody": "長、寬、高以公分（cm）填寫；重量以公斤（kg）填寫。海快使用最後打包外箱的量測，不以來源商品推算外箱。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/calculator.tsx",
        "line": 123,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.87eeebd15506c03fec10",
    "label": "取消與退款是獨立狀態。請以本單取消結果、原付款及原退款紀錄分別核對。",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "取消與退款是獨立狀態。請以本單取消結果、原付款及原退款紀錄分別核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/detail.tsx",
        "line": 70,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.8a447b845d5380dd09aa",
    "label": "運費覆核",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "運費覆核",
    "defaultBody": "該包裹二次打包後，會因為選擇的附加服務(保護、加固)而增加重量、材積。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/SeaExpressInvoicePanel.tsx",
        "line": 28,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.8ac37ac97ad57a7183ff",
    "label": "建立本人驗證申請",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "建立本人驗證申請",
    "defaultBody": "年費申請依據會自動核對，不需要另外填寫。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/private-verification.tsx",
        "line": 109,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/privateVerificationScreen.tsx",
        "line": 104,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.8af95d99a9099edc41eb",
    "label": "分享集運日常",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "分享集運日常",
    "defaultBody": "記錄你的真實體驗",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 245,
        "kind": "CoinSocialHeading.subtitle"
      }
    ]
  },
  {
    "id": "copy.903a9ae6c9906aaccdfa",
    "label": "請先完成本單全額轉帳，再選擇付款截圖。付款圖片不等於已入帳，仍需人工核款",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "請先完成本單全額轉帳，再選擇付款截圖。付款圖片不等於已入帳，仍需人工核款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/agent-subscription.tsx",
        "line": 76,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/agentSubscriptionScreen.tsx",
        "line": 70,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.9254ebaa68fa846bda98",
    "label": "推薦好友",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "推薦好友",
    "defaultBody": "好友完成集運前三單，發送200/300/500幣。所有一般會員均可直接推薦，不需付費會員資格。只計直接推薦。真付款核實且完成的合格集運，才依當期規則發放；同一合格訂單不重複發放。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 615,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.93b6463bf37191c7eb41",
    "label": "運費優惠券",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "運費優惠券",
    "defaultBody": "運費卡與會員運費優惠擇優使用，不重複折扣。請先預覽適用金額，再確認使用；之後可繼續選擇小豬幣與錢包餘額。取消訂單後，已使用的券不會自動恢復。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/ShipmentBenefitItemCard.tsx",
        "line": 33,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.9d62fac932d660bac3a4",
    "label": "我的邀請進度說明",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "我的邀請進度說明",
    "defaultBody": "私有身分與銀行覆核由授權服務處理，不能在此上傳公開證件。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/invite-campaign.tsx",
        "line": 42,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/mall/inviteCampaignScreen.tsx",
        "line": 31,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.9e26cc999e34cd3e851a",
    "label": "送集運倉收件資料",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "送集運倉收件資料",
    "defaultBody": "商品送至指定集運倉，不需填台灣收件資料；台灣集運另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/components.tsx",
        "line": 108,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.a35701a7267a2bdf46e6",
    "label": "本人直推貢獻查詢",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "本人直推貢獻查詢",
    "defaultBody": "下方依本人客戶查對碼分組；遮罩交易參照，不顯示電話地址或完整訂單。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/agent-rewards.tsx",
        "line": 43,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/agentRewardsScreen.tsx",
        "line": 34,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.a71c2bfdb817c6766a44",
    "label": "貼文保留期間",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "貼文保留期間",
    "defaultBody": "貼文須保留6個月。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 76,
        "kind": "explicit-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.ab755de7a9433286ad31",
    "label": "收件資料",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "收件資料",
    "defaultBody": "請填寫收件人本人資料與完整地址，包含郵遞區號、縣市、區鄉鎮、路段、門牌及樓層。地址會依原文保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 70,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.af814f27ebab6bcd5922",
    "label": "本單費用",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "本單費用",
    "defaultBody": "費用以本單核定明細為準。小豬幣折抵已包含在最新金額內；使用錢包餘額後，請依顯示的剩餘金額轉帳。尚未核定費用時，請先等候通知，不用付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 260,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.b956948365d098a76971",
    "label": "我的小豬幣",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "我的小豬幣",
    "defaultBody": "小豬幣可折抵運費及參與 App 活動。折抵比例與上限依結帳時的系統設定顯示；已使用或凍結的部分不能重複折抵。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 129,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.c128f1ca7ad227f8aac6",
    "label": "費用待確認",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "費用待確認",
    "defaultBody": "倉庫完成打包與核價後會通知你。海快請先查看並接受最新報價，再進行付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 278,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.c138285eb09a896fb65b",
    "label": "小豬幣用途",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "小豬幣用途",
    "defaultBody": "10 幣折抵 NT$1，僅折抵、不提領。待審與預計獎勵不列入可用餘額。原有獎勵紀錄另行保留，折抵金額以訂單確認為準。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 112,
        "kind": "CoinHelp.help"
      }
    ]
  },
  {
    "id": "copy.c2e4a68c17734206e667",
    "label": "目前僅供查看",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "目前僅供查看",
    "defaultBody": "若需修改，請聯繫客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/package-edit.tsx",
        "line": 289,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.c985255a44a5c1072779",
    "label": "文件與銀行驗證說明",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "文件與銀行驗證說明",
    "defaultBody": "由授權人員核對本人資料；上傳文件不代表審核通過。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/private-verification.tsx",
        "line": 97,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/privateVerificationScreen.tsx",
        "line": 92,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.ca02a50a446077e8c41f",
    "label": "推薦核實說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "推薦核實說明",
    "defaultBody": "須由服務核實付款、完成與推薦資格；綁定或下單不代表獎勵已入帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 624,
        "kind": "explicit-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.cb4fd007185ceee8643d",
    "label": "大使口令說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "大使口令說明",
    "defaultBody": " 專屬口令須管理核准；普通推薦與大使口令互斥。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 510,
        "kind": "explicit-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.d14c7bb1552b7612e291",
    "label": "推薦訂單核實說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "推薦訂單核實說明",
    "defaultBody": "以真付款核實且完成的合格集運事件判定，只計直接推薦；同一合格訂單不重複發放。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 209,
        "kind": "explicit-rule-fragment"
      },
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 82,
        "kind": "presentation-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.d1da3a6dc059b76d7a9a",
    "label": "星星老闆年費",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "星星老闆年費",
    "defaultBody": "提前續年接現有最晚到期日；已到期從審核日續起。不自動續扣，訂單保存價格與條款版本。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/agent-subscription.tsx",
        "line": 61,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/agentSubscriptionScreen.tsx",
        "line": 55,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.d22187c840971c8ca362",
    "label": "選擇付款方式",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "選擇付款方式",
    "defaultBody": "只顯示目前開放的付款方式。手續費與含費總額列在各方式下方。使用積分或錢包後，請依本單更新的剩餘金額付款。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/shipping/ShipmentCashier.tsx",
        "line": 54,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.d2319e87ac1ed6c77fdc",
    "label": "一段日常，一次分享",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "一段日常，一次分享",
    "defaultBody": "寫下你的集運故事",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 255,
        "kind": "CoinSocialHeading.subtitle"
      }
    ]
  },
  {
    "id": "copy.d6e26e0f2b935039d341",
    "label": "星星老闆積分與直推成績",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "星星老闆積分與直推成績",
    "defaultBody": "好友貢獻與積分來源，清楚查看。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/member/agentRewardsScreen.tsx",
        "line": 30,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.dbdd3283f6a9319a3fed",
    "label": "購買與配送須知",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "購買與配送須知",
    "defaultBody": "商品款以本單剩餘金額銀行轉帳。包郵到台的偏遠、上樓、組裝服務與附加費須另由客服確認；送集運倉的後續集運費另計。可在訂單管理提出退貨申請，核准不代表退款；須核對實收、發票與原付款紀錄後完成退款。活動商品及未付款取消仍依原限制。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-checkout.tsx",
        "line": 68,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.e18eabcbac94f8627691",
    "label": "作品證明說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "作品證明說明",
    "defaultBody": "請提供本人公開作品網址與可核實的證明。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 258,
        "kind": "explicit-rule-fragment"
      },
      {
        "file": "app/app/piggy-coin-task.tsx",
        "line": 127,
        "kind": "presentation-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.e28cf7d6ff3e5956602c",
    "label": "操作待確認",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "操作待確認",
    "defaultBody": "原操作尚未確定，提交與兌換已鎖定。下拉只查核原操作收據，不會重新送出。請等待確認，或聯繫免費客服。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/components.tsx",
        "line": 291,
        "kind": "CoinHelp.help"
      }
    ]
  },
  {
    "id": "copy.e4adf71394e561604bba",
    "label": "邀請有禮・活動參與方式",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "邀請有禮・活動參與方式",
    "defaultBody": "核對本期活動與真實邀請進度；訂單仍沿原商城確認價格與付款，不在此另建支付。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/inviteCampaignScreen.tsx",
        "line": 29,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.e65c2bbecf97372b7db2",
    "label": "收件資料",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "收件資料",
    "defaultBody": "常用收件人只保存目前資料，不變更預設收件人，也不建立集運單或付款。電話不是統一編號。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-create.tsx",
        "line": 181,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.e7c17fa5d4b56f0e9290",
    "label": "目前會員資格",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "目前會員資格",
    "defaultBody": "一般會員也可依新規則透過推薦賺取折運費積分；非有效星星老闆期間的新來源永久只折運費，不可提領，續訂不追溯升級。憑證送出、付款待審或未核准，都不代表星星老闆資格生效。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/agent-subscription.tsx",
        "line": 43,
        "kind": "HelpHeading.help"
      },
      {
        "file": "app/src/lib/member/agentSubscriptionScreen.tsx",
        "line": 37,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.ea1718edaa8bf00e9e15",
    "label": "分享，讓心意累積",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "分享，讓心意累積",
    "defaultBody": "有推廣或直接推薦紀錄，就會自動列榜，無須加入排行。榜上只顯示安全公開LINE頭像、打碼會員編號與數字，不公開完整RP、手機或地址；缺少安全頭像時顯示預設圖。小豬幣總榜依可用幣，月榜／週榜依台灣時區當期已入帳收入，週一00:00起算；推廣大使依直接推薦人數，最多前10名。同分依先達成者優先，最後以穩定識別排序，不並列。金銀銅徽章僅表示本次前三名，不代表永久會員等級或資格。免費大使申請與作品審核規則維持不變。",
    "mode": "linked",
    "sourceRefs": [
      {
        "file": "app/app/piggy-coin-ranking.tsx",
        "line": 43,
        "kind": "CoinCard.help"
      }
    ]
  },
  {
    "id": "copy.ef4ba1d66d7e4961ef8d",
    "label": "本次三張文件（每張5 MB以內）",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "本次三張文件（每張5 MB以內）",
    "defaultBody": "iCloud 文件請先下載到裝置。選圖不會上傳。每次上傳都會重新核對本次申請資料。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/private-verification.tsx",
        "line": 113,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.f32e6196d3f9522f92fe",
    "label": "請先到包裹頁選取要集運的包裹，可跨頁選取。箱體示意；以本單真實量測資料為",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "使用說明",
    "defaultBody": "請先到包裹頁選取要集運的包裹，可跨頁選取。箱體示意；以本單真實量測資料為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-create.tsx",
        "line": 179,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.f5b52afafcd56b1a9553",
    "label": "商品類別判定",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "商品類別判定",
    "defaultBody": "商品類別僅供申報建議；實際計費等級由管理員審核判定。認領不等於可集運。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/packages/components.tsx",
        "line": 94,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.f688a98a63c9a404a18d",
    "label": "日期條件",
    "group": "App 說明",
    "audience": "client",
    "defaultTitle": "日期條件",
    "defaultBody": "依包裹建立日期篩選",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/packages.tsx",
        "line": 232,
        "kind": "HelpHeading.help"
      }
    ]
  },
  {
    "id": "copy.fd90a7d554e039eebbd5",
    "label": "貼文逐期核實說明",
    "group": "小豬幣說明",
    "audience": "client",
    "defaultTitle": "貼文逐期核實說明",
    "defaultBody": "首次審核通過後發首期金幣，後續逐月到期重新核實資格，每次只發一期金幣，不一次領全；刪文停止後續發放，不追回已發金幣。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/api.ts",
        "line": 226,
        "kind": "explicit-rule-fragment"
      },
      {
        "file": "app/app/piggy-coins.tsx",
        "line": 84,
        "kind": "presentation-rule-fragment"
      },
      {
        "file": "app/app/piggy-coin-task.tsx",
        "line": 129,
        "kind": "presentation-rule-fragment"
      }
    ]
  },
  {
    "id": "copy.9075a505ce52ff0d8f1e",
    "label": "運費試算・尺寸與包裹輸入",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "運費試算・尺寸與包裹輸入",
    "defaultBody": "長、寬、高填公分（cm）；實重填公斤（kg）。可新增多件包裹，依管理費率與派送地址試算。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/calculator.tsx",
        "line": 91,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.167360c1d3ed2429eda5",
    "label": "商城結帳・報價核對",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "商城結帳・報價核對",
    "defaultBody": "下拉更新本次商品報價；核對價格後再前往下一步。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-checkout.tsx",
        "line": 59,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.1c59a258ff3488ca7f37",
    "label": "商城訂單・集運倉配送",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "商城訂單・集運倉配送",
    "defaultBody": "送至本單指定集運倉，台灣集運另計。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-order.tsx",
        "line": 59,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.e493901c6c61e6eb7d42",
    "label": "商城商品・加入購物車說明",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "商城商品・加入購物車說明",
    "defaultBody": "加入後核對同規格累計數量，再結帳。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-product.tsx",
        "line": 60,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.ff9a263a6656cef60aeb",
    "label": "商城付款憑證・圖片格式",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "商城付款憑證・圖片格式",
    "defaultBody": "支援 JPEG、PNG、HEIC。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/mall-proof.tsx",
        "line": 39,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.c70ddcf7036c8d8e01e8",
    "label": "通知中心・查看與隱藏通知",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "通知中心・查看與隱藏通知",
    "defaultBody": "物流、訂單與服務提醒。左滑可隱藏通知，業務紀錄仍保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/notifications.tsx",
        "line": 33,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.9953f033299a58db1e4a",
    "label": "包裹預報・填寫與送出方式",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "包裹預報・填寫與送出方式",
    "defaultBody": "先選送達倉庫，再填資料與商品照片；物流編號可稍後補。確認後才會送出。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/package-prealert.tsx",
        "line": 244,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.d1ffee37061b46fc5d08",
    "label": "會員中心・分享推廣小豬幣",
    "group": "小豬幣推廣說明",
    "audience": "client",
    "defaultTitle": "會員中心・分享推廣小豬幣",
    "defaultBody": "每位會員都能參與推廣，將小豬幣用於運費與 App 活動。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/profile.tsx",
        "line": 134,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.d9fa3d164d8e20b47e4c",
    "label": "教學與服務・閱讀方式",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "教學與服務・閱讀方式",
    "defaultBody": "可隨時暫停或稍後查看，不影響預報、補件及其他服務。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/public-content.tsx",
        "line": 44,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.9b75474349ff4b851e23",
    "label": "教學進度・完成教學說明",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "教學進度・完成教學說明",
    "defaultBody": "看完教學不代表已完成預報、付款或收貨。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/public-content.tsx",
        "line": 46,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.ae3a20f57fef4bb05ea0",
    "label": "常用收件人・欄位核對",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "常用收件人・欄位核對",
    "defaultBody": "請依提示核對欄位。按「上一步」可修改，已填資料會保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 67,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.dffccbe7f7aab6773175",
    "label": "常用收件人・完整地址",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "常用收件人・完整地址",
    "defaultBody": "請保留完整門牌與樓層，勿省略地址。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 79,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.c23df13aa4adfd62e88f",
    "label": "常用收件人・個人發票",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "常用收件人・個人發票",
    "defaultBody": "個人發票不用填寫公司統一編號與抬頭。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 108,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.cafcbf019a120e4bd4d3",
    "label": "常用收件人・儲存方式",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "常用收件人・儲存方式",
    "defaultBody": "按「儲存收件人」才會送出。需要修改請回上一步；返回不會儲存。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/recipients.tsx",
        "line": 127,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.aa56fed44da2f29e1878",
    "label": "建立集運・附加服務選擇",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "建立集運・附加服務選擇",
    "defaultBody": "勾選需要的服務。價格或計費方式依目前服務設定顯示，本次費用以預覽與核定結果為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-create.tsx",
        "line": 188,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.c69e9bd18d696972dbe5",
    "label": "建立集運・費用核定後付款",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "建立集運・費用核定後付款",
    "defaultBody": "費用核定後，請到本單確認可用付款方式與小豬幣折抵。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-create.tsx",
        "line": 213,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.9cca8dbe4ce86c73fb4e",
    "label": "集運付款・核定明細查看",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "集運付款・核定明細查看",
    "defaultBody": "費用以最新核定明細為準，付款方式及手續費請至收銀台核對。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 264,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.c90f4c83b99026985eeb",
    "label": "集運付款・開箱作業紀錄",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "集運付款・開箱作業紀錄",
    "defaultBody": "開箱作業狀態、異常原因與照片，請至報價與開箱紀錄查看。付款紀錄僅顯示款項處理，不代表服務作業已完成。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/shipment-proof.tsx",
        "line": 355,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.411c73c92da3d8e3b0d3",
    "label": "我的錢包・活動資訊",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "我的錢包・活動資訊",
    "defaultBody": "App 活動依當期公告與資格確認；本頁不另提供領幣或活動申請。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/app/wallet.tsx",
        "line": 88,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.c63b736faf1e6627ef0c",
    "label": "收銀台・餘額與小豬幣勾選說明",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "收銀台・餘額與小豬幣勾選說明",
    "defaultBody": "可自行勾選。勾選不會扣款，請先預覽，再確認使用。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/majorRevision/WalletCoinChoice.tsx",
        "line": 50,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.78322085ef9e729def9c",
    "label": "收銀台・餘額分帳與預覽",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "收銀台・餘額分帳與預覽",
    "defaultBody": "可用餘額與小豬幣分開記錄。本單可使用數額以原預覽為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/majorRevision/WalletCoinChoice.tsx",
        "line": 56,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.b33148205c05ae5ad63e",
    "label": "商城折抵・下拉保留輸入",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "商城折抵・下拉保留輸入",
    "defaultBody": "下拉頁面可重新讀取餘額，原輸入會保留。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/mall/MallDeductions.tsx",
        "line": 98,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.f2a8cbda58b26e7e3b81",
    "label": "包裹照片・原始紀錄",
    "group": "App 頁面說明",
    "audience": "client",
    "defaultTitle": "包裹照片・原始紀錄",
    "defaultBody": "商品照片、倉庫入庫照片與原縮圖依原始紀錄顯示。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/packages/pages.tsx",
        "line": 30,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  },
  {
    "id": "copy.61a5f462b0cabbbbe3c1",
    "label": "推廣海報・放大閱讀方式",
    "group": "小豬幣推廣說明",
    "audience": "client",
    "defaultTitle": "推廣海報・放大閱讀方式",
    "defaultBody": "可放大後左右滑動、上下捲動閱讀。活動以當期系統規則為準。",
    "mode": "editable",
    "sourceRefs": [
      {
        "file": "app/src/lib/piggyCoins/artwork.tsx",
        "line": 109,
        "kind": "Text.ManagedUiText.body"
      }
    ]
  }
];
