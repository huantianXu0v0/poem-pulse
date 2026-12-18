import type { Poem } from '../types';
import { normalizeHan, normalizeRecitation } from './text';

export type CharStatus = 'correct' | 'wrong' | 'missing';

export interface AudioScoreBreakdown {
  /** SSECP 发音分（未做结构化语音评测时为空）。 */
  pron?: number;
  /** 完整度：整首诗中已识别到的参考字占比。 */
  integrity?: number;
  /** 流利度：SSECP 分段成绩按有效朗读内容加权汇总。 */
  fluency?: number;
  /** SSECP 官方综合分（预留展示/同步用）。 */
  overall?: number;
}

export interface CharResult {
  char: string;
  status: CharStatus;
  /** 学生实际写出的字，仅 status 为 wrong 时有值。 */
  actual?: string;
  /** 语音评测时，SSECP 对这个字的发音评分（0–100）。 */
  score?: number;
  /** 语音评测时，SSECP 给出的拼音。 */
  pinyin?: string;
}

export interface LineResult {
  lineIndex: number;
  text: string;
  chars: CharResult[];
  /** 这一句附近多背出来的字（已按顺序拼接）。 */
  extras: string;
  missingCount: number;
  wrongCount: number;
  extraCount: number;
  /** 这一句的完整原文出现在输入里的错误位置。 */
  misplaced: boolean;
  /** 语音评测时，这一句的平均发音分（0–100）。 */
  score?: number;
  /** 过程记录：这一句是否曾经被错误反馈提醒过，即使后来读对了。 */
  hadError?: boolean;
  /** 过程记录：这一句是否使用过提示。 */
  usedHint?: boolean;
  /** 过程记录：这一句是否被手动跳过。 */
  skipped?: boolean;
  /** 过程记录：曾确认的漏读/读错位置（句内 0-based 下标）。 */
  errorCharIndexes?: number[];
}

export interface ComparisonResult {
  /** 0–100 的综合得分，按最小编辑距离计算。 */
  score: number;
  distance: number;
  matched: number;
  total: number;
  inputChars: number;
  missing: number;
  wrong: number;
  extra: number;
  lines: LineResult[];
  normalizedInput: string;
  /** 完整出现的诗句之间发生了几处顺序颠倒。 */
  orderIssues: number;
  isPerfect: boolean;
  /** 结果来源：文本比对或阿里云语音评测。 */
  source?: 'text' | 'ssecp';
  /** SSECP 返回的分项成绩，文本核对时不存在。 */
  audioScores?: AudioScoreBreakdown;
  /** 过程记录：是否有句子借助错误反馈/提示/跳过才通过。 */
  assistanceUsed?: boolean;
}

type AlignOp =
  | { kind: 'match'; expected: string; actual: string }
  | { kind: 'wrong'; expected: string; actual: string }
  | { kind: 'missing'; expected: string }
  | { kind: 'extra'; actual: string };

function alignCharacters(expected: string, actual: string): AlignOp[] {
  const rows = expected.length;
  const columns = actual.length;
  const dp: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array<number>(columns + 1).fill(0),
  );

  for (let i = 0; i <= rows; i += 1) dp[i][0] = i;
  for (let j = 0; j <= columns; j += 1) dp[0][j] = j;

  for (let i = 1; i <= rows; i += 1) {
    for (let j = 1; j <= columns; j += 1) {
      const substitutionCost = expected[i - 1] === actual[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j - 1] + substitutionCost,
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
      );
    }
  }

  let i = rows;
  let j = columns;
  const reversed: AlignOp[] = [];

  while (i > 0 || j > 0) {
    if (
      i > 0 &&
      j > 0 &&
      expected[i - 1] === actual[j - 1] &&
      dp[i][j] === dp[i - 1][j - 1]
    ) {
      reversed.push({
        kind: 'match',
        expected: expected[i - 1],
        actual: actual[j - 1],
      });
      i -= 1;
      j -= 1;
      continue;
    }

    if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      reversed.push({
        kind: 'wrong',
        expected: expected[i - 1],
        actual: actual[j - 1],
      });
      i -= 1;
      j -= 1;
      continue;
    }

    if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      reversed.push({ kind: 'missing', expected: expected[i - 1] });
      i -= 1;
      continue;
    }

    reversed.push({ kind: 'extra', actual: actual[j - 1] });
    j -= 1;
  }

  return reversed.reverse();
}

/**
 * 比对一首诗的完整背诵结果。
 *
 * 判分采用 Levenshtein 最小编辑距离：
 *   - 漏字 / 错字 / 多字各算一处编辑；
 *   - 得分 = 1 - 编辑距离 / 原诗与学生输入中较长者的长度；
 *   - 标点、空格不参与计算；常见异文会先按诗目规则归一化。
 */
export function compareRecitation(poem: Poem, rawInput: string): ComparisonResult {
  const canonicalInput = normalizeRecitation(rawInput, poem.variants);
  const normalizedLines = poem.lines.map((line) => normalizeHan(line.text));
  const expected = normalizedLines.join('');

  const lineIndexByOffset: number[] = [];
  normalizedLines.forEach((line, lineIndex) => {
    for (let i = 0; i < line.length; i += 1) lineIndexByOffset.push(lineIndex);
  });

  const ops = alignCharacters(expected, canonicalInput);
  const lineResults: LineResult[] = poem.lines.map((line, lineIndex) => ({
    lineIndex,
    text: line.text,
    chars: [],
    extras: '',
    missingCount: 0,
    wrongCount: 0,
    extraCount: 0,
    misplaced: false,
  }));

  let expectedOffset = 0;
  let matched = 0;
  let missing = 0;
  let wrong = 0;
  let extra = 0;

  for (const op of ops) {
    if (op.kind === 'extra') {
      extra += 1;
      const lineIndex =
        expectedOffset === 0
          ? 0
          : lineIndexByOffset[expectedOffset - 1] ?? lineResults.length - 1;
      const target = lineResults[lineIndex];
      if (target) {
        target.extras += op.actual;
        target.extraCount += 1;
      }
      continue;
    }

    const lineIndex = lineIndexByOffset[expectedOffset];
    const target = lineResults[lineIndex];
    expectedOffset += 1;
    if (!target) continue;

    if (op.kind === 'match') {
      matched += 1;
      target.chars.push({ char: op.expected, status: 'correct' });
    } else if (op.kind === 'wrong') {
      wrong += 1;
      target.wrongCount += 1;
      target.chars.push({
        char: op.expected,
        status: 'wrong',
        actual: op.actual,
      });
    } else {
      missing += 1;
      target.missingCount += 1;
      target.chars.push({ char: op.expected, status: 'missing' });
    }
  }

  // 顺序提醒：完整出现在输入里的诗句，如果出现位置与原文顺序相反，就记一处颠倒。
  const positions = normalizedLines.map((line) => (line ? canonicalInput.indexOf(line) : -1));
  const misplacedLines = new Set<number>();
  let orderIssues = 0;
  for (let i = 0; i < positions.length; i += 1) {
    for (let j = i + 1; j < positions.length; j += 1) {
      if (positions[i] !== -1 && positions[j] !== -1 && positions[i] > positions[j]) {
        orderIssues += 1;
        misplacedLines.add(i);
        misplacedLines.add(j);
      }
    }
  }
  for (const lineIndex of misplacedLines) {
    const line = lineResults[lineIndex];
    if (line) line.misplaced = true;
  }

  const distance = missing + wrong + extra;
  const denominator = Math.max(expected.length, canonicalInput.length);
  const score =
    denominator === 0
      ? 0
      : Math.max(0, Math.min(100, Math.round((1 - distance / denominator) * 100)));

  return {
    score,
    distance,
    matched,
    total: expected.length,
    inputChars: canonicalInput.length,
    missing,
    wrong,
    extra,
    lines: lineResults,
    normalizedInput: canonicalInput,
    orderIssues,
    isPerfect: expected.length > 0 && distance === 0 && canonicalInput.length > 0,
  };
}
