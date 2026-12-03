import { ConfigService } from '@nestjs/config';
import { TtsProxyService, type LiveHubTtsRequest } from './tts-proxy.service';
import { encodeWav } from './wav';

function fakeAbenaWav(sampleRateHz: number): Buffer {
  const data = Buffer.alloc(100);
  return encodeWav({ sampleRateHz, numChannels: 1, bitsPerSample: 16, data });
}

function baseRequest(overrides: Partial<LiveHubTtsRequest> = {}): LiveHubTtsRequest {
  return {
    text: 'Hello',
    voice: 'akua_eng',
    language: 'en-GH',
    format: 'wav',
    encoding: 'LINEAR16',
    sampleRateHz: 16000,
    conversationId: 'conv-1',
    ...overrides,
  };
}

describe('TtsProxyService', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('forwards text/voice to Abena AI and returns LiveHub-shaped WAV audio', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({ status: 'success', audio_base64: fakeAbenaWav(24000).toString('base64') }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const service = new TtsProxyService(new ConfigService({}));
    const result = await service.synthesize(baseRequest());

    expect(mockFetch).toHaveBeenCalledWith(
      'https://abena.mobobi.com/playground/api/v1/tts/synthesize/',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ text: 'Hello', voice: 'akua_eng' }),
      }),
    );
    expect(result.contentType).toBe('audio/wav');
    // Resampled from 24000 -> requested 16000.
    expect(result.audio.toString('ascii', 0, 4)).toBe('RIFF');
  });

  it('returns raw PCM bytes (no WAV header) when format is "raw"', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({ status: 'success', audio_base64: fakeAbenaWav(16000).toString('base64') }),
    }) as unknown as typeof fetch;

    const service = new TtsProxyService(new ConfigService({}));
    const result = await service.synthesize(baseRequest({ format: 'raw' }));

    expect(result.contentType).toBe('application/octet-stream');
    expect(result.audio.toString('ascii', 0, 4)).not.toBe('RIFF');
  });

  it('throws a clean error when Abena AI responds with a non-2xx status', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 402,
      text: async () => JSON.stringify({ message: 'insufficient credits' }),
    }) as unknown as typeof fetch;

    const service = new TtsProxyService(new ConfigService({}));
    await expect(service.synthesize(baseRequest())).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'TTS_PROVIDER_ERROR' }),
    });
  });

  it('rejects any encoding other than LINEAR16 before calling the provider', async () => {
    const mockFetch = jest.fn();
    global.fetch = mockFetch as unknown as typeof fetch;

    const service = new TtsProxyService(new ConfigService({}));
    await expect(
      service.synthesize({ ...baseRequest(), encoding: 'OTHER' as 'LINEAR16' }),
    ).rejects.toMatchObject({ response: expect.objectContaining({ errorCode: 'UNSUPPORTED_ENCODING' }) });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('strips SSML tags before sending to Abena AI, which has no SSML support', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({ status: 'success', audio_base64: fakeAbenaWav(16000).toString('base64') }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const service = new TtsProxyService(new ConfigService({}));
    await service.synthesize(baseRequest({ type: 'ssml', text: '<speak>Hello</speak>' }));

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ body: JSON.stringify({ text: 'Hello', voice: 'akua_eng' }) }),
    );
  });
});
