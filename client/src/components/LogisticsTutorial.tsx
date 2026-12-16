import { UiText } from "@/components/UiText";
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { useWHRead } from "@/lib/v402WH/useWHRead";
import { isSafeTutorialUrl, logisticsTutorialSchema, type LogisticsTutorial as Tutorial } from "@shared/logisticsTutorial";

function TutorialImage({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="status"><UiText id="copy.765413abaca7cfb628b3" fallback={"教學圖片暫時無法顯示，請參考文字說明。"} /></p>;
  return <img src={url} alt={title} loading="lazy" className="max-h-96 max-w-full rounded-lg object-contain" onError={() => setFailed(true)} />;
}
export function LogisticsTutorialView({ tutorial, step }: { tutorial: Tutorial; step?: number }) {
  const sections = tutorial.sections.filter(s => step === undefined || s.step === step);
  return <article className="space-y-3" aria-label="物流教學內容">
    <h2 className="text-xl font-bold">{tutorial.title}</h2><p className="whitespace-pre-wrap">{tutorial.description}</p>
    {sections.length ? sections.map((s, index) => <section key={s.id} className="space-y-2 rounded-lg border p-3">
      <h3 className="font-bold">{index + 1}. {s.title}</h3><p className="whitespace-pre-wrap">{s.description}</p>
      {s.imageUrl && isSafeTutorialUrl(s.imageUrl) && <TutorialImage key={s.imageUrl} url={s.imageUrl} title={s.title} />}
      {s.linkUrl && isSafeTutorialUrl(s.linkUrl) && <a href={s.linkUrl} target="_blank" rel="noopener noreferrer" className="text-primary underline">查看教學連結：{s.title}</a>}
    </section>) : <p><UiText id="copy.e01303936635088e69b5" fallback={"此步驟目前沒有補充教學內容。"} /></p>}
  </article>;
}
export function LogisticsTutorialContent({ step }: { step?: number }) {
  const utils = trpc.useUtils();
  const read = useWHRead("public.logisticsTutorial", async () => logisticsTutorialSchema.parse(await utils.client.public.logisticsTutorial.query()));
  return <section className="space-y-3" aria-label="物流教學說明">
    {read.value && <LogisticsTutorialView tutorial={read.value} step={step} />}
    {read.pending && <p role="status">正在讀取物流教學…</p>}
    {read.failureKind && <div role="status"><p><UiText id="copy.00154e43d3bb1c199104" fallback={"物流教學內容暫時無法讀取；已讀取內容如有顯示可能尚未更新。其他服務仍可使用。"} /></p><Button variant="outline" onClick={() => void read.reload()}>重新讀取物流教學</Button></div>}
  </section>;
}
