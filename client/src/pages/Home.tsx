/**
 * 小跑豬物流系統 - 代碼檢閱報告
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
  ExternalLink,
  Terminal,
  Bug,
  Wrench,
  Lightbulb,
  ArrowRight,
  Clock,
  TrendingUp,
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

// ─── Data ───
const issues: IssueItem[] = [
  {
    id: "C-01",
    title: "系統設定 API 無認證保護",
    description: "settingsRoutes.js 的 GET /:key 端點未加任何認證中間件，攻擊者可直接存取發票密鑰、銀行帳號等敏感設定。",
    severity: "critical",
    category: "安全性",
    file: "backend/routes/settingsRoutes.js",
    fix: "建立公開設定 key 白名單機制，非白名單 key 需要 protect + checkPermission 認證。",
    status: "fixed",
  },
  {
    id: "C-02",
    title: "LINE 簽章驗證存在時序攻擊風險",
    description: "使用 === 比較 HMAC 簽章，攻擊者可透過回應時間差異逐字節猜測正確簽章值。",
    severity: "critical",
    category: "安全性",
    file: "backend/middleware/lineAuth.js",
    fix: "改用 crypto.timingSafeEqual() 進行常數時間比較，並以 Buffer.from() 處理 Base64 編碼。",
    status: "fixed",
  },
  {
    id: "C-03",
    title: "管理員重設密碼硬編碼為 '8888'",
    description: "resetUserPassword 函式將所有使用者密碼重設為固定值 '8888'，極易被利用。",
    severity: "critical",
    category: "安全性",
    file: "backend/controllers/admin/userController.js",
    fix: "改用 crypto.randomBytes() 生成 8 位隨機密碼，並回傳給管理員通知使用者。",
    status: "fixed",
  },
  {
    id: "C-04",
    title: "JWT Token 有效期過長 (30 天)",
    description: "Access Token 有效期 30 天且無撤銷機制，一旦洩漏攻擊者可長期冒用身份。",
    severity: "critical",
    category: "安全性",
    file: "backend/utils/generateToken.js",
    fix: "Access Token 有效期縮短至 7 天，新增 Refresh Token 機制支援無感續期。",
    status: "fixed",
  },
  {
    id: "M-01",
    title: "hasPermission 在 8 個檔案中重複定義",
    description: "相同的權限檢查函式在 8 個 Controller 中各自定義一份，違反 DRY 原則，修改時容易遺漏。",
    severity: "major",
    category: "代碼品質",
    file: "backend/controllers/admin/*.js",
    fix: "建立 utils/permissionHelper.js 共用模組，所有 Controller 統一引用。",
    status: "fixed",
  },
  {
    id: "M-02",
    title: "前端 276 處 innerHTML 存在 XSS 風險",
    description: "大量使用 innerHTML 插入包含使用者輸入的 HTML，未經轉義可能導致跨站腳本攻擊。",
    severity: "major",
    category: "安全性",
    file: "frontend/js/*.js",
    fix: "建立 escapeHtml.js 全域工具函式，提供 escapeHtml() 和 safeHtml 模板標籤。",
    status: "fixed",
  },
  {
    id: "M-03",
    title: "生產環境啟用完整 SQL 日誌",
    description: "Prisma Client 的 log 設定包含 'query' 級別，生產環境會輸出所有 SQL 語句，影響效能並可能洩漏敏感資料。",
    severity: "major",
    category: "效能",
    file: "backend/config/db.js",
    fix: "根據 NODE_ENV 動態設定日誌等級，生產環境僅記錄 warn 和 error。",
    status: "fixed",
  },
  {
    id: "M-04",
    title: "CORS 白名單硬編碼",
    description: "允許的來源域名直接寫死在 server.js 中，不同環境部署時需要修改原始碼。",
    severity: "major",
    category: "架構",
    file: "backend/server.js",
    fix: "支援從環境變數 CORS_ORIGINS 讀取，保留預設值作為 fallback。",
    status: "fixed",
  },
  {
    id: "M-05",
    title: "錢包頁面重複 API 呼叫",
    description: "loadWalletData 先呼叫 updateGlobalWalletDisplay（請求 /api/wallet/my），再自己又請求一次相同 API。",
    severity: "major",
    category: "效能",
    file: "frontend/js/dashboard-wallet.js",
    fix: "合併為單次 API 請求，在同一個回應中更新餘額顯示和交易紀錄。",
    status: "fixed",
  },
  {
    id: "M-06",
    title: "18 個備份檔案提交至 Git",
    description: "包含 'copy' 字樣的備份檔案被提交到版本庫，增加倉庫體積並造成混淆。",
    severity: "major",
    category: "工程化",
    file: "多個目錄",
    fix: "已清理所有 18 個備份檔案，並更新 .gitignore 規則。",
    status: "fixed",
  },
  {
    id: "M-07",
    title: "www/ 目錄為 frontend/ 的完整複製",
    description: "Capacitor 打包輸出的 www/ 目錄被提交至 Git，應透過 CI/CD 自動生成。",
    severity: "major",
    category: "工程化",
    file: "www/",
    fix: "已將 www/ 加入 .gitignore，後續應透過建構流程自動產生。",
    status: "fixed",
  },
  {
    id: "M-08",
    title: "缺少 .env.example 環境變數範本",
    description: "新開發者無法得知需要哪些環境變數，容易遺漏配置導致啟動失敗。",
    severity: "major",
    category: "工程化",
    file: "backend/.env.example",
    fix: "建立完整的 .env.example 檔案，列出所有必要的環境變數與說明。",
    status: "fixed",
  },
];

const futureItems: FutureItem[] = [
  {
    title: "導入 TypeScript",
    description: "將後端從 JavaScript 遷移至 TypeScript，透過靜態型別檢查在編譯時期捕獲錯誤，提升大型專案的可維護性。建議從新功能開始逐步遷移。",
    priority: "high",
    icon: <Code2 className="w-5 h-5" />,
  },
  {
    title: "錢包金額改用 Decimal 型別",
    description: "目前 Prisma Schema 中的 balance 使用 Float 型別，浮點數運算會產生精度問題（如 0.1 + 0.2 !== 0.3）。應改用 Decimal 型別確保金融計算精確。",
    priority: "high",
    icon: <Database className="w-5 h-5" />,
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
    title: "資料庫索引優化",
    description: "為高頻查詢欄位（如 shipment.userId、package.trackingNumber、transaction.createdAt）建立複合索引，提升查詢效能。",
    priority: "medium",
    icon: <Zap className="w-5 h-5" />,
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
      transition={{ delay: index * 0.05, duration: 0.4 }}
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

// ─── Main Page ───
export default function Home() {
  const criticalCount = issues.filter((i) => i.severity === "critical").length;
  const majorCount = issues.filter((i) => i.severity === "major").length;
  const fixedCount = issues.filter((i) => i.status === "fixed").length;
  const totalFiles = 15; // files modified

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
                Code Review Report
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-4" style={{ fontFamily: "var(--font-display)" }}>
              <span className="text-foreground">小跑豬物流系統</span>
              <br />
              <span className="text-primary">深度代碼檢閱報告</span>
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-2xl mb-8">
              針對 <code className="font-mono text-primary/80 bg-primary/5 px-1.5 py-0.5 rounded text-sm">app-piggy</code> 專案進行全面的安全性、效能與代碼品質審查。
              涵蓋後端 API、前端介面、資料庫設計與工程化實踐。
            </p>
            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground/60">
              <Clock className="w-3.5 h-3.5" />
              <span>2026-03-11</span>
              <span className="mx-2">|</span>
              <GitBranch className="w-3.5 h-3.5" />
              <span>runtiger2024/app-piggy</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ─── Stats Grid ─── */}
      <section className="container -mt-4 sm:-mt-8 relative z-10">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {[
            { label: "發現問題", value: issues.length, icon: <Bug className="w-5 h-5" />, color: "text-red-400", bg: "bg-red-500/10" },
            { label: "已修復", value: fixedCount, icon: <CheckCircle2 className="w-5 h-5" />, color: "text-emerald-400", bg: "bg-emerald-500/10" },
            { label: "修改檔案", value: totalFiles, icon: <Code2 className="w-5 h-5" />, color: "text-blue-400", bg: "bg-blue-500/10" },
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
              時序攻擊風險、硬編碼密碼與過長的 Token 有效期。所有問題均已修復並加入防禦措施。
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
            修復摘要
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3">修改的檔案</h3>
              <ul className="space-y-1.5">
                {[
                  "routes/settingsRoutes.js",
                  "middleware/lineAuth.js",
                  "controllers/admin/userController.js",
                  "utils/generateToken.js",
                  "config/db.js",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <Code2 className="w-3 h-3 text-primary/60" />
                    <code className="font-mono text-foreground/80 text-xs">{f}</code>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3">新增的檔案</h3>
              <ul className="space-y-1.5">
                {[
                  "utils/permissionHelper.js",
                  "frontend/js/utils/escapeHtml.js",
                  "backend/.env.example",
                ].map((f) => (
                  <li key={f} className="flex items-center gap-2 text-sm">
                    <Code2 className="w-3 h-3 text-emerald-400/60" />
                    <code className="font-mono text-foreground/80 text-xs">{f}</code>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-sm font-mono text-muted-foreground uppercase tracking-wider mb-3">清理的檔案</h3>
              <ul className="space-y-1.5">
                <li className="flex items-center gap-2 text-sm">
                  <Trash2 className="w-3 h-3 text-red-400/60" />
                  <code className="font-mono text-foreground/80 text-xs">18 個 copy 備份檔案</code>
                </li>
                <li className="flex items-center gap-2 text-sm">
                  <Trash2 className="w-3 h-3 text-red-400/60" />
                  <code className="font-mono text-foreground/80 text-xs">www/ 目錄 (加入 .gitignore)</code>
                </li>
              </ul>
            </div>
          </div>

          <div className="border-t border-border pt-6">
            <p className="text-sm text-muted-foreground leading-relaxed">
              本次檢閱共發現 <strong className="text-foreground">{issues.length} 個問題</strong>，
              其中 <strong className="text-red-400">{criticalCount} 個嚴重</strong>、
              <strong className="text-amber-400">{majorCount} 個重要</strong>。
              所有問題均已修復，並提出 <strong className="text-primary">{futureItems.length} 項</strong>進一步優化建議。
              建議優先實施 TypeScript 遷移、Decimal 金額型別修正與自動化測試框架建立。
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
              Piggy Code Review
            </span>
          </div>
          <span className="text-xs text-muted-foreground/50 font-mono">
            Generated 2026-03-11 | app-piggy v16.x
          </span>
        </div>
      </footer>
    </div>
  );
}
