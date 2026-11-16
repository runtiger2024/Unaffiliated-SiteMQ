#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { parse } from "dotenv";

// Read only the explicitly authorized private file; never source a shell file,
// inherit DATABASE_URL, accept CLI URL overrides, or print connection secrets.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let connection;
try {
  const values = parse(readFileSync("/tmp/v394-isolated-db.env", "utf8"));
  connection = values.V394_TEST_DATABASE_URL;
  if (!connection) throw new Error("missing");
  const u = new URL(connection);
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    u.hostname !== "127.0.0.1" ||
    u.port !== "5432" ||
    u.pathname !== "/v394_qa" ||
    u.search ||
    u.hash
  )
    throw new Error("unauthorized");
} catch {
  console.error(
    "Refused: dedicated private V394_TEST_DATABASE_URL must target exactly 127.0.0.1:5432/v394_qa. No fallback."
  );
  process.exit(2);
}
const env = {
  PATH: process.env.PATH ?? "/usr/bin:/bin",
  HOME: process.env.HOME ?? "/home/ubuntu",
  NODE_ENV: "test",
  TZ: "UTC",
  V394_MALL_POSTGRES_QA: "1",
  V394_TEST_DATABASE_URL: connection,
};
const child = spawn(
  process.execPath,
  [
    path.join(root, "node_modules/vitest/vitest.mjs"),
    "run",
    "server/v394-mall-postgres.test.ts",
    "--maxWorkers=1",
    "--minWorkers=1",
    "--reporter=verbose",
  ],
  { cwd: root, env, stdio: "inherit" }
);
const timer = setTimeout(() => {
  // SIGTERM permits Vitest cleanup. The suite has a shorter internal timeout.
  console.error("V394 mall QA runner exceeded its finite 150-second budget.");
  child.kill("SIGTERM");
}, 150000);
child.on("error", () => {
  clearTimeout(timer);
  console.error("Unable to start local Vitest runner.");
  process.exitCode = 2;
});
child.on("exit", (code, signal) => {
  clearTimeout(timer);
  process.exitCode = signal ? 2 : (code ?? 2);
});
