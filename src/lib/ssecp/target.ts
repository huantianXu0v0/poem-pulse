import type { Poem } from '../../types';
import { normalizeHan } from '../text';
import type { SsecpFinalDetail } from './types';

export interface SsecpTargetLine {
  lineIndex: number;
  text: string;
  chars: string[];
  /** 本句第一个汉字在整首诗汉字序列中的下标。 */
  startIndex: number;
  /** 本句最后一个汉字在整首诗汉字序列中的下标；空句为 startIndex - 1。 */
  endIndex: number;
}

export interface SsecpTarget {
  lines: SsecpTargetLine[];
  totalChars: number;
}

/**
 * 把一首诗拆成“汉字序列 + 行边界”的稳定结构。
 *
 * SSECP 返回的 details/realtime_details 只包含汉字，和标点无关，
 * 因此这里必须使用和引擎相同的汉字归一化方式。
 */
export function buildSsecpTarget(poem: Poem): SsecpTarget {
  let offset = 0;
  const lines = poem.lines.map((line, lineIndex) => {
    const chars = Array.from(normalizeHan(line.text));
    const startIndex = offset;
    offset += chars.length;
    return {
      lineIndex,
      text: line.text,
      chars,
      startIndex,
      endIndex: offset - 1,
    };
  });

  return { lines, totalChars: offset };
}

/** 从第 startLineIndex 句开始发送给 SSECP 的参考文本。 */
export function getSessionRefText(poem: Poem, startLineIndex: number): string {
  return poem.lines
    .slice(Math.max(0, startLineIndex))
    .map((line) => line.text)
    .join('');
}

/** 重新开一段录音时，该段参考文本在整首诗中的汉字起始下标。 */
export function getSessionStartCharIndex(
  target: SsecpTarget,
  startLineIndex: number,
): number {
  return target.lines[startLineIndex]?.startIndex ?? target.totalChars;
}

/**
 * 用一段录音的最终 details 校准“已经完整背到哪一句”。
 *
 * 实时结果可能比页面晚几秒到达；如果孩子已经背完一两句就停顿了，
 * 仅依赖 realtime_details 会让提示和下一段录音停在前一句。
 * 结束这段录音时，用最终结果把已完整出现的句子补回来。
 */
export function getNextTargetLineFromFinal(params: {
  target: SsecpTarget;
  sessionStartLineIndex: number;
  details: SsecpFinalDetail[];
}): number {
  const { target, sessionStartLineIndex, details } = params;
  const sessionStartCharIndex = getSessionStartCharIndex(
    target,
    sessionStartLineIndex,
  );
  let nextLineIndex = Math.max(0, sessionStartLineIndex);

  while (nextLineIndex < target.lines.length) {
    const line = target.lines[nextLineIndex];
    const allRecognized = line.chars.every((_, charIndex) => {
      const detail = details[line.startIndex - sessionStartCharIndex + charIndex];
      return Boolean(detail) && detail?.dp_type !== 1;
    });
    if (!allRecognized) break;
    nextLineIndex += 1;
  }

  return Math.min(nextLineIndex, target.lines.length);
}
