import type { MallInvoiceIntentPayload } from "../../shared/mallV397Invoice";
import { centsToTwd, twdToCents, sumTwd } from "../../shared/mall";
import { record } from "./mallInvoiceSnapshot";
export interface MallAllowanceLine { sourceLineIndex: number; quantity: number; unitPrice: number; amount: number; description: string }
export interface MallAllowanceBody {
  AllowanceNumber: string; AllowanceDate: string; AllowanceType: 2; BuyerIdentifier: string; BuyerName: string;
  ProductItem: Array<{ OriginalInvoiceDate: number; OriginalInvoiceNumber: string; OriginalDescription: string; Quantity: number; UnitPrice: string; Amount: string; Tax: string; TaxType: 1 }>;
  TaxAmount: string; TotalAmount: string;
}
export function buildMallAllowanceBody(payload: MallInvoiceIntentPayload, number: string, invoiceDate: number, allowanceNumber: string, allowanceDate: string, lines: MallAllowanceLine[]): MallAllowanceBody {
  if (!/^[A-Z]{2}\d{8}$/.test(number) || !/^[A-Z0-9]{1,16}$/.test(allowanceNumber) || !/^\d{8}$/.test(allowanceDate) || !lines.length) throw new Error("FINANCE_REQUIRED: 折讓身份無效");
  const seen = new Set<number>();
  const gross = lines.map(line => {
    const original = payload.items[line.sourceLineIndex];
    if (!original || seen.has(line.sourceLineIndex) || !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > original.quantity || line.description !== original.description || twdToCents(String(line.unitPrice)) !== twdToCents(original.unitPrice) || BigInt(twdToCents(String(line.amount))) !== BigInt(line.quantity) * BigInt(twdToCents(original.unitPrice))) throw new Error("折讓必須對齊原發票逐項身份／數量／成交單價");
    seen.add(line.sourceLineIndex);
    return BigInt(twdToCents(String(line.amount)));
  });
  const total = gross.reduce((a, b) => a + b, BigInt(0));
  if (total <= BigInt(0) || total > BigInt(twdToCents(payload.totalAmount))) throw new Error("折讓金額超過原票");
  const totalTax = payload.buyerIdentifier === "0000000000" ? BigInt(0) : total - ((total * BigInt(100) + BigInt(5250)) / BigInt(10500)) * BigInt(100);
  let allocated = BigInt(0);
  const ProductItem = lines.map((line, index) => {
    const tax = index === lines.length - 1 ? totalTax - allocated : (totalTax * gross[index]) / total;
    allocated += tax;
    const net = gross[index] - tax;
    // Seven decimal places allowed; reject quantities that cannot represent exact net unit price.
    const scaled = net * BigInt(100000);
    if (scaled % BigInt(line.quantity) !== BigInt(0)) throw new Error("FINANCE_REQUIRED: 折讓未稅單價無法精確到7位小數");
    const unit = scaled / BigInt(line.quantity);
    const UnitPrice = `${unit / BigInt(10000000)}.${String(unit % BigInt(10000000)).padStart(7, "0")}`;
    return { OriginalInvoiceDate: invoiceDate, OriginalInvoiceNumber: number, OriginalDescription: payload.items[line.sourceLineIndex].description, Quantity: line.quantity, UnitPrice, Amount: centsToTwd(Number(net)), Tax: centsToTwd(Number(tax)), TaxType: 1 as const };
  });
  return { AllowanceNumber: allowanceNumber, AllowanceDate: allowanceDate, AllowanceType: 2, BuyerIdentifier: payload.buyerIdentifier, BuyerName: payload.buyerName, ProductItem, TaxAmount: centsToTwd(Number(totalTax)), TotalAmount: centsToTwd(Number(total - totalTax)) };
}
export function queryMallAllowance(result: unknown, body: MallAllowanceBody): boolean {
  const outer = record(result); const data = record(outer?.data);
  if (outer?.code !== 0 || !data || data.invoice_number !== body.ProductItem[0].OriginalInvoiceNumber || data.buyer_identifier !== body.BuyerIdentifier || data.buyer_name !== body.BuyerName || !Array.isArray(data.allowance)) return false;
  return data.allowance.some(value => { const row = record(value); return !!row && row.allowance_number === body.AllowanceNumber && String(row.allowance_date) === body.AllowanceDate && ["D0401", "B0401"].includes(String(row.invoice_type)) && row.invoice_status === 99 && sumTwd([String(row.total_amount), String(row.tax_amount)]) === sumTwd([body.TotalAmount, body.TaxAmount]); });
}
