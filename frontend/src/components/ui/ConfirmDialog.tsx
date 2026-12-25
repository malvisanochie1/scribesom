import { Modal, Pressable, View } from 'react-native';
import { Appear } from '../motion/Appear';
import { Button } from './Button';
import { Text } from './Text';

interface Props {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: Props) {
  return (
    <Modal visible={isOpen} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 justify-end px-[5%] pb-10 sm:justify-center">
        <Pressable
          accessibilityLabel="Close"
          onPress={onCancel}
          className="absolute inset-0 bg-ink/50"
        />
        <Appear>
          <View className="w-full max-w-[440px] gap-3 self-center rounded-3xl bg-surface p-6">
            <Text variant="title">{title}</Text>
            <Text className="text-muted">{message}</Text>
            <View className="mt-2 gap-2">
              <Button label={confirmLabel} onPress={onConfirm} />
              <Button label={cancelLabel} variant="quiet" onPress={onCancel} />
            </View>
          </View>
        </Appear>
      </View>
    </Modal>
  );
}
