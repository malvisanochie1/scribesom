import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, View } from 'react-native';
import { cn } from '@/lib/cn';
import { palette } from '@/theme';
import { PressableScale } from './PressableScale';
import { Text } from './Text';

const VARIANTS = {
  primary: { box: 'bg-ribbon', text: 'text-surface', icon: palette.surface },
  secondary: { box: 'border border-line bg-surface', text: 'text-ink', icon: palette.ribbon },
  quiet: { box: '', text: 'text-ribbon', icon: palette.ribbon },
} as const;

interface Props {
  label: string;
  onPress: () => void;
  variant?: keyof typeof VARIANTS;
  icon?: LucideIcon;
  isBusy?: boolean;
  isDisabled?: boolean;
  isCompact?: boolean;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon: Icon,
  isBusy = false,
  isDisabled = false,
  isCompact = false,
}: Props) {
  const look = VARIANTS[variant];
  const isInactive = isBusy || isDisabled;
  return (
    <PressableScale
      onPress={onPress}
      disabled={isInactive}
      accessibilityState={{ disabled: isInactive, busy: isBusy }}
    >
      <View
        className={cn(
          'flex-row items-center justify-center gap-2 rounded-2xl',
          isCompact ? 'min-h-11 px-4' : 'min-h-14 px-5',
          look.box,
          isDisabled && 'opacity-45',
        )}
      >
        {isBusy ? (
          <ActivityIndicator color={look.icon} />
        ) : (
          Icon && <Icon size={isCompact ? 18 : 20} color={look.icon} />
        )}
        <Text className={cn('shrink font-body-semibold', isCompact && 'text-[15px]', look.text)}>
          {label}
        </Text>
      </View>
    </PressableScale>
  );
}
