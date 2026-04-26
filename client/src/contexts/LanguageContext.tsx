/**
 * LanguageContext.tsx
 * 全站繁體/簡體中文語言切換系統
 * - 語言偏好儲存於 localStorage
 * - 預設繁體中文 (zh-TW)
 * - 支援 zh-TW（繁體）和 zh-CN（簡體）
 */
import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

export type Language = "zh-TW" | "zh-CN";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string) => string;
}

const STORAGE_KEY = "piggy_language";

function getInitialLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "zh-CN" || stored === "zh-TW") return stored;
  } catch {
    // ignore
  }
  return "zh-TW";
}

// ─── 翻譯字典（繁體 → 簡體）───
// 只需要定義簡體版本，繁體直接使用 key
const ZH_CN: Record<string, string> = {
  // ─── 通用 ───
  "確認": "确认",
  "取消": "取消",
  "儲存": "保存",
  "刪除": "删除",
  "編輯": "编辑",
  "新增": "新增",
  "搜尋": "搜索",
  "載入中": "加载中",
  "提交": "提交",
  "返回": "返回",
  "關閉": "关闭",
  "操作": "操作",
  "狀態": "状态",
  "備註": "备注",
  "日期": "日期",
  "金額": "金额",
  "數量": "数量",
  "姓名": "姓名",
  "電話": "电话",
  "地址": "地址",
  "Email": "Email",
  "密碼": "密码",
  "登入": "登录",
  "登出": "退出",
  "註冊": "注册",
  "會員": "会员",
  "管理員": "管理员",
  "設定": "设置",
  "通知": "通知",
  "查看": "查看",
  "下載": "下载",
  "上傳": "上传",
  "選擇": "选择",
  "全部": "全部",
  "無資料": "无数据",
  "成功": "成功",
  "失敗": "失败",
  "錯誤": "错误",
  "警告": "警告",
  "確認刪除": "确认删除",
  "此操作無法復原": "此操作无法撤销",

  // ─── 導覽 ───
  "首頁": "首页",
  "運費試算": "运费试算",
  "關於我們": "关于我们",
  "最新消息": "最新消息",
  "會員中心": "会员中心",
  "傢俱代採": "家具代购",
  "會員登入": "会员登录",
  "管理後台": "管理后台",

  // ─── 包裹相關 ───
  "包裹": "包裹",
  "包裹管理": "包裹管理",
  "物流單號": "物流单号",
  "商品名稱": "商品名称",
  "入庫": "入库",
  "入庫日期": "入库日期",
  "已入庫": "已入库",
  "已預報": "已预报",
  "待入庫": "待入库",
  "已加入集運單": "已加入集运单",
  "預報包裹": "预报包裹",
  "包裹確認": "包裹确认",
  "確認入庫": "确认入库",
  "掃碼入庫": "扫码入库",
  "倉庫備註": "仓库备注",
  "包裹照片": "包裹照片",
  "分箱資訊": "分箱信息",
  "箱數": "箱数",
  "重量": "重量",
  "長": "长",
  "寬": "宽",
  "高": "高",
  "計價類別": "计价类别",
  "一般傢俥": "一般家具",
  "特殊傢俥A": "特殊家具A",
  "特殊傢俥B": "特殊家具B",
  "特殊傢俥C（電器類）": "特殊家具C（电器类）",

  // ─── 集運單相關 ───
  "集運單": "集运单",
  "集運單管理": "集运单管理",
  "集運單號": "集运单号",
  "建立集運單": "创建集运单",
  "集運方式": "集运方式",
  "傢俱海運": "家具海运",
  "海快包裹": "海快包裹",
  "收件人": "收件人",
  "收件地址": "收件地址",
  "付款方式": "付款方式",
  "應付金額": "应付金额",
  "已付款": "已付款",
  "待付款": "待付款",
  "付款審核中": "付款审核中",
  "已審核": "已审核",
  "已裝櫃": "已装柜",
  "派送中": "派送中",
  "已送達": "已送达",
  "已取消": "已取消",
  "已退回": "已退回",

  // ─── 錢包相關 ───
  "錢包": "钱包",
  "餘額": "余额",
  "儲值": "充值",
  "儲值記錄": "充值记录",
  "消費記錄": "消费记录",
  "交易記錄": "交易记录",
  "儲值申請": "充值申请",
  "審核通過": "审核通过",
  "審核拒絕": "审核拒绝",

  // ─── 個人資料 ───
  "個人資料": "个人资料",
  "修改密碼": "修改密码",
  "會員編號": "会员编号",
  "推薦碼": "推荐码",
  "推薦人": "推荐人",
  "LINE 帳號": "LINE 账号",
  "綁定 LINE": "绑定 LINE",
  "已綁定": "已绑定",
  "未綁定": "未绑定",

  // ─── 管理後台 ───
  "儀表板": "仪表板",
  "用戶管理": "用户管理",
  "錢包管理": "钱包管理",
  "費率設定": "费率设置",
  "系統設定": "系统设置",
  "活動日誌": "活动日志",
  "LINE 設定": "LINE 设置",
  "LINE 廣播": "LINE 广播",
  "靜態內容": "静态内容",
  "服務項目": "服务项目",
  "發票設定": "发票设置",
  "金流設定": "金流设置",
  "轉帳記錄": "转账记录",
  "推薦記錄": "推荐记录",
  "無主包裹": "无主包裹",
  "倉庫掃描": "仓库扫描",
  "角色權限": "角色权限",
  "會員等級": "会员等级",

  // ─── 語言切換 ───
  "繁體中文": "繁体中文",
  "簡體中文": "简体中文",
  "語言": "语言",
};

const LanguageContext = createContext<LanguageContextValue>({
  language: "zh-TW",
  setLanguage: () => {},
  t: (key) => key,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(getInitialLanguage);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      // ignore
    }
  }, []);

  const t = useCallback(
    (key: string): string => {
      if (language === "zh-CN") {
        return ZH_CN[key] ?? key;
      }
      return key;
    },
    [language]
  );

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}

/** Convenience alias */
export function useT() {
  const { t } = useContext(LanguageContext);
  return t;
}
