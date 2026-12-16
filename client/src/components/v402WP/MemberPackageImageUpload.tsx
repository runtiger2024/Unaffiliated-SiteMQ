import { UiText } from "@/components/UiText";
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { resolveAuthApiUrl } from "@/lib/managementAuth";
import { Button } from "@/components/ui/button";

const imageUrl = (value: unknown): value is string => {
  try { const u = new URL(String(value)); return typeof value === "string" && ["https:", "http:"].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
};
/** Member evidence only: same authenticated /api/upload + file field. No admin API,
 * token refresh, mutation retry or automatic navigation on a failed upload. */
export function MemberPackageImageUpload({ value, onChange, isCurrent, disabled = false, onBusyChange }: {
  value: string[]; onChange: (urls: string[]) => void; isCurrent: () => boolean;
  disabled?: boolean; onBusyChange: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const alive = useRef(true), lock = useRef(false), input = useRef<HTMLInputElement>(null);
  const latest = useRef({ value, onChange, isCurrent, disabled, onBusyChange });
  latest.current = { value, onChange, isCurrent, disabled, onBusyChange };
  const abort = useRef<AbortController | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; abort.current?.abort(); }; }, []);
  const current = () => alive.current && latest.current.isCurrent();
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (lock.current || latest.current.disabled || !current() || !files.length) return;
    e.target.value = "";
    if (latest.current.value.length + files.length > 5) { setError("商品照片最多 5 張。"); return; }
    if (files.some(f => f.size <= 0 || f.size > 10 * 1024 * 1024 || !/^image\/(jpeg|png|gif|webp|heic|heif)$/i.test(f.type))) {
      setError("請選擇 JPG、PNG、GIF、WebP 或 HEIC，單檔須為 10 MB 以內。"); return;
    }
    lock.current = true; setBusy(true); setError(""); latest.current.onBusyChange(true);
    const controller = new AbortController(); abort.current = controller;
    try {
      const url = resolveAuthApiUrl(window.location, import.meta.env.VITE_APP_API_URL, Capacitor.isNativePlatform()).replace(/\/trpc$/, "/upload");
      for (const file of files) {
        if (!current()) return;
        const form = new FormData(); form.append("file", file);
        const response = await fetch(url, { method: "POST", body: form, credentials: "include", signal: controller.signal });
        if (!current()) return;
        if (response.status === 401) { setError("照片上傳的登入狀態無法確認。請保留文字草稿後重新登入；此照片未加入，不會自動重傳。"); return; }
        if (!response.ok) { setError("照片上傳未完成；已加入的照片仍保留，請勿將上傳當作補件成功。"); return; }
        const result = await response.json();
        if (!current()) return;
        if (!imageUrl(result?.url) || typeof result?.key !== "string" || !result.key) { setError("照片上傳結果無法確認，未加入照片，不會自動重傳。"); return; }
        const next = [...latest.current.value, result.url];
        latest.current = { ...latest.current, value: next };
        latest.current.onChange(next);
      }
    } catch { if (current()) setError("照片上傳結果無法確認，未完成的照片不會自動重傳。"); }
    finally { lock.current = false; abort.current = null; if (current()) { setBusy(false); latest.current.onBusyChange(false); } }
  };
  return <section aria-label="補件商品照片" className="space-y-2">
    <p>商品照片（{value.length}<UiText id="copy.3fa24085da3e30c65eff" fallback={"/5）；照片加入畫面不等於補件已送出。"} /></p>
    <div className="flex gap-2 flex-wrap">{value.map((url, index) => <div key={`${url}:${index}`}><img src={url} alt={`補件商品照片 ${index + 1}`} className="h-20 w-20 object-cover"/><Button type="button" variant="outline" disabled={disabled || busy} aria-label={`移除補件照片 ${index + 1}`} onClick={() => { if (current() && !lock.current && !latest.current.disabled) onChange(value.filter((_, i) => i !== index)); }}>移除</Button></div>)}</div>
    <input ref={input} aria-label="選擇補件照片檔案" type="file" accept="image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif" multiple disabled={disabled || busy || value.length >= 5} onChange={upload} className="hidden"/>
    <Button type="button" variant="outline" disabled={disabled || busy || value.length >= 5} onClick={() => { if (current() && !lock.current) input.current?.click(); }}>{busy ? "上傳中…" : "選擇補件照片"}</Button>
    {error && <p role="alert">{error}</p>}
  </section>;
}
