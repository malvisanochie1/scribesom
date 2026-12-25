import { GEMINI_URL, GROQ_URL } from '@/config/services';
import { reportError } from '@/lib/diagnostics';
import type { ServiceName } from '../notes/service-error';

export type KeyCheck = 'working' | 'refused' | 'unreachable';

const CHECK_TIMEOUT_MS = 20000;

/** Asks the service itself whether it accepts the key, before the key is saved. */
export async function checkKey(service: ServiceName, key: string): Promise<KeyCheck> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const { ok, status } = await fetch(
      service === 'groq' ? `${GROQ_URL}/models` : `${GEMINI_URL}/models?pageSize=1`,
      {
        headers:
          service === 'groq' ? { Authorization: `Bearer ${key}` } : { 'x-goog-api-key': key },
        signal: controller.signal,
      },
    );
    if (ok) return 'working';
    reportError('check key', `${service} ${status}`);
    return status === 429 || status >= 500 ? 'unreachable' : 'refused';
  } catch (error) {
    reportError('check key', error);
    return 'unreachable';
  } finally {
    clearTimeout(timer);
  }
}
