import {
  loadSsecpSdk,
  SsecpClientError,
  type SsecpEngineConstructor,
  type SsecpEngineInstance,
} from './sdk';
import type {
  SsecpFinalResult,
  SsecpRawMessage,
  SsecpRealtimeResult,
  SsecpWarrant,
} from './types';

export interface SsecpSessionCallbacks {
  onPartial: (result: SsecpRealtimeResult) => void;
  onVolume: (volume: number) => void;
  onFinal: (result: SsecpFinalResult) => void;
  onError: (error: SsecpClientError) => void;
}

const READY_TIMEOUT_MS = 20_000;
const FINAL_TIMEOUT_MS = 30_000;
const SOCKET_OPEN_TIMEOUT_MS = 8_000;
/**
 * 先用入口网关查询 SSECP 的路由配置，让 SDK 在多个评测网关之间做健康检查。
 * 动态路由是官方推荐流程，也能在某个评测入口较慢时自动切换。
 * VITE_SSECP_ENTRY_HOSTS（兼容旧的 VITE_SSECP_ENGINE_HOST）可用逗号配置入口候选。
 */
const DEFAULT_ENGINE_ENTRY_HOSTS = [
  'gate-01.api.cloud.ssapi.cn',
  'gate-02.api.cloud.ssapi.cn',
  'gate-03.api.cloud.ssapi.cn',
  'api.cloud.ssapi.cn',
];
const ENGINE_ENTRY_HOSTS = (
  import.meta.env.VITE_SSECP_ENTRY_HOSTS?.trim() ||
  import.meta.env.VITE_SSECP_ENGINE_HOST?.trim() ||
  DEFAULT_ENGINE_ENTRY_HOSTS.join(',')
)
  .split(',')
  .map((host: string) => host.trim())
  .filter(Boolean);

type SessionStatus =
  | 'connecting'
  | 'ready'
  | 'recording'
  | 'stopping'
  | 'finished'
  | 'aborted';

function parseRawMessage(message: string): SsecpRawMessage | null {
  try {
    const parsed: unknown = JSON.parse(message);
    if (typeof parsed !== 'object' || parsed === null) return null;
    return parsed as SsecpRawMessage;
  } catch {
    return null;
  }
}

function errorFromEngineMessage(message: string): SsecpClientError {
  const parsed = parseRawMessage(message);
  const code = parsed?.errId;
  if (code === 16386 || code === 70001) {
    return new SsecpClientError('timeout', '语音评测服务响应超时');
  }
  const detail =
    typeof parsed?.error === 'string' && parsed.error
      ? parsed.error
      : '语音评测服务返回失败';
  return new SsecpClientError(
    'engine',
    typeof code === 'number' ? `${detail}（错误码 ${code}）` : detail,
  );
}

/**
 * 一次连续录音 / 一段 SSECP 评测的封装。
 *
 * SSECP JS SDK 的一个实例只对应一段连续录音；提示会让麦克风暂停，
 * 因此每段录音都会创建独立实例。每个实例在 connect 时同时等待
 * “通道初始化完成”“麦克风授权完成”，以及自动连接的 WebSocket 进入 OPEN，
 * 然后再开始录音；提前在 CONNECTING 阶段开始录音会触发 SDK 重连并复用旧
 * connect_id，结果通道一直不返回内容。
 * 录音结束后调用 destroyEngine 释放麦克风和通道。
 */
export class SsecpRecordingSession {
  private engine: SsecpEngineInstance | null = null;
  private status: SessionStatus = 'connecting';
  private initDone = false;
  private micReady = false;
  private readySettled = false;
  private resolveReady!: () => void;
  private rejectReady!: (error: Error) => void;
  private readonly readyPromise: Promise<void>;
  private readyTimer: number | null = null;
  private socketOpen = false;
  private socketWatchTimer: number | null = null;
  private socketOpenTimer: number | null = null;
  private finalTimer: number | null = null;
  private finalDelivered = false;
  private errorDelivered = false;
  private stopRequested = false;

  private constructor(
    EngineCtor: SsecpEngineConstructor,
    warrant: SsecpWarrant,
    private readonly callbacks: SsecpSessionCallbacks,
  ) {
    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      this.rejectReady = reject;
    });

    this.engine = new EngineCtor({
      applicationId: warrant.applicationId,
      userId: warrant.userId,
      warrantId: warrant.warrantId,
      coreType: 'cn.recite.score',
      engineLinksAddress:
        ENGINE_ENTRY_HOSTS.length > 0
          ? ENGINE_ENTRY_HOSTS
          : DEFAULT_ENGINE_ENTRY_HOSTS,
      allowDynamicService: true,
      logIsOpen: false,
      engineFirstInitDone: this.handleInitDone,
      micAllowCallback: this.handleMicAllow,
      micForbidCallback: () => {
        this.fail(
          new SsecpClientError('permission', '没有获得麦克风权限'),
        );
      },
      micVolumeCallback: this.handleVolume,
      engineBackResultDone: this.handleEngineDone,
      engineBackResultFail: this.handleEngineFail,
      engineConnectTimeOut: () => {
        this.fail(new SsecpClientError('timeout', '语音评测通道连接超时'));
      },
      engineServerTimeOut: () => {
        this.fail(new SsecpClientError('timeout', '语音评测服务响应超时'));
      },
      noNetwork: () => {
        this.fail(new SsecpClientError('network', '当前没有网络连接'));
      },
      JSSDKNotSupport: () => {
        this.fail(
          new SsecpClientError('unsupported', '当前浏览器不支持语音评测'),
        );
      },
    });

    this.readyTimer = window.setTimeout(() => {
      this.fail(new SsecpClientError('timeout', '语音评测引擎初始化超时'));
    }, READY_TIMEOUT_MS);
  }

  static async connect(
    warrant: SsecpWarrant,
    callbacks: SsecpSessionCallbacks,
  ): Promise<SsecpRecordingSession> {
    const EngineCtor = await loadSsecpSdk();
    const session = new SsecpRecordingSession(EngineCtor, warrant, callbacks);
    try {
      await session.readyPromise;
      session.clearReadyTimer();
      session.status = 'ready';
      return session;
    } catch (error) {
      session.dispose();
      throw error;
    }
  }

  start(refText: string): void {
    if (this.status !== 'ready' || !this.engine) {
      throw new SsecpClientError('engine', '语音评测尚未准备好');
    }
    // 关键：SDK 在 WebSocket 仍处于 CONNECTING 时调用 startRecord()，
    // 会主动关闭旧连接并重开，但缓存的 connect/start 包仍携带旧 connect_id，
    // 新连接于是收不到任何评测结果。先等 onopen（readyState=1）再录音。
    if (this.getSocketState() !== 1) {
      this.fail(
        new SsecpClientError('network', '语音评测通道连接失败，请重试'),
      );
      return;
    }
    this.status = 'recording';
    try {
      // 使用 startRecord 的回调显式接管本段录音，避免同一个 SDK 实例
      // 被上一段录音的回调误触发。
      this.engine.startRecord(
        {
          coreType: 'cn.recite.score',
          refText,
          feedback: 1,
          // 不自动停止；由页面的暂停 / 背完 / 长停顿逻辑显式结束。
          evalTime: null,
        },
        this.handleEngineDone,
        this.handleEngineFail,
      );
    } catch (error) {
      this.fail(
        error instanceof SsecpClientError
          ? error
          : new SsecpClientError('engine', '无法开始录音'),
      );
    }
  }

  stop(): void {
    if (this.status !== 'recording') return;
    this.stopRequested = true;
    this.status = 'stopping';
    this.startFinalTimer();
    try {
      this.engine?.stopRecord();
    } catch {
      this.fail(new SsecpClientError('engine', '停止录音失败'));
    }
  }

  cancel(): void {
    if (this.status === 'finished' || this.status === 'aborted') return;
    this.status = 'aborted';
    this.clearTimers();
    if (!this.readySettled) {
      this.readySettled = true;
      this.rejectReady(new SsecpClientError('engine', '录音已取消'));
    }
    this.dispose();
  }

  private handleInitDone = (): void => {
    this.initDone = true;
    this.watchSocketOpen();
    this.resolveReadyIfNeeded();
  };

  private handleMicAllow = (): void => {
    this.micReady = true;
    this.resolveReadyIfNeeded();
  };

  private resolveReadyIfNeeded(): void {
    if (
      this.readySettled ||
      !this.initDone ||
      !this.micReady ||
      !this.socketOpen
    ) {
      return;
    }
    this.readySettled = true;
    this.stopSocketWatch();
    this.clearReadyTimer();
    this.resolveReady();
  }

  private getSocketState(): number {
    const internals = this.engine as unknown as
      | { _sendModel?: { ws?: { getState?: () => number } } }
      | null;
    const state = internals?._sendModel?.ws?.getState?.();
    return typeof state === 'number' ? state : -1;
  }

  private watchSocketOpen(): void {
    if (
      this.status !== 'connecting' ||
      this.socketOpen ||
      this.socketWatchTimer !== null
    ) {
      return;
    }

    this.socketOpenTimer = window.setTimeout(() => {
      this.fail(
        new SsecpClientError('network', '语音评测通道连接超时，请重试'),
      );
    }, SOCKET_OPEN_TIMEOUT_MS);

    this.socketWatchTimer = window.setInterval(() => {
      if (this.status !== 'connecting') {
        this.stopSocketWatch();
        return;
      }
      const state = this.getSocketState();
      if (state === 1) {
        this.socketOpen = true;
        this.stopSocketWatch();
        this.resolveReadyIfNeeded();
        return;
      }
      // 引擎在初始化阶段只会自动连接一次；连接失败时要明确报错，
      // 不能让界面一直停在“正在听你背诵”。
      if (state === 3) {
        this.fail(
          new SsecpClientError('network', '语音评测通道连接失败，请重试'),
        );
      }
    }, 50);
  }

  private stopSocketWatch(): void {
    if (this.socketWatchTimer !== null) {
      window.clearInterval(this.socketWatchTimer);
      this.socketWatchTimer = null;
    }
    if (this.socketOpenTimer !== null) {
      window.clearTimeout(this.socketOpenTimer);
      this.socketOpenTimer = null;
    }
  }

  private handleVolume = (volume: number): void => {
    if (this.status !== 'recording') return;
    this.callbacks.onVolume(volume);
  };

  private handleEngineDone = (message: string, isEof: boolean): void => {
    if (this.status === 'aborted' || this.finalDelivered) return;
    const parsed = parseRawMessage(message);
    if (!parsed) {
      this.fail(new SsecpClientError('engine', '语音评测返回了无法解析的结果'));
      return;
    }

    if (parsed.errId !== undefined) {
      this.handleEngineFail(message);
      return;
    }

    if (isEof || parsed.eof === 1) {
      if (this.finalDelivered) return;
      this.finalDelivered = true;
      this.status = 'finished';
      this.clearTimers();
      const result = (parsed.result ?? {}) as SsecpFinalResult;
      this.callbacks.onFinal(result);
      this.dispose();
      return;
    }

    if (this.status !== 'recording' || this.stopRequested) return;
    const result = parsed.result;
    if (result && 'realtime_details' in result) {
      this.callbacks.onPartial(result as SsecpRealtimeResult);
    }
  };

  private handleEngineFail = (message: string): void => {
    if (this.status === 'aborted' || this.finalDelivered) return;
    this.fail(errorFromEngineMessage(message));
  };

  private fail(error: SsecpClientError): void {
    if (this.status === 'finished' || this.status === 'aborted') return;
    this.status = 'aborted';
    this.clearTimers();

    if (!this.readySettled) {
      this.readySettled = true;
      this.rejectReady(error);
    } else if (!this.errorDelivered) {
      this.errorDelivered = true;
      this.callbacks.onError(error);
    }
    this.dispose();
  }

  private startFinalTimer(): void {
    if (this.finalTimer !== null) return;
    this.finalTimer = window.setTimeout(() => {
      this.fail(new SsecpClientError('timeout', '语音评测结果返回超时'));
    }, FINAL_TIMEOUT_MS);
  }

  private clearReadyTimer(): void {
    if (this.readyTimer !== null) {
      window.clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearReadyTimer();
    this.stopSocketWatch();
    if (this.finalTimer !== null) {
      window.clearTimeout(this.finalTimer);
      this.finalTimer = null;
    }
  }

  private dispose(): void {
    this.clearTimers();
    const engine = this.engine;
    this.engine = null;
    if (!engine) return;
    try {
      engine.destroyEngine();
    } catch {
      // SDK 内部清理失败不应影响页面状态。
    }
  }
}
