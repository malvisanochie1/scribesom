import { z } from 'zod';

const text = z.string().max(20000);

const blockSchema = z.object({
  id: z.string(),
  text,
  /** Set when the block is a Bible passage; `text` is then what was taught from it. */
  reference: z.string().max(120).optional(),
  verse: text.optional(),
  isVerseShortened: z.boolean().optional(),
  atSeconds: z.number().nonnegative().optional(),
});

const pointSchema = z.object({
  id: z.string(),
  heading: z.string().max(400),
  blocks: z.array(blockSchema),
});

const flagSchema = z.object({
  id: z.string(),
  targetId: z.string(),
  kind: z.enum(['scripture', 'not-said', 'missing', 'unclear']),
  reason: z.string().max(1000),
  suggestion: text.optional(),
  atSeconds: z.number().nonnegative().optional(),
  isResolved: z.boolean(),
});

export const noteSchema = z.object({
  title: z.string().max(300),
  summary: blockSchema,
  points: z.array(pointSchema),
  words: z.array(z.object({ id: z.string(), word: z.string(), meaning: text })),
  lessons: z.array(blockSchema),
  questions: z.array(z.object({ id: z.string(), question: text, answer: text })),
  reminders: z.array(blockSchema),
  flags: z.array(flagSchema),
  /** False when only a condensed version could be compared with the recording. */
  isFullyChecked: z.boolean(),
});

export type Note = z.infer<typeof noteSchema>;
export type NoteBlock = z.infer<typeof blockSchema>;
export type NoteFlag = z.infer<typeof flagSchema>;

export const transcriptSegmentSchema = z.object({
  startSeconds: z.number(),
  text: z.string(),
  isUnclear: z.boolean(),
});

export const transcriptSchema = z.object({
  clipsDone: z.number().int().nonnegative(),
  clipsTotal: z.number().int().nonnegative(),
  segments: z.array(transcriptSegmentSchema),
});

export type TranscriptSegment = z.infer<typeof transcriptSegmentSchema>;
export type Transcript = z.infer<typeof transcriptSchema>;
