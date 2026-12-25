import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { motion, palette } from '@/theme';
import { useRecording } from '../recording.store';

const HEIGHT = 120;

function LevelBar({ level, isActive }: { level: number; isActive: boolean }) {
  const height = useSharedValue(4);
  useEffect(() => {
    height.set(withTiming(4 + level * (HEIGHT - 4), { duration: 260, easing: motion.easeOut }));
  }, [height, level]);
  const style = useAnimatedStyle(() => ({ height: height.value }));
  return (
    <Animated.View
      style={[
        { flex: 1, borderRadius: 3, backgroundColor: isActive ? palette.ribbon : palette.line },
        style,
      ]}
    />
  );
}

/** Shows the voice coming in, so the team can see at a glance that it is being heard. */
export function VoiceLevels() {
  const levels = useRecording((state) => state.levels);
  const isActive = useRecording((state) => state.phase === 'recording');
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="w-full flex-row items-center gap-1"
      style={{ height: HEIGHT }}
    >
      {levels.map((level, index) => (
        <LevelBar key={index} level={level} isActive={isActive} />
      ))}
    </View>
  );
}
