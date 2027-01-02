CREATE TABLE "menu_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"menu_id" uuid NOT NULL,
	"parent_category_id" uuid,
	"name" varchar(150) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"description" text,
	"image_url" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_categories_menu_slug_unique" UNIQUE("menu_id","slug"),
	CONSTRAINT "menu_categories_id_menu_unique" UNIQUE("id","menu_id"),
	CONSTRAINT "menu_categories_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "menu_categories_display_order_non_negative" CHECK ("menu_categories"."display_order" >= 0),
	CONSTRAINT "menu_categories_no_self_parent" CHECK ("menu_categories"."parent_category_id" IS NULL OR "menu_categories"."parent_category_id" <> "menu_categories"."id")
);
--> statement-breakpoint
CREATE TABLE "menu_category_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_category_items_cat_item_unique" UNIQUE("category_id","menu_item_id"),
	CONSTRAINT "menu_category_items_display_order_non_negative" CHECK ("menu_category_items"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "menu_item_modifier_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"modifier_group_id" uuid NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_item_modifier_groups_item_group_unique" UNIQUE("menu_item_id","modifier_group_id"),
	CONSTRAINT "menu_item_modifier_groups_display_order_non_negative" CHECK ("menu_item_modifier_groups"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "menu_item_outlet_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"price_minor" integer,
	"is_enabled" boolean,
	"is_available" boolean,
	"is_sold_out" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_item_outlet_overrides_outlet_item_unique" UNIQUE("outlet_id","menu_item_id"),
	CONSTRAINT "menu_item_outlet_overrides_price_non_negative" CHECK ("menu_item_outlet_overrides"."price_minor" IS NULL OR "menu_item_outlet_overrides"."price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "menu_item_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"menu_item_id" uuid NOT NULL,
	"name" varchar(120) NOT NULL,
	"sku" varchar(64),
	"price_minor" integer NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"is_sold_out" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_item_variants_item_name_unique" UNIQUE("menu_item_id","name"),
	CONSTRAINT "menu_item_variants_id_org_unique" UNIQUE("id","organization_id"),
	CONSTRAINT "menu_item_variants_price_non_negative" CHECK ("menu_item_variants"."price_minor" >= 0),
	CONSTRAINT "menu_item_variants_display_order_non_negative" CHECK ("menu_item_variants"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "menu_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar(200) NOT NULL,
	"slug" varchar(160) NOT NULL,
	"description" text,
	"image_url" text,
	"base_price_minor" integer NOT NULL,
	"currency" varchar(3) DEFAULT 'USD' NOT NULL,
	"tax_rate_bps" integer DEFAULT 0 NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"is_sold_out" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menu_items_org_slug_unique" UNIQUE("organization_id","slug"),
	CONSTRAINT "menu_items_id_org_unique" UNIQUE("id","organization_id"),
	CONSTRAINT "menu_items_base_price_non_negative" CHECK ("menu_items"."base_price_minor" >= 0),
	CONSTRAINT "menu_items_tax_rate_bps_range" CHECK ("menu_items"."tax_rate_bps" >= 0 AND "menu_items"."tax_rate_bps" <= 10000),
	CONSTRAINT "menu_items_display_order_non_negative" CHECK ("menu_items"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "menus" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"outlet_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"slug" varchar(120) NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "menus_outlet_slug_unique" UNIQUE("outlet_id","slug"),
	CONSTRAINT "menus_id_org_outlet_unique" UNIQUE("id","organization_id","outlet_id"),
	CONSTRAINT "menus_display_order_non_negative" CHECK ("menus"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "modifier_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"description" text,
	"min_select" integer DEFAULT 0 NOT NULL,
	"max_select" integer,
	"is_required" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modifier_groups_org_name_unique" UNIQUE("organization_id","name"),
	CONSTRAINT "modifier_groups_id_org_unique" UNIQUE("id","organization_id"),
	CONSTRAINT "modifier_groups_min_select_non_negative" CHECK ("modifier_groups"."min_select" >= 0),
	CONSTRAINT "modifier_groups_max_select_gte_min" CHECK ("modifier_groups"."max_select" IS NULL OR "modifier_groups"."max_select" >= "modifier_groups"."min_select"),
	CONSTRAINT "modifier_groups_display_order_non_negative" CHECK ("modifier_groups"."display_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "modifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"modifier_group_id" uuid NOT NULL,
	"name" varchar(150) NOT NULL,
	"price_minor" integer DEFAULT 0 NOT NULL,
	"is_available" boolean DEFAULT true NOT NULL,
	"is_sold_out" boolean DEFAULT false NOT NULL,
	"display_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modifiers_group_name_unique" UNIQUE("modifier_group_id","name"),
	CONSTRAINT "modifiers_id_org_unique" UNIQUE("id","organization_id"),
	CONSTRAINT "modifiers_price_non_negative" CHECK ("modifiers"."price_minor" >= 0),
	CONSTRAINT "modifiers_display_order_non_negative" CHECK ("modifiers"."display_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_menu_org_outlet_fk" FOREIGN KEY ("menu_id","organization_id","outlet_id") REFERENCES "public"."menus"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_categories" ADD CONSTRAINT "menu_categories_parent_menu_fk" FOREIGN KEY ("parent_category_id","menu_id") REFERENCES "public"."menu_categories"("id","menu_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_category_items" ADD CONSTRAINT "menu_category_items_category_org_outlet_fk" FOREIGN KEY ("category_id","organization_id","outlet_id") REFERENCES "public"."menu_categories"("id","organization_id","outlet_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_category_items" ADD CONSTRAINT "menu_category_items_item_org_fk" FOREIGN KEY ("menu_item_id","organization_id") REFERENCES "public"."menu_items"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_modifier_groups" ADD CONSTRAINT "menu_item_modifier_groups_item_org_fk" FOREIGN KEY ("menu_item_id","organization_id") REFERENCES "public"."menu_items"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_modifier_groups" ADD CONSTRAINT "menu_item_modifier_groups_group_org_fk" FOREIGN KEY ("modifier_group_id","organization_id") REFERENCES "public"."modifier_groups"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_outlet_overrides" ADD CONSTRAINT "menu_item_outlet_overrides_outlet_org_fk" FOREIGN KEY ("outlet_id","organization_id") REFERENCES "public"."outlets"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_outlet_overrides" ADD CONSTRAINT "menu_item_outlet_overrides_item_org_fk" FOREIGN KEY ("menu_item_id","organization_id") REFERENCES "public"."menu_items"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_item_variants" ADD CONSTRAINT "menu_item_variants_item_org_fk" FOREIGN KEY ("menu_item_id","organization_id") REFERENCES "public"."menu_items"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "menus" ADD CONSTRAINT "menus_outlet_org_fk" FOREIGN KEY ("outlet_id","organization_id") REFERENCES "public"."outlets"("id","organization_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifier_groups" ADD CONSTRAINT "modifier_groups_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modifiers" ADD CONSTRAINT "modifiers_group_org_fk" FOREIGN KEY ("modifier_group_id","organization_id") REFERENCES "public"."modifier_groups"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "menu_categories_menu_parent_order_idx" ON "menu_categories" USING btree ("menu_id","parent_category_id","display_order");--> statement-breakpoint
CREATE INDEX "menu_categories_org_outlet_idx" ON "menu_categories" USING btree ("organization_id","outlet_id");--> statement-breakpoint
CREATE INDEX "menu_category_items_cat_order_idx" ON "menu_category_items" USING btree ("category_id","display_order");--> statement-breakpoint
CREATE INDEX "menu_category_items_item_idx" ON "menu_category_items" USING btree ("menu_item_id");--> statement-breakpoint
CREATE INDEX "menu_category_items_org_outlet_idx" ON "menu_category_items" USING btree ("organization_id","outlet_id");--> statement-breakpoint
CREATE INDEX "menu_item_modifier_groups_item_order_idx" ON "menu_item_modifier_groups" USING btree ("menu_item_id","display_order");--> statement-breakpoint
CREATE INDEX "menu_item_modifier_groups_group_idx" ON "menu_item_modifier_groups" USING btree ("modifier_group_id");--> statement-breakpoint
CREATE INDEX "menu_item_outlet_overrides_org_outlet_idx" ON "menu_item_outlet_overrides" USING btree ("organization_id","outlet_id");--> statement-breakpoint
CREATE INDEX "menu_item_outlet_overrides_item_idx" ON "menu_item_outlet_overrides" USING btree ("menu_item_id");--> statement-breakpoint
CREATE UNIQUE INDEX "menu_item_variants_single_default_idx" ON "menu_item_variants" USING btree ("menu_item_id") WHERE "menu_item_variants"."is_default" = true;--> statement-breakpoint
CREATE INDEX "menu_item_variants_item_order_idx" ON "menu_item_variants" USING btree ("menu_item_id","display_order");--> statement-breakpoint
CREATE INDEX "menu_items_org_enabled_idx" ON "menu_items" USING btree ("organization_id","is_enabled");--> statement-breakpoint
CREATE INDEX "menu_items_org_order_idx" ON "menu_items" USING btree ("organization_id","display_order");--> statement-breakpoint
CREATE INDEX "menus_org_outlet_order_idx" ON "menus" USING btree ("organization_id","outlet_id","display_order");--> statement-breakpoint
CREATE INDEX "menus_outlet_active_idx" ON "menus" USING btree ("outlet_id","is_active");--> statement-breakpoint
CREATE INDEX "modifier_groups_org_order_idx" ON "modifier_groups" USING btree ("organization_id","display_order");--> statement-breakpoint
CREATE INDEX "modifiers_group_order_idx" ON "modifiers" USING btree ("modifier_group_id","display_order");