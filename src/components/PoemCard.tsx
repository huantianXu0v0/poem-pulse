import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatPoemMeta } from '../data/poems';
import { countPoemChars, getOpening } from '../lib/hints';
import { getPoemStatus } from '../lib/storage';
import type { Poem, PoemProgress } from '../types';

const STATUS_LABEL = {
  new: '未开始',
  practicing: '练习中',
  mastered: '已掌握',
} as const;

interface PoemCardProps {
  poem: Poem;
  scene: number;
  progress?: PoemProgress;
}

export function PoemCard({ poem, scene, progress }: PoemCardProps) {
  const status = getPoemStatus(progress);

  return (
    <Link to={`/poem/${poem.id}`} className="poem-card">
      <img className="poem-card__image" src={`./scenes/thumb-${scene}.webp`} loading="lazy" alt="" />
      <div className="poem-card__body">
        <h3>{poem.title}</h3>
        <p>{formatPoemMeta(poem)}</p>
      </div>
      <p className="poem-card__opening">{getOpening(poem)}</p>
      <div className="poem-card__footer">
        <span className={`status-badge status-badge--${status}`}>{STATUS_LABEL[status]}</span>
        <span>{poem.lines.length} 句 · {countPoemChars(poem)} 字</span>
        {progress && <span>最佳 {progress.bestScore} 分</span>}
        <ChevronRight size={16} aria-hidden="true" />
      </div>
    </Link>
  );
}
