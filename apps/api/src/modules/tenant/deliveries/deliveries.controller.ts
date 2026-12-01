import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { ApiExceptionFilter } from '../../../common/filters/http-exception.filter';
import { ResponseInterceptor } from '../../../common/interceptors/response.interceptor';
import { TenantAuthGuard } from '../../auth/guards/tenant-auth.guard';
import { CurrentTenantActor } from '../../auth/current-actor.decorator';
import type { TenantActor } from '../../auth/jwt-types';
import { badRequest } from '../../../common/errors';
import { DeliveriesService } from './deliveries.service';
import { CreateDeliveryDto, MarkNearDto, PreviewDeliveryMessageDto } from './dto/deliveries.dto';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
type MulterFileLike = { buffer: Buffer; originalname: string };

@Controller('tenant/deliveries')
@UseGuards(TenantAuthGuard)
@UseInterceptors(ResponseInterceptor)
@UseFilters(ApiExceptionFilter)
export class DeliveriesController {
  constructor(private readonly deliveries: DeliveriesService) {}

  @Get()
  async list(@CurrentTenantActor() actor: TenantActor) {
    const deliveries = await this.deliveries.list(actor.tenantId);
    return { deliveries };
  }

  @Post()
  create(@CurrentTenantActor() actor: TenantActor, @Body() dto: CreateDeliveryDto) {
    return this.deliveries.create(actor.tenantId, dto);
  }

  @Post('preview-message')
  previewMessage(@Body() dto: PreviewDeliveryMessageDto) {
    return { message: this.deliveries.previewMessage(dto) };
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_FILE_BYTES } }))
  upload(@CurrentTenantActor() actor: TenantActor, @UploadedFile() file?: MulterFileLike) {
    if (!file) throw badRequest('FILE_REQUIRED', 'Attach an .xlsx or .csv file as "file"');
    return this.deliveries.uploadBatch(actor.tenantId, file.buffer);
  }

  @Post(':id/near')
  markNear(
    @CurrentTenantActor() actor: TenantActor,
    @Param('id') id: string,
    @Body() dto: MarkNearDto,
  ) {
    return this.deliveries.markNear(actor.tenantId, id, dto);
  }

  @Post(':id/delivered')
  markDelivered(@CurrentTenantActor() actor: TenantActor, @Param('id') id: string) {
    return this.deliveries.markDelivered(actor.tenantId, id);
  }

  @Delete(':id')
  delete(@CurrentTenantActor() actor: TenantActor, @Param('id') id: string) {
    return this.deliveries.delete(actor.tenantId, id);
  }
}
