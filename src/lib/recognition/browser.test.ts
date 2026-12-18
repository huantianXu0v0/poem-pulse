import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BrowserSpeechRecognizer } from './browser';
import type {
  RecognitionErrorCode,
  RecognizerStatus,
  SpeechRecognizerCallbacks,
  TranscriptUpdate,
} from './types';

interface FakeResultEntry {
  text: string;
  isFinal: boolean;
}

class FakeSpeechRecognition {
  static instances: FakeSpeechRecognition[] = [];

  lang = '';
  continuous = false;
  interimResults = false;
  maxAlternatives = 0;

  onstart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;

  startCalls = 0;
  stopCalls = 0;
  abortCalls = 0;

  constructor() {
    FakeSpeechRecognition.instances.push(this);
  }

  start(): void {
    this.startCalls += 1;
  }

  stop(): void {
    this.stopCalls += 1;
  }

  abort(): void {
    this.abortCalls += 1;
  }

  emitStart(): void {
    this.onstart?.();
  }

  emitResult(entries: FakeResultEntry[]): void {
    const results = entries.map((entry) => ({
      isFinal: entry.isFinal,
      0: { transcript: entry.text },
      length: 1,
    }));
    this.onresult?.({ resultIndex: 0, results });
  }

  emitError(error: string): void {
    this.onerror?.({ error });
  }

  emitEnd(): void {
    this.onend?.();
  }
}

function installFakeSpeechRecognition(supported = true): void {
  vi.stubGlobal(
    'window',
    supported ? { SpeechRecognition: FakeSpeechRecognition } : {},
  );
}

function createHarness() {
  const statuses: RecognizerStatus[] = [];
  const transcripts: TranscriptUpdate[] = [];
  const errors: RecognitionErrorCode[] = [];
  let endCalls = 0;

  const callbacks: SpeechRecognizerCallbacks = {
    onStatus: (status) => statuses.push(status),
    onTranscript: (update) => transcripts.push(update),
    onError: ({ code }) => errors.push(code),
    onEnd: () => {
      endCalls += 1;
    },
  };

  return {
    callbacks,
    statuses,
    transcripts,
    errors,
    get endCalls() {
      return endCalls;
    },
  };
}

function latestInstance(): FakeSpeechRecognition {
  const instance = FakeSpeechRecognition.instances[FakeSpeechRecognition.instances.length - 1];
  if (!instance) throw new Error('no speech recognition instance was created');
  return instance;
}

function last<T>(items: T[]): T | undefined {
  return items[items.length - 1];
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSpeechRecognition.instances = [];
  installFakeSpeechRecognition();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('BrowserSpeechRecognizer', () => {
  it('配置普通话连续识别，并转发最终文本和临时文本', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();

    recognizer.start(harness.callbacks);
    const instance = latestInstance();

    expect(instance.lang).toBe('zh-CN');
    expect(instance.continuous).toBe(true);
    expect(instance.interimResults).toBe(true);
    expect(instance.maxAlternatives).toBe(1);

    instance.emitStart();
    instance.emitResult([{ text: '床前', isFinal: false }]);
    expect(last(harness.transcripts)).toEqual({ finalText: '', interimText: '床前' });

    instance.emitResult([
      { text: '床前明月光，', isFinal: true },
      { text: '疑是', isFinal: false },
    ]);
    expect(last(harness.transcripts)).toEqual({
      finalText: '床前明月光，',
      interimText: '疑是',
    });
    expect(harness.statuses).toEqual(['starting', 'listening']);
  });

  it('浏览器自动结束时会在稍后续听，并把多段结果累计起来', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();
    recognizer.start(harness.callbacks);
    const first = latestInstance();
    first.emitStart();
    first.emitResult([{ text: '床前明月光，', isFinal: true }]);

    first.emitEnd();
    expect(last(harness.transcripts)).toEqual({
      finalText: '床前明月光，',
      interimText: '',
    });
    expect(harness.endCalls).toBe(0);
    expect(FakeSpeechRecognition.instances).toHaveLength(1);

    vi.advanceTimersByTime(249);
    expect(FakeSpeechRecognition.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSpeechRecognition.instances).toHaveLength(2);

    const second = latestInstance();
    second.emitStart();
    second.emitResult([{ text: '疑是地上霜。', isFinal: true }]);
    expect(last(harness.transcripts)).toEqual({
      finalText: '床前明月光，疑是地上霜。',
      interimText: '',
    });
  });

  it('停止后不自动续听，并只触发一次结束', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();
    recognizer.start(harness.callbacks);
    const instance = latestInstance();
    instance.emitStart();
    instance.emitResult([{ text: '床前明月光，', isFinal: true }]);

    recognizer.stop();
    expect(instance.stopCalls).toBe(1);
    expect(last(harness.statuses)).toBe('stopping');

    instance.emitEnd();
    expect(last(harness.statuses)).toBe('idle');
    expect(harness.endCalls).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(FakeSpeechRecognition.instances).toHaveLength(1);
    expect(harness.endCalls).toBe(1);
  });

  it('把浏览器错误映射成统一的错误码', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();
    recognizer.start(harness.callbacks);
    const instance = latestInstance();
    instance.emitStart();

    instance.emitError('not-allowed');

    expect(harness.errors).toEqual(['permission-denied']);
    expect(last(harness.statuses)).toBe('idle');
    expect(harness.endCalls).toBe(1);
    expect(instance.abortCalls).toBe(1);

    vi.advanceTimersByTime(1000);
    expect(FakeSpeechRecognition.instances).toHaveLength(1);
  });

  it('没有检测到声音时不算失败，仍然会自动续听', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();
    recognizer.start(harness.callbacks);
    const instance = latestInstance();
    instance.emitStart();

    instance.emitError('no-speech');
    expect(harness.errors).toEqual([]);
    instance.emitEnd();

    vi.advanceTimersByTime(250);
    expect(FakeSpeechRecognition.instances).toHaveLength(2);
    expect(harness.endCalls).toBe(0);
  });

  it('浏览器不支持时返回 unsupported 并结束会话', () => {
    installFakeSpeechRecognition(false);
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();

    expect(recognizer.isSupported()).toBe(false);
    recognizer.start(harness.callbacks);

    expect(harness.errors).toEqual(['unsupported']);
    expect(last(harness.statuses)).toBe('idle');
    expect(harness.endCalls).toBe(1);
    expect(FakeSpeechRecognition.instances).toHaveLength(0);
  });

  it('dispose 会中止识别，之后不再触发回调', () => {
    const recognizer = new BrowserSpeechRecognizer();
    const harness = createHarness();
    recognizer.start(harness.callbacks);
    const instance = latestInstance();
    instance.emitStart();
    const statusCount = harness.statuses.length;

    recognizer.dispose();
    expect(instance.abortCalls).toBe(1);

    instance.emitResult([{ text: '床前明月光，', isFinal: true }]);
    instance.emitEnd();
    expect(harness.transcripts).toHaveLength(0);
    expect(harness.statuses).toHaveLength(statusCount);
    expect(harness.endCalls).toBe(0);
  });
});
