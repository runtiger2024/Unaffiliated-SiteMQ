ALTER TYPE "public"."payment_method" ADD VALUE 'sinopac_credit';--> statement-breakpoint
ALTER TYPE "public"."payment_method" ADD VALUE 'sinopac_vacc';--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "sinopacPayToken" varchar(128);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "sinopacResponse" json;