import crypto from "node:crypto";
import { Router } from "express";
import { verifyAppPaymentHandoff } from "./services/appPaymentHandoff";

export const appPaymentHandoffRouter = Router();

const escapeHtml = (value: string) => value.replace(/[&<>'"]/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
})[character] ?? character);

appPaymentHandoffRouter.get("/api/app-payment-handoff/:token", (req, res) => {
  try {
    const handoff = verifyAppPaymentHandoff(req.params.token);
    const nonce = crypto.randomBytes(16).toString("base64");
    const inputs = Object.entries(handoff.fields)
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
