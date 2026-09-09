import { Router } from "express";

/**
 * iOS Universal Links domain-association document.
 *
 * This endpoint must be served as JSON without authentication or redirects.
 * Only the LINE OAuth completion route is associated with the client App, so
 * ordinary website links remain in the browser.
 */
export const appleAppSiteAssociationRouter = Router();

const AASA_DOCUMENT = {
  applinks: {
    details: [
      {
        appIDs: ["V2NGGZ65S8.com.runpiggy.client"],
        components: [{ "/": "/line-auth/complete" }],
      },
    ],
  },
};

function sendAssociationDocument(_req: unknown, res: { type: (contentType: string) => unknown; setHeader: (name: string, value: string) => unknown; status: (code: number) => { json: (body: unknown) => unknown } }) {
  res.type("application/json");
  res.setHeader("Cache-Control", "public, max-age=300");
  return res.status(200).json(AASA_DOCUMENT);
}

// Apple supports both paths. Keep the root path for older verification clients
// and the .well-known path for current iOS Universal Link verification.
appleAppSiteAssociationRouter.get("/.well-known/apple-app-site-association", sendAssociationDocument);
appleAppSiteAssociationRouter.get("/apple-app-site-association", sendAssociationDocument);

