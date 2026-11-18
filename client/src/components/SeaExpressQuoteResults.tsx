import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RemoteDeliveryNotice } from "@/components/RemoteDeliveryControls";
import { CheckCircle2, Download, Loader2, ClipboardCopy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { REMOTE_DELIVERY_DISCLAIMER } from "@shared/remoteDeliveryConfig";
import { formatQuoteTotal, seaExpressResultLines, seaExpressPackedUnitLines, type SeaExpressQuoteResult, type CalculatorOutputs } from "@/lib/seaExpressQuoteUi";
import { seaFreightComparison } from "@/lib/seaRateDisplay";
import { FeeSummary, FeeDocumentMeta, estimateFeeDocument, estimateFeeSummary, feeDocumentLines } from "@/lib/v402WS/components";
import type { CustomerFeeDocumentMeta } from "@shared/customerFeeDocument";
import type { CustomerFeeSummary } from "@shared/customerFeeSummary";
import { BRAND_PALETTE as brand } from "@shared/brandVisuals";
import { moneyText } from "@/lib/v402WS/state";

export function SeaExpressQuoteResults({ result, rules, quoteId, isQuoteCurrent, feeDocument, customerFeeSummary }: {
  feeDocument?: CustomerFeeDocumentMeta; customerFeeSummary?: CustomerFeeSummary; result: SeaExpressQuoteResult; rules: CalculatorOutputs["calculateSea"]["rulesApplied"]; quoteId?: number; isQuoteCurrent: () => boolean;
}) {
  const lock = useRef(false);
  const meta = feeDocument ?? estimateFeeDocument(quoteId ?? 0, null);
  const summary = customerFeeSummary ?? estimateFeeSummary(result);
  const [exporting, setExporting] = useState(false);
  const lines = seaExpressResultLines(result).filter(line => !line.startsWith("基本運費加總") && !line.startsWith("預估總運費"));
  const summaryLines = lines.filter(line => line === lines[0] || line === lines[1] || line.startsWith("終包實重門檻"));
  const sharedFeeLines = () => [...summary.rows.map(row => `${row.label}${row.includedInTotal ? "" : "（未含）"}：${moneyText(row.amount)}`), `預估合計：${moneyText(summary.total)}`, summary.notice];
  const exportPdf = async () => {
    if (!isQuoteCurrent() || lock.current) return;
    lock.current = true; setExporting(true);
    try {
      const { generateQuotePdf } = await import("@/lib/generateQuotePdf");
      if (!isQuoteCurrent()) return;
      await generateQuotePdf({ result, rules, quoteId, feeDocument: meta, customerFeeSummary: summary, isCurrent: isQuoteCurrent });
      if (isQuoteCurrent()) toast.success("海快預估 PDF 已下載，正式費用須客服覆核。");
    } catch {
      if (isQuoteCurrent()) toast.error("PDF 產生失敗，請稍後再試");
    } finally { lock.current = false; if (isQuoteCurrent()) setExporting(false); }
  };
  const copy = async () => {
    if (!isQuoteCurrent()) return;
    try {
      await navigator.clipboard.writeText([`小跑豬海快預估報價 #${quoteId ?? "-"}`, ...feeDocumentLines(meta, new Date()), ...lines, ...sharedFeeLines(), REMOTE_DELIVERY_DISCLAIMER].join("\n"));
      if (isQuoteCurrent()) toast.success("海快預估明細已複製");
    } catch { if (isQuoteCurrent()) toast.error("複製失敗，請稍後再試"); }
  };
  const shareLine = () => {
    if (!isQuoteCurrent()) return;
    const text = [`小跑豬海快預估報價 #${quoteId ?? "-"}`, ...feeDocumentLines(meta, new Date()), ...lines, ...sharedFeeLines(), REMOTE_DELIVERY_DISCLAIMER].join("\n");
    const opened = window.open(`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(window.location.origin)}&text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    if (!opened && isQuoteCurrent()) toast.info("如分享視窗未開啟，請使用複製明細後自行貼上 LINE。");
  };
  return <div className="space-y-4">
    <h3 className="flex items-center gap-2 text-lg font-bold"><CheckCircle2 className="h-5 w-5 text-green-500" />海快包裹預估結果</h3>
    <RemoteDeliveryNotice />
    {result.allItemsData.map((unit, index) => <Card key={unit.packedUnitId} className="overflow-hidden border-primary/15 shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-primary/10 bg-primary/5 px-4 py-3 text-sm font-semibold"><span>{unit.name}</span><span className="text-xs text-primary">{unit.chargeableBasis === "volumetric_weight" ? "採材積重" : "採整包實重"}</span></div>
      <CardContent className="space-y-3 p-4">
        <div aria-label="同公斤單價的兩項參考費" className="grid gap-2 sm:grid-cols-2">{seaFreightComparison(unit).lines.slice(0, 2).map((line, i) => <p key={line} className="rounded-xl p-3 text-sm leading-6" style={{ background: (unit.chargeableBasis === "actual_weight" ? i === 0 : i === 1) ? brand.cream : brand.blueTint, color: brand.ink }}>{line}</p>)}</div>
        <p className="rounded-xl p-3 text-sm font-semibold leading-6" style={{ background: brand.creamSoft, color: brand.blue }}>{seaFreightComparison(unit).lines[2]}</p>
        {seaExpressPackedUnitLines(unit, index).filter(line => !line.startsWith("整包實重參考費") && !line.startsWith("材積重參考費") && !line.startsWith("採用")).map((line, i) => <p key={i} className={line.startsWith("本包提醒") ? "rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800" : "text-sm leading-6"}>{line}</p>)}
      </CardContent>
    </Card>)}
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-background"><CardContent className="space-y-3 p-5">
      {(result.allItemsData.length > 0 ? summaryLines : lines).map((line, index) => <p key={index} className={line.startsWith("本包提醒") || line.includes("尚缺") ? "rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800" : "text-sm leading-6"}>{line}</p>)}
      <p className="text-sm leading-6">{`整筆低消 ${formatQuoteTotal(result.minimumCharge, true)}${result.finalTotal == null ? "（待最後打包量測／客服覆核）" : result.applyMinimum ? "（已套用）" : "（未觸發）"}`}</p>
      <FeeSummary summary={summary} /><FeeDocumentMeta meta={meta} />
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={exportPdf} disabled={exporting} className="gap-2">{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}匯出海快預估 PDF</Button><Button variant="outline" onClick={copy} className="gap-2"><ClipboardCopy className="h-4 w-4" />複製／分享明細</Button><Button variant="outline" onClick={shareLine} className="gap-2"><ExternalLink className="h-4 w-4" />LINE 分享</Button></div>
    </CardContent></Card>
  </div>;
}
