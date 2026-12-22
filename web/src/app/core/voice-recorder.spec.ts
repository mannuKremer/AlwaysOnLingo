import { TestBed } from '@angular/core/testing';
import { RecorderError, VoiceRecorder } from './voice-recorder';

/** The browser's recorder, driven by the test. */
class FakeMediaRecorder {
  static supported = ['audio/webm;codecs=opus', 'audio/mp4'];
  static last: FakeMediaRecorder;
  static isTypeSupported = (type: string) => FakeMediaRecorder.supported.includes(type);

  state = 'inactive';
  readonly mimeType: string;
  ondataavailable?: (event: { data: Blob }) => void;
  onstop?: () => void;

  constructor(
    readonly stream: MediaStream,
    options: MediaRecorderOptions,
  ) {
    this.mimeType = options.mimeType ?? '';
    FakeMediaRecorder.last = this;
  }

  start(): void {
    this.state = 'recording';
  }

  /** Like the browser: one last chunk, and only then the stop event, both later. */
  stop(): void {
    this.state = 'inactive';
    queueMicrotask(() => {
      this.ondataavailable?.({ data: new Blob(['sound']) });
      this.onstop?.();
    });
  }
}

describe('VoiceRecorder', () => {
  const track = { stop: vi.fn() };
  const getUserMedia = vi.fn();

  beforeEach(() => {
    track.stop.mockReset();
    getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [track] });
    FakeMediaRecorder.supported = ['audio/webm;codecs=opus', 'audio/mp4'];
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  });

  afterEach(() => vi.unstubAllGlobals());

  const start = (signal = new AbortController().signal) =>
    TestBed.inject(VoiceRecorder).start(signal);

  it('gives the recording after a stop, and turns the microphone off', async () => {
    const live = await start();
    expect(track.stop).not.toHaveBeenCalled();

    live.stop();
    const recording = await live.finished;

    expect(recording.blob.type).toBe('audio/webm;codecs=opus');
    expect(recording.blob.size).toBe('sound'.length);
    expect(recording.seconds).toBeGreaterThanOrEqual(0);
    expect(track.stop).toHaveBeenCalled();
  });

  it('may be stopped twice', async () => {
    const live = await start();
    live.stop();
    live.stop();
    await expect(live.finished).resolves.toBeDefined();
  });

  it('keeps what was said when the microphone is taken away', async () => {
    const live = await start();
    // The browser stops the recorder by itself.
    FakeMediaRecorder.last.stop();

    expect((await live.finished).blob.size).toBeGreaterThan(0);
    expect(track.stop).toHaveBeenCalled();
  });

  it('throws the recording away when it is aborted', async () => {
    const leaving = new AbortController();
    const live = await start(leaving.signal);

    leaving.abort();

    await expect(live.finished).rejects.toHaveProperty('name', 'AbortError');
    expect(track.stop).toHaveBeenCalled();
  });

  it('turns the microphone off when the page was left before the user answered', async () => {
    const leaving = new AbortController();
    const starting = start(leaving.signal);
    leaving.abort();

    await expect(starting).rejects.toHaveProperty('name', 'AbortError');
    expect(track.stop).toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'blocked'],
    ['NotFoundError', 'failed'],
    ['NotReadableError', 'failed'],
  ])('names %s as %s', async (name, problem) => {
    getUserMedia.mockRejectedValue(new DOMException('no', name));
    const error = await start().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(RecorderError);
    expect(error).toHaveProperty('problem', problem);
  });

  it('turns the microphone off when the recorder does not start', async () => {
    vi.spyOn(FakeMediaRecorder.prototype, 'start').mockImplementationOnce(() => {
      throw new DOMException('no', 'NotSupportedError');
    });
    await expect(start()).rejects.toHaveProperty('problem', 'failed');
    expect(track.stop).toHaveBeenCalled();
  });

  it('takes the first type of audio the browser supports', async () => {
    FakeMediaRecorder.supported = ['audio/mp4'];
    await start();
    expect(FakeMediaRecorder.last.mimeType).toBe('audio/mp4');
  });

  it('says when the browser cannot record', () => {
    vi.stubGlobal('navigator', {});
    expect(TestBed.inject(VoiceRecorder).supported).toBe(false);
  });

  it('says when the browser supports none of the types', () => {
    FakeMediaRecorder.supported = [];
    expect(TestBed.inject(VoiceRecorder).supported).toBe(false);
  });
});
