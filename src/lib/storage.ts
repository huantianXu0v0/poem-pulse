import type { AppData, PoemProgress, PoemStatus, PracticeRecord } from '../types';
import type { ComparisonResult } from './compare';

export const STORAGE_KEY = 'poem-pulse:v1';
export const MASTERY_SCORE = 90;
export const MAX_RECORDS = 200;

export function createEmptyAppData(): AppData {
  return {
    version: 1,
    records: [],
    progress: {},
    totalAttempts: 0,
  };
}

export function getPoemStatus(progress?: PoemProgress): PoemStatus {
  if (!progress || progress.attempts === 0) return 'new';
  // masteredAt 只由独立完成的达标录音写入；后来靠提醒/提示纠正的高分不会
  // 把这一首误记为“已掌握”。
  return progress.masteredAt ? 'mastered' : 'practicing';
}

export function newRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function loadAppData(): AppData {
  if (typeof window === 'undefined') return createEmptyAppData();

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyAppData();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.version !== 1) return createEmptyAppData();

    const empty = createEmptyAppData();
    return {
      version: 1,
      records: Array.isArray(parsed.records)
        ? (parsed.records as PracticeRecord[])
        : empty.records,
      progress: isRecord(parsed.progress)
        ? (parsed.progress as Record<string, PoemProgress>)
        : empty.progress,
      totalAttempts:
        typeof parsed.totalAttempts === 'number' && parsed.totalAttempts >= 0
          ? parsed.totalAttempts
          : 0,
      ...(typeof parsed.lastPoemId === 'string'
        ? { lastPoemId: parsed.lastPoemId }
        : {}),
    };
  } catch {
    return createEmptyAppData();
  }
}

export function saveAppData(data: AppData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 本地存储不可用（例如隐私模式或空间已满）时，应用仍可继续使用。
  }
}

export interface AttemptOptions {
  now?: string;
  recordId?: string;
}

export function applyAttempt(
  data: AppData,
  poemId: string,
  result: ComparisonResult,
  options: AttemptOptions = {},
): AppData {
  const now = options.now ?? new Date().toISOString();
  const recordId = options.recordId ?? newRecordId();
  const previous = data.progress[poemId];
  const bestScore = Math.max(previous?.bestScore ?? 0, result.score);
  const cleanMastery =
    !result.assistanceUsed && result.score >= MASTERY_SCORE;
  const masteredAt =
    previous?.masteredAt ?? (cleanMastery ? now : undefined);

  const progress: PoemProgress = {
    attempts: (previous?.attempts ?? 0) + 1,
    bestScore,
    lastScore: result.score,
    lastPracticedAt: now,
    ...(masteredAt ? { masteredAt } : {}),
  };

  const record: PracticeRecord = {
    id: recordId,
    poemId,
    score: result.score,
    matched: result.matched,
    total: result.total,
    missing: result.missing,
    wrong: result.wrong,
    extra: result.extra,
    createdAt: now,
    ...(result.assistanceUsed ? { assistanceUsed: true } : {}),
  };

  return {
    ...data,
    records: [record, ...data.records].slice(0, MAX_RECORDS),
    progress: { ...data.progress, [poemId]: progress },
    totalAttempts: data.totalAttempts + 1,
    lastPoemId: poemId,
  };
}

export function clearAllData(): AppData {
  return createEmptyAppData();
}
