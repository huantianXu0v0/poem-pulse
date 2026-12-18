import { describe, expect, it } from 'vitest';
import { getPoemById } from '../../data/poems';
import {
  SsecpAttemptAccumulator,
  isWeakLineEvaluation,
  ssecpEvaluationToComparison,
} from './attempt';
import { buildSsecpTarget } from './target';
import type { SsecpFinalDetail } from './types';

const poem = getPoemById('jingyesi');
if (!poem) throw new Error('missing test poem');
const target = buildSsecpTarget(poem);

function finalDetailsForLines(params: {
  startLineIndex: number;
  completedLineCount: number;
  score?: number;
}): SsecpFinalDetail[] {
  const { startLineIndex, completedLineCount, score = 95 } = params;
  const completedEndChar =
    target.lines[completedLineCount - 1]?.endIndex ?? -1;
  return target.lines
    .slice(startLineIndex)
    .flatMap((line) =>
      line.chars.map((char, charIndex) => {
        const globalIndex = line.startIndex + charIndex;
        const recognized = globalIndex <= completedEndChar;
        return {
          chn_char: char,
          char: 'pinyin',
          ...(recognized ? {} : { dp_type: 1 }),
          score: recognized ? score : 0,
          dur: recognized ? 200 : 0,
          start: recognized ? (globalIndex - target.lines[startLineIndex].startIndex) * 200 : 0,
          end: recognized
            ? (globalIndex - target.lines[startLineIndex].startIndex + 1) * 200
            : 0,
        };
      }),
    );
}

describe('SSECP 分段结果合并', () => {
  it('把两段录音的逐字成绩拼成整首诗', () => {
    const accumulator = new SsecpAttemptAccumulator(poem);
    accumulator.recordSegment({
      startLineIndex: 0,
      completedLineCount: 2,
      finalResult: { details: finalDetailsForLines({ startLineIndex: 0, completedLineCount: 2 }) },
    });
    accumulator.recordSegment({
      startLineIndex: 2,
      completedLineCount: 4,
      finalResult: { details: finalDetailsForLines({ startLineIndex: 2, completedLineCount: 4 }) },
    });

    const evaluation = accumulator.evaluate();
    expect(evaluation.score).toBe(95);
    expect(evaluation.missing).toBe(0);
    expect(evaluation.extra).toBe(0);
    expect(evaluation.matched).toBe(20);
    expect(evaluation.lines).toHaveLength(4);
    expect(evaluation.audioScores.pron).toBe(95);
    expect(evaluation.audioScores.integrity).toBe(100);

    const comparison = ssecpEvaluationToComparison(evaluation, poem);
    expect(comparison.source).toBe('ssecp');
    expect(comparison.missing).toBe(0);
    expect(comparison.wrong).toBe(0);
    expect(comparison.lines[2].chars.map((char) => char.char).join('')).toBe(
      '举头望明月',
    );
  });

  it('漏读和重复会进入结果统计，而不是伪装成文本错字', () => {
    const details = finalDetailsForLines({ startLineIndex: 0, completedLineCount: 4 });
    details[0] = {
      ...details[0],
      dp_type: 1,
      score: 0,
      dur: 0,
      start: 0,
      end: 0,
    };
    details[7] = { ...details[7], dp_type: 2, score: 80 };

    const accumulator = new SsecpAttemptAccumulator(poem);
    accumulator.recordSegment({
      startLineIndex: 0,
      completedLineCount: 4,
      finalResult: { details },
    });
    const evaluation = accumulator.evaluate();

    expect(evaluation.missing).toBe(1);
    expect(evaluation.extra).toBe(1);
    expect(evaluation.lines[0].missingCount).toBe(1);
    expect(evaluation.lines[1].extraCount).toBe(1);

    const comparison = ssecpEvaluationToComparison(evaluation, poem);
    expect(comparison.wrong).toBe(0);
    expect(comparison.lines[0].chars[0].status).toBe('missing');
  });

  it('没有录到的句子按漏读补齐', () => {
    const accumulator = new SsecpAttemptAccumulator(poem);
    const evaluation = accumulator.evaluate();
    expect(evaluation.score).toBe(0);
    expect(evaluation.missing).toBe(20);
    expect(evaluation.lines.every((line) => line.score === 0)).toBe(true);
  });

  it('低于阈值或含漏读的句子标记为需要复盘', () => {
    const accumulator = new SsecpAttemptAccumulator(poem);
    accumulator.recordSegment({
      startLineIndex: 0,
      completedLineCount: 4,
      finalResult: {
        details: finalDetailsForLines({ startLineIndex: 0, completedLineCount: 4, score: 80 }),
      },
    });
    const evaluation = accumulator.evaluate();
    expect(isWeakLineEvaluation(evaluation.lines[0])).toBe(true);
  });

  it('分项成绩保留 SSECP 官方综合分和流利度，并按完成内容加权', () => {
    const accumulator = new SsecpAttemptAccumulator(poem);
    accumulator.recordSegment({
      startLineIndex: 0,
      completedLineCount: 2,
      finalResult: {
        details: finalDetailsForLines({ startLineIndex: 0, completedLineCount: 2 }),
        overall: 80,
        fluency: 70,
      },
    });
    accumulator.recordSegment({
      startLineIndex: 2,
      completedLineCount: 4,
      finalResult: {
        details: finalDetailsForLines({ startLineIndex: 2, completedLineCount: 4 }),
        overall: 94,
        fluency: 90,
      },
    });

    const evaluation = accumulator.evaluate();
    const comparison = ssecpEvaluationToComparison(evaluation, poem);
    expect(comparison.audioScores).toMatchObject({
      pron: 95,
      integrity: 100,
      overall: 87,
      fluency: 80,
    });
  });
});
