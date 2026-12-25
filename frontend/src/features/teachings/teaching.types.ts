import { z } from 'zod';
import { noteSchema } from '../notes/note.types';

/**
 * recording: the microphone is, or was, on. waiting: in line for its note.
 * preparing: the note is being written. ready: waiting for the team to read it.
 * approved: read and released. failed: needs a person.
 */
export const teachingStatusSchema = z.enum([
  'recording',
  'waiting',
  'preparing',
  'ready',
  'approved',
  'failed',
]);

export const waitReasonSchema = z.enum(['queue', 'offline', 'limit', 'busy', 'key']);
export const failureSchema = z.enum(['no-speech', 'unreadable', 'missing-audio', 'unknown']);

export const teachingSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  teacher: z.string(),
  recordedAt: z.string(),
  source: z.enum(['microphone', 'upload']),
  audioFile: z.string(),
  durationSeconds: z.number().nonnegative(),
  status: teachingStatusSchema,
  waitReason: waitReasonSchema.optional(),
  retryAt: z.number().optional(),
  failure: failureSchema.optional(),
  draft: noteSchema.optional(),
  note: noteSchema.optional(),
});

export type Teaching = z.infer<typeof teachingSchema>;
export type TeachingStatus = z.infer<typeof teachingStatusSchema>;
export type WaitReason = z.infer<typeof waitReasonSchema>;
export type TeachingFailure = z.infer<typeof failureSchema>;
