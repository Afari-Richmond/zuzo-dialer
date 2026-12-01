import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import { DRIZZLE } from '../../../db/database.module';
import type { Database } from '../../../db/client';
import { deliveries } from '../../../db/schema';
import { badRequest, notFound } from '../../../common/errors';
import { OutreachDialService } from '../outreach/outreach-dial.service';
import { CreateDeliveryDto, MarkNearDto, PreviewDeliveryMessageDto } from './dto/deliveries.dto';

const POLL_INTERVAL_MS = 20_000;

/** Single source of truth for what a delivery proximity call says — used by
 * both the real markNear action and the "test this message" preview tool.
 * No tenant/business name — the dedicated notification bot's own welcome
 * message already introduces who's calling. */
export function buildDeliveryMessage(fields: {
  fullName?: string | null;
  orderRef?: string | null;
  courierName?: string | null;
  etaMinutes: number;
}): string {
  const who = fields.fullName?.trim() || 'there';
  const order = fields.orderRef?.trim() ? ` ${fields.orderRef.trim()}` : '';
  const courier = fields.courierName?.trim() ? `${fields.courierName.trim()} is` : 'the rider is';
  const minutes = Math.max(0, Math.round(fields.etaMinutes));
  return (
    `Hello ${who}, your order${order} is almost at your location — ${courier} about ${minutes} ` +
    `minute${minutes === 1 ? '' : 's'} away. Please be available to receive it.`
  );
}

const MAX_UPLOAD_ROWS = 500;
const ORDER_HEADERS = ['order', 'order ref', 'order reference', 'orderref'];
const PHONE_HEADERS = ['phone', 'phone number', 'mobile', 'mobile number', 'number'];
const NAME_HEADERS = ['name', 'full name', 'customer name', 'fullname'];
const DESTINATION_HEADERS = ['destination', 'destination address', 'address'];
const COURIER_HEADERS = ['courier', 'courier name', 'rider'];
const ETA_HEADERS = ['eta', 'eta minutes', 'eta (min)'];
const ARRIVAL_TIME_HEADERS = ['estimated arrival time', 'arrival time', 'arrival', 'eta time'];
const LEAD_HEADERS = ['alert lead minutes', 'lead minutes', 'alert lead', 'lead'];

function findKey(row: Record<string, unknown>, candidates: string[]): string | undefined {
  const keys = Object.keys(row);
  return candidates.map((cand) => keys.find((k) => k.trim().toLowerCase() === cand)).find((k) => k !== undefined);
}

/**
 * Ported from the single-tenant insurance repo's DeliveriesService, rewritten
 * tenant-scoped and reusing OutreachDialService.sendNotificationCall instead
 * of a dedicated announcement-only LiveHub bot.
 */
@Injectable()
export class DeliveriesService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeliveriesService.name);
  private timer?: ReturnType<typeof setInterval>;
  private polling = false;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly dial: OutreachDialService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.checkDeliveries(), POLL_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async create(tenantId: string, dto: CreateDeliveryDto) {
    const [row] = await this.db
      .insert(deliveries)
      .values({
        tenantId,
        orderRef: dto.orderRef,
        phone: dto.phone,
        fullName: dto.fullName,
        destinationAddress: dto.destinationAddress,
        courierName: dto.courierName,
        etaMinutes: dto.etaMinutes,
        estimatedArrivalTime: dto.estimatedArrivalTime ? new Date(dto.estimatedArrivalTime) : undefined,
        alertLeadMinutes: dto.alertLeadMinutes ?? 10,
      })
      .returning();
    return row;
  }

  async uploadBatch(tenantId: string, buffer: Buffer) {
    let rows: Record<string, unknown>[];
    let rowsRawDates: Record<string, unknown>[];
    try {
      // raw:false preserves phone leading zeros, but collapses a date+time
      // cell to a date-only string — so arrival time is read from a second,
      // raw:true + cellDates:true pass, same fix as ServiceTicketsService.
      const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
      rowsRawDates = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
    } catch {
      throw badRequest('INVALID_FILE', 'Could not parse the uploaded file as Excel/CSV');
    }
    if (rows.length === 0) throw badRequest('EMPTY_FILE', 'No rows found in the uploaded file');
    if (rows.length > MAX_UPLOAD_ROWS) throw badRequest('TOO_MANY_ROWS', `Max ${MAX_UPLOAD_ROWS} deliveries per upload`);

    const orderKey = findKey(rows[0], ORDER_HEADERS);
    const phoneKey = findKey(rows[0], PHONE_HEADERS);
    if (!orderKey || !phoneKey) {
      throw badRequest('MISSING_COLUMNS', 'Needs order reference and phone columns');
    }
    const nameKey = findKey(rows[0], NAME_HEADERS);
    const destinationKey = findKey(rows[0], DESTINATION_HEADERS);
    const courierKey = findKey(rows[0], COURIER_HEADERS);
    const etaKey = findKey(rows[0], ETA_HEADERS);
    const arrivalKey = findKey(rows[0], ARRIVAL_TIME_HEADERS);
    const leadKey = findKey(rows[0], LEAD_HEADERS);

    const results = await Promise.all(
      rows.map(async (row, index) => {
        const orderRef = String(row[orderKey] ?? '').trim();
        const phone = String(row[phoneKey] ?? '').trim();
        if (!orderRef || !phone) {
          return { row: index + 2, accepted: false, reason: 'missing_or_invalid_fields' };
        }
        let estimatedArrivalTime: string | undefined;
        if (arrivalKey) {
          const rawTime = rowsRawDates[index]?.[arrivalKey];
          const parsed = rawTime instanceof Date ? rawTime : new Date(String(rawTime ?? '').trim());
          if (!Number.isNaN(parsed.getTime())) estimatedArrivalTime = parsed.toISOString();
        }
        await this.create(tenantId, {
          orderRef,
          phone,
          fullName: nameKey ? String(row[nameKey] ?? '').trim() || undefined : undefined,
          destinationAddress: destinationKey ? String(row[destinationKey] ?? '').trim() || undefined : undefined,
          courierName: courierKey ? String(row[courierKey] ?? '').trim() || undefined : undefined,
          etaMinutes: etaKey ? Number(row[etaKey]) || undefined : undefined,
          estimatedArrivalTime,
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
      .from(deliveries)
      .where(eq(deliveries.tenantId, tenantId))
      .orderBy(desc(deliveries.createdAt));
  }

  previewMessage(dto: PreviewDeliveryMessageDto) {
    return buildDeliveryMessage({
      fullName: dto.fullName,
      orderRef: dto.orderRef,
      courierName: dto.courierName,
      etaMinutes: dto.etaMinutes ?? 0,
    });
  }

  /** Mirrors ServiceTicketsService.checkTickets(): polls for deliveries with
   * an estimatedArrivalTime and fires the proximity call automatically once
   * that time falls within alertLeadMinutes, so a tenant can schedule a
   * delivery's expected arrival ahead of time instead of only triggering the
   * call manually via markNear once the rider already reports being close. */
  private async checkDeliveries() {
    if (this.polling) return;
    this.polling = true;
    try {
      const candidates = await this.db
        .select()
        .from(deliveries)
        .where(eq(deliveries.status, 'in_transit'));

      const now = Date.now();
      const due = candidates.filter(
        (d) =>
          d.estimatedArrivalTime &&
          new Date(d.estimatedArrivalTime).getTime() - now <= d.alertLeadMinutes * 60_000,
      );

      for (const delivery of due) {
        const etaMinutes = Math.max(
          1,
          Math.round((new Date(delivery.estimatedArrivalTime!).getTime() - now) / 60_000),
        );
        const message = buildDeliveryMessage({
          fullName: delivery.fullName,
          orderRef: delivery.orderRef,
          courierName: delivery.courierName,
          etaMinutes,
        });

        let callId: string | undefined;
        try {
          const result = await this.dial.sendNotificationCall(delivery.tenantId, delivery.phone, message);
          if (result.dialed) callId = result.callId;
          else this.logger.warn(`Delivery ${delivery.id} dial skipped: ${result.reason}`);
        } catch (err) {
          this.logger.warn(`Delivery ${delivery.id} dial failed: ${(err as Error).message}`);
        }

        await this.db
          .update(deliveries)
          .set({ status: 'near', etaMinutes, notifiedAt: new Date(), callId })
          .where(eq(deliveries.id, delivery.id));
      }
    } finally {
      this.polling = false;
    }
  }

  /** Fired by the rider's "I'm close" action (or a dispatch-system webhook via
   * the tenant's own API key against /tenant/notifications/call) — the
   * proximity alert, placed as an instant call right away, overriding any
   * still-pending scheduled estimatedArrivalTime. */
  async markNear(tenantId: string, id: string, dto: MarkNearDto) {
    const delivery = await this.getOrThrow(tenantId, id);
    const etaMinutes = dto.etaMinutes ?? delivery.etaMinutes ?? 5;
    const message = buildDeliveryMessage({
      fullName: delivery.fullName,
      orderRef: delivery.orderRef,
      courierName: delivery.courierName,
      etaMinutes,
    });

    let callId: string | undefined;
    try {
      const result = await this.dial.sendNotificationCall(tenantId, delivery.phone, message);
      if (result.dialed) callId = result.callId;
      else this.logger.warn(`Delivery ${id} dial skipped: ${result.reason}`);
    } catch (err) {
      this.logger.warn(`Delivery ${id} dial failed: ${(err as Error).message}`);
    }

    const [row] = await this.db
      .update(deliveries)
      .set({ status: 'near', etaMinutes, notifiedAt: new Date(), callId })
      .where(eq(deliveries.id, id))
      .returning();
    return row;
  }

  async markDelivered(tenantId: string, id: string) {
    await this.getOrThrow(tenantId, id);
    const [row] = await this.db
      .update(deliveries)
      .set({ status: 'delivered' })
      .where(eq(deliveries.id, id))
      .returning();
    return row;
  }

  async delete(tenantId: string, id: string) {
    await this.getOrThrow(tenantId, id);
    await this.db.delete(deliveries).where(eq(deliveries.id, id));
    return { deleted: true };
  }

  private async getOrThrow(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(deliveries)
      .where(and(eq(deliveries.id, id), eq(deliveries.tenantId, tenantId)))
      .limit(1);
    if (!row) throw notFound('DELIVERY_NOT_FOUND', `No delivery ${id}`);
    return row;
  }
}
