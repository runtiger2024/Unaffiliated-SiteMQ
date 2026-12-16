import { UiText } from "@/components/UiText";
import { Link } from "wouter";
import { ArrowLeft, ClipboardCheck, LockKeyhole, Mail, ShieldCheck } from "lucide-react";

const dataGroups = [
  ["帳號與身分資料", "會員編號、姓名、LINE 使用者識別與顯示名稱；iOS 使用 Sign in with Apple 時由您同意提供的識別資料；常用 Email、電話、頭像與通知偏好。"],
  ["物流與收件資料", "物流編號、商品名稱／規格／數量／圖片、收件人姓名、電話、地址、身分或報關所需資料、集運服務選項、派送與處理狀態。"],
  ["付款與發票資料", "訂單金額、付款方式與狀態、轉帳憑證、錢包與點數紀錄、統一編號、抬頭、電子發票聯絡 Email、發票號碼及必要交易資料。"],
  ["使用、安全與營運資料", "登入時間、裝置名稱、裝置工作階段、憑證雜湊、權限設定、活動日誌、客服往來、通知紀錄，以及網站運作所需的 Cookie、請求與流量統計資料。"],
  ["管理端作業資料", "僅限獲授權管理人員：管理職務與權限、倉庫掃碼、入庫照片、審核與作業紀錄。管理端相機僅在您主動掃碼或拍攝入庫資料時使用。"],
] as const;

const uses = [
  "建立及維護會員帳號、驗證登入、保護裝置工作階段與防止未授權使用。",
  "提供運費試算、包裹預報／認領、倉儲入庫、集運、配送、客服與爭議處理服務。",
  "處理付款、退款、錢包、轉帳憑證、電子發票、會計與依法應保存的交易紀錄。",
  "透過 App 內通知及您同意或設定的 LINE 訊息，提供包裹、訂單、付款或服務相關通知。",
  "維護服務安全、調查異常、保存必要稽核紀錄、改善網站及 App 的穩定性與使用體驗。",
] as const;

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return <section aria-labelledby={id}><h2 id={id} className="text-xl font-bold text-slate-900">{title}</h2><div className="mt-3 text-slate-600">{children}</div></section>;
}

export default function Privacy() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-800">
      <header className="border-b border-slate-200 bg-white/95"><div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6"><Link href="/" className="inline-flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-primary"><ArrowLeft className="h-4 w-4" /> 返回小跑豬首頁</Link><span className="text-sm font-semibold text-primary">小跑豬物流</span></div></header>
      <article className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <div className="overflow-hidden rounded-3xl border border-blue-100 bg-white shadow-sm">
          <div className="bg-gradient-to-br from-blue-700 via-blue-600 to-cyan-500 px-6 py-10 text-white sm:px-10"><div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide"><ShieldCheck className="h-4 w-4" /> 隱私與資料保護</div><h1 className="text-3xl font-black tracking-tight sm:text-4xl">隱私權政策</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-blue-50 sm:text-base"><UiText id="copy.73347281e0d5deb77a7c" fallback={"本政策說明小跑豬物流如何在網站、客戶端 App 與管理端 App 蒐集、使用、保護及處理您的個人資料。"} /></p><p className="mt-5 text-xs text-blue-100"><UiText id="copy.73329e99fe1abca171c8" fallback={"生效與最後更新日期：2026 年 8 月 17 日"} /></p></div>
          <div className="space-y-10 px-6 py-8 sm:px-10 sm:py-10">
            <Section id="scope" title="一、適用範圍與聯絡窗口"><p className="leading-7">本政策適用於 <strong className="text-slate-800">小跑豬物流</strong> 所提供的網站 <a className="font-medium text-primary underline underline-offset-2" href="https://run-piggy.com">https://run-piggy.com</a>、客戶端 App（<code>com.runpiggy.client</code>）與管理端 App（<code>com.runpiggy.admin</code><UiText id="copy.34cfe6a890e5823b5e49" fallback={"）。如您對資料處理、資料存取、更正、停止使用或刪除有疑問，請來信 "} /><a className="font-medium text-primary underline underline-offset-2" href="mailto:2runtigers@gmail.com">2runtigers@gmail.com</a>。</p></Section>
            <Section id="collection" title="二、我們處理的資料"><p className="leading-7"><UiText id="copy.b6de66d8bcc9a925cef1" fallback={"我們僅在提供物流、集運、付款、發票、會員及管理作業所必要的範圍內處理資料。實際資料類別依您使用的功能、選擇的付款方式與授權內容而不同。"} /></p><div className="mt-5 grid gap-3 sm:grid-cols-2">{dataGroups.map(([title, detail]) => <div key={title} className="rounded-2xl border border-slate-200 bg-slate-50 p-4"><h3 className="font-bold text-slate-900">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-600">{detail}</p></div>)}</div><p className="mt-4 text-sm leading-6"><UiText id="copy.dabb5d343925175bd11f" fallback={"您可選擇是否上傳包裹、商品、付款憑證或入庫照片；若拒絕提供某些必要資料，我們可能無法完成對應的物流、付款、發票或倉儲服務。"} /></p></Section>
            <Section id="purpose" title="三、處理目的與法律／契約需要"><ul className="space-y-3">{uses.map((item) => <li key={item} className="flex gap-3"><ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" /><span className="leading-7">{item}</span></li>)}</ul></Section>
            <Section id="sharing" title="四、資料提供對象與第三方服務"><p className="leading-7"><UiText id="copy.bcd4cf830e1384f4a0f5" fallback={"我們不出售您的個人資料，也不將 App 資料用於跨 App 或跨網站廣告追蹤。我們僅會在必要範圍內，向下列對象提供或由其代為處理資料："} /></p><ul className="mt-4 list-disc space-y-2 pl-5 leading-7 marker:text-primary"><li><UiText id="copy.dd80b183764655311cf1" fallback={"合作物流、倉儲與配送單位：用以安排倉儲、集運、報關或末端派送所需的收件及貨運資料。"} /></li><li><UiText id="copy.f7db2f17b60546bcf1a4" fallback={"您於付款流程選擇的金流服務提供者：用以建立、完成、查詢或退款交易；支付卡完整資料由付款頁面的金流服務依其機制處理。"} /></li><li><UiText id="copy.59268c0b90a80a816821" fallback={"電子發票服務提供者：用以開立、查詢、作廢或折讓電子發票，可能處理買受人資料、發票載具、Email 與交易品項。"} /></li><li><UiText id="copy.0aa2267bdf2097899815" fallback={"LINE 與 Apple：分別用於您選擇的登入／身分驗證，以及 LINE 訊息通知。"} /></li><li><UiText id="copy.4282ac1b781647d1f4a8" fallback={"雲端基礎設施、資料庫、媒體儲存與 App 發行更新服務：用以安全儲存系統資料、使用者主動上傳的圖片，以及提供受簽名保護的 App 更新。"} /></li><li><UiText id="copy.04fd1200a5f2083787ae" fallback={"依法有權機關、法院或為保護本服務、使用者與第三人權益所必要的對象。"} /></li></ul></Section>
            <Section id="security" title="五、安全、裝置與網站技術"><div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5"><div className="flex gap-3"><LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" /><p className="text-sm leading-6 text-emerald-950">我們採取合理的權限控管、加密傳輸、工作階段管理與稽核措施。原生 App 的更新憑證僅以雜湊方式保存，且不會將 App JWT 或 refresh token 放入 LINE／Apple 深連結。任何系統均無法保證絕對安全；如發現疑似未授權存取，請立即來信通知我們。</p></div></div><p className="mt-4 leading-7"><UiText id="copy.86e02b92a63c5cee913e" fallback={"網站會使用維持登入與安全所需的 Cookie、伺服器請求紀錄及網站流量分析工具。您可以透過瀏覽器管理 Cookie；停用後，登入或部分互動功能可能無法正常使用。管理端相機僅在獲得系統授權並由使用者主動開啟掃碼或拍攝功能時使用。"} /></p></Section>
            <Section id="retention" title="六、保存、刪除與您的權利"><p className="leading-7"><UiText id="copy.979620c631a547b0db0c" fallback={"我們會於達成蒐集目的、履行契約、處理爭議、維護安全及遵守適用法令所必要的期間內保存資料。當您請求刪除帳號或個人資料時，若資料受未完成的物流、付款、發票、稅務、會計、反詐騙、爭議處理或法律義務限制，我們可能保留必要的最小範圍資料，並停止其不再必要的使用。"} /></p><p className="mt-3 leading-7"><UiText id="copy.41ae8db6bed1b9de5ef5" fallback={"您可以依法請求查詢、閱覽、製給複製本、補充或更正、停止蒐集／處理／利用，以及刪除您的個人資料。請參閱 "} /><Link className="font-medium text-primary underline underline-offset-2" href="/account-deletion">帳號與資料刪除說明</Link><UiText id="copy.e7d3e1cb553d7c8e59c5" fallback={"，或直接寄信至客服信箱；我們會先核驗申請人身分，以保護帳號安全。"} /></p></Section>
            <Section id="minor" title="七、未成年人與政策更新"><p className="leading-7">本服務並非特別為兒童設計。未成年人使用本服務前，請由法定代理人或監護人閱讀本政策並協助判斷是否同意提供必要資料。當服務、法令或資料處理方式有重大變動時，我們會更新本頁的日期與內容，必要時亦以 App、網站或其他適當方式通知。</p></Section>
            <section aria-labelledby="contact" className="rounded-2xl border border-blue-100 bg-blue-50 p-6"><div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 id="contact" className="text-xl font-bold text-slate-900">聯絡我們</h2><p className="mt-2 text-sm leading-6 text-slate-600"><UiText id="copy.3eb09c1639157adc1823" fallback={"隱私、資料權利、帳號或刪除申請請優先以 Email 聯絡，並避免在信件中寄送密碼、完整身分證號或付款卡資料。"} /></p></div><a href="mailto:2runtigers@gmail.com" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground transition hover:opacity-90"><Mail className="h-4 w-4" /> 2runtigers@gmail.com</a></div></section>
          </div>
        </div>
      </article>
    </main>
  );
}
