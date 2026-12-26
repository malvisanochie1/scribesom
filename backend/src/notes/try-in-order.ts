import { ZodError } from 'zod';
import { ServiceError } from './service-error';

/** A reply in the wrong shape counts as a busy service; anything unknown is a real fault. */
export function toServiceError(error: unknown): ServiceError {
  if (error instanceof ServiceError) return error;
  if (error instanceof ZodError) {
    return new ServiceError('busy', 'gemini', `unexpected reply: ${error.message.slice(0, 200)}`);
  }
  throw error;
}

type Failure = Pick<ServiceError, 'kind' | 'retryAfterSeconds'>;

/** Picks the failure that says best when to try again: the one that clears soonest. */
export function mostUsefulFailure<T extends Failure>(failures: readonly T[]): T {
  const byWait = (first: T, second: T) =>
    (first.retryAfterSeconds ?? Infinity) - (second.retryAfterSeconds ?? Infinity);
  return (
    failures.filter(({ kind }) => kind === 'limit').sort(byWait)[0] ??
    failures.find(({ kind }) => kind !== 'key' && kind !== 'rejected') ??
    failures[0]
  );
}

/** Runs each option until one works, or reports the most useful failure. */
export async function tryInOrder<T>(options: readonly (() => Promise<T>)[]): Promise<T> {
  const failures: ServiceError[] = [];
  for (const option of options) {
    try {
      return await option();
    } catch (error) {
      failures.push(toServiceError(error));
    }
  }
  throw mostUsefulFailure(failures);
}
