/**
 * 当前用户身份的最小抽象。
 *
 * MVP 阶段还没有登录系统，因此使用一个持久化的本机用户 ID。
 * 家长端 / 管理端接入真实账号后，只需要替换 UserIdentityProvider，
 * 学习记录、SSECP 用户 ID 和后续服务端接口都无需改调用方。
 */

const USER_ID_KEY = 'poem-pulse:user:v1';

export interface UserIdentityProvider {
  getCurrentUserId(): string;
}

let memoryFallbackId: string | null = null;

function createUserId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `pp-${crypto.randomUUID()}`;
  }
  return `pp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getOrCreateLocalUserId(): string {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(USER_ID_KEY);
      if (stored) return stored;
      const created = createUserId();
      window.localStorage.setItem(USER_ID_KEY, created);
      return created;
    } catch {
      // 隐私模式或存储不可用时，退回当前页面的内存 ID。
    }
  }

  memoryFallbackId ??= createUserId();
  return memoryFallbackId;
}

export const localIdentityProvider: UserIdentityProvider = {
  getCurrentUserId: getOrCreateLocalUserId,
};
