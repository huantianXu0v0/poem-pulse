import { describe, expect, it } from 'vitest';
import { getPoemById, poems } from './poems';
import { normalizeHan } from '../lib/text';

describe('诗词数据', () => {
  it('包含课标推荐的 75 首古诗，且编号唯一', () => {
    expect(poems).toHaveLength(75);
    expect(new Set(poems.map((poem) => poem.id)).size).toBe(75);
  });

  it('每首诗都有标题、作者、朝代和带标点的诗句', () => {
    for (const poem of poems) {
      expect(poem.title.trim().length, poem.id).toBeGreaterThan(0);
      expect(poem.author.trim().length, poem.id).toBeGreaterThan(0);
      expect(poem.dynasty.trim().length, poem.id).toBeGreaterThan(0);
      expect(poem.lines.length, poem.id).toBeGreaterThan(0);

      for (const line of poem.lines) {
        expect(normalizeHan(line.text).length, `${poem.id}: ${line.text}`).toBeGreaterThan(0);
        expect(/[，。？！]$/.test(line.text), `${poem.id}: ${line.text}`).toBe(true);
        expect(line.scene.trim().length, `${poem.id}: ${line.text}`).toBeGreaterThan(0);
      }
    }
  });

  it('诗句提示不能只是把原句重复一遍', () => {
    for (const poem of poems) {
      for (const line of poem.lines) {
        const normalizedLine = normalizeHan(line.text);
        const normalizedScene = normalizeHan(line.scene);
        expect(
          normalizedScene.includes(normalizedLine) && normalizedLine.length > 1,
          `${poem.id} 的提示过于直接：${line.scene}`,
        ).toBe(false);
      }
    }
  });

  it('语音提示采用单字同音字，避免整句朗读泄题', () => {
    for (const poem of poems) {
      for (const line of poem.lines) {
        if (line.voice) {
          expect(normalizeHan(line.voice).length, `${poem.id}: ${line.voice}`).toBe(1);
        }
      }
    }
  });

  it('能通过 id 找到诗，且常见重复诗题不会丢失', () => {
    expect(getPoemById('jingyesi')?.title).toBe('静夜思');
    expect(poems.filter((poem) => poem.title === '凉州词')).toHaveLength(2);
    expect(poems.filter((poem) => poem.title === '绝句')).toHaveLength(2);
  });
});
