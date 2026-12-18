import type { Poem } from '../types';
import { poemsPartOne } from './partOne';
import { poemsPartThree } from './partThree';
import { poemsPartTwo } from './partTwo';

/**
 * 《义务教育语文课程标准（2022年版）》小学阶段优秀诗文背诵推荐篇目，共 75 首。
 * 顺序与原推荐篇目一致；文字以统编教材常用写法为底本，常见异文配置在 variants 中。
 */
export const poems: Poem[] = [...poemsPartOne, ...poemsPartTwo, ...poemsPartThree];

export const poemById = new Map(poems.map((poem) => [poem.id, poem]));

export function getPoemById(id: string | undefined): Poem | undefined {
  return id ? poemById.get(id) : undefined;
}

export function getPoemIndex(id: string): number {
  return poems.findIndex((poem) => poem.id === id);
}

export function formatPoemMeta(poem: Pick<Poem, 'author' | 'dynasty'>): string {
  return poem.author.startsWith(poem.dynasty) ? poem.author : `${poem.dynasty} · ${poem.author}`;
}
