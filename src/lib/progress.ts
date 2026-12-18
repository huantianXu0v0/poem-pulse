import type { AppData, Poem } from '../types';
import { getPoemById, getPoemIndex, poems } from '../data/poems';
import { getPoemStatus } from './storage';

export interface LibraryStats {
  total: number;
  mastered: number;
  practicing: number;
  notStarted: number;
}

export function getLibraryStats(data: AppData): LibraryStats {
  let mastered = 0;
  let practicing = 0;
  let notStarted = 0;

  for (const poem of poems) {
    const status = getPoemStatus(data.progress[poem.id]);
    if (status === 'mastered') mastered += 1;
    else if (status === 'practicing') practicing += 1;
    else notStarted += 1;
  }

  return { total: poems.length, mastered, practicing, notStarted };
}

/**
 * 首页主按钮的目标：
 *   1. 上次练过但还没掌握 → 继续；
 *   2. 上次已经掌握 → 按课标顺序接着推荐下一首还没掌握的诗（到末尾后回到开头）；
 *   3. 还没有练习记录 → 第一首；
 *   4. 全部掌握 → 复习最后一首。
 */
export function getRecommendedPoem(data: AppData): Poem {
  const last = getPoemById(data.lastPoemId);

  if (last && getPoemStatus(data.progress[last.id]) !== 'mastered') return last;

  if (last) {
    const start = getPoemIndex(last.id);
    for (let offset = 1; offset <= poems.length; offset += 1) {
      const candidate = poems[(start + offset) % poems.length];
      if (getPoemStatus(data.progress[candidate.id]) !== 'mastered') return candidate;
    }
    return last;
  }

  const next = poems.find((poem) => getPoemStatus(data.progress[poem.id]) !== 'mastered');
  if (next) return next;

  return poems[0];
}

export function getRecommendedActionLabel(data: AppData): string {
  const last = getPoemById(data.lastPoemId);
  if (last && getPoemStatus(data.progress[last.id]) !== 'mastered') return '继续背诵';

  const allMastered = poems.every(
    (poem) => getPoemStatus(data.progress[poem.id]) === 'mastered',
  );
  if (data.totalAttempts > 0 && allMastered) return '复习一首';
  if (data.totalAttempts > 0) return '背下一首';
  return '开始背诵';
}

/**
 * 首页随机诗签：优先从未掌握的诗里抽，全部掌握后再从全库随机。
 * 传入随机函数和 excludeId 是为了可测试，以及在“换一首”时避开当前这首诗。
 */
export function pickFeaturedPoem(
  data: AppData,
  random: () => number = Math.random,
  excludeId?: string,
): Poem {
  const candidates = poems.filter((poem) => poem.id !== excludeId);
  const unmastered = candidates.filter(
    (poem) => getPoemStatus(data.progress[poem.id]) !== 'mastered',
  );
  const pool = unmastered.length > 0 ? unmastered : candidates;
  const index = Math.min(pool.length - 1, Math.max(0, Math.floor(random() * pool.length)));
  return pool[index];
}

export function getNextPoem(poemId: string): Poem {
  const index = getPoemIndex(poemId);
  return poems[(index + 1 + poems.length) % poems.length];
}
