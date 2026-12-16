import { UiText } from "@/components/UiText";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Loader2, ShieldCheck, Truck } from "lucide-react";
import { Link, useLocation } from "wouter";
import { Streamdown } from "streamdown";
import SEOHead from "@/components/SEOHead";
import { useLanguage } from "@/contexts/LanguageContext";
import { useState } from "react";
import { CustomerFilterSelect } from "@/components/CustomerFilterSelect";

const PIGGY_LOGO = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";

const ABOUT_CONTENT = `# 歡迎來到小跑豬傢俱物流專線

在構築理想居家空間的路上，選購心儀的傢俱總是充滿期待，但隨之而來的跨境運輸、不透明的運費，以及最令人擔心的貨損風險，往往成為成家之路的隱憂。小跑豬的誕生，就是為了打破這些隔閡，成為您最值得信賴的專業傢俱物流夥伴。

## 十載耕耘：以低於 1% 的破損率定義專業

物流界有一句話：「運得快是效率，運得好才是真功夫。」小跑豬深耕傢俱物流領域已逾 10 年，我們深知每一件傢俱不僅是商品，更是客戶對家的寄託。憑藉著長達十年的實務經驗，我們建立了一套嚴謹的加固包裝與裝卸標準，成功將全年度平均破損率控制在低於 1%。這低於同業的數據背後，是我們對每一條航線、每一次搬運細節的極致追求，確保您的珍藏能完好無損地抵達。

## 台灣在地經營：給您最紮實的信任

我們深信「信任」源自於在地化的連結。不同於一般的轉運商，「小跑豬」是由正宗台灣人團隊經營的台灣在地公司。我們了解台灣消費者的需求與擔憂，因此我們堅持每筆交易皆開立台灣合法發票。這不僅是一張憑證，更是我們負責任的體現，讓無論是個人成家、室內設計師或公司採購，都能享有完整、合法的消費保障，徹底遠離跨境包裹求助無門的困擾。

## 拒絕運費黑箱：首創傢俱運費試算器

在物流產業中，最常見的糾紛莫過於到貨後的隱藏加價。為了實現真正的價格透明，小跑豬研發了直覺化的**「傢俱運費試算器」**。您只需輸入物件的類型、尺寸與預估重量，系統便能立即為您估算運輸成本。我們拒絕隨意喊價與事後追加，讓您在購買傢俱前就能精準掌控預算，實現真正的聰明消費。

## 選擇小跑豬，選擇一份安心

傢俱物流不只是搬運，更是一門守護美學的技術。從海外集貨、海關申報到台灣配送，我們全程監控流程。小跑豬結合了「十年的職人經驗」、「透明的計價機制」與「在地的法律保障」，讓跨境買傢俱不再是一場冒險。

**小跑豬傢俱物流專線 —— 10 年專業護送，讓您買得安心，運得省心。**`;

const TERMS_OF_SERVICE = `# 會員服務條款 (Terms of Service)

## 帳號規範

用戶註冊會員應提供真實資料。帳號密碼請妥善保管，若因人為疏忽導致帳號遭冒用，用戶需自負損害責任。

## 服務範圍

提供中國至台灣之跨境傢俱物流代理服務。用戶需如實申報貨品類型與價值。

## 禁運物品

嚴禁委託運送台灣法律規定之違禁品、易燃易爆品或動植物。若因違法申報導致貨物被沒收或受罰，用戶需承擔法律責任。

## 稅務規定

本服務僅包含物流運費。若遇台灣海關依法課徵進口關稅，相關稅費需由進口人（收件者）自行承擔。

## 契約效力

當用戶於本網站完成下單或付款時，即視為同意本服務條款之所有內容。`;

const CONSUMER_RIGHTS = `# 消費者權益 (Consumer Rights)

## 價格保證

本網站提供公開透明的「運費試算器」，最終費用以報價單為準，付款後絕不無故追加費用。

## 交易發票

所有消費金額皆依法開立台灣合法發票（可開立個人雲端發票或法人三聯式發票）。

## 付款保障

採用加密傳輸與安全金流機制，確保您的支付數據受到保護。

## 諮詢渠道

我們提供官方 Line 帳號及電話客服，針對貨物進度或報價疑慮，我們承諾於營業時間內盡速處理。`;

const SHIPPING_RETURNS = `# 運送流程與退換貨說明 (Shipping & Returns)

## 運送流程

### 集貨收貨
貨物抵達小跑豬海外轉運倉並簽收。

### 入庫核對
核對貨量、材積並更新至系統，產生運費。

### 線上支付
客戶確認金額，透過藍新金流完成支付。

### 清關運輸
安排裝櫃、出口報關、海運/空運及台灣境內清關。

### 在地配送
貨物清關後，由專業車隊配送至指定地點。

## 退換貨與破損處理

由於跨境物流涉及多段運輸且環境複雜，為明確界定責任，相關規範如下：

### 運費退還
若貨物尚未裝櫃出口前取消服務，我們將扣除已發生之當地段運費後，退還剩餘款項。

### 破損理賠原則
物流報價僅針對運輸勞務，不含貨物本身價值之保險。因難以判定破損發生於哪一段運輸（如賣家包裝問題、內陸轉運、國際段等），本公司不提供貨物價值之現金理賠。

### 免運補發方案
我們盡全力安全護送（破損率低於 1%）。若貨物抵達後發現損壞，請於 24 小時內提供完整開箱錄影。

客戶可聯繫原始賣家進行更換或補發。

針對該筆受損貨物之**「賣家補發件」，小跑豬將提供「免國際運費」**寄送至台灣之專案支援，協助您以最低成本解決問題。

### 除外責任
若因原廠包裝不足（如未打木架）、內容物為禁運品、或遇不可抗力之天災因素，則不在本補償範圍內。`;

export default function About() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const { data, isLoading } = trpc.public.content.useQuery({ key: "about" });
  const [section, setSection] = useState("about");

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="關於我們 | 小跑豬海運"
        description="了解小跑豬海運的服務理念、團隊介紹和公司資訊。"
        keywords="小跑豬,集運公司,關於我們"
      />
      <nav className="sticky top-0 z-50 border-b border-border/80 bg-background/95 backdrop-blur-xl">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">{t("關於我們")}</span>
        </div>
      </nav>

      <div className="container max-w-4xl space-y-6 py-8 sm:py-12">
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#203EAA] via-primary to-[#5075E5] px-6 py-7 text-white shadow-[0_18px_42px_rgba(49,86,211,0.22)] sm:px-8">
          <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
          <div className="relative flex items-center gap-4"><div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15"><img src={PIGGY_LOGO} alt="小跑豬傢俱物流" className="h-12 w-auto object-contain" /></div><div className="min-w-0"><p className="text-[11px] font-bold tracking-[0.16em] text-blue-100">RUN PIGGY · ABOUT</p><h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">關於小跑豬</h1><p className="mt-2 text-sm leading-6 text-blue-100"><UiText id="copy.39276069cad35aae47da" fallback={"以透明計價、專業包裝與台灣在地服務，讓每一件傢俱跨境運輸都有清楚依據。"} /></p></div></div>
        </section>

        {isLoading ? (
          <div className="space-y-4 rounded-[22px] border border-primary/10 bg-card p-6 shadow-sm"><div className="h-5 w-1/3 animate-pulse rounded bg-primary/10" /><div className="h-4 w-full animate-pulse rounded bg-muted" /><div className="h-4 w-11/12 animate-pulse rounded bg-muted" /><div className="h-4 w-4/5 animate-pulse rounded bg-muted" /><p className="pt-1 text-xs font-medium text-muted-foreground">正在同步服務資訊…</p></div>
        ) : (
          <Tabs value={section} onValueChange={setSection} className="w-full space-y-6">
            <CustomerFilterSelect label="服務資訊" value={section} onChange={setSection} options={[{ value: "about", label: t("關於我們") }, { value: "privacy", label: "隱私權保護" }, { value: "terms", label: "服務條款" }, { value: "consumer", label: "消費者權益" }, { value: "shipping", label: "運送與退換" }]} />

            <TabsContent value="about" className="rounded-[22px] border border-primary/10 bg-card p-5 shadow-sm sm:p-8">
              <div className="mb-6 flex flex-wrap gap-2 text-xs"><span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary/[0.06] px-3 py-1.5 font-bold text-primary"><Truck className="h-3.5 w-3.5" />透明運費試算</span><span className="inline-flex items-center gap-1.5 rounded-full border border-primary/15 bg-primary/[0.06] px-3 py-1.5 font-bold text-primary"><ShieldCheck className="h-3.5 w-3.5" />台灣在地服務</span></div>
              <div className="prose prose-neutral max-w-none dark:prose-invert">
              <Streamdown>
                {data?.content || ABOUT_CONTENT}
              </Streamdown>
              </div>
            </TabsContent>

            <TabsContent value="privacy" className="max-w-none">
              <div className="rounded-[22px] border border-primary/20 bg-primary/5 p-6 text-center shadow-sm sm:p-8">
                <h2 className="text-xl font-bold text-foreground">隱私權政策</h2>
                <p className="mx-auto mt-3 max-w-2xl leading-7 text-muted-foreground"><UiText id="copy.8d5d2665a28422ea48f8" fallback={"請前往隱私權政策頁，查看最新的資料處理、帳號與資料刪除說明。"} /></p>
                <Link href="/privacy" className="mt-5 inline-flex rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground transition hover:opacity-90">
                  查看隱私權政策
                </Link>
              </div>
            </TabsContent>

            <TabsContent value="terms" className="rounded-[22px] border border-primary/10 bg-card p-5 shadow-sm sm:p-8"><div className="prose prose-neutral max-w-none dark:prose-invert">
              <Streamdown>
                {TERMS_OF_SERVICE}
              </Streamdown>
            </div></TabsContent>

            <TabsContent value="consumer" className="rounded-[22px] border border-primary/10 bg-card p-5 shadow-sm sm:p-8"><div className="prose prose-neutral max-w-none dark:prose-invert">
              <Streamdown>
                {CONSUMER_RIGHTS}
              </Streamdown>
            </div></TabsContent>

            <TabsContent value="shipping" className="rounded-[22px] border border-primary/10 bg-card p-5 shadow-sm sm:p-8"><div className="prose prose-neutral max-w-none dark:prose-invert">
              <Streamdown>
                {SHIPPING_RETURNS}
              </Streamdown>
            </div></TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}
