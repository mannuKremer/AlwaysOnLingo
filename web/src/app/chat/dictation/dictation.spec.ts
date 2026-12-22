import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { TranscriptionResponse } from '../../api/types';
import { PacksApi } from '../../core/packs-api';
import { LiveRecording, Recording, RecorderError, VoiceRecorder } from '../../core/voice-recorder';
import { Dictation, MAX_SECONDS } from './dictation';

const track = { target: 'it', helper: 'he' };
const sound = new Blob(['sound']);

/** A microphone the test holds: the user's answer to the permission, and the end of the recording. */
class FakeRecorder {
  readonly supported = true;
  signal!: AbortSignal;
  allow!: () => void;
  refuse!: (error: unknown) => void;
  end!: (recording: Recording) => void;
  readonly stop = vi.fn(() => this.end({ blob: sound, seconds: 3 }));

  start(signal: AbortSignal): Promise<LiveRecording> {
    this.signal = signal;
    const finished = new Promise<Recording>((resolve, reject) => {
      this.end = resolve;
      signal.addEventListener('abort', () => reject(signal.reason));
    });
    finished.catch(() => undefined);
    return new Promise((resolve, reject) => {
      this.allow = () => resolve({ stop: this.stop, finished });
      this.refuse = reject;
    });
  }
}

describe('Dictation', () => {
  let recorder: FakeRecorder;
  let answer: Subject<TranscriptionResponse>;
  let dictation: Dictation;
  const transcribe = vi.fn();
  const onText = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    recorder = new FakeRecorder();
    answer = new Subject();
    transcribe.mockReset().mockReturnValue(answer);
    onText.mockReset();
    TestBed.configureTestingModule({
      providers: [
        Dictation,
        { provide: VoiceRecorder, useValue: recorder },
        { provide: PacksApi, useValue: { transcribe } },
      ],
    });
    dictation = TestBed.inject(Dictation);
  });

  afterEach(() => vi.useRealTimers());

  /** Lets the promises that are ready continue. */
  const settle = () => vi.advanceTimersByTimeAsync(0);
  const tap = async () => {
    dictation.tap(track, onText);
    await settle();
  };
  const listening = async () => {
    await tap();
    recorder.allow();
    await settle();
  };
  const writing = async () => {
    await listening();
    await tap();
  };

  it('goes from a tap to the text', async () => {
    expect(dictation.state()).toEqual({ name: 'idle' });
    await tap();
    expect(dictation.state()).toEqual({ name: 'asking' });
    recorder.allow();
    await settle();
    expect(dictation.state()).toEqual({ name: 'listening', secondsLeft: MAX_SECONDS });
    await tap();
    expect(dictation.state()).toEqual({ name: 'writing' });

    answer.next({ text: 'ciao' });
    await settle();

    expect(dictation.state()).toEqual({ name: 'idle' });
    expect(onText).toHaveBeenCalledExactlyOnceWith('ciao');
  });

  it('sends the recording with the languages to expect', async () => {
    await writing();
    expect(transcribe).toHaveBeenCalledExactlyOnceWith(sound, {
      target: 'it',
      helper: 'he',
      locale: expect.any(String),
    });
  });

  it('counts down and ends by itself after two minutes', async () => {
    await listening();
    await vi.advanceTimersByTimeAsync((MAX_SECONDS - 10) * 1000);
    expect(dictation.state()).toEqual({ name: 'listening', secondsLeft: 10 });
    expect(recorder.stop).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(10_000);

    expect(recorder.stop).toHaveBeenCalledOnce();
    expect(dictation.state()).toEqual({ name: 'writing' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(dictation.state()).toEqual({ name: 'writing' });
  });

  it('writes what was said when the microphone is taken away', async () => {
    await listening();
    recorder.end({ blob: sound, seconds: 2 });
    await settle();
    expect(dictation.state()).toEqual({ name: 'writing' });
  });

  it.each(['blocked', 'failed'] as const)('says that the microphone is %s', async (problem) => {
    await tap();
    recorder.refuse(new RecorderError(problem, null));
    await settle();
    expect(dictation.state()).toEqual({ name: 'problem', problem });
  });

  it('does not send two taps by mistake', async () => {
    await listening();
    recorder.end({ blob: sound, seconds: 0.2 });
    await settle();
    expect(dictation.state()).toEqual({ name: 'problem', problem: 'nothing_heard' });
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('says that nothing was heard, and adds no text', async () => {
    await writing();
    answer.next({ text: '' });
    await settle();
    expect(dictation.state()).toEqual({ name: 'problem', problem: 'nothing_heard' });
    expect(onText).not.toHaveBeenCalled();
  });

  it('says when the quota renews', async () => {
    await writing();
    const headers = new HttpHeaders({ 'Retry-After': '3600' });
    answer.error(new HttpErrorResponse({ status: 429, headers }));
    await settle();
    expect(dictation.state()).toEqual({
      name: 'problem',
      problem: 'quota',
      resetsAt: expect.any(Date),
    });
  });

  it('fails when the service fails, and when it never answers', async () => {
    await writing();
    answer.error(new HttpErrorResponse({ status: 503 }));
    await settle();
    expect(dictation.state()).toEqual({ name: 'problem', problem: 'failed' });

    transcribe.mockReturnValue(new Subject());
    await writing();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(dictation.state()).toEqual({ name: 'problem', problem: 'failed' });
  });

  it('starts again after a problem', async () => {
    await tap();
    recorder.refuse(new RecorderError('blocked', null));
    await settle();
    await tap();
    expect(dictation.state()).toEqual({ name: 'asking' });
  });

  it('ignores a tap while asking and while writing', async () => {
    const start = vi.spyOn(recorder, 'start');
    await tap();
    await tap();
    expect(start).toHaveBeenCalledOnce();
    recorder.allow();
    await settle();
    await tap();
    await tap();
    expect(dictation.state()).toEqual({ name: 'writing' });
    expect(start).toHaveBeenCalledOnce();
  });

  it('drops the recording when the user leaves', async () => {
    await listening();
    dictation.drop();
    await settle();
    expect(recorder.signal.aborted).toBe(true);
    expect(dictation.state()).toEqual({ name: 'idle' });
    expect(transcribe).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5000);
    expect(dictation.state()).toEqual({ name: 'idle' });
  });

  it('cancels the request when the user leaves while it writes', async () => {
    await writing();
    expect(answer.observed).toBe(true);
    dictation.drop();
    await settle();
    expect(answer.observed).toBe(false);
    expect(dictation.state()).toEqual({ name: 'idle' });
    expect(onText).not.toHaveBeenCalled();
  });

  it('ends with the component that shows it', async () => {
    await listening();
    TestBed.resetTestingModule();
    expect(recorder.signal.aborted).toBe(true);
  });

  it('keeps an old dictation away from a new one', async () => {
    await tap();
    const refuseOld = recorder.refuse;
    dictation.drop();
    await tap();
    refuseOld(new RecorderError('blocked', null));
    await settle();
    expect(dictation.state()).toEqual({ name: 'asking' });
  });
});
