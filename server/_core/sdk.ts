/**
 * Self-contained JWT session manager.
 * Replaces the Manus OAuth SDK with a standalone jose-based implementation.
 * No external OAuth service required — works with any deployment (Render, etc.).
 */
import { SignJWT, jwtVerify } from "jose";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { ENV } from "./env";
import * as db from "../db";
import type { User } from "../../drizzle/schema";

export type SessionPayload = {
  openId: string;
  name: string;
};

function getSecret(): Uint8Array {
  const secret = ENV.cookieSecret;
  if (!secret) throw new Error("JWT_SECRET is not configured");
  return new TextEncoder().encode(secret);
}

class SDKServer {
  private parseCookies(cookieHeader: string | undefined): Map<string, string> {
    if (!cookieHeader) return new Map();
    return new Map(Object.entries(parseCookieHeader(cookieHeader)).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string"
    ));
  }

  /**
   * Create a signed JWT session token for a user.
   * @param openId  User's unique identifier (LINE userId or email-based UUID)
   * @param options Optional: expiresInMs, name
   */
  async createSessionToken(
    openId: string,
    options: { expiresInMs?: number; name?: string } = {}
  ): Promise<string> {
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((Date.now() + expiresInMs) / 1000);
    return new SignJWT({ openId, name: options.name ?? "" })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuedAt()
      .setExpirationTime(expirationSeconds)
      .sign(getSecret());
  }

  /**
   * Verify a JWT session token.
   * Returns the payload or null if invalid/expired.
   */
  async verifySession(
    cookieValue: string | undefined | null
  ): Promise<SessionPayload | null> {
    if (!cookieValue) return null;
    try {
      const { payload } = await jwtVerify(cookieValue, getSecret(), {
        algorithms: ["HS256"],
      });
      const { openId, name } = payload as Record<string, unknown>;
      if (typeof openId !== "string" || !openId) return null;
      return { openId, name: typeof name === "string" ? name : "" };
    } catch {
      return null;
    }
  }

  /**
   * Authenticate an Express request via session cookie.
   * Returns the User record from the database, or throws if unauthenticated.
   */
  async authenticateRequest(req: Request): Promise<User> {
    const cookies = this.parseCookies(req.headers.cookie);
    const sessionCookie = cookies.get(COOKIE_NAME);
    const session = await this.verifySession(sessionCookie);

    if (!session) {
      throw new Error("Invalid or missing session");
    }

    const user = await db.getUserByOpenId(session.openId);
    if (!user || !user.isActive) {
      throw new Error("User not found");
    }

    // Update last signed-in timestamp asynchronously
    db.upsertUser({ openId: user.openId, lastSignedIn: new Date() }).catch(
      (err) => console.error("[Auth] Failed to update lastSignedIn:", err)
    );

    return user;
  }
}

export const sdk = new SDKServer();
