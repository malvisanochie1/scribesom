import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { deviceFiles } from './files';

const LOG_NAME = 'diagnostics.log';
const MAX_LINES = 200;

let pending: Promise<void> = Promise.resolve();

/** Blanks out anything that looks like a service key. */
function hideKeys(text: string): string {
  return text.replace(/\b(?:gsk_|AIza|AQ\.|sk-|eyJ)[\w.-]{8,}/g, '[key hidden]');
}

/** Keeps technical details on the device, out of the team's way, until support needs them. */
export function reportError(where: string, error: unknown): void {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const line = hideKeys(
    `${new Date().toISOString()} ${where} | ${detail.replace(/\s+/g, ' ').slice(0, 600)}`,
  );
  pending = pending
    .then(async () => {
      const lines = ((await deviceFiles.readRecord(LOG_NAME)) ?? '').split('\n').filter(Boolean);
      await deviceFiles.writeRecord(LOG_NAME, [...lines, line].slice(-MAX_LINES).join('\n'));
    })
    .catch(() => {});
}

export async function readDiagnostics(): Promise<string> {
  await pending;
  const log = await deviceFiles.readRecord(LOG_NAME);
  const version = Constants.expoConfig?.version ?? 'unknown';
  return `Scribesom ${version} on ${Platform.OS} ${Platform.Version}\n${log ?? 'No problems recorded.'}\n`;
}
