import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");
describe("warehouse password entry security contract (supersedes V327 bootstrap)", () => {
  it("web and native entry share bcrypt/rate limits and never provision during login", () => {
    const source = read("server/routers/public.ts"), service = read("server/services/managementPasswordLogin.ts");
    const section = source.slice(source.indexOf('warehousePasswordLogin: publicProcedure'), source.indexOf('warehouseChangePassword: protectedProcedure'));
    expect(section).toContain('authenticateManagementPassword');
    expect(section).toContain('issueAppTokens(user');
    expect(section).not.toContain('ensureWarehousePasswordUser(');
    expect(source).not.toContain('WAREHOUSE_INITIAL_PASSWORD');
    expect(service).toContain('bcrypt.compare(password, user.passwordHash)');
    expect(service).toContain('managementPassword:ip:');
    expect(service).toContain('managementPassword:account:');
  });
  it("authorized provisioning uses scoped role=user without fixed/global default", () => {
    const source = read('server/services/warehouseAccountProvisioning.ts');
    expect(source).toContain('role: "user"');
    expect(source).toContain('warehouse_scope:${id}');
    expect(source).toContain('requireAccountManager');
    expect(source).toContain('bcrypt.hash(input.password, 12)');
    expect(source).toContain('existingUserId');
  });
  it("current public app exposes password input; warehouse work uses authorized web entry", () => {
    const login=read('../app/app/login.tsx'), api=read('../app/src/api/client.ts');
    expect(login).toContain('使用帳號密碼登入');expect(login).toContain('secureTextEntry');
    expect(login).toContain('管理員／倉庫作業（授權網站）');expect(login).toContain('https://run-piggy.com/admin');
    expect(api).toContain('/api/auth/native/login');expect(api).toContain('scope: ticket');
    expect(read('client/src/components/AdminDashboardLayout.tsx')).toContain('<ManagementPasswordLogin />');
  });
});
