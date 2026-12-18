import { describe, expect, it } from 'vitest';
import { getPoemById } from '../../data/poems';
import { SsecpLiveTracker } from './live';
import { buildSsecpTarget } from './target';
import type { SsecpRealtimeDetail } from './types';

const poem = getPoemById('jingyesi');
if (!poem) throw new Error('missing test poem');
const target = buildSsecpTarget(poem);

function realtimeDetails(
  recognized: (globalIndex: number) => boolean,
  sessionStartLine = 0,
  score = 90,
): SsecpRealtimeDetail[] {
  return target.lines
    .slice(sessionStartLine)
    .flatMap((line) =>
      line.chars.map((char, charIndex) => {
        const globalIndex = line.startIndex + charIndex;
        const isRecognized = recognized(globalIndex);
        return {
          char,
          dp_type: isRecognized ? 0 : 1,
          dur: isRecognized ? 200 : 0,
          score: isRecognized ? score : 0,
          start: isRecognized ? charIndex * 200 : 0,
          end: isRecognized ? (charIndex + 1) * 200 : 0,
        };
      }),
    );
}

describe('SSECP 实时逐字状态', () => {
  it('连续两帧识别到才确认，当前句必须所有字都确认才前进', () => {
    const tracker = new SsecpLiveTracker(target, 0);
    const partial = realtimeDetails((index) => index < 4);

    expect(tracker.ingestRealtime(partial)).toEqual([]);
    expect(tracker.isLineComplete(0)).toBe(false);
    const accepted = tracker.ingestRealtime(partial);
    expect(accepted).toHaveLength(4);
    expect(tracker.findNextLine(0)).toBe(0);

    const all = realtimeDetails(() => true);
    tracker.ingestRealtime(all);
    tracker.ingestRealtime(all);
    expect(tracker.findNextLine(0)).toBe(4);
  });

  it('已经确认的字不会因为之后的重新对齐又变回空白', () => {
    const tracker = new SsecpLiveTracker(target, 0);
    const onlyFirst = realtimeDetails((index) => index === 0);
    tracker.ingestRealtime(onlyFirst);
    tracker.ingestRealtime(onlyFirst);
    expect(tracker.getLineStates(0)[0].accepted).toBe(true);

    const empty = realtimeDetails(() => false);
    tracker.ingestRealtime(empty);
    expect(tracker.getLineStates(0)[0].accepted).toBe(true);
  });

  it('低分只标记发音提醒，不影响已读/通过', () => {
    const tracker = new SsecpLiveTracker(target, 0);
    const lowScore = realtimeDetails(() => true, 0, 50);
    tracker.ingestRealtime(lowScore);
    tracker.ingestRealtime(lowScore);

    expect(tracker.getLineStates(0).every((char) => char.accepted)).toBe(true);
    expect(tracker.getLineStates(0).every((char) => char.lowScore)).toBe(true);
    expect(tracker.findNextLine(0)).toBe(4);
  });

  it('续背段按自己的起始字位映射', () => {
    const tracker = new SsecpLiveTracker(target, 2);
    const partial = realtimeDetails(() => true, 2);
    tracker.ingestRealtime(partial);
    tracker.ingestRealtime(partial);
    expect(tracker.findNextLine(2)).toBe(4);
    expect(tracker.getLineStates(0)).toEqual([]);
  });
});
