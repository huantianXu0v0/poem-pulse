import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComparisonResult } from '../lib/compare';
import { localIdentityProvider } from '../lib/identity';
import type { RecognizerStatus } from '../lib/recognition';
import { SsecpAttemptAccumulator, ssecpEvaluationToComparison } from '../lib/ssecp/attempt';
import {
  SsecpLiveTracker,
  type SsecpLiveCharState,
} from '../lib/ssecp/live';
import { SsecpRecordingSession } from '../lib/ssecp/recordingSession';
import {
  getSsecpWarrant,
  loadSsecpSdk,
  ssecpErrorMessage,
  SsecpClientError,
} from '../lib/ssecp/sdk';
import {
  getNextTargetLineFromFinal,
  getSessionRefText,
} from '../lib/ssecp/target';
import type { SsecpFinalResult, SsecpRealtimeResult } from '../lib/ssecp/types';
import type { Poem } from '../types';

/** 6 秒没有声音：只显示温柔文案，不停止录音。 */
const SILENCE_NUDGE_MS = 6_000;
/** 10 秒仍然没有声音：停止本段录音、释放麦克风，但保留整次背诵进度。 */
const SILENCE_AUTO_PAUSE_MS = 10_000;
/**
 * 说完一段后停顿这么久，认为这一轮尝试结束；仍未读全就给出错误反馈。
 * 给实时结果留出收尾时间，避免最后一个字还在识别时就被误判成漏读。
 */
const LINE_ATTEMPT_SILENCE_MS = 2_000;
/** 一直在说但一直没有新的字被确认，认为这一轮背错了。 */
const LINE_NO_PROGRESS_MS = 2_000;
/** micVolumeCallback 取值约 0–100；低于该值视为环境安静。 */
const SILENCE_VOLUME_THRESHOLD = 5;
const SILENCE_POLL_MS = 250;
const MIC_LEVEL_UPDATE_MS = 90;
/** 认为“还在说”的最近出声窗口，避免在短暂换气时触发持续的“说错”计时。 */
const SPEAKING_WINDOW_MS = 600;

export interface SsecpLineErrorEvent {
  lineIndex: number;
  /** 错误反馈确认时还没有读到的句内字位（0-based）。 */
  positions: number[];
  reason: 'silence' | 'no-progress';
}

export interface SsecpLineErrorPulse extends SsecpLineErrorEvent {
  id: number;
}

export interface SsecpSilencePauseEvent {
  lineIndex: number;
  durationMs: number;
}

export interface UseSsecpRecitationOptions {
  poem: Poem;
  onResult: (result: ComparisonResult) => void;
  /** 确认一层错误反馈时触发；页面拿它记录“这一句曾读错”。 */
  onLineError?: (event: SsecpLineErrorEvent) => void;
  /** 10 秒没声音、自动暂停本段录音后触发；页面据此记录长停顿。 */
  onSilencePaused?: (event: SsecpSilencePauseEvent) => void;
}

export interface SsecpRecitationController {
  supported: boolean;
  status: RecognizerStatus;
  active: boolean;
  targetIndex: number;
  complete: boolean;
  error: string | null;
  hasStarted: boolean;
  /** 当前句的实时字框：已确认的字、低分发音提醒。未确认时由页面留空。 */
  liveChars: SsecpLiveCharState[];
  /** 最近一次错误反馈，页面用它触发字框抖动/标红。 */
  errorPulse: SsecpLineErrorPulse | null;
  /** 6 秒无声音时的页内温柔提示。 */
  silenceNudge: boolean;
  micLevel: number;
  start: () => void;
  /** 暂停当前录音；返回暂停时所在的句下标。 */
  pause: () => Promise<{ lineIndex: number }>;
  /** 手动跳过当前句；会结束本段录音并从下一句重新开始。 */
  skipLine: () => Promise<{ lineIndex: number }>;
  reset: () => void;
  dismissError: () => void;
}

interface PendingStop {
  promise: Promise<{ lineIndex: number }>;
  resolve: (value: { lineIndex: number }) => void;
  reject: (error: unknown) => void;
}

interface ActiveSession {
  session: SsecpRecordingSession;
  startLineIndex: number;
  tracker: SsecpLiveTracker;
  stopReason: 'pause' | 'complete' | null;
  targetLineAtStop: number | null;
  pendingStop: PendingStop | null;
  lineAttemptHadVoice: boolean;
  attemptErrorPulsed: boolean;
  lastProgressAt: number;
  lastAttemptSpeechAt: number;
  lastLiveSignature: string;
}

/**
 * 把 SSECP 实时评测接到背诵页。
 *
 * 设计要点：
 *   - 当前句必须所有参考字都被识别才算通过；暂时被引擎改回漏读的字
 *     只要连续稳定识别过，就不会再让字框和进度回退。
 *   - 错误反馈与通过判定分开：整句未读全时，停顿或持续说错会触发短促
 *     字框错误反馈；错误事实由页面保留，重读正确也不会清除。
 *   - 6 秒无声音只显示温柔文案；10 秒无声音自动暂停本段录音，释放麦克风，
 *     但不结束整次背诵。
 *   - 每段录音结束时把最终 details 累加进 accumulator；提示、自动暂停、
 *     手动跳过之后会从当前句重新开一段。
 */
export function useSsecpRecitation({
  poem,
  onResult,
  onLineError,
  onSilencePaused,
}: UseSsecpRecitationOptions): SsecpRecitationController {
  const [status, setStatus] = useState<RecognizerStatus>('idle');
  const statusRef = useRef<RecognizerStatus>('idle');
  const [targetIndex, setTargetIndex] = useState(0);
  const targetIndexRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [liveChars, setLiveChars] = useState<SsecpLiveCharState[]>([]);
  const [errorPulse, setErrorPulse] = useState<SsecpLineErrorPulse | null>(null);
  const [silenceNudge, setSilenceNudge] = useState(false);
  const silenceNudgeRef = useRef(false);
  const [micLevel, setMicLevel] = useState(0);
  const micLevelAtRef = useRef(0);
  const pulseIdRef = useRef(0);
  const mountedRef = useRef(true);
  const runIdRef = useRef(0);
  const accumulatorRef = useRef<SsecpAttemptAccumulator | null>(null);
  const activeRef = useRef<ActiveSession | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const lastVoiceAtRef = useRef(0);
  const resultDeliveredRef = useRef(false);
  const onResultRef = useRef(onResult);
  const onLineErrorRef = useRef(onLineError);
  const onSilencePausedRef = useRef(onSilencePaused);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    onLineErrorRef.current = onLineError;
  }, [onLineError]);

  useEffect(() => {
    onSilencePausedRef.current = onSilencePaused;
  }, [onSilencePaused]);

  const setStatusValue = useCallback((next: RecognizerStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const setTargetValue = useCallback((next: number) => {
    targetIndexRef.current = next;
    setTargetIndex(next);
  }, []);

  const setSilenceNudgeValue = useCallback((next: boolean) => {
    if (silenceNudgeRef.current === next) return;
    silenceNudgeRef.current = next;
    setSilenceNudge(next);
  }, []);

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearInterval(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const clearLiveFeedback = useCallback(() => {
    setLiveChars([]);
    setErrorPulse(null);
    setMicLevel(0);
    setSilenceNudgeValue(false);
    micLevelAtRef.current = 0;
  }, [setSilenceNudgeValue]);

  const deliverResult = useCallback((): boolean => {
    if (resultDeliveredRef.current) return false;
    if (!accumulatorRef.current) {
      accumulatorRef.current = new SsecpAttemptAccumulator(poem);
    }
    resultDeliveredRef.current = true;
    onResultRef.current(
      ssecpEvaluationToComparison(accumulatorRef.current.evaluate(), poem),
    );
    return true;
  }, [poem]);

  const stopSession = useCallback(
    (
      active: ActiveSession,
      reason: 'pause' | 'complete',
    ): Promise<{ lineIndex: number }> => {
      if (active.pendingStop) return active.pendingStop.promise;

      let resolveStop!: (value: { lineIndex: number }) => void;
      let rejectStop!: (error: unknown) => void;
      const promise = new Promise<{ lineIndex: number }>((resolve, reject) => {
        resolveStop = resolve;
        rejectStop = reject;
      });
      active.stopReason = reason;
      active.targetLineAtStop = targetIndexRef.current;
      active.pendingStop = {
        promise,
        resolve: resolveStop,
        reject: rejectStop,
      };

      clearSilenceTimer();
      setSilenceNudgeValue(false);
      setStatusValue('stopping');
      active.session.stop();
      return promise;
    },
    [clearSilenceTimer, setSilenceNudgeValue, setStatusValue],
  );

  const start = useCallback(() => {
    if (!mountedRef.current) return;
    if (statusRef.current !== 'idle') return;
    if (resultDeliveredRef.current) return;

    const startLineIndex = targetIndexRef.current;
    if (startLineIndex >= poem.lines.length) return;

    setError(null);
    clearLiveFeedback();
    setHasStarted(true);
    setStatusValue('starting');
    const runId = runIdRef.current + 1;
    runIdRef.current = runId;
    const isCurrentRun = () =>
      mountedRef.current && runIdRef.current === runId;
    const sessionStartLineIndex = startLineIndex;
    const refText = getSessionRefText(poem, startLineIndex);

    void (async () => {
      try {
        const userId = localIdentityProvider.getCurrentUserId();
        await loadSsecpSdk();
        if (!isCurrentRun()) return;
        const warrant = await getSsecpWarrant(userId);
        if (!isCurrentRun()) return;

        if (!accumulatorRef.current) {
          accumulatorRef.current = new SsecpAttemptAccumulator(poem);
        }
        const accumulator = accumulatorRef.current;

        let session: SsecpRecordingSession | null = null;

        const handleFinal = (result: SsecpFinalResult) => {
          const active = activeRef.current;
          if (!active || active.session !== session) return;
          activeRef.current = null;
          clearSilenceTimer();
          const lineAtStop = active.targetLineAtStop ?? targetIndexRef.current;
          const finalLine = getNextTargetLineFromFinal({
            target: accumulator.target,
            sessionStartLineIndex: active.startLineIndex,
            details: Array.isArray(result.details) ? result.details : [],
          });
          // 实时结果偶尔晚到：用最终 details 把已经完整出现的句子补回来，
          // 同时保留实时进度，不允许因为最终结果较严格而回退。
          const completedLineCount = Math.min(
            Math.max(lineAtStop, finalLine),
            poem.lines.length,
          );
          if (completedLineCount > targetIndexRef.current) {
            setTargetValue(completedLineCount);
          }
          accumulator.recordSegment({
            startLineIndex: active.startLineIndex,
            completedLineCount,
            finalResult: result,
          });
          const finished =
            active.stopReason === 'complete' ||
            completedLineCount >= poem.lines.length;
          setStatusValue('idle');
          clearLiveFeedback();

          if (finished) {
            deliverResult();
          }

          active.pendingStop?.resolve({ lineIndex: completedLineCount });
        };

        const handleSessionError = (sessionError: SsecpClientError) => {
          const active = activeRef.current;
          if (!active || active.session !== session) return;
          activeRef.current = null;
          clearSilenceTimer();
          setStatusValue('idle');
          clearLiveFeedback();
          // 这一段没有拿到 final details，不能保留它的句进度，
          // 否则最终成绩会缺掉这一段；回退到本段开始的那一句重新录。
          setTargetValue(active.startLineIndex);
          setError(ssecpErrorMessage(sessionError));
          active.pendingStop?.reject(sessionError);
        };

        const handlePartial = (result: SsecpRealtimeResult) => {
          const active = activeRef.current;
          if (
            !active ||
            active.session !== session ||
            statusRef.current !== 'listening' ||
            active.stopReason !== null
          ) {
            return;
          }

          const oldTarget = targetIndexRef.current;
          const details = result.realtime_details ?? [];
          const newlyAccepted = active.tracker.ingestRealtime(details);
          const next = active.tracker.findNextLine(oldTarget);
          const now = Date.now();

          if (next > oldTarget) {
            active.lineAttemptHadVoice = false;
            active.attemptErrorPulsed = false;
            active.lastProgressAt = now;
            active.lastAttemptSpeechAt = now;
            setErrorPulse(null);
            setTargetValue(next);

            if (next >= poem.lines.length) {
              setLiveChars([]);
              void stopSession(active, 'complete').catch(() => {});
              return;
            }

            const nextLine = active.tracker.getLineStates(next);
            active.lastLiveSignature = active.tracker.getLineStateSignature(next);
            setLiveChars(nextLine);
            return;
          }

          const currentLine = accumulator.target.lines[oldTarget];
          const currentLineAccepted = Boolean(
            currentLine &&
              newlyAccepted.some(
                (index) =>
                  index >= currentLine.startIndex && index <= currentLine.endIndex,
              ),
          );
          if (currentLineAccepted) active.lastProgressAt = now;

          const signature = active.tracker.getLineStateSignature(oldTarget);
          if (signature !== active.lastLiveSignature) {
            active.lastLiveSignature = signature;
            setLiveChars(active.tracker.getLineStates(oldTarget));
          }
        };

        const handleVolume = (volume: number) => {
          const currentActive = activeRef.current;
          if (!currentActive || currentActive.session !== session) return;
          const now = Date.now();
          const loud = volume > SILENCE_VOLUME_THRESHOLD;

          if (now - micLevelAtRef.current >= MIC_LEVEL_UPDATE_MS) {
            micLevelAtRef.current = now;
            setMicLevel(
              loud
                ? Math.round(Math.max(0, Math.min(100, volume)))
                : 0,
            );
          }

          if (!loud) return;
          const silentFor = now - lastVoiceAtRef.current;
          lastVoiceAtRef.current = now;
          setSilenceNudgeValue(false);

          if (
            !currentActive.lineAttemptHadVoice ||
            silentFor >= LINE_ATTEMPT_SILENCE_MS
          ) {
            currentActive.lineAttemptHadVoice = true;
            currentActive.lastAttemptSpeechAt = now;
            currentActive.attemptErrorPulsed = false;
          }
        };

        session = await SsecpRecordingSession.connect(warrant, {
          onPartial: handlePartial,
          onVolume: handleVolume,
          onFinal: handleFinal,
          onError: handleSessionError,
        });

        if (
          !isCurrentRun() ||
          statusRef.current !== 'starting' ||
          activeRef.current
        ) {
          session.cancel();
          return;
        }

        const tracker = new SsecpLiveTracker(
          accumulator.target,
          sessionStartLineIndex,
        );
        const active: ActiveSession = {
          session,
          startLineIndex: sessionStartLineIndex,
          tracker,
          stopReason: null,
          targetLineAtStop: null,
          pendingStop: null,
          lineAttemptHadVoice: false,
          attemptErrorPulsed: false,
          lastProgressAt: Date.now(),
          lastAttemptSpeechAt: Date.now(),
          lastLiveSignature: tracker.getLineStateSignature(startLineIndex),
        };
        activeRef.current = active;
        lastVoiceAtRef.current = Date.now();

        setStatusValue('listening');
        setLiveChars(tracker.getLineStates(startLineIndex));
        session.start(refText);

        if (activeRef.current !== active) {
          return;
        }

        clearSilenceTimer();
        silenceTimerRef.current = window.setInterval(() => {
          if (
            statusRef.current !== 'listening' ||
            activeRef.current !== active
          ) {
            return;
          }
          const now = Date.now();
          const idleMs = now - lastVoiceAtRef.current;

          if (idleMs >= SILENCE_NUDGE_MS) {
            setSilenceNudgeValue(true);
          }

          if (idleMs >= SILENCE_AUTO_PAUSE_MS) {
            clearSilenceTimer();
            setSilenceNudgeValue(false);
            void stopSession(active, 'pause')
              .then((stopped) => {
                if (!mountedRef.current) return;
                onSilencePausedRef.current?.({
                  lineIndex: stopped.lineIndex,
                  durationMs: idleMs,
                });
              })
              .catch(() => {
                // 错误会通过 hook 的 error 状态展示。
              });
            return;
          }

          const currentLineIndex = targetIndexRef.current;
          if (
            active.attemptErrorPulsed ||
            currentLineIndex >= poem.lines.length ||
            active.tracker.isLineComplete(currentLineIndex) ||
            !active.lineAttemptHadVoice
          ) {
            return;
          }

          let reason: SsecpLineErrorEvent['reason'] | null = null;
          if (idleMs >= LINE_ATTEMPT_SILENCE_MS) {
            reason = 'silence';
          } else if (
            idleMs < SPEAKING_WINDOW_MS &&
            now - Math.max(active.lastProgressAt, active.lastAttemptSpeechAt) >=
              LINE_NO_PROGRESS_MS
          ) {
            reason = 'no-progress';
          }
          if (!reason) return;

          const positions = active.tracker.getPendingLineIndexes(currentLineIndex);
          if (positions.length === 0) return;
          active.attemptErrorPulsed = true;
          const event: SsecpLineErrorEvent = {
            lineIndex: currentLineIndex,
            positions,
            reason,
          };
          setErrorPulse({ id: pulseIdRef.current + 1, ...event });
          pulseIdRef.current += 1;
          onLineErrorRef.current?.(event);
        }, SILENCE_POLL_MS);
      } catch (startupError) {
        if (!isCurrentRun()) return;
        setStatusValue('idle');
        clearLiveFeedback();
        setError(ssecpErrorMessage(startupError));
      }
    })();
  }, [
    clearLiveFeedback,
    clearSilenceTimer,
    deliverResult,
    poem,
    setSilenceNudgeValue,
    setStatusValue,
    setTargetValue,
    stopSession,
  ]);

  const pause = useCallback(async (): Promise<{ lineIndex: number }> => {
    // 用户可能在“引擎初始化中”就点了提示；取消这次尚未开始的连接。
    if (statusRef.current === 'starting' && !activeRef.current) {
      runIdRef.current += 1;
      clearSilenceTimer();
      clearLiveFeedback();
      setStatusValue('idle');
      return { lineIndex: targetIndexRef.current };
    }

    const active = activeRef.current;
    if (!active) {
      return { lineIndex: targetIndexRef.current };
    }
    if (active.stopReason) {
      return active.pendingStop?.promise ?? {
        lineIndex: targetIndexRef.current,
      };
    }
    return stopSession(active, 'pause');
  }, [
    clearLiveFeedback,
    clearSilenceTimer,
    setStatusValue,
    stopSession,
  ]);

  const skipLine = useCallback(async (): Promise<{ lineIndex: number }> => {
    if (resultDeliveredRef.current) {
      return { lineIndex: targetIndexRef.current };
    }

    const lineToSkip = targetIndexRef.current;
    if (lineToSkip >= poem.lines.length) {
      return { lineIndex: lineToSkip };
    }

    if (statusRef.current === 'starting' && !activeRef.current) {
      runIdRef.current += 1;
      clearSilenceTimer();
      clearLiveFeedback();
      setStatusValue('idle');
    } else if (activeRef.current) {
      try {
        await stopSession(activeRef.current, 'pause');
      } catch {
        return { lineIndex: targetIndexRef.current };
      }
    }

    if (resultDeliveredRef.current) {
      return { lineIndex: targetIndexRef.current };
    }

    const next = Math.min(
      poem.lines.length,
      Math.max(lineToSkip + 1, targetIndexRef.current),
    );
    clearLiveFeedback();
    setTargetValue(next);

    if (next >= poem.lines.length) {
      deliverResult();
    }
    return { lineIndex: next };
  }, [
    clearLiveFeedback,
    clearSilenceTimer,
    deliverResult,
    poem.lines.length,
    setStatusValue,
    setTargetValue,
    stopSession,
  ]);

  const reset = useCallback(() => {
    runIdRef.current += 1;
    clearSilenceTimer();
    const active = activeRef.current;
    activeRef.current = null;
    if (active) {
      active.pendingStop?.reject(
        new SsecpClientError('engine', '录音已重置'),
      );
      active.session.cancel();
    }
    setStatusValue('idle');
    setTargetValue(0);
    accumulatorRef.current = null;
    resultDeliveredRef.current = false;
    setHasStarted(false);
    setError(null);
    clearLiveFeedback();
  }, [
    clearLiveFeedback,
    clearSilenceTimer,
    setStatusValue,
    setTargetValue,
  ]);

  const dismissError = useCallback(() => {
    setError(null);
  }, []);

  useEffect(() => {
    // 提前把官方 SDK 拉下来，点击“开始”时少等一会儿。
    void loadSsecpSdk().catch(() => {
      // 真正点击开始时再给出具体错误，避免用户一进页面就看到红色报错。
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runIdRef.current += 1;
      clearSilenceTimer();
      const active = activeRef.current;
      activeRef.current = null;
      if (active) {
        active.pendingStop?.reject(
          new SsecpClientError('engine', '页面已离开'),
        );
        active.session.cancel();
      }
    };
  }, [clearSilenceTimer]);

  const supported =
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof WebSocket !== 'undefined';

  return {
    supported,
    status,
    active: status !== 'idle',
    targetIndex,
    complete: targetIndex >= poem.lines.length,
    error,
    hasStarted,
    liveChars,
    errorPulse,
    silenceNudge,
    micLevel,
    start,
    pause,
    skipLine,
    reset,
    dismissError,
  };
}
