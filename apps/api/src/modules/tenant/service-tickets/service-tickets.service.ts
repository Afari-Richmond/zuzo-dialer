import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import { DRIZZLE } from '../../../db/database.module';
import type { Database } from '../../../db/client';
import { serviceTickets } from '../../../db/schema';
import { badRequest, notFound } from '../../../common/errors';
import { OutreachDialService } from '../outreach/outreach-dial.service';
import {
  CreateServiceTicketDto,
  PreviewServiceTicketMessageDto,
  UpdateServiceTicketDto,
} from './dto/service-tickets.dto';

/** Single source of truth for what a queue-ticket notification call says —
 * used both by the real scheduler and the "test this message" preview tool,
 * so what a tenant hears on a test call is exactly what a real customer
 * would hear. No tenant/business name here — the dedicated notification
 * bot's own welcome message already introduces who's calling. */
export function buildTicketMessage(fields: {
  fullName?: string | null;
  ticketNumber?: string | null;
  counterLabel?: string | null;
  leadMinutes: number;
  reason?: string | null;
}): string {
  const who = fields.fullName?.trim() || (fields.ticketNumber ? `ticket number ${fields.ticketNumber}` : 'there');
  const where = fields.counterLabel?.trim() || 'the counter';
  const minutes = Math.max(0, Math.round(fields.leadMinutes));
  return (
    `Hello ${who}, you are to meet with ${where} in about ${minutes} ` +
    `minute${minutes === 1 ? '' : 's'}` +
    (fields.reason?.trim() ? ` for ${fields.reason.trim()}` : '') +
    '.'
  );
}

const POLL_INTERVAL_MS = 20_000;
const MAX_UPLOAD_ROWS = 500;
const BRANCH_HEADERS = ['branch', 'branch name', 'branchname'];
const QUEUE_HEADERS = ['queue', 'queue name', 'queuename'];
const COUNTER_HEADERS = ['counter', 'counter label', 'teller', 'window'];
const TICKET_HEADERS = ['ticket', 'ticket number', 'ticket #', 'ticketnumber'];
const PHONE_HEADERS = ['phone', 'phone number', 'mobile', 'mobile number', 'number'];
const NAME_HEADERS = ['name', 'full name', 'customer name', 'fullname'];
const REASON_HEADERS = ['reason', 'notes', 'note'];
const SERVICE_TIME_HEADERS = ['estimated service time', 'service time', 'time', 'eta'];
const LEAD_HEADERS = ['alert lead minutes', 'lead minutes', 'alert lead', 'lead'];

function findKey(row: Record<string, unknown>, candidates: string[]): string | undefined {
  const keys = Object.keys(row);
  return candidates.map((cand) => keys.find((k) => k.trim().toLowerCase() === cand)).find((k) => k !== undefined);
}

/**
 * Ported from the single-tenant insurance repo's ServiceTicketsService —
 * same polling design (nothing here needs @nestjs/schedule, same reasoning
 * as ReconciliationSchedulerService), rewritten tenant-scoped and reusing
 * OutreachDialService.sendNotificationCall instead of a dedicated
 * announcement-only LiveHub bot.
 */
@Injectable()
export class ServiceTicketsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ServiceTicketsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private polling = false;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly dial: OutreachDialService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.checkTickets(), POLL_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async create(tenantId: string, dto: CreateServiceTicketDto) {
    const [row] = await this.db
      .insert(serviceTickets)
      .values({
        tenantId,
        branchName: dto.branchName,
        queueName: dto.queueName || 'General',
        ticketNumber: dto.ticketNumber,
        counterLabel: dto.counterLabel,
        phone: dto.phone,
        fullName: dto.fullName,
        reason: dto.reason,
        position: dto.position,
        estimatedServiceTime: new Date(dto.estimatedServiceTime),
        alertLeadMinutes: dto.alertLeadMinutes ?? 10,
      })
      .returning();
    return row;
  }

  async uploadBatch(tenantId: string, buffer: Buffer) {
    let rows: Record<string, unknown>[];
    let rowsRawDates: Record<string, unknown>[];
    try {
      // raw:false forces display text for phone numbers (otherwise a leading
      // 0 is silently lost), but that same formatting collapses a date+time
      // cell down to a date-only string — so dates are read from a second,
      // raw:true + cellDates:true pass instead, which keeps the full Date.
      const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
      rowsRawDates = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
    } catch {
      throw badRequest('INVALID_FILE', 'Could not parse the uploaded file as Excel/CSV');
    }
    if (rows.length === 0) throw badRequest('EMPTY_FILE', 'No rows found in the uploaded file');
    if (rows.length > MAX_UPLOAD_ROWS) throw badRequest('TOO_MANY_ROWS', `Max ${MAX_UPLOAD_ROWS} tickets per upload`);

    const branchKey = findKey(rows[0], BRANCH_HEADERS);
    const ticketKey = findKey(rows[0], TICKET_HEADERS);
    const phoneKey = findKey(rows[0], PHONE_HEADERS);
    const timeKey = findKey(rows[0], SERVICE_TIME_HEADERS);
    if (!branchKey || !ticketKey || !phoneKey || !timeKey) {
      throw badRequest(
        'MISSING_COLUMNS',
        'Needs branch, ticket number, phone, and estimated service time columns',
      );
    }
    const queueKey = findKey(rows[0], QUEUE_HEADERS);
    const counterKey = findKey(rows[0], COUNTER_HEADERS);
    const nameKey = findKey(rows[0], NAME_HEADERS);
    const reasonKey = findKey(rows[0], REASON_HEADERS);
    const leadKey = findKey(rows[0], LEAD_HEADERS);

    const results = await Promise.all(
      rows.map(async (row, index) => {
        const branchName = String(row[branchKey] ?? '').trim();
        const ticketNumber = String(row[ticketKey] ?? '').trim();
        const phone = String(row[phoneKey] ?? '').trim();
        const rawTime = rowsRawDates[index]?.[timeKey];
        const estimatedServiceTime = rawTime instanceof Date ? rawTime : new Date(String(rawTime ?? '').trim());
        if (!branchName || !ticketNumber || !phone || Number.isNaN(estimatedServiceTime.getTime())) {
          return { row: index + 2, accepted: false, reason: 'missing_or_invalid_fields' };
        }
        await this.create(tenantId, {
          branchName,
          ticketNumber,
          phone,
          queueName: queueKey ? String(row[queueKey] ?? '').trim() || undefined : undefined,
          counterLabel: counterKey ? String(row[counterKey] ?? '').trim() || undefined : undefined,
          fullName: nameKey ? String(row[nameKey] ?? '').trim() || undefined : undefined,
          reason: reasonKey ? String(row[reasonKey] ?? '').trim() || undefined : undefined,
          estimatedServiceTime: estimatedServiceTime.toISOString(),
          alertLeadMinutes: leadKey ? Number(row[leadKey]) || undefined : undefined,
        });
        return { row: index + 2, accepted: true };
      }),
    );
    return {
      accepted: results.filter((r) => r.accepted).length,
      rejected: results.filter((r) => !r.accepted).length,
      results,
    };
  }

  list(tenantId: string) {
    return this.db
      .select()
      .from(serviceTickets)
      .where(eq(serviceTickets.tenantId, tenantId))
      .orderBy(asc(serviceTickets.estimatedServiceTime));
  }

  async update(tenantId: string, id: string, dto: UpdateServiceTicketDto) {
    await this.getOrThrow(tenantId, id);
    const [row] = await this.db
      .update(serviceTickets)
      .set({
        ...(dto.counterLabel !== undefined ? { counterLabel: dto.counterLabel } : {}),
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.estimatedServiceTime !== undefined
          ? { estimatedServiceTime: new Date(dto.estimatedServiceTime) }
          : {}),
        ...(dto.alertLeadMinutes !== undefined ? { alertLeadMinutes: dto.alertLeadMinutes } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
      })
      .where(eq(serviceTickets.id, id))
      .returning();
    return row;
  }

  async delete(tenantId: string, id: string) {
    await this.getOrThrow(tenantId, id);
    await this.db.delete(serviceTickets).where(eq(serviceTickets.id, id));
    return { deleted: true };
  }

  private async getOrThrow(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(serviceTickets)
      .where(and(eq(serviceTickets.id, id), eq(serviceTickets.tenantId, tenantId)))
      .limit(1);
    if (!row) throw notFound('TICKET_NOT_FOUND', `No service ticket ${id}`);
    return row;
  }

  previewMessage(dto: PreviewServiceTicketMessageDto) {
    return buildTicketMessage({
      fullName: dto.fullName,
      ticketNumber: dto.ticketNumber,
      counterLabel: dto.counterLabel,
      leadMinutes: dto.leadMinutes ?? 0,
      reason: dto.reason,
    });
  }

  private async checkTickets() {
    if (this.polling) return;
    this.polling = true;
    try {
      const candidates = await this.db
        .select({ ticket: serviceTickets })
        .from(serviceTickets)
        .where(eq(serviceTickets.status, 'waiting'));

      const now = Date.now();
      const due = candidates.filter(
        ({ ticket }) => new Date(ticket.estimatedServiceTime).getTime() - now <= ticket.alertLeadMinutes * 60_000,
      );

      for (const { ticket } of due) {
        const leadMinutes = Math.max(
          1,
          Math.round((new Date(ticket.estimatedServiceTime).getTime() - now) / 60_000),
        );
        const message = buildTicketMessage({
          fullName: ticket.fullName,
          ticketNumber: ticket.ticketNumber,
          counterLabel: ticket.counterLabel,
          leadMinutes,
          reason: ticket.reason,
        });

        let callId: string | undefined;
        try {
          const result = await this.dial.sendNotificationCall(ticket.tenantId, ticket.phone, message);
          if (result.dialed) callId = result.callId;
          else this.logger.warn(`Ticket ${ticket.id} dial skipped: ${result.reason}`);
        } catch (err) {
          this.logger.warn(`Ticket ${ticket.id} dial failed: ${(err as Error).message}`);
        }

        await this.db
          .update(serviceTickets)
          .set({ status: 'notified', notifiedAt: new Date(), callId })
          .where(eq(serviceTickets.id, ticket.id));
      }
    } finally {
      this.polling = false;
    }
  }
}
