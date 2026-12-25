import { readFileSync, writeFileSync } from 'node:fs';
import { memorySource } from '../audio/byte-source';
import { openAudio } from '../audio/open-audio';
import { readBible } from '../scripture/bible';
import { describeNote } from './check-recording';
import { prepareNote } from './prepare-note';
import { createServiceClient, type HttpFetch } from './service-client';

/** Runs the real services on a real recording: `npm run check:live -- <audio file>`. */
async function main(path: string): Promise<void> {
  const startedAt = Date.now();
  const elapsed = () => `${Math.round((Date.now() - startedAt) / 1000)}s`;
  const httpFetch: HttpFetch = async (url, init) => {
    const response = await fetch(url, init);
    const limits = [...response.headers]
      .filter(([name]) => name.includes('ratelimit') || name === 'retry-after')
      .map(([name, value]) => `${name.replace('x-ratelimit-', '')}=${value}`);
    const name = url.replace(/^.*\/(models\/)?/, '');
    console.info(elapsed(), response.status, name, limits.join(' '));
    if (!response.ok) console.info((await response.clone().text()).slice(0, 500));
    return response;
  };
  const keys = {
    groq: process.env.GROQ_API_KEY ?? '',
    gemini: process.env.GEMINI_API_KEY ?? '',
  };
  const audio = openAudio(
    memorySource(new Uint8Array(readFileSync(path))),
    path.split('.').at(-1) ?? '',
  );
  console.info(`Recording: ${Math.round(audio.durationSeconds / 60)} minutes`);

  const biblePath = new URL('../../../assets/scripture/kjv.txt', import.meta.url);
  const note = await prepareNote(
    createServiceClient(keys, httpFetch),
    () => audio,
    async () => readBible(readFileSync(biblePath, 'utf8')),
    { transcript: null, draft: null, saveTranscript: async () => {}, saveDraft: async () => {} },
    ({ stage, done, total }) => console.info(elapsed(), stage, done ?? '', total ?? ''),
  );
  writeFileSync('note.json', JSON.stringify(note, null, 2));
  console.info(`\nReady in ${elapsed()}\n\n${describeNote(note)}\n\nFlags:`);
  note.flags.forEach(({ targetId, kind, reason, suggestion }) =>
    console.info(`- ${targetId} (${kind}): ${reason}${suggestion ? ` -> ${suggestion}` : ''}`),
  );
}

void main(process.argv[2]);
