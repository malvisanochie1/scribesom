import { Text as NativeText, type TextProps } from 'react-native';
import { cn } from '@/lib/cn';

const VARIANTS = {
  display: 'font-reading-semibold text-3xl leading-[38px] text-ink',
  title: 'font-reading-semibold text-xl leading-7 text-ink',
  heading: 'font-body-semibold text-base text-ink',
  body: 'font-body text-base leading-6 text-ink',
  label: 'font-body-medium text-sm text-muted',
  reading: 'font-reading text-[17px] leading-7 text-ink',
} as const;

interface Props extends TextProps {
  variant?: keyof typeof VARIANTS;
}

export function Text({ variant = 'body', className, ...props }: Props) {
  return (
    <NativeText
      maxFontSizeMultiplier={1.4}
      accessibilityRole={variant === 'display' || variant === 'title' ? 'header' : undefined}
      className={cn(VARIANTS[variant], className)}
      {...props}
    />
  );
}
