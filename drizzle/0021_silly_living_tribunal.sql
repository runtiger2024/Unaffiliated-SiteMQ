CREATE TABLE "content_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"reporterId" integer NOT NULL,
	"targetType" varchar(16) NOT NULL,
	"targetId" integer NOT NULL,
	"reason" varchar(32) NOT NULL,
	"details" text,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"reviewedBy" integer,
	"reviewedAt" timestamp,
	"resolutionNote" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_blocks" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"blockedUserId" integer NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "isHidden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "comments" ADD COLUMN "moderationReason" text;--> statement-breakpoint
CREATE UNIQUE INDEX "contentReports_reporter_target_unique" ON "content_reports" USING btree ("reporterId","targetType","targetId");--> statement-breakpoint
CREATE INDEX "contentReports_status_createdAt_idx" ON "content_reports" USING btree ("status","createdAt");--> statement-breakpoint
CREATE INDEX "contentReports_target_idx" ON "content_reports" USING btree ("targetType","targetId");--> statement-breakpoint
CREATE UNIQUE INDEX "userBlocks_user_blocked_unique" ON "user_blocks" USING btree ("userId","blockedUserId");--> statement-breakpoint
CREATE INDEX "userBlocks_userId_idx" ON "user_blocks" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "userBlocks_blockedUserId_idx" ON "user_blocks" USING btree ("blockedUserId");