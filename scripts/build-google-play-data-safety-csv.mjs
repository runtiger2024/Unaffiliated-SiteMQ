import { readFile, writeFile } from "node:fs/promises";

const source = "/home/ubuntu/Downloads/data_safety_export.csv";
const output = "/home/ubuntu/Downloads/runpiggy_data_safety_draft.csv";

function parseCsvLine(line) {
  const values = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (quoted && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      values.push(value);
      value = "";
    } else {
      value += character;
    }
  }
  values.push(value);
  return values;
}

function serializeCsv(values) {
  return values
    .map(value => {
      const text = String(value ?? "");
      return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    })
    .join(",");
}

const raw = await readFile(source, "utf8");
const rows = raw.trimEnd().split(/\r?\n/).map(parseCsvLine);
const updates = new Map();

function set(questionId, responseId = "", value = "true") {
  updates.set(`${questionId}\u0000${responseId}`, value);
}

const personal = ["PSL_NAME", "PSL_EMAIL", "PSL_USER_ACCOUNT", "PSL_ADDRESS", "PSL_PHONE"];
const financial = [
  "PSL_CREDIT_DEBIT_BANK_ACCOUNT_NUMBER",
  "PSL_PURCHASE_HISTORY",
  "PSL_OTHER",
];
const media = ["PSL_PHOTOS"];
const activity = ["PSL_USER_INTERACTION"];
const userGenerated = ["PSL_USER_GENERATED_CONTENT"];

function configure(type, { shared, optional, collectionPurposes, sharingPurposes }) {
  const prefix = `PSL_DATA_USAGE_RESPONSES:${type}:`;
  set(`${prefix}PSL_DATA_USAGE_COLLECTION_AND_SHARING`, "PSL_DATA_USAGE_ONLY_COLLECTED");
  if (shared) set(`${prefix}PSL_DATA_USAGE_COLLECTION_AND_SHARING`, "PSL_DATA_USAGE_ONLY_SHARED");
  set(`${prefix}PSL_DATA_USAGE_EPHEMERAL`, "", "false");
  set(
    `${prefix}DATA_USAGE_USER_CONTROL`,
    optional ? "PSL_DATA_USAGE_USER_CONTROL_OPTIONAL" : "PSL_DATA_USAGE_USER_CONTROL_REQUIRED"
  );
  for (const purpose of collectionPurposes) {
    set(`${prefix}DATA_USAGE_COLLECTION_PURPOSE`, purpose);
  }
  for (const purpose of sharingPurposes) {
    set(`${prefix}DATA_USAGE_SHARING_PURPOSE`, purpose);
  }
}

for (const type of personal) {
  configure(type, {
    shared: true,
    optional: false,
    collectionPurposes: ["PSL_APP_FUNCTIONALITY", "PSL_ACCOUNT_MANAGEMENT"],
    sharingPurposes: ["PSL_APP_FUNCTIONALITY"],
  });
}

for (const type of financial) {
  configure(type, {
    shared: true,
    optional: false,
    collectionPurposes: ["PSL_APP_FUNCTIONALITY"],
    sharingPurposes: ["PSL_APP_FUNCTIONALITY"],
  });
}

for (const type of media) {
  configure(type, {
    shared: true,
    optional: true,
    collectionPurposes: ["PSL_APP_FUNCTIONALITY"],
    sharingPurposes: ["PSL_APP_FUNCTIONALITY"],
  });
}

for (const type of activity) {
  configure(type, {
    shared: false,
    optional: false,
    collectionPurposes: ["PSL_ANALYTICS", "PSL_FRAUD_PREVENTION_SECURITY"],
    sharingPurposes: [],
  });
}

for (const type of userGenerated) {
  configure(type, {
    shared: true,
    optional: true,
    collectionPurposes: ["PSL_APP_FUNCTIONALITY", "PSL_FRAUD_PREVENTION_SECURITY"],
    sharingPurposes: ["PSL_APP_FUNCTIONALITY"],
  });
}

let changed = 0;
let matched = 0;
const matchedKeys = new Set();
for (let index = 1; index < rows.length; index += 1) {
  const row = rows[index];
  const key = `${row[0]}\u0000${row[1]}`;
  if (updates.has(key)) {
    row[2] = updates.get(key);
    matched += 1;
    matchedKeys.add(key);
    changed += 1;
  }
}

const expected = updates.size;
if (matched !== expected) {
  const missing = [...updates.keys()]
    .filter(key => !matchedKeys.has(key))
    .map(key => key.replace("\u0000", " | "));
  throw new Error(
    `CSV 欄位不完整：預期更新 ${expected} 筆，實際找到 ${matched} 筆。缺少：${missing.join("；")}`
  );
}

await writeFile(output, `${rows.map(serializeCsv).join("\n")}\n`, "utf8");
console.log(`Data Safety 草稿已產生：${output}（${changed} 項官方欄位）`);
