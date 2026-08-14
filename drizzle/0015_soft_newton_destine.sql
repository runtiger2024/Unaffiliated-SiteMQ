CREATE TABLE "app_push_devices" (
	"id" serial PRIMARY KEY NOT NULL,
	"userId" integer NOT NULL,
	"expoPushToken" varchar(256) NOT NULL,
	"platform" varchar(16) NOT NULL,
	"deviceName" varchar(128),
	"revokedAt" timestamp,
	"lastSeenAt" timestamp DEFAULT now() NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "app_push_devices_expoPushToken_unique" UNIQUE("expoPushToken")
);
--> statement-breakpoint
CREATE INDEX "app_push_devices_userId_idx" ON "app_push_devices" USING btree ("userId","revokedAt");