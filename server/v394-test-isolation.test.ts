import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
const code = ts.transpileModule(readFileSync(new URL("./testIsolation.ts", import.meta.url), "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
function run(env: Record<string, string> = {}) {
  const network = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("local"));
  const context = { process: { env: { ...env } }, URL, Request, fetch: network, globalThis: null as unknown };
  context.globalThis = context;
  runInNewContext(code, context);
  return { context, network };
}
describe("V394 全域測試隔離", () => {
  it("移除通用DB與PG設定，未opt-in也移除專用鍵", () => {
    const { context } = run({ DATABASE_URL: "must-never-be-used", PGHOST: "not-local", PGPASSWORD: "fixture", V394_TEST_DATABASE_URL: "fixture" });
    expect(context.process.env).toEqual({});
  });
  it("外部HTTP被阻斷且原fetch未呼叫", async () => {
    const { context, network } = run();
    await expect(context.fetch("https://external.example.test")).rejects.toThrow("VITEST_EXTERNAL_HTTP_FORBIDDEN");
    expect(network).not.toHaveBeenCalled();
  });
  it("localhost HTTP測試可用，不視為外部服務", async () => {
    const { context, network } = run();
    await context.fetch("http://127.0.0.1:9999/api/test");
    expect(network).toHaveBeenCalledTimes(1);
  });
  it("只有合法明確本機QA可保留專用連線", () => {
    const { context } = run({ V394_MALL_POSTGRES_QA: "1", V394_TEST_DATABASE_URL: "postgresql://fixture:fixture@127.0.0.1:5432/v394_qa", DATABASE_URL: "unused" });
    expect(context.process.env.DATABASE_URL).toBeUndefined();
    expect(context.process.env.V394_TEST_DATABASE_URL).toContain("127.0.0.1");
  });
  it("即使opt-in也拒絕其他主機或資料庫", () => {
    expect(() => run({ V394_MALL_POSTGRES_QA: "1", V394_TEST_DATABASE_URL: "postgresql://fixture:fixture@other.example.test:5432/v394_qa" })).toThrow("dedicated local QA target");
    expect(() => run({ V394_MALL_POSTGRES_QA: "1" })).toThrow("requires a dedicated");
  });
});
