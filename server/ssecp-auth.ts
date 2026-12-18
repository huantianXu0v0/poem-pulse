import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

export const DEFAULT_SSECP_AUTH_ENDPOINT =
  'https://api.cloud.ssapi.cn/auth/authorize';

export interface SsecpSignatureInput {
  appId: string;
  appSecret: string;
  timestamp: string;
  userId: string;
  userClientIp: string;
}

export interface SsecpWarrant {
  applicationId: string;
  userId: string;
  warrantId: string;
  expireAt: number | null;
}

export interface SsecpAuthPluginOptions {
  appId?: string;
  appSecret?: string;
  authEndpoint?: string;
  /** 仅用于本机联调；正式环境应使用真实客户端 IP。 */
  fixedClientIp?: string;
}

interface SsecpAuthorizePayload {
  code?: number;
  msg?: string;
  message?: string;
  data?: {
    warrant_id?: string;
    expire_at?: number;
  };
}

interface RequestWarrantOptions {
  appId: string;
  appSecret: string;
  userId: string;
  userClientIp: string;
  endpoint?: string;
  fetchImpl?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * SSECP 授权签名：把 app_secret 也按字母序放进参数串，再做 MD5。
 * 参数和顺序依据阿里云“服务端授权”文档。
 */
export function createSsecpSignature(input: SsecpSignatureInput): string {
  const values: Record<string, string> = {
    app_secret: input.appSecret,
    appid: input.appId,
    timestamp: input.timestamp,
    user_client_ip: input.userClientIp,
    user_id: input.userId,
  };

  const signString = Object.keys(values)
    .sort()
    .map((key) => `${key}=${values[key]}`)
    .join('&');

  return createHash('md5').update(signString, 'utf8').digest('hex');
}

export async function requestSsecpWarrant(
  options: RequestWarrantOptions,
): Promise<SsecpWarrant> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const requestSign = createSsecpSignature({
    appId: options.appId,
    appSecret: options.appSecret,
    timestamp,
    userId: options.userId,
    userClientIp: options.userClientIp,
  });

  const body = new URLSearchParams({
    appid: options.appId,
    timestamp,
    user_id: options.userId,
    user_client_ip: options.userClientIp,
    request_sign: requestSign,
    warrant_available: '7200',
  });

  const fetchImpl = options.fetchImpl ?? fetch;
  const endpoint = options.endpoint || DEFAULT_SSECP_AUTH_ENDPOINT;
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });

  let payload: SsecpAuthorizePayload;
  try {
    payload = (await response.json()) as SsecpAuthorizePayload;
  } catch {
    throw new Error(`SSECP 授权服务返回了无法解析的响应（HTTP ${response.status}）`);
  }

  if (!response.ok) {
    throw new Error(
      payload.msg || payload.message || `SSECP 授权服务返回 HTTP ${response.status}`,
    );
  }

  if (payload.code !== 0) {
    throw new Error(
      payload.msg ||
        payload.message ||
        `SSECP 授权失败（code: ${String(payload.code ?? 'unknown')}）`,
    );
  }

  const warrantId = payload.data?.warrant_id;
  if (typeof warrantId !== 'string' || !warrantId) {
    throw new Error('SSECP 授权成功但没有返回 warrant_id');
  }

  return {
    applicationId: options.appId,
    userId: options.userId,
    warrantId,
    expireAt: typeof payload.data?.expire_at === 'number' ? payload.data.expire_at : null,
  };
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: object,
): void {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  let raw = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16_384) {
      throw new Error('请求体过大');
    }
  }
  if (!raw.trim()) return {};
  return JSON.parse(raw) as unknown;
}

function resolveClientIp(req: IncomingMessage, fixedClientIp?: string): string {
  if (fixedClientIp?.trim()) return fixedClientIp.trim();

  const forwarded = req.headers['x-forwarded-for'];
  const forwardedValue = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const candidate =
    forwardedValue?.split(',')[0]?.trim() ||
    req.headers['x-real-ip']?.toString().trim() ||
    req.socket.remoteAddress ||
    '127.0.0.1';

  const normalized = candidate.replace(/^::ffff:/, '');
  return normalized === '::1' ? '127.0.0.1' : normalized;
}

async function handleWarrantRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: SsecpAuthPluginOptions,
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('allow', 'POST');
    sendJson(res, 405, { error: '只支持 POST 请求' });
    return;
  }

  if (!options.appId || !options.appSecret) {
    sendJson(res, 503, {
      error:
        '服务端还没有配置 SSECP_APP_ID / SSECP_APP_SECRET。请写入 .env.local 并重启开发服务器。',
    });
    return;
  }

  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    sendJson(res, 400, {
      error: error instanceof Error ? error.message : '请求体解析失败',
    });
    return;
  }

  if (!isRecord(body) || typeof body.userId !== 'string') {
    sendJson(res, 400, { error: '缺少 userId' });
    return;
  }

  const userId = body.userId.trim();
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(userId)) {
    sendJson(res, 400, { error: 'userId 格式不正确' });
    return;
  }

  try {
    const warrant = await requestSsecpWarrant({
      appId: options.appId,
      appSecret: options.appSecret,
      userId,
      userClientIp: resolveClientIp(req, options.fixedClientIp),
      endpoint: options.authEndpoint,
    });
    sendJson(res, 200, warrant);
  } catch (error) {
    sendJson(res, 502, {
      error: error instanceof Error ? error.message : '获取 SSECP 授权失败',
    });
  }
}

export function createSsecpAuthMiddleware(
  options: SsecpAuthPluginOptions,
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    void handleWarrantRequest(req, res, options);
  };
}

/**
 * 本地开发/预览服务器上的授权接口。
 * 生产环境（静态托管、Capacitor）需要把同样逻辑部署到自己的服务端函数。
 */
export function ssecpAuthPlugin(options: SsecpAuthPluginOptions): Plugin {
  const middleware = createSsecpAuthMiddleware(options);

  return {
    name: 'poem-pulse-ssecp-auth',
    configureServer(server) {
      server.middlewares.use('/api/ssecp/warrant', middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/ssecp/warrant', middleware);
    },
  };
}
