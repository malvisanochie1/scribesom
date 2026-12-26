import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { AddMember } from '@/features/team/components/AddMember';
import { CodeCard, type NewCode } from '@/features/team/components/CodeCard';
import {
  addMember,
  changeRole,
  createCode,
  removeMember,
  type Member,
} from '@/features/team/team-client';
import { useMe, useTeam } from '@/features/team/team.store';
import { reportError } from '@/lib/diagnostics';
import { RequestError } from '@/lib/request';

function describeProblem(error: unknown): string {
  if (error instanceof RequestError) {
    if (error.problem === 'offline') return "Couldn't reach the server. Check your connection.";
    if (error.code === 'already_added') return 'This email is already on the team.';
    if (error.code === 'last_admin') return 'The team needs at least one admin.';
    if (error.problem === 'refused') return 'Only an admin can do this.';
  }
  return 'Something went wrong. Try again shortly.';
}

export default function TeamScreen() {
  const members = useTeam((state) => state.members);
  const refresh = useTeam((state) => state.refreshMembership);
  const me = useMe();
  const isAdmin = me?.role === 'admin';
  const [busyWith, setBusyWith] = useState('');
  const [problem, setProblem] = useState('');
  const [newCode, setNewCode] = useState<NewCode | null>(null);
  const [leaving, setLeaving] = useState<Member | null>(null);

  const perform = async (name: string, action: () => Promise<void>): Promise<boolean> => {
    setBusyWith(name);
    setProblem('');
    try {
      await action();
      await refresh();
      return true;
    } catch (error) {
      reportError(`team ${name}`, error);
      setProblem(describeProblem(error));
      return false;
    } finally {
      setBusyWith('');
    }
  };

  return (
    <Screen>
      <Header title="Team" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-4 px-[5%] pb-12 pt-2"
      >
        {problem !== '' && <Notice message={problem} />}
        {newCode && <CodeCard key={newCode.code} {...newCode} />}
        {isAdmin && (
          <AddMember
            isBusy={busyWith === 'add'}
            onAdd={(member) =>
              perform('add', async () => {
                setNewCode({ email: member.email, code: await addMember(member) });
              })
            }
          />
        )}
        {members.map((member) => {
          const { user_id: userId, name, email, role } = member;
          const isMe = userId === me?.user_id;
          return (
            <View key={userId} className="gap-2 rounded-2xl border border-line bg-surface p-5">
              <View className="flex-row items-center gap-3">
                <Text variant="heading" className="flex-1">
                  {name || email}
                  {isMe ? ' (you)' : ''}
                </Text>
                {role === 'admin' && <Text className="text-sm text-ribbon">Admin</Text>}
              </View>
              {name !== '' && <Text className="text-sm text-muted">{email}</Text>}
              {isAdmin && !isMe && (
                <View className="mt-1 flex-row flex-wrap gap-2">
                  <Button
                    isCompact
                    variant="secondary"
                    label="New code"
                    isBusy={busyWith === `code ${userId}`}
                    onPress={() =>
                      void perform(`code ${userId}`, async () => {
                        setNewCode({ email, code: await createCode(userId) });
                      })
                    }
                  />
                  <Button
                    isCompact
                    variant="secondary"
                    label={role === 'admin' ? 'Make member' : 'Make admin'}
                    isBusy={busyWith === `role ${userId}`}
                    onPress={() =>
                      void perform(`role ${userId}`, () =>
                        changeRole(userId, role === 'admin' ? 'member' : 'admin'),
                      )
                    }
                  />
                  <Button
                    isCompact
                    variant="quiet"
                    label="Remove"
                    onPress={() => setLeaving(member)}
                  />
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>
      <ConfirmDialog
        isOpen={leaving !== null}
        title={`Remove ${leaving?.name || leaving?.email || ''}?`}
        message="They lose access at once. Their teachings and notes stay with the team."
        confirmLabel="Remove"
        onConfirm={() => {
          const member = leaving;
          setLeaving(null);
          if (member) void perform('remove', () => removeMember(member.user_id));
        }}
        onCancel={() => setLeaving(null)}
      />
    </Screen>
  );
}
