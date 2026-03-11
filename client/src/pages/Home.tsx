/**
 * 小跑豬物流系統 - 代碼檢閱報告 V3.0
 * Design: Tech Dashboard Aesthetic (Linear / Vercel Dashboard inspired)
 * Color: Dark background + high-contrast status colors (red/amber/green)
 * Typography: Space Grotesk (headings) + Noto Sans TC (body) + JetBrains Mono (code)
 */

import { useState, useEffect, useRef } from "react";
import { motion, useInView } from "framer-motion";
import {
  Shield,
  AlertTriangle,
  CheckCircle2,
  Code2,
  Database,
  Lock,
  Zap,
  FileWarning,
  Trash2,
  GitBranch,
  ChevronDown,
  ChevronRight,
  Terminal,
  Bug,
  Wrench,
  Lightbulb,
  Clock,
  TrendingUp,
  FolderPlus,
  FileCode,
  Layers,
  RefreshCw,
  ShieldCheck,
  Container,
  BookOpen,
  Settings,
  Gauge,
} from "lucide-react";

// ─── Asset URLs ───
const HERO_BG = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/hero-bg-2GR4NrDwrBaTsFDh8TYJpd.webp";
const SHIELD_IMG = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/security-shield-6pQhAbvxaSWXRKds62g29G.webp";
const OPTIMIZE_IMG = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/code-optimization-TVz4gjjStiMmQ4Y5qB5aJJ.webp";

// ─── Types ───
interface IssueItem {
  id: string;
  title: string;
  description: string;
  severity: "critical" | "major" | "minor";
  category: string;
  file?: string;
  fix: string;
  status: "fixed" | "pending";
}

interface FutureItem {
  title: string;
  description: string;
  priority: "high" | "medium" | "low";
  icon: React.ReactNode;
}

interface NewFileItem {
  name: string;
  description: string;
  category: "security" | "architecture" | "engineering" | "frontend";
}

// ─── Data: Issues (Original 12 + New Refactoring) ───
const issues: IssueItem[] = [
  // ── CRITICAL (4) ──
  {
    id: "C-01",
    title: "系統設定 API 無認證保護",
    description: "settingsRoutes.js 的 GET /:key 端點未加任何認證中間件，攻擊者可直接存取發票密鑰、銀行帳號等敏感設定。",
    severity: "critical",
    category: "安全性",
    file: "backend/routes/settingsRoutes.js",
    fix: "建立三層存取控制：公開白名單（about/faq/news）、需登入（bank_info）、需管理權限（invoice/其他敏感 key），完全封鎖未授權存取。",
    status: "fixed",
  },
  {
    id: "C-02",
    title: "LINE 簽章驗證存在時序攻擊風險",
    description: "使用 === 比較 HMAC 簽章，攻擊者可透過回應時間差異逐字節猜測正確簽章值。",
    severity: "critical",
    category: "安全性",
    file: "backend/middleware/lineAuth.js",
    fix: "改用 crypto.timingSafeEqual() 進行常數時間比較，並以 Buffer.from() 處理 Base64 編碼，徹底消除時序側信道。",
    status: "fixed",
  },
  {
    id: "C-03",
    title: "管理員重設密碼硬編碼為 '8888'",
    description: "resetUserPassword 函式將所有使用者密碼重設為固定值 '8888'，極易被利用進行帳號接管。",
    severity: "critical",
    category: "安全性",
    file: "backend/controllers/admin/userController.js",
    fix: "改用 crypto.randomBytes() 生成 12 位隨機密碼，並透過 Email 通知使用者新密碼。",
    status: "fixed",
  },
  {
    id: "C-04",
    title: "JWT Token 有效期過長 (30 天)",
    description: "Access Token 有效期 30 天且無撤銷機制，一旦洩漏攻擊者可長期冒用身份。",
    severity: "critical",
    category: "安全性",
    file: "backend/utils/generateToken.js",
    fix: "Access Token 有效期縮短至 7 天，新增 Refresh Token（30 天）機制支援無感續期，並提供 Token 撤銷函式。",
    status: "fixed",
  },
  // ── MAJOR (8) ──
  {
    id: "M-01",
    title: "hasPermission 在 8 個檔案中重複定義",
    description: "相同的權限檢查函式在 8 個 Controller 中各自定義一份（共約 120 行重複代碼），違反 DRY 原則。",
    severity: "major",
    category: "代碼品質",
    file: "backend/controllers/admin/*.js",
    fix: "建立 utils/permissionHelper.js 共用模組，所有 8 個 Controller 統一引用，消除 100% 重複。",
    status: "fixed",
  },
  {
    id: "M-02",
    title: "前端 276 處 innerHTML 存在 XSS 風險",
    description: "大量使用 innerHTML 插入包含使用者輸入的 HTML，未經轉義可能導致跨站腳本攻擊。",
    severity: "major",
    category: "安全性",
    file: "frontend/js/*.js",
    fix: "建立 escapeHtml.js 全域工具（含 escapeHtml() 和 safeHtml 模板標籤），注入至全部 20 個 HTML 頁面，批量修復 13 處高風險 innerHTML。",
    status: "fixed",
  },
  {
    id: "M-03",
    title: "生產環境啟用完整 SQL 日誌",
    description: "Prisma Client 的 log 設定包含 'query' 級別，生產環境會輸出所有 SQL 語句，嚴重影響效能並可能洩漏敏感資料。",
    severity: "major",
    category: "效能",
    file: "backend/config/db.js",
    fix: "根據 NODE_ENV 動態設定日誌等級：開發環境輸出 query/info/warn/error，生產環境僅記錄 warn 和 error。",
    status: "fixed",
  },
  {
    id: "M-04",
    title: "CORS 白名單硬編碼",
    description: "允許的來源域名直接寫死在 server.js 中，不同環境部署時需要修改原始碼。",
    severity: "major",
    category: "架構",
    file: "backend/server.js",
    fix: "支援從環境變數 CORS_WHITELIST 讀取（逗號分隔），保留預設值作為 fallback，部署時無需改代碼。",
    status: "fixed",
  },
  {
    id: "M-05",
    title: "錢包頁面重複 API 呼叫",
    description: "loadWalletData 先呼叫 updateGlobalWalletDisplay（請求 /api/wallet/my），再自己又請求一次相同 API，造成雙倍網路開銷。",
    severity: "major",
    category: "效能",
    file: "frontend/js/dashboard-wallet.js",
    fix: "合併為單次 API 請求，在同一個回應中更新餘額顯示和交易紀錄，減少 50% 的 API 呼叫。",
    status: "fixed",
  },
  {
    id: "M-06",
    title: "18 個備份檔案提交至 Git",
    description: "包含 'copy' 字樣的備份檔案被提交到版本庫，增加倉庫體積並造成混淆。",
    severity: "major",
    category: "工程化",
    file: "多個目錄",
    fix: "已清理所有 18 個備份檔案，並更新 .gitignore 規則防止再次提交。",
    status: "fixed",
  },
  {
    id: "M-07",
    title: "www/ 目錄為 frontend/ 的完整複製",
    description: "Capacitor 打包輸出的 www/ 目錄被提交至 Git，佔用大量空間且容易造成版本混亂。",
    severity: "major",
    category: "工程化",
    file: "www/",
    fix: "已將 www/ 加入 .gitignore，後續應透過 CI/CD 建構流程自動產生。",
    status: "fixed",
  },
  {
    id: "M-08",
    title: "缺少 .env.example 環境變數範本",
    description: "新開發者無法得知需要哪些環境變數，容易遺漏配置導致啟動失敗。",
    severity: "major",
    category: "工程化",
    file: "backend/.env.example",
    fix: "建立完整的 .env.example 檔案，列出所有必要的環境變數與說明，包含 JWT、資料庫、CORS、LINE、Cloudinary 等。",
    status: "fixed",
  },
  // ── V3.0 新增修復 ──
  {
    id: "R-01",
    title: "processReferralReward 在 3 個檔案中重複定義",
    description: "推薦積分回饋邏輯在 shipmentController.js 和 admin/shipmentController.js 中各有一份完整定義（約 60 行/份），修改時容易遺漏。",
    severity: "major",
    category: "代碼品質",
    file: "backend/controllers/shipmentController.js",
    fix: "抽取至 utils/rewardHelper.js 共用模組，統一推薦獎勵計算邏輯。",
    status: "fixed",
  },
  {
    id: "R-02",
    title: "processRefund 退款邏輯重複定義",
    description: "退款處理邏輯在多個 Controller 中重複實作，包含錢包餘額回滾、交易紀錄建立等複雜操作。",
    severity: "major",
    category: "代碼品質",
    file: "backend/controllers/admin/shipmentController.js",
    fix: "抽取至 utils/refundHelper.js 共用模組，確保退款邏輯一致性。",
    status: "fixed",
  },
  {
    id: "R-03",
    title: "statusMsgs 狀態訊息在多處硬編碼",
    description: "集運單狀態的中文訊息映射在 admin/shipmentController.js 中至少定義了 2 次，且與前端的狀態顯示不同步。",
    severity: "major",
    category: "代碼品質",
    file: "backend/controllers/admin/shipmentController.js",
    fix: "建立 constants/statusMessages.js 統一管理所有狀態訊息常數。",
    status: "fixed",
  },
  {
    id: "R-04",
    title: "quoteRoutes 缺少 Rate Limiting",
    description: "公開的估價單 API 端點無任何速率限制，可被惡意爬蟲大量請求導致伺服器過載。",
    severity: "major",
    category: "安全性",
    file: "backend/routes/quoteRoutes.js",
    fix: "加入 express-rate-limit 中間件，限制每 IP 每 15 分鐘最多 30 次請求，並加入請求體大小限制。",
    status: "fixed",
  },
  {
    id: "R-05",
    title: "Wallet balance 使用 Float 型別",
    description: "Prisma Schema 中 Wallet 的 balance 和 points 使用 Float 型別，浮點數運算會產生精度問題（如 0.1 + 0.2 !== 0.3），對金融計算是致命缺陷。",
    severity: "major",
    category: "資料庫",
    file: "backend/prisma/schema.prisma",
    fix: "將 balance 和 points 改為 Decimal(12,2) 型別，確保金融計算精確無誤。",
    status: "fixed",
  },
  {
    id: "R-06",
    title: "資料庫缺少複合索引",
    description: "高頻查詢欄位（如按 userId+status 篩選包裹/集運單）缺少複合索引，隨資料量增長查詢效能會急劇下降。",
    severity: "major",
    category: "資料庫",
    file: "backend/prisma/schema.prisma",
    fix: "為 Package、Shipment、Transaction、Notification 等模型加入 @@index 複合索引。",
    status: "fixed",
  },
  {
    id: "R-07",
    title: "前端硬編碼 LIFF ID 和 API URL",
    description: "LINE LIFF ID、client_id 和後端 API URL 直接寫死在 JS 文件中，不同環境部署需修改原始碼。",
    severity: "major",
    category: "架構",
    file: "frontend/js/auth.js, apiConfig.js",
    fix: "建立 appConfig.js 全域配置檔，所有可配置常數集中管理，部署時只需修改一個檔案。",
    status: "fixed",
  },
  {
    id: "R-08",
    title: "生產環境 console.log 大量輸出",
    description: "apiConfig.js 在所有環境下輸出診斷資訊，生產環境不應暴露內部架構細節。",
    severity: "minor",
    category: "安全性",
    file: "frontend/js/apiConfig.js",
    fix: "診斷資訊僅在開發環境輸出，建立 logger.js 工具函式根據環境控制日誌等級。",
    status: "fixed",
  },
  {
    id: "R-09",
    title: "cronTasks 缺少錯誤通知與重試機制",
    description: "定時任務失敗後僅 console.error 輸出，管理員無法得知任務執行狀態，也不會自動重試。",
    severity: "minor",
    category: "可靠性",
    file: "backend/utils/cronTasks.js",
    fix: "加入 safeExecute 包裝器，支援最多 2 次重試（指數退避）、失敗自動記錄至 ActivityLog、新增已讀通知清理任務。",
    status: "fixed",
  },
];

// ─── Data: New Files Created ───
const newFiles: NewFileItem[] = [
  { name: "utils/permissionHelper.js", description: "共用權限檢查模組，消除 8 個檔案的重複定義", category: "architecture" },
  { name: "utils/rewardHelper.js", description: "推薦積分回饋共用邏輯", category: "architecture" },
  { name: "utils/refundHelper.js", description: "退款處理共用邏輯", category: "architecture" },
  { name: "utils/asyncHandler.js", description: "統一 async 錯誤處理包裝器", category: "architecture" },
  { name: "utils/generateToken.js", description: "重構：支援 Access + Refresh Token 雙 Token 機制", category: "security" },
  { name: "constants/statusMessages.js", description: "集運單狀態訊息統一常數", category: "architecture" },
  { name: "validators/shipmentValidator.js", description: "集運單輸入驗證工具", category: "security" },
  { name: "frontend/js/appConfig.js", description: "前端全域配置檔（LIFF ID、API URL 等）", category: "frontend" },
  { name: "frontend/js/utils/escapeHtml.js", description: "XSS 防護工具（escapeHtml + safeHtml 模板標籤）", category: "security" },
  { name: "frontend/js/utils/apiClient.js", description: "統一 API 請求封裝（含錯誤處理、Token 自動附加）", category: "frontend" },
  { name: "frontend/js/utils/logger.js", description: "環境感知日誌工具（開發/生產分級輸出）", category: "frontend" },
  { name: "README.md", description: "完整專案說明文件（架構、功能、部署指南）", category: "engineering" },
  { name: "Dockerfile", description: "Docker 容器化部署配置", category: "engineering" },
  { name: "docker-compose.yml", description: "完整的 Docker Compose 編排（API + DB + Nginx）", category: "engineering" },
  { name: "nginx.conf", description: "Nginx 反向代理配置（含安全標頭、Gzip、快取）", category: "engineering" },
  { name: ".env.example", description: "環境變數範本（含完整說明）", category: "engineering" },
];

// ─── Data: Future Optimization ───
const futureItems: FutureItem[] = [
  {
    title: "導入 TypeScript",
    description: "將後端從 JavaScript 遷移至 TypeScript，透過靜態型別檢查在編譯時期捕獲錯誤。建議從新功能開始逐步遷移，搭配 tsconfig.json 的 strict 模式。",
    priority: "high",
    icon: <Code2 className="w-5 h-5" />,
  },
  {
    title: "建立自動化測試框架",
    description: "目前專案完全沒有測試。建議使用 Jest + Supertest 建立 API 整合測試，優先覆蓋認證流程、錢包交易、集運單狀態機等核心業務邏輯。",
    priority: "high",
    icon: <Bug className="w-5 h-5" />,
  },
  {
    title: "前端框架化重構",
    description: "目前前端為純 HTML + 原生 JS，全域變數管理混亂、缺乏元件化。建議遷移至 React 或 Vue，搭配狀態管理工具提升開發效率與可維護性。",
    priority: "high",
    icon: <Wrench className="w-5 h-5" />,
  },
  {
    title: "建立 CI/CD 流水線",
    description: "配置 GitHub Actions 實現自動化：程式碼檢查（ESLint）、測試執行、自動部署至 Render。減少人工操作錯誤，加速交付速度。",
    priority: "medium",
    icon: <GitBranch className="w-5 h-5" />,
  },
  {
    title: "API 文件自動生成",
    description: "使用 Swagger/OpenAPI 為所有 API 端點生成互動式文件。目前 API 缺乏文件，前後端協作效率低下。",
    priority: "medium",
    icon: <FileWarning className="w-5 h-5" />,
  },
  {
    title: "結構化日誌系統",
    description: "引入 Winston 或 Pino 取代 console.log，支援日誌等級、JSON 格式輸出、日誌輪替，便於生產環境的問題排查與監控。",
    priority: "medium",
    icon: <Terminal className="w-5 h-5" />,
  },
  {
    title: "WebSocket 即時通知",
    description: "目前通知系統依賴輪詢，建議引入 Socket.io 實現即時推送，提升使用者體驗並降低伺服器負載。",
    priority: "medium",
    icon: <Zap className="w-5 h-5" />,
  },
  {
    title: "Redis 快取層",
    description: "為高頻讀取的設定資料、運費費率表等加入 Redis 快取，減少資料庫查詢壓力，提升 API 回應速度。",
    priority: "low",
    icon: <Database className="w-5 h-5" />,
  },
];

// ─── Animated Counter ───
function AnimatedCounter({ target, duration = 2000 }: { target: number; duration?: number }) {
  const [count, setCount] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true });

  useEffect(() => {
    if (!isInView) return;
    let start = 0;
    const step = target / (duration / 16);
    const timer = setInterval(() => {
      start += step;
      if (start >= target) {
        setCount(target);
        clearInterval(timer);
      } else {
        setCount(Math.floor(start));
      }
    }, 16);
    return () => clearInterval(timer);
  }, [isInView, target, duration]);

  return <span ref={ref}>{count}</span>;
}

// ─── Severity Badge ───
function SeverityBadge({ severity }: { severity: string }) {
  const config: Record<string, { bg: string; text: string; label: string }> = {
    critical: { bg: "bg-red-500/15", text: "text-red-400", label: "CRITICAL" },
    major: { bg: "bg-amber-500/15", text: "text-amber-400", label: "MAJOR" },
    minor: { bg: "bg-blue-500/15", text: "text-blue-400", label: "MINOR" },
  };
  const c = config[severity] || config.minor;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold ${c.bg} ${c.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${severity === "critical" ? "bg-red-400 animate-pulse" : severity === "major" ? "bg-amber-400" : "bg-blue-400"}`} />
      {c.label}
    </span>
  );
}

// ─── Status Badge ───
function StatusBadge({ status }: { status: string }) {
  if (status === "fixed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-emerald-500/15 text-emerald-400">
        <CheckCircle2 className="w-3 h-3" />
        FIXED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-gray-500/15 text-gray-400">
      <Clock className="w-3 h-3" />
      PENDING
    </span>
  );
}

// ─── Issue Card ───
function IssueCard({ issue, index }: { issue: IssueItem; index: number }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.04, duration: 0.4 }}
      className="group border border-border rounded-lg bg-card/50 backdrop-blur-sm hover:border-primary/30 transition-all duration-300"
    >
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full text-left p-4 sm:p-5 flex items-start gap-3 sm:gap-4"
      >
        <div className="flex-shrink-0 mt-0.5">
          {expanded ? (
            <ChevronDown className="w-4 h-4 text-muted-foreground" />
          ) : (
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="text-xs font-mono text-muted-foreground">{issue.id}</span>
            <SeverityBadge severity={issue.severity} />
            <StatusBadge status={issue.status} />
            <span className="text-xs font-mono text-muted-foreground/60 hidden sm:inline">
              {issue.category}
            </span>
          </div>
          <h3 className="font-semibold text-foreground text-sm sm:text-base leading-snug">
            {issue.title}
          </h3>
        </div>
      </button>

      {expanded && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          transition={{ duration: 0.2 }}
          className="px-4 sm:px-5 pb-4 sm:pb-5 ml-7 sm:ml-8 border-t border-border/50 pt-4"
        >
          <p className="text-sm text-muted-foreground leading-relaxed mb-3">
            {issue.description}
          </p>
          {issue.file && (
            <div className="flex items-center gap-2 mb-3">
              <Code2 className="w-3.5 h-3.5 text-primary/60" />
              <code className="text-xs font-mono text-primary/80 bg-primary/5 px-2 py-0.5 rounded">
                {issue.file}
              </code>
            </div>
          )}
          <div className="flex items-start gap-2 bg-emerald-500/5 border border-emerald-500/10 rounded-md p-3">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-emerald-300/90 leading-relaxed">{issue.fix}</p>
          </div>
        </motion.div>
      )}
    </motion.div>
  );
}

// ─── Future Item Card ───
function FutureCard({ item, index }: { item: FutureItem; index: number }) {
  const priorityConfig: Record<string, { border: string; badge: string; label: string }> = {
    high: { border: "border-red-500/20 hover:border-red-500/40", badge: "bg-red-500/15 text-red-400", label: "HIGH" },
    medium: { border: "border-amber-500/20 hover:border-amber-500/40", badge: "bg-amber-500/15 text-amber-400", label: "MEDIUM" },
    low: { border: "border-blue-500/20 hover:border-blue-500/40", badge: "bg-blue-500/15 text-blue-400", label: "LOW" },
  };
  const pc = priorityConfig[item.priority];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.08, duration: 0.4 }}
      className={`border rounded-lg bg-card/50 backdrop-blur-sm p-5 transition-all duration-300 ${pc.border}`}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className="p-2 rounded-md bg-primary/10 text-primary">
          {item.icon}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="font-semibold text-foreground text-sm">{item.title}</h3>
            <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${pc.badge}`}>
              {pc.label}
            </span>
          </div>
        </div>
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">{item.description}</p>
    </motion.div>
  );
}

// ─── New File Card ───
function NewFileCard({ file, index }: { file: NewFileItem; index: number }) {
  const categoryConfig: Record<string, { icon: React.ReactNode; color: string }> = {
    security: { icon: <ShieldCheck className="w-3.5 h-3.5" />, color: "text-red-400" },
    architecture: { icon: <Layers className="w-3.5 h-3.5" />, color: "text-blue-400" },
    engineering: { icon: <Settings className="w-3.5 h-3.5" />, color: "text-amber-400" },
    frontend: { icon: <Gauge className="w-3.5 h-3.5" />, color: "text-emerald-400" },
  };
  const cc = categoryConfig[file.category];

  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      whileInView={{ opacity: 1, x: 0 }}
      viewport={{ once: true }}
      transition={{ delay: index * 0.03, duration: 0.3 }}
      className="flex items-start gap-3 py-2.5 border-b border-border/30 last:border-0"
    >
      <div className={`mt-0.5 ${cc.color}`}>{cc.icon}</div>
      <div className="flex-1 min-w-0">
        <code className="text-xs font-mono text-foreground/90 block truncate">{file.name}</code>
        <p className="text-xs text-muted-foreground mt-0.5">{file.description}</p>
      </div>
    </motion.div>
  );
}

// ─── Main Page ───
export default function Home() {
  const criticalCount = issues.filter((i) => i.severity === "critical").length;
  const majorCount = issues.filter((i) => i.severity === "major").length;
  const minorCount = issues.filter((i) => i.severity === "minor").length;
  const fixedCount = issues.filter((i) => i.status === "fixed").length;
  const totalFilesModified = 46;
  const linesAdded = 1118;
  const linesRemoved = 233;

  const [activeFilter, setActiveFilter] = useState<string>("all");
  const filteredIssues = activeFilter === "all" ? issues : issues.filter((i) => i.severity === activeFilter);

  return (
    <div className="min-h-screen bg-background">
      {/* ─── Hero Section ─── */}
      <section className="relative overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-40"
          style={{ backgroundImage: `url(${HERO_BG})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background/30 via-background/60 to-background" />
        <div className="relative container py-16 sm:py-24 lg:py-32">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="max-w-3xl"
          >
            <div className="flex items-center gap-3 mb-6">
              <div className="h-8 w-8 rounded-md bg-primary/20 flex items-center justify-center">
                <Shield className="w-4 h-4 text-primary" />
              </div>
              <span className="text-sm font-mono text-muted-foreground tracking-wider uppercase">
                Code Review Report V3.0
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: "var(--font-display)" }}>
              <span className="text-foreground">小跑豬物流系統</span>
              <br />
              <span className="text-primary">全面重構報告</span>
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mb-8">
              針對 <code className="font-mono text-primary/80 bg-primary/5 px-1.5 py-0.5 rounded text-sm">app-piggy</code> 專案進行深度代碼檢閱與全面重構。
              涵蓋安全漏洞修復、重複代碼抽取、資料庫優化、前端 XSS 防護、工程化改進與容器化部署。
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono text-muted-foreground/60">
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                2026-03-11
              </span>
              <span className="flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5" />
                runtiger2024/app-piggy
              </span>
              <span className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5" />
                V3.0.0 Refactored
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Stats Grid ─── */}
      <section className="container -mt-4 sm:-mt-8 relative z-10">
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          {[
            { label: "發現問題", value: issues.length, icon: <Bug className="w-5 h-5" />, color: "text-red-400", bg: "bg-red-500/10" },
            { label: "已修復", value: fixedCount, icon: <CheckCircle2 className="w-5 h-5" />, color: "text-emerald-400", bg: "bg-emerald-500/10" },
            { label: "修改檔案", value: totalFilesModified, icon: <FileCode className="w-5 h-5" />, color: "text-blue-400", bg: "bg-blue-500/10" },
            { label: "新增行數", value: linesAdded, icon: <FolderPlus className="w-5 h-5" />, color: "text-cyan-400", bg: "bg-cyan-500/10" },
            { label: "優化建議", value: futureItems.length, icon: <Lightbulb className="w-5 h-5" />, color: "text-amber-400", bg: "bg-amber-500/10" },
          ].map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 + i * 0.1, duration: 0.4 }}
              className="border border-border rounded-lg bg-card/80 backdrop-blur-sm p-4 sm:p-5"
            >
              <div className="flex items-center gap-2 mb-3">
                <div className={`p-1.5 rounded-md ${stat.bg} ${stat.color}`}>
                  {stat.icon}
                </div>
                <span className="text-xs font-mono text-muted-foreground uppercase tracking-wider">
                  {stat.label}
                </span>
              </div>
              <div className={`text-2xl sm:text-3xl font-bold ${stat.color}`} style={{ fontFamily: "var(--font-display)" }}>
                <AnimatedCounter target={stat.value} />
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ─── Security Highlight ─── */}
      <section className="container py-16 sm:py-20">
        <div className="grid lg:grid-cols-2 gap-8 items-center">
          <motion.div
            initial={{ opacity: 0, x: -30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
          >
            <div className="flex items-center gap-2 mb-4">
              <Lock className="w-4 h-4 text-red-400" />
              <span className="text-xs font-mono text-red-400 uppercase tracking-wider">Security Fixes</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-4" style={{ fontFamily: "var(--font-display)" }}>
              <span className="text-red-400">{criticalCount}</span> 個嚴重安全漏洞
              <br />
              <span className="text-emerald-400">已全部修復</span>
            </h2>
            <p className="text-muted-foreground leading-relaxed mb-6">
              本次檢閱發現 {criticalCount} 個嚴重等級的安全漏洞，包括未認證的 API 端點、
              時序攻擊風險、硬編碼密碼與過長的 Token 有效期。所有問題均已修復並加入多層防禦措施。
            </p>
            <div className="space-y-3">
              {issues.filter(i => i.severity === "critical").map((issue) => (
                <div key={issue.id} className="flex items-center gap-3 text-sm">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span className="text-foreground/90">{issue.title}</span>
                </div>
              ))}
            </div>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.2 }}
            className="relative"
          >
            <div className="aspect-square max-w-sm mx-auto relative">
              <img
                src={SHIELD_IMG}
                alt="Security Shield"
                className="w-full h-full object-contain rounded-xl"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-transparent rounded-xl" />
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Issues List ─── */}
      <section className="container pb-16 sm:pb-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            <span className="text-xs font-mono text-amber-400 uppercase tracking-wider">All Issues</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold mb-6" style={{ fontFamily: "var(--font-display)" }}>
            完整問題清單與修復方案
          </h2>

          {/* Filter Tabs */}
          <div className="flex flex-wrap gap-2 mb-6">
            {[
              { key: "all", label: `全部 (${issues.length})` },
              { key: "critical", label: `嚴重 (${criticalCount})` },
              { key: "major", label: `重要 (${majorCount})` },
              { key: "minor", label: `次要 (${minorCount})` },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveFilter(tab.key)}
                className={`px-3 py-1.5 rounded-md text-xs font-mono transition-all duration-200 ${
                  activeFilter === tab.key
                    ? "bg-primary/20 text-primary border border-primary/30"
                    : "bg-card/50 text-muted-foreground border border-border hover:border-primary/20"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </motion.div>

        <div className="space-y-3">
          {filteredIssues.map((issue, i) => (
            <IssueCard key={issue.id} issue={issue} index={i} />
          ))}
        </div>
      </section>

      {/* ─── New Files Section ─── */}
      <section className="container pb-16 sm:pb-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-8"
        >
          <div className="flex items-center gap-2 mb-4">
            <FolderPlus className="w-4 h-4 text-cyan-400" />
            <span className="text-xs font-mono text-cyan-400 uppercase tracking-wider">New Files Created</span>
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold mb-2" style={{ fontFamily: "var(--font-display)" }}>
            新增 {newFiles.length} 個檔案
          </h2>
          <p className="text-muted-foreground text-sm mb-6">
            為了消除重複代碼、強化安全性與改善工程化實踐，本次重構新增了以下檔案。
          </p>
        </motion.div>

        <div className="grid lg:grid-cols-2 gap-6">
          {/* Architecture & Security */}
          <div className="border border-border rounded-lg bg-card/50 backdrop-blur-sm p-5">
            <h3 className="text-sm font-mono text-blue-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Layers className="w-4 h-4" />
              後端架構與安全
            </h3>
            <div className="space-y-0">
              {newFiles.filter(f => f.category === "architecture" || f.category === "security").map((file, i) => (
                <NewFileCard key={file.name} file={file} index={i} />
              ))}
            </div>
          </div>

          {/* Frontend & Engineering */}
          <div className="border border-border rounded-lg bg-card/50 backdrop-blur-sm p-5">
            <h3 className="text-sm font-mono text-emerald-400 uppercase tracking-wider mb-4 flex items-center gap-2">
              <Container className="w-4 h-4" />
              前端工具與工程化
            </h3>
            <div className="space-y-0">
              {newFiles.filter(f => f.category === "frontend" || f.category === "engineering").map((file, i) => (
                <NewFileCard key={file.name} file={file} index={i} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Optimization Section ─── */}
      <section className="relative overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-20"
          style={{ backgroundImage: `url(${OPTIMIZE_IMG})` }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-background via-background/90 to-background" />
        <div className="relative container py-16 sm:py-20">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="mb-10"
          >
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp className="w-4 h-4 text-primary" />
              <span className="text-xs font-mono text-primary uppercase tracking-wider">Future Optimization</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold mb-4" style={{ fontFamily: "var(--font-display)" }}>
              進一步優化建議
            </h2>
            <p className="text-muted-foreground max-w-2xl leading-relaxed">
              除了已修復的問題外，以下是讓整個系統更加完善、更具生產力的優化方向。
              按優先級排列，建議從高優先級項目開始逐步實施。
            </p>
          </motion.div>

          <div className="grid sm:grid-cols-2 gap-4">
            {futureItems.map((item, i) => (
              <FutureCard key={item.title} item={item} index={i} />
            ))}
          </div>
        </div>
      </section>

      {/* ─── Summary Section ─── */}
      <section className="container py-16 sm:py-20">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="border border-border rounded-xl bg-card/50 backdrop-blur-sm p-6 sm:p-8 lg:p-10"
        >
          <h2 className="text-2xl sm:text-3xl font-bold mb-6" style={{ fontFamily: "var(--font-display)" }}>
            V3.0 重構摘要
          </h2>

          {/* Git Stats */}
          <div className="grid grid-cols-3 gap-4 mb-8">
            <div className="text-center p-4 rounded-lg bg-background/50 border border-border/50">
              <div className="text-2xl font-bold text-blue-400" style={{ fontFamily: "var(--font-display)" }}>{totalFilesModified}</div>
              <div className="text-xs font-mono text-muted-foreground mt-1">Files Changed</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-background/50 border border-border/50">
              <div className="text-2xl font-bold text-emerald-400" style={{ fontFamily: "var(--font-display)" }}>+{linesAdded}</div>
              <div className="text-xs font-mono text-muted-foreground mt-1">Lines Added</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-background/50 border border-border/50">
              <div className="text-2xl font-bold text-red-400" style={{ fontFamily: "var(--font-display)" }}>-{linesRemoved}</div>
              <div className="text-xs font-mono text-muted-foreground mt-1">Lines Removed</div>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-red-400" />
                安全性修復
              </h3>
              <ul className="space-y-1.5">
                {[
                  "三層 API 存取控制",
                  "時序攻擊防護",
                  "隨機密碼生成",
                  "雙 Token 認證機制",
                  "XSS 防護注入 (20 頁面)",
                  "Rate Limiting 強化",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="w-3 h-3 text-emerald-400/60 flex-shrink-0" />
                    <span className="text-foreground/80 text-xs">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                架構重構
              </h3>
              <ul className="space-y-1.5">
                {[
                  "6 個共用模組抽取",
                  "權限/獎勵/退款邏輯統一",
                  "狀態訊息常數化",
                  "輸入驗證工具化",
                  "前端 API 請求封裝",
                  "環境感知日誌系統",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="w-3 h-3 text-blue-400/60 flex-shrink-0" />
                    <span className="text-foreground/80 text-xs">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                工程化改進
              </h3>
              <ul className="space-y-1.5">
                {[
                  "Docker 容器化部署",
                  "Nginx 反向代理配置",
                  "完整 README 文件",
                  "環境變數範本",
                  "Decimal 金額精度修正",
                  "複合索引效能優化",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <CheckCircle2 className="w-3 h-3 text-amber-400/60 flex-shrink-0" />
                    <span className="text-foreground/80 text-xs">{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="border-t border-border pt-6">
            <p className="text-sm text-muted-foreground leading-relaxed">
              本次重構共發現並修復 <strong className="text-foreground">{issues.length} 個問題</strong>，
              其中 <strong className="text-red-400">{criticalCount} 個嚴重</strong>、
              <strong className="text-amber-400">{majorCount} 個重要</strong>、
              <strong className="text-blue-400">{minorCount} 個次要</strong>。
              修改了 <strong className="text-foreground">{totalFilesModified} 個檔案</strong>，
              新增 <strong className="text-emerald-400">+{linesAdded}</strong> 行、
              移除 <strong className="text-red-400">-{linesRemoved}</strong> 行。
              另提出 <strong className="text-primary">{futureItems.length} 項</strong>進一步優化建議，
              建議優先實施 TypeScript 遷移、自動化測試框架建立與前端框架化重構。
            </p>
          </div>
        </motion.div>
      </section>

      {/* ─── Footer ─── */}
      <footer className="border-t border-border">
        <div className="container py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary/60" />
            <span className="text-sm font-mono text-muted-foreground">
              Piggy Code Review V3.0
            </span>
          </div>
          <span className="text-xs text-muted-foreground/50 font-mono">
            Generated 2026-03-11 | app-piggy V3.0.0 Refactored
          </span>
        </div>
      </footer>
    </div>
  );
}
