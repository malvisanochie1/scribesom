import { SAMPLES_PER_AAC_FRAME, readFrames, scanAdts, type AacFrames } from './aac-frames';
import { UnsupportedAudioError, type AudioClip, type SplittableAudio } from './audio.types';
import { concatBytes, readAscii, type ByteSource } from './byte-source';
import { writeM4a } from './m4a-writer';
import { scanMp3 } from './mp3-frames';
import { readMp4Frames } from './mp4-reader';

/** Files in other formats are sent whole, so they must fit in one request. */
const MAX_WHOLE_FILE_BYTES = 24 << 20;

const WHOLE_FILE_TYPES: Record<string, string> = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
};

function copyBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes);
}

function openAac(source: ByteSource, frames: AacFrames): SplittableAudio {
  const secondsPerFrame = SAMPLES_PER_AAC_FRAME / frames.config.sampleRate;
  return {
    durationSeconds: frames.offsets.length * secondsPerFrame,
    clip(startSeconds, durationSeconds) {
      const first = Math.max(0, Math.floor(startSeconds / secondsPerFrame));
      const end = Math.min(
        frames.offsets.length,
        first + Math.max(1, Math.ceil(durationSeconds / secondsPerFrame)),
      );
      const payloads = readFrames(source, frames, first, end);
      return {
        bytes: writeM4a(frames.config, payloads),
        mimeType: 'audio/mp4',
        fileName: 'clip.m4a',
        startSeconds: first * secondsPerFrame,
        durationSeconds: payloads.length * secondsPerFrame,
      };
    },
  };
}

function openMp3(source: ByteSource): SplittableAudio | null {
  const frames = scanMp3(source);
  if (!frames) return null;
  const { offsets, secondsPerFrame } = frames;
  return {
    durationSeconds: offsets.length * secondsPerFrame,
    clip(startSeconds, durationSeconds) {
      const first = Math.min(
        offsets.length - 1,
        Math.max(0, Math.floor(startSeconds / secondsPerFrame)),
      );
      const end = Math.min(
        offsets.length,
        first + Math.max(1, Math.ceil(durationSeconds / secondsPerFrame)),
      );
      const endOffset = end < offsets.length ? offsets[end] : frames.end;
      return {
        bytes: copyBytes(source.read(offsets[first], endOffset - offsets[first])),
        mimeType: 'audio/mpeg',
        fileName: 'clip.mp3',
        startSeconds: first * secondsPerFrame,
        durationSeconds: (end - first) * secondsPerFrame,
      };
    },
  };
}

function openWav(source: ByteSource): SplittableAudio {
  let position = 12;
  let format: Uint8Array | null = null;
  while (position + 8 <= source.size) {
    const header = source.read(position, 8);
    const size = new DataView(header.buffer, header.byteOffset).getUint32(4, true);
    const type = readAscii(header, 0, 4);
    if (type === 'fmt ') format = copyBytes(source.read(position + 8, size));
    if (type === 'data' && format) {
      return wavClips(source, format, position + 8, Math.min(size, source.size - position - 8));
    }
    position += 8 + size + (size % 2);
  }
  throw new UnsupportedAudioError('The WAV file has no sound data');
}

function wavClips(
  source: ByteSource,
  format: Uint8Array,
  dataStart: number,
  dataBytes: number,
): SplittableAudio {
  const view = new DataView(format.buffer, format.byteOffset);
  const bytesPerSecond = view.getUint32(8, true);
  const blockBytes = view.getUint16(12, true);
  if (!bytesPerSecond || !blockBytes) throw new UnsupportedAudioError('The WAV header is damaged');

  const align = (seconds: number) =>
    Math.floor((seconds * bytesPerSecond) / blockBytes) * blockBytes;
  return {
    durationSeconds: dataBytes / bytesPerSecond,
    clip(startSeconds, durationSeconds) {
      const start = Math.min(align(startSeconds), dataBytes);
      const length = Math.min(align(durationSeconds), dataBytes - start);
      const head = new Uint8Array(20 + format.length + 8);
      const headView = new DataView(head.buffer);
      const writeText = (text: string, at: number) =>
        [...text].forEach((character, index) => (head[at + index] = character.charCodeAt(0)));
      writeText('RIFF', 0);
      headView.setUint32(4, head.length - 8 + length, true);
      writeText('WAVEfmt ', 8);
      headView.setUint32(16, format.length, true);
      head.set(format, 20);
      writeText('data', 20 + format.length);
      headView.setUint32(24 + format.length, length, true);
      return {
        bytes: concatBytes([head, source.read(dataStart + start, length)]),
        mimeType: 'audio/wav',
        fileName: 'clip.wav',
        startSeconds: start / bytesPerSecond,
        durationSeconds: length / bytesPerSecond,
      };
    },
  };
}

function openWhole(
  source: ByteSource,
  extension: string,
  knownDuration: number | undefined,
): SplittableAudio {
  const mimeType = WHOLE_FILE_TYPES[extension];
  if (!mimeType) throw new UnsupportedAudioError(`Unknown audio format: ${extension}`);
  if (source.size > MAX_WHOLE_FILE_BYTES) {
    throw new UnsupportedAudioError(`${extension} file is too large to send in one piece`);
  }
  const durationSeconds = knownDuration ?? 0;
  const whole = (): AudioClip => ({
    bytes: copyBytes(source.read(0, source.size)),
    mimeType,
    fileName: `clip.${extension === 'opus' ? 'ogg' : extension}`,
    startSeconds: 0,
    durationSeconds,
  });
  return { durationSeconds, clip: whole };
}

/** Recognises the file by its content first, because phone file names lie. */
export function openAudio(
  source: ByteSource,
  extension: string,
  knownDuration?: number,
): SplittableAudio {
  if (source.size < 16) throw new UnsupportedAudioError('The file is empty');
  const head = source.read(0, 16);
  if (readAscii(head, 4, 4) === 'ftyp') return openAac(source, readMp4Frames(source));
  if (readAscii(head, 0, 4) === 'RIFF' && readAscii(head, 8, 4) === 'WAVE') return openWav(source);

  const normalised = extension.toLowerCase();
  if (normalised in WHOLE_FILE_TYPES) return openWhole(source, normalised, knownDuration);
  if (normalised === 'aac' || (head[0] === 0xff && (head[1] & 0xf6) === 0xf0)) {
    const frames = scanAdts(source);
    if (frames) return openAac(source, frames);
  }
  const mp3 = openMp3(source);
  if (mp3) return mp3;
  throw new UnsupportedAudioError(`Unknown audio format: ${normalised}`);
}
