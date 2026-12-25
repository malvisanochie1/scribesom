import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PressableScale } from '@/components/ui/PressableScale';
import { motion, palette } from '@/theme';

interface Props {
  isRecording: boolean;
  isDisabled?: boolean;
  onPress: () => void;
}

/** A round record button whose centre settles into a square while recording. */
export function RecordButton({ isRecording, isDisabled, onPress }: Props) {
  const shape = useSharedValue(isRecording ? 1 : 0);
  useEffect(() => {
    shape.set(withTiming(isRecording ? 1 : 0, { duration: 560, easing: motion.easeInOut }));
  }, [isRecording, shape]);
  const style = useAnimatedStyle(() => ({
    width: 72 - shape.value * 38,
    height: 72 - shape.value * 38,
    borderRadius: 36 - shape.value * 27,
  }));

  return (
    <PressableScale
      onPress={onPress}
      disabled={isDisabled}
      accessibilityLabel={isRecording ? 'Stop and prepare the note' : 'Start recording'}
    >
      <View className="h-24 w-24 items-center justify-center rounded-full border-[3px] border-ribbon">
        <Animated.View style={[{ backgroundColor: palette.ribbon }, style]} />
      </View>
    </PressableScale>
  );
}
