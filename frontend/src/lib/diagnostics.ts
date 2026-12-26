import { Platform } from 'react-native';
import { deviceFiles } from './files';
import { RequestError } from './request';

const LOG_NAME = 'diagnostics.log';
const MAX_LINES = 200;

type RemoteReporter = (place: string, detail: string) => Promise<void>;

let pending: Promise<void> = Promise.resolve();
let sendToAdmin: RemoteReporter | null = null;
let lastSent = '';

/** Blanks out anything that looks like a service key. */
function hideKeys(text: string): string {
  return text.replace(/\b(?:gsk_|AIza|AQ\.|sk-|eyJ)[\w.-]{8,}/g, '[key hidden]');
}

/** Connects the phone's problem log to the admin's, once somebody is signed in. */
export function setRemoteReporter(reporter: RemoteReporter | null): void {
  sendToAdmin = reporter;
}

const isConnectionTrouble = (error: unknown) =>
  error instanceof RequestError && error.problem === 'offline';

/** Keeps technical details out of the team's way: on the phone, and with the admin. */
export function reportError(where: string, error: unknown): void {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const summary = hideKeys(detail.replace(/\s+/g, ' ').slice(0, 600));
  const line = `${new Date().toISOString()} ${where} | ${summary}`;
  if (sendToAdmin && !isConnectionTrouble(error) && lastSent !== where + summary) {
    lastSent = where + summary;
    sendToAdmin(`phone: ${where}`, `${summary} (${Platform.OS} ${Platform.Version})`).catch(
      () => {},
    );
  }
  pending = pending
    .then(async () => {
      const lines = ((await deviceFiles.readRecord(LOG_NAME)) ?? '').split('\n').filter(Boolean);
      await deviceFiles.writeRecord(LOG_NAME, [...lines, line].slice(-MAX_LINES).join('\n'));
    })
    .catch(() => {});
}
