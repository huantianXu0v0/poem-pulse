import { localIdentityProvider, type UserIdentityProvider } from '../identity';
import type {
  LearningEvent,
  LearningEventInput,
  LearningEventQuery,
} from './events';
import {
  LocalLearningEventRepository,
  type LearningEventRepository,
} from './repository';

function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 学习事件的业务入口。页面只调用 record；后续的家长端 / 管理端
 * 可以通过 repository 按 userId 查询，或把本地实现替换成远端实现。
 */
export class LearningLog {
  constructor(
    private readonly repository: LearningEventRepository,
    private readonly identityProvider: UserIdentityProvider,
    private readonly createId: () => string = createEventId,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async record(input: LearningEventInput): Promise<LearningEvent | null> {
    const event = {
      ...input,
      id: this.createId(),
      userId: this.identityProvider.getCurrentUserId(),
      createdAt: this.now().toISOString(),
    } as LearningEvent;

    try {
      await this.repository.append(event);
      return event;
    } catch (error) {
      // 学习日志失败不能打断正在进行的背诵。
      console.warn('[poem-pulse] 学习记录写入失败', error);
      return null;
    }
  }

  query(filter: LearningEventQuery = {}): Promise<LearningEvent[]> {
    return this.repository.query(filter);
  }
}

export const learningLog = new LearningLog(
  new LocalLearningEventRepository(),
  localIdentityProvider,
);
