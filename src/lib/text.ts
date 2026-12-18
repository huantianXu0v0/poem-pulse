import type { VariantRule } from '../types';

/**
 * 只保留汉字。
 * 标点、空格、换行、数字和拉丁字母都不参与比对，避免因为输入格式扣分。
 */
export function normalizeHan(input: string): string {
  if (!input) return '';
  return input.normalize('NFKC').match(/\p{Script=Han}/gu)?.join('') ?? '';
}

/**
 * 把学生可能使用的常见异文，统一替换成当前采用的课文写法。
 * 规则中的文字同样先做汉字归一化，保证配置数据时不必担心标点。
 */
export function applyVariantRules(
  normalized: string,
  rules: readonly VariantRule[] = [],
): string {
  let result = normalized;
  for (const [from, to] of rules) {
    const fromText = normalizeHan(from);
    const toText = normalizeHan(to);
    if (fromText && fromText !== toText) {
      result = result.split(fromText).join(toText);
    }
  }
  return result;
}

export function normalizeRecitation(
  input: string,
  rules: readonly VariantRule[] = [],
): string {
  return applyVariantRules(normalizeHan(input), rules);
}

/** 搜索词归一化：只用于诗库中的模糊查找。 */
export function normalizeForSearch(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

export function hanLength(input: string): number {
  return normalizeHan(input).length;
}
