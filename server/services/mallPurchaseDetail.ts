import { eq, asc } from "drizzle-orm";
import { users, mallOrderItems, mallPayments, mallFulfillmentGroups, mallExtraChargeQuotes } from "../../drizzle/schema";
import { getUserPermissions } from "../db";
import { database, orderLock, fail } from "./mallCore";
import { mallDeductionBasisTx } from "./mallDeductions";
import { readMallCheckoutIntentTx } from "./mallCheckoutPayment";
import { decimalToCashCents } from "./cashWalletMath";

/** Display only; never rewrites invoice payload, order prices or ledger cents. */
export function purchaseMoney(value: string) {
  const n = BigInt(value);
  return `NT$${String(n / BigInt(100)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${n % BigInt(100) ? ` 元 ${n % BigInt(100)} 分` : ""}`;
}
export async function mallPurchaseDetail(actor: number, orderId: number, management = false) {
  const db = await database();
  return db.transaction(async tx => {
    const order = await orderLock(tx, orderId, management ? undefined : actor);
    const [user] = await tx.select().from(users).where(eq(users.id, actor)).for("share");
    if (!user?.isActive) fail("請先登入有效帳戶", "FORBIDDEN");
    if (management && user.role !== "admin") {
      const grants = await getUserPermissions(actor);
      if (!grants.some(p => p === "super_admin" || p === "mall_orders")) fail("需要商城訂單管理權限", "FORBIDDEN");
    }
    const lines = await tx.select().from(mallOrderItems).where(eq(mallOrderItems.orderId,order.id)).orderBy(asc(mallOrderItems.id));
    const groups = await tx.select().from(mallFulfillmentGroups).where(eq(mallFulfillmentGroups.orderId,order.id)).orderBy(asc(mallFulfillmentGroups.id));
    const payments = await tx.select().from(mallPayments).where(eq(mallPayments.orderId,order.id)).orderBy(asc(mallPayments.id));
    const extraQuotes = await tx.select().from(mallExtraChargeQuotes).where(eq(mallExtraChargeQuotes.orderId,order.id)).orderBy(asc(mallExtraChargeQuotes.id));
    const funding = await mallDeductionBasisTx(tx,order,true);
    const paid = payments.filter(p => ["APPROVED","REFUNDED"].includes(p.status));
    const totalPaidCents = paid.reduce((n,p)=>n+decimalToCashCents(p.amount),BigInt(0)).toString();
    const refundedCents = paid.filter(p=>p.status === "REFUNDED").reduce((n,p)=>n+decimalToCashCents(p.amount),BigInt(0)).toString();
    const financial = { goodsCents: decimalToCashCents(order.amount).toString(), cashCents: funding?.result.cashCents ?? "0", coins: funding?.result.coins ?? "0", coinDiscountCents: funding?.result.coinDiscountCents ?? "0", couponDiscountCents: funding?.result.couponDiscountCents ?? "0", originalNetDueCents: funding?.result.bankDueCents ?? decimalToCashCents(order.amount).toString(), handlingFeeCents: "0", totalPaidCents, refundedCents };
    const paymentLines: string[] = [];
    for (const p of payments) {
      const online = await readMallCheckoutIntentTx(tx,order,p);
      if (online) financial.handlingFeeCents = (BigInt(financial.handlingFeeCents)+BigInt(online.handlingFeeCents)).toString();
      paymentLines.push(`付款 #${p.id}｜${p.purpose === "BASE" ? "商品原款" : "配送附加費"}｜${p.status}｜${purchaseMoney(decimalToCashCents(p.amount).toString())}${online ? `｜原渠道 ${online.gateway}｜商家 ${online.merchantId}｜MerchantTradeNo ${online.merchantTradeNo}｜TradeNo ${online.tradeNo ?? "尚未確認"}｜手續費 ${purchaseMoney(online.handlingFeeCents)}` : ""}`);
    }
    const text = ["小跑豬商城購買明細（私人對帳附件，非發票）",`訂單：${order.orderNo} #${order.id}`,`成立時間：${order.createdAt.toISOString()}`,`訂單狀態：${order.status}／${order.paymentStatus}`,"來源：原訂單商品、配送與付款／折抵快照；不是目前商品頁價格。","",...lines.map(i=>{const snap=i.snapshot;return [`商品 #${i.id}：${snap.productName}`,`規格：${[snap.color,snap.size,snap.style].filter(Boolean).join("／") || "未提供"}｜SKU ${snap.skuCode ?? "未提供"}`,`數量 ${i.quantity}｜單價 ${purchaseMoney(decimalToCashCents(i.unitPrice).toString())}｜品項小計 ${purchaseMoney(decimalToCashCents(i.lineTotal).toString())}`,`配送：${i.deliveryMode === "WAREHOUSE" ? "送集運倉（商品及工廠到倉運費已含，台灣集運另計）" : "包郵到台（原商品配送價已含；偏遠／上樓／組裝另議）"}｜原倉 ${snap.warehouse?.name ?? "歷史未提供"}`,snap.grossUnitPrice ? `折抵前原單價 ${purchaseMoney(decimalToCashCents(snap.grossUnitPrice).toString())}` : "",snap.shoppingCreditMoneyCents ? `原活動購物金折抵 ${purchaseMoney(String(snap.shoppingCreditMoneyCents))}` : "",snap.campaign ? "活動商品沿原活動條款及退貨限制，不以明細放寬。" : ""].filter(Boolean).join("\n");}),"",...groups.flatMap(g=>[`配送批次 #${g.id}｜${g.extraChargeStatus}｜倉 ${g.warehouseSnapshot?.name ?? "歷史未提供"}`, g.recipientSnapshot ? `原收件人：${g.recipientSnapshot.name}｜${g.recipientSnapshot.phone}｜${g.recipientSnapshot.address}` : "送至原指定倉；後續集運／物流理貨費另按原流程。"]),"",...extraQuotes.map(q=>`配送附加費報價 #${q.id}／批次 #${q.groupId}／版本 ${q.revision}｜${q.status}｜${q.description}｜${purchaseMoney(decimalToCashCents(q.amount).toString())}`),"",`商品與原配送價合計：${purchaseMoney(financial.goodsCents)}`,`本次錢包折抵：${purchaseMoney(financial.cashCents)}`,`本次小豬幣：${financial.coins} 枚／折抵 ${purchaseMoney(financial.coinDiscountCents)}`,`本次抵用券：${purchaseMoney(financial.couponDiscountCents)}（每單一張，不找零）`,`折抵後原應付：${purchaseMoney(financial.originalNetDueCents)}`,`金流手續費：${purchaseMoney(financial.handlingFeeCents)}`,`已核准原含費實付（含另計配送補款）：${purchaseMoney(financial.totalPaidCents)}`,`其中已退款：${purchaseMoney(financial.refundedCents)}`,"注意：待核款不列入實付；全額折抵不建立外部零元收款。",...paymentLines,"",`發票：${order.invoiceStatus}｜${order.invoiceNumber ?? "尚無號碼"}`,"新商城發票仍為「商品一批」；本附件補充原規格明細，不重開或改寫歷史發票。","附件含私人購買／收件資料，請確認收件對象後再分享。"].join("\n");
    return {version:1 as const,orderId:order.id,orderNo:order.orderNo,fileName:`mall-${order.id}-purchase-detail.txt`,mimeType:"text/plain" as const,text,financial};
  });
}
