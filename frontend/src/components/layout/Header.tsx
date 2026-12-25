import { useRouter } from 'expo-router';
import { ArrowLeft } from '@/components/ui/icons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { IconButton } from '../ui/IconButton';
import { Text } from '../ui/Text';

export function Header({ title, children }: { title?: string; children?: ReactNode }) {
  const router = useRouter();
  return (
    <View className="min-h-14 flex-row items-center gap-1 px-[3%]">
      <IconButton
        icon={ArrowLeft}
        label="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
      <Text variant="heading" numberOfLines={1} className="flex-1 text-lg">
        {title}
      </Text>
      {children}
    </View>
  );
}
