ALTER TABLE "deliveries" ADD COLUMN "estimated_arrival_time" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deliveries" ADD COLUMN "alert_lead_minutes" integer DEFAULT 10 NOT NULL;