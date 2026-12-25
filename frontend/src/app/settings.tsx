import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { ChevronRight } from '@/components/ui/icons';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/auth.store';
import { shareDiagnostics } from '@/features/settings/share-diagnostics';
import { useSettings } from '@/features/settings/settings.store';
import { reportError } from '@/lib/diagnostics';
import { palette } from '@/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const { churchName, usualTeacher, keys, save } = useSettings();
  const { session, signOut } = useAuth();
  const [church, setChurch] = useState(churchName);
  const [teacher, setTeacher] = useState(usualTeacher);
  const keyCount = [keys.groq, keys.gemini].filter(Boolean).length;

  const saveNames = () =>
    void save({ churchName: church.trim(), usualTeacher: teacher.trim() }).catch((error) =>
      reportError('save settings', error),
    );

  return (
    <Screen>
      <Header title="Settings" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-8 px-[5%] pb-12 pt-2"
      >
        <View className="gap-4">
          <Input
            label="Church name"
            value={church}
            onChangeText={setChurch}
            onBlur={saveNames}
            maxLength={120}
            hint="Printed at the top of every note."
          />
          <Input
            label="Usual teacher"
            value={teacher}
            onChangeText={setTeacher}
            onBlur={saveNames}
            maxLength={120}
            hint="Filled in for you on new teachings. You can change it on each note."
          />
        </View>

        <PressableScale onPress={() => router.push('/keys')}>
          <View className="min-h-16 flex-row items-center rounded-2xl border border-line bg-surface px-5 py-3">
            <View className="flex-1">
              <Text variant="heading">Keys</Text>
              <Text className="text-sm text-muted">{keyCount} of 2 added</Text>
            </View>
            <ChevronRight size={20} color={palette.muted} />
          </View>
        </PressableScale>

        {session && (
          <View className="gap-2">
            <Text className="text-muted">Signed in as {session.user.email}</Text>
            <Button variant="secondary" label="Sign out" onPress={() => void signOut()} />
          </View>
        )}

        <View className="gap-2 border-t border-line pt-6">
          <Text variant="heading">Privacy</Text>
          <Text className="text-[15px] leading-[22px] text-muted">
            Recordings and notes stay on this phone. To write a note, its audio and text are sent to
            Groq and Google Gemini. Google may use what is sent on its free plan to improve its
            services, so do not record private meetings.
          </Text>
        </View>

        <View className="gap-3 border-t border-line pt-6">
          <Text variant="heading">Something not working?</Text>
          <Text className="text-[15px] leading-[22px] text-muted">
            Send the problem report to whoever looks after the app. It holds technical details only,
            never your keys or notes.
          </Text>
          <Button
            variant="secondary"
            label="Send a problem report"
            onPress={() =>
              void shareDiagnostics().catch((error) => reportError('share diagnostics', error))
            }
          />
          <Text className="text-sm text-muted">Version {Constants.expoConfig?.version}</Text>
        </View>
      </ScrollView>
    </Screen>
  );
}
