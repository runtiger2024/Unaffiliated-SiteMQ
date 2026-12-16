import { UiText } from "@/components/UiText";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Loader2, HelpCircle } from "lucide-react";
import { useLocation } from "wouter";
import SEOHead from "@/components/SEOHead";

export default function Faq() {
  const [, setLocation] = useLocation();
  const { data, isLoading } = trpc.public.faqs.useQuery();

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="常見問題 | 小跑豬海運"
        description="小跑豬海運常見問題解答，包含集運流程、費用計算、包裝要求、配送時間等。"
        keywords="集運常見問題,FAQ,海運問題"
      />
      <nav className="sticky top-0 z-50 border-b border-border/80 bg-background/95 backdrop-blur-xl">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">常見問題</span>
        </div>
      </nav>

      <div className="container max-w-3xl space-y-6 py-8 sm:py-12">
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#203EAA] via-primary to-[#5075E5] px-6 py-7 text-white shadow-[0_18px_42px_rgba(49,86,211,0.22)] sm:px-8">
          <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
          <div className="relative flex items-start gap-4"><div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15"><HelpCircle className="h-7 w-7" /></div><div><p className="text-[11px] font-bold tracking-[0.16em] text-blue-100">RUN PIGGY · SUPPORT</p><h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">常見問題</h1><p className="mt-2 text-sm leading-6 text-blue-100"><UiText id="copy.a7a88f400093b9b7bdca" fallback={"整理集運、費用、包裝與配送常見疑問；找不到答案時，可透過官方 LINE 聯繫客服。"} /></p></div></div>
        </section>

        {isLoading ? (
          <div className="space-y-3 rounded-[22px] border border-primary/10 bg-card p-5 shadow-sm"><div className="h-5 w-2/5 animate-pulse rounded bg-primary/10" /><div className="h-4 w-full animate-pulse rounded bg-muted" /><div className="h-4 w-4/5 animate-pulse rounded bg-muted" /><p className="pt-1 text-xs font-medium text-muted-foreground">正在同步常見問題…</p></div>
        ) : data && (data).length > 0 ? (
          <Accordion type="single" collapsible className="space-y-3">
            {(data).map((faq: any) => (
              <AccordionItem key={faq.id} value={`faq-${faq.id}`} className="rounded-[18px] border border-primary/10 bg-card px-5 shadow-sm transition-shadow hover:shadow-md">
                <AccordionTrigger className="py-5 text-left font-bold hover:no-underline">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent className="border-t border-primary/10 pb-5 pt-4">
                  <p className="whitespace-pre-wrap leading-7 text-muted-foreground">{faq.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
          <div className="rounded-[22px] border border-dashed border-primary/20 bg-card py-16 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/[0.07]"><HelpCircle className="h-8 w-8 text-primary" /></div>
            <p className="font-bold">暫無常見問題</p><p className="mt-2 text-sm text-muted-foreground"><UiText id="copy.4628ccb9b2e1c993489e" fallback={"如需協助，請透過官方 LINE 與客服聯繫。"} /></p>
          </div>
        )}
      </div>
    </div>
  );
}
