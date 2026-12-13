CREATE TABLE "waffo_product_config" (
	"id" text PRIMARY KEY NOT NULL,
	"store_id" text NOT NULL,
	"updated_by" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
