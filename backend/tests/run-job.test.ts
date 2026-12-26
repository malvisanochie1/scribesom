import type { Note } from '@shared/notes/note.types';
import { readBible } from '@shared/scripture/bible';
import type { Clip } from '@shared/teachings/teaching-row';
import { describe, expect, it } from 'vitest';
import { runJob, type Answer, type Job, type JobStore } from '../src/notes/run-job';
import { createServiceClient, toBase64, type HttpFetch } from '../src/notes/service-client';
import { joinPassages } from '../src/notes/write-note';

const bible = readBible('@43 3\none\ntwo\nthree');
const clips: Clip[] = Array.from({ length: 12 }, (_, index) => ({
  name: `clip-${String(index).padStart(3, '0')}.m4a`,
  mimeType: 'audio/mp4',
  startSeconds: index * 600,
  durationSeconds: 605,
}));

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

const geminiAnswer = (value: unknown): Answer => ({
  status_code: 200,
  content: JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }],
  }),
  timed_out: false,
  error_message: null,
});
const refusal = (status: number, content = ''): Answer => ({
  status_code: status,
  content,
  timed_out: false,
  error_message: null,
});

interface Options {
  answer?: (body: string, count: number) => Answer | null;
  groq?: (
    url: string,
    body: string,
    count: number,
  ) => { status: number; body: unknown; retryAfter?: string };
  hasAudio?: boolean;
}

/** A pretend server that keeps calling the worker the way the database does. */
function createServer({ answer, groq, hasAudio = true }: Options = {}) {
  let clock = Date.parse('2026-12-26T06:00:00Z');
  let job: Job = {
    teaching_id: 'teaching-1',
    stage: 'listening',
    transcript: null,
    draft: null,
    condensed: null,
    option: 0,
    failures: [],
    rounds: 0,
    request_id: null,
    request_started_at: null,
  };
  let teaching: Record<string, unknown> = { status: 'preparing' };
  let finished: Record<string, unknown> | null = null;
  let nextRunAt = clock;
  const requests: string[] = [];
  const heard: string[] = [];
  let groqCalls = 0;

  const store: JobStore = {
    async readClip(_id, { name, mimeType, startSeconds }) {
      heard.push(name);
      return hasAudio
        ? { bytes: new Uint8Array(100), mimeType, fileName: name, startSeconds }
        : null;
    },
    async saveJob(_id, { next_run_at: next, ...changes }) {
      job = JSON.parse(JSON.stringify({ ...job, ...changes }));
      if (next) nextRunAt = Date.parse(next);
    },
    async saveTeaching(_id, changes) {
      teaching = { ...teaching, ...changes };
    },
    async finish(_id, changes) {
      finished = changes;
    },
    async startRequest({ body }) {
      requests.push(JSON.stringify(body));
      return requests.length;
    },
    async readAnswer(id) {
      const body = requests[id - 1];
      if (answer) return answer(body, id);
      return geminiAnswer(body.includes('NOTE\\n') ? review : draft);
    },
    async reportProblem() {},
  };
  const httpFetch: HttpFetch = async (url, init) => {
    groqCalls += 1;
    clock += 4000;
    const body = typeof init.body === 'string' ? init.body : '';
    const reply = groq?.(url, body, groqCalls) ?? { status: 200, body: whisperReply };
    return {
      status: reply.status,
      headers: { get: () => ('retryAfter' in reply ? (reply.retryAfter ?? null) : null) },
      text: async () => JSON.stringify(reply.body),
    };
  };

  return {
    heard,
    requests,
    get job() {
      return job;
    },
    get teaching() {
      return teaching;
    },
    get finished() {
      return finished as { status: string; failure?: string; note?: Note; title?: string } | null;
    },
    get waitSeconds() {
      return (nextRunAt - clock) / 1000;
    },
    async run(maxRuns = 50) {
      let runs = 0;
      while (!finished && runs < maxRuns) {
        clock = Math.max(clock, nextRunAt);
        runs += 1;
        await runJob(
          job,
          { id: 'teaching-1', title: '', teacher: '', clips },
          {
            store,
            client: createServiceClient({ groq: 'g', gemini: 'k' }, httpFetch, async () => {}),
            geminiKey: 'k',
            bible: async () => bible,
            now: () => clock,
            deadline: clock + 60_000,
          },
        );
      }
      return runs;
    },
  };
}

describe('runJob', () => {
  it('hears every part once and writes a checked note', async () => {
    const server = createServer();
    await server.run();
    expect(server.heard).toEqual(clips.map(({ name }) => name));
    expect(server.job.transcript?.segments).toHaveLength(25);
    expect(server.teaching.teacher).toBe('Pastor Ada');

    const { status, title, note } = server.finished!;
    expect([status, title]).toEqual(['ready', 'Love gives']);
    expect(note!.points[0].blocks[0]).toMatchObject({ reference: 'John 3:2', verse: 'two' });
    expect(note!.points[0].blocks[1].atSeconds).toBe(110 * 60 + 12);
    expect(note!.flags.map(({ targetId, kind }) => [targetId, kind])).toEqual([
      ['point-1-2', 'scripture'],
      ['lesson-1', 'not-said'],
    ]);
    expect(note!.isFullyChecked).toBe(true);
  });

  it('waits for a slow answer without asking twice, then moves to the next writer', async () => {
    const server = createServer({
      answer: (body, id) =>
        id === 1 ? null : geminiAnswer(body.includes('NOTE\\n') ? review : draft),
    });
    const runs = await server.run(100);
    expect(server.finished?.status).toBe('ready');
    expect(server.requests).toHaveLength(3);
    expect(runs).toBeGreaterThan(25);
  });

  it('rests until the free limit resets, keeping what it heard', async () => {
    const server = createServer({
      groq: (_url, _body, count) =>
        count > 5
          ? { status: 429, body: {}, retryAfter: '1800' }
          : { status: 200, body: whisperReply },
    });
    await server.run(1);
    expect(server.job.transcript?.clipsDone).toBe(5);
    expect(server.teaching.wait_reason).toBe('limit');
    expect(server.waitSeconds).toBeGreaterThan(1700);
  });

  it('uses the backup writer when the main one is overloaded', async () => {
    const server = createServer({
      answer: () => refusal(503),
      groq: (url, body) =>
        url.includes('transcriptions')
          ? { status: 200, body: whisperReply }
          : {
              status: 200,
              body: {
                choices: [
                  {
                    message: { content: JSON.stringify(body.includes('NOTE\\n') ? review : draft) },
                  },
                ],
              },
            },
    });
    await server.run();
    expect(server.finished?.status).toBe('ready');
  });

  it('keeps trying when everything is down, and gives up in the end', async () => {
    const server = createServer({
      answer: () => refusal(503),
      groq: (url) =>
        url.includes('transcriptions')
          ? { status: 200, body: whisperReply }
          : { status: 503, body: {} },
    });
    await server.run(10);
    expect(server.finished).toBeNull();
    expect(server.job.rounds).toBeGreaterThan(0);
    await server.run(1000);
    expect(server.finished).toMatchObject({ status: 'failed', failure: 'unknown' });
  });

  it('survives junk answers', async () => {
    const server = createServer({
      answer: (body, id) =>
        id === 1
          ? geminiAnswer({ nonsense: true })
          : id === 2
            ? { ...refusal(200), content: 'not json' }
            : geminiAnswer(body.includes('NOTE\\n') ? review : draft),
    });
    await server.run();
    expect(server.finished?.status).toBe('ready');
  });

  it('says so when nothing was said or a part is missing', async () => {
    const silent = createServer({ groq: () => ({ status: 200, body: { segments: [] } }) });
    await silent.run();
    expect(silent.finished).toMatchObject({ status: 'failed', failure: 'no-speech' });
    const missing = createServer({ hasAudio: false });
    await missing.run();
    expect(missing.finished).toMatchObject({ status: 'failed', failure: 'missing-audio' });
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
