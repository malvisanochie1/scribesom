import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Appear } from '@/components/motion/Appear';
import { Text } from '@/components/ui/Text';
import { cn } from '@/lib/cn';
import { openFlags } from '../note-edits';
import type { Note, NoteBlock } from '@shared/notes/note.types';
import { FlagCard, type FlagActions } from './FlagCard';

interface Props {
  note: Note;
  byline: string;
  actions: FlagActions;
}

export function NoteReader({ note, byline, actions }: Props) {
  const flags = openFlags(note);

  const flagged = (id: string, content: ReactNode) => {
    const own = flags.filter(({ targetId }) => targetId === id);
    return (
      <View key={id} className={cn(own.length > 0 && '-mx-3 rounded-2xl px-3 pt-2')}>
        {content}
        {own.map((flag) => (
          <FlagCard key={flag.id} flag={flag} actions={actions} />
        ))}
      </View>
    );
  };

  const block = ({ id, text, reference, verse, isVerseShortened }: NoteBlock) =>
    flagged(
      id,
      <View className="mb-3 gap-2">
        {reference && (
          <View className="border-l-[3px] border-ribbon pl-4">
            <Text className="font-body-semibold text-ribbon">{reference}</Text>
            {verse && (
              <Text
                variant="reading"
                className="mt-0.5 font-reading-italic text-base leading-[26px]"
              >
                {verse}
                {isVerseShortened ? ' ...' : ''}
              </Text>
            )}
          </View>
        )}
        {text ? <Text variant="reading">{text}</Text> : null}
      </View>,
    );

  const bullet = ({ id, text }: NoteBlock) =>
    flagged(
      id,
      <View className="mb-2 flex-row gap-3">
        <View className="mt-3 h-1.5 w-1.5 rounded-full bg-ribbon" />
        <Text variant="reading" className="flex-1">
          {text}
        </Text>
      </View>,
    );

  const section = (title: string, items: ReactNode[]) =>
    items.length > 0 && (
      <View className="mt-7">
        <Text variant="title" className="mb-3">
          {title}
        </Text>
        {items}
      </View>
    );

  return (
    <View>
      <Appear>
        {flagged('title', <Text variant="display">{note.title}</Text>)}
        <Text className="mt-2 text-muted">{byline}</Text>
        <View className="my-5 h-[2px] w-16 bg-ribbon" />
        {flagged(
          note.summary.id,
          <Text variant="reading" className="font-reading-italic text-lg leading-[30px]">
            {note.summary.text}
          </Text>,
        )}
        {flags
          .filter(({ targetId }) => targetId === 'note')
          .map((flag) => (
            <FlagCard key={flag.id} flag={flag} actions={actions} />
          ))}
      </Appear>
      <Appear step={2}>
        {note.points.map((point, index) => (
          <View key={point.id} className="mt-7">
            {flagged(
              point.id,
              <Text variant="title" className="mb-3">
                <Text variant="title" className="text-ribbon">
                  {index + 1}
                </Text>
                {`  ${point.heading}`}
              </Text>,
            )}
            {point.blocks.map(block)}
          </View>
        ))}
        {section(
          'Words explained',
          note.words.map(({ id, word, meaning }) =>
            flagged(
              id,
              <Text variant="reading" className="mb-2">
                <Text variant="reading" className="font-reading-semibold">
                  {word}:
                </Text>
                {` ${meaning}`}
              </Text>,
            ),
          ),
        )}
        {section('Key lessons', note.lessons.map(bullet))}
        {section(
          'Questions and answers',
          note.questions.map(({ id, question, answer }) =>
            flagged(
              id,
              <View className="mb-4 gap-1">
                <Text variant="reading" className="font-reading-semibold">
                  {question}
                </Text>
                <Text variant="reading">{answer}</Text>
              </View>,
            ),
          ),
        )}
        {section('Reminders', note.reminders.map(bullet))}
      </Appear>
    </View>
  );
}
