import { Share, View } from 'react-native';
import { Appear } from '@/components/motion/Appear';
import { Button } from '@/components/ui/Button';
import { Share2 } from '@/components/ui/icons';
import { Text } from '@/components/ui/Text';
import { reportError } from '@/lib/diagnostics';
import { useTeam } from '../team.store';

export interface NewCode {
  email: string;
  code: string;
}

/** Shows a one-time code and sends it through any app on the phone. */
export function CodeCard({ email, code }: NewCode) {
  const church = useTeam((state) => state.church.name);
  const share = () =>
    Share.share({
      message: `You can sign in to Scribesom${church ? ` for ${church}` : ''}.\n\nEmail: ${email}\nCode: ${code}\n\nThe code works once, for 24 hours. Please keep it to yourself.`,
    }).catch((error) => reportError('share code', error));

  return (
    <Appear>
      <View className="gap-3 rounded-2xl bg-ribbon-soft p-5">
        <Text variant="label" className="text-ribbon-deep">
          Code for {email}
        </Text>
        <Text
          selectable
          className="font-body-semibold text-3xl leading-10 text-ribbon-deep"
          style={{ fontVariant: ['tabular-nums'], letterSpacing: 3 }}
        >
          {code}
        </Text>
        <Text className="text-[15px] leading-[22px]">
          Send it to this person only. It works once, for 24 hours.
        </Text>
        <Button isCompact icon={Share2} label="Send the code" onPress={() => void share()} />
      </View>
    </Appear>
  );
}
