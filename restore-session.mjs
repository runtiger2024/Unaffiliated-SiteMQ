import 'dotenv/config';
import { SignJWT } from 'jose';

const JWT_SECRET = process.env.JWT_SECRET;
const APP_ID = process.env.VITE_APP_ID;

// Admin user info from database
const ADMIN_OPEN_ID = process.argv[2];
const ADMIN_NAME = process.argv[3] || 'Admin';

if (!JWT_SECRET) {
  console.error('Missing JWT_SECRET');
  process.exit(1);
}
if (!APP_ID) {
  console.error('Missing VITE_APP_ID');
  process.exit(1);
}
if (!ADMIN_OPEN_ID) {
  console.error('Usage: node restore-session.mjs <openId> <name>');
  process.exit(1);
}

const secretKey = new TextEncoder().encode(JWT_SECRET);

const token = await new SignJWT({
  openId: ADMIN_OPEN_ID,
  appId: APP_ID,
  name: ADMIN_NAME,
})
  .setProtectedHeader({ alg: 'HS256' })
  .setExpirationTime('365d')
  .sign(secretKey);

console.log(token);
