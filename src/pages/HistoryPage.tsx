import { ArrowRight, Feather, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppData } from '../context/AppDataContext';
import { formatPoemMeta, getPoemById } from '../data/poems';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { formatPracticeTime, groupRecordsByDay } from '../lib/date';
import { getLibraryStats } from '../lib/progress';
import type { Poem, PracticeRecord } from '../types';
import '../styles/history.css';

interface HistoryItem {
  record: PracticeRecord;
  poem: Poem;
}

function scoreTone(score: number): 'high' | 'mid' | 'low' {
  if (score >= 90) return 'high';
  if (score >= 60) return 'mid';
  return 'low';
}

export function HistoryPage() {
  useDocumentTitle('练习记录 · Poempulse');
  const { data, resetData } = useAppData();
  const [confirming, setConfirming] = useState(false);

  const stats = useMemo(() => getLibraryStats(data), [data]);

  const groups = useMemo(() => {
    return groupRecordsByDay(data.records).map((group) => {
      const items: HistoryItem[] = [];
      for (const record of group.records) {
        const poem = getPoemById(record.poemId);
        if (poem) items.push({ record, poem });
      }
      return { key: group.key, label: group.label, items };
    });
  }, [data.records]);

  function handleReset() {
    resetData();
    setConfirming(false);
  }

  return (
    <div className="page history-page">
      <div className="container">
        <header className="history-head">
          <div>
            <p className="eyebrow">每一次开口，都算数</p>
            <h1>练习记录</h1>
            <p className="history-head__lead">
              把每次背诵留在这里。练习记录只保存在当前设备上。
            </p>
          </div>
          {data.records.length > 0 && !confirming && (
            <button
              type="button"
              className="btn btn--ghost btn--danger-ghost"
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={16} aria-hidden="true" />
              清空记录
            </button>
          )}
        </header>

        {confirming && (
          <div className="confirm-bar" aria-live="polite">
            <div>
              <h2>清空全部练习记录？</h2>
              <p>每首诗的掌握进度和最高分也会一起清除，清空后无法恢复。</p>
            </div>
            <div className="confirm-bar__actions">
              <button
                type="button"
                className="btn btn--secondary btn--small"
                onClick={() => setConfirming(false)}
              >
                再想想
              </button>
              <button type="button" className="btn btn--danger btn--small" onClick={handleReset}>
                确认清空
              </button>
            </div>
          </div>
        )}

        {data.records.length === 0 ? (
          <div className="history-empty">
            <span className="history-empty__icon" aria-hidden="true">
              <Feather size={28} />
            </span>
            <h2>还没有练习记录</h2>
            <p>选一首诗，合上书背一遍。第一次开口，就是最好的开始。</p>
            <Link to="/" className="btn btn--primary">
              去背第一首诗
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <>
            <div className="history-summary" aria-label="学习概况">
              <div>
                <span>累计练习</span>
                <strong>{data.totalAttempts}<small> 次</small></strong>
              </div>
              <div>
                <span>已掌握</span>
                <strong>{stats.mastered}<small> / {stats.total} 首</small></strong>
              </div>
            </div>

            <div className="history-groups">
              {groups.map((group) => (
                <section key={group.key} className="history-group" aria-labelledby={`day-${group.key}`}>
                  <h2 id={`day-${group.key}`} className="history-group__date">
                    {group.label}
                  </h2>
                  <div className="history-list">
                    {group.items.map(({ record, poem }) => {
                      const tone = scoreTone(record.score);
                      const fullyCorrect =
                        record.missing === 0 && record.wrong === 0 && record.extra === 0;

                      return (
                        <Link
                          key={record.id}
                          to={`/poem/${poem.id}`}
                          className="history-row"
                          aria-label={`查看《${poem.title}》，上次 ${record.score} 分`}
                        >
                          <span className={`history-row__score history-row__score--${tone}`}>
                            {record.score}
                            <small>分</small>
                          </span>
                          <span className="history-row__main">
                            <strong>{poem.title}</strong>
                            <small>{formatPoemMeta(poem)}</small>
                          </span>
                          <span className="history-row__detail">
                            <span>
                              正确 {record.matched}/{record.total}
                            </span>
                            {record.missing > 0 && <span>漏 {record.missing}</span>}
                            {record.wrong > 0 && <span>错 {record.wrong}</span>}
                            {record.extra > 0 && <span>多 {record.extra}</span>}
                            {fullyCorrect && <span>全对</span>}
                          </span>
                          <time className="history-row__time" dateTime={record.createdAt}>
                            {formatPracticeTime(record.createdAt)}
                          </time>
                          <span className="history-row__arrow" aria-hidden="true">
                            <ArrowRight size={16} />
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
            <p className="history-end">每一遍都算数，慢慢来。</p>
          </>
        )}
      </div>
    </div>
  );
}
