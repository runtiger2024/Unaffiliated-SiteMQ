import crypto from "node:crypto";
import { Router } from "express";
import { verifyAppPaymentHandoff, verifyAppPaymentHandoffOwner } from "./services/appPaymentHandoff";
import { prepareNewebpayHandoff } from "./services/newebpayHandoff";
import { assertOriginalPaymentHandoff } from "./services/appPaymentHandoffFence";

export const appPaymentHandoffRouter = Router();

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
})[character] ?? character);

appPaymentHandoffRouter.get("/api/app-payment-handoff/:token", async (req, res) => {
  try {
    if (req.method !== "GET") {
      return res.set("Allow", "GET").set("Cache-Control", "no-store, private").status(405).end();
    }
    const handoff = verifyAppPaymentHandoff(req.params.token);
    await assertOriginalPaymentHandoff(handoff, verifyAppPaymentHandoffOwner(req.params.token));
    const fields = handoff.gateway === "newebpay"
      ? await prepareNewebpayHandoff(handoff.actionUrl, handoff.fields)
      : handoff.fields;
    // Configuration reads must not extend an already expired handoff token.
    // Recheck AFTER the asynchronous prepare: cancellation may have acquired the
    // original shipment mutex while merchant settings were being read.
    await assertOriginalPaymentHandoff(handoff, verifyAppPaymentHandoffOwner(req.params.token));
    verifyAppPaymentHandoff(req.params.token);
    const nonce = crypto.randomBytes(16).toString("base64");
    const inputs = Object.entries(fields)
      .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
      .join("");
    res.set({
      "Cache-Control": "no-store, private",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": `default-src 'none'; form-action ${handoff.actionUrl}; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
    });
    return res.type("html").send(`<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>正在前往安全付款頁</title></head><body><p>正在前往安全付款頁，請勿關閉此視窗。</p><form id="payment-form" method="post" action="${escapeHtml(handoff.actionUrl)}">${inputs}</form><script nonce="${nonce}">document.getElementById('payment-form').submit();</script></body></html>`);
  } catch (error: any) {
    res.set({ "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'" });
    return res.status(400).type("html").send("<!doctype html><html lang=\"zh-Hant\"><head><meta charset=\"utf-8\"><title>付款連結無效</title></head><body><p>付款連結已失效或無效，請返回小跑豬 App 查詢原付款結果，請勿重複送出付款。</p></body></html>");
  }
});
