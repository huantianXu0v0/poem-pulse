import {
  AudioLines,
  Check,
  CircleAlert,
  Keyboard,
  Lightbulb,
  LoaderCircle,
  Mic,
  MicOff,
  Pause,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SsecpLineErrorPulse } from '../hooks/useSsecpRecitation';
import type { SsecpLiveCharState } from '../lib/ssecp/live';
import type { RecognizerStatus } from '../lib/recognition';
import { normalizeHan } from '../lib/text';
import type { Poem } from '../types';
import { Waveform } from './Waveform';

interface VoiceStageProps {
  poem: Poem;
  /** 当前句的下标；等于诗句数量表示整首诗已经背完。 */
  targetIndex: number;
  complete: boolean;
  /** 当前句的逐字状态；空数组表示还没开始/刚重置，页面显示空字框。 */
  liveChars: SsecpLiveCharState[];
  /** 最近一次错误反馈，用于字框的短促抖动/标红。 */
  errorPulse: SsecpLineErrorPulse | null;
  /** 6 秒无声音时，显示在页面内的温柔文案。 */
  silenceNudge: boolean;
  /** 10 秒没声音后自动暂停了本段收音。 */
  silencePaused: boolean;
  micLevel: number;
  hasInput: boolean;
  status: RecognizerStatus;
  error: string | null;
  supported: boolean;
  onStart: () => void;
  onPause: () => void;
  onComplete: () => void;
  onOpenHint: () => void;
  onOpenTextCheck: () => void;
  onDismissError: () => void;
  onSkip: () => void;
  /** 紧挨“给我提示”按钮的小提示选择框。 */
  hintSelector?: ReactNode;
  /** 选择提示后，显示在原来“不着急，想好了再继续”那一行的内容。 */
  centerContent?: ReactNode;
}

function primaryButtonState({
  status,
  complete,
  supported,
  error,
  hasInput,
  onStart,
  onPause,
  onComplete,
}: Pick<
  VoiceStageProps,
  | 'status'
  | 'complete'
  | 'supported'
  | 'error'
  | 'hasInput'
  | 'onStart'
  | 'onPause'
  | 'onComplete'
>): {
  label: string;
  ariaLabel: string;
  action?: () => void;
  disabled: boolean;
  icon: ReactNode;
  state: string;
} {
  if (status === 'starting') {
    return {
      label: '准备中',
      ariaLabel: '正在准备口述',
      disabled: true,
      icon: <LoaderCircle size={29} className="icon-spin" aria-hidden="true" />,
      state: 'starting',
    };
  }

  if (status === 'stopping') {
    return {
      label: '处理中',
      ariaLabel: '正在停止口述',
      disabled: true,
      icon: <LoaderCircle size={29} className="icon-spin" aria-hidden="true" />,
      state: 'stopping',
    };
  }

  if (status === 'listening') {
    return {
      label: '暂停',
      ariaLabel: '暂停口述',
      action: onPause,
      disabled: false,
      icon: <Pause size={30} fill="currentColor" strokeWidth={0} aria-hidden="true" />,
      state: 'listening',
    };
  }

  if (complete) {
    return {
      label: '完成',
      ariaLabel: '完成并检查',
      action: onComplete,
      disabled: false,
      icon: <Check size={31} strokeWidth={2} aria-hidden="true" />,
      state: 'complete',
    };
  }

  if (!supported) {
    return {
      label: '无法口述',
      ariaLabel: '当前设备不支持口述',
      disabled: true,
      icon: <MicOff size={28} aria-hidden="true" />,
      state: 'unsupported',
    };
  }

  if (error) {
    return {
      label: '重试',
      ariaLabel: '重试口述',
      action: onStart,
      disabled: false,
      icon: <RotateCcw size={27} aria-hidden="true" />,
      state: 'retry',
    };
  }

  if (hasInput) {
    return {
      label: '继续',
      ariaLabel: '继续口述',
      action: onStart,
      disabled: false,
      icon: <Mic size={28} aria-hidden="true" />,
      state: 'resume',
    };
  }

  return {
    label: '开始',
    ariaLabel: '开始口述',
    action: onStart,
    disabled: false,
    icon: <Mic size={28} aria-hidden="true" />,
    state: 'start',
  };
}

export function VoiceStage({
  poem,
  targetIndex,
  complete,
  liveChars,
  errorPulse,
  silenceNudge,
  silencePaused,
  micLevel,
  hasInput,
  status,
  error,
  supported,
  onStart,
  onPause,
  onComplete,
  onOpenHint,
  onOpenTextCheck,
  onDismissError,
  onSkip,
  hintSelector,
  centerContent,
}: VoiceStageProps) {
  const targetLine = targetIndex >= 0 ? poem.lines[targetIndex] : null;
  const completedCount = complete ? poem.lines.length : targetIndex;
  const previousLines =
    completedCount > 0
      ? poem.lines.slice(Math.max(0, completedCount - 2), completedCount)
      : [];
  const primary = primaryButtonState({
    status,
    complete,
    supported,
    error,
    hasInput,
    onStart,
    onPause,
    onComplete,
  });
  const listening = status === 'listening';

  let centerMessage = '准备好就开始吧';
  let bottomMessage = '还没有开始';

  if (status === 'starting') {
    centerMessage = '正在准备麦克风，请稍等';
    bottomMessage = '看到「正在听你背诵」后再开始背';
  } else if (listening) {
    centerMessage = '慢慢来，我在听';
    bottomMessage = '正在听你背诵';
  } else if (status === 'stopping') {
    centerMessage = '我在整理你说的话';
    bottomMessage = '正在整理识别结果';
  } else if (complete) {
    centerMessage = '已经背完了，点「完成」检查';
    bottomMessage = '已经背完';
  } else if (!supported) {
    centerMessage = '这台设备暂时不能口述';
    bottomMessage = '可以点「文字核对」手动输入';
  } else if (error) {
    centerMessage = '没关系，可以再试一次';
    bottomMessage = '语音识别中断';
  } else if (hasInput) {
    centerMessage = silencePaused
      ? '我先暂停收音了，准备好了再点「继续」'
      : '不着急，想好了再继续';
    bottomMessage = silencePaused ? '已暂停收音' : '已暂停';
  }

  let punctuation = '';
  if (targetLine) {
    const last = targetLine.text.slice(-1);
    if (/[，。！？；]/.test(last)) punctuation = last;
  }
  const expectedChars = targetLine
    ? Array.from(normalizeHan(targetLine.text))
    : [];
  const displayChars = expectedChars.map((char, index) => {
    return (
      liveChars[index] ?? {
        char,
        accepted: false,
        lowScore: false,
      }
    );
  });
  const hasLowScore = displayChars.some(
    (char) => char.accepted && char.lowScore,
  );
  const pulseForCurrentLine =
    errorPulse && errorPulse.lineIndex === targetIndex ? errorPulse : null;

  return (
    <section
      className="voice-stage"
      data-voice-status={status}
      aria-label="整首口述背诵"
    >
      <div className="voice-stage__readout">
        {previousLines.length > 0 ? (
          <div className="voice-stage__lines">
            {previousLines.map((line, index) => (
              <p key={`${line.text}-${index}`} className="voice-stage__line">
                {line.text}
              </p>
            ))}
          </div>
        ) : (
          <p className="voice-stage__intro">合上书，从头背一遍</p>
        )}

        {targetLine ? (
          <div className="voice-stage__current">
            <div className="voice-stage__chars" aria-label="当前句逐字框">
              {displayChars.map((char, index) => {
                const pulsing = Boolean(
                  pulseForCurrentLine &&
                    !char.accepted &&
                    pulseForCurrentLine.positions.includes(index),
                );
                const charLabel = char.accepted
                  ? char.lowScore
                    ? `${char.char}，发音可以更清楚一点`
                    : char.char
                  : '待读';
                return (
                  <span
                    key={`${index}-${char.accepted ? 'a' : 'e'}-${
                      pulsing && pulseForCurrentLine
                        ? pulseForCurrentLine.id
                        : 'base'
                    }`}
                    className={`voice-char${char.accepted ? ' is-accepted' : ''}${
                      char.lowScore ? ' is-low' : ''
                    }${pulsing ? ' is-error-pulse' : ''}`}
                    aria-label={charLabel}
                    title={
                      char.lowScore
                        ? '发音提醒：这个字可以再读清楚一点，不是漏读或读错'
                        : undefined
                    }
                  >
                    {char.accepted ? char.char : ''}
                  </span>
                );
              })}
              {punctuation && (
                <span
                  className="voice-stage__punctuation"
                  aria-hidden="true"
                >
                  {punctuation}
                </span>
              )}
            </div>
            {silenceNudge && listening && (
              <p className="voice-stage__nudge" role="status">
                没关系，想好了再继续。需要提示的话，点一下「给我提示」。
              </p>
            )}
            {hasLowScore && listening && (
              <p className="voice-stage__low-note">
                黄色小点只是发音提醒，不算漏读或读错。
              </p>
            )}
          </div>
        ) : complete ? (
          <div className="voice-stage__finished">
            <Check size={22} aria-hidden="true" />
            <span>已经背完了</span>
          </div>
        ) : null}
      </div>

      <div className="voice-stage__lower">
        <div className="voice-encourage">
          <AudioLines
            size={27}
            strokeWidth={1.7}
            className={listening ? 'is-listening' : undefined}
            aria-hidden="true"
          />
          {centerContent ?? (
            <p>{centerMessage}</p>
          )}
        </div>

        {error && (
          <div className="voice-stage__error" role="alert">
            <CircleAlert size={18} aria-hidden="true" />
            <p>{error}</p>
            <button
              type="button"
              className="voice-stage__error-close"
              onClick={onDismissError}
              aria-label="关闭语音提示"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="voice-stage__listen">
          <div className="voice-stage__status" role="status">
            <span
              className={`voice-stage__dot${listening ? ' is-listening' : ''}`}
              aria-hidden="true"
            />
            <span>{bottomMessage}</span>
          </div>
          <Waveform active={listening} level={micLevel} />
        </div>

        <div className="voice-controls">
          <div className="voice-hint-anchor">
            {hintSelector}
            <button
              type="button"
              className="voice-control"
              onClick={onOpenHint}
              aria-label="给我提示"
              aria-expanded={Boolean(hintSelector)}
            >
              <span className="voice-control__icon" aria-hidden="true">
                <Lightbulb size={22} strokeWidth={1.8} />
              </span>
              <span>给我提示</span>
            </button>
          </div>

          <button
            type="button"
            className={`voice-primary${listening ? ' is-listening' : ''}`}
            onClick={primary.action}
            disabled={primary.disabled}
            aria-label={primary.ariaLabel}
            data-state={primary.state}
          >
            <span className="voice-primary__circle" aria-hidden="true">
              {primary.icon}
            </span>
            <span className="voice-primary__label" aria-hidden="true">
              {primary.label}
            </span>
          </button>

          <button
            type="button"
            className="voice-control"
            onClick={onOpenTextCheck}
            aria-label="文字核对"
          >
            <span className="voice-control__icon" aria-hidden="true">
              <Keyboard size={22} strokeWidth={1.8} />
            </span>
            <span>文字核对</span>
          </button>
        </div>

        {targetLine && hasInput && !complete && (
          <button type="button" className="voice-skip" onClick={onSkip}>
            <SkipForward size={15} aria-hidden="true" />
            跳过这一句
          </button>
        )}
      </div>
    </section>
  );
}
