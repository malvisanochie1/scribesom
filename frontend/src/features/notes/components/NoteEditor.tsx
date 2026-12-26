import { Plus, Trash2 } from '@/components/ui/icons';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Text } from '@/components/ui/Text';
import { palette } from '@/theme';
import {
  addBlock,
  addPoint,
  addToList,
  editField,
  removeItem,
  type NoteField,
  type NoteList,
} from '../note-edits';
import type { Note } from '@shared/notes/note.types';

interface Props {
  note: Note;
  onChange: (edit: (note: Note) => Note) => void;
}

const LISTS: { list: NoteList; title: string; addLabel: string }[] = [
  { list: 'words', title: 'Words explained', addLabel: 'Add a word' },
  { list: 'lessons', title: 'Key lessons', addLabel: 'Add a lesson' },
  { list: 'questions', title: 'Questions and answers', addLabel: 'Add a question' },
  { list: 'reminders', title: 'Reminders', addLabel: 'Add a reminder' },
];

export function NoteEditor({ note, onChange }: Props) {
  const field = (id: string, name: NoteField, label: string, value: string, isLong = true) => (
    <Input
      label={label}
      value={value}
      multiline={isLong}
      scrollEnabled={false}
      onChangeText={(text) => onChange((current) => editField(current, id, name, text))}
      className={isLong ? 'font-reading leading-6' : undefined}
    />
  );

  const removable = (id: string, label: string, content: ReactNode) => (
    <View key={id} className="flex-row items-start gap-1">
      <View className="min-w-0 flex-1 gap-3">{content}</View>
      <IconButton
        icon={Trash2}
        label={`Remove ${label}`}
        color={palette.muted}
        onPress={() => onChange((current) => removeItem(current, id))}
      />
    </View>
  );

  const listItems = (list: NoteList): ReactNode[] => {
    if (list === 'words') {
      return note.words.map(({ id, word, meaning }) =>
        removable(
          id,
          'word',
          <>
            {field(id, 'word', 'Word', word, false)}
            {field(id, 'meaning', 'Meaning', meaning)}
          </>,
        ),
      );
    }
    if (list === 'questions') {
      return note.questions.map(({ id, question, answer }) =>
        removable(
          id,
          'question',
          <>
            {field(id, 'question', 'Question', question)}
            {field(id, 'answer', 'Answer', answer)}
          </>,
        ),
      );
    }
    const label = list === 'lessons' ? 'Lesson' : 'Reminder';
    return note[list].map(({ id, text }) =>
      removable(id, label.toLowerCase(), field(id, 'text', label, text)),
    );
  };

  return (
    <View className="gap-8">
      <View className="gap-4">
        {field('title', 'title', 'Title', note.title)}
        {field(note.summary.id, 'text', 'Summary', note.summary.text)}
      </View>

      {note.points.map((point, index) => (
        <View key={point.id} className="gap-4 border-t border-line pt-6">
          {removable(
            point.id,
            `point ${index + 1}`,
            field(point.id, 'heading', `Point ${index + 1}`, point.heading),
          )}
          {point.blocks.map(({ id, reference, text }) =>
            removable(
              id,
              'paragraph',
              <>
                {reference !== undefined && (
                  <Input
                    label="Scripture"
                    value={reference}
                    placeholder="John 3:16"
                    autoCapitalize="words"
                    onChangeText={(value) =>
                      onChange((current) => editField(current, id, 'reference', value))
                    }
                    hint="The verse is filled in from the King James Bible when you tap Done."
                  />
                )}
                {field(
                  id,
                  'text',
                  reference === undefined ? 'Explanation' : 'What was taught',
                  text,
                )}
              </>,
            ),
          )}
          <View className="flex-row flex-wrap gap-2">
            <Button
              isCompact
              variant="secondary"
              icon={Plus}
              label="Explanation"
              onPress={() => onChange((current) => addBlock(current, point.id))}
            />
            <Button
              isCompact
              variant="secondary"
              icon={Plus}
              label="Scripture"
              onPress={() => onChange((current) => addBlock(current, point.id, { reference: '' }))}
            />
          </View>
        </View>
      ))}
      <Button
        variant="secondary"
        icon={Plus}
        label="Add a point"
        onPress={() => onChange((current) => addPoint(current))}
      />

      {LISTS.map(({ list, title, addLabel }) => (
        <View key={list} className="gap-4 border-t border-line pt-6">
          <Text variant="title">{title}</Text>
          {listItems(list)}
          <Button
            isCompact
            variant="secondary"
            icon={Plus}
            label={addLabel}
            onPress={() => onChange((current) => addToList(current, list))}
          />
        </View>
      ))}
    </View>
  );
}
