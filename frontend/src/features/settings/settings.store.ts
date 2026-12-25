import { z } from 'zod';
import { create } from 'zustand';
import { reportError } from '@/lib/diagnostics';
import { deviceFiles } from '@/lib/files';
import type { ServiceKeys } from '../notes/service-client';
import type { ServiceName } from '../notes/service-error';
import { secureValues } from './secure-values';

const SETTINGS_NAME = 'settings.json';
const keyName = (service: ServiceName) => `scribesom.${service}`;

const settingsSchema = z.object({
  churchName: z.string().max(120).default(''),
  usualTeacher: z.string().max(120).default(''),
});

type Settings = z.infer<typeof settingsSchema>;

interface SettingsState extends Settings {
  isLoaded: boolean;
  keys: ServiceKeys;
  load(): Promise<void>;
  save(changes: Partial<Settings>): Promise<void>;
  saveKey(service: ServiceName, key: string): Promise<void>;
}

export const useSettings = create<SettingsState>()((set, get) => ({
  isLoaded: false,
  churchName: '',
  usualTeacher: '',
  keys: { groq: '', gemini: '' },

  async load() {
    try {
      const saved = await deviceFiles.readRecord(SETTINGS_NAME);
      if (saved) set(settingsSchema.parse(JSON.parse(saved)));
    } catch (error) {
      reportError('load settings', error);
    }
    try {
      const [groq, gemini] = await Promise.all([
        secureValues.get(keyName('groq')),
        secureValues.get(keyName('gemini')),
      ]);
      set({ keys: { groq: groq ?? '', gemini: gemini ?? '' } });
    } catch (error) {
      reportError('load keys', error);
    }
    set({ isLoaded: true });
  },

  async save(changes) {
    set(changes);
    const { churchName, usualTeacher } = get();
    await deviceFiles.writeRecord(SETTINGS_NAME, JSON.stringify({ churchName, usualTeacher }));
  },

  async saveKey(service, key) {
    if (key) await secureValues.set(keyName(service), key);
    else await secureValues.remove(keyName(service));
    set(({ keys }) => ({ keys: { ...keys, [service]: key } }));
  },
}));

/** Notes wait for both keys, so the best writer is always the one that starts. */
export function hasServiceKeys({ keys }: SettingsState): boolean {
  return Boolean(keys.gemini && keys.groq);
}
