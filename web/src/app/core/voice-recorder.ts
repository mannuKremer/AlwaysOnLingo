import { Injectable } from '@angular/core';

/** What was said between two taps. */
export interface Recording {
  blob: Blob;
  seconds: number;
}

/** A recording that is still going on. */
export interface LiveRecording {
  stop(): void;
  /**
   * The recording, once it ended: by stop(), or because the microphone was taken away. Rejects only when
   * the signal given to start() was aborted.
   */
  finished: Promise<Recording>;
}

/** Why there is no recording: the user (or the browser) said no, or anything else. */
export class RecorderError extends Error {
  constructor(
    readonly problem: 'blocked' | 'failed',
    cause: unknown,
  ) {
    super(`The microphone could not be used: ${problem}`, { cause });
  }
}

/** The service takes all of these. The first one the browser supports is used. */
const AUDIO_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'];

/** Enough for speech: 2 minutes are about half a megabyte. */
const AUDIO_BITS_PER_SECOND = 32_000;

/**
 * Records from the microphone. Whatever happens (a stop, a failure, a page left while the browser still
 * asks for permission), it lets go of the microphone.
 */
@Injectable({ providedIn: 'root' })
export class VoiceRecorder {
  private readonly audioType = supportedAudioType();

  /** False in a browser that cannot record, and on a page that is not secure (http). */
  readonly supported = this.audioType !== undefined;

  /**
   * Asks for the microphone and starts. Aborting the signal, at any moment, throws the recording away.
   * Rejects with a RecorderError, or with the signal's reason when it was aborted.
   */
  async start(signal: AbortSignal): Promise<LiveRecording> {
    const stream = await askForMicrophone();
    try {
      // The user may have left while the browser was asking.
      signal.throwIfAborted();
      return record(stream, this.audioType, signal);
    } catch (error) {
      release(stream);
      throw signal.aborted ? error : new RecorderError('failed', error);
    }
  }
}

function supportedAudioType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) {
    return undefined;
  }
  return AUDIO_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
}

async function askForMicrophone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    // Any other name means that there is no microphone, or that another program holds it.
    const refused = error instanceof DOMException && error.name === 'NotAllowedError';
    throw new RecorderError(refused ? 'blocked' : 'failed', error);
  }
}

function record(
  stream: MediaStream,
  mimeType: string | undefined,
  signal: AbortSignal,
): LiveRecording {
  const recorder = new MediaRecorder(stream, {
    mimeType,
    audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
  });
  const chunks: Blob[] = [];
  const stop = () => {
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
  };

  recorder.start();
  const startedAt = performance.now();
  signal.addEventListener('abort', stop, { once: true });

  const finished = new Promise<Recording>((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => chunks.push(data);
    // The browser calls this also when the microphone was taken away, after the last chunk.
    recorder.onstop = () => {
      release(stream);
      signal.removeEventListener('abort', stop);
      if (signal.aborted) {
        reject(signal.reason);
      } else {
        resolve({
          blob: new Blob(chunks, { type: recorder.mimeType || mimeType }),
          seconds: (performance.now() - startedAt) / 1000,
        });
      }
    };
  });

  return { stop, finished };
}

/** Turns the microphone off. Stopping the recorder alone leaves it on. */
function release(stream: MediaStream): void {
  stream.getTracks().forEach((track) => track.stop());
}
