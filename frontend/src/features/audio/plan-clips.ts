import type { Clip } from '@shared/teachings/teaching-row';
import { CLIP_OVERLAP_SECONDS, CLIP_SECONDS, MAX_CLIP_BYTES } from '@/config/recording';
import type { SplittableAudio } from './audio.types';

const FEWEST_SECONDS = 30;

function chooseClipSeconds(audio: SplittableAudio): number {
  const sample = audio.durationSeconds > 0 ? audio.clip(0, 10) : null;
  if (!sample || sample.durationSeconds <= 0) return CLIP_SECONDS;
  const bytesPerSecond = sample.bytes.length / sample.durationSeconds;
  const longest = Math.floor(MAX_CLIP_BYTES / bytesPerSecond) - CLIP_OVERLAP_SECONDS;
  return Math.max(FEWEST_SECONDS, Math.min(CLIP_SECONDS, longest));
}

/** Decides how a recording is cut into parts that overlap slightly at each join. */
export function planClips(audio: SplittableAudio): Clip[] {
  const seconds = chooseClipSeconds(audio);
  const count = Math.max(1, Math.ceil((audio.durationSeconds - 1) / seconds));
  const { mimeType, fileName } = audio.clip(0, 1);
  const extension = fileName.split('.').at(-1);
  return Array.from({ length: count }, (_, index) => {
    const startSeconds = index * seconds;
    const remaining = Math.max(0, audio.durationSeconds - startSeconds);
    return {
      name: `clip-${String(index).padStart(3, '0')}.${extension}`,
      mimeType,
      startSeconds,
      durationSeconds:
        index === count - 1 ? remaining + 1 : Math.min(remaining, seconds + CLIP_OVERLAP_SECONDS),
    };
  });
}
