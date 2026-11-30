import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiExceptionFilter } from '../../../common/filters/http-exception.filter';
import { ResponseInterceptor } from '../../../common/interceptors/response.interceptor';
import { TenantAuthGuard } from '../../auth/guards/tenant-auth.guard';
import { CurrentTenantActor } from '../../auth/current-actor.decorator';
import type { TenantActor } from '../../auth/jwt-types';
import { ServiceTicketsService } from './service-tickets.service';
import { CreateServiceTicketDto, UpdateServiceTicketDto } from './dto/service-tickets.dto';

@Controller('tenant/service-tickets')
@UseGuards(TenantAuthGuard)
@UseInterceptors(ResponseInterceptor)
@UseFilters(ApiExceptionFilter)
export class ServiceTicketsController {
  constructor(private readonly tickets: ServiceTicketsService) {}

  @Get()
  async list(@CurrentTenantActor() actor: TenantActor) {
    const tickets = await this.tickets.list(actor.tenantId);
    return { tickets };
  }

  @Post()
  create(@CurrentTenantActor() actor: TenantActor, @Body() dto: CreateServiceTicketDto) {
    return this.tickets.create(actor.tenantId, dto);
  }

  @Put(':id')
  update(
    @CurrentTenantActor() actor: TenantActor,
    @Param('id') id: string,
    @Body() dto: UpdateServiceTicketDto,
  ) {
    return this.tickets.update(actor.tenantId, id, dto);
  }

  @Delete(':id')
  delete(@CurrentTenantActor() actor: TenantActor, @Param('id') id: string) {
    return this.tickets.delete(actor.tenantId, id);
  }
}
