import type { PoemLine } from '../types';

/** 简写诗行数据；voice 只在首字为多音字等需要纠正读音时填写。 */
export function L(text: string, scene: string, voice?: string): PoemLine {
  return voice ? { text, scene, voice } : { text, scene };
}
