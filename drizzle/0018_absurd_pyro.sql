CREATE TABLE "user_external_identities" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"provider" varchar(32) NOT NULL,
	"subject" varchar(255) NOT NULL,
	"emailAtVerification" varchar(320),
	"emailVerified" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"lastUsedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "user_external_identities_provider_subject_unique" ON "user_external_identities" USING btree ("provider","subject");--> statement-breakpoint
CREATE UNIQUE INDEX "user_external_identities_user_provider_unique" ON "user_external_identities" USING btree ("userId","provider");--> statement-breakpoint
CREATE INDEX "user_external_identities_userId_idx" ON "user_external_identities" USING btree ("userId");