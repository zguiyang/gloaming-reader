ALTER TABLE "llm_model" ADD COLUMN "is_default" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "llm_model_provider_default_uidx" ON "llm_model" USING btree ("provider_id") WHERE "is_default" = true;
