import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getLoginUrl } from "@/const";
import {
  Package,
  Truck,
  Wallet,
  Calculator,
  Shield,
  Clock,
  ArrowRight,
  ChevronRight,
} from "lucide-react";
import { useLocation } from "wouter";

export default function Home() {
  const { user, isAuthenticated } = useAuth();
  const [, setLocation] = useLocation();

  return (
    <div className="min-h-screen bg-background">
      {/* Navbar */}
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🐷</span>
            <span className="font-bold text-lg">小跑豬集運</span>
          </div>
          <div className="hidden md:flex items-center gap-6">
            <button
              onClick={() => setLocation("/quote")}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              運費試算
            </button>
            <button
              onClick={() => setLocation("/about")}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              關於我們
            </button>
            <button
              onClick={() => setLocation("/news")}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              最新消息
            </button>
            <button
              onClick={() => setLocation("/faq")}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              常見問題
            </button>
          </div>
          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Button onClick={() => setLocation("/dashboard")}>
                進入面板
                <ArrowRight className="ml-1 h-4 w-4" />
              </Button>
            ) : (
              <>
                <Button
                  variant="ghost"
                  onClick={() => {
                    window.location.href = getLoginUrl();
                  }}
                >
                  登入
                </Button>
                <Button
                  onClick={() => {
                    window.location.href = getLoginUrl();
                  }}
                >
                  免費註冊
                </Button>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="py-20 md:py-32">
        <div className="container text-center">
          <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm text-primary mb-6">
            <span>🐷</span>
            <span>日本集運首選</span>
          </div>
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight mb-6">
            從日本到台灣
            <br />
            <span className="text-primary">最安心的集運服務</span>
          </h1>
          <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-10">
            小跑豬提供日本到台灣的集運代寄服務，支援包裹合併、運費試算、
            即時追蹤，讓您的跨國購物更加便利。
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button
              size="lg"
              className="text-base px-8"
              onClick={() => {
                if (isAuthenticated) {
                  setLocation("/dashboard");
                } else {
                  window.location.href = getLoginUrl();
                }
              }}
            >
              開始使用
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="text-base px-8"
              onClick={() => setLocation("/quote")}
            >
              <Calculator className="mr-2 h-5 w-5" />
              運費試算
            </Button>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-20 bg-muted/30">
        <div className="container">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold mb-4">為什麼選擇小跑豬？</h2>
            <p className="text-muted-foreground max-w-xl mx-auto">
              我們提供完整的集運解決方案，從包裹登記到送達家門口
            </p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                icon: Package,
                title: "包裹管理",
                desc: "輕鬆登記您的包裹，追蹤每一個包裹的狀態，支援多種物流方式。",
              },
              {
                icon: Truck,
                title: "集運合併",
                desc: "多個包裹合併為一個集運單，節省國際運費，更加經濟實惠。",
              },
              {
                icon: Wallet,
                title: "錢包系統",
                desc: "內建錢包系統，儲值後快速付款，交易紀錄一目了然。",
              },
              {
                icon: Calculator,
                title: "運費試算",
                desc: "輸入包裹尺寸和重量，即時計算運費，透明無隱藏費用。",
              },
              {
                icon: Shield,
                title: "安全可靠",
                desc: "專業倉儲管理，包裹安全有保障，全程可追蹤。",
              },
              {
                icon: Clock,
                title: "快速到貨",
                desc: "高效的物流處理流程，讓您的包裹以最快速度送達。",
              },
            ].map((feature) => (
              <Card
                key={feature.title}
                className="border bg-card hover:shadow-md transition-shadow"
              >
                <CardContent className="p-6">
                  <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                    <feature.icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="font-semibold text-lg mb-2">
                    {feature.title}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {feature.desc}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-20">
        <div className="container">
          <div className="text-center mb-12">
            <h2 className="text-3xl font-bold mb-4">如何使用？</h2>
            <p className="text-muted-foreground">簡單四步驟，輕鬆完成集運</p>
          </div>
          <div className="grid md:grid-cols-4 gap-8">
            {[
              { step: "1", title: "登記包裹", desc: "填寫包裹資訊並提交" },
              { step: "2", title: "寄送到倉庫", desc: "將包裹寄送至日本倉庫" },
              { step: "3", title: "合併集運", desc: "選擇包裹建立集運單" },
              { step: "4", title: "送達台灣", desc: "等待包裹送達您的地址" },
            ].map((item, i) => (
              <div key={item.step} className="text-center relative">
                <div className="h-14 w-14 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold mx-auto mb-4">
                  {item.step}
                </div>
                <h3 className="font-semibold mb-2">{item.title}</h3>
                <p className="text-sm text-muted-foreground">{item.desc}</p>
                {i < 3 && (
                  <ChevronRight className="hidden md:block absolute top-7 -right-4 h-5 w-5 text-muted-foreground/40" />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-20 bg-primary/5">
        <div className="container text-center">
          <h2 className="text-3xl font-bold mb-4">準備好開始了嗎？</h2>
          <p className="text-muted-foreground mb-8 max-w-lg mx-auto">
            立即註冊小跑豬，享受便捷的日本集運服務
          </p>
          <Button
            size="lg"
            className="text-base px-8"
            onClick={() => {
              if (isAuthenticated) {
                setLocation("/dashboard");
              } else {
                window.location.href = getLoginUrl();
              }
            }}
          >
            {isAuthenticated ? "進入面板" : "免費註冊"}
            <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-8">
        <div className="container flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xl">🐷</span>
            <span className="font-semibold">小跑豬集運</span>
          </div>
          <div className="flex gap-6 text-sm text-muted-foreground">
            <button
              onClick={() => setLocation("/about")}
              className="hover:text-foreground transition-colors"
            >
              關於我們
            </button>
            <button
              onClick={() => setLocation("/faq")}
              className="hover:text-foreground transition-colors"
            >
              常見問題
            </button>
            <button
              onClick={() => setLocation("/news")}
              className="hover:text-foreground transition-colors"
            >
              最新消息
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} 小跑豬集運 Piggy Express
          </p>
        </div>
      </footer>
    </div>
  );
}
