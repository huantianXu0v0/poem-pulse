import type {
  RecognitionErrorCode,
  SpeechRecognizer,
  SpeechRecognizerCallbacks,
} from './types';

/**
 * Minimal Web Speech API typings.
 * TypeScript 的 DOM 类型里不一定包含 SpeechRecognition，因此这里只声明用到的部分。
 */
interface BrowserSpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence?: number;
}

interface BrowserSpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): BrowserSpeechRecognitionAlternative;
  [index: number]: BrowserSpeechRecognitionAlternative;
}

interface BrowserSpeechRecognitionResultList {
  readonly length: number;
  item(index: number): BrowserSpeechRecognitionResult;
  [index: number]: BrowserSpeechRecognitionResult;
}

interface BrowserSpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: BrowserSpeechRecognitionResultList;
}

interface BrowserSpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message?: string;
}

interface BrowserSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((event: Event) => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  onend: ((event: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface BrowserSpeechRecognitionConstructor {
  new (): BrowserSpeechRecognition;
}

type WindowWithSpeechRecognition = Window & {
  SpeechRecognition?: BrowserSpeechRecognitionConstructor;
  webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
};

function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const speechWindow = window as WindowWithSpeechRecognition;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
}

function readTranscript(results: BrowserSpeechRecognitionResultList): {
  finalText: string;
  interimText: string;
} {
  let finalText = '';
  let interimText = '';

  for (let i = 0; i < results.length; i += 1) {
    const result = results[i];
    if (!result) continue;
    const transcript = result[0]?.transcript ?? '';
    if (result.isFinal) finalText += transcript;
    else interimText += transcript;
  }

  return { finalText, interimText };
}

function mapBrowserError(error: string): RecognitionErrorCode {
  switch (error) {
    case 'not-allowed':
      return 'permission-denied';
    case 'service-not-allowed':
      return 'service-unavailable';
    case 'audio-capture':
      return 'no-microphone';
    case 'network':
      return 'network';
    case 'language-not-supported':
      return 'unsupported-language';
    case 'aborted':
      return 'aborted';
    default:
      return 'unknown';
  }
}

/**
 * 使用浏览器自带的 Web Speech API（SpeechRecognition / webkitSpeechRecognition）。
 *
 * 注意：
 *   - Chrome / Edge 等浏览器通常会在云端完成识别，因此需要联网；
 *   - 必须是安全上下文（https 或 localhost），并允许麦克风权限；
 *   - 浏览器可能因为停顿结束一次识别会话，我们在用户没有点“停止”时自动续听，
 *     并保证多段结果累计成完整文本。
 */
export class BrowserSpeechRecognizer implements SpeechRecognizer {
  readonly provider = 'browser' as const;
  readonly label = '浏览器语音识别';

  private callbacks: SpeechRecognizerCallbacks | null = null;
  private recognition: BrowserSpeechRecognition | null = null;
  private shouldListen = false;
  private committedFinal = '';
  private sessionFinal = '';
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  isSupported(): boolean {
    return getSpeechRecognitionConstructor() !== null;
  }

  start(callbacks: SpeechRecognizerCallbacks): void {
    // 如果上一个会话还没有彻底结束，先静默清理，避免两个会话同时写入。
    this.dispose();

    this.callbacks = callbacks;
    this.committedFinal = '';
    this.sessionFinal = '';
    this.shouldListen = true;
    callbacks.onStatus('starting');

    if (!this.isSupported()) {
      this.fail('unsupported');
      return;
    }

    this.beginRecognition();
  }

  stop(): void {
    this.shouldListen = false;
    this.clearRestartTimer();

    const recognition = this.recognition;
    if (!recognition) {
      this.finish();
      return;
    }

    this.callbacks?.onStatus('stopping');
    try {
      recognition.stop();
    } catch {
      this.recognition = null;
      this.finish();
    }
  }

  dispose(): void {
    this.shouldListen = false;
    this.clearRestartTimer();

    const recognition = this.recognition;
    this.recognition = null;
    this.callbacks = null;

    if (recognition) {
      try {
        recognition.abort();
      } catch {
        // 浏览器已经结束或尚未真正启动时忽略异常。
      }
    }
  }

  private beginRecognition(): void {
    const Constructor = getSpeechRecognitionConstructor();
    if (!Constructor) {
      this.fail('unsupported');
      return;
    }

    const recognition = new Constructor();
    this.recognition = recognition;
    recognition.lang = 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      if (this.recognition !== recognition) return;
      this.callbacks?.onStatus('listening');
    };

    recognition.onresult = (event) => {
      if (this.recognition !== recognition) return;
      const { finalText, interimText } = readTranscript(event.results);
      this.sessionFinal = finalText;
      this.callbacks?.onTranscript({
        finalText: this.committedFinal + finalText,
        interimText,
      });
    };

    recognition.onerror = (event) => {
      if (this.recognition !== recognition) return;

      // 停顿或浏览器主动结束会话：交给 onend 处理，仍处于聆听状态时自动续听。
      if (event.error === 'no-speech' || event.error === 'aborted') return;

      this.fail(mapBrowserError(event.error));
    };

    recognition.onend = () => {
      if (this.recognition !== recognition) return;

      this.recognition = null;
      this.committedFinal += this.sessionFinal;
      this.sessionFinal = '';

      // 即使这一小段没有新内容，也发一次空临时结果，让界面清掉“识别中”的预览。
      this.callbacks?.onTranscript({
        finalText: this.committedFinal,
        interimText: '',
      });

      if (this.shouldListen) {
        this.scheduleRestart();
      } else {
        this.finish();
      }
    };

    try {
      recognition.start();
    } catch {
      this.recognition = null;
      this.fail('unknown');
    }
  }

  private scheduleRestart(): void {
    this.clearRestartTimer();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (this.shouldListen && this.callbacks) this.beginRecognition();
    }, 250);
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private fail(code: RecognitionErrorCode): void {
    if (!this.callbacks) return;

    const callbacks = this.callbacks;
    const recognition = this.recognition;
    this.callbacks = null;
    this.recognition = null;
    this.shouldListen = false;
    this.clearRestartTimer();

    if (recognition) {
      try {
        recognition.abort();
      } catch {
        // 忽略清理时的兼容性异常。
      }
    }

    callbacks.onError({ code });
    callbacks.onStatus('idle');
    callbacks.onEnd();
  }

  private finish(): void {
    if (!this.callbacks) return;

    const callbacks = this.callbacks;
    this.callbacks = null;
    this.recognition = null;
    this.shouldListen = false;
    this.clearRestartTimer();
    callbacks.onStatus('idle');
    callbacks.onEnd();
  }
}
