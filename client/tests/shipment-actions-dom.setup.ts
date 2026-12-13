import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
// Existing offline QA dependency only; no install, browser, provider or database IO.
const {
  JSDOM,
} = require("/home/ubuntu/reports/pkg-fix-20261130/tests/admin-claim-ui-01/dom-tools/node_modules/jsdom");
const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://run-piggy.com/dashboard/shipments",
  pretendToBeVisual: true,
});
for (const key of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLTextAreaElement",
  "Node",
  "Event",
  "MouseEvent",
  "MutationObserver",
  "getComputedStyle",
  "localStorage",
  "sessionStorage",
] as const) {
  Object.defineProperty(globalThis, key, {
    configurable: true,
    value: dom.window[key],
  });
}
Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", {
  configurable: true,
  value: true,
});
