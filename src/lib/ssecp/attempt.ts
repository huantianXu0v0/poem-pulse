import type { Poem } from '../../types';
import type {
  AudioScoreBreakdown,
  CharResult,
  ComparisonResult,
  LineResult,
} from '../compare';
import { buildSsecpTarget, type SsecpTarget } from './target';
import type { SsecpFinalDetail, SsecpFinalResult } from './types';

/** 低于这个平均分的句子会进入用户学习记录，供后续家长端/管理端做复盘。 */
export const WEAK_LINE_SCORE = 85;

export interface SsecpCharEvaluation {
  char: string;
  status: 'correct' | 'missing';
  score: number;
  pinyin?: string;
  /** 0 正常、1 漏读、2 重复读。 */
  dpType: number;
}

export interface SsecpLineEvaluation {
  lineIndex: number;
  text: string;
  chars: SsecpCharEvaluation[];
  missingCount: number;
  extraCount: number;
  extraText: string;
  /** 本句平均发音分；漏读按 0 分计入。 */
  score: number;
}

export interface SsecpAttemptEvaluation {
  lines: SsecpLineEvaluation[];
  score: number;
  matched: number;
  total: number;
  missing: number;
  extra: number;
  audioScores: AudioScoreBreakdown;
}

function toScore(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(0, Math.min(100, value))
    : 0;
}

function isMissingDetail(detail: SsecpFinalDetail | undefined): boolean {
  return !detail || detail.dp_type === 1;
}

/**
 * 将一段 SSECP 最终结果中“已完成的诗句”并入整首诗的逐字成绩。
 *
 * 提示（尤其是语音提示）会让页面暂停录音并重新开一段会话，
 * 所以整首结果由多段 SSECP 结果拼接。这里明确按行下标和汉字顺序映射，
 * 不依赖数组里是否包含标点。
 */
export class SsecpAttemptAccumulator {
  readonly target: SsecpTarget;
  private readonly lineEvaluations: Array<SsecpLineEvaluation | null>;
  private fluencySum = 0;
  private fluencyWeight = 0;
  private overallSum = 0;
  private overallWeight = 0;

  constructor(private readonly poem: Poem) {
    this.target = buildSsecpTarget(poem);
    this.lineEvaluations = new Array<SsecpLineEvaluation | null>(
      poem.lines.length,
    ).fill(null);
  }

  recordSegment(params: {
    startLineIndex: number;
    completedLineCount: number;
    finalResult: SsecpFinalResult;
  }): void {
    const { startLineIndex, completedLineCount, finalResult } = params;
    const details = Array.isArray(finalResult.details)
      ? finalResult.details
      : [];
    const firstLine = this.target.lines[startLineIndex];
    if (!firstLine) return;

    const sessionStartCharIndex = firstLine.startIndex;
    const endLine = Math.min(completedLineCount, this.target.lines.length);

    for (let lineIndex = startLineIndex; lineIndex < endLine; lineIndex += 1) {
      const line = this.target.lines[lineIndex];
      const lineStartInSession = line.startIndex - sessionStartCharIndex;
      let missingCount = 0;
      let extraCount = 0;
      let extraText = '';
      let scoreSum = 0;
      const chars: SsecpCharEvaluation[] = [];

      for (let charIndex = 0; charIndex < line.chars.length; charIndex += 1) {
        const detail = details[lineStartInSession + charIndex];
        const char = line.chars[charIndex];
        const missing = isMissingDetail(detail);
        const dpType = detail?.dp_type ?? (missing ? 1 : 0);
        const score = missing ? 0 : toScore(detail?.score);

        chars.push({
          char,
          status: missing ? 'missing' : 'correct',
          score,
          dpType,
          ...(typeof detail?.char === 'string' ? { pinyin: detail.char } : {}),
        });
        scoreSum += score;

        if (missing) {
          missingCount += 1;
        } else if (detail?.dp_type === 2) {
          extraCount += 1;
          extraText += char;
        }
      }

      this.lineEvaluations[lineIndex] = {
        lineIndex,
        text: line.text,
        chars,
        missingCount,
        extraCount,
        extraText,
        score: line.chars.length > 0 ? Math.round(scoreSum / line.chars.length) : 0,
      };
    }

    // 官方分项目前只有整段最终结果。提示/暂停会把录音分成多段，这里按
    // 这一段真正完成的汉字数加权，至少保证单段完整背诵时与官方值一致。
    const completedCharCount = this.target.lines
      .slice(startLineIndex, endLine)
      .reduce((sum, line) => sum + line.chars.length, 0);
    if (completedCharCount > 0) {
      if (typeof finalResult.fluency === 'number' && Number.isFinite(finalResult.fluency)) {
        this.fluencySum += toScore(finalResult.fluency) * completedCharCount;
        this.fluencyWeight += completedCharCount;
      }
      if (typeof finalResult.overall === 'number' && Number.isFinite(finalResult.overall)) {
        this.overallSum += toScore(finalResult.overall) * completedCharCount;
        this.overallWeight += completedCharCount;
      }
    }
  }

  evaluate(): SsecpAttemptEvaluation {
    const lines = this.poem.lines.map((line, lineIndex) => {
      return (
        this.lineEvaluations[lineIndex] ??
        this.createMissingLine(lineIndex, line.text)
      );
    });

    const total = this.target.totalChars;
    let missing = 0;
    let extra = 0;
    let scoreSum = 0;
    for (const line of lines) {
      missing += line.missingCount;
      extra += line.extraCount;
      for (const char of line.chars) scoreSum += char.score;
    }

    const score = total > 0 ? Math.round(scoreSum / total) : 0;
    const matched = lines.reduce(
      (sum, line) =>
        sum + line.chars.filter((char) => char.status === 'correct').length,
      0,
    );
    return {
      lines,
      score,
      matched,
      total,
      missing,
      extra,
      audioScores: {
        pron: score,
        integrity: total > 0 ? Math.round((matched / total) * 100) : 0,
        ...(this.fluencyWeight > 0
          ? { fluency: Math.round(this.fluencySum / this.fluencyWeight) }
          : {}),
        ...(this.overallWeight > 0
          ? { overall: Math.round(this.overallSum / this.overallWeight) }
          : {}),
      },
    };
  }

  private createMissingLine(
    lineIndex: number,
    text: string,
  ): SsecpLineEvaluation {
    const targetLine = this.target.lines[lineIndex];
    const chars = targetLine.chars.map<SsecpCharEvaluation>((char) => ({
      char,
      status: 'missing',
      score: 0,
      dpType: 1,
    }));
    return {
      lineIndex,
      text,
      chars,
      missingCount: chars.length,
      extraCount: 0,
      extraText: '',
      score: 0,
    };
  }
}

export function isWeakLineEvaluation(line: SsecpLineEvaluation): boolean {
  return (
    line.missingCount > 0 ||
    line.extraCount > 0 ||
    line.score < WEAK_LINE_SCORE
  );
}

/**
 * 转成页面现有的结果结构，复用得分环、逐句对照和练习记录。
 * score 由 SSECP 的逐字发音分按汉字权重聚合，适合“分段背诵”场景。
 */
export function ssecpEvaluationToComparison(
  evaluation: SsecpAttemptEvaluation,
  poem: Poem,
): ComparisonResult {
  const lines: LineResult[] = evaluation.lines.map((line) => {
    const chars: CharResult[] = line.chars.map((char) => ({
      char: char.char,
      status: char.status,
      score: char.score,
      ...(char.pinyin ? { pinyin: char.pinyin } : {}),
    }));
    return {
      lineIndex: line.lineIndex,
      text: line.text,
      chars,
      extras: line.extraText,
      missingCount: line.missingCount,
      wrongCount: 0,
      extraCount: line.extraCount,
      misplaced: false,
      score: line.score,
    };
  });

  const wrong = 0;
  const distance = evaluation.missing + wrong + evaluation.extra;

  return {
    score: evaluation.score,
    distance,
    matched: evaluation.matched,
    total: evaluation.total,
    inputChars: evaluation.total,
    missing: evaluation.missing,
    wrong,
    extra: evaluation.extra,
    lines,
    normalizedInput: buildSsecpTarget(poem).lines
      .map((line) => line.chars.join(''))
      .join(''),
    orderIssues: 0,
    isPerfect:
      evaluation.total > 0 &&
      evaluation.missing === 0 &&
      wrong === 0 &&
      evaluation.extra === 0,
    source: 'ssecp',
    audioScores: evaluation.audioScores,
  };
}
