import { ExternalLink } from '@/components/ui/icons';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { retryAfterKeyChange } from '@/features/notes/note-queue';
import type { ServiceName } from '@/features/notes/service-error';
import { reportError } from '@/lib/diagnostics';
import { checkKey } from '../check-key';
import { useSettings } from '../settings.store';

interface Props {
  service: ServiceName;
  title: string;
  purpose: string;
  address: string;
}

const PROBLEMS = {
  refused: 'This key was not accepted. Copy the whole key again, or make a new one.',
  unreachable: "The key couldn't be checked. Check your connection and try again.",
};

export function KeyForm({ service, title, purpose, address }: Props) {
  const savedKey = useSettings((state) => state.keys[service]);
  const saveKey = useSettings((state) => state.saveKey);
  const [isEditing, setIsEditing] = useState(false);
  const [value, setValue] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const save = async () => {
    setIsBusy(true);
    setProblem('');
    try {
      const key = value.trim();
      const result = await checkKey(service, key);
      if (result !== 'working') {
        setProblem(PROBLEMS[result]);
        return;
      }
      await saveKey(service, key);
      setValue('');
      setIsEditing(false);
      await retryAfterKeyChange();
    } catch (error) {
      reportError('save key', error);
      setProblem('The key could not be saved on this phone. Try again.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <View className="gap-3 rounded-2xl border border-line bg-surface p-5">
      <View className="gap-1">
        <Text variant="title">{title}</Text>
        <Text className="text-muted">{purpose}</Text>
      </View>
      {savedKey && !isEditing ? (
        <View className="flex-row items-center justify-between">
          <Text className="font-body-medium text-leaf">Saved and working</Text>
          <Button isCompact variant="quiet" label="Replace" onPress={() => setIsEditing(true)} />
        </View>
      ) : (
        <>
          <Button
            isCompact
            variant="secondary"
            icon={ExternalLink}
            label={`Get a free ${title} key`}
            onPress={() => void Linking.openURL(address)}
          />
          <Input
            label={`Paste your ${title} key`}
            value={value}
            onChangeText={setValue}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            maxLength={300}
          />
          {problem !== '' && <Notice message={problem} />}
          <Button
            label="Check and save"
            isBusy={isBusy}
            isDisabled={value.trim().length < 20}
            onPress={() => void save()}
          />
        </>
      )}
    </View>
  );
}
