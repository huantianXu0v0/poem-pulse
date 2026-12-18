import type { ComparisonResult, LineResult } from '../compare';

export interface LineProcessMeta {
  hadError?: boolean;
  usedHint?: boolean;
  skipped?: boolean;
  errorCharIndexes?: number[];
}

export type LineProcessMetaMap = Record<number, LineProcessMeta>;

function mergeErrorPositions(
  previous: number[] | undefined,
  next: number[] | undefined,
): number[] | undefined {
  if (!previous && !next) return undefined;
  return Array.from(new Set([...(previous ?? []), ...(next ?? [])])).sort(
    (a, b) => a - b,
  );
}

/**
 * 把“过程中曾经读错 / 用过提示 / 跳过”的事实合并到 SSECP 最终结果里。
 *
 * SSECP 的最终 details 只看最后一次（或最终对齐）能否识别到字，重读正确后
 * 会恢复为正确。这个合并层负责保留过程中发生过的提醒/提示事实，因此需要
 * 单独标记，不能只依赖最终分数。
 */
export function mergeLineProcessMetadata(
  comparison: ComparisonResult,
  meta: LineProcessMetaMap,
): ComparisonResult {
  const lines: LineResult[] = comparison.lines.map((line) => {
    const lineMeta = meta[line.lineIndex];
    if (!lineMeta) return line;
    const errorCharIndexes = mergeErrorPositions(
      line.errorCharIndexes,
      lineMeta.errorCharIndexes,
    );
    return {
      ...line,
      ...(lineMeta.hadError ? { hadError: true } : {}),
      ...(lineMeta.usedHint ? { usedHint: true } : {}),
      ...(lineMeta.skipped ? { skipped: true } : {}),
      ...(errorCharIndexes ? { errorCharIndexes } : {}),
    };
  });

  const assistanceUsed =
    Boolean(comparison.assistanceUsed) ||
    lines.some((line) => line.hadError || line.usedHint || line.skipped);

  return { ...comparison, lines, assistanceUsed };
}
