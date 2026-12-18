import { BrowserSpeechRecognizer } from './browser';
import type { SpeechRecognizer } from './types';

export type {
  RecognitionErrorCode,
  RecognitionProvider,
  RecognizerStatus,
  SpeechRecognizer,
  SpeechRecognizerCallbacks,
  TranscriptUpdate,
} from './types';
export { BrowserSpeechRecognizer } from './browser';

/**
 * 语音识别工厂。
 *
 * 目前使用浏览器 Web Speech API。后续接入腾讯云实时语音识别时，
 * 可以在这里根据配置切换成 TencentSpeechRecognizer，
 * 页面和口述输入 Hook 都不需要改动。
 */
export function createRecitationRecognizer(): SpeechRecognizer {
  return new BrowserSpeechRecognizer();
}
