import { describe, expect, it } from 'vitest';
import { getPoemById } from '../../data/poems';
import {
  buildSsecpTarget,
  getNextTargetLineFromFinal,
} from './target';
import type { SsecpFinalDetail } from './types';

const poem = getPoemById('jingyesi');
if (!poem) throw new Error('missing test poem');
const target = buildSsecpTarget(poem);

function finalDetails(
  recognizedLineCount: number,
  sessionStartLine = 0,
): SsecpFinalDetail[] {
  const startLine = target.lines[sessionStartLine];
  const endCharIndex = target.lines[recognizedLineCount - 1]?.endIndex ?? -1;
  const sessionStart = startLine.startIndex;
  return target.lines
    .slice(sessionStartLine)
    .flatMap((line) =>
      line.chars.map((char, charIndex) => {
        const globalCharIndex = line.startIndex + charIndex;
        const recognized = globalCharIndex <= endCharIndex;
        return {
          chn_char: char,
          char: 'pinyin',
          ...(recognized ? {} : { dp_type: 1 }),
          score: recognized ? 95 : 0,
          dur: recognized ? 200 : 0,
          start: recognized ? (globalCharIndex - sessionStart) * 200 : 0,
          end: recognized
            ? (globalCharIndex - sessionStart + 1) * 200
            : 0,
        };
      }),
    );
}

describe('SSECP 最终结果补齐进度', () => {
  it('实时结果没来得及显示时，用最终 details 补回完整诗句', () => {
    expect(
      getNextTargetLineFromFinal({
        target,
        sessionStartLineIndex: 0,
        details: finalDetails(2),
      }),
    ).toBe(2);
  });

  it('缺少任意一个字时该句不算完成', () => {
    const details = finalDetails(2);
    details[7] = { ...details[7], dp_type: 1, score: 0, dur: 0, start: 0, end: 0 };
    expect(
      getNextTargetLineFromFinal({
        target,
        sessionStartLineIndex: 0,
        details,
      }),
    ).toBe(1);
  });

  it('结束录音后恢复时，使用续背段自己的偏移', () => {
    expect(
      getNextTargetLineFromFinal({
        target,
        sessionStartLineIndex: 2,
        details: finalDetails(4, 2),
      }),
    ).toBe(4);
  });
});
