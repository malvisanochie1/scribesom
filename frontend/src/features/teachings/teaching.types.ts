import { noteSchema } from '@shared/notes/note.types';
import { clipSchema, progressSchema } from '@shared/teachings/teaching-row';
import { z } from 'zod';

/**
 * recording: the microphone is, or was, on. waiting: in line to be sent.
 * sending: on its way to the server. preparing: the note is being written there.
 * ready: waiting for the team to read it. approved: read and released.
 * failed: needs a person.
 */
export const teachingStatusSchema = z.enum([
  'recording',
  'waiting',
  'sending',
  'preparing',
  'ready',
  'approved',
  'failed',
]);

export const waitReasonSchema = z.enum(['queue', 'offline', 'limit', 'busy', 'service']);
export const failureSchema = z.enum(['no-speech', 'unreadable', 'missing-audio', 'unknown']);

export const teachingSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  teacher: z.string(),
  recordedAt: z.string(),
  source: z.enum(['microphone', 'upload']),
  /** The recording on this phone; empty when a colleague made it. */
  audioFile: z.string(),
  durationSeconds: z.number().nonnegative(),
  status: teachingStatusSchema,
  waitReason: waitReasonSchema.optional().catch(undefined),
  retryAt: z.number().optional(),
  failure: failureSchema.optional(),
  progress: progressSchema.optional(),
  note: noteSchema.optional(),
  clips: z.array(clipSchema).optional(),
  clipsSent: z.number().optional(),
  /** The server's count of changes. Missing until the server knows this teaching. */
  version: z.number().optional(),
  createdBy: z.string().optional(),
  /** Changed on this phone and not yet accepted by the server. */
  hasUnsentEdit: z.boolean().optional(),
  /** Somebody else changed the note first; the team chooses which one stays. */
  hasConflict: z.boolean().optional(),
});

export type Teaching = z.infer<typeof teachingSchema>;
export type TeachingStatus = z.infer<typeof teachingStatusSchema>;
export type WaitReason = z.infer<typeof waitReasonSchema>;
export type TeachingFailure = z.infer<typeof failureSchema>;
