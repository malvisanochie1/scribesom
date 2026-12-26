import { describe, expect, it } from 'vitest';
import type { SplittableAudio } from './audio.types';
import { planClips } from './plan-clips';

const recording = (durationSeconds: number, bytesPerSecond = 4000): SplittableAudio => ({
  durationSeconds,
  clip: (startSeconds, seconds) => ({
    bytes: new Uint8Array(Math.min(seconds, durationSeconds || seconds) * bytesPerSecond),
    mimeType: 'audio/mp4',
    fileName: 'clip.m4a',
    startSeconds,
    durationSeconds: Math.min(seconds, durationSeconds),
  }),
});

describe('planClips', () => {
  it('covers a two-hour teaching with overlapping parts and no gaps', () => {
    const clips = planClips(recording(7200));
    expect(clips).toHaveLength(12);
    expect(clips[0]).toEqual({
      name: 'clip-000.m4a',
      mimeType: 'audio/mp4',
      startSeconds: 0,
      durationSeconds: 605,
    });
    clips.slice(1).forEach((clip, index) => {
      const previous = clips[index];
      expect(clip.startSeconds).toBeLessThan(previous.startSeconds + previous.durationSeconds);
    });
    const last = clips.at(-1)!;
    expect(last.startSeconds + last.durationSeconds).toBeGreaterThanOrEqual(7200);
  });

  it('makes shorter parts of a heavy file', () => {
    const clips = planClips(recording(3600, 176400));
    clips.forEach(({ durationSeconds }) => expect(durationSeconds * 176400).toBeLessThan(15 << 20));
  });

  it('handles very short recordings and unknown lengths', () => {
    expect(planClips(recording(3))).toHaveLength(1);
    expect(planClips(recording(0))).toHaveLength(1);
    expect(planClips(recording(600.4))).toHaveLength(1);
  });
});
