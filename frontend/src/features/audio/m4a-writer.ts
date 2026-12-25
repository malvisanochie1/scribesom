import { SAMPLES_PER_AAC_FRAME, type AacConfig } from './aac-frames';
import { concatBytes } from './byte-source';

const FRAMES_PER_CHUNK = 64;

function u16(...values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 2);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setUint16(index * 2, value));
  return bytes;
}

function u32(...values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setUint32(index * 4, value));
  return bytes;
}

function ascii(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}

function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const size = content.reduce((sum, part) => sum + part.length, 8);
  return concatBytes([u32(size), ascii(type), ...content]);
}

const IDENTITY_MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function decoderDescriptor(config: AacConfig): Uint8Array {
  const specific = u16(
    (config.audioObjectType << 11) | (config.sampleRateIndex << 7) | (config.channels << 3),
  );
  const decoderSpecific = concatBytes([Uint8Array.of(0x05, specific.length), specific]);
  const decoderConfig = concatBytes([
    Uint8Array.of(0x04, 13 + decoderSpecific.length, 0x40, 0x15, 0, 0, 0),
    u32(0, 0),
    decoderSpecific,
  ]);
  const syncConfig = Uint8Array.of(0x06, 1, 2);
  return concatBytes([
    Uint8Array.of(0x03, 3 + decoderConfig.length + syncConfig.length, 0, 1, 0),
    decoderConfig,
    syncConfig,
  ]);
}

/** Wraps raw AAC frames in an M4A file, the format speech services accept. */
export function writeM4a(
  config: AacConfig,
  payloads: readonly Uint8Array[],
): Uint8Array<ArrayBuffer> {
  const duration = payloads.length * SAMPLES_PER_AAC_FRAME;
  const fileType = box('ftyp', ascii('M4A '), u32(0), ascii('M4A mp42isom'));

  const chunkOffsets: number[] = [];
  let position = 0;
  payloads.forEach((payload, index) => {
    if (index % FRAMES_PER_CHUNK === 0) chunkOffsets.push(position);
    position += payload.length;
  });
  const lastChunkFrames = payloads.length % FRAMES_PER_CHUNK;
  const hasShortLastChunk = lastChunkFrames > 0 && chunkOffsets.length > 1;

  const buildMovie = (dataStart: number): Uint8Array => {
    const audioEntry = box(
      'mp4a',
      u32(0),
      u16(0, 1),
      u32(0, 0),
      u16(config.channels, 16, 0, 0),
      u32(config.sampleRate * 65536),
      box('esds', u32(0), decoderDescriptor(config)),
    );
    const sampleTable = box(
      'stbl',
      box('stsd', u32(0, 1), audioEntry),
      box('stts', u32(0, 1, payloads.length, SAMPLES_PER_AAC_FRAME)),
      hasShortLastChunk
        ? box('stsc', u32(0, 2, 1, FRAMES_PER_CHUNK, 1, chunkOffsets.length, lastChunkFrames, 1))
        : box('stsc', u32(0, 1, 1, Math.min(payloads.length, FRAMES_PER_CHUNK), 1)),
      box('stsz', u32(0, 0, payloads.length, ...payloads.map((payload) => payload.length))),
      box('stco', u32(0, chunkOffsets.length, ...chunkOffsets.map((at) => at + dataStart))),
    );
    const media = box(
      'mdia',
      box('mdhd', u32(0, 0, 0, config.sampleRate, duration), u16(0x55c4, 0)),
      box('hdlr', u32(0, 0), ascii('soun'), u32(0, 0, 0), Uint8Array.of(0)),
      box(
        'minf',
        box('smhd', u32(0, 0)),
        box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
        sampleTable,
      ),
    );
    const track = box(
      'trak',
      box(
        'tkhd',
        u32(7, 0, 0, 1, 0, duration, 0, 0),
        u16(0, 0, 0x100, 0),
        IDENTITY_MATRIX,
        u32(0, 0),
      ),
      media,
    );
    const header = box(
      'mvhd',
      u32(0, 0, 0, config.sampleRate, duration, 0x10000),
      u16(0x100, 0),
      u32(0, 0),
      IDENTITY_MATRIX,
      u32(0, 0, 0, 0, 0, 0, 2),
    );
    return box('moov', header, track);
  };

  const dataStart = fileType.length + buildMovie(0).length + 8;
  return concatBytes([
    fileType,
    buildMovie(dataStart),
    u32(position + 8),
    ascii('mdat'),
    ...payloads,
  ]);
}
