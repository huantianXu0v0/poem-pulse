import { describe, expect, it } from 'vitest';
import { getPoemById } from '../data/poems';
import { compareRecitation } from './compare';
import {
  applyAttempt,
  clearAllData,
  createEmptyAppData,
  getPoemStatus,
  MASTERY_SCORE,
} from './storage';

const jingyesi = getPoemById('jingyesi');
if (!jingyesi) throw new Error('missing test poem');

describe('本地学习记录', () => {
  const perfect = compareRecitation(jingyesi, '床前明月光，疑是地上霜。举头望明月，低头思故乡。');
  const oneWrong = compareRecitation(jingyesi, '床前明月光，疑是地上双。举头望明月，低头思故乡。');

  it('一次练习后更新进度与记录', () => {
    const next = applyAttempt(createEmptyAppData(), jingyesi.id, perfect, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'record-1',
    });

    expect(next.totalAttempts).toBe(1);
    expect(next.lastPoemId).toBe(jingyesi.id);
    expect(next.records).toHaveLength(1);
    expect(next.records[0]).toMatchObject({
      id: 'record-1',
      poemId: jingyesi.id,
      score: 100,
      matched: 20,
      total: 20,
    });
    expect(next.progress[jingyesi.id]).toMatchObject({
      attempts: 1,
      bestScore: 100,
      lastScore: 100,
      masteredAt: '2026-01-01T00:00:00.000Z',
    });
    expect(getPoemStatus(next.progress[jingyesi.id])).toBe('mastered');
  });

  it('再次练习时保留最高分和最早掌握时间，记录最新的排前面', () => {
    const first = applyAttempt(createEmptyAppData(), jingyesi.id, perfect, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'record-1',
    });
    const second = applyAttempt(first, jingyesi.id, oneWrong, {
      now: '2026-01-02T00:00:00.000Z',
      recordId: 'record-2',
    });

    expect(second.records.map((record) => record.id)).toEqual(['record-2', 'record-1']);
    expect(second.progress[jingyesi.id].attempts).toBe(2);
    expect(second.progress[jingyesi.id].bestScore).toBe(100);
    expect(second.progress[jingyesi.id].lastScore).toBe(95);
    expect(second.progress[jingyesi.id].masteredAt).toBe('2026-01-01T00:00:00.000Z');
    expect(second.totalAttempts).toBe(2);
    expect(second.lastPoemId).toBe(jingyesi.id);
  });

  it('首次得分达到阈值时记为已掌握', () => {
    const exactThreshold = {
      ...perfect,
      score: MASTERY_SCORE,
    };
    const next = applyAttempt(createEmptyAppData(), jingyesi.id, exactThreshold, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'record-1',
    });
    expect(getPoemStatus(next.progress[jingyesi.id])).toBe('mastered');
  });

  it('靠提醒或提示才完成的高分不会把一首诗记为已掌握', () => {
    const assisted = {
      ...perfect,
      assistanceUsed: true,
    };
    const first = applyAttempt(createEmptyAppData(), jingyesi.id, assisted, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'record-1',
    });
    expect(first.progress[jingyesi.id].bestScore).toBe(100);
    expect(first.progress[jingyesi.id].masteredAt).toBeUndefined();
    expect(getPoemStatus(first.progress[jingyesi.id])).toBe('practicing');

    const cleanButLow = applyAttempt(
      first,
      jingyesi.id,
      { ...perfect, score: 85 },
      {
        now: '2026-01-02T00:00:00.000Z',
        recordId: 'record-2',
      },
    );
    expect(getPoemStatus(cleanButLow.progress[jingyesi.id])).toBe('practicing');

    const cleanAndPassed = applyAttempt(
      cleanButLow,
      jingyesi.id,
      { ...perfect, score: 92 },
      {
        now: '2026-01-03T00:00:00.000Z',
        recordId: 'record-3',
      },
    );
    expect(cleanAndPassed.progress[jingyesi.id].masteredAt).toBe(
      '2026-01-03T00:00:00.000Z',
    );
    expect(getPoemStatus(cleanAndPassed.progress[jingyesi.id])).toBe('mastered');
  });

  it('未练习是 new，低于掌握线是 practicing', () => {
    expect(getPoemStatus(undefined)).toBe('new');
    expect(
      getPoemStatus({
        attempts: 1,
        bestScore: 60,
        lastScore: 60,
        lastPracticedAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toBe('practicing');
  });

  it('清空后恢复初始状态', () => {
    const next = applyAttempt(createEmptyAppData(), jingyesi.id, perfect);
    expect(clearAllData()).toEqual(createEmptyAppData());
    expect(next.records).toHaveLength(1);
  });
});
