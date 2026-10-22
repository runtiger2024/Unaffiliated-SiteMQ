CREATE TABLE "notification_outbox" (
	"id" serial PRIMARY KEY NOT NULL,
	"notificationId" integer NOT NULL,
	"userId" integer NOT NULL,
	"lineUserId" varchar(128) NOT NULL,
	"event" varchar(64) NOT NULL,
	"message" text NOT NULL,
	"actionUrl" text,
	"status" varchar(16) DEFAULT 'PENDING' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"availableAt" timestamp DEFAULT now() NOT NULL,
	"lockedAt" timestamp,
	"sentAt" timestamp,
	"lastError" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "notificationOutbox_status_availableAt_idx" ON "notification_outbox" USING btree ("status","availableAt");--> statement-breakpoint
CREATE INDEX "notificationOutbox_userId_createdAt_idx" ON "notification_outbox" USING btree ("userId","createdAt");--> statement-breakpoint
CREATE UNIQUE INDEX "notificationOutbox_notificationId_unique" ON "notification_outbox" USING btree ("notificationId");