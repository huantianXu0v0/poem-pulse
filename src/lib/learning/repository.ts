import {
  LEARNING_EVENT_TYPES,
  type LearningEvent,
  type LearningEventQuery,
  type LearningEventType,
} from './events';

export const LEARNING_EVENTS_STORAGE_KEY = 'poem-pulse:learning-events:v1';
export const MAX_LEARNING_EVENTS = 3_000;

export interface LearningEventStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LearningEventRepository {
  append(event: LearningEvent): Promise<void>;
  query(filter?: LearningEventQuery): Promise<LearningEvent[]>;
}

function browserStorage(): LearningEventStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const EVENT_TYPE_SET = new Set<string>(LEARNING_EVENT_TYPES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isLearningEvent(value: unknown): value is LearningEvent {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'string' &&
    typeof value.userId === 'string' &&
    typeof value.poemId === 'string' &&
    typeof value.poemTitle === 'string' &&
    typeof value.lineIndex === 'number' &&
    typeof value.lineText === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.type === 'string' &&
    EVENT_TYPE_SET.has(value.type)
  );
}

/**
 * 本地实现。未来接入家长端/管理端后台时，实现同一个接口即可把事件
 * 同步到远端；页面代码不需要知道存储方式。
 */
export class LocalLearningEventRepository implements LearningEventRepository {
  constructor(
    private readonly storage: LearningEventStorage | null = browserStorage(),
    private readonly key: string = LEARNING_EVENTS_STORAGE_KEY,
    private readonly maxEvents: number = MAX_LEARNING_EVENTS,
  ) {}

  async append(event: LearningEvent): Promise<void> {
    const events = this.load();
    events.unshift(event);
    const trimmed = events.slice(0, this.maxEvents);
    this.save(trimmed);
  }

  async query(filter: LearningEventQuery = {}): Promise<LearningEvent[]> {
    const events = this.load();
    return events
      .filter((event) => {
        if (filter.userId && event.userId !== filter.userId) return false;
        if (filter.poemId && event.poemId !== filter.poemId) return false;
        if (
          typeof filter.lineIndex === 'number' &&
          event.lineIndex !== filter.lineIndex
        ) {
          return false;
        }
        if (filter.types && !filter.types.includes(event.type as LearningEventType)) {
          return false;
        }
        if (filter.since && event.createdAt < filter.since) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, filter.limit ?? events.length);
  }

  private load(): LearningEvent[] {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(this.key);
      if (!raw) return [];
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isLearningEvent);
    } catch {
      return [];
    }
  }

  private save(events: LearningEvent[]): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.key, JSON.stringify(events));
    } catch {
      // 本地存储失效时不能影响背诵流程；未来远端实现可在这里做重试/补偿。
    }
  }
}
