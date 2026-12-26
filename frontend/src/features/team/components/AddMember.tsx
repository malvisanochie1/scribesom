import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import type { Role } from '../team-client';

interface Props {
  isBusy: boolean;
  onAdd: (member: { email: string; name: string; role: Role }) => Promise<boolean>;
}

const ROLES: { role: Role; label: string }[] = [
  { role: 'member', label: 'Member' },
  { role: 'admin', label: 'Admin' },
];

export function AddMember({ isBusy, onAdd }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const address = email.trim().toLowerCase();

  const add = async () => {
    if (await onAdd({ email: address, name: name.trim(), role })) {
      setName('');
      setEmail('');
      setRole('member');
    }
  };

  return (
    <View className="gap-4 rounded-2xl border border-line bg-surface p-5">
      <Text variant="title">Add someone</Text>
      <Input label="Name" value={name} onChangeText={setName} maxLength={120} />
      <Input
        label="Email"
        value={email}
        onChangeText={setEmail}
        maxLength={254}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <View className="flex-row gap-2">
        {ROLES.map(({ role: option, label }) => (
          <View key={option} className="flex-1">
            <Button
              isCompact
              label={label}
              variant={role === option ? 'primary' : 'secondary'}
              onPress={() => setRole(option)}
            />
          </View>
        ))}
      </View>
      <Text className="text-sm leading-5 text-muted">
        {role === 'admin'
          ? 'Admins can also add and remove people and delete any teaching.'
          : 'Members can record, edit, approve and share.'}
      </Text>
      <Button
        label="Add and get a code"
        isBusy={isBusy}
        isDisabled={!/^\S+@\S+\.\S+$/.test(address)}
        onPress={() => void add()}
      />
    </View>
  );
}
