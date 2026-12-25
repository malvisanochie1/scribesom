import { ScrollView } from 'react-native';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Text } from '@/components/ui/Text';
import { KeyForm } from '@/features/settings/components/KeyForm';

export default function KeysScreen() {
  return (
    <Screen>
      <Header title="Keys" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-4 px-[5%] pb-12 pt-2"
      >
        <Text className="text-muted">
          These two free keys let this phone write the notes. You add them once. They stay locked in
          this phone and are only ever sent to the service they belong to.
        </Text>
        <KeyForm
          service="groq"
          title="Groq"
          purpose="Turns the teaching into text."
          address="https://console.groq.com/keys"
        />
        <KeyForm
          service="gemini"
          title="Gemini"
          purpose="Writes the note and checks it."
          address="https://aistudio.google.com/apikey"
        />
      </ScrollView>
    </Screen>
  );
}
