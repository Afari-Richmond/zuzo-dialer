import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { badRequest } from '../../../common/errors';
import { decodeWav, encodeWav, toLinear16Mono } from './wav';

const ABENA_BASE_URL = 'https://abena.mobobi.com/playground/api/v1';
const ABENA_TEXT_LIMIT = 500;

/** LiveHub's own custom-TTS request shape — see the Text-to-speech API docs
 * (Live Hub posts this, expects raw audio bytes back, 200 or an HTTP error
 * code on failure). */
export interface LiveHubTtsRequest {
  text: string;
  type?: 'ssml';
  voice: string;
  language?: string;
  format: 'wav' | 'raw';
  encoding: 'LINEAR16';
  sampleRateHz: number;
  conversationId?: string;
}

export interface LiveHubTtsResult {
  contentType: string;
  audio: Buffer;
}

interface AbenaSynthesizeResponse {
  status: string;
  audio_base64?: string;
  message?: string;
}

/**
 * Bridges LiveHub's custom-integration TTS contract to Abena AI's own REST
 * API (https://abena.mobobi.com) — the two don't speak the same protocol
 * (LiveHub POSTs {text, voice, language, format, encoding, sampleRateHz,
 * conversationId} and wants raw audio bytes back; Abena AI takes
 * {text, voice, speed} and returns {audio_base64} JSON), so pointing
 * LiveHub's TTS URL straight at Abena AI 404s — confirmed live against the
 * "ZuZo Salon" bot connection before this proxy existed. LiveHub also only
 * accepts mono 16-bit PCM at 16000 Hz; Abena AI's WAV output isn't
 * guaranteed to already be in that shape, so the result is resampled.
 */
@Injectable()
export class TtsProxyService {
  private readonly logger = new Logger(TtsProxyService.name);

  constructor(private readonly config: ConfigService) {}

  async synthesize(req: LiveHubTtsRequest): Promise<LiveHubTtsResult> {
    const startedAt = Date.now();
    if (req.encoding !== 'LINEAR16') {
      throw badRequest('UNSUPPORTED_ENCODING', `Only LINEAR16 is supported, got ${req.encoding}`);
    }
    if (req.type === 'ssml') {
      // Abena AI has no SSML support — best-effort: strip tags so at least
      // the underlying words are still spoken, rather than reading markup
      // aloud.
      req = { ...req, text: req.text.replace(/<[^>]+>/g, '') };
    }
    const text = req.text.slice(0, ABENA_TEXT_LIMIT);

    const apiKey = this.config.get<string>('ABENA_API_KEY');
    const fetchStartedAt = Date.now();
    const res = await fetch(`${ABENA_BASE_URL}/tts/synthesize/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ text, voice: req.voice }),
    });
    const bodyText = await res.text();
    const fetchMs = Date.now() - fetchStartedAt;
    if (!res.ok) {
      this.logger.warn(`Abena AI synthesize failed (${res.status}) for voice ${req.voice} after ${fetchMs}ms: ${bodyText}`);
      throw badRequest('TTS_PROVIDER_ERROR', `Abena AI returned ${res.status}`);
    }
    const parsed = JSON.parse(bodyText) as AbenaSynthesizeResponse;
    if (parsed.status !== 'success' || !parsed.audio_base64) {
      throw badRequest('TTS_PROVIDER_ERROR', parsed.message ?? 'Abena AI returned no audio');
    }

    const wavBuffer = Buffer.from(parsed.audio_base64, 'base64');
    const decoded = decodeWav(wavBuffer);
    const linear16 = toLinear16Mono(decoded, req.sampleRateHz);

    const totalMs = Date.now() - startedAt;
    this.logger.log(
      `conversationId=${req.conversationId} voice=${req.voice} abenaFetchMs=${fetchMs} totalMs=${totalMs} ` +
        `sourceHz=${decoded.sampleRateHz} targetHz=${req.sampleRateHz} textLen=${text.length}`,
    );

    if (req.format === 'raw') {
      return { contentType: 'application/octet-stream', audio: linear16.data };
    }
    return { contentType: 'audio/wav', audio: encodeWav(linear16) };
  }
}
