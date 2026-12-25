import { ZodError } from 'zod';
import { ServiceError } from './service-error';

/**
 * Runs each option until one works. When all fail, the most useful failure is
 * reported: the one that clears soonest, then a key problem the team can fix.
 */
export async function tryInOrder<T>(options: readonly (() => Promise<T>)[]): Promise<T> {
  const failures: ServiceError[] = [];
  for (const option of options) {
    try {
      return await option();
    } catch (error) {
      const failure =
        error instanceof ZodError
          ? new ServiceError('busy', 'gemini', `unexpected reply: ${error.message.slice(0, 200)}`)
          : error;
      if (!(failure instanceof ServiceError) || failure.kind === 'offline') throw failure;
      failures.push(failure);
    }
  }
  const byWait = (first: ServiceError, second: ServiceError) =>
    (first.retryAfterSeconds ?? Infinity) - (second.retryAfterSeconds ?? Infinity);
  throw (
    failures.filter(({ kind }) => kind === 'limit').sort(byWait)[0] ??
    failures.find(({ kind }) => kind === 'busy' || kind === 'slow') ??
    failures.find(({ kind }) => kind === 'key') ??
    failures[0]
  );
}
