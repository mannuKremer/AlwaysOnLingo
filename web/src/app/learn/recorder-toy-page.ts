import { Component, DestroyRef, inject, signal } from '@angular/core';

/**
 * A learning page, in development only: records from the microphone and plays the recording back.
 * It shows each thing the browser does on the way. Nothing leaves the page.
 */
@Component({
  selector: 'app-recorder-toy-page',
  host: { class: 'block px-4 py-10' },
  templateUrl: './recorder-toy-page.html',
})
export class RecorderToyPage {
  protected readonly recorder = signal<MediaRecorder | null>(null);
  protected readonly log = signal<string[]>([]);
  /** An address of the recording inside this page, for <audio>. */
  protected readonly playbackUrl = signal<string | null>(null);

  constructor() {
    // Leaving the page must turn the microphone off too.
    inject(DestroyRef).onDestroy(() => {
      this.recorder()
        ?.stream.getTracks()
        .forEach((track) => track.stop());
      this.forgetPlayback();
    });
  }

  protected async start(): Promise<void> {
    this.forgetPlayback();
    this.log.set(['1. Asking for the microphone']);

    // 1. Permission. The promise waits for the user's answer, and rejects when it is no.
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      this.add(`Refused: ${(error as DOMException).name}`);
      return;
    }
    this.add(`2. A live stream from: ${stream.getAudioTracks()[0].label}`);

    // 2. The recorder turns the live stream into pieces of a file.
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];

    recorder.ondataavailable = ({ data }) => {
      chunks.push(data);
      this.add(`   chunk ${chunks.length}: ${data.size.toLocaleString()} bytes`);
    };

    // 3. After stop() comes one last chunk, and only then this event.
    recorder.onstop = () => {
      const recording = new Blob(chunks, { type: recorder.mimeType });
      this.add(`4. One file: ${recording.size.toLocaleString()} bytes of ${recording.type}`);

      // Stopping the recorder does not turn the microphone off. This does.
      stream.getTracks().forEach((track) => track.stop());
      this.add('5. The microphone is off');

      this.playbackUrl.set(URL.createObjectURL(recording));
      this.recorder.set(null);
    };

    // A chunk every second, to see them arrive. Without a number there is one chunk, at the end.
    recorder.start(1000);
    this.recorder.set(recorder);
    this.add(`3. Recording as ${recorder.mimeType || 'the default type'}`);
  }

  protected stop(): void {
    this.recorder()?.stop();
  }

  private add(line: string): void {
    this.log.update((lines) => [...lines, line]);
  }

  private forgetPlayback(): void {
    const url = this.playbackUrl();
    if (url) {
      URL.revokeObjectURL(url);
      this.playbackUrl.set(null);
    }
  }
}
