import { describe, expect, it } from 'vitest';
import { getPoemById, poems } from '../data/poems';
import { compareRecitation } from './compare';
import {
  findHintLineIndex,
  getOpening,
  getPendingLineText,
  getVoiceHintText,
} from './hints';
import { normalizeHan } from './text';

function poem(id: string) {
  const found = getPoemById(id);
  if (!found) throw new Error(`missing poem: ${id}`);
  return found;
}

const jingyesi = poem('jingyesi');
const shanxing = poem('shanxing');

describe('normalizeHan', () => {
  it('去掉标点、空格、数字和拉丁字母，只留汉字', () => {
    expect(normalizeHan('床前 明月光！\n 123 abc，疑是地上霜。')).toBe('床前明月光疑是地上霜');
  });
});

describe('compareRecitation', () => {
  it('每一首诗照原文输入都能拿到满分', () => {
    for (const item of poems) {
      const text = item.lines.map((line) => line.text).join('');
      expect(compareRecitation(item, text).score, item.id).toBe(100);
    }
  });

  it('整首背对时得 100 分', () => {
    const result = compareRecitation(
      jingyesi,
      '床前明月光，疑是地上霜。举头望明月，低头思故乡。',
    );
    expect(result.score).toBe(100);
    expect(result.matched).toBe(20);
    expect(result.total).toBe(20);
    expect(result.missing).toBe(0);
    expect(result.wrong).toBe(0);
    expect(result.extra).toBe(0);
    expect(result.isPerfect).toBe(true);
    expect(result.lines.every((line) => line.chars.every((char) => char.status === 'correct'))).toBe(
      true,
    );
  });

  it('漏一个字会定位到对应诗句', () => {
    const result = compareRecitation(
      jingyesi,
      '床前明月，疑是地上霜。举头望明月，低头思故乡。',
    );
    expect(result.score).toBe(95);
    expect(result.missing).toBe(1);
    expect(result.matched).toBe(19);
    expect(result.lines[0].missingCount).toBe(1);
    expect(result.lines[0].chars[4]).toMatchObject({ char: '光', status: 'missing' });
  });

  it('错字会显示原文和学生实际写出的字', () => {
    const result = compareRecitation(
      jingyesi,
      '床前明月光，疑是地上双。举头望明月，低头思故乡。',
    );
    expect(result.score).toBe(95);
    expect(result.wrong).toBe(1);
    expect(result.lines[1].wrongCount).toBe(1);
    expect(result.lines[1].chars[4]).toEqual({
      char: '霜',
      status: 'wrong',
      actual: '双',
    });
  });

  it('多写、重复的字会单独统计并扣分', () => {
    const result = compareRecitation(
      jingyesi,
      '床前明月光光，疑是地上霜。举头望明月，低头思故乡。',
    );
    expect(result.extra).toBe(1);
    expect(result.inputChars).toBe(21);
    expect(result.score).toBe(95);
    expect(result.missing).toBe(0);
    expect(result.wrong).toBe(0);
    expect(result.lines[0].extraCount).toBe(1);
    expect(result.lines[0].extras).toBe('光');
  });

  it('标点、空格和换行不影响判分', () => {
    const result = compareRecitation(
      jingyesi,
      '床前明月光\n\n疑是地上霜，举头望明月    低头思故乡',
    );
    expect(result.isPerfect).toBe(true);
  });

  it('整句背诵顺序颠倒时会扣分并给出顺序提醒', () => {
    const result = compareRecitation(
      jingyesi,
      '疑是地上霜。床前明月光。举头望明月，低头思故乡。',
    );
    expect(result.score).toBeLessThan(100);
    expect(result.orderIssues).toBe(1);
    expect(result.lines[0].misplaced).toBe(true);
    expect(result.lines[1].misplaced).toBe(true);
  });

  it('常见异文按课文写法归一化后可以得满分', () => {
    const result = compareRecitation(
      shanxing,
      '远上寒山石径斜，白云深处有人家。停车坐爱枫林晚，霜叶红于二月花。',
    );
    expect(result.isPerfect).toBe(true);
    expect(result.score).toBe(100);
    expect(result.lines[1].chars.some((char) => char.status === 'wrong')).toBe(false);
  });

  it('每一条异文规则都能替代对应的课文写法', () => {
    for (const item of poems) {
      if (!item.variants) continue;
      const canonicalText = item.lines.map((line) => normalizeHan(line.text)).join('');
      for (const [from, to] of item.variants) {
        const alternate = canonicalText.split(normalizeHan(to)).join(normalizeHan(from));
        expect(alternate, `${item.id} variant ${from}`).not.toBe(canonicalText);
        const result = compareRecitation(item, alternate);
        expect(result.isPerfect, `${item.id} variant ${from}`).toBe(true);
      }
    }
  });

  it('空输入得 0 分且不会报错', () => {
    const result = compareRecitation(jingyesi, '');
    expect(result.score).toBe(0);
    expect(result.matched).toBe(0);
    expect(result.missing).toBe(20);
  });
});

describe('提示定位', () => {
  it('随着输入逐句推进到下一句', () => {
    expect(findHintLineIndex(jingyesi, '')).toBe(0);
    expect(findHintLineIndex(jingyesi, '床前')).toBe(0);
    expect(findHintLineIndex(jingyesi, '床前明月光')).toBe(1);
    expect(findHintLineIndex(jingyesi, '床前明月光，疑是地上霜。')).toBe(2);
    expect(findHintLineIndex(jingyesi, '床前明月光疑是地上霜举头望明月')).toBe(3);
    expect(
      findHintLineIndex(jingyesi, '床前明月光疑是地上霜举头望明月低头思故乡'),
    ).toBe(-1);
  });

  it('前面背错一两个字时提示仍跟着往下走', () => {
    expect(findHintLineIndex(jingyesi, '床前明月光疑是地上双')).toBe(2);
    expect(findHintLineIndex(jingyesi, '床前明月光疑是地上双举头望明月')).toBe(3);
    expect(findHintLineIndex(jingyesi, '床前明月光疑是地上双举头望明月低头思故')).toBe(3);
  });

  it('只背了句子的前半段时提示不会提前跳到下一句', () => {
    expect(findHintLineIndex(jingyesi, '床前明月光疑是地上')).toBe(1);
    expect(findHintLineIndex(jingyesi, '床前明月光疑是')).toBe(1);
  });

  it('带标点、换行和常见异文时也能正确定位', () => {
    expect(findHintLineIndex(shanxing, '远上寒山石径斜，')).toBe(1);
    expect(findHintLineIndex(shanxing, '远上寒山石径斜，白云深处有人家。')).toBe(2);
    expect(findHintLineIndex(shanxing, '远上寒山石径斜白云生处有人家停车坐爱枫林晚霜叶红于二月花')).toBe(
      -1,
    );
  });

  it('识别中的临时文字只保留当前句的尾巴', () => {
    const live = '床前明月光，疑是地上霜。举头望明';
    expect(findHintLineIndex(jingyesi, live)).toBe(2);
    expect(getPendingLineText(jingyesi, live, 2)).toBe('举头望明');
    expect(getPendingLineText(jingyesi, '床前明月光，疑是地上霜。', 2)).toBe('');
    expect(getPendingLineText(jingyesi, '床前', 0)).toBe('床前');
    expect(
      getPendingLineText(jingyesi, '床前明月光疑是地上霜举头望明月低头思故乡', -1),
    ).toBe('');
  });

  it('会给出开篇预览和正确的首字', () => {
    expect(getOpening(jingyesi)).toBe('床前明月光，疑是地上霜。');
    expect(getVoiceHintText(jingyesi.lines[0])).toBe('床');
    expect(getVoiceHintText(poem('zaofabaidicheng').lines[0])).toBe('招');
  });
});
