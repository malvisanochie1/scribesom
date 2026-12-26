import type { GenerateRequest } from './service-client';

/** One question for the writer, in the form each kind of model needs. */
export interface WritingTask<T> {
  request: GenerateRequest;
  /** The same question for the backup model, about a possibly condensed teaching. */
  backup(source: string): { instructions: string; content: string };
  parse(reply: unknown, sawWholeTeaching: boolean): T;
}
