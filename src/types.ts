export interface PoemLine {
  /** 一句诗，保留行末标点，用于展示；比对时会去掉标点。 */
  text: string;
  /** 这一句的画面提示，帮助学生想起下一句，而不是直接给出原文。 */
  scene: string;
  /**
   * 可选的语音提示文本。
   * 默认朗读每句第一个汉字；遇到多音字时，用同音字保证读音正确。
   */
  voice?: string;
}

/** [学生可能背出的异文（去标点）, 当前采用的课文写法（去标点）] */
export type VariantRule = readonly [from: string, to: string];

export interface Poem {
  id: string;
  title: string;
  author: string;
  dynasty: string;
  lines: PoemLine[];
  /** 统编教材与其它常见版本之间的异文，背出任一版本都算对。 */
  variants?: VariantRule[];
}

export type PoemStatus = 'new' | 'practicing' | 'mastered';

export interface PoemProgress {
  attempts: number;
  bestScore: number;
  lastScore: number;
  lastPracticedAt: string;
  masteredAt?: string;
}

export interface PracticeRecord {
  id: string;
  poemId: string;
  score: number;
  matched: number;
  total: number;
  missing: number;
  wrong: number;
  extra: number;
  createdAt: string;
  /** 是否借助错误反馈、提示或跳过才完成；用于后续家长端/管理端复盘。 */
  assistanceUsed?: boolean;
}

export interface AppData {
  version: 1;
  records: PracticeRecord[];
  progress: Record<string, PoemProgress>;
  totalAttempts: number;
  lastPoemId?: string;
}
