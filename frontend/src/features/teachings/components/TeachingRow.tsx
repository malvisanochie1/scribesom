import { useRouter } from 'expo-router';
import { memo } from 'react';
import { View } from 'react-native';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/cn';
import { formatDay } from '@/lib/format';
import { describeDetails, describeStatus, teachingTitle } from '../describe-teaching';
import type { Teaching } from '../teaching.types';

export const TeachingRow = memo(function TeachingRow({ teaching }: { teaching: Teaching }) {
  const router = useRouter();
  const { id, status, recordedAt } = teaching;
  const statusText = describeStatus(teaching);
  const details = [formatDay(recordedAt), describeDetails(teaching)].filter(Boolean).join(', ');

  return (
    <PressableScale
      onPress={() =>
        router.push(
          status === 'recording' ? '/record' : { pathname: '/teaching/[id]', params: { id } },
        )
      }
      accessibilityLabel={`${teachingTitle(teaching)}. ${details}. ${statusText}`}
    >
      <View className="flex-row overflow-hidden rounded-2xl border border-line bg-surface">
        <View className={cn('w-1.5', status === 'approved' ? 'bg-line' : 'bg-ribbon')} />
        <View className="flex-1 gap-1 px-4 py-3.5">
          <Text variant="title" numberOfLines={2} className="text-lg leading-6">
            {teachingTitle(teaching)}
          </Text>
          <Text className="text-sm text-muted">{details}</Text>
          <Text
            className={cn(
              'font-body-medium text-sm',
              status === 'approved' ? 'text-leaf' : 'text-ribbon',
            )}
          >
            {statusText}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
});
