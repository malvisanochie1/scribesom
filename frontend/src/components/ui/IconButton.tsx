import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { palette } from '@/theme';
import { PressableScale } from './PressableScale';

interface Props {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
}

export function IconButton({ icon: Icon, label, onPress, color = palette.ink }: Props) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} hitSlop={4}>
      <View className="h-11 w-11 items-center justify-center rounded-full">
        <Icon size={22} color={color} />
      </View>
    </PressableScale>
  );
}
