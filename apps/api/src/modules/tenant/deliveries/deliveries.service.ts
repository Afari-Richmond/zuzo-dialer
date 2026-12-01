import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import * as XLSX from 'xlsx';
import { DRIZZLE } from '../../../db/database.module';
import type { Database } from '../../../db/client';
import { deliveries } from '../../../db/schema';
import { badRequest, notFound } from '../../../common/errors';
import { OutreachDialService } from '../outreach/outreach-dial.service';
import { CreateDeliveryDto, MarkNearDto, PreviewDeliveryMessageDto } from './dto/deliveries.dto';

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
export class DeliveriesService {
  private readonly logger = new Logger(DeliveriesService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly dial: OutreachDialService,
  ) {}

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
      })
      .returning();
    return row;
  }

  async uploadBatch(tenantId: string, buffer: Buffer) {
    let rows: Record<string, unknown>[];
    try {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: false });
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

    const results = await Promise.all(
      rows.map(async (row, index) => {
        const orderRef = String(row[orderKey] ?? '').trim();
        const phone = String(row[phoneKey] ?? '').trim();
        if (!orderRef || !phone) {
          return { row: index + 2, accepted: false, reason: 'missing_or_invalid_fields' };
        }
        await this.create(tenantId, {
          orderRef,
          phone,
          fullName: nameKey ? String(row[nameKey] ?? '').trim() || undefined : undefined,
          destinationAddress: destinationKey ? String(row[destinationKey] ?? '').trim() || undefined : undefined,
          courierName: courierKey ? String(row[courierKey] ?? '').trim() || undefined : undefined,
          etaMinutes: etaKey ? Number(row[etaKey]) || undefined : undefined,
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

  /** Fired by the rider's "I'm close" action (or a dispatch-system webhook via
   * the tenant's own API key against /tenant/notifications/call) — the
   * proximity alert, placed as an instant call right away. */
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
