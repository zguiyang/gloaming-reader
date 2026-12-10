CREATE TABLE "plan_quota_config" (
	"plan_id" text PRIMARY KEY NOT NULL,
	"ai_messages_per_day" integer NOT NULL,
	"tts_characters_per_day" integer NOT NULL,
	"tts_characters_per_month" integer NOT NULL,
	"max_books" integer NOT NULL,
	"updated_by" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
INSERT INTO "plan_quota_config" ("plan_id", "ai_messages_per_day", "tts_characters_per_day", "tts_characters_per_month", "max_books") VALUES
	('free', 20, 15000, 60000, 20),
	('pro', 300, 50000, 200000, 300),
	('max', 1000, 100000, 500000, 1000)
ON CONFLICT ("plan_id") DO NOTHING;
--> statement-breakpoint
CREATE TABLE "subscription" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"plan" text NOT NULL,
	"status" text NOT NULL,
	"provider" text NOT NULL,
	"provider_customer_id" text,
	"provider_subscription_id" text,
	"current_period_start" timestamp,
	"current_period_end" timestamp,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_user_id_uidx" ON "subscription" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX "subscription_updated_at_idx" ON "subscription" USING btree ("updated_at");
--> statement-breakpoint
CREATE TABLE "billing_event" (
	"id" text PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"external_event_id" text NOT NULL,
	"event_type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "billing_event_provider_external_event_uidx" ON "billing_event" USING btree ("provider", "external_event_id");
