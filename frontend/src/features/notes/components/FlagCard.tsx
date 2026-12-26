import { Pause, Play } from '@/components/ui/icons';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Text } from '@/components/ui/Text';
import { formatDuration } from '@/lib/format';
import type { NoteFlag } from '@shared/notes/note.types';

const TITLES: Record<NoteFlag['kind'], string> = {
  scripture: 'Check this scripture',
  'not-said': 'This may not have been said',
  missing: 'This may be missing',
  unclear: 'This was hard to hear',
};

export interface FlagActions {
  playingId: string | null;
  /** False once neither this phone nor the server holds the recording. */
  canListen: boolean;
  onListen(flag: NoteFlag): void;
  onApply(flag: NoteFlag): void;
  onDismiss(flag: NoteFlag): void;
}

export function FlagCard({ flag, actions }: { flag: NoteFlag; actions: FlagActions }) {
  const { id, kind, reason, suggestion, atSeconds } = flag;
  const isPlaying = actions.playingId === id;
  return (
    <View className="mb-3 mt-2 gap-2 rounded-2xl bg-ribbon-soft p-4">
      <Text variant="heading" className="text-ribbon-deep">
        {TITLES[kind]}
      </Text>
      <Text className="text-[15px] leading-[22px]">{reason}</Text>
      {suggestion && (
        <View className="rounded-xl bg-surface p-3">
          <Text variant="label">Suggested</Text>
          <Text className="mt-0.5 font-reading text-[15px]">{suggestion}</Text>
        </View>
      )}
      <View className="mt-1 flex-row flex-wrap gap-2">
        {suggestion && (
          <Button
            isCompact
            label={kind === 'missing' ? 'Add this' : 'Use this'}
            onPress={() => actions.onApply(flag)}
          />
        )}
        <Button
          isCompact
          variant="secondary"
          label={kind === 'missing' ? 'Leave it out' : 'Keep as it is'}
          onPress={() => actions.onDismiss(flag)}
        />
        {actions.canListen && atSeconds !== undefined && (
          <Button
            isCompact
            variant="quiet"
            icon={isPlaying ? Pause : Play}
            label={isPlaying ? 'Pause' : `Listen at ${formatDuration(atSeconds)}`}
            onPress={() => actions.onListen(flag)}
          />
        )}
      </View>
    </View>
  );
}
