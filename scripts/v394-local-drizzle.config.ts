import { defineConfig } from "drizzle-kit";

const connection = process.env.V394_TEST_DATABASE_URL;
if (!connection) throw new Error("V394_TEST_DATABASE_URL is required for isolated tests");
const url = new URL(connection);
if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/v394_qa") {
  throw new Error("V394 tests refuse every database except 127.0.0.1:5432/v394_qa");
}
export default defineConfig({
  dialect: "postgresql",
  schema: "/home/ubuntu/piggy-code-review/drizzle/schema.ts",
  out: "/tmp/v394-local-schema-migrations",
  dbCredentials: { url: connection },
  verbose: false,
  strict: true,
});
