export function AdminContentPreview({ title, content }: { title: string; content: string }) {
  const document = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><style>body{font-family:system-ui,sans-serif;margin:16px;line-height:1.7;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}</style></head><body>${content}</body></html>`;
  return <section className="space-y-3 rounded-lg border p-4" aria-label="內容預覽">
    <h3 className="break-words font-semibold">{title || "內容預覽"}</h3>
    <iframe title="網頁內容預覽" sandbox="" referrerPolicy="no-referrer" srcDoc={document} className="h-96 w-full rounded border bg-white" />
    <p className="text-xs text-muted-foreground">預覽不載入外部圖片，圖片呈現以正式頁面為準。</p>
  </section>;
}
