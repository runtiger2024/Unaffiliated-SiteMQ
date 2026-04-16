import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { Streamdown } from "streamdown";
import SEOHead from "@/components/SEOHead";

const PIGGY_LOGO = "https://d2xsxph8kpxj0f.cloudfront.net/310519663310428667/guJA2aMrDmZE25QiduQWua/piggy-logo_b4776173.png";

const DEFAULT_ABOUT_CONTENT = `# 歡迎來到小跑豬傢俱物流專線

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

export default function About() {
  const [, setLocation] = useLocation();
  const { data, isLoading } = trpc.public.content.useQuery({ key: "about" });

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="關於我們 | 小跑豬海運"
        description="了解小跑豬海運的服務理念、團隊介紹和公司資訊。"
        keywords="小跑豬,集運公司,關於我們"
      />
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">關於我們</span>
        </div>
      </nav>

      <div className="container py-12 max-w-3xl">
        {/* Logo Section */}
        <div className="flex justify-center mb-12">
          <img 
            src={PIGGY_LOGO} 
            alt="小跑豬傢俱物流" 
            className="h-24 w-auto object-contain"
          />
        </div>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : data?.content ? (
          <div className="prose prose-neutral dark:prose-invert max-w-none">
            <Streamdown>{data.content}</Streamdown>
          </div>
        ) : (
          <div className="prose prose-neutral dark:prose-invert max-w-none">
            <Streamdown>{DEFAULT_ABOUT_CONTENT}</Streamdown>
          </div>
        )}
      </div>
    </div>
  );
}
