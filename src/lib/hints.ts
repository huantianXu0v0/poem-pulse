import type { Poem, PoemLine } from '../types';
import { normalizeHan, normalizeRecitation } from './text';

function editDistance(a: string, b: string): number {
  const rows = a.length;
  const columns = b.length;
  let previous = Array.from({ length: columns + 1 }, (_, index) => index);

  for (let i = 1; i <= rows; i += 1) {
    const current = new Array<number>(columns + 1).fill(0);
    current[0] = i;
    for (let j = 1; j <= columns; j += 1) {
      const substitution = previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1);
      current[j] = Math.min(substitution, previous[j] + 1, current[j - 1] + 1);
    }
    previous = current;
  }

  return previous[columns];
}

/**
 * 找出“下一句”在诗中的下标。
 *
 * 以学生当前输入的进度为准：尽量把已经“背到”的句子视为已完成，
 * 允许少量背错（不超过已背字数的约 15%），但要求输入长度至少达到对应诗句的长度。
 * 这样即使前面有一两个错字，提示也会继续跟着学生往下走；
 * 如果只输入了某句的一大半，提示仍停留在这一句，而不是提前跳到下一句。
 * 返回 -1 表示整首诗都已经背到。
 */
export function findHintLineIndex(poem: Poem, rawInput: string): number {
  const input = normalizeRecitation(rawInput, poem.variants);
  let expectedPrefix = '';

  for (let i = 0; i < poem.lines.length; i += 1) {
    expectedPrefix += normalizeHan(poem.lines[i].text);

    // 还没有打到这一句应有的长度：说明这一句只背了一部分，提示仍停在这里。
    if (input.length < expectedPrefix.length) return i;

    const allowedMistakes = Math.max(1, Math.floor(expectedPrefix.length * 0.15));
    const typedPrefix = input.slice(0, expectedPrefix.length);
    if (editDistance(expectedPrefix, typedPrefix) > allowedMistakes) return i;
  }

  return -1;
}

const HAN_CHARACTER = /\p{Script=Han}/u;

function fromFirstHan(text: string): string {
  const match = HAN_CHARACTER.exec(text);
  return match ? text.slice(match.index).trim() : '';
}

/**
 * 取出“当前句已经识别出来、但还没确认”的文字。
 *
 * 识别中会把“已确认输入 + 临时结果”放在一起推进当前句，所以临时结果里可能已经包含
 * 前一两句。这里按已经完成的句子裁掉前面的汉字，只留下当前句的尾巴，
 * 避免它和上方已经显示的上下文重复。
 */
export function getPendingLineText(
  poem: Poem,
  liveText: string,
  targetIndex: number,
): string {
  if (targetIndex < 0) return '';

  const completedHanCount = poem.lines
    .slice(0, targetIndex)
    .reduce((sum, line) => sum + normalizeHan(line.text).length, 0);

  if (completedHanCount === 0) return fromFirstHan(liveText);

  let seen = 0;
  for (let index = 0; index < liveText.length; index += 1) {
    if (!HAN_CHARACTER.test(liveText[index])) continue;
    seen += 1;
    if (seen === completedHanCount) {
      return fromFirstHan(liveText.slice(index + 1));
    }
  }

  return '';
}

export function getFirstChar(line: PoemLine): string {
  return normalizeHan(line.text).charAt(0);
}

/**
 * 语音提示实际朗读的文字。
 * 多音字在单字朗读时容易被读错，数据里可用 voice 配置同音字纠正。
 */
export function getVoiceHintText(line: PoemLine): string {
  return line.voice || getFirstChar(line);
}

export function countPoemChars(poem: Poem): number {
  return poem.lines.reduce((sum, line) => sum + normalizeHan(line.text).length, 0);
}

/** 诗库卡片上的开篇预览：前两句，带原来的标点。 */
export function getOpening(poem: Poem): string {
  return poem.lines
    .slice(0, 2)
    .map((line) => line.text)
    .join('')
    .replace(/[，,]$/, '，');
}
