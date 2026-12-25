import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Logo } from '@/components/ui/Logo';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { AuthError, requestCode, type AuthProblem } from '@/features/auth/auth-client';
import { useAuth } from '@/features/auth/auth.store';
import { reportError } from '@/lib/diagnostics';

const MESSAGES: Record<AuthProblem, string> = {
  offline: "Couldn't reach the sign-in service. Check your connection and try again.",
  'not-a-member': 'This email has no access yet. Ask your admin to add it to the media team.',
  'wrong-code': 'That code is not right or has expired. Check it, or ask for a new one.',
  'too-many': 'Too many attempts. Wait a few minutes, then try again.',
  server: 'Something went wrong on our side. Try again shortly.',
};

export default function SignInScreen() {
  const signIn = useAuth((state) => state.signIn);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState('');
  const address = email.trim().toLowerCase();

  const attempt = async (action: () => Promise<void>) => {
    setIsBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      reportError('sign in', error);
      setMessage(MESSAGES[error instanceof AuthError ? error.problem : 'server']);
    } finally {
      setIsBusy(false);
    }
  };

  const sendCode = () =>
    attempt(async () => {
      await requestCode(address);
      setCode('');
      setIsCodeSent(true);
    });

  return (
    <Screen>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="grow justify-center gap-5 px-[6%] py-10"
      >
        <Logo size={56} />
        <View className="gap-2">
          <Text variant="display">{isCodeSent ? 'Check your email' : 'Sign in'}</Text>
          <Text className="text-muted">
            {isCodeSent
              ? `Enter the code we sent to ${address}.`
              : 'For the media team. Use the email your admin added.'}
          </Text>
        </View>
        {isCodeSent ? (
          <Input
            label="Code"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 8))}
            keyboardType="number-pad"
            autoComplete="one-time-code"
          />
        ) : (
          <Input
            label="Email"
            value={email}
            onChangeText={setEmail}
            maxLength={254}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
        )}
        {message !== '' && <Notice message={message} />}
        {isCodeSent ? (
          <View className="gap-1">
            <Button
              label="Sign in"
              isBusy={isBusy}
              isDisabled={code.length < 6}
              onPress={() => void attempt(() => signIn(address, code))}
            />
            <Button label="Send a new code" variant="quiet" onPress={() => void sendCode()} />
            <Button
              label="Use another email"
              variant="quiet"
              onPress={() => {
                setIsCodeSent(false);
                setMessage('');
              }}
            />
          </View>
        ) : (
          <Button
            label="Send me a code"
            isBusy={isBusy}
            isDisabled={!/^\S+@\S+\.\S+$/.test(address)}
            onPress={() => void sendCode()}
          />
        )}
      </ScrollView>
    </Screen>
  );
}
