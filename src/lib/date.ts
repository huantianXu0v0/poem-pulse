import type { PracticeRecord } from '../types';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function formatPracticeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '时间未知';
  return new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '时间未知';

  const today = startOfDay(now);
  const target = startOfDay(date);
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);

  if (diffDays === 0) return '今天';
  if (diffDays === 1) return '昨天';

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}

export interface RecordGroup {
  key: string;
  label: string;
  records: PracticeRecord[];
}

/** 把按时间倒序排列的记录按自然日分组。 */
export function groupRecordsByDay(
  records: PracticeRecord[],
  now: Date = new Date(),
): RecordGroup[] {
  const groups: RecordGroup[] = [];

  for (const record of records) {
    const date = new Date(record.createdAt);
    const key = Number.isNaN(date.getTime()) ? 'unknown' : dayKey(date);
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.records.push(record);
    } else {
      groups.push({
        key,
        label: formatDayLabel(record.createdAt, now),
        records: [record],
      });
    }
  }

  return groups;
}
