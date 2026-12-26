import { z } from 'zod';

/** One uploaded part of a recording. Parts overlap slightly, so no word is lost at a join. */
export const clipSchema = z.object({
  name: z.string(),
  mimeType: z.string(),
  startSeconds: z.number().nonnegative(),
  durationSeconds: z.number().nonnegative(),
});

export const progressSchema = z.object({
  stage: z.enum(['listening', 'writing', 'scriptures', 'comparing']),
  done: z.number().optional(),
  total: z.number().optional(),
});

export type Clip = z.infer<typeof clipSchema>;
export type PreparationProgress = z.infer<typeof progressSchema>;
export type PreparationStage = PreparationProgress['stage'];
export type ServerWaitReason = 'limit' | 'busy' | 'service';
export type ServerFailure = 'no-speech' | 'unreadable' | 'missing-audio' | 'unknown';
