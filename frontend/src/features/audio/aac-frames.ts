import { concatBytes, type ByteSource } from './byte-source';

export const SAMPLES_PER_AAC_FRAME = 1024;
const ADTS_HEADER_BYTES = 7;
const SCAN_WINDOW_BYTES = 1 << 20;
const SAMPLE_RATES = [
  96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350,
];

export interface AacConfig {
  audioObjectType: number;
  sampleRateIndex: number;
  sampleRate: number;
  channels: number;
}

export interface AacFrames {
  config: AacConfig;
  offsets: number[];
  sizes: number[];
}

export function sampleRateFromIndex(index: number): number | undefined {
  return SAMPLE_RATES[index];
}

function isAdtsHeader(bytes: Uint8Array, at: number): boolean {
  return bytes[at] === 0xff && (bytes[at + 1] & 0xf6) === 0xf0;
}

/**
 * Lists every audio frame of an ADTS stream. The format has no closing index,
 * so a recording cut short by a crash or a dead battery is still readable; a
 * half-written last frame is dropped and damaged bytes are skipped.
 */
export function scanAdts(source: ByteSource, startOffset = 0): AacFrames | null {
  const offsets: number[] = [];
  const sizes: number[] = [];
  let config: AacConfig | null = null;
  let position = startOffset;
  let windowStart = 0;
  let window = new Uint8Array(0);

  while (position + ADTS_HEADER_BYTES <= source.size) {
    let at = position - windowStart;
    if (at < 0 || at + ADTS_HEADER_BYTES > window.length) {
      windowStart = position;
      window = new Uint8Array(source.read(position, SCAN_WINDOW_BYTES));
      at = 0;
      if (window.length < ADTS_HEADER_BYTES) break;
    }
    if (!isAdtsHeader(window, at)) {
      position += 1;
      continue;
    }

    const headerBytes = window[at + 1] & 1 ? 7 : 9;
    const frameBytes = ((window[at + 3] & 3) << 11) | (window[at + 4] << 3) | (window[at + 5] >> 5);
    const sampleRateIndex = (window[at + 2] >> 2) & 15;
    const sampleRate = sampleRateFromIndex(sampleRateIndex);
    if (frameBytes <= headerBytes || !sampleRate) {
      position += 1;
      continue;
    }
    if (position + frameBytes > source.size) break;

    config ??= {
      audioObjectType: (window[at + 2] >> 6) + 1,
      sampleRateIndex,
      sampleRate,
      channels: ((window[at + 2] & 1) << 2) | (window[at + 3] >> 6),
    };
    offsets.push(position + headerBytes);
    sizes.push(frameBytes - headerBytes);
    position += frameBytes;
  }

  return config ? { config, offsets, sizes } : null;
}

/** Reads consecutive frames with as few disk reads as possible. */
export function readFrames(
  source: ByteSource,
  frames: AacFrames,
  first: number,
  end: number,
): Uint8Array[] {
  const payloads: Uint8Array[] = [];
  let index = first;
  while (index < end) {
    const start = frames.offsets[index];
    let last = index;
    while (
      last + 1 < end &&
      frames.offsets[last + 1] >= frames.offsets[last] &&
      frames.offsets[last + 1] - (frames.offsets[last] + frames.sizes[last]) < 4096 &&
      frames.offsets[last + 1] + frames.sizes[last + 1] - start < SCAN_WINDOW_BYTES
    ) {
      last += 1;
    }
    const block = source.read(start, frames.offsets[last] + frames.sizes[last] - start);
    for (; index <= last; index += 1) {
      const at = frames.offsets[index] - start;
      payloads.push(block.subarray(at, at + frames.sizes[index]));
    }
  }
  return payloads;
}

export function toAdts(config: AacConfig, payloads: readonly Uint8Array[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const payload of payloads) {
    const size = payload.length + ADTS_HEADER_BYTES;
    parts.push(
      Uint8Array.of(
        0xff,
        0xf1,
        ((config.audioObjectType - 1) << 6) |
          (config.sampleRateIndex << 2) |
          ((config.channels >> 2) & 1),
        ((config.channels & 3) << 6) | (size >> 11),
        (size >> 3) & 0xff,
        ((size & 7) << 5) | 0x1f,
        0xfc,
      ),
      payload,
    );
  }
  return concatBytes(parts);
}
