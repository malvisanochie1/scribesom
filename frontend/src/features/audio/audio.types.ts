export interface AudioClip {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
  fileName: string;
  startSeconds: number;
  durationSeconds: number;
}

/** Audio that can be cut into standalone clips without re-encoding it. */
export interface SplittableAudio {
  readonly durationSeconds: number;
  clip(startSeconds: number, durationSeconds: number): AudioClip;
}

export class UnsupportedAudioError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedAudioError';
  }
}
