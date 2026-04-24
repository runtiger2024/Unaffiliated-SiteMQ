ALTER TABLE "payments" ADD COLUMN "newebpayTradeNo" varchar(64);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "newebpayResponse" json;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "paymentGateway" varchar(32) DEFAULT 'ecpay';