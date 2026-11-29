DROP INDEX "expenses_group_date_idx";--> statement-breakpoint
DROP INDEX "expenses_group_category_idx";--> statement-breakpoint
DROP INDEX "settlements_group_date_idx";--> statement-breakpoint
CREATE INDEX "expenses_active_payer_group_idx" ON "expenses" USING btree ("paid_by","group_id") WHERE "expenses"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "expenses_deleted_group_idx" ON "expenses" USING btree ("group_id","deleted_at" DESC NULLS LAST) WHERE "expenses"."deleted_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "settlements_active_payer_group_idx" ON "settlements" USING btree ("paid_by","group_id") WHERE "settlements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "settlements_active_receiver_group_idx" ON "settlements" USING btree ("paid_to","group_id") WHERE "settlements"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "settlements_deleted_group_idx" ON "settlements" USING btree ("group_id","deleted_at" DESC NULLS LAST) WHERE "settlements"."deleted_at" IS NOT NULL;