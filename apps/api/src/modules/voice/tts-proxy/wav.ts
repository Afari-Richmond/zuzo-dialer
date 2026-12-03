/**
 * Minimal WAV codec — no external audio library, just enough to bridge
 * Abena AI's WAV output (whatever sample rate/channel count it returns) to
 * the single format LiveHub's custom TTS API accepts: mono 16-bit PCM
 * (LINEAR16) at exactly 16000 Hz.
 */

export interface PcmAudio {
  sampleRateHz: number;
  numChannels: number;
  bitsPerSample: number;
  /** Raw PCM sample bytes, no WAV header. */
  data: Buffer;
}

/** Walks a WAV file's RIFF chunks to find 'fmt ' and 'data' — doesn't
 * assume they're the first two chunks (some encoders add metadata chunks
 * first, e.g. 'LIST'). */
export function decodeWav(buf: Buffer): PcmAudio {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a RIFF/WAVE file');
  }
  let offset = 12;
  let sampleRateHz: number | undefined;
  let numChannels: number | undefined;
  let bitsPerSample: number | undefined;
  let data: Buffer | undefined;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;
    if (chunkId === 'fmt ') {
      numChannels = buf.readUInt16LE(chunkStart + 2);
      sampleRateHz = buf.readUInt32LE(chunkStart + 4);
      bitsPerSample = buf.readUInt16LE(chunkStart + 14);
    } else if (chunkId === 'data') {
      data = buf.subarray(chunkStart, chunkStart + chunkSize);
    }
    // Chunks are word-aligned: a odd-sized chunk has a padding byte after it.
    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (sampleRateHz === undefined || numChannels === undefined || bitsPerSample === undefined || !data) {
    throw new Error('WAV file missing fmt or data chunk');
  }
  return { sampleRateHz, numChannels, bitsPerSample, data };
}

/** Wraps raw PCM bytes in a standard 44-byte canonical WAV header. */
export function encodeWav(pcm: PcmAudio): Buffer {
  const { sampleRateHz, numChannels, bitsPerSample, data } = pcm;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRateHz * blockAlign;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRateHz, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Downmixes multi-channel 16-bit PCM to mono by averaging channels. */
function toMono16(pcm: PcmAudio): Int16Array {
  const samplesPerChannel = pcm.data.length / 2 / pcm.numChannels;
  const out = new Int16Array(samplesPerChannel);
  for (let i = 0; i < samplesPerChannel; i++) {
    let sum = 0;
    for (let ch = 0; ch < pcm.numChannels; ch++) {
      sum += pcm.data.readInt16LE((i * pcm.numChannels + ch) * 2);
    }
    out[i] = Math.round(sum / pcm.numChannels);
  }
  return out;
}

/** Linear-interpolation resample — adequate for speech; avoids pulling in a
 * DSP library for what's otherwise a single-purpose bridge. */
function resampleLinear(samples: Int16Array, fromHz: number, toHz: number): Int16Array {
  if (fromHz === toHz) return samples;
  const ratio = toHz / fromHz;
  const outLength = Math.round(samples.length * ratio);
  const out = new Int16Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcPos = i / ratio;
    const srcIndex = Math.floor(srcPos);
    const frac = srcPos - srcIndex;
    const a = samples[Math.min(srcIndex, samples.length - 1)];
    const b = samples[Math.min(srcIndex + 1, samples.length - 1)];
    out[i] = Math.round(a + (b - a) * frac);
  }
  return out;
}

/** Converts arbitrary PCM (any sample rate, mono or multi-channel, 16-bit)
 * to mono 16-bit PCM at exactly targetHz — the shape LiveHub requires. */
export function toLinear16Mono(pcm: PcmAudio, targetHz: number): PcmAudio {
  if (pcm.bitsPerSample !== 16) {
    throw new Error(`Unsupported bit depth from TTS provider: ${pcm.bitsPerSample}-bit (expected 16-bit)`);
  }
  const mono = pcm.numChannels === 1 ? new Int16Array(pcm.data.buffer, pcm.data.byteOffset, pcm.data.length / 2) : toMono16(pcm);
  const resampled = resampleLinear(mono, pcm.sampleRateHz, targetHz);
  return {
    sampleRateHz: targetHz,
    numChannels: 1,
    bitsPerSample: 16,
    data: Buffer.from(resampled.buffer, resampled.byteOffset, resampled.byteLength),
  };
}
