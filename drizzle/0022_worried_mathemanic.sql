CREATE TABLE "shipment_boxes" (
	"id" serial PRIMARY KEY NOT NULL,
	"shipmentId" integer NOT NULL,
	"packageId" integer NOT NULL,
	"sourceBoxNumber" integer NOT NULL,
	"displaySequence" integer NOT NULL,
	"shipmentBoxNo" varchar(80) NOT NULL,
	"length" real,
	"width" real,
	"height" real,
	"weight" real,
	"cbm" real,
	"type" varchar(32),
	"remark" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "shipment_number_counters" (
	"taipeiBusinessDate" varchar(10) PRIMARY KEY NOT NULL,
	"lastSequence" integer NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "numberScheme" varchar(32);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "taipeiBusinessDate" varchar(10);--> statement-breakpoint
ALTER TABLE "shipments" ADD COLUMN "dailySequence" integer;--> statement-breakpoint
CREATE INDEX "shipmentBoxes_shipmentId_idx" ON "shipment_boxes" USING btree ("shipmentId");--> statement-breakpoint
CREATE INDEX "shipmentBoxes_packageId_idx" ON "shipment_boxes" USING btree ("packageId");--> statement-breakpoint
CREATE UNIQUE INDEX "shipmentBoxes_shipment_displaySequence_unique" ON "shipment_boxes" USING btree ("shipmentId","displaySequence");--> statement-breakpoint
CREATE UNIQUE INDEX "shipmentBoxes_shipmentBoxNo_unique" ON "shipment_boxes" USING btree ("shipmentBoxNo");--> statement-breakpoint
CREATE UNIQUE INDEX "shipments_taipeiBusinessDate_dailySequence_unique" ON "shipments" USING btree ("taipeiBusinessDate","dailySequence");