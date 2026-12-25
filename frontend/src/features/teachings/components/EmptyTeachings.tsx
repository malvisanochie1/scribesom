import { View } from 'react-native';
import { Appear } from '@/components/motion/Appear';
import { Text } from '@/components/ui/Text';

const STEPS = [
  ['Record', 'Press record when the teaching starts and stop when it ends. No internet needed.'],
  [
    'Check',
    'The note is written for you. Anything uncertain is marked, so you know where to look.',
  ],
  ['Share', 'Send it as PDF or Word to Google Drive or the church group.'],
];

export function EmptyTeachings() {
  return (
    <View className="gap-7 pt-6">
      <Appear>
        <Text variant="display">Every teaching, written down.</Text>
      </Appear>
      <View className="gap-6">
        {STEPS.map(([title, description], index) => (
          <Appear key={title} step={index + 1}>
            <View className="border-l-2 border-ribbon pl-4">
              <Text variant="heading" className="text-lg">
                {title}
              </Text>
              <Text className="mt-0.5 text-muted">{description}</Text>
            </View>
          </Appear>
        ))}
      </View>
    </View>
  );
}
