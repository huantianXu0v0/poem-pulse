import { describe, expect, it } from 'vitest';
import type { ComparisonResult } from '../compare';
import { mergeLineProcessMetadata } from './process';

function result(): ComparisonResult {
  return {
    score: 96,
    distance: 0,
    matched: 10,
    total: 10,
    inputChars: 10,
    missing: 0,
    wrong: 0,
    extra: 0,
    lines: [
      {
        lineIndex: 0,
        text: '床前明月光，',
        chars: [],
        extras: '',
        missingCount: 0,
        wrongCount: 0,
        extraCount: 0,
        misplaced: false,
        score: 96,
      },
      {
        lineIndex: 1,
        text: '疑是地上霜。',
        chars: [],
        extras: '',
        missingCount: 0,
        wrongCount: 0,
        extraCount: 0,
        misplaced: false,
        score: 96,
      },
    ],
    normalizedInput: '床前明月光疑是地上霜',
    orderIssues: 0,
    isPerfect: true,
    source: 'ssecp',
  };
}

describe('SSECP 过程事实合并', () => {
  it('重读正确后仍保留曾读错、用过提示和跳过的记录', () => {
    const merged = mergeLineProcessMetadata(result(), {
      0: {
        hadError: true,
        usedHint: true,
        errorCharIndexes: [2],
      },
      1: {
        hadError: true,
        errorCharIndexes: [0, 2],
      },
    });

    expect(merged.lines[0].hadError).toBe(true);
    expect(merged.lines[0].usedHint).toBe(true);
    expect(merged.lines[0].errorCharIndexes).toEqual([2]);
    expect(merged.lines[1].errorCharIndexes).toEqual([0, 2]);
    expect(merged.assistanceUsed).toBe(true);
    expect(merged.isPerfect).toBe(true);
  });

  it('跳过也计入本次借助提醒，并合并错误位置', () => {
    const merged = mergeLineProcessMetadata(
      {
        ...result(),
        lines: [
          { ...result().lines[0], errorCharIndexes: [1] },
          result().lines[1],
        ],
      },
      {
        0: { hadError: true, errorCharIndexes: [1, 2] },
        1: { skipped: true },
      },
    );

    expect(merged.lines[0].errorCharIndexes).toEqual([1, 2]);
    expect(merged.lines[1].skipped).toBe(true);
    expect(merged.assistanceUsed).toBe(true);
  });

  it('没有任何过程记录时保持原结果', () => {
    const original = result();
    const merged = mergeLineProcessMetadata(original, {});
    expect(merged.assistanceUsed).toBe(false);
    expect(merged.lines[0]).toBe(original.lines[0]);
  });
});
