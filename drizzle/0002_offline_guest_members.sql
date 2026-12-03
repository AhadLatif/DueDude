ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_guest" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_identity_state_check" CHECK ((("users"."email" IS NOT NULL AND "users"."is_guest" = false AND "users"."deleted_at" IS NULL) OR ("users"."email" IS NULL AND ("users"."is_guest" = true OR "users"."deleted_at" IS NOT NULL))));