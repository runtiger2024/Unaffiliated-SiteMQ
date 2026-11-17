import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { PackagePhotoCandidate } from "@/lib/packagePhotoDisplay";

/** One actual file at a time; thumbnails are never guessed to be paired originals. */
export function ImageLightbox({ candidate, children }: { candidate: PackagePhotoCandidate; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const description = candidate.kind === "thumbnail"
    ? "這張是入庫縮圖，畫質以現有照片為準。"
    : "顯示已提供的照片完整畫面，不裁切；可按 Escape、關閉照片或點背景返回包裹。";
  return <Dialog open={open} onOpenChange={next => { setOpen(next); if (next) { setStatus("loading"); setAttempt(0); } }}>
    <DialogTrigger asChild>
      <button type="button" className="block w-full rounded-lg cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" aria-label={`放大${candidate.caption}`} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>{children}</button>
    </DialogTrigger>
    {open && <DialogContent showCloseButton={false} className="w-[calc(100vw-2rem)] max-w-5xl sm:max-w-5xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-background text-foreground" onClick={event => event.stopPropagation()} onEscapeKeyDown={event => event.stopPropagation()}>
      <div className="flex items-center justify-between gap-4">
        <DialogTitle>{candidate.caption}</DialogTitle>
        <DialogClose asChild><button type="button" className="shrink-0 min-h-11 rounded-md border px-4 focus-visible:ring-2 focus-visible:ring-primary" aria-label="關閉照片返回包裹">關閉照片</button></DialogClose>
      </div>
      <DialogDescription>{description}</DialogDescription>
      <div className="relative flex h-[60dvh] min-h-40 items-center justify-center rounded-lg bg-black/5" aria-busy={status === "loading"}>
        {status === "loading" && <div role="status" className="absolute inset-0 flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />照片載入中…</div>}
        {status === "error" ? <div role="alert" className="space-y-3 p-4 text-center"><p>照片暫時無法載入，您仍可返回查看包裹文字資料。</p><button type="button" className="min-h-11 rounded-md border px-4 focus-visible:ring-2 focus-visible:ring-primary" onClick={() => { setStatus("loading"); setAttempt(previous => previous + 1); }}>重新載入照片</button></div>
          : <img key={`${candidate.uri}-${attempt}`} src={candidate.uri} alt={candidate.caption} className={`h-full w-full object-contain ${status === "loading" ? "opacity-0" : ""}`} onLoad={() => setStatus("loaded")} onError={() => setStatus("error")} />}
      </div>
    </DialogContent>}
  </Dialog>;
}
