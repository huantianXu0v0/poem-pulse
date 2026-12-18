import { describe, expect, it, vi } from 'vitest';
import {
  createSsecpSignature,
  requestSsecpWarrant,
} from './ssecp-auth';

describe('SSECP 服务端授权', () => {
  it('按文档顺序拼接参数并生成 MD5 签名', () => {
    const signature = createSsecpSignature({
      appId: 'test-app',
      appSecret: 'test-secret',
      timestamp: '1700000000',
      userId: 'user-1',
      userClientIp: '203.0.113.9',
    });

    expect(signature).toBe('047f15c6a0cf43125f75fc80610d0837');
  });

  it('提交表单参数并解析 warrant_id', async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('https://api.cloud.ssapi.cn/auth/authorize');
      expect(init?.method).toBe('POST');
      const body = new URLSearchParams(String(init?.body));
      expect(body.get('appid')).toBe('test-app');
      expect(body.get('user_id')).toBe('user-1');
      expect(body.get('user_client_ip')).toBe('203.0.113.9');
      expect(body.get('request_sign')).toMatch(/^[0-9a-f]{32}$/);

      return new Response(
        JSON.stringify({
          code: 0,
          data: { warrant_id: 'demo-warrant', expire_at: 1700007200 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });

    const result = await requestSsecpWarrant({
      appId: 'test-app',
      appSecret: 'test-secret',
      userId: 'user-1',
      userClientIp: '203.0.113.9',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result).toEqual({
      applicationId: 'test-app',
      userId: 'user-1',
      warrantId: 'demo-warrant',
      expireAt: 1700007200,
    });
  });

  it('把授权服务错误转换成可读错误', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response('{"code":430005,"msg":"appid 不合法"}', { status: 200 }),
    );

    await expect(
      requestSsecpWarrant({
        appId: 'bad-app',
        appSecret: 'bad-secret',
        userId: 'user-1',
        userClientIp: '203.0.113.9',
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    ).rejects.toThrow('appid 不合法');
  });
});
