import type { MallOrder } from "../../drizzle/schema";
import type { Tx } from "./mallCore";
import { mallDeductionBasisTx } from "./mallDeductions";
import {
  buildMallInvoiceSnapshot,
  type InvoiceItem,
  type InvoicePayment,
  type InvoiceGroup,
  type InvoiceQuote,
} from "./mallInvoiceSnapshot";
import { decimalToCashCents, centsToCashDecimal } from "./cashWalletMath";
/** New preparation only. Never rewrite a historical frozen payload or issued invoice. */
export async function mallInvoiceFundingTx(
  tx: Tx,
  order: MallOrder,
  pay: InvoicePayment[]
) {
  const { readMallCheckoutIntentTx } = await import("./mallCheckoutPayment");
  const basePayment = pay.find(p => p.purpose === "BASE");
  const online = basePayment
    ? await readMallCheckoutIntentTx(tx, order, basePayment as any)
    : null;
  if (online && online.state !== "PAID")
    throw new Error("MALL_ORIGINAL_PAYMENT_NOT_VERIFIED");
  const normalized = online
    ? pay.map(p =>
        p.id === online.paymentId
          ? { ...p, amount: centsToCashDecimal(BigInt(online.baseNetCents)) }
          : p
      )
    : pay;
  const basis = await mallDeductionBasisTx(tx, order);
  if (!basis) return { basis: null, validationPayments: normalized, online };
  const r = basis.result,
    base = normalized.find(p => p.purpose === "BASE");
  if (
    !base ||
    base.id !== r.paymentId ||
    decimalToCashCents(base.amount).toString() !== r.bankDueCents
  )
    throw new Error("MALL_INVOICE_FUNDING_MISMATCH");
  return {
    basis: r,
    validationPayments: normalized.map(p =>
      p.id === r.paymentId ? { ...p, amount: order.amount } : p
    ),
    online,
  };
}
export async function buildMallPaidInvoiceTx(
  tx: Tx,
  order: MallOrder,
  items: InvoiceItem[],
  pay: InvoicePayment[],
  groups: InvoiceGroup[],
  quotes: InvoiceQuote[],
  merchantIdentity: string
) {
  const funding = await mallInvoiceFundingTx(tx, order, pay);
  const payload = buildMallInvoiceSnapshot(
    order,
    items,
    funding.validationPayments,
    groups,
    quotes,
    merchantIdentity
  );
  const fee = BigInt(funding.online?.handlingFeeCents ?? "0");
  function newInvoice(p: typeof payload) {
    const goods = p.items.filter(i => i.sourceItemId !== null),
      other = p.items.filter(i => i.sourceItemId === null);
    const amount = centsToCashDecimal(
      goods.reduce((n, i) => n + decimalToCashCents(i.amount), fee)
    );
    const total = decimalToCashCents(p.totalAmount) + fee;
    const sales =
      p.buyerIdentifier === "0000000000"
        ? total
        : ((total * 100n + 5250n) / 10500n) * 100n;
    return {
      ...p,
      items: [
        ...(decimalToCashCents(amount) > 0n
          ? [
              {
                sourceItemId: null,
                sourceGroupId: null,
                description: "商品一批",
                quantity: 1,
                unitPrice: amount,
                amount,
              },
            ]
          : []),
        ...other,
      ],
      totalAmount: centsToCashDecimal(total),
      salesAmount: centsToCashDecimal(sales),
      taxAmount: centsToCashDecimal(total - sales),
    };
  }
  if (!funding.basis) return newInvoice(payload);
  const r = funding.basis;
  const discount =
      BigInt(r.coinDiscountCents) + BigInt(r.couponDiscountCents ?? "0") +
      (r.invoiceBasisVersion === 2 ? BigInt(r.cashCents) : 0n),
    gross = BigInt(r.grossCents);
  const baseLines = payload.items.filter(i => i.sourceItemId !== null);
  let assigned = 0n;
  const discounts = baseLines.map((line, index) => {
    const numerator = decimalToCashCents(line.amount) * discount;
    const value = numerator / gross;
    assigned += value;
    return { index, value, residue: numerator % gross };
  });
  const ranked = [...discounts].sort((a, b) =>
    a.residue === b.residue ? a.index - b.index : a.residue > b.residue ? -1 : 1
  );
  for (let left = discount - assigned, i = 0; left > 0n; left--, i++)
    ranked[i].value++;
  payload.items = payload.items
    .map(line => {
      if (line.sourceItemId === null) return line;
      const index = baseLines.indexOf(line),
        d = discounts[index].value,
        amount = centsToCashDecimal(decimalToCashCents(line.amount) - d);
      return { ...line, quantity: 1, unitPrice: amount, amount };
    })
    .filter(line => decimalToCashCents(line.amount) > 0n);
  const total = payload.items.reduce(
    (n, i) => n + decimalToCashCents(i.amount),
    0n
  );
  const bankPaid = pay.reduce((n, p) => n + decimalToCashCents(p.amount), 0n);
  const expected =
    bankPaid - fee + (r.invoiceBasisVersion === 2 ? 0n : BigInt(r.cashCents));
  const basisTotal =
    BigInt(r.invoiceBasisCents) +
    pay
      .filter(p => p.purpose !== "BASE")
      .reduce((n, p) => n + decimalToCashCents(p.amount), 0n);
  if (total !== expected || total !== basisTotal)
    throw new Error("MALL_INVOICE_ACTUAL_PAID_MISMATCH");
  const sales =
    payload.buyerIdentifier === "0000000000"
      ? total
      : ((total * 100n + 5250n) / 10500n) * 100n;
  return newInvoice({
    ...payload,
    totalAmount: centsToCashDecimal(total),
    salesAmount: centsToCashDecimal(sales),
    taxAmount: centsToCashDecimal(total - sales),
  });
}
