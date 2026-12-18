import { useEffect, useState } from 'react';

const SIZE = 172;
const STROKE = 11;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function scoreTone(score: number): 'high' | 'mid' | 'low' {
  if (score >= 90) return 'high';
  if (score >= 60) return 'mid';
  return 'low';
}

export function ScoreRing({ score }: { score: number }) {
  const [drawnScore, setDrawnScore] = useState(0);
  const tone = scoreTone(score);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setDrawnScore(score));
    return () => cancelAnimationFrame(frame);
  }, [score]);

  const offset = CIRCUMFERENCE * (1 - Math.max(0, Math.min(100, drawnScore)) / 100);

  return (
    <div
      className={`score-ring score-ring--${tone}`}
      role="img"
      aria-label={`得分 ${score} 分，满分 100 分`}
    >
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
        <circle
          className="score-ring__track"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          strokeWidth={STROKE}
        />
        <circle
          className="score-ring__value"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          strokeWidth={STROKE}
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </svg>
      <div className="score-ring__center" aria-hidden="true">
        <strong>{score}</strong>
        <span>分</span>
      </div>
    </div>
  );
}
