import { useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';
import { cn } from '@/lib/cn';
import { palette } from '@/theme';
import { Text } from './Text';

interface Props extends TextInputProps {
  label: string;
  isLabelHidden?: boolean;
  hint?: string;
}

export function Input({ label, isLabelHidden, hint, className, multiline, ...props }: Props) {
  const [isFocused, setIsFocused] = useState(false);
  return (
    <View className="gap-1.5">
      {!isLabelHidden && <Text variant="label">{label}</Text>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.muted}
        selectionColor={palette.ribbon}
        maxFontSizeMultiplier={1.4}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        onFocus={() => setIsFocused(true)}
        className={cn(
          'min-h-12 rounded-xl border bg-surface px-4 py-3 font-body text-base text-ink',
          isFocused ? 'border-ribbon' : 'border-line',
          className,
        )}
        {...props}
        onBlur={(event) => {
          setIsFocused(false);
          props.onBlur?.(event);
        }}
      />
      {hint && <Text className="text-sm leading-5 text-muted">{hint}</Text>}
    </View>
  );
}
