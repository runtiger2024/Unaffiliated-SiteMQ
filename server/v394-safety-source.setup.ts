import { vi } from "vitest";
import net from "node:net";
// Runs before product imports; only keys are inspected, never credential values.
delete process.env.DATABASE_URL;
delete process.env.V394_TEST_DATABASE_URL;
for (const key of Object.keys(process.env)) {
  if (/^(PG|POSTGRES|POSTGRESQL)/i.test(key) || /DATABASE_URL$/i.test(key)) delete process.env[key];
}
globalThis.fetch = async () => { throw new Error("V394_SOURCE_EXTERNAL_HTTP_FORBIDDEN"); };
vi.spyOn(net.Socket.prototype, "connect").mockImplementation(() => { throw new Error("V394_SOURCE_SOCKET_FORBIDDEN"); });
vi.mock("pg", () => ({ Pool: class { constructor() { throw new Error("V394_SOURCE_PG_FORBIDDEN"); } }, Client: class { constructor() { throw new Error("V394_SOURCE_PG_FORBIDDEN"); } } }));
vi.mock("/home/ubuntu/piggy-code-review/server/db/core.ts", () => ({ getDb: () => { throw new Error("V394_SOURCE_DB_CORE_FORBIDDEN"); }, withTransaction: () => { throw new Error("V394_SOURCE_DB_CORE_FORBIDDEN"); } }));
