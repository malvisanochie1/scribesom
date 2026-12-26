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
import type { Note } from '@shared/notes/note.types';
import { useMomentPlayer } from '@/features/notes/use-moment-player';
import { loadBible } from '@/features/scripture/load-bible';
import { useMe, useTeam } from '@/features/team/team.store';
import {
  describeDetails,
  describeStatus,
  teachingTitle,
} from '@/features/teachings/describe-teaching';
import { retryTeaching } from '@/features/teachings/outbox';
import { editTeaching, keepDraft, removeTeaching, settleConflict } from '@/features/teachings/sync';
import type { Teaching } from '@/features/teachings/teaching.types';
import { useTeachings } from '@/features/teachings/teachings.store';
import { reportError } from '@/lib/diagnostics';
import { formatDay } from '@/lib/format';

type Question = 'delete' | 'approve' | null;

function bylineOf(teaching: Teaching): string {
  return [formatDay(teaching.recordedAt), describeDetails(teaching)].filter(Boolean).join(', ');
}

function Preparing({ teaching }: { teaching: Teaching }) {
  const [problem, setProblem] = useState('');
  const { status, waitReason, failure, audioFile } = teaching;
  const isWriting = status === 'preparing' && !waitReason;
  const isMoving = isWriting || status === 'sending';

  const retry = async () => {
    setProblem('');
    try {
      await retryTeaching(teaching);
    } catch (error) {
      reportError('retry teaching', error);
      setProblem("Couldn't reach the server. Check your connection and try again.");
    }
  };

  return (
    <View className="gap-7 pt-4">
      <Appear>
        <Text variant="display">
          {isMoving
            ? 'Your teaching note is being prepared'
            : audioFile
              ? 'Your recording is safe'
              : 'This note is not ready yet'}
        </Text>
        <Text className="mt-2 text-muted">{bylineOf(teaching)}</Text>
      </Appear>
      <Appear step={1}>
        {isWriting ? (
          <View className="gap-7">
            <PreparationSteps progress={teaching.progress} />
            <Text className="text-muted">
              This takes about 5 to 10 minutes. You can close the app. The note will be here when
              you come back.
            </Text>
          </View>
        ) : (
          <Notice message={`${describeStatus(teaching)}.`}>
            {status === 'sending' ? (
              <Text className="text-[15px] leading-[22px]">
                Keep the app open until it is sent. After that you can close it.
              </Text>
            ) : (
              failure !== 'missing-audio' && (
                <Button isCompact label="Try again now" onPress={() => void retry()} />
              )
            )}
          </Notice>
        )}
        {problem !== '' && (
          <View className="mt-3">
            <Notice message={problem} />
          </View>
        )}
      </Appear>
    </View>
  );
}

function TeachingNote({ teaching, note }: { teaching: Teaching; note: Note }) {
  const churchName = useTeam((state) => state.church.name);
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
    (changed: Note) => void editTeaching(id, { note: changed, title: changed.title }),
    [id],
  );

  // Typing is saved as it happens, so a call or a crash never costs the team their edits.
  const latest = useRef({ draft, save });
  useEffect(() => {
    latest.current = { draft, save };
  }, [draft, save]);
  useEffect(() => {
    if (!draft) return;
    const timer = setTimeout(() => {
      void keepDraft(id, { note: draft, title: draft.title, teacher });
    }, 800);
    return () => clearTimeout(timer);
  }, [draft, id, teacher]);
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
    await editTeaching(id, {
      note: changed,
      title: changed.title,
      teacher: teacher.trim(),
    });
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

  const settle = (choice: 'mine' | 'theirs') =>
    void settleConflict(id, choice).catch((error) => reportError('settle conflict', error));

  const approve = () => {
    setQuestion(null);
    void editTeaching(id, { status: 'approved' });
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
              {teaching.hasConflict && (
                <Notice message="Someone else on the team changed this note while you were changing it. Choose which one to keep.">
                  <View className="flex-row flex-wrap gap-2">
                    <Button isCompact label="Keep mine" onPress={() => settle('mine')} />
                    <Button
                      isCompact
                      variant="secondary"
                      label="Take theirs"
                      onPress={() => settle('theirs')}
                    />
                  </View>
                </Notice>
              )}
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
                  canListen: teaching.audioFile !== '' || (teaching.clips?.length ?? 0) > 0,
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

/** Shown to the person who made the teaching and to admins, as the server also requires. */
function DeleteButton({ teaching }: { teaching: Teaching }) {
  const router = useRouter();
  const me = useMe();
  const [isAsking, setIsAsking] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const { version, createdBy } = teaching;
  const isAllowed = version === undefined || me?.role === 'admin' || createdBy === me?.user_id;
  if (!isAllowed) return null;

  const remove = async () => {
    setIsAsking(false);
    try {
      await removeTeaching(teaching);
      router.replace('/');
    } catch (error) {
      reportError('delete teaching', error);
      setHasFailed(true);
    }
  };

  return (
    <>
      <IconButton icon={Trash2} label="Delete teaching" onPress={() => setIsAsking(true)} />
      <ConfirmDialog
        isOpen={isAsking}
        title="Delete this teaching?"
        message={`"${teachingTitle(teaching)}", its recording and its note are deleted for the whole team, for good.`}
        confirmLabel="Delete for good"
        cancelLabel="Keep it"
        onConfirm={() => void remove()}
        onCancel={() => setIsAsking(false)}
      />
      <ConfirmDialog
        isOpen={hasFailed}
        title="It was not deleted"
        message="The server couldn't be reached. Check your connection and try again."
        confirmLabel="Try again"
        onConfirm={() => {
          setHasFailed(false);
          void remove();
        }}
        onCancel={() => setHasFailed(false)}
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
          <Text variant="title">This teaching was deleted.</Text>
        </View>
      </Screen>
    );
  }
  if (teaching.note && (teaching.status === 'ready' || teaching.status === 'approved')) {
    return <TeachingNote teaching={teaching} note={teaching.note} />;
  }
  return (
    <Screen>
      <Header>{teaching.status !== 'recording' && <DeleteButton teaching={teaching} />}</Header>
      <ScrollView contentContainerClassName="px-[6%] pb-12">
        <Preparing teaching={teaching} />
      </ScrollView>
    </Screen>
  );
}
