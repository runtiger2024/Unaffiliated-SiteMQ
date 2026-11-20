import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Local closed hook host executes applied TSX callbacks, not DOM/focus/IME/browser QA.
const h = vi.hoisted(() => ({ host: null as any, user: null as any, utils: null as any,
  cache: null as any, rows: new Map<number, any>(), db: {} as any,
  mutate: vi.fn(), success: vi.fn(), mail: vi.fn(), notify: vi.fn(), mutationOptions: null as any,
  provider: vi.fn(), seaIssue: vi.fn(), sea: false }));
vi.mock("react", async original => ({ ...await original<typeof import("react")>(),
  useState: (value: unknown) => h.host.state(value), useRef: (value: unknown) => h.host.ref(value),
  useEffect: (fn: any, deps: any) => h.host.effect(fn, deps), useMemo: (fn: any) => fn(),
  useSyncExternalStore: (_subscribe: any, get: any) => get(),
}));
vi.mock("../client/src/lib/trpc", () => ({ trpc: { useUtils: () => h.utils,
  auth: { updateEmailDirect: { useMutation: (options: any) => { h.mutationOptions = options; return { mutateAsync: h.mutate }; } } },
} }));
vi.mock("../client/src/_core/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock("sonner", () => ({ toast: { success: h.success, error: vi.fn() } }));
vi.mock("../client/src/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (s: string) => s }) }));
vi.mock("../client/src/components/UserDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("../client/src/components/MemberWarehouseShareCard", () => ({ MemberWarehouseShareCard: () => null }));
vi.mock("../client/src/components/MemberOnboarding", () => ({ MemberOnboardingEntry: () => null }));
vi.mock("../client/src/components/v402WH/NotificationChannels", () => ({ NotificationChannels: () => null }));
vi.mock("../client/src/components/ui/input", () => ({ Input: (p: any) => React.createElement("input", p) }));
vi.mock("../client/src/components/ui/label", () => ({ Label: (p: any) => React.createElement("label", p) }));
vi.mock("../client/src/components/ui/card", () => ({ Card: () => null, CardContent: () => null, CardHeader: () => null, CardTitle: () => null, CardDescription: () => null }));
vi.mock("../client/src/components/ui/switch", () => ({ Switch: () => null }));
vi.mock("../client/src/components/ui/tabs", () => ({ Tabs: () => null, TabsContent: () => null, TabsList: () => null, TabsTrigger: () => null }));
vi.mock("../client/src/components/ui/separator", () => ({ Separator: () => null }));
vi.mock("lucide-react", () => Object.fromEntries(["User", "Loader2", "Save", "Link2", "Unlink", "MessageCircle", "Bell", "Shield", "MapPin", "FileText", "Copy", "CheckCircle2", "Crown", "TrendingUp", "Mail", "ShieldCheck", "AlertCircle", "Send", "Lock", "Eye", "EyeOff"].map(name => [name, () => null])));
vi.mock("./db", () => ({
  getUserById: (...args: any[]) => h.db.getUserById(...args),
  getDb: (...args: any[]) => h.db.getDb(...args), getUserByEmail: (...args: any[]) => h.db.getUserByEmail(...args),
  updateUserProfile: (...args: any[]) => h.db.updateUserProfile(...args),
  getOrCreateWallet: (...args: any[]) => h.db.getOrCreateWallet(...args),
  invoiceEmailStore: { transaction: (...args: any[]) => h.db.transaction(...args) },
  getSettingByKey: (...args: any[]) => h.db.getSettingByKey(...args),
  getShipmentById: (...args: any[]) => h.db.getShipmentById(...args),
  getInvoiceByOrderId: (...args: any[]) => h.db.getInvoiceByOrderId(...args),
  createInvoice: (...args: any[]) => h.db.createInvoice(...args),
}));
vi.mock("./services/email", () => ({ sendEmail: h.mail, buildVerifyEmailHtml: vi.fn(), buildForgotPasswordHtml: vi.fn() }));
vi.mock("./services/notificationChannels", () => ({ updateNotificationChannels: h.notify }));
vi.mock("./_core/rateLimiter", () => ({ checkRateLimit: () => ({ allowed: true }), getClientIp: () => "fixture" }));
vi.mock("./services/amego", () => ({ issueInvoice: h.provider, isAmegoSuccess: () => true }));
vi.mock("./services/seaExpressSettlement", () => ({ isV398SeaExpressSnapshot: () => h.sea }));
vi.mock("./services/v398Invoice", () => ({ issueV398SeaInvoice: h.seaIssue }));
vi.mock("./utils/logger", () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

import { authRouter } from "./routers/auth";
import { InvoiceEmailEditor } from "../client/src/pages/dashboard/Profile";
import { getWebSession, resetWebSession } from "../client/src/lib/v402W0/session";
import { autoIssueShipmentInvoice, autoIssueTopupInvoice } from "./services/autoInvoice";

type HostNode = React.ReactElement<Record<string, unknown>, string>;

function makeHost() {
  const fibers = new Map<string, any>(); let active: any; let cursor = 0; let dirty = false;
  let effects: (() => void)[] = [];
  const same = (a: any[], b: any[]) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const clean = (fiber: any) => fiber.hooks.forEach((hook: any) => hook?.cleanup?.());
  return {
    state(initial: any) { const index = cursor++; const fiber = active;
      if (!(index in fiber.hooks)) fiber.hooks[index] = typeof initial === "function" ? initial() : initial;
      return [fiber.hooks[index], (next: any) => { const value = typeof next === "function" ? next(fiber.hooks[index]) : next;
        if (!Object.is(value, fiber.hooks[index])) { fiber.hooks[index] = value; dirty = true; } }]; },
    ref(initial: any) { const index = cursor++; if (!(index in active.hooks)) active.hooks[index] = { current: initial }; return active.hooks[index]; },
    effect(fn: any, deps: any[]) { const index = cursor++; const fiber = active; const previous = fiber.hooks[index];
      if (!previous || !same(previous.deps, deps)) { fiber.hooks[index] = { deps, setup: fn, cleanup: previous?.cleanup };
        effects.push(() => { previous?.cleanup?.(); fiber.hooks[index].cleanup = fn(); }); } },
    replayEffects() { for (const fiber of Array.from(fibers.values())) for (const hook of fiber.hooks) {
      if (hook?.setup) { hook.cleanup?.(); hook.cleanup = hook.setup(); } } },
    unmount() { fibers.forEach(clean); fibers.clear(); },
    render(element: any) { let nodes: HostNode[] = []; let turns = 0;
      do { dirty = false; effects = []; nodes = []; const visited = new Set<string>();
        const visit = (value: any, path: string) => {
          if (Array.isArray(value)) return value.forEach((child, index) => visit(child, `${path}.${index}`));
          if (!value || typeof value !== "object" || !("props" in value)) return;
          if (typeof value.type === "function") { const key = `${path}:${value.type.name}:${value.key ?? ""}`; visited.add(key);
            const fiber = fibers.get(key) ?? { hooks: [] }; fibers.set(key, fiber);
            const old = active; const oldCursor = cursor; active = fiber; cursor = 0;
            const output = value.type(value.props); active = old; cursor = oldCursor; visit(output, `${path}.render`); }
          else if (typeof value.type === "string") { nodes.push(value); visit(value.props.children, `${path}.children`); }
          else visit(value.props.children, `${path}.fragment`);
        };
        visit(element, "root");
        for (const [key, fiber] of Array.from(fibers)) if (!visited.has(key)) { clean(fiber); fibers.delete(key); }
        effects.forEach(fn => fn()); if (++turns > 30) throw new Error("Hook host did not settle");
      } while (dirty); return nodes;
    },
  };
}
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (value: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const flush = async () => { for (let index = 0; index < 24; index++) await Promise.resolve(); };
const nodeText = (value: any): string => Array.isArray(value) ? value.map(nodeText).join("") : typeof value === "string" || typeof value === "number" ? String(value) : value?.props ? nodeText(value.props.children) : "";
const text = (nodes: any[]) => nodes.map(node => nodeText(node.props.children)).join("\n");
const button = (nodes: any[], name: string) => { const node = nodes.find(n => n.type === "button" && nodeText(n.props.children) === name); if (!node) throw new Error("Missing button " + name); return node; };
const click = (node: any) => node.props.onClick({ preventDefault() {}, stopPropagation() {} });
const input = (nodes: any[], id: string) => { const node = nodes.find(n => n.type === "input" && n.props.id === id); if (!node) throw new Error("Missing input " + id); return node; };
const render = (): HostNode[] => h.host.render(React.createElement(InvoiceEmailEditor, { user: h.user, key: `${getWebSession().epoch}:${getWebSession().accountId ?? "guest"}` }));
const pair = { email: " NEW@Example.test ", confirmEmail: "new@example.TEST" };
const saved = { success: true, email: "new@example.test", invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test" };
const exact = { id: 17, invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test" };
const actor = (id = 17) => ({ id, email: "identity@example.test", emailVerified: false, invoiceEmail: "previous@example.test", effectiveInvoiceEmail: "previous@example.test", openId: "fixture", passwordHash: "fixture", role: "user", loginMethod: "line", permissions: ["read"], emailVerifyToken: null, passwordResetToken: null });
const caller = (user: any = h.user) => { const res = { cookie: vi.fn(), clearCookie: vi.fn() };
  return { api: authRouter.createCaller({ user, req: { headers: {}, protocol: "https" }, res } as any), res }; };
function prepare(email = pair.email, confirmation = pair.confirmEmail) {
  click(button(render(), "修改")); let nodes = render();
  input(nodes, "invoice-email-new").props.onChange({ target: { value: email } });
  input(nodes, "invoice-email-confirm").props.onChange({ target: { value: confirmation } }); return render();
}
beforeEach(async () => {
  vi.clearAllMocks(); h.host = makeHost(); h.user = actor(); h.cache = { ...h.user }; h.rows = new Map([[17, { ...h.user }]]);
  await resetWebSession(17); h.sea = false;
  h.db = {
    getUserById: vi.fn(async (id: number) => h.rows.get(id) ?? null), getDb: vi.fn(), getUserByEmail: vi.fn(),
    updateUserProfile: vi.fn(), getOrCreateWallet: vi.fn().mockResolvedValue({ id: 7 }),
    write: vi.fn(async (id: number, patch: any) => { const row = h.rows.get(id); if (!row) return null; Object.assign(row, patch); return { id, invoiceEmail: row.invoiceEmail }; }),
    read: vi.fn(async (id: number) => { const row = h.rows.get(id); return row ? { id, invoiceEmail: row.invoiceEmail } : null; }),
    transaction: vi.fn(async (work: any) => { const before = new Map(Array.from(h.rows).map(([id, row]) => [id, { ...row }]));
      try { return await work({ writeInvoiceEmail: h.db.write, readInvoiceEmail: h.db.read }); }
      catch (error) { h.rows = before; throw error; } }),
    getSettingByKey: vi.fn(async (key: string) => ({ value: key.startsWith("auto_invoice") ? true : "1" })),
    getShipmentById: vi.fn().mockResolvedValue({ id: 5, taxId: null, invoiceTitle: null, breakdownJson: {} }),
    getInvoiceByOrderId: vi.fn().mockResolvedValue(null), createInvoice: vi.fn().mockResolvedValue({ id: 10 }),
  };
  h.mutate.mockReset().mockResolvedValue(saved); h.provider.mockReset().mockResolvedValue({ invoice_number: "LOCAL" });
  h.seaIssue.mockReset().mockResolvedValue({ handled: true, value: { invoice: { id: 10 } } });
  h.utils = { client: { auth: { invoiceEmailProfile: { query: vi.fn().mockResolvedValue(exact) } } },
    auth: { me: { setData: vi.fn((_key: any, updater: any) => { h.cache = typeof updater === "function" ? updater(h.cache) : updater; }) } } };
});

const directory = "/home/ubuntu/reports/v414/rebuild-20261120/email/";
const source = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const editorSource = () => source("client/src/pages/dashboard/Profile.tsx").split("export function InvoiceEmailEditor")[1].split("// ─── Notifications Tab")[0];
describe("V414 applied-source safety checks (not semantic typecheck or release acceptance)", () => {
  it.each(["server/routers/auth.ts", "client/src/pages/dashboard/Profile.tsx", "server/services/autoInvoice.ts", "server/db.ts"])("%s parses without syntax diagnostics", path => {
    const result = ts.transpileModule(source(path), { fileName: path, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX }, reportDiagnostics: true });
    expect((result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error).map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n"))).toEqual([]);
  });
  it("applied invoice auth paths retain no identity/verification/mail writes", () => {
    const code = source("server/routers/auth.ts").split("// 更新 email（LINE 登入用戶首次設定 email）")[0];
    expect(code).toContain("saveInvoiceEmailPair(ctx.user.id, input, invoiceEmailStore)");
    expect(code).toContain("saveLegacyInvoiceEmail(ctx.user.id, input, invoiceEmailStore)");
    expect(code).toContain("getUserById(opts.ctx.user.id)"); expect(code).toContain("emailVerified: ctx.user.emailVerified");
    const paths = code.slice(code.indexOf("updateEmailDirect:"));
    expect(paths).not.toMatch(/updateUserProfile\(|sendEmail\(|randomBytes\(|users\.email|emailVerified: (?:true|false)/);
  });
  it("applied editor retains two fields, blank confirmation, normalization and sync lock", () => {
    const code = editorSource(); expect(code).toContain('<Input id="invoice-email-new"'); expect(code).toContain('<Input id="invoice-email-confirm"');
    expect(code).toContain('setConfirmation("")'); expect(code).toContain("email.trim().toLowerCase()"); expect(code).toContain("confirmation.trim().toLowerCase()");
    expect(code).toContain("normalized !== matching"); expect(code).toContain("max(320).email()");
    expect(code.indexOf("lock.current = true")).toBeLessThan(code.indexOf("await mutation.mutateAsync"));
    expect(code).toContain("retry: false"); expect(code).not.toMatch(/user\?\.email|user\.email|emailVerified|sendEmail|OTP/);
  });
  it("applied editor retains lifecycle/session/revision/exact protected uncached readback", () => {
    const code = editorSource(); expect(code).toContain("alive.current && lifecycle.current === generation"); expect(code).toContain("isCurrentWebSession(scope)");
    expect(source("client/src/pages/dashboard/Profile.tsx")).toContain('key={`${shareScope.epoch}:${shareScope.accountId ?? "guest"}`}');
    expect(code).toContain("fresh.id !== scope.accountId"); expect(code).toContain("fresh.invoiceEmail !== dispatched.email"); expect(code).toContain("fresh.effectiveInvoiceEmail !== dispatched.email");
    expect(code).toContain("draftRevision.current !== dispatched.revision");
    expect(code.indexOf("await utils.client.auth.invoiceEmailProfile.query")).toBeLessThan(code.indexOf('toast.success("發票寄送'));
    expect(code.indexOf("fresh.id !== scope.accountId")).toBeLessThan(code.indexOf("utils.auth.me.setData"));
    expect(code).not.toContain("utils.auth.me.fetch"); expect(code).toContain("已保留輸入"); expect(code).not.toContain("onSuccess:");
  });
  it("actual parent adapter retains returning and reread with invoiceEmail/updatedAt only", () => {
    expect(source("server/db.ts")).toContain("export const invoiceEmailStore = createInvoiceEmailStore(getDb)");
    const code = source("server/services/v414InvoiceEmailPersistence.ts").split("export function createInvoiceEmailStore")[1].split("export function createAppProfileStore")[0];
    expect(code).toContain("db.transaction(async tx => work("); expect(code).toContain("if (!db) throw new InvoiceEmailPersistenceError()");
    expect(code).toContain(".set({ invoiceEmail: patch.invoiceEmail, updatedAt: new Date() })"); expect(code).toContain(".returning({ id: users.id, invoiceEmail: users.invoiceEmail })");
    expect(code.match(/eq\(users.id, actorId\)/g)).toHaveLength(3); expect(code.match(/eq\(users.isActive, true\)/g)).toHaveLength(2); expect(code).toContain('for("update")');
    expect(code).not.toMatch(/set\([^)]*\bemail:|emailVerified|sendEmail\(|\.unique\(/);
  });
  it("applied new defaults preserve existing guards and frozen V398 branch", () => {
    const code = source("server/services/autoInvoice.ts"); expect(code.match(/const buyerEmail = effectiveInvoiceEmail\(user\)/g)).toHaveLength(2);
    expect(code).toContain('...(existing ? {} : {'); expect(code).toContain('buyerEmail: effectiveInvoiceEmail(user) || undefined,');
    expect(code).toContain('if (!sea.handled) throw new Error("SEA_AUTO_INVOICE_MARKER_CHANGED");'); expect(code).toContain("return sea.value.invoice;");
    expect(code.indexOf("if (existing) {")).toBeLessThan(code.indexOf("const buyerEmail = effectiveInvoiceEmail(user)"));
    const patch = readFileSync(directory + "website-autoInvoice.pending.patch", "utf8").split("\n").filter(l => l.startsWith("+") && !l.startsWith("+++")).join("\n");
    expect(patch).not.toMatch(/update\(|updateInvoice|emailVerified|resend|retry/);
  });
  it("entire original identity/password/profile procedures and all invoice guards remain byte-exact", () => {
    const authAnchor = "  // 更新 email（LINE 登入用戶首次設定 email）";
    const authBefore = readFileSync(directory + "auth.v413-baseline.txt", "utf8");
    const authAfter = source("server/routers/auth.ts");
    expect(authAfter.slice(authAfter.indexOf(authAnchor))).toBe(authBefore.slice(authBefore.indexOf(authAnchor)));
    const before = readFileSync(directory + "autoInvoice.v413-baseline.txt", "utf8");
    const restored = source("server/services/autoInvoice.ts")
      .replace('import { effectiveInvoiceEmail } from "./v414InvoiceEmail";\n', "")
      .replaceAll('effectiveInvoiceEmail(user) || ""', 'user.email || ""')
      .replace('effectiveInvoiceEmail(user) || undefined', 'user.email || undefined');
    expect(restored).toBe(before);
  });
  it("historical instructions keep migration/REST mixed-write/App gates and original reports", () => {
    const instructions = readFileSync(directory + "PARENT_INTEGRATION.md", "utf8");
    for (const term of ["conditionally authorized", "PostgreSQL 17 isolated validation", "NOT_EXECUTED", "No SQL migration is included or executed by Email", "safe **only for an email-only request**", "Do not paste it sequentially", "No App files were reconstructed", "not a working release"]) expect(instructions).toContain(term);
  });
});

describe("V414 actual protected auth router with memory DB adapter (not PostgreSQL)", () => {
  it("normalized pair writes only protected actor invoiceEmail, no identity/mail/OTP/session/unique checks", async () => {
    const before = { ...h.rows.get(17) }; const { api, res } = caller(); expect(await api.updateEmailDirect(pair)).toEqual(saved);
    expect(h.db.write).toHaveBeenCalledWith(17, { invoiceEmail: "new@example.test" }); expect(h.db.read).toHaveBeenCalledWith(17);
    expect(h.rows.get(17)).toEqual({ ...before, invoiceEmail: "new@example.test" });
    expect(h.db.updateUserProfile).not.toHaveBeenCalled(); expect(h.db.getDb).not.toHaveBeenCalled(); expect(h.db.getUserByEmail).not.toHaveBeenCalled();
    expect(h.mail).not.toHaveBeenCalled(); expect(h.notify).not.toHaveBeenCalled(); expect(res.cookie).not.toHaveBeenCalled(); expect(res.clearCookie).not.toHaveBeenCalled();
  });
  it.each([null, undefined])("anonymous cannot save or protected read (%s)", async user => {
    const { api } = caller(user === undefined ? null : user);
    await expect(api.updateEmailDirect(pair)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(api.invoiceEmailProfile()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(h.db.transaction).not.toHaveBeenCalled(); expect(h.db.getUserById).not.toHaveBeenCalled();
  });
  it.each([{ email: "bad", confirmEmail: "bad" }, { email: "a@example.test", confirmEmail: "b@example.test" }, { ...pair, userId: 18 }, { ...pair, emailVerified: true }])("rejects bad pair/injected actor before writes (%j)", async payload => {
    await expect(caller().api.updateEmailDirect(payload as any)).rejects.toMatchObject({ code: "BAD_REQUEST" }); expect(h.db.transaction).not.toHaveBeenCalled();
  });
  it("legacy single field stays nonidentity and preserves original false verified state", async () => {
    expect(await caller().api.updateInvoiceEmail({ email: pair.email })).toEqual({ ...saved, emailVerified: false });
    expect(h.rows.get(17).email).toBe("identity@example.test"); expect(h.rows.get(17).emailVerified).toBe(false); expect(h.mail).not.toHaveBeenCalled();
  });
  it("same delivery address across two protected actors never checks login identity uniqueness", async () => {
    h.rows.set(18, actor(18));
    await caller().api.updateEmailDirect(pair); await caller(actor(18)).api.updateEmailDirect(pair);
    expect(h.rows.get(17).invoiceEmail).toBe(h.rows.get(18).invoiceEmail);
    expect(h.db.write.mock.calls.map((call: any) => call[0])).toEqual([17, 18]);
    expect(h.db.getUserByEmail).not.toHaveBeenCalled(); expect(h.db.getDb).not.toHaveBeenCalled();
    expect(h.rows.get(17).role).toBe("user"); expect(h.rows.get(18).permissions).toEqual(["read"]);
  });
  it("dedicated GET uses fresh same actor with zero write, never stale ctx or wallet creation", async () => {
    h.rows.set(17, { ...actor(), invoiceEmail: "new@example.test" });
    expect(await caller().api.invoiceEmailProfile()).toEqual(exact); expect(h.db.getUserById).toHaveBeenCalledWith(17);
    expect(h.db.transaction).not.toHaveBeenCalled(); expect(h.db.getOrCreateWallet).not.toHaveBeenCalled(); expect(h.db.updateUserProfile).not.toHaveBeenCalled();
  });
  it.each([null, { ...actor(18) }, { ...actor(), invoiceEmail: undefined }])("GET absent/foreign/missing projection fails closed (%j)", async row => {
    h.db.getUserById.mockResolvedValue(row); await expect(caller().api.invoiceEmailProfile()).rejects.toThrow(); expect(h.db.transaction).not.toHaveBeenCalled();
  });
  it("auth.me keeps identity email and verified separately from fresh delivery", async () => {
    h.rows.set(17, { ...actor(), invoiceEmail: "new@example.test" });
    expect(await caller().api.me()).toMatchObject({ id: 17, email: "identity@example.test", emailVerified: false, invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test" });
  });
  it("unverified LINE member with delivery address no longer needs delivery setup", async () => {
    expect(await caller().api.needsEmail()).toEqual({ needsEmail: false });
  });
  it.each(["unavailable", "read", "commit"])("%s rejects save instead of reporting success", async mode => {
    if (mode === "unavailable") h.db.transaction.mockRejectedValue(new Error("private driver detail"));
    if (mode === "read") h.db.read.mockRejectedValue(new Error("private driver detail"));
    if (mode === "commit") h.db.transaction.mockImplementation(async (work: any) => { await work({ writeInvoiceEmail: h.db.write, readInvoiceEmail: h.db.read }); throw new Error("private driver detail"); });
    await expect(caller().api.updateEmailDirect(pair)).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR", message: expect.not.stringContaining("private driver detail") });
    expect(h.mail).not.toHaveBeenCalled();
  });
  it("does not resolve success before transaction commit promise resolves", async () => {
    const commit = deferred<void>(); h.db.transaction.mockImplementation(async (work: any) => { const result = await work({ writeInvoiceEmail: h.db.write, readInvoiceEmail: h.db.read }); await commit.promise; return result; });
    let settled = false; const pending = caller().api.updateEmailDirect(pair).then(value => { settled = true; return value; });
    await flush(); expect(settled).toBe(false); commit.resolve(); expect(await pending).toEqual(saved);
  });
});

describe("V414 applied InvoiceEmailEditor TSX controlled callbacks (not real React DOM)", () => {
  it("reachable labeled two fields, default first and empty second; cancel zero writes", () => {
    let nodes = render(); expect(text(nodes)).toContain("請填寫常用 Email，電子發票會寄到這裡。"); click(button(nodes, "修改")); nodes = render();
    expect(input(nodes, "invoice-email-new").props.value).toBe("previous@example.test"); expect(input(nodes, "invoice-email-confirm").props.value).toBe("");
    expect(nodes.filter(n => n.type === "label").map(n => n.props.htmlFor)).toEqual(expect.arrayContaining(["invoice-email-new", "invoice-email-confirm"]));
    click(button(nodes, "取消")); expect(render().some(n => n.props.id === "invoice-email-new")).toBe(false); expect(h.mutate).not.toHaveBeenCalled();
  });
  it.each([["bad", "bad"], ["a@example.test", "b@example.test"], ["a".repeat(321) + "@example.test", "a".repeat(321) + "@example.test"]])("invalid/mismatch/oversize pair writes zero (%s)", async (email, confirm) => {
    click(button(prepare(email, confirm), "確認更新")); await flush(); expect(h.mutate).not.toHaveBeenCalled(); expect(input(render(), "invoice-email-new").props.value).toBe(email);
  });
  it("same-tick double click dispatches once before pending rerender and waits exact fresh GET", async () => {
    const mutation = deferred<any>(); const read = deferred<any>(); h.mutate.mockReturnValue(mutation.promise); h.utils.client.auth.invoiceEmailProfile.query.mockReturnValue(read.promise);
    const final = button(prepare(), "確認更新"); click(final); click(final); expect(h.mutate).toHaveBeenCalledOnce(); expect(h.mutate).toHaveBeenCalledWith({ email: "new@example.test", confirmEmail: "new@example.test" });
    expect(h.mutationOptions).toEqual({ retry: false }); mutation.resolve(saved); await flush(); expect(h.success).not.toHaveBeenCalled(); expect(input(render(), "invoice-email-confirm").props.value).toBe(pair.confirmEmail);
    read.resolve(exact); await flush(); expect(h.success).toHaveBeenCalledWith("發票寄送 Email 已更新"); expect(render().some(n => n.props.id === "invoice-email-new")).toBe(false);
    expect(h.cache).toEqual({ ...actor(), invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test" });
  });
  it("background same actor GET does not replace dirty input", () => {
    prepare(); h.user = { ...h.user, effectiveInvoiceEmail: "background@example.test" }; const nodes = render(); expect(input(nodes, "invoice-email-new").props.value).toBe(pair.email); expect(input(nodes, "invoice-email-confirm").props.value).toBe(pair.confirmEmail);
  });
  it.each([null, { ...exact, id: 18 }, { ...exact, invoiceEmail: "old@example.test" }, { ...exact, effectiveInvoiceEmail: "old@example.test" }])("absent/foreign/stale GET never reports success or permits another write (%j)", async fresh => {
    h.utils.client.auth.invoiceEmailProfile.query.mockResolvedValue(fresh); click(button(prepare(), "確認更新")); await flush(); const nodes = render();
    expect(h.success).not.toHaveBeenCalled(); expect(h.utils.auth.me.setData).not.toHaveBeenCalled(); expect(input(nodes, "invoice-email-new").props.value).toBe(pair.email);
    expect(input(nodes, "invoice-email-confirm").props.value).toBe(pair.confirmEmail); expect(text(nodes)).toContain("勿重複送出");
    click(button(nodes, "確認更新")); click(button(nodes, "取消")); expect(h.mutate).toHaveBeenCalledOnce(); expect(render().some(n => n.props.id === "invoice-email-new")).toBe(true);
  });
  it.each([{ ...saved, success: false }, { ...saved, invoiceEmail: "wrong@example.test" }, { ...saved, effectiveInvoiceEmail: "wrong@example.test" }])("unconfirmed mutation reply remains locked without automatic GET or success (%j)", async result => {
    h.mutate.mockResolvedValue(result); click(button(prepare(), "確認更新")); await flush();
    expect(h.success).not.toHaveBeenCalled(); expect(h.utils.client.auth.invoiceEmailProfile.query).not.toHaveBeenCalled();
    expect(text(render())).toContain("勿重複送出"); expect(input(render(), "invoice-email-new").props.value).toBe(pair.email);
  });
  it("actual editor save and protected router GET compose without touching identity or wallet", async () => {
    const { api, res } = caller();
    h.mutate.mockImplementation((input: any) => api.updateEmailDirect(input));
    h.utils.client.auth.invoiceEmailProfile.query.mockImplementation(() => api.invoiceEmailProfile());
    click(button(prepare(), "確認更新"));
    await vi.waitFor(() => expect(h.success).toHaveBeenCalledOnce());
    expect(h.rows.get(17)).toEqual({ ...actor(), invoiceEmail: "new@example.test" });
    expect(h.cache).toEqual({ ...actor(), invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test" });
    expect(h.success).toHaveBeenCalledWith("發票寄送 Email 已更新"); expect(h.db.transaction).toHaveBeenCalledOnce();
    expect(h.db.getOrCreateWallet).not.toHaveBeenCalled(); expect(h.mail).not.toHaveBeenCalled(); expect(res.cookie).not.toHaveBeenCalled();
  });
  it("committed write with lost mutation reply recovers through actual protected GET without second write", async () => {
    const { api } = caller(); h.mutate.mockImplementation(async (input: any) => { await api.updateEmailDirect(input); throw new Error("lost response"); });
    h.utils.client.auth.invoiceEmailProfile.query.mockImplementation(() => api.invoiceEmailProfile());
    click(button(prepare(), "確認更新"));
    await vi.waitFor(() => expect(text(render())).toContain("勿重複送出"));
    expect(h.rows.get(17).invoiceEmail).toBe("new@example.test");
    expect(h.success).not.toHaveBeenCalled(); click(button(render(), "重新讀取確認"));
    await vi.waitFor(() => expect(h.success).toHaveBeenCalledOnce());
    expect(h.success).toHaveBeenCalledOnce(); expect(h.db.transaction).toHaveBeenCalledOnce(); expect(h.mutate).toHaveBeenCalledOnce();
  });
  it.each(["mutation", "readback"])("ambiguous %s failure keeps draft and GET-only recovery never redispatches", async failure => {
    if (failure === "mutation") h.mutate.mockRejectedValue(new Error("network interrupted"));
    else h.utils.client.auth.invoiceEmailProfile.query.mockRejectedValueOnce(new Error("GET unavailable"));
    const final = button(prepare(), "確認更新"); click(final); await flush(); let nodes = render(); expect(text(nodes)).toContain("已保留輸入");
    click(final); expect(h.mutate).toHaveBeenCalledOnce(); const get = deferred<any>(); h.utils.client.auth.invoiceEmailProfile.query.mockReturnValueOnce(get.promise);
    const recovery = button(nodes, "重新讀取確認"); click(recovery); click(recovery); expect(h.utils.client.auth.invoiceEmailProfile.query).toHaveBeenCalledTimes(failure === "mutation" ? 1 : 2);
    get.resolve(exact); await flush(); nodes = render(); expect(h.success).toHaveBeenCalledOnce(); expect(h.mutate).toHaveBeenCalledOnce(); expect(nodes.some(n => n.props.id === "invoice-email-new")).toBe(false);
  });
  it("late GET-only recovery after actor change never updates new actor cache or toasts", async () => {
    h.mutate.mockRejectedValue(new Error("lost")); click(button(prepare(), "確認更新")); await flush();
    const pending = deferred<any>(); h.utils.client.auth.invoiceEmailProfile.query.mockReturnValue(pending.promise);
    click(button(render(), "重新讀取確認")); await resetWebSession(18); h.user = actor(18); h.cache = actor(18); render();
    pending.resolve(exact); await flush(); expect(h.success).not.toHaveBeenCalled(); expect(h.utils.auth.me.setData).not.toHaveBeenCalled();
    expect(h.cache).toEqual(actor(18)); expect(h.mutate).toHaveBeenCalledOnce();
  });
  it("failed recovery retains attempt; mismatching GET and repeated recovery are never POST", async () => {
    h.mutate.mockRejectedValue(new Error("lost")); click(button(prepare(), "確認更新")); await flush();
    h.utils.client.auth.invoiceEmailProfile.query.mockRejectedValueOnce(new Error("read fail")); click(button(render(), "重新讀取確認")); await flush(); expect(text(render())).toContain("已保留輸入");
    h.utils.client.auth.invoiceEmailProfile.query.mockResolvedValue({ ...exact, invoiceEmail: "old@example.test" }); click(button(render(), "重新讀取確認")); await flush(); expect(h.success).not.toHaveBeenCalled(); expect(h.mutate).toHaveBeenCalledOnce();
  });
  it.each(["actor", "epoch", "unmount", "effectReplay"])("late mutation after %s cannot read/update/cache/toast", async change => {
    const pending = deferred<any>(); h.mutate.mockReturnValue(pending.promise); click(button(prepare(), "確認更新"));
    if (change === "actor") { await resetWebSession(18); h.user = actor(18); render(); }
    if (change === "epoch") { await resetWebSession(17); render(); }
    if (change === "unmount") h.host.unmount(); if (change === "effectReplay") h.host.replayEffects();
    pending.resolve(saved); await flush(); expect(h.utils.client.auth.invoiceEmailProfile.query).not.toHaveBeenCalled(); expect(h.utils.auth.me.setData).not.toHaveBeenCalled(); expect(h.success).not.toHaveBeenCalled();
  });
  it.each(["actor", "epoch", "unmount", "effectReplay"])("late GET after %s cannot update/cache/toast", async change => {
    const pending = deferred<any>(); h.utils.client.auth.invoiceEmailProfile.query.mockReturnValue(pending.promise); click(button(prepare(), "確認更新")); await flush();
    if (change === "actor") { await resetWebSession(18); h.user = actor(18); h.cache = actor(18); render(); }
    if (change === "epoch") { await resetWebSession(17); render(); }
    if (change === "unmount") h.host.unmount(); if (change === "effectReplay") h.host.replayEffects();
    pending.resolve(exact); await flush(); expect(h.utils.auth.me.setData).not.toHaveBeenCalled(); expect(h.success).not.toHaveBeenCalled();
  });
  it("functional cache update cannot overwrite a foreign cached identity", async () => {
    h.cache = actor(18); click(button(prepare(), "確認更新")); await flush(); expect(h.cache).toEqual(actor(18));
  });
  it("stale authenticated user versus session actor cannot open or write", async () => {
    h.user = actor(18); click(button(render(), "修改")); expect(render().some(n => n.props.id === "invoice-email-new")).toBe(false); expect(h.mutate).not.toHaveBeenCalled();
  });
});

describe("V414 actual autoInvoice module with mocked providers only (no live issuance)", () => {
  it.each(["topup", "shipment", "sea"])("new %s delivery uses independent invoiceEmail without verified gating", async kind => {
    h.rows.set(17, { ...actor(), invoiceEmail: "new@example.test" });
    if (kind === "topup") await autoIssueTopupInvoice({ userId: 17, amount: 100, orderId: "LOCAL-TOPUP" });
    else { h.sea = kind === "sea"; await autoIssueShipmentInvoice({ userId: 17, shipmentId: 5, shipmentNo: "LOCAL-SHIP", amount: 100 }); }
    expect((kind === "sea" ? h.seaIssue : h.provider).mock.calls[0][0].buyerEmail).toBe("new@example.test");
    expect(h.rows.get(17).email).toBe("identity@example.test"); expect(h.rows.get(17).emailVerified).toBe(false);
  });
  it.each(["topup", "shipment"])("existing %s invoice returns frozen payload without user read/provider/rewrite", async kind => {
    const frozen = Object.freeze({ id: 9, buyerEmail: "old@example.test", status: "error" }); h.db.getInvoiceByOrderId.mockResolvedValue(frozen);
    const result = kind === "topup" ? await autoIssueTopupInvoice({ userId: 17, amount: 100, orderId: "LOCAL-TOPUP" })
      : await autoIssueShipmentInvoice({ userId: 17, shipmentId: 5, shipmentNo: "LOCAL-SHIP", amount: 100 });
    expect(result).toBe(frozen); expect(h.db.getUserById).not.toHaveBeenCalled(); expect(h.provider).not.toHaveBeenCalled(); expect(h.db.createInvoice).not.toHaveBeenCalled();
  });
  it("V398 retry passes only original existingInvoiceId, omits all buyer/carrier defaults even corrupt new email", async () => {
    h.sea = true; h.rows.set(17, { ...actor(), invoiceEmail: "bad" }); h.db.getInvoiceByOrderId.mockResolvedValue(Object.freeze({ id: 9, buyerEmail: "old@example.test" }));
    await autoIssueShipmentInvoice({ userId: 17, shipmentId: 5, shipmentNo: "LOCAL-SHIP", amount: 100 });
    expect(h.seaIssue.mock.calls[0][0]).toEqual({ relatedType: "shipment", relatedId: 5, orderId: "SH-LOCAL-SHIP", amount: 100, existingInvoiceId: 9 });
    expect(h.provider).not.toHaveBeenCalled(); expect(h.db.createInvoice).not.toHaveBeenCalled();
  });
  it("wallet payment early return stays zero provider/DB-default write", async () => {
    await autoIssueShipmentInvoice({ userId: 17, shipmentId: 5, shipmentNo: "LOCAL-SHIP", amount: 100, paymentMethod: "WALLET" });
    expect(h.provider).not.toHaveBeenCalled(); expect(h.db.createInvoice).not.toHaveBeenCalled(); expect(h.db.getShipmentById).not.toHaveBeenCalled();
  });
});
