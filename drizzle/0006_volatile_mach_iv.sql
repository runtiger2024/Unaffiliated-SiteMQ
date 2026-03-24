CREATE TABLE "line_push_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"event" varchar(64) NOT NULL,
	"title" varchar(128) NOT NULL,
	"body" text NOT NULL,
	"isAdminTarget" boolean DEFAULT false NOT NULL,
	"isEnabled" boolean DEFAULT true NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "line_push_templates_event_unique" UNIQUE("event")
);
--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "billingCategory" varchar(64);--> statement-breakpoint
ALTER TABLE "packages" ADD COLUMN "claimReviewStatus" varchar(32);--> statement-breakpoint
CREATE INDEX "linePushTemplates_event_idx" ON "line_push_templates" USING btree ("event");