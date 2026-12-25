export type ServiceName = 'groq' | 'gemini';

/**
 * offline: no connection. limit: free allowance used up. key: missing or refused.
 * busy: the service is having trouble. slow: no answer in time. rejected: this request can never succeed.
 */
export type ServiceErrorKind = 'offline' | 'limit' | 'key' | 'busy' | 'slow' | 'rejected';

export class ServiceError extends Error {
  constructor(
    readonly kind: ServiceErrorKind,
    readonly service: ServiceName,
    detail: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(`${service} ${kind}: ${detail}`);
    this.name = 'ServiceError';
  }
}

/** The recording itself has nothing to write about. */
export class NoSpeechError extends Error {
  constructor() {
    super('No speech was found in the recording');
    this.name = 'NoSpeechError';
  }
}
