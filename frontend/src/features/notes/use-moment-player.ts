import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useState } from 'react';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import type { AudioClip } from '../audio/audio.types';
import { memorySource } from '../audio/byte-source';
import { openAudio } from '../audio/open-audio';
import { fetchClip } from '../teachings/teaching-server';
import type { Teaching } from '../teachings/teaching.types';

const LEAD_IN_SECONDS = 6;
const MOMENT_SECONDS = 45;

const extensionOf = (name: string) => name.split('.').at(-1) ?? '';

/** Cuts the moment from the recording on this phone, or from the team's copy. */
async function cutMoment(teaching: Teaching, startSeconds: number): Promise<AudioClip> {
  const { id, audioFile, durationSeconds, clips = [] } = teaching;
  if (audioFile) {
    const recording = await deviceFiles.openRecording(audioFile);
    try {
      const audio = openAudio(recording, extensionOf(audioFile), durationSeconds);
      return audio.clip(startSeconds, MOMENT_SECONDS);
    } finally {
      recording.close();
    }
  }
  const part = clips.findLast((clip) => clip.startSeconds <= startSeconds);
  if (!part) throw new Error('No recording for this moment');
  const audio = openAudio(
    memorySource(await fetchClip(id, part)),
    extensionOf(part.name),
    part.durationSeconds,
  );
  return audio.clip(startSeconds - part.startSeconds, MOMENT_SECONDS);
}

/** Plays the part of the recording a warning is about. */
export function useMomentPlayer(teaching: Teaching) {
  const player = useAudioPlayer(null);
  const { playing } = useAudioPlayerStatus(player);
  const [activeId, setActiveId] = useState<string | null>(null);

  const toggle = useCallback(
    async (id: string, atSeconds: number) => {
      if (playing && activeId === id) {
        player.pause();
        return;
      }
      try {
        const clip = await cutMoment(teaching, Math.max(0, atSeconds - LEAD_IN_SECONDS));
        const name = `moment-${Date.now()}.${extensionOf(clip.fileName)}`;
        player.replace({ uri: await deviceFiles.writeShareable(name, clip.bytes) });
        setActiveId(id);
        player.play();
      } catch (error) {
        reportError('play moment', error);
      }
    },
    [activeId, player, playing, teaching],
  );

  return { playingId: playing ? activeId : null, toggle };
}
