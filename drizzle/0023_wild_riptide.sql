CREATE TABLE "shipment_status_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentId" integer NOT NULL,
	"userId" integer NOT NULL,
	"previousStatus" varchar(32),
	"status" varchar(32) NOT NULL,
	"source" varchar(32) NOT NULL,
	"actorUserId" integer,
	"reason" text,
	"metadata" json,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "shipmentStatusEvents_shipmentId_createdAt_idx" ON "shipment_status_events" USING btree ("shipmentId","createdAt");--> statement-breakpoint
CREATE INDEX "shipmentStatusEvents_userId_createdAt_idx" ON "shipment_status_events" USING btree ("userId","createdAt");