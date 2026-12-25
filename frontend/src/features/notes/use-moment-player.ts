import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useState } from 'react';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import { openAudio } from '../audio/open-audio';
import type { Teaching } from '../teachings/teaching.types';

const LEAD_IN_SECONDS = 6;
const MOMENT_SECONDS = 45;

/** Plays the part of the recording a warning is about. */
export function useMomentPlayer({ audioFile, durationSeconds }: Teaching) {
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
        const recording = await deviceFiles.openRecording(audioFile);
        try {
          const audio = openAudio(recording, audioFile.split('.').at(-1) ?? '', durationSeconds);
          const clip = audio.clip(Math.max(0, atSeconds - LEAD_IN_SECONDS), MOMENT_SECONDS);
          const extension = clip.fileName.split('.').at(-1);
          const name = `moment-${Date.now()}.${extension}`;
          player.replace({ uri: await deviceFiles.writeShareable(name, clip.bytes) });
        } finally {
          recording.close();
        }
        setActiveId(id);
        player.play();
      } catch (error) {
        reportError('play moment', error);
      }
    },
    [activeId, audioFile, durationSeconds, player, playing],
  );

  return { playingId: playing ? activeId : null, toggle };
}
