ALTER TABLE "app_oauth_handoffs" ADD COLUMN "oauthVerifier" varchar(256);--> statement-breakpoint
ALTER TABLE "app_oauth_handoffs" ADD COLUMN "oauthNonce" varchar(256);