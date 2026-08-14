CREATE TABLE "app_refresh_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"familyId" varchar(64) NOT NULL,
	"deviceName" varchar(128),
	"expiresAt" timestamp NOT NULL,
	"revokedAt" timestamp,
	"lastUsedAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_refresh_tokens_tokenHash_unique" UNIQUE("tokenHash")
);
--> statement-breakpoint
CREATE INDEX "app_refresh_tokens_userId_idx" ON "app_refresh_tokens" USING btree ("userId","revokedAt");--> statement-breakpoint
CREATE INDEX "app_refresh_tokens_familyId_idx" ON "app_refresh_tokens" USING btree ("familyId");--> statement-breakpoint
CREATE INDEX "app_refresh_tokens_expiresAt_idx" ON "app_refresh_tokens" USING btree ("expiresAt");