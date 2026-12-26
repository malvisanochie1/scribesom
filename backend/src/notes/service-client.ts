import { GEMINI_URL, GROQ_URL } from './models';
import { ServiceError, type ServiceErrorKind, type ServiceName } from './service-error';

const REQUEST_TIMEOUT_MS = 110000;
/** Waits up to this long happen on the spot; longer ones go back to the queue. */
const LONGEST_INLINE_WAIT_SECONDS = 20;
const MAX_ATTEMPTS = 3;
/** A busy model rarely recovers in seconds, so the next one gets its turn quickly. */
const MAX_BUSY_ATTEMPTS = 2;
const BUSY_WAIT_SECONDS = 3;

export type HttpFetch = (
  url: string,
  init: {
    method: 'POST';
    headers: Record<string, string>;
    body: string | Uint8Array<ArrayBuffer>;
    signal: AbortSignal;
  },
) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface AudioPart {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
  fileName: string;
  startSeconds: number;
}

export interface ServiceKeys {
  groq: string;
  gemini: string;
}

export interface ServiceClient {
  transcribe(model: string, clip: AudioPart, prompt: string): Promise<unknown>;
  chat(model: string, instructions: string, content: string): Promise<unknown>;
  generate(model: string, request: GenerateRequest): Promise<unknown>;
}

export interface GenerateRequest {
  instructions: string;
  content: string;
  schema: object;
  /** How long the model may think: quick jobs stay quick. */
  effort: 'low' | 'medium';
  audio?: AudioPart;
}

function concatBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let start = 0; start < bytes.length; start += 12288) {
    const end = Math.min(start + 12288, bytes.length);
    let part = '';
    for (let at = start; at < end; at += 3) {
      const packed = (bytes[at] << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
      part += BASE64[packed >> 18] + BASE64[(packed >> 12) & 63];
      part += at + 1 < bytes.length ? BASE64[(packed >> 6) & 63] : '=';
      part += at + 2 < bytes.length ? BASE64[packed & 63] : '=';
    }
    parts.push(part);
  }
  return parts.join('');
}

function readRetryDelay(body: string, header: string | null): number | undefined {
  const fromHeader = Number(header);
  if (header && Number.isFinite(fromHeader)) return fromHeader;
  const fromBody = body.match(/"retryDelay":\s*"([\d.]+)s"/);
  return fromBody ? Number(fromBody[1]) : undefined;
}

function classify(status: number, body: string): ServiceErrorKind {
  if (status === 429) return 'limit';
  if (status === 401 || status === 403 || body.includes('API_KEY_INVALID')) return 'key';
  if (status === 408 || status >= 500) return 'busy';
  return 'rejected';
}

function parseJson(text: string, service: ServiceName): unknown {
  try {
    return JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, ''));
  } catch {
    throw new ServiceError('busy', service, 'the reply was cut short or was not valid');
  }
}

export interface GeminiHttpRequest {
  url: string;
  headers: Record<string, string>;
  body: object;
}

export function buildGeminiRequest(
  key: string,
  model: string,
  { instructions, content, schema, effort, audio }: GenerateRequest,
): GeminiHttpRequest {
  const parts: object[] = [{ text: content }];
  if (audio) {
    parts.unshift({ inlineData: { mimeType: audio.mimeType, data: toBase64(audio.bytes) } });
  }
  return {
    url: `${GEMINI_URL}/models/${model}:generateContent`,
    headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
    body: {
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        thinkingConfig: { thinkingLevel: effort },
        responseMimeType: 'application/json',
        responseSchema: schema,
      },
    },
  };
}

export function parseGeminiReply(reply: string): unknown {
  const parsed = parseJson(reply, 'gemini') as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  };
  const answer = (parsed.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? '')
    .join('');
  return parseJson(answer, 'gemini');
}

/** Turns an unsuccessful reply into an error that says what to do next. */
export function describeRefusal(
  service: ServiceName,
  status: number,
  body: string,
  retryAfter: string | null,
): ServiceError {
  return new ServiceError(
    classify(status, body),
    service,
    `${status} ${body.slice(0, 400)}`,
    readRetryDelay(body, retryAfter),
  );
}

const defaultSleep = (seconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

export function createServiceClient(
  keys: ServiceKeys,
  httpFetch: HttpFetch,
  sleep: (seconds: number) => Promise<void> = defaultSleep,
): ServiceClient {
  async function sendOnce(
    service: ServiceName,
    url: string,
    headers: Record<string, string>,
    body: string | Uint8Array<ArrayBuffer>,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await httpFetch(url, {
        method: 'POST',
        headers,
        body,
        signal: controller.signal,
      });
      const text = await response.text();
      if (response.status >= 200 && response.status < 300) return text;
      throw describeRefusal(service, response.status, text, response.headers.get('retry-after'));
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      if (controller.signal.aborted) throw new ServiceError('slow', service, 'timed out');
      throw new ServiceError('offline', service, String(error));
    } finally {
      clearTimeout(timer);
    }
  }

  async function send(
    service: ServiceName,
    url: string,
    headers: Record<string, string>,
    body: string | Uint8Array<ArrayBuffer>,
  ): Promise<string> {
    if (!keys[service]) throw new ServiceError('key', service, 'no key saved');
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await sendOnce(service, url, headers, body);
      } catch (error) {
        if (!(error instanceof ServiceError) || attempt === MAX_ATTEMPTS) throw error;
        const isWorthRepeating = error.kind === 'busy' && attempt < MAX_BUSY_ATTEMPTS;
        const wait =
          error.kind === 'limit'
            ? error.retryAfterSeconds
            : isWorthRepeating
              ? BUSY_WAIT_SECONDS
              : undefined;
        if (wait === undefined || wait > LONGEST_INLINE_WAIT_SECONDS) throw error;
        await sleep(wait + 1);
      }
    }
  }

  return {
    async transcribe(model, clip, prompt) {
      const boundary = `----teaching${Date.now().toString(36)}`;
      const encoder = new TextEncoder();
      const fields = {
        model,
        prompt,
        language: 'en',
        temperature: '0',
        response_format: 'verbose_json',
      };
      const head = Object.entries(fields)
        .map(
          ([name, value]) =>
            `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
        )
        .join('');
      const fileHead = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${clip.fileName}"\r\nContent-Type: ${clip.mimeType}\r\n\r\n`;
      const body = concatBytes([
        encoder.encode(head + fileHead),
        clip.bytes,
        encoder.encode(`\r\n--${boundary}--\r\n`),
      ]);
      const reply = await send(
        'groq',
        `${GROQ_URL}/audio/transcriptions`,
        {
          Authorization: `Bearer ${keys.groq}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
        },
        body,
      );
      return parseJson(reply, 'groq');
    },

    async chat(model, instructions, content) {
      const reply = await send(
        'groq',
        `${GROQ_URL}/chat/completions`,
        { Authorization: `Bearer ${keys.groq}`, 'Content-Type': 'application/json' },
        JSON.stringify({
          model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: instructions },
            { role: 'user', content },
          ],
        }),
      );
      const parsed = parseJson(reply, 'groq') as {
        choices?: { message?: { content?: string } }[];
      };
      return parseJson(parsed.choices?.[0]?.message?.content ?? '', 'groq');
    },

    async generate(model, request) {
      const { url, headers, body } = buildGeminiRequest(keys.gemini, model, request);
      return parseGeminiReply(await send('gemini', url, headers, JSON.stringify(body)));
    },
  };
}
