import { spawnSync } from "node:child_process";

const stagingServiceId = "srv-d9umberm8hqs73d39kdg";
const renderApiKey = process.env.RENDER_API_KEY;

if (!renderApiKey) {
  throw new Error("RENDER_API_KEY is required for the isolated staging migration.");
}

async function renderJson(path) {
  const response = await fetch(`https://api.render.com/v1${path}`, {
    headers: { Authorization: `Bearer ${renderApiKey}` },
  });
  if (!response.ok) {
    throw new Error(`Render API request failed with HTTP ${response.status}.`);
  }
  return response.json();
}

const service = await renderJson(`/services/${stagingServiceId}`);
if (service.name !== "runpiggy-staging") {
  throw new Error("Refusing to migrate because the target is not the isolated staging service.");
}

const envVars = await renderJson(`/services/${stagingServiceId}/env-vars`);
const envByKey = new Map(envVars.map(item => [item.key, item.value]));
const stagingMode = envByKey.get("STAGING_MODE");
const stagingDatabaseUrl = envByKey.get("DATABASE_URL");

if (stagingMode !== "true") {
  throw new Error("Refusing to migrate because STAGING_MODE is not explicitly true.");
}
if (!stagingDatabaseUrl) {
  throw new Error("The isolated staging service does not expose DATABASE_URL to the authorized migration process.");
}

const result = spawnSync("pnpm", ["drizzle-kit", "migrate"], {
  cwd: process.cwd(),
  env: { ...process.env, DATABASE_URL: stagingDatabaseUrl },
  encoding: "utf8",
});

if (result.status !== 0) {
  const safeError = String(result.stderr || result.stdout || "Drizzle migration failed.")
    .replaceAll(stagingDatabaseUrl, "[REDACTED_DATABASE_URL]");
  throw new Error(safeError);
}

console.log("Isolated staging OAuth migration completed successfully; no production service or database was targeted.");
