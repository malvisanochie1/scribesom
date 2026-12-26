import { z } from 'zod';

const REQUEST_TIMEOUT_MS = 20_000;

export class SupabaseError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    detail: string,
  ) {
    super(`${status} ${code} ${detail}`);
    this.name = 'SupabaseError';
  }
}

const errorSchema = z.object({
  code: z.unknown().optional(),
  error_code: z.string().optional(),
  message: z.string().optional(),
  msg: z.string().optional(),
});

/** Finds the project's secret key, whichever generation of keys the project has. */
export function readSecretKey(env: (name: string) => string | undefined): string {
  const newKeys = env('SUPABASE_SECRET_KEYS');
  if (newKeys) {
    const parsed = z.record(z.string(), z.string()).safeParse(JSON.parse(newKeys));
    const key = parsed.data && (parsed.data.default ?? Object.values(parsed.data)[0]);
    if (key) return key;
  }
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!key) throw new Error('The project has no secret key');
  return key;
}

export interface Supabase {
  call(path: string, init?: { method?: string; body?: unknown; prefer?: string }): Promise<unknown>;
  rpc(name: string, parameters?: object): Promise<unknown>;
  /** The person a session belongs to, or null when the session is not valid. */
  identify(accessToken: string): Promise<string | null>;
  download(path: string): Promise<Uint8Array<ArrayBuffer> | null>;
}

/** A small client with full rights. Only server code may hold one. */
export function createSupabase(url: string, secretKey: string): Supabase {
  const isLegacyKey = secretKey.startsWith('eyJ');
  const headers = {
    apikey: secretKey,
    ...(isLegacyKey ? { Authorization: `Bearer ${secretKey}` } : {}),
  };

  const send = async (path: string, init: RequestInit) => {
    const response = await fetch(`${url}${path}`, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return response;
  };

  const call: Supabase['call'] = async (path, { method = 'GET', body, prefer } = {}) => {
    const response = await send(path, {
      method,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    if (response.ok) return text ? JSON.parse(text) : null;
    let detail: z.infer<typeof errorSchema> = {};
    try {
      detail = errorSchema.parse(JSON.parse(text));
    } catch {
      detail = { message: text.slice(0, 200) };
    }
    throw new SupabaseError(
      response.status,
      detail.error_code ?? String(detail.code ?? ''),
      `${detail.message ?? detail.msg ?? ''} (${path.split('?')[0]})`,
    );
  };

  return {
    call,
    rpc: (name, parameters = {}) =>
      call(`/rest/v1/rpc/${name}`, { method: 'POST', body: parameters }),
    async identify(accessToken) {
      const response = await send('/auth/v1/user', {
        headers: { apikey: secretKey, Authorization: `Bearer ${accessToken}` },
      });
      const parsed = z.object({ id: z.uuid() }).safeParse(await response.json().catch(() => null));
      return response.ok && parsed.success ? parsed.data.id : null;
    },
    async download(path) {
      const response = await send(`/storage/v1/object/${path}`, { headers });
      if (response.status === 400 || response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      if (!response.ok) throw new SupabaseError(response.status, 'storage', path);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
