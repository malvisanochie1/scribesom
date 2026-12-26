import { fetch as streamingFetch } from 'expo/fetch';

const DEFAULT_TIMEOUT_MS = 25_000;

export type RequestProblem = 'offline' | 'refused' | 'conflict' | 'too-many' | 'missing' | 'server';

export class RequestError extends Error {
  constructor(
    readonly problem: RequestProblem,
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(`${problem} ${status} ${code} ${detail}`);
    this.name = 'RequestError';
  }
}

function classify(status: number): RequestProblem {
  if (status === 401 || status === 403) return 'refused';
  if (status === 404) return 'missing';
  if (status === 409) return 'conflict';
  if (status === 429) return 'too-many';
  return 'server';
}

export interface RequestOptions {
  method: string;
  headers: Record<string, string>;
  body?: string | Uint8Array<ArrayBuffer>;
  timeoutMs?: number;
}

function readField(reply: unknown, ...names: string[]): string {
  if (typeof reply !== 'object' || reply === null) return '';
  const record = reply as Record<string, unknown>;
  const value = names.map((name) => record[name]).find((item) => typeof item === 'string');
  return typeof value === 'string' ? value : '';
}

async function perform<T>(
  url: string,
  { method, headers, body, timeoutMs = DEFAULT_TIMEOUT_MS }: RequestOptions,
  read: (response: Awaited<ReturnType<typeof streamingFetch>>) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await streamingFetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    if (response.ok) return await read(response);
    const text = await response.text();
    let reply: unknown = null;
    try {
      reply = JSON.parse(text);
    } catch {
      // A proxy or an outage page; the status says enough.
    }
    throw new RequestError(
      classify(response.status),
      response.status,
      readField(reply, 'error_code', 'error', 'code'),
      readField(reply, 'message', 'msg') || text.slice(0, 160),
    );
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError('offline', 0, '', String(error));
  } finally {
    clearTimeout(timer);
  }
}

/** Sends a request and reads the JSON reply, with every failure named for the caller. */
export function requestJson(url: string, options: RequestOptions): Promise<unknown> {
  return perform(url, options, async (response) => {
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  });
}

export function requestBytes(
  url: string,
  options: RequestOptions,
): Promise<Uint8Array<ArrayBuffer>> {
  return perform(url, options, async (response) => new Uint8Array(await response.arrayBuffer()));
}
