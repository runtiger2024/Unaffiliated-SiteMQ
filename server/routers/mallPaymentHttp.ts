import { Router, urlencoded } from "express";
import { randomBytes } from "node:crypto";
import { mallCheckoutPayments } from "../services/mallCheckoutPayment";
import { verifyCallback, getEcpayConfig } from "../services/ecpay";
import { parseNewebpayCallback, getNewebpayConfig } from "../services/newebpay";
export const mallPaymentHttpRouter = Router();
const escape = (v: string) =>
  v.replace(
    /[&<>"']/g,
    c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!
  );
mallPaymentHttpRouter.use((_, res, next) => {
  res.set({
    "Cache-Control": "no-store, private",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  next();
});
mallPaymentHttpRouter.get(
  "/api/mall-payment-handoff/:token",
  async (req, res) => {
    try {
      const h = await mallCheckoutPayments.claimHandoff(req.params.token),
        nonce = randomBytes(16).toString("base64");
      res.set(
        "Content-Security-Policy",
        `default-src 'none'; form-action ${h.actionUrl}; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`
      );
      res.type("html").send(
        `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>商城安全付款</title><p>正在前往安全付款頁。此連結只可使用一次，返回後請查原付款。</p><form id="mall-pay" method="post" action="${escape(h.actionUrl)}">${Object.entries(
          h.fields
        )
          .map(
            ([k, v]) =>
              `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`
          )
          .join(
            ""
          )}</form><script nonce="${nonce}">document.getElementById('mall-pay').submit()</script></html>`
      );
    } catch {
      res.status(400).send("商城原付款連結失效，請回App查核原付款，勿重送。");
    }
  }
);
mallPaymentHttpRouter.post(
  "/api/mall-payments/ecpay/callback",
  urlencoded({ extended: false, limit: "64kb" }),
  async (req, res) => {
    try {
      const body = req.body;
      if (
        !body ||
        Object.values(body).some(v => typeof v !== "string") ||
        body.RtnCode !== "1" ||
        body.SimulatePaid === "1" ||
        !(await verifyCallback(body))
      )
        throw new Error("INVALID");
      const c = await getEcpayConfig(),
        i = await mallCheckoutPayments.findOriginal(
          "ecpay",
          body.MerchantTradeNo
        );
      if (body.MerchantID !== String(c.merchantId) || !/^\d+$/.test(body.TradeAmt)) throw new Error("INVALID");
      await mallCheckoutPayments.confirm(i, {
        outcome: "PAID",
        merchantId: String(c.merchantId),
        mode: c.isTestMode ? "test" : "production",
        key: body.MerchantTradeNo,
        amountCents: (BigInt(body.TradeAmt) * 100n).toString(),
        tradeNo: body.TradeNo,
      });
      res.type("text").send("1|OK");
    } catch {
      res.status(400).type("text").send("0|MALL_ORIGINAL_PAYMENT_REQUIRED");
    }
  }
);
mallPaymentHttpRouter.post(
  "/api/mall-payments/newebpay/callback",
  urlencoded({ extended: false, limit: "64kb" }),
  async (req, res) => {
    try {
      const body = req.body;
      if (!body || Object.values(body).some(v => typeof v !== "string"))
        throw new Error("INVALID");
      const r = await parseNewebpayCallback(body);
      if (!r.isValid || r.status !== "SUCCESS" || r.paymentType !== "CREDIT")
        throw new Error("INVALID");
      const c = await getNewebpayConfig(),
        i = await mallCheckoutPayments.findOriginal(
          "newebpay",
          r.merchantOrderNo
        );
      await mallCheckoutPayments.confirm(i, {
        outcome: "PAID",
        merchantId: c.merchantId,
        mode: c.mode,
        key: r.merchantOrderNo,
        amountCents: String(r.amt * 100),
        tradeNo: r.tradeNo,
      });
      res.type("text").send("SUCCESS");
    } catch {
      res.status(400).type("text").send("MALL_ORIGINAL_PAYMENT_REQUIRED");
    }
  }
);
mallPaymentHttpRouter.all("/api/mall-payments/result", (_, res) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; base-uri 'none'; frame-ancestors 'none'"
  );
  res
    .type("html")
    .send(
      '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>商城付款查核</title><p>請返回小跑豬App查核原付款。此頁不會核款，也不會再次付款。</p></html>'
    );
});
