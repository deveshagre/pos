CREATE TYPE "public"."dining_table_status" AS ENUM('available', 'occupied', 'reserved', 'blocked');--> statement-breakpoint
CREATE TABLE "dining_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"floor_id" uuid NOT NULL,
	"table_number" varchar(32) NOT NULL,
	"name" varchar(120),
	"capacity" integer NOT NULL,
	"status" "dining_table_status" DEFAULT 'available' NOT NULL,
	"description" text,
	"qr_code_identifier" varchar(128),
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dining_tables_outlet_number_unique" UNIQUE("outlet_id","table_number"),
	CONSTRAINT "dining_tables_capacity_positive" CHECK ("dining_tables"."capacity" >= 1),
	CONSTRAINT "dining_tables_display_order_non_negative" CHECK ("dining_tables"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "floors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(100) NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "floors_outlet_slug_unique" UNIQUE("outlet_id","slug"),
	CONSTRAINT "floors_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "floors_display_order_non_negative" CHECK ("floors"."display_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_floor_org_outlet_fk" FOREIGN KEY ("floor_id","organization_id","outlet_id") REFERENCES "public"."floors"("id","organization_id","outlet_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "floors" ADD CONSTRAINT "floors_outlet_org_fk" FOREIGN KEY ("outlet_id","organization_id") REFERENCES "public"."outlets"("id","organization_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dining_tables_qr_code_unique_idx" ON "dining_tables" USING btree ("qr_code_identifier") WHERE "dining_tables"."qr_code_identifier" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "dining_tables_floor_order_idx" ON "dining_tables" USING btree ("floor_id","display_order");--> statement-breakpoint
CREATE INDEX "dining_tables_org_outlet_status_idx" ON "dining_tables" USING btree ("organization_id","outlet_id","status");--> statement-breakpoint
CREATE INDEX "floors_org_outlet_order_idx" ON "floors" USING btree ("organization_id","outlet_id","display_order");--> statement-breakpoint
CREATE INDEX "floors_outlet_active_idx" ON "floors" USING btree ("outlet_id","is_active");