/** Models are tried in order; the next one takes over when one is busy or used up. */
export const SPEECH_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo'];
export const WRITING_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3-flash-preview'];
export const BACKUP_WRITING_MODEL = 'openai/gpt-oss-120b';

export const GROQ_URL = 'https://api.groq.com/openai/v1';
export const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta';

/** Most the backup model accepts in one free request, in characters of teaching. */
export const BACKUP_PART_CHARACTERS = 14000;

export const CLIP_SECONDS = 600;
export const CLIP_OVERLAP_SECONDS = 5;
export const MAX_CLIP_BYTES = 14 << 20;
