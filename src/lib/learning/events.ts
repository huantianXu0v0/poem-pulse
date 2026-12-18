import type { HintMode } from '../hintModes';

/**
 * 用户级学习事件。
 *
 * 这些事件不依赖“当前设备”的练习记录，而是以 userId 为第一维度，
 * 后续可以直接同步到家长端 / 管理端的后台数据库。
 * 事件只追加、不修改，便于审计和按时间回放。
 */

interface LearningEventBase {
  id: string;
  userId: string;
  poemId: string;
  poemTitle: string;
  lineIndex: number;
  lineText: string;
  createdAt: string;
  /** 预留：同一次背诵生成的关联 ID，后续家长端可以把事件串成一次练习。 */
  attemptId?: string;
}

export type LearningEvent =
  | (LearningEventBase & {
      type: 'pause_detected';
      durationMs: number;
      trigger: 'silence' | 'no-progress';
    })
  | (LearningEventBase & {
      type: 'hint_opened';
      source: 'auto' | 'manual';
      /** 新版提示先展开图标选择框，尚未选中模式时可以为空。 */
      initialMode?: HintMode;
    })
  | (LearningEventBase & {
      type: 'hint_used';
      mode: HintMode;
    })
  | (LearningEventBase & {
      type: 'line_revealed';
      reason: 'all_hint_modes_used';
    })
  | (LearningEventBase & {
      type: 'line_low_score';
      score: number;
      missing: number;
      extra: number;
    })
  | (LearningEventBase & {
      type: 'line_error';
      /** 错误反馈确认时还不认识的句内字位（0-based）。 */
      positions: number[];
      reason: 'silence' | 'no-progress';
    })
  | (LearningEventBase & {
      type: 'line_skipped';
    });

export type LearningEventType = LearningEvent['type'];

export const LEARNING_EVENT_TYPES: readonly LearningEventType[] = [
  'pause_detected',
  'hint_opened',
  'hint_used',
  'line_revealed',
  'line_low_score',
  'line_error',
  'line_skipped',
];

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
  ? Omit<T, K>
  : never;

export type LearningEventInput = DistributiveOmit<
  LearningEvent,
  'id' | 'userId' | 'createdAt'
>;

export interface LearningEventQuery {
  userId?: string;
  poemId?: string;
  lineIndex?: number;
  types?: LearningEventType[];
  since?: string;
  limit?: number;
}
