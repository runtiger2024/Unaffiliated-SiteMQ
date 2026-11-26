import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

// The genuine public App now lives at ../app, not the retired piggy-mobile path.
// Keep both original cases and map all seven original assertions to the real call chain.
describe("V169 原生 LINE 解除綁定契約", () => {
  it("原生 App 僅呼叫既有登入保護的解除綁定 procedure", () => {
    const api = read("../app/src/lib/member/api.ts");
    const native = read("../app/src/lib/member/native.ts");
    const transport = read("../app/src/api/transport.ts");
    const router = read("server/routers/line.ts");
    // Original 1: the same procedure, through the real authenticated POST mutation.
    expect(api).toContain("unlinkLine: (o?: RequestOptions) => m<{ success: true }>('line.unlinkAccount', undefined, o)");
    expect(api).toContain("t.mutateTrpc<T>(path, input, { ...o, auth: true })");
    expect(native).toContain("export const memberApi = createMemberApi(transport)");
    expect(transport).toContain('mutateTrpc: <T>(path: string, input: unknown, options: RequestOptions = {}) => trpc<T>(path, input, "POST", options)');
    expect(transport).toContain('if (auth && !token) throw new AppApiError(401, "請先登入", "UNAUTHORIZED")');
    expect(transport).toContain('if (!read || options.retryRead === false || !auth || !(error instanceof AppApiError)');
    // Original 2 and 3 remain direct assertions, plus no caller-supplied account id.
    expect(router).toContain("unlinkAccount: protectedProcedure");
    expect(router).toContain("unlinkLineAccount(ctx.user.id)");
    const unlink = router.slice(router.indexOf("unlinkAccount: protectedProcedure"), router.indexOf("// 取得當前用戶的 LINE 綁定狀態"));
    expect(unlink).toContain(".mutation(async ({ ctx }) =>");
    expect(unlink).not.toMatch(/\.input\(|input\.|publicProcedure/);
  });

  it("會員中心需要先顯示通知影響、取得確認後才解除並重新載入 LINE 狀態", () => {
    const profile = read("../app/app/profile.tsx");
    const controller = read("../app/src/lib/member/line.ts");
    const unlink = profile.slice(profile.indexOf("function unbindLine()"), profile.indexOf("async function readLine()"));
    // Original 4: all four notification categories, scoped to membership-bound LINE delivery.
    expect(unlink).toContain("解除後，這個 LINE 帳號將不再收到透過會員綁定寄送的包裹入庫、集運、付款與物流狀態官方 LINE 通知");
    expect(unlink).toContain("完整進度請到通知中心查看");
    expect(unlink).not.toMatch(/不會收到.*站內通知|停止.*站內通知/);
    // Original 5: an explicit cancel/destructive confirmation before the mutation, not extra review.
    expect(unlink).toMatch(/Alert\.alert\('解除 LINE 綁定', '[^']*確定解除？', \[\{ text: '取消', style: 'cancel' \}, \{ text: '解除綁定', style: 'destructive', onPress: async \(\) => \{/);
    expect(unlink.indexOf("Alert.alert(")).toBeLessThan(unlink.indexOf("await memberApi.unlinkLine("));
    expect(unlink).toContain("if (!scope || !current() || bindingLock.current || line.loading || lineReadLock.current || lineUnknown || lineError || line.value?.linked !== true) return");
    expect(unlink).toContain("if (!current() || bindingLock.current || !lineController.current) return");
    // Original 6: real API write only within confirmation, with the captured current-member scope.
    expect(unlink).toContain("await memberApi.unlinkLine({ scope })");
    expect(unlink).toContain("if (r?.success !== true) throw Error('解除結果待確認')");
    // Original 7: write then current-checked fresh read; literal false required before display success.
    expect(profile).toContain("createLineController({ scope, once: memberOnce, read: () => memberApi.line({ scope }) })");
    expect(unlink).toContain("const fresh = await lineController.current.change(false, async () =>");
    expect(controller).toContain("await write(); if (!current()) throw Error('登入狀態已變更'); const result = await o.read()");
    expect(controller).toContain("if (typeof result?.linked !== 'boolean' || result.linked !== linked) throw Error('LINE 操作結果待確認，請勿重複送出')");
    expect(unlink).toContain("if (current()) { line.setValue(fresh); setLineNotice('LINE 已解除綁定'); }");
    expect(unlink).toContain("if (current()) { setLineNotice(message(e)); setLineUnknown(await lineController.current.resume()); }");
  });
});
