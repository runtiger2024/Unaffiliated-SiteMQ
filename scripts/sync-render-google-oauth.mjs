const serviceId = "srv-d4a276qdbo4c73c3fa90";
const baseUrl = "https://api.render.com/v1";
const keys = [
  "GOOGLE_OAUTH_ANDROID_CLIENT_ID",
  "GOOGLE_OAUTH_IOS_CLIENT_ID",
  "GOOGLE_OAUTH_WEB_CLIENT_ID",
  "GOOGLE_OAUTH_WEB_CLIENT_SECRET",
];

if (!process.env.RENDER_API_KEY) throw new Error("RENDER_API_KEY 未設定");
for (const key of keys) {
  if (!process.env[key]) throw new Error(`${key} 未設定，拒絕同步`);
}

for (const key of keys) {
  const response = await fetch(`${baseUrl}/services/${serviceId}/env-vars/${key}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${process.env.RENDER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ value: process.env[key] }),
  });
  if (!response.ok) throw new Error(`${key} 同步失敗（HTTP ${response.status}）`);
  console.log(`${key}=updated`);
}
