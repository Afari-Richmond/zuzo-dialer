CREATE TYPE "public"."delivery_status" AS ENUM('in_transit', 'near', 'delivered');--> statement-breakpoint
CREATE TYPE "public"."service_ticket_status" AS ENUM('waiting', 'notified', 'cancelled');--> statement-breakpoint
CREATE TABLE "service_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"branch_name" text NOT NULL,
	"queue_name" text DEFAULT 'General' NOT NULL,
	"ticket_number" text NOT NULL,
	"phone" text NOT NULL,
	"full_name" text,
	"reason" text,
	"position" integer,
	"estimated_service_time" timestamp with time zone NOT NULL,
	"alert_lead_minutes" integer DEFAULT 10 NOT NULL,
	"status" "service_ticket_status" DEFAULT 'waiting' NOT NULL,
	"notified_at" timestamp with time zone,
	"call_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"order_ref" text NOT NULL,
	"phone" text NOT NULL,
	"full_name" text,
	"destination_address" text,
	"courier_name" text,
	"eta_minutes" integer,
	"status" "delivery_status" DEFAULT 'in_transit' NOT NULL,
	"notified_at" timestamp with time zone,
	"call_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "service_tickets" ADD CONSTRAINT "service_tickets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;