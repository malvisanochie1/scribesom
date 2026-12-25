import { describe, expect, it } from 'vitest';
import type { SplittableAudio } from '../audio/audio.types';
import { readBible } from '../scripture/bible';
import type { Note, Transcript } from './note.types';
import { prepareNote, type PreparationMemory, type PreparationStage } from './prepare-note';
import { createServiceClient, toBase64, type HttpFetch } from './service-client';
import { joinPassages } from './write-note';
import { NoSpeechError, ServiceError } from './service-error';

const bible = readBible('@43 3\none\ntwo\nthree');
const HOUR = 3600;

const audio: SplittableAudio = {
  durationSeconds: 2 * HOUR,
  clip: (startSeconds, durationSeconds) => ({
    bytes: new Uint8Array(100),
    mimeType: 'audio/mp4',
    fileName: 'clip.m4a',
    startSeconds,
    durationSeconds,
  }),
};

const whisperReply = {
  segments: [
    {
      start: 1,
      end: 9,
      text: 'God so loved the world that he gave, and love always gives something.',
    },
    {
      start: 12,
      end: 20,
      text: 'If your love does not give, then it is only talk and it is not agape.',
    },
    { start: 602, end: 604, text: 'This sentence belongs to the next clip.' },
  ],
};

const draft = {
  title: 'Love gives',
  teacher: 'Pastor Ada',
  summary: 'Love is known by giving.',
  points: [
    {
      heading: 'Love gives',
      blocks: [
        { text: 'God gave his Son.', reference: 'John 3 verse 2', at: '00:01' },
        { text: 'Giving proves love.', reference: 'John 3:60', at: '110:12' },
      ],
    },
  ],
  words: [{ word: 'agape', meaning: "God's kind of love" }],
  lessons: ['Give.', ' '],
  questions: [],
  reminders: [],
};

const review = {
  issues: [
    {
      id: 'lesson-1',
      kind: 'not-said',
      reason: 'Not taught.',
      suggestion: 'Give freely.',
      at: '01:05',
    },
    { id: 'invented-line', kind: 'not-said', reason: 'Unknown line.' },
  ],
};

type Answer = { status: number; body: unknown; retryAfter?: string };

function fakeFetch(answer: (url: string, body: string) => Answer) {
  const urls: string[] = [];
  const httpFetch: HttpFetch = async (url, init) => {
    urls.push(url);
    const { status, body, retryAfter } = answer(
      url,
      typeof init.body === 'string' ? init.body : '',
    );
    return {
      status,
      headers: { get: () => retryAfter ?? null },
      text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
    };
  };
  return { httpFetch, urls };
}

const gemini = (value: unknown) => ({
  status: 200,
  body: { candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] },
});
const groq = (value: unknown) => ({
  status: 200,
  body: { choices: [{ message: { content: JSON.stringify(value) } }] },
});

function answerNormally(url: string, body: string): Answer {
  if (url.includes('transcriptions')) return { status: 200, body: whisperReply };
  return gemini(body.includes('NOTE\\n') ? review : draft);
}

function createMemory() {
  const saved: { transcript: Transcript | null; draft: Note | null; teacher: string } = {
    transcript: null,
    draft: null,
    teacher: '',
  };
  const memory = (): PreparationMemory => ({
    transcript: saved.transcript,
    draft: saved.draft,
    saveTranscript: async (transcript) => void (saved.transcript = transcript),
    saveDraft: async (note, teacher) => void Object.assign(saved, { draft: note, teacher }),
  });
  return { saved, memory };
}

function run(httpFetch: HttpFetch, memory: PreparationMemory, stages: PreparationStage[] = []) {
  const waits: number[] = [];
  const client = createServiceClient({ groq: 'g', gemini: 'k' }, httpFetch, async (seconds) => {
    waits.push(seconds);
  });
  const result = prepareNote(
    client,
    () => audio,
    async () => bible,
    memory,
    ({ stage }) => stages.push(stage),
  );
  return { result, waits };
}

describe('prepareNote', () => {
  it('listens to the whole teaching, writes the note and runs all three checks', async () => {
    const { httpFetch, urls } = fakeFetch(answerNormally);
    const { saved, memory } = createMemory();
    const stages: PreparationStage[] = [];
    const note = await run(httpFetch, memory(), stages).result;

    expect(urls.filter((url) => url.includes('transcriptions'))).toHaveLength(12);
    expect(saved.transcript?.segments).toHaveLength(25);
    expect([...new Set(stages)]).toEqual(['listening', 'writing', 'scriptures', 'comparing']);
    expect(saved.teacher).toBe('Pastor Ada');

    const [first, second] = note.points[0].blocks;
    expect(first).toMatchObject({ reference: 'John 3:2', verse: 'two', atSeconds: 1 });
    expect(second.atSeconds).toBe(110 * 60 + 12);
    expect(note.lessons).toHaveLength(1);
    expect(note.flags.map(({ targetId, kind }) => [targetId, kind])).toEqual([
      ['point-1-2', 'scripture'],
      ['lesson-1', 'not-said'],
    ]);
    expect(note.flags[0].reason).toBe('John 3:60 does not exist. John 3 has 3 verses.');
    expect(note.isFullyChecked).toBe(true);
  });

  it('carries on from the clip where it stopped once the free limit resets', async () => {
    let calls = 0;
    const limited = fakeFetch((url, body) => {
      if (!url.includes('transcriptions')) return { status: 429, body: '', retryAfter: '900' };
      calls += 1;
      return calls > 5 ? { status: 429, body: '', retryAfter: '1800' } : answerNormally(url, body);
    });
    const { saved, memory } = createMemory();
    const failure = await run(limited.httpFetch, memory()).result.catch((error) => error);
    expect(failure).toBeInstanceOf(ServiceError);
    expect(failure).toMatchObject({ kind: 'limit', retryAfterSeconds: 900 });
    expect(saved.transcript?.clipsDone).toBe(5);

    const later = fakeFetch(answerNormally);
    await run(later.httpFetch, memory()).result;
    expect(later.urls.filter((url) => url.includes('transcriptions'))).toHaveLength(7);
  });

  it('waits out a short limit on the spot', async () => {
    let isFirst = true;
    const { httpFetch } = fakeFetch((url, body) => {
      if (isFirst) {
        isFirst = false;
        return { status: 429, body: '', retryAfter: '12' };
      }
      return answerNormally(url, body);
    });
    const { result, waits } = run(httpFetch, createMemory().memory());
    await result;
    expect(waits).toEqual([13]);
  });

  it('hands over to the backup writer when the main one is used up', async () => {
    const { httpFetch } = fakeFetch((url, body) => {
      if (url.includes('generateContent')) return { status: 429, body: '', retryAfter: '5000' };
      if (url.includes('transcriptions')) return answerNormally(url, body);
      return groq(body.includes('NOTE\\n') ? review : draft);
    });
    const note = await run(httpFetch, createMemory().memory()).result;
    expect(note.title).toBe('Love gives');
  });

  it('stops at once when offline and names a refused key', async () => {
    const offline: HttpFetch = async () => {
      throw new TypeError('Network request failed');
    };
    await expect(run(offline, createMemory().memory()).result).rejects.toMatchObject({
      kind: 'offline',
    });
    const refused = fakeFetch(() => ({ status: 401, body: 'invalid key' }));
    await expect(run(refused.httpFetch, createMemory().memory()).result).rejects.toMatchObject({
      kind: 'key',
    });
  });

  it('says so when there is no speech, and survives junk replies', async () => {
    const silent = fakeFetch(() => ({ status: 200, body: { segments: [] } }));
    await expect(run(silent.httpFetch, createMemory().memory()).result).rejects.toBeInstanceOf(
      NoSpeechError,
    );
    const junk = fakeFetch((url, body) =>
      url.includes('transcriptions') ? answerNormally(url, body) : gemini({ nonsense: true }),
    );
    await expect(run(junk.httpFetch, createMemory().memory()).result).rejects.toBeInstanceOf(
      ServiceError,
    );
  });
});

describe('joinPassages', () => {
  it('reunites a passage with what was taught from it', () => {
    expect(
      joinPassages([
        { text: 'Matthew 6:24-34' },
        { text: 'God feeds the birds.', at: '31:01' },
        { text: 'A plain explanation.' },
        { text: '', reference: 'John 3:16' },
        { text: 'He gave.', reference: 'John 3:17' },
      ]),
    ).toEqual([
      { text: 'God feeds the birds.', reference: 'Matthew 6:24-34' },
      { text: 'A plain explanation.' },
      { text: '', reference: 'John 3:16' },
      { text: 'He gave.', reference: 'John 3:17' },
    ]);
  });
});

describe('toBase64', () => {
  it.each([0, 1, 2, 3, 12287, 12288, 12289, 40000])('encodes %i bytes', (length) => {
    const bytes = Uint8Array.from({ length }, (_, index) => (index * 31) % 256);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });
});
