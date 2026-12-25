import { useLocalSearchParams, useRouter } from 'expo-router';
import { FileText, FileType, Trash2 } from '@/components/ui/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Appear } from '@/components/motion/Appear';
import { Header } from '@/components/layout/Header';
import { Screen } from '@/components/layout/Screen';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Notice } from '@/components/ui/Notice';
import { Text } from '@/components/ui/Text';
import { shareNote, type DocumentFormat } from '@/features/export/share-note';
import { NoteEditor } from '@/features/notes/components/NoteEditor';
import { NoteReader } from '@/features/notes/components/NoteReader';
import { PreparationSteps } from '@/features/notes/components/PreparationSteps';
import {
  applySuggestion,
  openFlags,
  recheckChangedReferences,
  resolveFlag,
  tidyNote,
} from '@/features/notes/note-edits';
import { retryTeaching } from '@/features/notes/note-queue';
import { loadBible } from '@/features/notes/note-service';
import type { Note } from '@/features/notes/note.types';
import { useMomentPlayer } from '@/features/notes/use-moment-player';
import { hasServiceKeys, useSettings } from '@/features/settings/settings.store';
import {
  describeDetails,
  describeStatus,
  teachingTitle,
} from '@/features/teachings/describe-teaching';
import type { Teaching } from '@/features/teachings/teaching.types';
import { useTeachings } from '@/features/teachings/teachings.store';
import { reportError } from '@/lib/diagnostics';
import { formatDay } from '@/lib/format';

type Question = 'delete' | 'approve' | null;

function bylineOf(teaching: Teaching): string {
  return [formatDay(teaching.recordedAt), describeDetails(teaching)].filter(Boolean).join(', ');
}

function Preparing({ teaching }: { teaching: Teaching }) {
  const router = useRouter();
  const progress = useTeachings((state) => state.progress[teaching.id]);
  const hasKey = useSettings(hasServiceKeys);
  const isPreparing = teaching.status === 'preparing';
  const needsKey = !hasKey || teaching.waitReason === 'key';

  return (
    <View className="gap-7 pt-4">
      <Appear>
        <Text variant="display">
          {isPreparing ? 'Your teaching note is being prepared' : 'Your recording is safe'}
        </Text>
        <Text className="mt-2 text-muted">{bylineOf(teaching)}</Text>
      </Appear>
      <Appear step={1}>
        {isPreparing ? (
          <View className="gap-7">
            <PreparationSteps progress={progress} />
            <Text className="text-muted">
              This takes about 5 to 10 minutes. Keep the app open for the quickest result. If you
              leave, it carries on from the same place later.
            </Text>
          </View>
        ) : (
          <Notice message={`${describeStatus(teaching, progress, hasKey)}.`}>
            {needsKey ? (
              <Button isCompact label="Open keys" onPress={() => router.push('/keys')} />
            ) : (
              teaching.failure !== 'missing-audio' && (
                <Button
                  isCompact
                  label="Try again now"
                  onPress={() => void retryTeaching(teaching.id)}
                />
              )
            )}
          </Notice>
        )}
      </Appear>
    </View>
  );
}

function TeachingNote({ teaching, note }: { teaching: Teaching; note: Note }) {
  const update = useTeachings((state) => state.update);
  const churchName = useSettings((state) => state.churchName);
  const [draft, setDraft] = useState<Note | null>(null);
  const [teacher, setTeacher] = useState(teaching.teacher);
  const [question, setQuestion] = useState<Question>(null);
  const [sharing, setSharing] = useState<DocumentFormat | null>(null);
  const [hasShareFailed, setHasShareFailed] = useState(false);
  const beforeEditing = useRef<Note | null>(null);
  const { playingId, toggle } = useMomentPlayer(teaching);
  const { id, status, recordedAt } = teaching;
  const remaining = openFlags(note).length;

  const save = useCallback(
    (changed: Note) => void update(id, { note: changed, title: changed.title }),
    [id, update],
  );

  // Typing is saved as it happens, so a call or a crash never costs the team their edits.
  const latest = useRef({ draft, save });
  useEffect(() => {
    latest.current = { draft, save };
  }, [draft, save]);
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => {
      save(draft);
      void update(id, { teacher });
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, id, save, teacher, update]);
  useEffect(
    () => () => {
      const { draft: unsaved } = latest.current;
      const { save: saveNow } = latest.current;
      if (!unsaved) return;
      void loadBible().then((bible) =>
        saveNow(
          recheckChangedReferences(bible, beforeEditing.current ?? unsaved, tidyNote(unsaved)),
        ),
      );
    },
    [],
  );

  const finishEditing = async () => {
    if (!draft) return;
    const before = beforeEditing.current ?? note;
    const changed = recheckChangedReferences(await loadBible(), before, tidyNote(draft));
    setDraft(null);
    await update(id, { note: changed, title: changed.title, teacher: teacher.trim() });
  };

  const share = async (format: DocumentFormat) => {
    setSharing(format);
    setHasShareFailed(false);
    try {
      await shareNote({ note, teacher: teaching.teacher, churchName, recordedAt }, format);
    } catch (error) {
      reportError(`share ${format}`, error);
      setHasShareFailed(true);
    } finally {
      setSharing(null);
    }
  };

  const approve = () => {
    setQuestion(null);
    void update(id, { status: 'approved' });
  };

  const footer = draft ? (
    <Button label="Done" onPress={() => void finishEditing()} />
  ) : status === 'approved' ? (
    <View className="gap-2">
      {hasShareFailed && <Notice message="The document could not be made. Try again." />}
      <View className="flex-row gap-2">
        <View className="flex-1">
          <Button
            icon={FileText}
            label="PDF"
            isBusy={sharing === 'pdf'}
            isDisabled={sharing === 'docx'}
            onPress={() => void share('pdf')}
          />
        </View>
        <View className="flex-1">
          <Button
            icon={FileType}
            label="Word"
            variant="secondary"
            isBusy={sharing === 'docx'}
            isDisabled={sharing === 'pdf'}
            onPress={() => void share('docx')}
          />
        </View>
      </View>
      <Text className="text-center text-sm text-muted">
        Choose Google Drive or WhatsApp in the list that opens.
      </Text>
    </View>
  ) : (
    <Button
      label="Approve this note"
      onPress={() => (remaining > 0 ? setQuestion('approve') : approve())}
    />
  );

  return (
    <Screen footer={footer}>
      <Header>
        {!draft && <DeleteButton teaching={teaching} />}
        {!draft && (
          <Button
            isCompact
            variant="quiet"
            label="Edit"
            onPress={() => {
              setTeacher(teaching.teacher);
              beforeEditing.current = note;
              setDraft(note);
            }}
          />
        )}
      </Header>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerClassName="px-[6%] pb-12 pt-2"
        >
          {draft ? (
            <View className="gap-4">
              <Input label="Teacher" value={teacher} onChangeText={setTeacher} maxLength={120} />
              <NoteEditor
                note={draft}
                onChange={(edit) => setDraft((current) => current && edit(current))}
              />
            </View>
          ) : (
            <View className="gap-5">
              {remaining > 0 && (
                <Notice
                  message={`${remaining} ${remaining === 1 ? 'place needs' : 'places need'} your eyes before this goes out. Each one is marked below.`}
                />
              )}
              {!note.isFullyChecked && (
                <Notice message="This note was compared with a shortened version of the teaching. Read it with extra care." />
              )}
              <NoteReader
                note={note}
                byline={bylineOf(teaching)}
                actions={{
                  playingId,
                  onListen: (flag) => void toggle(flag.id, flag.atSeconds ?? 0),
                  onApply: (flag) =>
                    void loadBible().then((bible) => save(applySuggestion(bible, note, flag))),
                  onDismiss: (flag) => save(resolveFlag(note, flag.id)),
                }}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      <ConfirmDialog
        isOpen={question === 'approve'}
        title={`${remaining} ${remaining === 1 ? 'place is' : 'places are'} still marked`}
        message="Approving means the note is right as it stands, including the marked places."
        confirmLabel="Approve anyway"
        cancelLabel="Go back and check"
        onConfirm={approve}
        onCancel={() => setQuestion(null)}
      />
    </Screen>
  );
}

function DeleteButton({ teaching }: { teaching: Teaching }) {
  const router = useRouter();
  const remove = useTeachings((state) => state.remove);
  const [isAsking, setIsAsking] = useState(false);
  return (
    <>
      <IconButton icon={Trash2} label="Delete teaching" onPress={() => setIsAsking(true)} />
      <ConfirmDialog
        isOpen={isAsking}
        title="Delete this teaching?"
        message={`"${teachingTitle(teaching)}", its recording and its note are removed from this phone for good.`}
        confirmLabel="Delete for good"
        cancelLabel="Keep it"
        onConfirm={() => {
          setIsAsking(false);
          router.replace('/');
          void remove(teaching.id);
        }}
        onCancel={() => setIsAsking(false)}
      />
    </>
  );
}

export default function TeachingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const teaching = useTeachings((state) => state.teachings.find((item) => item.id === id));

  if (!teaching) {
    return (
      <Screen>
        <Header />
        <View className="px-[6%] pt-4">
          <Text variant="title">This teaching is no longer on this phone.</Text>
        </View>
      </Screen>
    );
  }
  if (teaching.note && (teaching.status === 'ready' || teaching.status === 'approved')) {
    return <TeachingNote teaching={teaching} note={teaching.note} />;
  }
  return (
    <Screen>
      <Header>{teaching.status !== 'preparing' && <DeleteButton teaching={teaching} />}</Header>
      <ScrollView contentContainerClassName="px-[6%] pb-12">
        <Preparing teaching={teaching} />
      </ScrollView>
    </Screen>
  );
}
