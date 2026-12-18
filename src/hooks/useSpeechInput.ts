import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  RecognitionErrorCode,
  RecognizerStatus,
  SpeechRecognizer,
  TranscriptUpdate,
} from '../lib/recognition';

const ERROR_MESSAGES: Record<RecognitionErrorCode, string> = {
  unsupported: '当前设备不支持语音识别，请改用「文字核对」。',
  'permission-denied':
    '没有获得麦克风权限。请在浏览器的站点设置里允许麦克风访问后再试。',
  'service-unavailable': '语音识别服务暂时不可用，请稍后重试，或直接打字。',
  'no-microphone': '没有检测到可用的麦克风，请检查设备后再试。',
  network: '语音识别服务连接失败，请检查网络后重试，也可以直接打字。',
  'unsupported-language': '当前识别服务不支持普通话，请改用「文字核对」。',
  aborted: '语音识别被中断了，请再试一次。',
  unknown: '语音识别出了点问题，请稍后再试，或者直接打字。',
};

interface UseSpeechInputOptions {
  /** 输入框当前内容，口述结果会接在它后面。 */
  value: string;
  onChange: (value: string) => void;
  recognizer: SpeechRecognizer;
}

export interface SpeechInputController {
  supported: boolean;
  status: RecognizerStatus;
  active: boolean;
  interimText: string;
  error: string | null;
  providerLabel: string;
  start: () => void;
  stop: () => void;
  dismissError: () => void;
}

/**
 * 把识别器接入 React 输入状态。
 *
 * `SpeechRecognizer` 实例必须保持稳定（调用方用 useMemo 或模块级对象持有），
 * 否则每次渲染都会触发清理并中断正在进行的口述。
 */
export function useSpeechInput({
  value,
  onChange,
  recognizer,
}: UseSpeechInputOptions): SpeechInputController {
  const [status, setStatus] = useState<RecognizerStatus>('idle');
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const baseTextRef = useRef('');
  const onChangeRef = useRef(onChange);
  const activeRef = useRef(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    return () => {
      activeRef.current = false;
      recognizer.dispose();
    };
  }, [recognizer]);

  const supported = recognizer.isSupported();

  const handleTranscript = useCallback((update: TranscriptUpdate) => {
    onChangeRef.current(baseTextRef.current + update.finalText);
    setInterimText(update.interimText);
  }, []);

  const start = useCallback(() => {
    if (activeRef.current || !supported) return;

    activeRef.current = true;
    baseTextRef.current = value;
    setError(null);
    setInterimText('');
    setStatus('starting');

    try {
      recognizer.start({
        onTranscript: handleTranscript,
        onStatus: (nextStatus) => {
          setStatus(nextStatus);
          activeRef.current = nextStatus !== 'idle';
        },
        onError: (recognitionError) => {
          setError(
            recognitionError.message ??
              ERROR_MESSAGES[recognitionError.code] ??
              ERROR_MESSAGES.unknown,
          );
        },
        onEnd: () => {
          activeRef.current = false;
          setStatus('idle');
          setInterimText('');
        },
      });
    } catch {
      activeRef.current = false;
      setStatus('idle');
      setError(ERROR_MESSAGES.unknown);
    }
  }, [handleTranscript, recognizer, supported, value]);

  const stop = useCallback(() => {
    if (!activeRef.current) return;
    recognizer.stop();
  }, [recognizer]);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  return {
    supported,
    status,
    active: status !== 'idle',
    interimText,
    error,
    providerLabel: recognizer.label,
    start,
    stop,
    dismissError,
  };
}
