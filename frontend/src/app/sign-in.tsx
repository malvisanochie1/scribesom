import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/auth.store';
import { reportError } from '@/lib/diagnostics';
import { RequestError } from '@/lib/request';

const SHORTEST_CODE = 8;

function describeProblem(error: unknown): string {
  if (!(error instanceof RequestError)) return 'Something went wrong. Try again shortly.';
  switch (error.problem) {
    case 'offline':
      return "Couldn't reach the sign-in service. Check your connection and try again.";
    case 'too-many':
      return 'Too many attempts. Wait an hour, then try again.';
    case 'server':
      return error.status >= 500
        ? 'Something went wrong on our side. Try again shortly.'
        : 'The email or code is not right. Check both, or ask your admin for a new code.';
    default:
      return 'The email or code is not right, or the code has expired. Ask your admin for a new one.';
  }
}

export default function SignInScreen() {
  const signIn = useAuth((state) => state.signIn);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState('');
  const address = email.trim().toLowerCase();
  const isComplete = /^\S+@\S+\.\S+$/.test(address) && code.trim().length >= SHORTEST_CODE;

  const submit = async () => {
    setIsBusy(true);
    setMessage('');
    try {
      await signIn(address, code.trim());
    } catch (error) {
      reportError('sign in', error);
      setMessage(describeProblem(error));
      setIsBusy(false);
    }
  };

  return (
    <Screen>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="grow justify-center gap-5 px-[6%] py-10"
      >
        <Logo size={56} />
        <View className="gap-2">
          <Text variant="display">Sign in</Text>
          <Text className="text-muted">
            For the media team. Your admin adds your email and sends you a code.
          </Text>
        </View>
        <Input
          label="Email"
          value={email}
          onChangeText={setEmail}
          maxLength={254}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
        />
        <Input
          label="Code"
          value={code}
          onChangeText={setCode}
          maxLength={200}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          hint="A code from your admin works once, for 24 hours."
        />
        {message !== '' && <Notice message={message} />}
        <Button
          label="Sign in"
          isBusy={isBusy}
          isDisabled={!isComplete}
          onPress={() => void submit()}
        />
      </ScrollView>
    </Screen>
  );
}
