import type { SsecpWarrant } from './types';

export type SsecpClientErrorCode =
  | 'sdk-load'
  | 'auth'
  | 'network'
  | 'timeout'
  | 'permission'
  | 'unsupported'
  | 'engine'
  | 'server';

export class SsecpClientError extends Error {
  readonly code: SsecpClientErrorCode;

  constructor(code: SsecpClientErrorCode, message: string) {
    super(message);
    this.name = 'SsecpClientError';
    this.code = code;
  }
}

export interface SsecpEngineOptions {
  applicationId: string;
  userId: string;
  warrantId: string;
  coreType?: string;
  engineLinksAddress?: string[];
  logIsOpen?: boolean;
  autoConnect?: boolean;
  allowDynamicService?: boolean;
  engineFirstInitDone?: () => void;
  micAllowCallback?: () => void;
  micForbidCallback?: () => void;
  micVolumeCallback?: (volume: number) => void;
  engineBackResultDone?: (message: string, isEof: boolean) => void;
  engineBackResultFail?: (message: string) => void;
  engineConnectTimeOut?: () => void;
  engineServerTimeOut?: () => void;
  noNetwork?: () => void;
  JSSDKNotSupport?: () => void;
  [key: string]: unknown;
}

export interface SsecpEngineInstance {
  startRecord(
    params: Record<string, unknown>,
    done?: (message: string, isEof: boolean) => void,
    fail?: (message: string) => void,
  ): void;
  stopRecord(): void;
  cancelRecord(): void;
  destroyEngine(): void;
}

export interface SsecpEngineConstructor {
  new (options: SsecpEngineOptions): SsecpEngineInstance;
}

declare global {
  interface Window {
    EngineEvaluat?: SsecpEngineConstructor;
  }
}

const DEFAULT_SDK_URL = '/sdk/engine.js';
const DEFAULT_AUTH_URL = '/api/ssecp/warrant';
const SDK_LOAD_TIMEOUT_MS = 20_000;
const AUTH_TIMEOUT_MS = 20_000;

function resolveConfiguredUrl(
  configured: string | undefined,
  fallback: string,
): string {
  const value = configured?.trim() || fallback;
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith('/')) return value;
  return new URL(value, document.baseURI).toString();
}

let sdkPromise: Promise<SsecpEngineConstructor> | null = null;

/**
 * 按需加载 SSECP 官方 JS SDK。这个文件放在 public/sdk/engine.js，
 * 不进入主包，也不会在诗库页预先下载音频编解码器。
 */
export function loadSsecpSdk(): Promise<SsecpEngineConstructor> {
  if (typeof window === 'undefined') {
    return Promise.reject(new SsecpClientError('unsupported', '当前环境不支持浏览器录音'));
  }

  if (typeof window.EngineEvaluat === 'function') {
    return Promise.resolve(window.EngineEvaluat);
  }

  if (sdkPromise) return sdkPromise;

  const src = resolveConfiguredUrl(import.meta.env.VITE_SSECP_SDK_URL, DEFAULT_SDK_URL);

  sdkPromise = new Promise<SsecpEngineConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    let settled = false;
    const finish = (error?: SsecpClientError) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (error) {
        script.remove();
        reject(error);
        return;
      }
      const Constructor = window.EngineEvaluat;
      if (typeof Constructor === 'function') resolve(Constructor);
      else reject(new SsecpClientError('sdk-load', '语音评测组件加载后没有初始化'));
    };
    const timer = window.setTimeout(() => {
      finish(new SsecpClientError('timeout', '语音评测组件加载超时'));
    }, SDK_LOAD_TIMEOUT_MS);

    script.src = src;
    script.async = true;
    script.addEventListener('load', () => finish());
    script.addEventListener('error', () => {
      finish(new SsecpClientError('sdk-load', '语音评测组件加载失败'));
    });
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    sdkPromise = null;
    throw error;
  });

  return sdkPromise;
}

function normalizeExpireAt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  // 兼容返回毫秒时间戳的服务端实现。
  return value > 1e12 ? Math.floor(value / 1_000) : value;
}

interface WarrantResponse {
  applicationId?: unknown;
  userId?: unknown;
  warrantId?: unknown;
  expireAt?: unknown;
  error?: unknown;
}

const warrantCache = new Map<string, SsecpWarrant>();
const warrantInflight = new Map<string, Promise<SsecpWarrant>>();

async function requestWarrant(userId: string): Promise<SsecpWarrant> {
  const url = resolveConfiguredUrl(
    import.meta.env.VITE_SSECP_AUTH_URL,
    DEFAULT_AUTH_URL,
  );
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId }),
      signal: controller.signal,
    });
  } catch (error) {
    const aborted =
      error instanceof DOMException && error.name === 'AbortError';
    throw new SsecpClientError(
      aborted ? 'timeout' : 'network',
      aborted ? '获取语音评测授权超时' : '获取语音评测授权失败',
    );
  } finally {
    window.clearTimeout(timeout);
  }

  let payload: WarrantResponse;
  try {
    payload = (await response.json()) as WarrantResponse;
  } catch {
    throw new SsecpClientError('auth', '语音评测授权服务返回了无法解析的响应');
  }

  if (!response.ok) {
    const message =
      typeof payload.error === 'string' && payload.error
        ? payload.error
        : `语音评测授权失败（HTTP ${response.status}）`;
    throw new SsecpClientError('auth', message);
  }

  if (
    typeof payload.applicationId !== 'string' ||
    typeof payload.userId !== 'string' ||
    typeof payload.warrantId !== 'string' ||
    !payload.warrantId
  ) {
    throw new SsecpClientError('auth', '语音评测授权缺少必要字段');
  }

  return {
    applicationId: payload.applicationId,
    userId: payload.userId,
    warrantId: payload.warrantId,
    expireAt: normalizeExpireAt(payload.expireAt),
  };
}

/**
 * 获取（并短期缓存）SSECP 授权。warrant 默认有效期约 120 分钟，
 * 提示造成的分段录音可以复用同一个授权，避免每句话都打一次授权接口。
 */
export async function getSsecpWarrant(userId: string): Promise<SsecpWarrant> {
  const cached = warrantCache.get(userId);
  const nowSeconds = Date.now() / 1_000;
  if (
    cached &&
    (cached.expireAt === null || cached.expireAt > nowSeconds + 60)
  ) {
    return cached;
  }

  const inflight = warrantInflight.get(userId);
  if (inflight) return inflight;

  const pending = requestWarrant(userId)
    .then((warrant) => {
      warrantCache.set(userId, warrant);
      return warrant;
    })
    .finally(() => {
      warrantInflight.delete(userId);
    });
  warrantInflight.set(userId, pending);
  return pending;
}

export function ssecpErrorMessage(error: unknown): string {
  if (!(error instanceof SsecpClientError)) {
    return '语音评测出了点问题，可以再试一次，或者先用「文字核对」。';
  }

  switch (error.code) {
    case 'sdk-load':
      return '语音评测组件加载失败，请检查网络后重试，也可以先用「文字核对」。';
    case 'auth':
      return '语音评测授权失败，请稍后重试，或先用「文字核对」。';
    case 'timeout':
      return '语音评测响应超时了，请重试，或者先用「文字核对」。';
    case 'permission':
      return '没有获得麦克风权限，请在浏览器的站点设置里允许麦克风访问后再试。';
    case 'unsupported':
      return '当前设备或浏览器不支持语音评测，请改用「文字核对」。';
    case 'network':
      return '语音评测网络连接失败，请检查网络后重试，也可以先用「文字核对」。';
    case 'engine':
    case 'server':
    default:
      return '语音评测出了点问题，可以再试一次，或者先用「文字核对」。';
  }
}
