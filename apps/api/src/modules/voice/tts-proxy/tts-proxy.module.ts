import { Module } from '@nestjs/common';
import { TtsProxyController } from './tts-proxy.controller';
import { TtsProxyService } from './tts-proxy.service';

@Module({
  controllers: [TtsProxyController],
  providers: [TtsProxyService],
})
export class TtsProxyModule {}
