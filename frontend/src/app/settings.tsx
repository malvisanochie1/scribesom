import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ChevronRight } from '@/components/ui/icons';
import { Input } from '@/components/ui/Input';
import { Notice } from '@/components/ui/Notice';
import { PressableScale } from '@/components/ui/PressableScale';
import { Text } from '@/components/ui/Text';
import { signOut } from '@/features/team/sign-out';
import { useMe, useTeam } from '@/features/team/team.store';
import { reportError } from '@/lib/diagnostics';
import { palette } from '@/theme';

function SettingsLink({ title, detail, href }: { title: string; detail: string; href: Href }) {
  const router = useRouter();
  return (
    <PressableScale onPress={() => router.push(href)}>
      <View className="min-h-16 flex-row items-center rounded-2xl border border-line bg-surface px-5 py-3">
        <View className="flex-1">
          <Text variant="heading">{title}</Text>
          <Text className="text-sm text-muted">{detail}</Text>
        </View>
        <ChevronRight size={20} color={palette.muted} />
      </View>
    </PressableScale>
  );
}

function ChurchForm() {
  const { church, saveChurch } = useTeam();
  const [name, setName] = useState(church.name);
  const [usualTeacher, setUsualTeacher] = useState(church.usualTeacher);
  const [isBusy, setIsBusy] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isChanged = name.trim() !== church.name || usualTeacher.trim() !== church.usualTeacher;

  const save = async () => {
    setIsBusy(true);
    setHasFailed(false);
    try {
      await saveChurch({ name: name.trim(), usualTeacher: usualTeacher.trim() });
    } catch (error) {
      reportError('save church', error);
      setHasFailed(true);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <View className="gap-4">
      <Input
        label="Church name"
        value={name}
        onChangeText={setName}
        maxLength={120}
        hint="Printed at the top of every note."
      />
      <Input
        label="Usual teacher"
        value={usualTeacher}
        onChangeText={setUsualTeacher}
        maxLength={120}
        hint="Filled in for you on new teachings. You can change it on each note."
      />
      {hasFailed && <Notice message="Not saved. Check your connection and try again." />}
      {isChanged && <Button label="Save" isBusy={isBusy} onPress={() => void save()} />}
    </View>
  );
}

export default function SettingsScreen() {
  const me = useMe();
  const { church, members } = useTeam();
  const isAdmin = me?.role === 'admin';
  const [isLeaving, setIsLeaving] = useState(false);

  return (
    <Screen>
      <Header title="Settings" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-8 px-[5%] pb-12 pt-2"
      >
        {isAdmin ? (
          <ChurchForm key={`${church.name}|${church.usualTeacher}`} />
        ) : (
          church.name !== '' && <Text variant="title">{church.name}</Text>
        )}

        <View className="gap-3">
          <SettingsLink
            title="Team"
            detail={members.length === 1 ? '1 person' : `${members.length} people`}
            href="/team"
          />
          {isAdmin && (
            <SettingsLink
              title="Problems"
              detail="What went wrong, on the server and on phones"
              href="/problems"
            />
          )}
        </View>

        <View className="gap-2">
          <Text className="text-muted">Signed in as {me?.name || me?.email}</Text>
          <Button variant="secondary" label="Sign out" onPress={() => setIsLeaving(true)} />
        </View>

        <View className="gap-2 border-t border-line pt-6">
          <Text variant="heading">Privacy</Text>
          <Text className="text-[15px] leading-[22px] text-muted">
            Only your team can open its recordings and notes. To write a note, the audio and text go
            to Groq and Google Gemini. Google may use what is sent on its free plan to improve its
            services, so do not record private meetings. Technical faults are reported to your
            admin.
          </Text>
          <Text className="mt-2 text-sm text-muted">Version {Constants.expoConfig?.version}</Text>
        </View>
      </ScrollView>
      <ConfirmDialog
        isOpen={isLeaving}
        title="Sign out?"
        message={`You need ${isAdmin ? 'the owner code, or a code from another admin,' : 'a new code from your admin'} to come back. Recordings that were not sent yet stay on this phone.`}
        confirmLabel="Sign out"
        onConfirm={() => {
          setIsLeaving(false);
          void signOut();
        }}
        onCancel={() => setIsLeaving(false)}
      />
    </Screen>
  );
}
