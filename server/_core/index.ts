import "dotenv/config";
import express from "express";
import { createServer } from "http";
import net from "net";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { uploadRouter } from "../uploadRoute";
import { ecpayCallbackRouter } from "../ecpayCallback";
import { newebpayCallbackRouter } from "../newebpayCallback";
import { sinopacCallbackRouter } from "../sinopacCallback";
import { lineCallbackRouter } from "../lineCallback";
import { googleCallbackRouter } from "../googleCallback";
import { assetlinksRouter } from "../assetlinksRoute";
import { appleAppSiteAssociationRouter } from "../appleAppSiteAssociationRoute";
import { appApiRouter } from "../appApiRoute";
import { appPaymentHandoffRouter } from "../appPaymentHandoffRoute";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { ensureProductionShipmentNumberingSchema } from "../services/shipmentNumberingSchema";
import { ensureProductionShipmentLifecycleSchema } from "../services/shipmentLifecycleSchema";
import { notificationOutboxScheduledHandler } from "../scheduled/notificationOutbox";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  // V381: Deploy-safe, idempotent schema verification for new shipment numbers.
  // This runs only in production and never alters historic shipments.
  await ensureProductionShipmentNumberingSchema();
  // V384: additive event/outbox structures for lifecycle history and reliable
  // notification retries. Historic shipments, finance and invoices are intact.
  await ensureProductionShipmentLifecycleSchema();

  const app = express();
  const server = createServer(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // Public, non-sensitive liveness probe for hosting platforms and operations checks.
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      status: "ok",
      environment: process.env.NODE_ENV ?? "development",
      timestamp: new Date().toISOString(),
    });
  });
  // OAuth callback under /api/oauth/callback
  registerOAuthRoutes(app);

  // DEV ONLY: Session restore endpoint for testing
  if (process.env.NODE_ENV === "development") {
    const { sdk: devSdk } = await import("./sdk");
    const { getSessionCookieOptions: devCookieOpts } = await import("./cookies");
    const { COOKIE_NAME: DEV_COOKIE_NAME, ONE_YEAR_MS: DEV_ONE_YEAR_MS } = await import("@shared/const");
    app.get("/api/dev-restore-session", async (req, res) => {
      const openId = req.query.openId as string;
      const name = req.query.name as string;
      if (!openId || !name) return res.status(400).json({ error: "Missing openId or name" });
      try {
        const token = await devSdk.createSessionToken(openId, { name, expiresInMs: DEV_ONE_YEAR_MS });
        const opts = devCookieOpts(req);
        res.cookie(DEV_COOKIE_NAME, token, { ...opts, maxAge: DEV_ONE_YEAR_MS });
        res.json({ success: true });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  }
  // File upload endpoint
  app.use(uploadRouter);
  // ECPay callback endpoints
  app.use(ecpayCallbackRouter);
  // NewebPay callback endpoints
  app.use(newebpayCallbackRouter);
  // Sinopac (豐收款) callback endpoints
  app.use(sinopacCallbackRouter);
  // LINE OAuth callback
  app.use(lineCallbackRouter);
  // Google native OAuth callback: Google returns to HTTPS, then a short-lived handoff deep-links to App.
  app.use(googleCallbackRouter);
  // TWA domain verification (Android APP)
  app.use(assetlinksRouter);
  // iOS Universal Link verification. This must be registered before the SPA
  // fallback so Apple receives JSON rather than index.html.
  app.use(appleAppSiteAssociationRouter);
  // Short-lived signed browser form handoff for native ECPay and NewebPay checkout.
  app.use(appPaymentHandoffRouter);
  app.use(appApiRouter);
  // External, token-protected cron drains durable LINE notification jobs. This
  // sits before SPA/static fallthrough and contains no in-process timer.
  app.post("/api/scheduled/notification-outbox", notificationOutboxScheduledHandler);
  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
