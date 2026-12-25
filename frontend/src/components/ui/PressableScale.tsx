import type { ReactNode } from 'react';
import { Pressable, type PressableProps } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion } from '@/theme';

interface Props extends Omit<PressableProps, 'children' | 'style'> {
  children: ReactNode;
}

/** Shrinks softly while pressed and settles back smoothly. */
export function PressableScale({ children, ...props }: Props) {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={style}>
      <Pressable
        accessibilityRole="button"
        onPressIn={() => {
          scale.set(withTiming(0.97, { duration: motion.pressInMs, easing: motion.easeOut }));
        }}
        onPressOut={() => {
          scale.set(withTiming(1, { duration: motion.pressOutMs, easing: motion.easeOut }));
        }}
        {...props}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
