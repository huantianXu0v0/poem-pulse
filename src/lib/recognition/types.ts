/**
 * 语音识别适配层。
 *
 * 页面只依赖这里的约定，不直接依赖 Web Speech API 或腾讯云 SDK。
 * 现在由浏览器语音识别实现；后续接入腾讯云实时语音识别时，
 * 只需要提供新的 SpeechRecognizer 实现并在工厂中切换。
 */

export type RecognizerStatus = 'idle' | 'starting' | 'listening' | 'stopping';

export type RecognitionProvider = 'browser' | 'tencent';

export type RecognitionErrorCode =
  | 'unsupported'
  | 'permission-denied'
  | 'service-unavailable'
  | 'no-microphone'
  | 'network'
  | 'unsupported-language'
  | 'aborted'
  | 'unknown';

export interface TranscriptUpdate {
  /**
   * 本次口述会话开始以来，已经确认的全部文本（不包含开始口述前输入框里的内容）。
   * 同一会话中可能多次回调，每次都是累计后的最新结果。
   */
  finalText: string;
  /** 当前还没确认的临时识别文本，只用于展示，不写进输入框。 */
  interimText: string;
}

export interface SpeechRecognizerCallbacks {
  onTranscript: (update: TranscriptUpdate) => void;
  onStatus: (status: RecognizerStatus) => void;
  /**
   * code 用于统一处理；provider 可以额外给出面向用户的 message，
   * 例如云服务返回的“未开通服务”“签名过期”等具体原因。
   */
  onError: (error: { code: RecognitionErrorCode; message?: string }) => void;
  /** 会话结束时调用一次；用户主动停止或发生错误后都会调用。 */
  onEnd: () => void;
}

export interface SpeechRecognizer {
  readonly provider: RecognitionProvider;
  /** 用于界面展示，例如“浏览器语音识别”。 */
  readonly label: string;
  isSupported(): boolean;
  start(callbacks: SpeechRecognizerCallbacks): void;
  stop(): void;
  /** 离开页面时释放麦克风和相关资源，不再触发任何回调。 */
  dispose(): void;
}
