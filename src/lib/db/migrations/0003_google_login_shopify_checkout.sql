ALTER TABLE "admin_users" ADD COLUMN "google_sub" text;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "shopify_variant_id" text;--> statement-breakpoint
ALTER TABLE "admin_users" ADD CONSTRAINT "admin_users_google_sub_unique" UNIQUE("google_sub");