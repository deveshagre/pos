CREATE TYPE "public"."kot_item_status" AS ENUM('pending', 'preparing', 'ready', 'served', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."kot_status" AS ENUM('pending', 'preparing', 'ready', 'served', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('draft', 'placed', 'preparing', 'ready', 'served', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_type" AS ENUM('dine_in', 'takeaway', 'delivery');--> statement-breakpoint
CREATE TABLE "kitchen_order_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"ticket_number" integer NOT NULL,
	"label" varchar(64),
	"status" "kot_status" DEFAULT 'pending' NOT NULL,
	"idempotency_key" varchar(128),
	"created_by_employee_id" uuid NOT NULL,
	"preparing_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kot_order_ticket_number_unique" UNIQUE("order_id","ticket_number"),
	CONSTRAINT "kot_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "kot_ticket_number_positive" CHECK ("kitchen_order_tickets"."ticket_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "kot_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"kot_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" "kot_item_status" DEFAULT 'pending' NOT NULL,
	"notes" text,
	"preparing_at" timestamp with time zone,
	"ready_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"updated_by_employee_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "kot_items_unique_order_item" UNIQUE("order_item_id"),
	CONSTRAINT "kot_items_quantity_positive" CHECK ("kot_items"."quantity" >= 1)
);
--> statement-breakpoint
CREATE TABLE "order_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"kot_id" uuid,
	"event_type" varchar(64) NOT NULL,
	"actor_employee_id" uuid,
	"actor_user_id" uuid,
	"payload" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_item_modifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"order_item_id" uuid NOT NULL,
	"modifier_id" uuid,
	"modifier_group_name_snapshot" varchar(150) NOT NULL,
	"modifier_name_snapshot" varchar(150) NOT NULL,
	"price_minor_snapshot" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_item_modifiers_price_non_negative" CHECK ("order_item_modifiers"."price_minor_snapshot" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"menu_item_id" uuid,
	"variant_id" uuid,
	"item_name_snapshot" varchar(200) NOT NULL,
	"variant_name_snapshot" varchar(120),
	"unit_price_minor" integer NOT NULL,
	"modifiers_total_minor" integer DEFAULT 0 NOT NULL,
	"tax_rate_bps_snapshot" integer DEFAULT 0 NOT NULL,
	"quantity" integer NOT NULL,
	"line_subtotal_minor" integer NOT NULL,
	"line_tax_minor" integer NOT NULL,
	"line_total_minor" integer NOT NULL,
	"special_instructions" text,
	"is_sent_to_kitchen" boolean DEFAULT false NOT NULL,
	"added_by_employee_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "order_items_unit_price_non_negative" CHECK ("order_items"."unit_price_minor" >= 0),
	CONSTRAINT "order_items_modifiers_total_non_negative" CHECK ("order_items"."modifiers_total_minor" >= 0),
	CONSTRAINT "order_items_quantity_positive" CHECK ("order_items"."quantity" >= 1),
	CONSTRAINT "order_items_tax_rate_bps_range" CHECK ("order_items"."tax_rate_bps_snapshot" >= 0 AND "order_items"."tax_rate_bps_snapshot" <= 10000),
	CONSTRAINT "order_items_line_subtotal_non_negative" CHECK ("order_items"."line_subtotal_minor" >= 0),
	CONSTRAINT "order_items_line_tax_non_negative" CHECK ("order_items"."line_tax_minor" >= 0),
	CONSTRAINT "order_items_line_total_non_negative" CHECK ("order_items"."line_total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"table_id" uuid,
	"order_number" varchar(32) NOT NULL,
	"idempotency_key" varchar(128),
	"order_type" "order_type" NOT NULL,
	"status" "order_status" DEFAULT 'draft' NOT NULL,
	"currency" varchar(3) DEFAULT 'INR' NOT NULL,
	"subtotal_minor" integer DEFAULT 0 NOT NULL,
	"tax_minor" integer DEFAULT 0 NOT NULL,
	"total_minor" integer DEFAULT 0 NOT NULL,
	"guest_count" integer,
	"notes" text,
	"created_by_employee_id" uuid NOT NULL,
	"placed_at" timestamp with time zone,
	"served_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancelled_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_outlet_order_number_unique" UNIQUE("outlet_id","order_number"),
	CONSTRAINT "orders_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "orders_subtotal_non_negative" CHECK ("orders"."subtotal_minor" >= 0),
	CONSTRAINT "orders_tax_non_negative" CHECK ("orders"."tax_minor" >= 0),
	CONSTRAINT "orders_total_non_negative" CHECK ("orders"."total_minor" >= 0),
	CONSTRAINT "orders_guest_count_positive" CHECK ("orders"."guest_count" IS NULL OR "orders"."guest_count" >= 1),
	CONSTRAINT "orders_version_positive" CHECK ("orders"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "kitchen_order_tickets" ADD CONSTRAINT "kot_order_org_outlet_fk" FOREIGN KEY ("order_id","organization_id","outlet_id") REFERENCES "public"."orders"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kitchen_order_tickets" ADD CONSTRAINT "kot_created_by_employee_fk" FOREIGN KEY ("created_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kot_items" ADD CONSTRAINT "kot_items_kot_org_outlet_fk" FOREIGN KEY ("kot_id","organization_id","outlet_id") REFERENCES "public"."kitchen_order_tickets"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kot_items" ADD CONSTRAINT "kot_items_order_item_org_outlet_fk" FOREIGN KEY ("order_item_id","organization_id","outlet_id") REFERENCES "public"."order_items"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kot_items" ADD CONSTRAINT "kot_items_updated_by_employee_fk" FOREIGN KEY ("updated_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_order_org_outlet_fk" FOREIGN KEY ("order_id","organization_id","outlet_id") REFERENCES "public"."orders"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_kot_fk" FOREIGN KEY ("kot_id") REFERENCES "public"."kitchen_order_tickets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_employee_fk" FOREIGN KEY ("actor_employee_id") REFERENCES "public"."employees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_events" ADD CONSTRAINT "order_events_actor_user_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_order_item_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_item_modifiers" ADD CONSTRAINT "order_item_modifiers_modifier_fk" FOREIGN KEY ("modifier_id") REFERENCES "public"."modifiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_org_outlet_fk" FOREIGN KEY ("order_id","organization_id","outlet_id") REFERENCES "public"."orders"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_menu_item_fk" FOREIGN KEY ("menu_item_id") REFERENCES "public"."menu_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_fk" FOREIGN KEY ("variant_id") REFERENCES "public"."menu_item_variants"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_added_by_employee_fk" FOREIGN KEY ("added_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_outlet_org_fk" FOREIGN KEY ("outlet_id","organization_id") REFERENCES "public"."outlets"("id","organization_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_table_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."dining_tables"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_employee_fk" FOREIGN KEY ("created_by_employee_id") REFERENCES "public"."employees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "kot_order_idempotency_unique_idx" ON "kitchen_order_tickets" USING btree ("order_id","idempotency_key") WHERE "kitchen_order_tickets"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "kot_org_outlet_status_idx" ON "kitchen_order_tickets" USING btree ("organization_id","outlet_id","status");--> statement-breakpoint
CREATE INDEX "kot_order_idx" ON "kitchen_order_tickets" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "kot_items_kot_idx" ON "kot_items" USING btree ("kot_id");--> statement-breakpoint
CREATE INDEX "kot_items_org_outlet_status_idx" ON "kot_items" USING btree ("organization_id","outlet_id","status");--> statement-breakpoint
CREATE INDEX "order_events_order_created_idx" ON "order_events" USING btree ("order_id","created_at");--> statement-breakpoint
CREATE INDEX "order_events_org_outlet_created_idx" ON "order_events" USING btree ("organization_id","outlet_id","created_at");--> statement-breakpoint
CREATE INDEX "order_item_modifiers_item_idx" ON "order_item_modifiers" USING btree ("order_item_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_items_order_sent_idx" ON "order_items" USING btree ("order_id","is_sent_to_kitchen");--> statement-breakpoint
CREATE UNIQUE INDEX "orders_outlet_idempotency_unique_idx" ON "orders" USING btree ("outlet_id","idempotency_key") WHERE "orders"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "orders_org_outlet_status_idx" ON "orders" USING btree ("organization_id","outlet_id","status");--> statement-breakpoint
CREATE INDEX "orders_org_outlet_created_idx" ON "orders" USING btree ("organization_id","outlet_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_table_status_idx" ON "orders" USING btree ("table_id","status");