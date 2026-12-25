import { useEffect } from 'react';
import { View } from 'react-native';
import { reportError } from '@/lib/diagnostics';
import { Button } from './Button';
import { Text } from './Text';

/** Shown in place of a screen that failed, so a fault never closes the app. */
export function ErrorScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  useEffect(() => reportError('screen', error), [error]);
  return (
    <View className="flex-1 justify-center gap-4 bg-page px-[8%]">
      <Text variant="title">This page could not open</Text>
      <Text className="text-muted">
        Your recordings and notes are safe on this phone. Try again, and restart the app if it
        happens a second time.
      </Text>
      <Button label="Try again" onPress={() => void retry()} />
    </View>
  );
}
