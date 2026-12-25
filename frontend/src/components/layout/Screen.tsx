import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '@/lib/cn';

interface Props {
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

/** Page background, safe edges and one comfortable column on every screen size. */
export function Screen({ children, footer, className }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-page" style={{ paddingTop: insets.top }}>
      <View className={cn('w-full max-w-[680px] flex-1 self-center', className)}>{children}</View>
      {footer && (
        <View className="border-t border-line bg-page">
          <View
            className="w-full max-w-[680px] self-center px-[5%] pt-3"
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
          >
            {footer}
          </View>
        </View>
      )}
    </View>
  );
}
