import { ChevronLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { HintContent, HintModeSelector } from '../components/HintPanel';
import { PoemUnavailable } from '../components/PoemUnavailable';
import { ResultPanel } from '../components/ResultPanel';
import { Sheet } from '../components/Sheet';
import { TextCheckSheet } from '../components/TextCheckSheet';
import { VoiceStage } from '../components/VoiceStage';
import { useAppData } from '../context/AppDataContext';
import { getPoemById } from '../data/poems';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  useSsecpRecitation,
  type SsecpLineErrorEvent,
  type SsecpSilencePauseEvent,
} from '../hooks/useSsecpRecitation';
import { compareRecitation, type ComparisonResult } from '../lib/compare';
import type { HintMode } from '../lib/hintModes';
import { learningLog } from '../lib/learning/learningLog';
import { getNextPoem } from '../lib/progress';
import { WEAK_LINE_SCORE } from '../lib/ssecp/attempt';
import {
  mergeLineProcessMetadata,
  type LineProcessMetaMap,
} from '../lib/ssecp/process';
import { stopSpeaking } from '../lib/speech';
import type { Poem } from '../types';
import '../styles/practice.css';

const EMPTY_HINT_MODES: HintMode[] = [];

export function PracticePage() {
  const { poemId } = useParams<{ poemId: string }>();
  const poem = getPoemById(poemId);

  if (!poem) return <PoemUnavailable />;
  return <PracticeSession key={poem.id} poem={poem} />;
}

function PracticeSession({ poem }: { poem: Poem }) {
  useDocumentTitle(`背诵《${poem.title}》 · Poempulse`);
  const { recordAttempt } = useAppData();
  const [manualInput, setManualInput] = useState('');
  const [result, setResult] = useState<ComparisonResult | null>(null);
  const [hintOpen, setHintOpen] = useState(false);
  const [activeHintMode, setActiveHintMode] = useState<HintMode | null>(null);
  const [fullLineButtonVisible, setFullLineButtonVisible] = useState(false);
  const [fullLineRevealed, setFullLineRevealed] = useState(false);
  const [textCheckOpen, setTextCheckOpen] = useState(false);
  const [silencePaused, setSilencePaused] = useState(false);
  const [hintModesByLine, setHintModesByLine] = useState<
    Record<number, HintMode[]>
  >({});
  const revealedHintLinesRef = useRef<Set<number>>(new Set());
  const lineMetaRef = useRef<LineProcessMetaMap>({});
  const fullLineTimerRef = useRef<number | null>(null);
  const fullLineTimerScheduledLineRef = useRef<number | null>(null);
  const lastFullLineLineRef = useRef<number | null>(null);
  const nextPoem = getNextPoem(poem.id);

  const voice = useSsecpRecitation({
    poem,
    onResult: handleSsecpResult,
    onLineError: handleLineError,
    onSilencePaused: handleSilencePaused,
  });

  function updateLineProcessMeta(
    lineIndex: number,
    patch: NonNullable<LineProcessMetaMap[number]>,
  ) {
    lineMetaRef.current = {
      ...lineMetaRef.current,
      [lineIndex]: {
        ...(lineMetaRef.current[lineIndex] ?? {}),
        ...patch,
      },
    };
  }

  const currentHintLine = voice.targetIndex;
  const currentHintModes =
    hintModesByLine[currentHintLine] ?? EMPTY_HINT_MODES;
  function markHintMode(
    lineIndex: number,
    mode: HintMode,
    logUsage: boolean,
  ) {
    const line = poem.lines[lineIndex];
    if (!line) return;
    updateLineProcessMeta(lineIndex, { usedHint: true });
    setHintModesByLine((previous) => {
      const existing = previous[lineIndex] ?? [];
      if (existing.includes(mode)) return previous;
      return { ...previous, [lineIndex]: [...existing, mode] };
    });
    if (logUsage) {
      void learningLog.record({
        type: 'hint_used',
        poemId: poem.id,
        poemTitle: poem.title,
        lineIndex,
        lineText: line.text,
        mode,
      });
    }
  }

  function openHintAt(lineIndex: number, source: 'auto' | 'manual') {
    const line = poem.lines[lineIndex];
    if (!line) return;
    setActiveHintMode(null);
    void learningLog.record({
      type: 'hint_opened',
      source,
      poemId: poem.id,
      poemTitle: poem.title,
      lineIndex,
      lineText: line.text,
    });
    setTextCheckOpen(false);
    setHintOpen(true);
  }

  function handleLineError(event: SsecpLineErrorEvent) {
    const line = poem.lines[event.lineIndex];
    if (!line) return;
    const previous = lineMetaRef.current[event.lineIndex];
    const errorCharIndexes = Array.from(
      new Set([...(previous?.errorCharIndexes ?? []), ...event.positions]),
    ).sort((a, b) => a - b);
    updateLineProcessMeta(event.lineIndex, {
      hadError: true,
      errorCharIndexes,
    });
    if (previous?.hadError) return;
    void learningLog.record({
      type: 'line_error',
      reason: event.reason,
      positions: event.positions,
      poemId: poem.id,
      poemTitle: poem.title,
      lineIndex: event.lineIndex,
      lineText: line.text,
    });
  }

  function handleSilencePaused(event: SsecpSilencePauseEvent) {
    const line = poem.lines[event.lineIndex];
    if (!line) return;
    void learningLog.record({
      type: 'pause_detected',
      trigger: 'silence',
      durationMs: Math.round(event.durationMs),
      poemId: poem.id,
      poemTitle: poem.title,
      lineIndex: event.lineIndex,
      lineText: line.text,
    });
    setSilencePaused(true);
  }

  function logWeakLinesFromSsecp(comparison: ComparisonResult) {
    if (comparison.source !== 'ssecp') return;
    for (const line of comparison.lines) {
      const lineScore = line.score ?? 0;
      if (
        line.missingCount === 0 &&
        line.extraCount === 0 &&
        lineScore >= WEAK_LINE_SCORE
      ) {
        continue;
      }
      void learningLog.record({
        type: 'line_low_score',
        poemId: poem.id,
        poemTitle: poem.title,
        lineIndex: line.lineIndex,
        lineText: line.text,
        score: lineScore,
        missing: line.missingCount,
        extra: line.extraCount,
      });
    }
  }

  function handleSsecpResult(comparison: ComparisonResult) {
    const merged = mergeLineProcessMetadata(comparison, lineMetaRef.current);
    recordAttempt(poem.id, merged);
    logWeakLinesFromSsecp(merged);
    clearFullLineTimer();
    setFullLineButtonVisible(false);
    setFullLineRevealed(false);
    closeHint();
    setTextCheckOpen(false);
    stopSpeaking();
    setResult(merged);
    window.scrollTo({ top: 0, left: 0 });
  }

  function clearFullLineTimer() {
    if (fullLineTimerRef.current !== null) {
      window.clearTimeout(fullLineTimerRef.current);
      fullLineTimerRef.current = null;
    }
  }

  useEffect(() => {
    if (lastFullLineLineRef.current !== currentHintLine) {
      lastFullLineLineRef.current = currentHintLine;
      fullLineTimerScheduledLineRef.current = null;
      clearFullLineTimer();
      setFullLineButtonVisible(false);
      setFullLineRevealed(false);
    }

    if (
      currentHintModes.length >= 3 &&
      currentHintLine >= 0 &&
      currentHintLine < poem.lines.length &&
      fullLineTimerScheduledLineRef.current !== currentHintLine
    ) {
      fullLineTimerScheduledLineRef.current = currentHintLine;
      clearFullLineTimer();
      fullLineTimerRef.current = window.setTimeout(() => {
        fullLineTimerRef.current = null;
        setFullLineButtonVisible(true);
      }, 4_500);
    }
  }, [currentHintLine, currentHintModes.length, poem.lines.length]);

  useEffect(
    () => () => {
      clearFullLineTimer();
    },
    [],
  );

  function closeHint() {
    stopSpeaking();
    setHintOpen(false);
    setActiveHintMode(null);
  }

  function closeTextCheck() {
    setTextCheckOpen(false);
  }

  function openHints() {
    if (hintOpen) {
      closeHint();
      return;
    }
    void (async () => {
      if (result || voice.complete) return;
      try {
        const stopped = await voice.pause();
        if (stopped.lineIndex >= poem.lines.length) return;
        openHintAt(stopped.lineIndex, 'manual');
      } catch {
        // 错误已经由 hook 显示在语音区域。
      }
    })();
  }

  function handleVoiceStart() {
    if (hintOpen) closeHint();
    setSilencePaused(false);
    voice.start();
  }

  function handleSkip() {
    if (result || voice.complete) return;
    const lineIndex = voice.targetIndex;
    const line = poem.lines[lineIndex];
    if (!line) return;
    updateLineProcessMeta(lineIndex, { skipped: true });
    void learningLog.record({
      type: 'line_skipped',
      poemId: poem.id,
      poemTitle: poem.title,
      lineIndex,
      lineText: line.text,
    });
    closeHint();
    setTextCheckOpen(false);
    void voice.skipLine().catch(() => {});
  }

  function openTextCheck() {
    void (async () => {
      if (result || textCheckOpen || voice.complete) return;
      try {
        const stopped = await voice.pause();
        if (stopped.lineIndex >= poem.lines.length) return;
        closeHint();
        setTextCheckOpen(true);
      } catch {
        // 错误已经由 hook 显示在语音区域。
      }
    })();
  }

  function handleManualSubmit() {
    if (voice.active) return;

    const comparison = compareRecitation(poem, manualInput);
    if (comparison.inputChars === 0) return;

    recordAttempt(poem.id, comparison);
    clearFullLineTimer();
    setFullLineButtonVisible(false);
    setFullLineRevealed(false);
    closeHint();
    setTextCheckOpen(false);
    stopSpeaking();
    setResult(comparison);
    window.scrollTo({ top: 0, left: 0 });
  }

  function handleRetry() {
    voice.reset();
    clearFullLineTimer();
    setFullLineButtonVisible(false);
    setFullLineRevealed(false);
    fullLineTimerScheduledLineRef.current = null;
    lastFullLineLineRef.current = null;
    closeHint();
    setTextCheckOpen(false);
    setHintModesByLine({});
    revealedHintLinesRef.current = new Set();
    lineMetaRef.current = {};
    setSilencePaused(false);
    stopSpeaking();
    setResult(null);
    setManualInput('');
    window.scrollTo({ top: 0, left: 0 });
  }

  function handleHintModeUsed(mode: HintMode) {
    if (currentHintLine < 0 || currentHintLine >= poem.lines.length) return;
    const logUsage = !currentHintModes.includes(mode);
    stopSpeaking();
    setActiveHintMode(mode);
    setFullLineRevealed(false);
    markHintMode(currentHintLine, mode, logUsage);
  }

  function handleShowFullLine() {
    if (currentHintLine < 0 || currentHintLine >= poem.lines.length) return;
    const line = poem.lines[currentHintLine];
    if (!line) return;
    stopSpeaking();
    setFullLineRevealed(true);
    if (revealedHintLinesRef.current.has(currentHintLine)) return;
    revealedHintLinesRef.current.add(currentHintLine);
    void learningLog.record({
      type: 'line_revealed',
      reason: 'all_hint_modes_used',
      poemId: poem.id,
      poemTitle: poem.title,
      lineIndex: currentHintLine,
      lineText: line.text,
    });
  }

  const isComplete = voice.complete;
  const countLabel = result
    ? '背诵结果'
    : isComplete
      ? `已背完 · 共 ${poem.lines.length} 句`
      : `第 ${voice.targetIndex + 1} 句 / 共 ${poem.lines.length} 句`;

  return (
    <div className={`practice-screen${result ? ' practice-screen--result' : ''}`}>
      <header className="practice-screen__bar">
        <Link
          to={`/poem/${poem.id}`}
          className="practice-screen__back"
          aria-label={`返回《${poem.title}》的全文页`}
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
        <h1 className="practice-screen__title">{poem.title}</h1>
        <span className="practice-screen__count">{countLabel}</span>
      </header>

      {result ? (
        <div className="practice-screen__result">
          <ResultPanel
            poem={poem}
            result={result}
            nextPoem={nextPoem}
            onRetry={handleRetry}
          />
        </div>
      ) : (
        <VoiceStage
          poem={poem}
          targetIndex={voice.targetIndex}
          complete={isComplete}
          liveChars={voice.liveChars}
          errorPulse={voice.errorPulse}
          silenceNudge={voice.silenceNudge}
          silencePaused={silencePaused}
          micLevel={voice.micLevel}
          hasInput={voice.hasStarted}
          status={voice.status}
          error={voice.error}
          supported={voice.supported}
          onStart={handleVoiceStart}
          onPause={() => {
            void voice.pause().catch(() => {});
          }}
          onComplete={() => {}}
          onOpenHint={openHints}
          onOpenTextCheck={openTextCheck}
          onDismissError={voice.dismissError}
          onSkip={handleSkip}
          hintSelector={
            hintOpen &&
            currentHintLine >= 0 &&
            currentHintLine < poem.lines.length ? (
              <HintModeSelector
                activeMode={activeHintMode}
                usedModes={currentHintModes}
                onSelect={handleHintModeUsed}
              />
            ) : undefined
          }
          centerContent={
            currentHintLine >= 0 &&
            currentHintLine < poem.lines.length &&
            (fullLineRevealed ||
              fullLineButtonVisible ||
              (hintOpen && activeHintMode !== null)) ? (
              <HintContent
                poem={poem}
                targetIndex={currentHintLine}
                mode={hintOpen ? activeHintMode : null}
                showFullLineButton={fullLineButtonVisible}
                fullLineRevealed={fullLineRevealed}
                onShowFullLine={handleShowFullLine}
              />
            ) : undefined
          }
        />
      )}

      <Sheet open={textCheckOpen} onClose={closeTextCheck} label="文字核对">
        <TextCheckSheet
          input={manualInput}
          onChange={setManualInput}
          onClear={() => setManualInput('')}
          onSubmit={handleManualSubmit}
          onClose={closeTextCheck}
          voiceBusy={voice.active}
        />
      </Sheet>
    </div>
  );
}
