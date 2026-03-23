ALTER TABLE "users" ADD COLUMN "passwordResetToken" varchar(128);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "passwordResetExpiry" timestamp;