import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { clearProblems, fetchProblems, type Problem } from '@/features/team/team-client';
import { useTeam } from '@/features/team/team.store';
import { reportError } from '@/lib/diagnostics';
import { formatDay, formatTime } from '@/lib/format';

/** The admin's view of every fault on the server and on the team's phones. */
export default function ProblemsScreen() {
  const members = useTeam((state) => state.members);
  const [problems, setProblems] = useState<Problem[] | null>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setProblems(await fetchProblems());
      setHasFailed(false);
    } catch (error) {
      reportError('load problems', error);
      setHasFailed(true);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const clear = async () => {
    const newest = problems?.[0];
    if (!newest) return;
    try {
      await clearProblems(newest.id);
    } catch (error) {
      reportError('clear problems', error);
    }
    await load();
  };

  const nameOf = (userId: string | null) => {
    const member = members.find(({ user_id: id }) => id === userId);
    return member ? member.name || member.email : 'Server';
  };

  return (
    <Screen>
      <Header title="Problems">
        {problems !== null && problems.length > 0 && (
          <Button isCompact variant="quiet" label="Clear" onPress={() => void clear()} />
        )}
      </Header>
      <ScrollView contentContainerClassName="gap-3 px-[5%] pb-12 pt-2">
        {hasFailed && (
          <Notice message="Couldn't reach the server. Check your connection.">
            <Button isCompact label="Try again" onPress={() => void load()} />
          </Notice>
        )}
        {problems?.length === 0 && (
          <Text className="text-muted">Nothing has gone wrong. This page fills by itself.</Text>
        )}
        {problems?.map(({ id, created_at: time, user_id: userId, place, detail }) => (
          <View key={id} className="gap-1 rounded-2xl border border-line bg-surface p-4">
            <Text className="text-sm text-muted">
              {`${formatDay(time)}, ${formatTime(time)}, ${nameOf(userId)}`}
            </Text>
            <Text variant="heading">{place}</Text>
            <Text selectable className="text-sm leading-5">
              {detail}
            </Text>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
