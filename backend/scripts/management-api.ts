const API = 'https://api.supabase.com/v1/projects';

export interface Project {
  ref: string;
  url: string;
  request(path: string, init?: { method?: string; body?: unknown }): Promise<unknown>;
  query(sql: string): Promise<unknown>;
  deployFunction(name: string, source: string): Promise<void>;
  deleteFunction(name: string): Promise<void>;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Talks to the platform that hosts the server, with the owner's access token. */
export function openProject(ref: string, token: string): Project {
  const send = async (path: string, init: RequestInit) => {
    const response = await fetch(`${API}/${ref}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(120_000),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new Error(`${init.method} ${path}: ${response.status} ${text.slice(0, 500)}`);
    }
    return text ? (JSON.parse(text) as unknown) : null;
  };

  const request: Project['request'] = (path, { method = 'GET', body } = {}) =>
    send(path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  return {
    ref,
    url: `https://${ref}.supabase.co`,
    request,
    query: (sql) => request('/database/query', { method: 'POST', body: { query: sql } }),
    async deployFunction(name, source) {
      const form = new FormData();
      form.append(
        'metadata',
        JSON.stringify({ name, entrypoint_path: 'index.js', verify_jwt: false }),
      );
      form.append('file', new File([source], 'index.js', { type: 'application/javascript' }));
      await send(`/functions/deploy?slug=${name}`, { method: 'POST', body: form });
    },
    async deleteFunction(name) {
      await request(`/functions/${name}`, { method: 'DELETE' });
    },
  };
}
