import { describe, expect, it, vi } from 'vitest';
import type { LearningEvent } from './events';
import { LearningLog } from './learningLog';
import {
  LocalLearningEventRepository,
  type LearningEventStorage,
} from './repository';

class MemoryStorage implements LearningEventStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function makeEvent(overrides: Partial<LearningEvent> = {}): LearningEvent {
  return {
    id: 'event-default',
    userId: 'user-a',
    poemId: 'jingyesi',
    poemTitle: '静夜思',
    lineIndex: 0,
    lineText: '床前明月光，',
    createdAt: '2026-01-01T00:00:00.000Z',
    type: 'hint_used',
    mode: 'first',
    ...overrides,
  } as LearningEvent;
}

describe('LocalLearningEventRepository', () => {
  it('按用户、诗歌、诗句和事件类型查询', async () => {
    const repository = new LocalLearningEventRepository(new MemoryStorage());
    await repository.append(makeEvent({ id: 'a', createdAt: '2026-01-01T00:00:01.000Z' }));
    await repository.append(
      makeEvent({
        id: 'b',
        userId: 'user-b',
        lineIndex: 1,
        type: 'hint_opened',
        source: 'auto',
        initialMode: 'first',
        createdAt: '2026-01-01T00:00:02.000Z',
      }),
    );
    await repository.append(
      makeEvent({
        id: 'c',
        type: 'pause_detected',
        durationMs: 6000,
        trigger: 'silence',
        createdAt: '2026-01-01T00:00:03.000Z',
      }),
    );

    const events = await repository.query({
      userId: 'user-a',
      poemId: 'jingyesi',
      lineIndex: 0,
      types: ['hint_used', 'pause_detected'],
    });
    expect(events.map((event) => event.id)).toEqual(['c', 'a']);

    const latest = await repository.query({ limit: 1 });
    expect(latest.map((event) => event.id)).toEqual(['c']);
  });

  it('超过上限时只保留最新的记录', async () => {
    const repository = new LocalLearningEventRepository(
      new MemoryStorage(),
      'events',
      2,
    );
    await repository.append(makeEvent({ id: '1' }));
    await repository.append(makeEvent({ id: '2' }));
    await repository.append(makeEvent({ id: '3' }));
    const events = await repository.query();
    expect(events.map((event) => event.id)).toEqual(['3', '2']);
  });

  it('本地数据损坏时返回空列表而不是崩溃', async () => {
    const storage = new MemoryStorage();
    storage.setItem('events', '{not-json');
    const repository = new LocalLearningEventRepository(storage, 'events');
    await expect(repository.query()).resolves.toEqual([]);
  });
});

describe('LearningLog', () => {
  it('自动补上用户、事件 id 和时间', async () => {
    const repository = new LocalLearningEventRepository(new MemoryStorage());
    const log = new LearningLog(
      repository,
      { getCurrentUserId: () => 'pp-test-user' },
      () => 'event-id',
      () => new Date('2026-03-04T05:06:07.000Z'),
    );

    const event = await log.record({
      type: 'line_low_score',
      poemId: 'jingyesi',
      poemTitle: '静夜思',
      lineIndex: 1,
      lineText: '疑是地上霜。',
      score: 72,
      missing: 1,
      extra: 0,
    });

    expect(event).toMatchObject({
      id: 'event-id',
      userId: 'pp-test-user',
      createdAt: '2026-03-04T05:06:07.000Z',
      type: 'line_low_score',
    });
    const queried = await log.query({ userId: 'pp-test-user' });
    expect(queried).toHaveLength(1);
  });

  it('存储失败不会打断背诵流程', async () => {
    const repository = {
      append: vi.fn().mockRejectedValue(new Error('quota exceeded')),
      query: vi.fn().mockResolvedValue([]),
    };
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log = new LearningLog(repository, {
      getCurrentUserId: () => 'pp-test-user',
    });

    await expect(
      log.record({
        type: 'hint_used',
        poemId: 'jingyesi',
        poemTitle: '静夜思',
        lineIndex: 0,
        lineText: '床前明月光，',
        mode: 'voice',
      }),
    ).resolves.toBeNull();
    warning.mockRestore();
  });
});
