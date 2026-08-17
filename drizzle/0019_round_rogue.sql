ALTER TABLE "app_oauth_handoffs" ADD COLUMN "intent" varchar(24) DEFAULT 'login' NOT NULL;--> statement-breakpoint
ALTER TABLE "app_oauth_handoffs" ADD COLUMN "initiatorUserId" integer;--> statement-breakpoint
CREATE INDEX "app_oauth_handoffs_initiatorUserId_idx" ON "app_oauth_handoffs" USING btree ("initiatorUserId","expiresAt");