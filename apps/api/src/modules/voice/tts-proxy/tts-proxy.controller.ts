import { Body, Controller, Headers, Logger, Post, Res, UnauthorizedException, UseFilters } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { ApiExceptionFilter } from '../../../common/filters/http-exception.filter';
import { TtsProxyService, type LiveHubTtsRequest } from './tts-proxy.service';

/**
 * LiveHub's custom-integration TTS endpoint for the "Abena Ai" speech
 * provider — LiveHub calls this directly (it's the client here, not a
 * logged-in user), so this is unauthenticated by necessity, protected
 * instead by its own shared-secret Bearer check against the value
 * configured in LiveHub's "Authentication key" field.
 */
@Controller('voice/tts-proxy')
@UseFilters(ApiExceptionFilter)
export class TtsProxyController {
  private readonly logger = new Logger(TtsProxyController.name);

  constructor(
    private readonly tts: TtsProxyService,
    private readonly config: ConfigService,
  ) {}

  @Post('abena')
  async abena(
    @Body() body: LiveHubTtsRequest,
    @Headers('authorization') authorization: string | undefined,
    @Res() res: Response,
  ) {
    const receivedAt = Date.now();
    this.logger.log(`request received conversationId=${body?.conversationId}`);

    const expected = this.config.get<string>('ABENA_PROXY_SHARED_SECRET');
    const provided = authorization?.replace(/^Bearer\s+/i, '');
    if (!expected || provided !== expected) {
      throw new UnauthorizedException('Invalid or missing bearer token');
    }

    const result = await this.tts.synthesize(body);
    res.status(200).set('Content-Type', result.contentType).send(result.audio);
    this.logger.log(
      `response sent conversationId=${body?.conversationId} bytes=${result.audio.length} wallClockMs=${Date.now() - receivedAt}`,
    );
  }
}
