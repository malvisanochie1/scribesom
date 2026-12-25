import { z } from 'zod';
import {
  CLIP_OVERLAP_SECONDS,
  CLIP_SECONDS,
  MAX_CLIP_BYTES,
  SPEECH_MODELS,
  WRITING_MODELS,
} from '@/config/services';
import type { AudioClip, SplittableAudio } from '../audio/audio.types';
import type { Transcript, TranscriptSegment } from './note.types';
import type { ServiceClient } from './service-client';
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

export function parseClock(clock: string): number {
  return clock
    .split(':')
    .map(Number)
    .reduce((total, part) => total * 60 + (Number.isFinite(part) ? part : 0), 0);
}

function readWhisper(reply: unknown, clip: AudioClip): TranscriptSegment[] {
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

async function transcribeClip(
  client: ServiceClient,
  clip: AudioClip,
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

function chooseClipSeconds(audio: SplittableAudio): number {
  if (audio.durationSeconds <= 0) return CLIP_SECONDS;
  const sample = audio.clip(0, 10);
  if (sample.durationSeconds <= 0) return CLIP_SECONDS;
  const bytesPerSecond = sample.bytes.length / sample.durationSeconds;
  return Math.max(30, Math.min(CLIP_SECONDS, Math.floor(MAX_CLIP_BYTES / bytesPerSecond) - 10));
}

/**
 * Turns the whole teaching into timed text, clip by clip. Clips overlap a little
 * so no word is lost at a join, and each finished clip is saved so an interrupted
 * run carries on where it stopped.
 */
export async function transcribe(
  client: ServiceClient,
  audio: SplittableAudio,
  earlier: Transcript | null,
  onClip: (transcript: Transcript) => Promise<void>,
): Promise<Transcript> {
  const clipSeconds = chooseClipSeconds(audio);
  const clipsTotal = Math.max(1, Math.ceil((audio.durationSeconds - 1) / clipSeconds));
  let transcript: Transcript =
    earlier && earlier.clipsTotal === clipsTotal
      ? earlier
      : { clipsDone: 0, clipsTotal, segments: [] };

  for (let index = transcript.clipsDone; index < clipsTotal; index += 1) {
    const start = index * clipSeconds;
    const isLast = index === clipsTotal - 1;
    const segments = await transcribeClip(
      client,
      audio.clip(start, clipSeconds + (isLast ? 1 : CLIP_OVERLAP_SECONDS)),
    );
    const own = isLast
      ? segments
      : segments.filter(({ startSeconds }) => startSeconds < start + clipSeconds);
    const previous = transcript.segments.at(-1);
    const fresh = own.filter(
      ({ startSeconds, text }) =>
        !(previous && startSeconds < start + 5 && previous.text.endsWith(text)),
    );
    transcript = {
      clipsDone: index + 1,
      clipsTotal,
      segments: [...transcript.segments, ...fresh],
    };
    await onClip(transcript);
  }
  return transcript;
}

export function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${String(minutes).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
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
