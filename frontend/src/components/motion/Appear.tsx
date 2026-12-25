import type { ReactNode } from 'react';
import Animated from 'react-native-reanimated';
import { useAppear } from './use-appear';

export function Appear({ step, children }: { step?: number; children: ReactNode }) {
  return <Animated.View style={useAppear(step)}>{children}</Animated.View>;
}
