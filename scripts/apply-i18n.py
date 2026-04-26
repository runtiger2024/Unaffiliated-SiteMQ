#!/usr/bin/env python3
"""
安全地將 JSX 中的靜態中文字串替換為 t("...") 呼叫。
策略：只替換 JSX 標籤之間的純文字節點（不含 JS 表達式）。
"""
import re
import os
import sys

# 翻譯字典中的所有 key（從 LanguageContext.tsx 提取）
TRANSLATION_KEYS = [
    # 通用
    "確認", "取消", "儲存", "刪除", "編輯", "新增", "搜尋", "載入中", "提交", "返回",
    "關閉", "操作", "狀態", "備註", "日期", "金額", "數量", "姓名", "電話", "地址",
    "Email", "密碼", "登入", "登出", "註冊", "會員", "管理員", "設定", "通知", "查看",
    "下載", "上傳", "選擇", "全部", "無資料", "成功", "失敗", "錯誤", "警告",
    "確認刪除", "此操作無法復原",
    # 導覽
    "首頁", "運費試算", "關於我們", "最新消息", "會員中心", "傢俱代採", "會員登入", "管理後台",
    # 包裹
    "包裹", "包裹管理", "物流單號", "商品名稱", "入庫", "入庫日期", "已入庫", "已預報",
    "待入庫", "已加入集運單", "預報包裹", "包裹確認", "確認入庫", "掃碼入庫",
    "倉庫備註", "包裹照片", "分箱資訊", "箱數", "重量", "長", "寬", "高",
    "計價類別",
    # 集運單
    "集運單", "集運單管理", "集運單號", "建立集運單", "集運方式", "傢俱海運", "海快包裹",
    "收件人", "收件地址", "付款方式", "應付金額", "已付款", "待付款", "付款審核中",
    "已審核", "已裝櫃", "派送中", "已送達", "已取消", "已退回",
    # 錢包
    "錢包", "餘額", "儲值", "儲值記錄", "消費記錄", "交易記錄", "儲值申請",
    "審核通過", "審核拒絕",
    # 個人資料
    "個人資料", "修改密碼", "會員編號", "推薦碼", "推薦人", "LINE 帳號", "綁定 LINE",
    "已綁定", "未綁定",
    # 管理後台
    "儀表板", "用戶管理", "錢包管理", "費率設定", "系統設定", "活動日誌",
    "LINE 設定", "LINE 廣播", "靜態內容", "服務項目", "發票設定", "金流設定",
    "轉帳記錄", "推薦記錄", "無主包裹", "倉庫掃描", "角色權限", "會員等級",
    # 語言切換
    "繁體中文", "簡體中文", "語言",
]

# 按長度降序排列，優先替換較長的字串
TRANSLATION_KEYS.sort(key=len, reverse=True)


def process_file(filepath: str) -> int:
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    original = content
    count = 0
    
    for key in TRANSLATION_KEYS:
        escaped = re.escape(key)
        
        # Pattern 1: JSX text node - text between tags that is exactly the key
        # e.g., >確認< → >{t("確認")}<
        # But NOT if already wrapped: >{t("確認")}<
        pattern1 = r'(>)(\s*)(' + escaped + r')(\s*)(<)'
        def make_replacer(k):
            def replacer(m):
                nonlocal count
                before, ws1, text, ws2, after = m.group(1), m.group(2), m.group(3), m.group(4), m.group(5)
                count += 1
                return f'{before}{ws1}{{t("{k}")}}{ws2}{after}'
            return replacer
        
        new_content = re.sub(pattern1, make_replacer(key), content)
        if new_content != content:
            content = new_content
            continue
        
        # Pattern 2: JSX text node with surrounding text
        # e.g., >新增收件人< → >{t("新增收件人")}<  (only if key is standalone)
        # Skip - too risky for partial matches
    
    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        print(f"  Modified: {os.path.basename(filepath)} ({count} replacements)")
    
    return count


def process_directory(dirpath: str) -> int:
    total = 0
    for filename in sorted(os.listdir(dirpath)):
        if filename.endswith('.tsx') or filename.endswith('.ts'):
            filepath = os.path.join(dirpath, filename)
            total += process_file(filepath)
    return total


if __name__ == "__main__":
    dirs = [
        "/home/ubuntu/piggy-code-review/client/src/pages/dashboard",
        "/home/ubuntu/piggy-code-review/client/src/pages",
    ]
    
    total = 0
    for d in dirs:
        if os.path.isdir(d):
            print(f"\nProcessing: {d}")
            total += process_directory(d)
    
    print(f"\nTotal replacements: {total}")
