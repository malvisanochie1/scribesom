import { sampleRateFromIndex, type AacConfig, type AacFrames } from './aac-frames';
import { UnsupportedAudioError } from './audio.types';
import { readAscii, type ByteSource } from './byte-source';

const MAX_INDEX_BYTES = 64 << 20;

interface Box {
  type: string;
  start: number;
  end: number;
}

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readUint64(view: DataView, at: number): number {
  return view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);
}

function findMovieIndex(source: ByteSource): Uint8Array {
  let position = 0;
  while (position + 8 <= source.size) {
    const header = source.read(position, 16);
    if (header.length < 8) break;
    const view = viewOf(header);
    let size = view.getUint32(0);
    let headerBytes = 8;
    if (size === 1 && header.length >= 16) {
      size = readUint64(view, 8);
      headerBytes = 16;
    }
    if (size === 0) size = source.size - position;
    if (size < headerBytes) break;
    if (readAscii(header, 4, 4) === 'moov') {
      if (size > MAX_INDEX_BYTES) break;
      return source.read(position + headerBytes, size - headerBytes);
    }
    position += size;
  }
  throw new UnsupportedAudioError('The file has no readable audio index');
}

function childBoxes(bytes: Uint8Array, start: number, end: number): Box[] {
  const view = viewOf(bytes);
  const boxes: Box[] = [];
  let position = start;
  while (position + 8 <= end) {
    const size = view.getUint32(position);
    if (size < 8 || position + size > end) break;
    boxes.push({
      type: readAscii(bytes, position + 4, 4),
      start: position + 8,
      end: position + size,
    });
    position += size;
  }
  return boxes;
}

function descend(bytes: Uint8Array, from: Box, ...path: string[]): Box | undefined {
  let current: Box | undefined = from;
  for (const type of path) {
    if (!current) return undefined;
    current = childBoxes(bytes, current.start, current.end).find((child) => child.type === type);
  }
  return current;
}

/** Finds the AudioSpecificConfig bytes (descriptor tag 5) inside an esds box. */
function readAacConfig(bytes: Uint8Array, esds: Box): AacConfig | null {
  let position = esds.start + 4;
  while (position < esds.end - 2) {
    const tag = bytes[position];
    position += 1;
    let length = 0;
    let next: number;
    do {
      next = bytes[position];
      length = (length << 7) | (next & 0x7f);
      position += 1;
    } while (next & 0x80 && position < esds.end);

    if (tag === 0x03) {
      position += 3;
    } else if (tag === 0x04) {
      position += 13;
    } else if (tag === 0x05 && length >= 2) {
      const packed = (bytes[position] << 8) | bytes[position + 1];
      const sampleRateIndex = (packed >> 7) & 15;
      const sampleRate = sampleRateFromIndex(sampleRateIndex);
      const audioObjectType = packed >> 11;
      if (!sampleRate || audioObjectType < 1 || audioObjectType > 4) return null;
      return { audioObjectType, sampleRateIndex, sampleRate, channels: (packed >> 3) & 15 };
    } else {
      position += length;
    }
  }
  return null;
}

/** Lists the AAC frames of the first sound track of an MP4, M4A or MOV file. */
export function readMp4Frames(source: ByteSource): AacFrames {
  const bytes = findMovieIndex(source);
  const view = viewOf(bytes);
  const movie: Box = { type: 'moov', start: 0, end: bytes.length };

  for (const track of childBoxes(bytes, 0, bytes.length).filter((child) => child.type === 'trak')) {
    const handler = descend(bytes, track, 'mdia', 'hdlr');
    if (!handler || readAscii(bytes, handler.start + 8, 4) !== 'soun') continue;

    const table = descend(bytes, track, 'mdia', 'minf', 'stbl');
    const description = table && descend(bytes, table, 'stsd');
    const sizeBox = table && descend(bytes, table, 'stsz');
    const mapBox = table && descend(bytes, table, 'stsc');
    const offsetBox = table && (descend(bytes, table, 'stco') ?? descend(bytes, table, 'co64'));
    if (!description || !sizeBox || !mapBox || !offsetBox) continue;

    const entry = childBoxes(bytes, description.start + 8, description.end)[0];
    if (entry?.type !== 'mp4a') continue;
    const version = view.getUint16(entry.start + 8);
    const extraBytes = version === 1 ? 16 : version === 2 ? 36 : 0;
    const extensions = childBoxes(bytes, entry.start + 28 + extraBytes, entry.end);
    const wave = extensions.find((child) => child.type === 'wave');
    const esds =
      extensions.find((child) => child.type === 'esds') ??
      (wave && childBoxes(bytes, wave.start, wave.end).find((child) => child.type === 'esds'));
    const config = esds && readAacConfig(bytes, esds);
    if (!config) continue;

    const fixedSize = view.getUint32(sizeBox.start + 4);
    const frameCount = view.getUint32(sizeBox.start + 8);
    const chunkCount = view.getUint32(offsetBox.start + 4);
    const mapCount = view.getUint32(mapBox.start + 4);
    const isWide = offsetBox.type === 'co64';

    const offsets: number[] = [];
    const sizes: number[] = [];
    let mapIndex = 0;
    for (let chunk = 1; chunk <= chunkCount && offsets.length < frameCount; chunk += 1) {
      while (
        mapIndex + 1 < mapCount &&
        view.getUint32(mapBox.start + 8 + (mapIndex + 1) * 12) <= chunk
      ) {
        mapIndex += 1;
      }
      const framesInChunk = view.getUint32(mapBox.start + 8 + mapIndex * 12 + 4);
      let position = isWide
        ? readUint64(view, offsetBox.start + 8 + (chunk - 1) * 8)
        : view.getUint32(offsetBox.start + 8 + (chunk - 1) * 4);
      for (let frame = 0; frame < framesInChunk && offsets.length < frameCount; frame += 1) {
        const size = fixedSize || view.getUint32(sizeBox.start + 12 + offsets.length * 4);
        offsets.push(position);
        sizes.push(size);
        position += size;
      }
    }
    if (offsets.length > 0) return { config, offsets, sizes };
  }

  throw new UnsupportedAudioError(`No AAC sound track found (${movie.end} byte index)`);
}
