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
        title="常見問題 | 小跑豬集運"
        description="小跑豬集運常見問題解答，包含集運流程、費用計算、包裝要求、配送時間等。"
        keywords="集運常見問題,FAQ,海運問題"
      />
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">常見問題</span>
        </div>
      </nav>

      <div className="container py-12 max-w-3xl">
        <div className="flex items-center gap-3 mb-8">
          <HelpCircle className="h-7 w-7 text-primary" />
          <h1 className="text-3xl font-bold">常見問題</h1>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : data && (data as any[]).length > 0 ? (
          <Accordion type="single" collapsible className="w-full">
            {(data as any[]).map((faq: any) => (
              <AccordionItem key={faq.id} value={`faq-${faq.id}`}>
                <AccordionTrigger className="text-left">
                  {faq.question}
                </AccordionTrigger>
                <AccordionContent>
                  <p className="text-muted-foreground whitespace-pre-wrap">{faq.answer}</p>
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
          <div className="text-center py-20">
            <HelpCircle className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-muted-foreground">暫無常見問題</p>
          </div>
        )}
      </div>
    </div>
  );
}
