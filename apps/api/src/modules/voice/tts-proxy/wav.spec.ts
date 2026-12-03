import { decodeWav, encodeWav, toLinear16Mono } from './wav';

function sineWavePcm16(sampleRateHz: number, numChannels: number, durationSec: number): Buffer {
  const numSamples = Math.round(sampleRateHz * durationSec);
  const buf = Buffer.alloc(numSamples * numChannels * 2);
  for (let i = 0; i < numSamples; i++) {
    const value = Math.round(1000 * Math.sin((2 * Math.PI * 440 * i) / sampleRateHz));
    for (let ch = 0; ch < numChannels; ch++) {
      buf.writeInt16LE(value, (i * numChannels + ch) * 2);
    }
  }
  return buf;
}

describe('wav codec', () => {
  it('round-trips encodeWav(decodeWav(x)) exactly', () => {
    const pcm = { sampleRateHz: 16000, numChannels: 1, bitsPerSample: 16, data: sineWavePcm16(16000, 1, 0.01) };
    const wav = encodeWav(pcm);
    const decoded = decodeWav(wav);
    expect(decoded.sampleRateHz).toBe(16000);
    expect(decoded.numChannels).toBe(1);
    expect(decoded.bitsPerSample).toBe(16);
    expect(decoded.data).toEqual(pcm.data);
  });

  it('rejects a non-RIFF buffer', () => {
    expect(() => decodeWav(Buffer.from('not a wav file at all'))).toThrow('Not a RIFF/WAVE file');
  });

  it('downmixes stereo to mono', () => {
    const stereo = { sampleRateHz: 16000, numChannels: 2, bitsPerSample: 16, data: sineWavePcm16(16000, 2, 0.01) };
    const mono = toLinear16Mono(stereo, 16000);
    expect(mono.numChannels).toBe(1);
    expect(mono.sampleRateHz).toBe(16000);
    expect(mono.data.length).toBe(stereo.data.length / 2);
  });

  it('resamples a higher sample rate down to the target rate', () => {
    const highRate = { sampleRateHz: 24000, numChannels: 1, bitsPerSample: 16, data: sineWavePcm16(24000, 1, 0.1) };
    const resampled = toLinear16Mono(highRate, 16000);
    expect(resampled.sampleRateHz).toBe(16000);
    // 0.1s at 16kHz mono 16-bit = 1600 samples * 2 bytes, within rounding.
    expect(resampled.data.length).toBeCloseTo(1600 * 2, -1);
  });

  it('rejects anything other than 16-bit PCM', () => {
    const eightBit = { sampleRateHz: 16000, numChannels: 1, bitsPerSample: 8, data: Buffer.alloc(10) };
    expect(() => toLinear16Mono(eightBit, 16000)).toThrow(/16-bit/);
  });

  it('decodes a WAV with an extra metadata chunk before fmt/data', () => {
    const pcm = sineWavePcm16(16000, 1, 0.01);
    const junk = Buffer.from('JUNK\x04\x00\x00\x00abcd', 'ascii');
    const fmtChunk = Buffer.alloc(8 + 16);
    fmtChunk.write('fmt ', 0, 'ascii');
    fmtChunk.writeUInt32LE(16, 4);
    fmtChunk.writeUInt16LE(1, 8);
    fmtChunk.writeUInt16LE(1, 10);
    fmtChunk.writeUInt32LE(16000, 12);
    fmtChunk.writeUInt32LE(32000, 16);
    fmtChunk.writeUInt16LE(2, 20);
    fmtChunk.writeUInt16LE(16, 22);
    const dataChunk = Buffer.concat([Buffer.from('data', 'ascii'), Buffer.alloc(4), pcm]);
    dataChunk.writeUInt32LE(pcm.length, 4);
    const riffBody = Buffer.concat([Buffer.from('WAVE', 'ascii'), junk, fmtChunk, dataChunk]);
    const wav = Buffer.concat([Buffer.from('RIFF', 'ascii'), Buffer.alloc(4), riffBody]);
    wav.writeUInt32LE(riffBody.length, 4);

    const decoded = decodeWav(wav);
    expect(decoded.sampleRateHz).toBe(16000);
    expect(decoded.data).toEqual(pcm);
  });
});
