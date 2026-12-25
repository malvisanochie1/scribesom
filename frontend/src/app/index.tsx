import { useRouter } from 'expo-router';
import { Mic, Settings, Upload } from '@/components/ui/icons';
import { useState } from 'react';
import { FlatList, View } from 'react-native';
import { Appear } from '@/components/motion/Appear';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Logo } from '@/components/ui/Logo';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { brand } from '@/config/brand';
import { importRecording } from '@/features/recording/import-recording';
import { useRecording } from '@/features/recording/recording.store';
import { hasServiceKeys, useSettings } from '@/features/settings/settings.store';
import { EmptyTeachings } from '@/features/teachings/components/EmptyTeachings';
import { TeachingRow } from '@/features/teachings/components/TeachingRow';
import { useTeachings } from '@/features/teachings/teachings.store';
import { formatDuration } from '@/lib/format';

const FIRST_SCREENFUL = 6;

const IMPORT_PROBLEMS = {
  unreadable:
    'This file cannot be read. Use an MP3, M4A, WAV or MP4 recording, or a voice note under an hour.',
  failed: 'The file could not be brought in. Check that this phone has enough free space.',
};

export default function HomeScreen() {
  const router = useRouter();
  const teachings = useTeachings((state) => state.teachings);
  const isRecording = useRecording(({ phase }) => phase === 'recording' || phase === 'paused');
  const seconds = useRecording((state) => Math.floor(state.seconds));
  const hasKey = useSettings(hasServiceKeys);
  const [isImporting, setIsImporting] = useState(false);
  const [problem, setProblem] = useState('');

  const upload = async () => {
    setIsImporting(true);
    setProblem('');
    const result = await importRecording();
    setIsImporting(false);
    if (result.outcome === 'added') {
      router.push({ pathname: '/teaching/[id]', params: { id: result.teachingId } });
    } else if (result.outcome !== 'cancelled') {
      setProblem(IMPORT_PROBLEMS[result.outcome]);
    }
  };

  return (
    <Screen
      footer={
        <View className="gap-2">
          <Button
            icon={Mic}
            label={isRecording ? `Recording, ${formatDuration(seconds)}` : 'Record a teaching'}
            onPress={() => router.push('/record')}
          />
          <Button
            variant="quiet"
            icon={Upload}
            label="Upload a recording"
            isBusy={isImporting}
            onPress={() => void upload()}
          />
        </View>
      }
    >
      <View className="min-h-16 flex-row items-center gap-3 px-[5%]">
        <Logo />
        <Text variant="title" className="flex-1">
          {brand.name}
        </Text>
        <IconButton icon={Settings} label="Settings" onPress={() => router.push('/settings')} />
      </View>
      <FlatList
        data={teachings}
        keyExtractor={({ id }) => id}
        initialNumToRender={8}
        contentContainerClassName="gap-3 px-[5%] pb-8 pt-2"
        ListHeaderComponent={
          <View className="gap-3">
            {!hasKey && (
              <Notice message="Add your free keys once, so notes can be written. You can record before that.">
                <Button isCompact label="Add keys" onPress={() => router.push('/keys')} />
              </Notice>
            )}
            {problem !== '' && <Notice message={problem} />}
          </View>
        }
        ListEmptyComponent={EmptyTeachings}
        renderItem={({ item, index }) =>
          index < FIRST_SCREENFUL ? (
            <Appear step={index}>
              <TeachingRow teaching={item} />
            </Appear>
          ) : (
            <TeachingRow teaching={item} />
          )
        }
      />
    </Screen>
  );
}
