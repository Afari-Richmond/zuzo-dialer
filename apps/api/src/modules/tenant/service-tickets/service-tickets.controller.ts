import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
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
import { ServiceTicketsService } from './service-tickets.service';
import {
  CreateServiceTicketDto,
  PreviewServiceTicketMessageDto,
  UpdateServiceTicketDto,
} from './dto/service-tickets.dto';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
type MulterFileLike = { buffer: Buffer; originalname: string };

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

  @Post('preview-message')
  previewMessage(@Body() dto: PreviewServiceTicketMessageDto) {
    return { message: this.tickets.previewMessage(dto) };
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_FILE_BYTES } }))
  upload(@CurrentTenantActor() actor: TenantActor, @UploadedFile() file?: MulterFileLike) {
    if (!file) throw badRequest('FILE_REQUIRED', 'Attach an .xlsx or .csv file as "file"');
    return this.tickets.uploadBatch(actor.tenantId, file.buffer);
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
