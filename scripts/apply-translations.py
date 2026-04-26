#!/usr/bin/env python3
"""
批次將 JSX 中的靜態中文字串替換為 t("...") 呼叫。
只替換 JSX 文字節點中的純中文字串，不替換 JS 邏輯中的字串。
"""
import re
import os
import sys

# 需要翻譯的字串對應表（繁體 → 保持不變，只是包裹在 t() 中）
# 格式：(pattern_to_find, replacement)
# 只替換 JSX 標籤內容中的純文字
TRANSLATIONS = [
    # 按鈕文字
    ("取消", "取消"),
    ("確認", "確認"),
    ("儲存", "儲存"),
    ("刪除", "刪除"),
    ("編輯", "編輯"),
    ("新增", "新增"),
    ("搜尋", "搜尋"),
    ("提交", "提交"),
    ("關閉", "關閉"),
    ("返回", "返回"),
    ("下一步", "下一步"),
    ("上一步", "上一步"),
    ("確定", "確定"),
    ("載入中", "載入中"),
    ("重試", "重試"),
    ("複製", "複製"),
    ("下載", "下載"),
    ("上傳", "上傳"),
    ("預覽", "預覽"),
    ("查看", "查看"),
    ("篩選", "篩選"),
    ("全部", "全部"),
    ("更多", "更多"),
    ("展開", "展開"),
    ("收合", "收合"),
    # 包裹相關
    ("我的包裹", "我的包裹"),
    ("預報包裹", "預報包裹"),
    ("認領包裹", "認領包裹"),
    ("申請集運", "申請集運"),
    ("包裹詳情", "包裹詳情"),
    ("商品名稱", "商品名稱"),
    ("物流編號", "物流編號"),
    ("數量", "數量"),
    ("備註", "備註"),
    ("狀態", "狀態"),
    ("操作", "操作"),
    ("入庫時間", "入庫時間"),
    ("預報時間", "預報時間"),
    ("商品照片", "商品照片"),
    ("商品連結", "商品連結"),
    ("入庫照片", "入庫照片"),
    # 集運相關
    ("我的集運單", "我的集運單"),
    ("申請新集運", "申請新集運"),
    ("集運詳情", "集運詳情"),
    ("運費", "運費"),
    ("重量", "重量"),
    ("體積", "體積"),
    # 錢包相關
    ("我的錢包", "我的錢包"),
    ("餘額", "餘額"),
    ("儲值", "儲值"),
    ("交易記錄", "交易記錄"),
    ("儲值金額", "儲值金額"),
    ("交易時間", "交易時間"),
    ("交易類型", "交易類型"),
    # 個人資料相關
    ("個人資料", "個人資料"),
    ("姓名", "姓名"),
    ("電話", "電話"),
    ("Email", "Email"),
    ("密碼", "密碼"),
    ("會員等級", "會員等級"),
    ("會員編號", "會員編號"),
    ("修改密碼", "修改密碼"),
    ("舊密碼", "舊密碼"),
    ("新密碼", "新密碼"),
    ("確認新密碼", "確認新密碼"),
    # 收件人相關
    ("收件人管理", "收件人管理"),
    ("新增收件人", "新增收件人"),
    ("收件人姓名", "收件人姓名"),
    ("收件地址", "收件地址"),
    ("預設收件人", "預設收件人"),
    # 通知相關
    ("通知", "通知"),
    ("全部已讀", "全部已讀"),
    ("暫無通知", "暫無通知"),
    # 發票相關
    ("發票管理", "發票管理"),
    ("發票號碼", "發票號碼"),
    ("開立日期", "開立日期"),
    ("金額", "金額"),
    # 推薦相關
    ("推薦計畫", "推薦計畫"),
    ("推薦碼", "推薦碼"),
    ("推薦獎勵", "推薦獎勵"),
    # 傢俱代採
    ("傢俱代採", "傢俱代採"),
    ("傢俱代購", "傢俱代購"),
    # 通用
    ("載入失敗", "載入失敗"),
    ("暫無資料", "暫無資料"),
    ("請稍後再試", "請稍後再試"),
    ("操作成功", "操作成功"),
    ("操作失敗", "操作失敗"),
    ("請輸入", "請輸入"),
    ("選填", "選填"),
    ("必填", "必填"),
    ("提交中", "提交中"),
    ("處理中", "處理中"),
    ("已完成", "已完成"),
    ("待處理", "待處理"),
    ("進行中", "進行中"),
    ("已取消", "已取消"),
    ("已拒絕", "已拒絕"),
    ("已審核", "已審核"),
    ("審核中", "審核中"),
]

def wrap_jsx_text_with_t(content: str) -> tuple[str, int]:
    """
    將 JSX 中的純中文文字節點包裹在 t("...") 中。
    只處理 >文字< 形式的 JSX 文字節點。
    """
    count = 0
    
    for zh_text, _ in TRANSLATIONS:
        # Pattern: JSX text node containing Chinese text
        # Match: >...中文...< but not already wrapped in t(...)
        # Avoid: {t("...")} already wrapped
        # Avoid: strings in JS expressions like toast.error("...")
        
        # Replace in JSX text nodes: >中文< → >{t("中文")}<
        pattern = r'(>)([^<{]*' + re.escape(zh_text) + r'[^<{]*)(<)'
        
        def replace_jsx_text(m):
            nonlocal count
            before, text, after = m.group(1), m.group(2), m.group(3)
            # Skip if already contains t(
            if 't("' in text or "t('" in text:
                return m.group(0)
            # Skip if it's just whitespace + the text
            new_text = text.replace(zh_text, f't("{zh_text}")')
            if new_text != text:
                count += 1
                return f'{before}{{{new_text}}}{after}'
            return m.group(0)
        
        content = re.sub(pattern, replace_jsx_text, content)
    
    return content, count


def process_file(filepath: str) -> int:
    with open(filepath, 'r', encoding='utf-8') as f:
        original = f.read()
    
    modified, count = wrap_jsx_text_with_t(original)
    
    if count > 0:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(modified)
        print(f"  {filepath}: {count} replacements")
    
    return count


if __name__ == "__main__":
    base_dir = "/home/ubuntu/piggy-code-review/client/src/pages/dashboard"
    total = 0
    
    for filename in os.listdir(base_dir):
        if filename.endswith(".tsx"):
            filepath = os.path.join(base_dir, filename)
            count = process_file(filepath)
            total += count
    
    print(f"\nTotal replacements: {total}")
