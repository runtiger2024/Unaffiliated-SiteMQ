import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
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
      throw new Error("Invalid App Bearer token");
    }
    if (user && user.id !== bearerUser.id) {
      throw new Error("Cookie and Bearer identities conflict");
    }
    user = user ?? bearerUser;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
