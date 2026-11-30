import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { OutreachModule } from '../outreach/outreach.module';
import { ServiceTicketsController } from './service-tickets.controller';
import { ServiceTicketsService } from './service-tickets.service';

@Module({
  imports: [AuthModule, OutreachModule],
  controllers: [ServiceTicketsController],
  providers: [ServiceTicketsService],
})
export class ServiceTicketsModule {}
