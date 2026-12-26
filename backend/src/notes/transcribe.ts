import { z } from 'zod';
import { formatClock, parseClock } from '@shared/notes/clock';
import type { TranscriptSegment } from '@shared/notes/note.types';
import { SPEECH_MODELS, WRITING_MODELS } from './models';
import type { AudioPart, ServiceClient } from './service-client';
import { tryInOrder } from './try-in-order';

/** Church words that speech recognition otherwise mishears. */
const VOCABULARY =
  'A Bible teaching in a Nigerian church, in English and Pidgin with some Igbo and Yoruba. ' +
  'Agape, logos, rhema, zoe, ekklesia, shalom, Jehovah Jireh, Yahweh, Elohim, El Shaddai, ' +
  'Yeshua, hallelujah, Chineke, Olorun, Corinthians, Thessalonians, Habakkuk, Ecclesiastes, ' +
  'Philippians, righteousness, sanctification, propitiation, chapter, verse.';

const whisperReply = z.object({
  text: z.string().optional(),
  segments: z
    .array(
      z.object({
        start: z.number(),
        end: z.number(),
        text: z.string(),
        avg_logprob: z.number().optional(),
        compression_ratio: z.number().optional(),
        no_speech_prob: z.number().optional(),
      }),
    )
    .optional(),
});

const listenedReply = z.object({
  segments: z.array(
    z.object({ start: z.string(), text: z.string(), unclear: z.boolean().optional() }),
  ),
});

const LISTEN_SCHEMA = {
  type: 'OBJECT',
  required: ['segments'],
  properties: {
    segments: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        required: ['start', 'text', 'unclear'],
        properties: {
          start: { type: 'STRING' },
          text: { type: 'STRING' },
          unclear: { type: 'BOOLEAN' },
        },
      },
    },
  },
};

const LISTEN_INSTRUCTIONS = `You write down exactly what is said in a church teaching.
${VOCABULARY}
Write every sentence in the order it is spoken. Translate Pidgin, Igbo and Yoruba into plain English; keep Greek and Hebrew words as they are.
Start a new segment about every 20 to 40 seconds. "start" is the time in the audio as MM:SS.
Set "unclear" to true where you cannot hear the words well. Never invent words. Leave out singing, music and noise.`;

function readWhisper(reply: unknown, clip: AudioPart): TranscriptSegment[] {
  const { segments, text } = whisperReply.parse(reply);
  if (!segments) {
    return text?.trim()
      ? [{ startSeconds: clip.startSeconds, text: text.trim(), isUnclear: false }]
      : [];
  }
  return segments
    .filter(
      ({ no_speech_prob = 0, avg_logprob = 0 }) => !(no_speech_prob > 0.6 && avg_logprob < -0.8),
    )
    .map(({ start, text: words, avg_logprob = 0, compression_ratio = 1 }) => ({
      startSeconds: clip.startSeconds + start,
      text: words.trim(),
      isUnclear: avg_logprob < -0.9 || compression_ratio > 2.4,
    }))
    .filter(({ text: words }) => words.length > 0);
}

/** Turns one part of a teaching into timed text, with a backup for each service. */
export async function transcribeClip(
  client: ServiceClient,
  clip: AudioPart,
): Promise<TranscriptSegment[]> {
  const bySpeechModel = SPEECH_MODELS.map(
    (model) => async () => readWhisper(await client.transcribe(model, clip, VOCABULARY), clip),
  );
  const byListening = WRITING_MODELS.map((model) => async () => {
    const reply = await client.generate(model, {
      instructions: LISTEN_INSTRUCTIONS,
      content: 'Write down this part of the teaching.',
      schema: LISTEN_SCHEMA,
      effort: 'low',
      audio: clip,
    });
    return listenedReply.parse(reply).segments.map(({ start, text, unclear }) => ({
      startSeconds: clip.startSeconds + parseClock(start),
      text: text.trim(),
      isUnclear: unclear ?? false,
    }));
  });
  return tryInOrder([...bySpeechModel, ...byListening]);
}

/** Lays the transcript out as timed paragraphs of roughly half a minute. */
export function formatTranscript(segments: readonly TranscriptSegment[]): string {
  const lines: string[] = [];
  let lineStart = -Infinity;
  for (const { startSeconds, text, isUnclear } of segments) {
    const words = isUnclear ? `[unclear: ${text}]` : text;
    if (startSeconds - lineStart > 30) {
      lines.push(`[${formatClock(startSeconds)}] ${words}`);
      lineStart = startSeconds;
    } else {
      lines[lines.length - 1] += ` ${words}`;
    }
  }
  return lines.join('\n');
}

/**
 * Joins the text of a new part to the earlier ones. A part owns the words that
 * start before the next part does, so the overlap is never written twice.
 */
export function joinSegments(
  earlier: readonly TranscriptSegment[],
  part: readonly TranscriptSegment[],
  partStart: number,
  nextPartStart: number | undefined,
): TranscriptSegment[] {
  const previous = earlier.at(-1);
  const fresh = part.filter(
    ({ startSeconds, text }) =>
      startSeconds < (nextPartStart ?? Infinity) &&
      !(previous && startSeconds < partStart + 5 && previous.text.endsWith(text)),
  );
  return [...earlier, ...fresh];
}
