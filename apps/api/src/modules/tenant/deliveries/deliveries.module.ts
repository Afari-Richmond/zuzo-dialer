import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module';
import { OutreachModule } from '../outreach/outreach.module';
import { DeliveriesController } from './deliveries.controller';
import { DeliveriesService } from './deliveries.service';

@Module({
  imports: [AuthModule, OutreachModule],
  controllers: [DeliveriesController],
  providers: [DeliveriesService],
})
export class DeliveriesModule {}
