import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import { TRPCError } from "@trpc/server";
import { sdk } from "./sdk";
import { verifyAppAccessToken } from "./appJwt";
import { getUserByOpenId } from "../db";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: User | null = null;

  try { user = await sdk.authenticateRequest(opts.req); } catch { user = null; }

  const authorization = opts.req.headers.authorization;
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) {
    const claims = await verifyAppAccessToken(bearer);
    const bearerUser = claims ? await getUserByOpenId(claims.openId) : null;
    if (!bearerUser || !claims || bearerUser.id !== claims.userId || !bearerUser.isActive) {
      // Access tokens are intentionally short-lived.  Use an explicit 401 so
      // native clients can exchange their still-valid refresh token instead of
      // receiving a non-recoverable internal-error response.
      throw new TRPCError({ code: "UNAUTHORIZED", message: "App 登入憑證已失效，正在重新驗證" });
    }
    // 原生 App 明確附上的 Bearer 為權威身分。LINE WebBrowser callback 可能留下
    // 網站 cookie；不可讓該 cookie 阻擋 App 的本人資料更新或集運流程。
    user = bearerUser;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
