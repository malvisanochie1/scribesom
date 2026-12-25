import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './Text';

/** A calm message about something that needs attention. */
export function Notice({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <View accessibilityRole="alert" className="gap-3 rounded-2xl bg-ribbon-soft p-4">
      <Text className="text-[15px] leading-[22px]">{message}</Text>
      {children}
    </View>
  );
}
