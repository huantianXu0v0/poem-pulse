import type { SsecpTarget } from './target';
import type { SsecpFinalDetail, SsecpRealtimeDetail } from './types';

/**
 * 实时结果偶尔会先“识别到”某个字，又在下一次结果里把它改回漏读。
 * 连续两帧都识别到之后才填入字框，既能避开这种抖动，也不会让正确的字
 * 因为引擎重新对齐而变回空白。
 */
export const STABLE_RECOGNITION_FRAMES = 2;

/** 低于这个分数的已读字只做发音提醒，不参与漏读/读错判断。 */
export const LOW_CHAR_SCORE_THRESHOLD = 60;

export interface SsecpLiveCharState {
  char: string;
  accepted: boolean;
  lowScore: boolean;
}

function isRealtimeRecognized(
  detail: SsecpRealtimeDetail | undefined,
): boolean {
  if (!detail) return false;
  return (detail.dp_type ?? 0) !== 1 && (detail.end ?? 0) > 0;
}

function isFinalRecognized(detail: SsecpFinalDetail | undefined): boolean {
  return Boolean(detail) && detail?.dp_type !== 1;
}

/**
 * 一段 SSECP 录音期间的实时逐字状态。
 *
 * 规则：
 *   - 一个字连续 STABLE_RECOGNITION_FRAMES 帧被识别，就永久标记为“已读”；
 *   - 已读不会因为引擎后续的临时重排而回退；
 *   - 当前句必须所有参考字都“已读”才通过；
 *   - 低分只影响发音提醒，不影响“已读”。
 *
 * 每开一段新录音都会创建一个新实例：提示/暂停后从当前句重新开始，
 * 新一段必须重新把当前句读完整，视觉上也从空字框开始。
 */
export class SsecpLiveTracker {
  private readonly accepted: boolean[];
  private readonly recognizedStreak: number[];
  private readonly latestScore: Array<number | null>;

  constructor(
    readonly target: SsecpTarget,
    readonly sessionStartLineIndex: number,
  ) {
    this.accepted = new Array<boolean>(target.totalChars).fill(false);
    this.recognizedStreak = new Array<number>(target.totalChars).fill(0);
    this.latestScore = new Array<number | null>(target.totalChars).fill(null);
  }

  private get sessionStartCharIndex(): number {
    return this.target.lines[this.sessionStartLineIndex]?.startIndex ?? this.target.totalChars;
  }

  private updateRecognizedScore(index: number, rawScore: unknown): void {
    if (typeof rawScore === 'number' && Number.isFinite(rawScore)) {
      this.latestScore[index] = Math.max(0, Math.min(100, rawScore));
    }
  }

  /** 合并一帧实时结果，返回这一帧新确认的汉字下标。 */
  ingestRealtime(details: SsecpRealtimeDetail[]): number[] {
    const newlyAccepted: number[] = [];
    const offset = this.sessionStartCharIndex;

    for (let index = offset; index < this.target.totalChars; index += 1) {
      const detail = details[index - offset];
      const recognized = isRealtimeRecognized(detail);

      if (this.accepted[index]) {
        if (recognized) this.updateRecognizedScore(index, detail?.score);
        continue;
      }

      if (!recognized) {
        this.recognizedStreak[index] = 0;
        continue;
      }

      this.recognizedStreak[index] += 1;
      this.updateRecognizedScore(index, detail?.score);
      if (this.recognizedStreak[index] >= STABLE_RECOGNITION_FRAMES) {
        this.accepted[index] = true;
        newlyAccepted.push(index);
      }
    }

    return newlyAccepted;
  }

  /**
   * 用最终结果补齐实时阶段没来得及确认的字。
   * 最终 details 比实时少（没有 end 字段），所以只看 dp_type。
   */
  ingestFinal(details: SsecpFinalDetail[]): number[] {
    const newlyAccepted: number[] = [];
    const offset = this.sessionStartCharIndex;

    for (let index = offset; index < this.target.totalChars; index += 1) {
      if (this.accepted[index]) continue;
      const detail = details[index - offset];
      if (!isFinalRecognized(detail)) continue;
      this.accepted[index] = true;
      this.updateRecognizedScore(index, detail?.score);
      newlyAccepted.push(index);
    }

    return newlyAccepted;
  }

  isLineComplete(lineIndex: number): boolean {
    const line = this.target.lines[lineIndex];
    if (!line) return true;
    return line.chars.every((_, charIndex) => this.accepted[line.startIndex + charIndex]);
  }

  /**
   * 当前句以及后续连续完整的句子推进到哪一句。
   * 当前句没有全部识别到时绝不越过它。
   */
  findNextLine(currentLineIndex: number): number {
    let nextLineIndex = Math.max(0, currentLineIndex);
    while (nextLineIndex < this.target.lines.length) {
      if (!this.isLineComplete(nextLineIndex)) break;
      nextLineIndex += 1;
    }
    return nextLineIndex;
  }

  getLineStates(lineIndex: number): SsecpLiveCharState[] {
    const line = this.target.lines[lineIndex];
    if (!line || lineIndex < this.sessionStartLineIndex) return [];
    return line.chars.map((char, charIndex) => {
      const globalIndex = line.startIndex + charIndex;
      const score = this.latestScore[globalIndex];
      return {
        char,
        accepted: this.accepted[globalIndex],
        lowScore:
          this.accepted[globalIndex] &&
          score !== null &&
          score < LOW_CHAR_SCORE_THRESHOLD,
      };
    });
  }

  getLineStateSignature(lineIndex: number): string {
    return this.getLineStates(lineIndex)
      .map((state) => `${state.accepted ? 1 : 0}${state.lowScore ? 1 : 0}`)
      .join('');
  }

  getPendingLineIndexes(lineIndex: number): number[] {
    return this.getLineStates(lineIndex).flatMap((state, index) =>
      state.accepted ? [] : [index],
    );
  }
}
