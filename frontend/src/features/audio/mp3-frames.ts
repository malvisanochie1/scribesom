import type { ByteSource } from './byte-source';

const SCAN_WINDOW_BYTES = 1 << 20;
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES = [44100, 48000, 32000];

export interface Mp3Frames {
  offsets: number[];
  end: number;
  secondsPerFrame: number;
}

interface FrameInfo {
  bytes: number;
  seconds: number;
}

function parseFrame(window: Uint8Array, at: number): FrameInfo | null {
  if (window[at] !== 0xff || (window[at + 1] & 0xe0) !== 0xe0) return null;
  const version = (window[at + 1] >> 3) & 3;
  const layer = (window[at + 1] >> 1) & 3;
  const bitrateIndex = window[at + 2] >> 4;
  const rateIndex = (window[at + 2] >> 2) & 3;
  if (version === 1 || layer !== 1 || rateIndex === 3) return null;
  if (bitrateIndex === 0 || bitrateIndex === 15) return null;

  const isVersion1 = version === 3;
  const sampleRate = SAMPLE_RATES[rateIndex] / (isVersion1 ? 1 : version === 2 ? 2 : 4);
  const bitrate = (isVersion1 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex] * 1000;
  const samples = isVersion1 ? 1152 : 576;
  const padding = (window[at + 2] >> 1) & 1;
  return {
    bytes: Math.floor((samples / 8) * (bitrate / sampleRate)) + padding,
    seconds: samples / sampleRate,
  };
}

function skipId3(source: ByteSource): number {
  const header = source.read(0, 10);
  if (header.length < 10 || header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) {
    return 0;
  }
  return (header[6] << 21) + (header[7] << 14) + (header[8] << 7) + header[9] + 10;
}

export function scanMp3(source: ByteSource): Mp3Frames | null {
  const offsets: number[] = [];
  let secondsPerFrame = 0;
  let end = 0;
  let position = skipId3(source);
  let windowStart = 0;
  let window = new Uint8Array(0);

  while (position + 4 <= source.size) {
    let at = position - windowStart;
    if (at < 0 || at + 4 > window.length) {
      windowStart = position;
      window = new Uint8Array(source.read(position, SCAN_WINDOW_BYTES));
      at = 0;
      if (window.length < 4) break;
    }
    const frame = parseFrame(window, at);
    if (!frame) {
      position += 1;
      continue;
    }
    secondsPerFrame ||= frame.seconds;
    offsets.push(position);
    position += frame.bytes;
    end = Math.min(position, source.size);
  }

  return offsets.length > 1 ? { offsets, end, secondsPerFrame } : null;
}
