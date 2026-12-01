import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants';
import { serviceTicketStatusEnum } from './enums';

// Ported from the single-tenant insurance repo's queue-ticket feature:
// customer gets an exact estimated service time, and gets called once that
// time falls within alertLeadMinutes — the "you're up soon" notification.
export const serviceTickets = pgTable('service_tickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  branchName: text('branch_name').notNull(),
  queueName: text('queue_name').notNull().default('General'),
  ticketNumber: text('ticket_number').notNull(),
  // Where to physically go — "Teller 3", "Counter 5", "Window 2". Spoken in
  // the notification call; optional since not every queue has one.
  counterLabel: text('counter_label'),
  phone: text('phone').notNull(),
  fullName: text('full_name'),
  reason: text('reason'),
  position: integer('position'),
  estimatedServiceTime: timestamp('estimated_service_time', { withTimezone: true }).notNull(),
  alertLeadMinutes: integer('alert_lead_minutes').notNull().default(10),
  status: serviceTicketStatusEnum('status').notNull().default('waiting'),
  notifiedAt: timestamp('notified_at', { withTimezone: true }),
  callId: text('call_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
