import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useLocation } from "wouter";
import { Streamdown } from "streamdown";
import SEOHead from "@/components/SEOHead";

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
        <h1 className="text-3xl font-bold mb-8">關於小跑豬</h1>
        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : data ? (
          <div className="prose prose-neutral dark:prose-invert max-w-none">
            <Streamdown>{data.content}</Streamdown>
          </div>
        ) : (
          <div className="text-center py-20">
            <p className="text-2xl mb-4">🐷</p>
            <h2 className="text-xl font-semibold mb-2">小跑豬海運</h2>
            <p className="text-muted-foreground max-w-lg mx-auto">
              小跑豬提供日本到台灣的集運代寄服務。我們致力於為客戶提供安全、快速、經濟的國際物流解決方案。
              無論是個人購物還是商業需求，小跑豬都能為您提供專業的集運服務。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
