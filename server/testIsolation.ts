// All tests must opt into a dedicated local runner or mock DB helpers.
// Never retain a generic production/application database URL during Vitest.
delete process.env.DATABASE_URL;
for (const key of Object.keys(process.env)) {
  if (key.startsWith("PG") && key !== "PGTZ") delete process.env[key];
}
const explicitLocalQA = process.env.V394_MALL_POSTGRES_QA === "1" || process.env.V394_WAREHOUSE_POSTGRES_QA === "1";
if (!explicitLocalQA) {
  delete process.env.V394_TEST_DATABASE_URL;
} else {
  const value = process.env.V394_TEST_DATABASE_URL;
  if (!value) throw new Error("Explicit local QA requires a dedicated test connection");
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) || url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/v394_qa" || url.search || url.hash) {
    throw new Error("Tests refuse every database except the dedicated local QA target");
  }
}
const networkFetch = globalThis.fetch;
if (networkFetch) {
  globalThis.fetch = async (input, init) => {
    const value = input instanceof Request ? input.url : String(input);
    const url = new URL(value);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
      throw new Error("VITEST_EXTERNAL_HTTP_FORBIDDEN: mock external providers explicitly");
    }
    return networkFetch(input, init);
  };
}
