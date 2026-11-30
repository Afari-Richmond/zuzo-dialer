import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { DRIZZLE } from '../../../db/database.module';
import type { Database } from '../../../db/client';
import { deliveries, tenants } from '../../../db/schema';
import { notFound } from '../../../common/errors';
import { OutreachDialService } from '../outreach/outreach-dial.service';
import { CreateDeliveryDto, MarkNearDto } from './dto/deliveries.dto';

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

  list(tenantId: string) {
    return this.db
      .select()
      .from(deliveries)
      .where(eq(deliveries.tenantId, tenantId))
      .orderBy(desc(deliveries.createdAt));
  }

  /** Fired by the rider's "I'm close" action (or a dispatch-system webhook via
   * the tenant's own API key against /tenant/notifications/call) — the
   * proximity alert, placed as an instant call right away. */
  async markNear(tenantId: string, id: string, dto: MarkNearDto) {
    const delivery = await this.getOrThrow(tenantId, id);
    const [{ name: tenantName }] = await this.db
      .select({ name: tenants.name })
      .from(tenants)
      .where(eq(tenants.id, tenantId))
      .limit(1);
    const etaMinutes = dto.etaMinutes ?? delivery.etaMinutes ?? 5;
    const message =
      `Hello, this is ${tenantName} with a delivery update. Your order ${delivery.orderRef} is ` +
      `almost at your location — the rider is about ${etaMinutes} minute${etaMinutes === 1 ? '' : 's'} ` +
      'away. Please be available to receive it.';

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
