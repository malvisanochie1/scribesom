import { useEffect } from 'react';
import {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { motion } from '@/theme';

const MAX_STEPS = 8;

/** A calm fade and rise, staggered for the first few items of a list. */
export function useAppear(step = 0) {
  const isStill = useReducedMotion();
  const progress = useSharedValue(isStill ? 1 : 0);

  useEffect(() => {
    progress.set(
      withDelay(
        Math.min(step, MAX_STEPS) * motion.staggerMs,
        withTiming(1, { duration: motion.appearMs, easing: motion.easeOut }),
      ),
    );
  }, [progress, step]);

  return useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 12 }],
  }));
}
