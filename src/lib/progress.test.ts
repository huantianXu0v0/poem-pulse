import { describe, expect, it } from 'vitest';
import { getPoemById, poems } from '../data/poems';
import type { AppData, PoemProgress } from '../types';
import { compareRecitation } from './compare';
import {
  getLibraryStats,
  getNextPoem,
  getRecommendedActionLabel,
  getRecommendedPoem,
  pickFeaturedPoem,
} from './progress';
import { applyAttempt, createEmptyAppData } from './storage';

const jingyesi = getPoemById('jingyesi');
const gulanyuexing = getPoemById('gulanyuexing');
if (!jingyesi || !gulanyuexing) throw new Error('missing test poems');

const perfect = compareRecitation(
  jingyesi,
  '床前明月光，疑是地上霜。举头望明月，低头思故乡。',
);

function progressOf(bestScore: number): PoemProgress {
  return {
    attempts: 1,
    bestScore,
    lastScore: bestScore,
    lastPracticedAt: '2026-01-01T00:00:00.000Z',
    ...(bestScore >= 90 ? { masteredAt: '2026-01-01T00:00:00.000Z' } : {}),
  };
}

describe('首页推荐与统计', () => {
  it('没有练习记录时推荐第一首', () => {
    const data = createEmptyAppData();
    expect(getRecommendedPoem(data).id).toBe(poems[0].id);
    expect(getRecommendedActionLabel(data)).toBe('开始背诵');
  });

  it('上次没掌握时继续上次那首', () => {
    const data: AppData = {
      ...createEmptyAppData(),
      totalAttempts: 1,
      lastPoemId: jingyesi.id,
      progress: { [jingyesi.id]: progressOf(80) },
      records: [
        {
          id: 'r1',
          poemId: jingyesi.id,
          score: 80,
          matched: 16,
          total: 20,
          missing: 4,
          wrong: 0,
          extra: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    };
    expect(getRecommendedPoem(data).id).toBe(jingyesi.id);
    expect(getRecommendedActionLabel(data)).toBe('继续背诵');
  });

  it('上次已经掌握时推荐课标顺序里的下一首未掌握诗', () => {
    const data = applyAttempt(createEmptyAppData(), jingyesi.id, perfect, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'r1',
    });
    expect(getRecommendedPoem(data).id).toBe('gulanyuexing');
    expect(getRecommendedActionLabel(data)).toBe('背下一首');
  });

  it('推荐到末尾后会绕回开头寻找未掌握的诗', () => {
    const data = applyAttempt(createEmptyAppData(), 'jihaizashi', perfect, {
      now: '2026-01-01T00:00:00.000Z',
      recordId: 'r1',
    });
    expect(getRecommendedPoem(data).id).toBe(poems[0].id);
  });

  it('全部掌握后提示复习', () => {
    const progress = Object.fromEntries(poems.map((poem) => [poem.id, progressOf(100)]));
    const data: AppData = {
      ...createEmptyAppData(),
      progress,
      totalAttempts: poems.length,
      lastPoemId: jingyesi.id,
    };
    expect(getRecommendedActionLabel(data)).toBe('复习一首');
    expect(getRecommendedPoem(data).id).toBe(jingyesi.id);
  });

  it('统计能区分未开始、练习中和已掌握', () => {
    const data: AppData = {
      ...createEmptyAppData(),
      progress: {
        [jingyesi.id]: progressOf(100),
        [gulanyuexing.id]: progressOf(70),
      },
    };
    expect(getLibraryStats(data)).toEqual({
      total: 75,
      mastered: 1,
      practicing: 1,
      notStarted: 73,
    });
  });

  it('下一首在最后一首之后回到第一首', () => {
    expect(getNextPoem('jihaizashi').id).toBe(poems[0].id);
    expect(getNextPoem('jiangnan').id).toBe('changgexing');
  });

  it('首页随机诗签优先从未掌握的诗里抽取', () => {
    const progress = Object.fromEntries(poems.map((poem) => [poem.id, progressOf(100)]));
    progress[jingyesi.id] = progressOf(80);
    const data: AppData = {
      ...createEmptyAppData(),
      progress,
      totalAttempts: poems.length,
    };

    expect(pickFeaturedPoem(data, () => 0).id).toBe(jingyesi.id);
    expect(pickFeaturedPoem(data, () => 0.99).id).toBe(jingyesi.id);
    // 只剩一首未掌握时，主动换诗也能抽到其他篇目。
    expect(pickFeaturedPoem(data, () => 0, jingyesi.id).id).toBe(poems[0].id);
  });

  it('首页“换一首”尽量避开当前这首诗', () => {
    const data = createEmptyAppData();
    expect(pickFeaturedPoem(data, () => 0).id).toBe(poems[0].id);
    expect(pickFeaturedPoem(data, () => 0, poems[0].id).id).toBe(poems[1].id);
  });

  it('全部掌握后从全库随机重温', () => {
    const progress = Object.fromEntries(poems.map((poem) => [poem.id, progressOf(100)]));
    const data: AppData = {
      ...createEmptyAppData(),
      progress,
      totalAttempts: poems.length,
    };
    expect(pickFeaturedPoem(data, () => 0).id).toBe(poems[0].id);
  });
});
