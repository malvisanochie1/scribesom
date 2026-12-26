import { Check } from '@/components/ui/icons';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@/components/ui/Text';
import { describeProgress } from '@/features/teachings/describe-teaching';
import { cn } from '@/lib/cn';
import { motion, palette } from '@/theme';
import type { PreparationProgress, PreparationStage } from '@shared/teachings/teaching-row';

const STEPS: [PreparationStage, string][] = [
  ['listening', 'Listen to the whole teaching'],
  ['writing', 'Write the note'],
  ['scriptures', 'Check every scripture'],
  ['comparing', 'Compare with the recording'],
];

function BreathingDot() {
  const isStill = useReducedMotion();
  const glow = useSharedValue(1);
  useEffect(() => {
    if (isStill) return;
    glow.set(withRepeat(withTiming(0.35, { duration: 1300, easing: motion.easeInOut }), -1, true));
    return () => cancelAnimation(glow);
  }, [glow, isStill]);
  const style = useAnimatedStyle(() => ({ opacity: glow.value }));
  return (
    <Animated.View
      style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: palette.ribbon }, style]}
    />
  );
}

export function PreparationSteps({ progress }: { progress: PreparationProgress | undefined }) {
  const current = Math.max(
    0,
    STEPS.findIndex(([stage]) => stage === progress?.stage),
  );
  return (
    <View className="gap-5">
      {STEPS.map(([stage, label], index) => (
        <View key={stage} className="flex-row items-center gap-3">
          <View
            className={cn(
              'h-7 w-7 items-center justify-center rounded-full',
              index < current ? 'bg-ribbon' : 'border border-line bg-surface',
            )}
          >
            {index < current && <Check size={16} color={palette.surface} />}
            {index === current && <BreathingDot />}
          </View>
          <Text
            className={cn('flex-1', index > current && 'text-muted')}
            variant={index === current ? 'heading' : 'body'}
          >
            {index === current ? describeProgress(progress) : label}
          </Text>
        </View>
      ))}
    </View>
  );
}
