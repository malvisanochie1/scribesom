import { useRouter } from 'expo-router';
import { ChevronDown, Pause, Play } from '@/components/ui/icons';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, View } from 'react-native';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { IconButton } from '@/components/ui/IconButton';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { RecordButton } from '@/features/recording/components/RecordButton';
import { VoiceLevels } from '@/features/recording/components/VoiceLevels';
import {
  describeInput,
  useRecording,
  type RecordingProblem,
} from '@/features/recording/recording.store';
import { formatDuration } from '@/lib/format';

const INPUT_CHECK_MS = 4000;

const PROBLEMS: Record<RecordingProblem, string> = {
  permission: 'Scribesom needs the microphone to record. Allow it in your phone settings.',
  storage: 'This phone is almost full. Free some space, then record.',
  microphone: 'The microphone could not start. Close other apps that are using it and try again.',
};

export default function RecordScreen() {
  const router = useRouter();
  const {
    phase,
    inputs,
    inputId,
    problem,
    start,
    pause,
    resume,
    stop,
    chooseInput,
    refreshInputs,
  } = useRecording();
  const seconds = useRecording((state) => Math.floor(state.seconds));
  const [isConfirming, setIsConfirming] = useState(false);
  const hasStarted = useRef(false);
  const isActive = phase === 'recording' || phase === 'paused';

  useEffect(() => {
    const timer = setInterval(refreshInputs, INPUT_CHECK_MS);
    return () => clearInterval(timer);
  }, [refreshInputs]);

  // Ending the recording from its notification leaves nothing to show here.
  useEffect(() => {
    if (isActive) hasStarted.current = true;
    else if (phase === 'idle' && hasStarted.current && !problem) router.replace('/');
  }, [isActive, phase, problem, router]);

  const finish = async () => {
    setIsConfirming(false);
    hasStarted.current = false;
    const teachingId = await stop();
    if (teachingId) router.replace({ pathname: '/teaching/[id]', params: { id: teachingId } });
  };

  const heading = {
    idle: 'Ready to record',
    starting: 'Starting',
    recording: 'Recording',
    paused: 'Paused',
    saving: 'Saving',
  }[phase];

  return (
    <Screen>
      <View className="min-h-14 flex-row items-center px-[3%]">
        <IconButton
          icon={ChevronDown}
          label="Close"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        />
      </View>
      <ScrollView contentContainerClassName="grow items-center justify-between gap-8 px-[7%] pb-10">
        <View className="w-full items-center gap-2 pt-4">
          <Text variant="heading" className="text-ribbon" accessibilityLiveRegion="polite">
            {heading}
          </Text>
          <Text
            className="font-reading-semibold text-6xl leading-[76px]"
            style={{ fontVariant: ['tabular-nums'] }}
          >
            {formatDuration(seconds)}
          </Text>
          <Text className="text-center text-muted">
            {isActive
              ? 'Saved on this phone as it records. You can lock the screen.'
              : 'Press record when the teaching starts.'}
          </Text>
        </View>

        <VoiceLevels />

        <View className="w-full gap-5">
          {problem && (
            <Notice message={PROBLEMS[problem]}>
              {problem === 'permission' && Platform.OS !== 'web' && (
                <Button
                  isCompact
                  label="Open phone settings"
                  onPress={() => void Linking.openSettings()}
                />
              )}
            </Notice>
          )}
          {isActive && (
            <View className="items-center gap-2">
              <Text variant="label">Listening through</Text>
              {inputs.length > 1 ? (
                <View className="flex-row flex-wrap justify-center gap-2">
                  {inputs.map((input) => (
                    <Button
                      key={input.uid}
                      isCompact
                      label={describeInput(input)}
                      variant={input.uid === (inputId ?? inputs[0].uid) ? 'primary' : 'secondary'}
                      onPress={() => chooseInput(input.uid)}
                    />
                  ))}
                </View>
              ) : (
                <Text variant="heading">{describeInput(inputs[0])}</Text>
              )}
            </View>
          )}
          <View className="items-center gap-4">
            <RecordButton
              isRecording={isActive}
              isDisabled={phase === 'starting' || phase === 'saving'}
              onPress={() => (isActive ? setIsConfirming(true) : void start())}
            />
            <View className="min-h-11 justify-center">
              {isActive && (
                <Button
                  isCompact
                  variant="quiet"
                  icon={phase === 'paused' ? Play : Pause}
                  label={phase === 'paused' ? 'Continue' : 'Pause'}
                  onPress={phase === 'paused' ? resume : pause}
                />
              )}
            </View>
          </View>
        </View>
      </ScrollView>
      <ConfirmDialog
        isOpen={isConfirming && isActive}
        title="Has the teaching ended?"
        message="The recording stops and the note is prepared from all of it."
        confirmLabel="Stop and prepare the note"
        cancelLabel="Keep recording"
        onConfirm={() => void finish()}
        onCancel={() => setIsConfirming(false)}
      />
    </Screen>
  );
}
