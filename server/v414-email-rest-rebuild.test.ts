import { beforeEach, describe, expect, it, vi } from "vitest";
import { getTableColumns } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { users, type User } from "../drizzle/schema";
import { createAppProfileStore } from "./services/v414InvoiceEmailPersistence";

// Execute the real Express registrations and the real production adapter. Only
// identity providers, unrelated routers/side effects and the PG wire are fakes.
// No HTTP server, network, production getDb, secrets or real member identifiers.
const h = vi.hoisted(() => ({
  verify: vi.fn(), lookup: vi.fn(), cookie: vi.fn(), profileUpdate: vi.fn(),
  identityUpdate: vi.fn(), uniqueEmail: vi.fn(), notify: vi.fn(), mail: vi.fn(),
  getDb: vi.fn(), settings: vi.fn(), paymentFlags: vi.fn(), shipmentCaller: vi.fn(), shipmentCreate: vi.fn(),
}));
vi.mock("./_core/appJwt", () => ({ verifyAppAccessToken: h.verify }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: h.cookie } }));
vi.mock("./db", () => ({
  getUserByOpenId: h.lookup, appProfileStore: { update: h.profileUpdate },
  getDb: h.getDb, getUserByEmail: h.uniqueEmail, updateUserProfile: h.identityUpdate,
  getSettingByKey: h.settings, createPackage: vi.fn(), deleteUserById: vi.fn(),
  getAdminUsersWithLine: vi.fn(), getOrCreateWallet: vi.fn(), getShipmentByAppRequestKey: vi.fn(),
  listInvoices: vi.fn(), listPackagesByUser: vi.fn(), listPayments: vi.fn(),
  listShipmentsByUser: vi.fn(), listTransactions: vi.fn(),
}));
vi.mock("./routers/shipments", () => ({ shipmentsRouter: { createCaller: h.shipmentCaller } }));
vi.mock("./routers/packages", () => ({ packagesRouter: {} }));
vi.mock("./routers/recipients", () => ({ recipientsRouter: {} }));
vi.mock("./routers/wallet", () => ({ walletRouter: {} }));
vi.mock("./routers/notifications", () => ({ notificationsRouter: {} }));
vi.mock("./routers/onboarding", () => ({ onboardingRouter: {} }));
vi.mock("./routers/operationResults", () => ({ operationResultsRouter: {} }));
vi.mock("./linePush", () => ({ sendLinePush: h.notify }));
vi.mock("./storage", () => ({ storagePut: vi.fn() }));
vi.mock("./services/notificationChannels", () => ({ updateNotificationChannels: h.notify }));
vi.mock("./services/email", () => ({ sendEmail: h.mail }));
vi.mock("./services/clientFeatureFlags", () => ({ getClientFeatureFlags: vi.fn(), getClientPaymentFeatureFlags: h.paymentFlags }));
vi.mock("./services/v402CentralProof", () => ({ v402CentralProofBodySchema: {}, submitV402CentralProof: vi.fn() }));
import { appApiRouter } from "./appApiRoute";

const ACTOR = 17;
const OTHER = 18;
const copy = <T,>(value: T): T => structuredClone(value);
function actor(id = ACTOR): User {
  return {
    id, openId: `synthetic_rest_${id}`, piggyId: null, email: "identity@example.test", invoiceEmail: null,
    passwordHash: "synthetic_not_a_password", name: "before", avatar: null, phone: "0900000000",
    defaultAddress: "before address", defaultTaxId: "", defaultInvoiceTitle: "", permissions: ["read"],
    isActive: true, loginMethod: "line", role: "user", level: "NORMAL", memberNo: null,
    referralCode: null, referrerId: null, lineUserId: null, lineDisplayName: null, linePictureUrl: null,
    lineLinkedAt: null, emailVerified: false, emailVerifyToken: "synthetic_verify",
    emailVerifyExpiry: null, passwordResetToken: "synthetic_reset", passwordResetExpiry: null,
    notificationPrefs: { email: true, line: false, other: true },
    createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-01T00:00:00Z"),
    lastSignedIn: new Date("2026-01-01T00:00:00Z"),
  };
}
const identity = (row: User) => Object.fromEntries([
  "id", "openId", "email", "emailVerified", "passwordHash", "emailVerifyToken", "passwordResetToken", "permissions", "role",
].map(key => [key, row[key as keyof User]]));
const pair = { invoiceEmail: " Delivery@Example.test ", confirmInvoiceEmail: "delivery@example.TEST" };

// Use real Drizzle builders/mappers/transaction management, backed by a small
// fake PG query client. SQL interpretation is deliberately limited to this
// adapter's generated statements, and rejects every other command/table.
function transactionalDriver() {
  const columns = getTableColumns(users);
  const names = new Map(Object.entries(columns).map(([key, column]) => [column.name, key]));
  let rows = new Map([[ACTOR, actor()], [OTHER, actor(OTHER)]]);
  let draft: Map<number, User> | null = null;
  const trace: Array<{ sql: string; params: unknown[] }> = [];
  const controls = {
    commit: "ok" as "ok" | "fail" | "lost", commitGate: null as Promise<void> | null,
    lockRow: undefined as User | null | undefined,
    returnedRow: undefined as User | null | undefined,
    rereadRow: undefined as User | null | undefined,
    readError: false,
  };
  const active = () => draft ?? rows;
  const projection = (text: string, row: User | undefined | null) => {
    if (!row) return [];
    return [Array.from(text.matchAll(/"([^"]+)"/g), match => {
      const key = names.get(match[1]);
      if (!key) throw new Error("FAKE_UNKNOWN_PROJECTION");
      const value = row[key as keyof User];
      // PG json is returned as an already decoded object; Drizzle supports it.
      return copy(value);
    })];
  };
  const client = {
    query: vi.fn(async (config: string | { text: string; rowMode?: string }, params: unknown[] = []) => {
      const sql = typeof config === "string" ? config : config.text;
      trace.push({ sql, params: copy(params) });
      if (sql === "begin") {
        if (draft) throw new Error("FAKE_NESTED_TRANSACTION");
        draft = copy(rows); return { rows: [] };
      }
      if (sql === "commit") {
        if (!draft) throw new Error("FAKE_COMMIT_WITHOUT_TRANSACTION");
        if (controls.commitGate) await controls.commitGate;
        if (controls.commit === "fail") throw new Error("synthetic private commit detail");
        rows = draft; draft = null;
        if (controls.commit === "lost") throw new Error("synthetic private lost acknowledgement");
        return { rows: [] };
      }
      if (sql === "rollback") { draft = null; return { rows: [] }; }
      if (!draft) throw new Error("FAKE_QUERY_OUTSIDE_TRANSACTION");
      if (sql.startsWith("select ") && sql.includes(' from "users" ')) {
        const lock = sql.endsWith(" for update");
        if (!lock && controls.readError) throw new Error("synthetic private read detail");
        const supplied = lock ? controls.lockRow : controls.rereadRow;
        const row = supplied === undefined ? active().get(Number(params[0])) : supplied;
        return { rows: projection(sql.slice(7, sql.indexOf(' from "users" ')), row) };
      }
      if (sql.startsWith('update "users" set ')) {
        const where = sql.indexOf(" where ");
        const returning = sql.indexOf(" returning ");
        const assignments = Array.from(sql.slice('update "users" set '.length, where).matchAll(/"([^"]+)" = \$(\d+)/g));
        const owner = sql.slice(where, returning).match(/"users"\."id" = \$(\d+)/);
        const enabled = sql.slice(where, returning).match(/"users"\."isActive" = \$(\d+)/);
        if (!owner || !enabled) throw new Error("FAKE_MISSING_ACTOR_ACTIVE_WHERE");
        const id = Number(params[Number(owner[1]) - 1]);
        const row = active().get(id);
        if (!row || !row.isActive || params[Number(enabled[1]) - 1] !== true) return { rows: [] };
        for (const assignment of assignments) {
          const key = names.get(assignment[1]);
          if (!key) throw new Error("FAKE_UNKNOWN_UPDATE");
          const value = params[Number(assignment[2]) - 1];
          const decoded = key === "updatedAt" ? new Date(String(value)) : key === "notificationPrefs" ? JSON.parse(String(value)) : value;
          (row as unknown as Record<string, unknown>)[key] = copy(decoded);
        }
        const returned = controls.returnedRow === undefined ? row : controls.returnedRow;
        return { rows: projection(sql.slice(returning + " returning ".length), returned) };
      }
      throw new Error("FAKE_UNSUPPORTED_SQL");
    }),
  };
  // Cast only the driver boundary; the production adapter and Drizzle execute unchanged.
  const db = drizzle(client as never);
  const factory = vi.fn(async () => db);
  return { db, factory, client, trace, controls, row: (id = ACTOR) => copy(rows.get(id)!), set: (id: number, value: User) => rows.set(id, copy(value)) };
}
let driver: ReturnType<typeof transactionalDriver>;

// Read router.stack only. Await both async handlers so escaping rejection fails
// the test, rather than disappearing as an Express 4 async-unhandled error.
type Layer = { route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: Function }> }; handle: Function };
async function invoke(method: "get" | "patch" | "post", path: string, body: unknown = {}, headers: Record<string, string> = { authorization: "Bearer synthetic_app_token" }) {
  const stack = appApiRouter.stack as unknown as Layer[];
  const auth = stack.filter(layer => !layer.route && layer.handle.name !== "query");
  const registration = stack.find(layer => layer.route?.path === path && layer.route.methods[method]);
  expect(auth).toHaveLength(1);
  if (!registration?.route) throw new Error("ACTUAL_REGISTERED_REST_ROUTE_MISSING");
  const req = { body, headers, query: {}, params: {}, protocol: "https", get: (key: string) => key === "host" ? "synthetic.example.test" : undefined, appUser: undefined as User | undefined };
  let status = 200;
  let json: any;
  let nextCalls = 0;
  const res = { status: (code: number) => { status = code; return res; }, json: (value: unknown) => { json = value; return res; }, cookie: vi.fn(), clearCookie: vi.fn() };
  await auth[0].handle(req, res, (error?: unknown) => { if (error) throw error; nextCalls++; });
  if (nextCalls) {
    expect(nextCalls).toBe(1);
    for (const layer of registration.route.stack) await layer.handle(req, res, () => {});
  }
  expect(json).toBeDefined();
  return { status, body: json, req, res, nextCalls };
}
const patch = (body: unknown, headers?: Record<string, string>) => invoke("patch", "/api/v1/me", body, headers);
const shipmentBody = { packageIds: [1], disclaimerAgreed: true, paymentMethod: "TRANSFER", recipientName: "synthetic recipient", phone: "0900000000", shippingAddress: "synthetic address", idNumber: "synthetic-id" };
const shipment = () => invoke("post", "/api/v1/shipments", shipmentBody, { authorization: "Bearer synthetic_app_token", "idempotency-key": "synthetic_ship_001" });
const updates = () => driver.trace.filter(call => call.sql.startsWith("update "));
const operations = () => driver.trace.map(call => call.sql.startsWith("select ") ? (call.sql.endsWith(" for update") ? "lock" : "read") : call.sql.startsWith("update ") ? "update" : call.sql);
function untouchedIdentity(before: User) {
  expect(identity(driver.row())).toEqual(identity(before));
  expect(h.identityUpdate).not.toHaveBeenCalled(); expect(h.uniqueEmail).not.toHaveBeenCalled();
  expect(h.notify).not.toHaveBeenCalled(); expect(h.mail).not.toHaveBeenCalled(); expect(h.getDb).not.toHaveBeenCalled();
}
beforeEach(() => {
  vi.clearAllMocks(); driver = transactionalDriver();
  const store = createAppProfileStore(driver.factory);
  h.profileUpdate.mockReset().mockImplementation((id: number, body: unknown) => store.update(id, body));
  h.verify.mockReset().mockResolvedValue({ userId: ACTOR, openId: actor().openId });
  h.lookup.mockReset().mockImplementation(async () => driver.row());
  h.cookie.mockReset().mockRejectedValue(new Error("synthetic no cookie"));
  h.settings.mockReset().mockResolvedValue(null);
  h.paymentFlags.mockReset().mockResolvedValue({ walletEnabled: false, ecpayEnabled: false, newebpayEnabled: false, sinopacEnabled: false });
  h.shipmentCaller.mockReset().mockReturnValue({ create: h.shipmentCreate });
  h.shipmentCreate.mockReset().mockResolvedValue({ id: 101, shipmentNo: "SYNTHETIC-REST" });
});

describe("V414 actual registered REST authentication and read projection (memory PG wire, not HTTP/real PG)", () => {
  it("GET keeps identity email/verification separate and uses independent delivery without writes", async () => {
    driver.set(ACTOR, { ...driver.row(), invoiceEmail: "DELIVERY@example.test" });
    const response = await invoke("get", "/api/v1/me");
    expect(response.status).toBe(200); expect(response.body).toMatchObject({ error: null, data: { id: ACTOR, email: "identity@example.test", emailVerified: false, invoiceEmail: "DELIVERY@example.test", effectiveInvoiceEmail: "delivery@example.test" } });
    expect(h.cookie).not.toHaveBeenCalled(); expect(h.lookup).toHaveBeenCalledWith(actor().openId);
    expect(driver.trace).toEqual([]); expect(h.profileUpdate).not.toHaveBeenCalled();
  });
  it.each([false, true])("legacy delivery fallback does not change verified=%s", async emailVerified => {
    driver.set(ACTOR, { ...driver.row(), emailVerified, email: "LEGACY@example.test" });
    const response = await invoke("get", "/api/v1/me");
    expect(response.body.data).toMatchObject({ email: "LEGACY@example.test", emailVerified, invoiceEmail: null, effectiveInvoiceEmail: "legacy@example.test" });
    expect(driver.row().emailVerified).toBe(emailVerified); expect(driver.trace).toEqual([]);
  });
  it.each([undefined, "bad", ""])('GET missing/corrupt delivery projection (%s) is controlled 503', async invoiceEmail => {
    h.lookup.mockResolvedValue({ ...driver.row(), invoiceEmail });
    const response = await invoke("get", "/api/v1/me");
    expect(response.status).toBe(503); expect(response.body).toMatchObject({ data: null, error: { code: "SERVICE_UNAVAILABLE" } });
    expect(driver.trace).toEqual([]);
  });
  it("valid Cookie goes through the real auth middleware then same adapter", async () => {
    h.cookie.mockResolvedValue(driver.row()); const response = await patch(pair, { cookie: "synthetic_session" });
    expect(response.status).toBe(200); expect(h.verify).not.toHaveBeenCalled(); expect(h.lookup).not.toHaveBeenCalled();
    expect(h.cookie).toHaveBeenCalledWith(response.req); expect(h.profileUpdate).toHaveBeenCalledWith(ACTOR, pair);
    expect(driver.row().invoiceEmail).toBe("delivery@example.test");
    expect(response.res.cookie).not.toHaveBeenCalled(); expect(response.res.clearCookie).not.toHaveBeenCalled();
  });
  it.each(["anonymous", "invalidBearer", "inactiveBearer", "foreignBearer", "missingBearerRow", "inactiveCookie"])("%s cannot enter profile adapter", async mode => {
    let headers: Record<string, string> = { authorization: "Bearer synthetic_app_token" };
    if (mode === "anonymous") headers = {};
    if (mode === "invalidBearer") { h.verify.mockResolvedValue(null); h.cookie.mockResolvedValue(driver.row(OTHER)); }
    if (mode === "inactiveBearer") h.lookup.mockResolvedValue({ ...driver.row(), isActive: false });
    if (mode === "foreignBearer") h.lookup.mockResolvedValue(driver.row(OTHER));
    if (mode === "missingBearerRow") h.lookup.mockResolvedValue(null);
    if (mode === "inactiveCookie") { headers = { cookie: "synthetic_session" }; h.cookie.mockResolvedValue({ ...driver.row(), isActive: false }); }
    const response = await patch(pair, headers);
    expect(response.status).toBe(401); expect(response.nextCalls).toBe(0); expect(h.profileUpdate).not.toHaveBeenCalled(); expect(driver.trace).toEqual([]);
    if (mode === "invalidBearer") expect(h.cookie).not.toHaveBeenCalled();
  });
  it("authenticated Bearer wins over unrelated Cookie without forged client context", async () => {
    h.cookie.mockResolvedValue(driver.row(OTHER)); const response = await patch(pair, { authorization: "Bearer synthetic_app_token", cookie: "synthetic_other_session" });
    expect(response.status).toBe(200); expect(h.cookie).not.toHaveBeenCalled(); expect(h.profileUpdate).toHaveBeenCalledWith(ACTOR, pair); expect(driver.row(OTHER).invoiceEmail).toBeNull();
  });
});

describe("V414 actual REST PATCH delegates one production adapter transaction", () => {
  it("new pair/profile/company/prefs commit together after actor lock/readback and never update identity", async () => {
    const before = driver.row(); const other = driver.row(OTHER);
    const body = { ...pair, name: " after ", phone: "0911111111", defaultAddress: " new address ", defaultTaxId: " 12345678 ", defaultInvoiceTitle: " synthetic company ", notificationPrefs: { email: false } };
    const response = await patch(body);
    expect(response.status).toBe(200); expect(response.body).toEqual({ data: { success: true, id: ACTOR, invoiceEmail: "delivery@example.test", effectiveInvoiceEmail: "delivery@example.test" }, error: null, meta: {} });
    expect(h.profileUpdate).toHaveBeenCalledTimes(1); expect(h.profileUpdate).toHaveBeenCalledWith(ACTOR, body);
    expect(driver.factory).toHaveBeenCalledTimes(1); expect(operations()).toEqual(["begin", "lock", "update", "read", "commit"]);
    expect(updates()).toHaveLength(1); const sql = updates()[0].sql;
    expect(sql).toContain('"invoiceEmail" ='); expect(sql).toContain('"users"."id" ='); expect(sql).toContain('"users"."isActive" ='); expect(sql).toContain(" returning ");
    expect(sql.split(" where ")[0]).not.toMatch(/"(?:email|emailVerified|openId|passwordHash|role|permissions)" =/);
    expect(driver.row()).toMatchObject({ invoiceEmail: "delivery@example.test", name: "after", phone: "0911111111", defaultAddress: "new address", defaultTaxId: "12345678", defaultInvoiceTitle: "synthetic company", notificationPrefs: { email: false, line: false, other: true } });
    expect(driver.row(OTHER)).toEqual(other); untouchedIdentity(before);
  });
  it("legacy single email is delivery-only even when another identity owns that email", async () => {
    const before = driver.row(); driver.set(OTHER, { ...driver.row(OTHER), email: "delivery@example.test" });
    const response = await patch({ email: " DELIVERY@example.TEST " });
    expect(response.status).toBe(200); expect(response.body.data.invoiceEmail).toBe("delivery@example.test");
    expect(driver.row().invoiceEmail).toBe("delivery@example.test"); expect(operations()).toEqual(["begin", "lock", "update", "read", "commit"]); untouchedIdentity(before);
  });
  it.each([
    {}, null, [], { unknown: "x" }, { email: "bad" }, { invoiceEmail: "a@example.test" }, { confirmInvoiceEmail: "a@example.test" },
    { invoiceEmail: "a@example.test", confirmInvoiceEmail: "b@example.test" },
    { ...pair, email: "legacy@example.test" }, { ...pair, userId: OTHER }, { ...pair, actorId: OTHER }, { ...pair, id: OTHER },
    { ...pair, emailVerified: true }, { ...pair, openId: "forged" }, { ...pair, passwordHash: "forged" }, { ...pair, role: "admin" }, { ...pair, permissions: ["all"] },
    { notificationPrefs: { email: "true" } }, { notificationPrefs: { other: false } }, { notificationPrefs: null },
    { defaultTaxId: "12345678" }, { defaultInvoiceTitle: "synthetic company" },
    { defaultTaxId: "bad", defaultInvoiceTitle: "synthetic company" }, { defaultTaxId: "12345678", defaultInvoiceTitle: " " },
    { defaultTaxId: "", defaultInvoiceTitle: "synthetic company" },
  ])("strict invalid/forged/mixed/company body rejects before transaction (%j)", async body => {
    const before = driver.row(); const response = await patch(body);
    expect(response.status).toBe(400); expect(response.body).toMatchObject({ data: null, error: { code: "BAD_REQUEST" } });
    expect(driver.factory).not.toHaveBeenCalled(); expect(driver.trace).toEqual([]); expect(driver.row()).toEqual(before);
  });
  it("invalid company normalization retains exact client error, not unknown 500", async () => {
    const response = await patch({ defaultTaxId: "bad", defaultInvoiceTitle: "synthetic company" });
    expect(response.body.error).toEqual({ code: "BAD_REQUEST", message: "公司統一編號須為 8 碼數字" }); expect(response.status).toBe(400); expect(driver.trace).toEqual([]);
  });
  it("explicit blank company pair clears only company defaults", async () => {
    driver.set(ACTOR, { ...driver.row(), defaultTaxId: "12345678", defaultInvoiceTitle: "before company" });
    const before = driver.row(); const response = await patch({ defaultTaxId: " ", defaultInvoiceTitle: " " });
    expect(response.status).toBe(200); expect(driver.row()).toMatchObject({ defaultTaxId: "", defaultInvoiceTitle: "" }); untouchedIdentity(before);
  });
  it("unbound LINE preference aborts all mixed fields before any UPDATE", async () => {
    const before = driver.row(); const response = await patch({ ...pair, name: "blocked", notificationPrefs: { email: false, line: true } });
    expect(response.status).toBe(400); expect(operations()).toEqual(["begin", "lock", "rollback"]); expect(driver.row()).toEqual(before);
  });
  it("bound LINE preferences merge existing keys and allow later email-only merge", async () => {
    driver.set(ACTOR, { ...driver.row(), lineUserId: "synthetic_bound_line" });
    expect((await patch({ notificationPrefs: { line: true } })).status).toBe(200);
    expect((await patch({ notificationPrefs: { email: false } })).status).toBe(200);
    expect(driver.row().notificationPrefs).toEqual({ email: false, line: true, other: true }); expect(updates()).toHaveLength(2);
  });
  it.each(["inactive", "foreign", "missing"])("locked %s actor aborts before UPDATE even if auth had an active snapshot", async mode => {
    const before = driver.row();
    driver.controls.lockRow = mode === "inactive" ? { ...before, isActive: false } : mode === "foreign" ? driver.row(OTHER) : null;
    const response = await patch(pair);
    expect(response.status).toBe(403); expect(operations()).toEqual(["begin", "lock", "rollback"]); expect(driver.row()).toEqual(before); expect(driver.row(OTHER).invoiceEmail).toBeNull();
  });
  it.each([0, -1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1])("malformed trusted actor %s is rejected without transaction", async id => {
    h.verify.mockResolvedValue({ userId: id, openId: "synthetic_malformed" }); h.lookup.mockResolvedValue({ ...driver.row(), id });
    const response = await patch(pair); expect(response.status).toBe(401); expect(driver.trace).toEqual([]);
  });
  it("DB unavailable is controlled 503 and never reports success", async () => {
    h.profileUpdate.mockImplementation((id: number, body: unknown) => createAppProfileStore(async () => null).update(id, body));
    const response = await patch(pair); expect(response.status).toBe(503); expect(response.body.data).toBeNull(); expect(driver.trace).toEqual([]);
  });
  it.each(["returning", "reread"] as const)("%s missing/foreign/inactive actor never reports success or commits", async stage => {
    const before = driver.row();
    for (const invalid of [null, { ...before, id: OTHER }, { ...before, isActive: false }]) {
      driver.trace.length = 0;
      if (stage === "returning") driver.controls.returnedRow = invalid;
      else driver.controls.rereadRow = invalid;
      const response = await patch(pair);
      expect(response.status).toBe(403); expect(response.body.data).toBeNull(); expect(driver.row()).toEqual(before);
      expect(operations()).toEqual(stage === "returning" ? ["begin", "lock", "update", "rollback"] : ["begin", "lock", "update", "read", "rollback"]);
    }
  });
  it("RETURNING missing delivery field aborts even when same-TX reread has the intended value", async () => {
    const before = driver.row(); driver.controls.returnedRow = { ...before, invoiceEmail: undefined } as unknown as User;
    const response = await patch(pair); expect(response.status).toBe(503); expect(response.body.data).toBeNull(); expect(driver.row()).toEqual(before);
    expect(operations()).toEqual(["begin", "lock", "update", "read", "rollback"]);
  });
  it.each(["missingInvoiceProjection", "staleInvoice", "readError"])("%s readback withholds success and rolls back the mixed transaction", async mode => {
    const before = driver.row();
    if (mode === "readError") driver.controls.readError = true;
    else driver.controls.rereadRow = { ...before, invoiceEmail: mode === "missingInvoiceProjection" ? undefined : "stale@example.test" } as unknown as User;
    const response = await patch(pair);
    expect(response.status).toBe(mode === "readError" ? 500 : 503); expect(response.body.data).toBeNull(); expect(driver.row()).toEqual(before);
    expect(operations()).toEqual(["begin", "lock", "update", "read", "rollback"]); expect(updates()).toHaveLength(1);
    expect(JSON.stringify(response.body)).not.toContain("synthetic private");
  });
  it.each(["fail", "lost"] as const)("COMMIT %s withholds success, does not leak driver details and never retries", async mode => {
    driver.controls.commit = mode; const before = driver.row();
    const response = await patch({ ...pair, name: "new name", notificationPrefs: { email: false } });
    expect(response.status).toBe(500); expect(response.body.data).toBeNull(); expect(response.body.error.message).toContain("尚未確認");
    expect(JSON.stringify(response.body)).not.toContain("synthetic private"); expect(h.profileUpdate).toHaveBeenCalledTimes(1);
    expect(operations()).toEqual(["begin", "lock", "update", "read", "commit", "rollback"]); expect(updates()).toHaveLength(1);
    if (mode === "fail") expect(driver.row()).toEqual(before);
    else {
      expect(driver.row().invoiceEmail).toBe("delivery@example.test");
      const read = await invoke("get", "/api/v1/me"); expect(read.body.data.invoiceEmail).toBe("delivery@example.test");
      expect(updates()).toHaveLength(1); expect(h.profileUpdate).toHaveBeenCalledTimes(1);
    }
    untouchedIdentity(before);
  });
  it("response remains pending until the real adapter transaction commit acknowledges", async () => {
    let release!: () => void; driver.controls.commitGate = new Promise<void>(resolve => { release = resolve; });
    let resolved = false; const pending = patch(pair).then(value => { resolved = true; return value; });
    await vi.waitFor(() => expect(operations().at(-1)).toBe("commit"));
    expect(resolved).toBe(false); expect(driver.row().invoiceEmail).toBeNull();
    release(); expect((await pending).status).toBe(200); expect(driver.row().invoiceEmail).toBe("delivery@example.test");
  });
});

describe("V414 shipment REST effective delivery precondition preserves old LINE/Apple policy", () => {
  it.each(["line", "apple"])("unverified %s with independent delivery passes the existing policy", async loginMethod => {
    driver.set(ACTOR, { ...driver.row(), loginMethod, invoiceEmail: "delivery@example.test", email: null, emailVerified: false });
    const response = await shipment(); expect(response.status).toBe(200); expect(h.shipmentCreate).toHaveBeenCalledTimes(1);
    expect(h.shipmentCaller.mock.calls[0][0].user).toMatchObject({ id: ACTOR, invoiceEmail: "delivery@example.test", email: null, emailVerified: false });
    expect(h.shipmentCreate.mock.calls[0][0]).not.toHaveProperty("emailVerified"); expect(h.shipmentCreate.mock.calls[0][0]).not.toHaveProperty("userId"); expect(driver.trace).toEqual([]);
  });
  it.each(["line", "apple"])("%s uses legacy address only as delivery fallback regardless of verification", async loginMethod => {
    driver.set(ACTOR, { ...driver.row(), loginMethod, invoiceEmail: null, emailVerified: false });
    expect((await shipment()).status).toBe(200); expect(h.shipmentCreate).toHaveBeenCalledTimes(1); expect(driver.row().emailVerified).toBe(false);
  });
  it.each(["line", "apple"])("%s with neither delivery nor legacy address needs setup even if verified", async loginMethod => {
    driver.set(ACTOR, { ...driver.row(), loginMethod, invoiceEmail: null, email: null, emailVerified: true });
    const response = await shipment(); expect(response.status).toBe(428); expect(response.body.error.code).toBe("INVOICE_EMAIL_REQUIRED"); expect(h.shipmentCreate).not.toHaveBeenCalled();
  });
  it.each(["email", "google", null])("non-LINE/Apple %s keeps prior policy when projected delivery is null", async loginMethod => {
    driver.set(ACTOR, { ...driver.row(), loginMethod, invoiceEmail: null, email: null, emailVerified: false });
    expect((await shipment()).status).toBe(200); expect(h.shipmentCreate).toHaveBeenCalledTimes(1);
  });
  it.each(["line", "apple", "email", "google"])('missing delivery projection for %s is controlled 503 before downstream async work', async loginMethod => {
    h.lookup.mockResolvedValue({ ...driver.row(), loginMethod, invoiceEmail: undefined });
    const response = await shipment(); expect(response.status).toBe(503); expect(response.body.error.code).toBe("SERVICE_UNAVAILABLE");
    expect(h.paymentFlags).not.toHaveBeenCalled(); expect(h.settings).not.toHaveBeenCalled(); expect(h.shipmentCaller).not.toHaveBeenCalled(); expect(h.shipmentCreate).not.toHaveBeenCalled();
  });
  it("corrupt explicit delivery cannot fall back to a valid identity address", async () => {
    driver.set(ACTOR, { ...driver.row(), invoiceEmail: "bad" });
    const response = await shipment(); expect(response.status).toBe(503); expect(h.shipmentCreate).not.toHaveBeenCalled();
  });
});

describe("V414 new REST test semantic TypeScript validation", () => {
  it("typechecks this test as an explicit root using unmodified root TS compiler options (not global tsc acceptance)", () => {
    const configPath = fileURLToPath(new URL("../tsconfig.json", import.meta.url));
    const testPath = fileURLToPath(import.meta.url);
    const config = ts.readConfigFile(configPath, ts.sys.readFile);
    expect(config.error).toBeUndefined();
    const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, fileURLToPath(new URL("../", import.meta.url)));
    const program = ts.createProgram({ rootNames: [...parsed.fileNames, testPath], options: { ...parsed.options, incremental: false } });
    expect(program.getRootFileNames()).toContain(testPath);
    const source = program.getSourceFile(testPath);
    expect(source).toBeDefined();
    const diagnostics = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]
      .filter(d => d.category === ts.DiagnosticCategory.Error);
    expect(diagnostics.map(d => `${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, "\n")}`)).toEqual([]);
  }, 60000);
});
