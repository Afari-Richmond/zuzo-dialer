import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants';
import { deliveryStatusEnum } from './enums';

// Ported from the single-tenant insurance repo's delivery feature: track an
// order, then trigger a "rider is near" call either manually (the rider's
// "I'm close" action) or automatically once estimatedArrivalTime falls
// within alertLeadMinutes — same scheduled-notification shape as
// service_tickets, so a tenant can plan a delivery ahead of time instead of
// only triggering the call the instant the rider is already close.
export const deliveries = pgTable('deliveries', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  orderRef: text('order_ref').notNull(),
  phone: text('phone').notNull(),
  fullName: text('full_name'),
  destinationAddress: text('destination_address'),
  courierName: text('courier_name'),
  etaMinutes: integer('eta_minutes'),
  estimatedArrivalTime: timestamp('estimated_arrival_time', { withTimezone: true }),
  alertLeadMinutes: integer('alert_lead_minutes').notNull().default(10),
  status: deliveryStatusEnum('status').notNull().default('in_transit'),
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  callId: text('call_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
