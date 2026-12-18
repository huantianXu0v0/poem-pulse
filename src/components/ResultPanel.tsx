import { ArrowRight, CheckCircle2, RotateCcw, TriangleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import type { ComparisonResult, LineResult } from '../lib/compare';
import { formatPoemMeta } from '../data/poems';
import type { Poem } from '../types';
import { ScoreRing } from './ScoreRing';
import '../styles/result.css';

interface ResultPanelProps {
  poem: Poem;
  result: ComparisonResult;
  nextPoem: Poem;
  onRetry: () => void;
}

function headlineFor(score: number, assistanceUsed: boolean): string {
  if (score === 100 && assistanceUsed) {
    return '最后都读对了，不过这次有提醒或提示，再独立试一次吧。';
  }
  if (score === 100) return '一字不差，背得漂亮！';
  if (score >= 90) return '背得真顺，只差一点点。';
  if (score >= 75) return '大部分都记住了，再顺一遍。';
  if (score >= 60) return '已经有印象了，对照原诗再读读。';
  return '别着急，先一句一句读熟。';
}

function describeLine(line: LineResult): string {
  const text = line.chars.map((char) => char.char).join('');
  const parts = [`第${line.lineIndex + 1}句，原文：${text}`];

  if (line.skipped) parts.push('这一句被跳过');
  if (line.hadError) parts.push('过程中曾读错');
  if (line.usedHint) parts.push('使用过提示');
  if (line.misplaced) parts.push('顺序有误');
  if (line.missingCount > 0) parts.push(`漏掉${line.missingCount}个字`);
  if (line.wrongCount > 0) {
    const mistakes = line.chars
      .filter((char) => char.status === 'wrong')
      .map((char) => `${char.char}写成了${char.actual}`)
      .join('，');
    parts.push(`错字：${mistakes}`);
  }
  if (line.extraCount > 0) parts.push(`多写：${line.extras}`);

  return parts.join('；');
}

export function ResultPanel({ poem, result, nextPoem, onRetry }: ResultPanelProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  const assistedLines = result.lines.filter(
    (line) => line.hadError || line.usedHint || line.skipped,
  );
  const hasAssistance =
    Boolean(result.assistanceUsed) || assistedLines.length > 0;
  const purePerfect = result.isPerfect && !hasAssistance;
  const errorLineCount = result.lines.filter((line) => line.hadError).length;
  const hintLineCount = result.lines.filter((line) => line.usedHint).length;
  const skippedLineCount = result.lines.filter((line) => line.skipped).length;
  const assistParts = [
    errorLineCount > 0 ? `${errorLineCount} 句曾读错` : '',
    hintLineCount > 0 ? `${hintLineCount} 句用过提示` : '',
    skippedLineCount > 0 ? `${skippedLineCount} 句被跳过` : '',
  ].filter(Boolean);
  const audioItems = [
    { key: 'pron', label: '语音语调', value: result.audioScores?.pron },
    { key: 'integrity', label: '完整度', value: result.audioScores?.integrity },
    { key: 'fluency', label: '流利度', value: result.audioScores?.fluency },
  ].filter(
    (item): item is { key: string; label: string; value: number } =>
      typeof item.value === 'number' && Number.isFinite(item.value),
  );

  const summaryItems = [
    { label: '正确', value: result.matched, suffix: `/${result.total}`, tone: 'good' },
    { label: '漏字', value: result.missing, tone: result.missing > 0 ? 'bad' : 'muted' },
    { label: '错字', value: result.wrong, tone: result.wrong > 0 ? 'bad' : 'muted' },
    { label: '多字', value: result.extra, tone: result.extra > 0 ? 'bad' : 'muted' },
  ] as const;

  return (
    <section className="result-panel" aria-label={`《${poem.title}》背诵结果`}>
      <div className="result-hero">
        <div className="result-hero__copy">
          <p className="eyebrow">背诵结果 · {formatPoemMeta(poem)}</p>
          <h2 ref={headingRef} tabIndex={-1} className="result-hero__title">
            {headlineFor(result.score, hasAssistance)}
          </h2>
          <p className="result-hero__lead">
            {purePerfect
              ? '整首诗都稳稳地背下来了，给自己鼓个掌。'
              : hasAssistance
                ? '有几处是经过提醒或提示后才读对的，下面保留了这次的过程标记。'
                : '对照下面的标记，把漏掉和记混的地方再读两遍。'}
          </p>

          <ul className="result-summary" aria-label="本次背诵统计">
            {summaryItems.map((item) => (
              <li key={item.label} className={`result-summary__item is-${item.tone}`}>
                <span>{item.label}</span>
                <strong>
                  {item.value}
                  {'suffix' in item ? <small>{item.suffix}</small> : null}
                </strong>
              </li>
            ))}
          </ul>
        </div>

        <div className="result-hero__score">
          <ScoreRing score={result.score} />
          {result.score === 100 && purePerfect && (
            <span className="result-perfect-seal" aria-hidden="true">
              满分
            </span>
          )}
        </div>
      </div>

      {hasAssistance && (
        <p className="result-note result-note--assist">
          <TriangleAlert size={18} aria-hidden="true" />
          <span>
            {assistParts.join('，')}。这次不计入“已掌握”，下次独立背对后会更新。
          </span>
        </p>
      )}

      {audioItems.length > 0 && (
        <section className="result-skills" aria-label="SSECP 分项成绩">
          <div className="result-skills__head">
            <div>
              <p className="eyebrow">语音分项</p>
              <h3>这次朗读的几个维度</h3>
            </div>
            <span className="result-skills__source">SSECP</span>
          </div>
          <div className="result-skills__grid">
            {audioItems.map((item) => (
              <div key={item.key} className="result-skill">
                <div className="result-skill__head">
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
                <div className="result-skill__bar" aria-hidden="true">
                  <span style={{ width: `${item.value}%` }} />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {result.orderIssues > 0 && (
        <p className="result-note result-note--warn">
          <TriangleAlert size={18} aria-hidden="true" />
          有 {result.orderIssues} 处诗句的顺序颠倒了，对照原诗再看看先后。
        </p>
      )}

      <div className="result-compare">
        <div className="result-compare__head">
          <div>
            <p className="eyebrow">原诗对照</p>
            <h3>逐句看看哪里需要再记一记</h3>
          </div>
          <ul className="result-legend" aria-label="标记说明">
            <li>
              <i className="legend-swatch legend-swatch--correct" aria-hidden="true" />
              正确
            </li>
            <li>
              <i className="legend-swatch legend-swatch--wrong" aria-hidden="true" />
              错字
            </li>
            <li>
              <i className="legend-swatch legend-swatch--missing" aria-hidden="true" />
              漏字
            </li>
          </ul>
        </div>

        <div className="result-lines" role="list">
          {result.lines.map((line) => {
            const wholeLineMissing =
              line.chars.length > 0 &&
              line.missingCount === line.chars.length &&
              line.wrongCount === 0 &&
              line.extraCount === 0;
            const wrongPairs = line.chars
              .filter((char) => char.status === 'wrong')
              .map((char) => `${char.char} → ${char.actual}`);

            return (
              <div
                key={line.lineIndex}
                role="listitem"
                className={`result-line${wholeLineMissing ? ' is-missing-line' : ''}${
                  line.misplaced ? ' is-misplaced' : ''
                }${line.hadError || line.usedHint || line.skipped ? ' is-assisted' : ''}`}
              >
                <span className="result-line__no" aria-hidden="true">
                  {String(line.lineIndex + 1).padStart(2, '0')}
                </span>
                <div className="result-line__content">
                  <span className="sr-only">{describeLine(line)}</span>
                  <p className="result-line__text" aria-hidden="true">
                    {line.chars.map((char, charIndex) => (
                      <span
                        key={`${char.char}-${charIndex}`}
                        className={`poem-char poem-char--${char.status}`}
                        title={
                          char.status === 'wrong' ? `你写成了「${char.actual}」` : undefined
                        }
                      >
                        {char.char}
                      </span>
                    ))}
                    {line.skipped && (
                      <span className="line-flag line-flag--skipped">跳过</span>
                    )}
                    {line.hadError && (
                      <span className="line-flag line-flag--error">曾读错</span>
                    )}
                    {line.usedHint && (
                      <span className="line-flag line-flag--hint">用过提示</span>
                    )}
                    {line.misplaced && <span className="line-flag">顺序</span>}
                    {wholeLineMissing && !line.skipped && (
                      <span className="line-flag line-flag--missing">整句漏掉</span>
                    )}
                  </p>

                  {(wrongPairs.length > 0 || line.extraCount > 0) && (
                    <p className="result-line__detail" aria-hidden="true">
                      {wrongPairs.length > 0 && (
                        <span>错字：{wrongPairs.join('、')}</span>
                      )}
                      {line.extraCount > 0 && <span>多写：{line.extras}</span>}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="result-actions">
        {purePerfect ? (
          <>
            <Link to={`/poem/${nextPoem.id}`} className="btn btn--primary">
              下一首：{nextPoem.title}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <button type="button" className="btn btn--secondary" onClick={onRetry}>
              <RotateCcw size={17} aria-hidden="true" />
              再背一次
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn--primary" onClick={onRetry}>
              <RotateCcw size={17} aria-hidden="true" />
              再背一次
            </button>
            <Link to={`/poem/${nextPoem.id}`} className="btn btn--secondary">
              下一首：{nextPoem.title}
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </>
        )}
        <Link to="/" className="btn btn--text">
          回到诗库
        </Link>
      </div>

      <p className="result-footnote">
        <CheckCircle2 size={15} aria-hidden="true" />
        本次成绩已经记入练习记录。
      </p>
    </section>
  );
}
