import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";
import { ArrowLeft, Loader2, Newspaper, AlertCircle } from "lucide-react";
import { useState } from "react";
import { useLocation } from "wouter";
import { Streamdown } from "streamdown";
import SEOHead from "@/components/SEOHead";
import { useLanguage } from "@/contexts/LanguageContext";

export default function News() {
  const { t } = useLanguage();
  const [, setLocation] = useLocation();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const { data, isLoading } = trpc.public.news.list.useQuery({ page, limit: 10 });
  const { data: detail, isLoading: detailLoading } = trpc.public.news.getById.useQuery(
    { id: selectedId! },
    { enabled: selectedId !== null }
  );

  if (selectedId !== null) {
    return (
      <div className="min-h-screen bg-background">
        <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
          <div className="container flex h-16 items-center gap-4">
            <Button variant="ghost" size="sm" onClick={() => setSelectedId(null)}>
              <ArrowLeft className="h-4 w-4 mr-1" />
              返回列表
            </Button>
          </div>
        </nav>
        <div className="container py-12 max-w-3xl">
          {detailLoading ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : detail ? (
            <>
              <h1 className="text-3xl font-bold mb-4">{detail.title}</h1>
              <p className="text-sm text-muted-foreground mb-8">
                {new Date(detail.createdAt).toLocaleDateString("zh-TW")}
              </p>
              <div className="prose prose-neutral dark:prose-invert max-w-none">
                <Streamdown>{detail.content}</Streamdown>
              </div>
            </>
          ) : (
            <p className="text-muted-foreground">找不到此新聞</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SEOHead
        title="最新消息 | 小跑豬海運"
        description="小跑豬海運最新公告、優惠活動和服務更新。"
        keywords="集運新聞,最新消息,小跑豬公告"
      />
      <nav className="sticky top-0 z-50 border-b bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回首頁
          </Button>
          <span className="font-semibold">{t("最新消息")}</span>
        </div>
      </nav>

      <div className="container py-12 max-w-3xl">
        <div className="flex items-center gap-3 mb-8">
          <Newspaper className="h-7 w-7 text-primary" />
          <h1 className="text-3xl font-bold">{t("最新消息")}</h1>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : data && data.data?.length > 0 ? (
          <div className="space-y-4">
            {data.data.map((item: any) => (
              <Card
                key={item.id}
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setSelectedId(item.id)}
              >
                <CardContent className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        {item.isImportant && (
                          <AlertCircle className="h-4 w-4 text-destructive" />
                        )}
                        <h3 className="font-semibold">{item.title}</h3>
                      </div>
                      <p className="text-sm text-muted-foreground line-clamp-2">
                        {item.content?.replace(/<[^>]*>/g, "").slice(0, 120)}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleDateString("zh-TW")}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="text-center py-20">
            <Newspaper className="h-12 w-12 text-muted-foreground/30 mx-auto mb-4" />
            <p className="text-muted-foreground">暫無最新消息</p>
          </div>
        )}
      </div>
    </div>
  );
}
