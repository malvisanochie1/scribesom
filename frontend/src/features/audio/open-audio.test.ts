import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UnsupportedAudioError } from './audio.types';
import { memorySource } from './byte-source';
import { openAudio } from './open-audio';

const SOURCE_SECONDS = 30;
let folder: string;

function decodedSeconds(bytes: Uint8Array, name: string): number {
  const path = join(folder, `out-${name}`);
  writeFileSync(path, bytes);
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', '-xerror', '-i', path, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'],
    { maxBuffer: 1 << 26 },
  );
  return pcm.length / 2 / 16000;
}

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), 'audio-'));
  const tone = [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    `sine=frequency=330:duration=${SOURCE_SECONDS}`,
  ];
  const make = (name: string, ...options: string[]) =>
    execFileSync('ffmpeg', [...tone, ...options, join(folder, name)]);
  make('tone.aac', '-ar', '16000', '-ac', '1', '-c:a', 'aac', '-b:a', '32k');
  make('tone.m4a', '-ar', '44100', '-ac', '2', '-c:a', 'aac');
  make('tone.mp3', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '6');
  make('tone.wav', '-ar', '22050');
  execFileSync('ffmpeg', [
    ...tone,
    '-f',
    'lavfi',
    '-i',
    `testsrc=duration=${SOURCE_SECONDS}:size=160x120:rate=10`,
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    '-ar',
    '48000',
    join(folder, 'camera.mp4'),
  ]);
  make('voice.opus', '-c:a', 'libopus');
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

const load = (name: string) => memorySource(new Uint8Array(readFileSync(join(folder, name))));

describe('openAudio', () => {
  it.each(['tone.aac', 'tone.m4a', 'tone.mp3', 'tone.wav', 'camera.mp4'])(
    'cuts %s into clips that decode without errors',
    (name) => {
      const audio = openAudio(load(name), name.split('.')[1]);
      expect(audio.durationSeconds).toBeGreaterThan(SOURCE_SECONDS - 0.3);
      expect(audio.durationSeconds).toBeLessThan(SOURCE_SECONDS + 0.3);

      const clip = audio.clip(12, 10);
      expect(clip.startSeconds).toBeCloseTo(12, 0);
      const seconds = decodedSeconds(clip.bytes, `${name}.${clip.fileName}`);
      expect(seconds).toBeGreaterThan(9.7);
      expect(seconds).toBeLessThan(10.3);

      const tail = audio.clip(25, 600);
      expect(tail.durationSeconds).toBeCloseTo(5, 0);
    },
  );

  it('reads a recording that was cut off in the middle of a frame', () => {
    const whole = readFileSync(join(folder, 'tone.aac'));
    const cut = memorySource(new Uint8Array(whole.subarray(0, Math.floor(whole.length / 2) + 3)));
    const audio = openAudio(cut, 'aac');
    expect(audio.durationSeconds).toBeGreaterThan(SOURCE_SECONDS * 0.4);
    expect(decodedSeconds(audio.clip(0, 60).bytes, 'cut.m4a')).toBeGreaterThan(10);
  });

  it('sends short voice notes whole', () => {
    const clip = openAudio(load('voice.opus'), 'opus', SOURCE_SECONDS).clip(0, 600);
    expect(clip.fileName).toBe('clip.ogg');
    expect(decodedSeconds(clip.bytes, 'voice.ogg')).toBeGreaterThan(29);
  });

  it.each([
    ['nothing', new Uint8Array(0)],
    ['zeros', new Uint8Array(5000)],
    [
      'a broken mp4',
      Uint8Array.from([0, 0, 0, 16, ...Buffer.from('ftypM4A '), ...new Array(40).fill(7)]),
    ],
    ['a cut-off wav', Uint8Array.from([...Buffer.from('RIFF\0\0\0\0WAVEfmt '), 9, 0, 0, 0, 1])],
  ])('rejects %s with a clear error', (_label, bytes) => {
    expect(() => openAudio(memorySource(bytes), 'm4a')).toThrow(UnsupportedAudioError);
  });
});
