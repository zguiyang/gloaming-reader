CREATE TABLE "waffo_product_config" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"product_pro_monthly" text NOT NULL,
	"product_pro_yearly" text NOT NULL,
	"product_max_monthly" text NOT NULL,
	"product_max_yearly" text NOT NULL,
	"updated_by" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
