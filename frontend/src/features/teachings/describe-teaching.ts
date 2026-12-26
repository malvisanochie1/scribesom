import { describeLength, formatTime } from '@/lib/format';
import type { PreparationProgress } from '@shared/teachings/teaching-row';
import { openFlags } from '../notes/note-edits';
import type { Teaching } from './teaching.types';

export function teachingTitle({ title, recordedAt, source }: Teaching): string {
  if (title) return title;
  return source === 'upload' ? 'Uploaded recording' : `Teaching at ${formatTime(recordedAt)}`;
}

export function describeProgress(progress: PreparationProgress | undefined): string {
  switch (progress?.stage) {
    case 'writing':
      return 'Writing the note';
    case 'scriptures':
      return 'Checking the scriptures';
    case 'comparing':
      return 'Comparing with the recording';
    default:
      return progress?.total && progress.total > 1
        ? `Listening, part ${Math.min((progress.done ?? 0) + 1, progress.total)} of ${progress.total}`
        : 'Listening to the teaching';
  }
}

/** One plain sentence about where a teaching stands. */
export function describeStatus(teaching: Teaching): string {
  const { status, note, waitReason, retryAt, failure, progress, clips, clipsSent = 0 } = teaching;
  if (teaching.hasConflict) return 'Changed by someone else too';
  switch (status) {
    case 'recording':
      return 'Recording now';
    case 'sending':
      return clips && clips.length > 1
        ? `Sending, part ${Math.min(clipsSent + 1, clips.length)} of ${clips.length}`
        : 'Sending the recording';
    case 'preparing':
      if (waitReason === 'limit' && retryAt) {
        return `Free limit reached, continues at ${formatTime(retryAt)}`;
      }
      if (waitReason === 'busy') return 'The writing service is busy, trying again soon';
      if (waitReason === 'service') return 'Paused. Your admin has been told why';
      return describeProgress(progress);
    case 'ready': {
      const count = note ? openFlags(note).length : 0;
      if (count === 0) return 'Ready to read';
      return `Ready, ${count} ${count === 1 ? 'thing' : 'things'} to check`;
    }
    case 'approved':
      return 'Approved';
    case 'failed':
      if (failure === 'no-speech') return 'No teaching could be heard';
      if (failure === 'unreadable') return 'This recording cannot be read';
      if (failure === 'missing-audio') return 'The recording is no longer on this phone';
      return 'The note could not be prepared';
    default:
      return waitReason === 'offline'
        ? 'Saved on this phone. Waiting for internet'
        : 'Saved on this phone. Waiting its turn';
  }
}

export function describeDetails({ teacher, durationSeconds }: Teaching): string {
  return [teacher, durationSeconds > 0 ? describeLength(durationSeconds) : '']
    .filter(Boolean)
    .join(', ');
}
