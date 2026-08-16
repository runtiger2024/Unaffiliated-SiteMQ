CREATE TABLE "app_oauth_handoffs" (
	"id" serial PRIMARY KEY NOT NULL,
	"provider" varchar(16) NOT NULL,
	"stateHash" varchar(64) NOT NULL,
	"codeHash" varchar(64),
	"redirectUri" varchar(256) NOT NULL,
	"deviceName" varchar(128),
	"refCode" varchar(32),
	"userId" integer,
	"expiresAt" timestamp NOT NULL,
	"consumedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_oauth_handoffs_stateHash_unique" UNIQUE("stateHash"),
	CONSTRAINT "app_oauth_handoffs_codeHash_unique" UNIQUE("codeHash")
);
--> statement-breakpoint
CREATE INDEX "app_oauth_handoffs_provider_expiresAt_idx" ON "app_oauth_handoffs" USING btree ("provider","expiresAt");--> statement-breakpoint
CREATE INDEX "app_oauth_handoffs_userId_idx" ON "app_oauth_handoffs" USING btree ("userId","consumedAt");