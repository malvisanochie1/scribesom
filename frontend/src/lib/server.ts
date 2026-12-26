import { server } from '@/config/server';
import { getAccessToken } from '@/features/auth/auth.store';
import { requestBytes, requestJson } from './request';

const UPLOAD_TIMEOUT_MS = 180_000;

async function memberHeaders(): Promise<Record<string, string>> {
  return { apikey: server.publicKey, Authorization: `Bearer ${await getAccessToken()}` };
}

interface CallOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: object;
}

/** Calls the team's server as the signed-in member. */
export async function callServer(
  path: string,
  { method = 'GET', body }: CallOptions = {},
): Promise<unknown> {
  return requestJson(`${server.url}${path}`, {
    method,
    headers: { ...(await memberHeaders()), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
}

export function callFunction(name: string, body: object): Promise<unknown> {
  return callServer(`/functions/v1/${name}`, { method: 'POST', body });
}

export function callProcedure(name: string, parameters: object): Promise<unknown> {
  return callServer(`/rest/v1/rpc/${name}`, { method: 'POST', body: parameters });
}

export async function uploadFile(
  path: string,
  bytes: Uint8Array<ArrayBuffer>,
  mimeType: string,
): Promise<void> {
  await requestJson(`${server.url}/storage/v1/object/${path}`, {
    method: 'POST',
    headers: { ...(await memberHeaders()), 'Content-Type': mimeType, 'x-upsert': 'true' },
    body: bytes,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}

export async function downloadFile(path: string): Promise<Uint8Array<ArrayBuffer>> {
  return requestBytes(`${server.url}/storage/v1/object/${path}`, {
    method: 'GET',
    headers: await memberHeaders(),
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
}
