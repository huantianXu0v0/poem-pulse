import {
  Image as ImageIcon,
  KeyRound,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { HINT_MODE_OPTIONS, type HintMode } from '../lib/hintModes';
import { getFirstChar, getVoiceHintText } from '../lib/hints';
import {
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
} from '../lib/speech';
import type { Poem } from '../types';

export function HintModeIcon({
  mode,
  size = 16,
}: {
  mode: HintMode;
  size?: number;
}) {
  if (mode === 'first') return <KeyRound size={size} aria-hidden="true" />;
  if (mode === 'scene') return <ImageIcon size={size} aria-hidden="true" />;
  return <Volume2 size={size} aria-hidden="true" />;
}

interface HintModeSelectorProps {
  activeMode: HintMode | null;
  usedModes: HintMode[];
  onSelect: (mode: HintMode) => void;
}

/** 紧挨“给我提示”按钮的三个小图标；选完后不会自动收起。 */
export function HintModeSelector({
  activeMode,
  usedModes,
  onSelect,
}: HintModeSelectorProps) {
  return (
    <div className="hint-picker" role="group" aria-label="选择提示方式">
      {HINT_MODE_OPTIONS.map((item) => {
        const isActive = activeMode === item.id;
        const isUsed = usedModes.includes(item.id);
        return (
          <button
            key={item.id}
            type="button"
            className={`hint-picker__button${isActive ? ' is-active' : ''}${
              isUsed ? ' is-used' : ''
            }`}
            aria-label={item.ariaLabel}
            aria-pressed={isActive}
            title={item.ariaLabel}
            onClick={() => onSelect(item.id)}
          >
            <HintModeIcon mode={item.id} />
          </button>
        );
      })}
    </div>
  );
}

interface HintContentProps {
  poem: Poem;
  targetIndex: number;
  mode: HintMode | null;
  showFullLineButton: boolean;
  fullLineRevealed: boolean;
  onShowFullLine: () => void;
}

/**
 * 原来“准备好就开始吧 / 不着急，想好了再继续”那个位置显示的内容。
 *
 * 首字、画面直接显示为动态文本；语音显示一个小喇叭按钮，由用户点击播放。
 * 三种提示都用过并等待足够时间后，这里还会出现“显示完整句子”按钮。
 */
export function HintContent({
  poem,
  targetIndex,
  mode,
  showFullLineButton,
  fullLineRevealed,
  onShowFullLine,
}: HintContentProps) {
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [speechSupported] = useState(() => isSpeechSynthesisSupported());
  const targetLine =
    targetIndex >= 0 && targetIndex < poem.lines.length
      ? poem.lines[targetIndex]
      : null;
  const firstChar = targetLine ? getFirstChar(targetLine) : '';

  useEffect(() => () => stopSpeaking(), []);

  useEffect(() => {
    setSpeechError(null);
  }, [mode, targetIndex]);

  function playVoiceHint() {
    if (!targetLine) return;
    setSpeechError(null);
    if (!speechSupported) {
      setSpeechError('当前设备暂时不支持语音提示，可以换成「首字」提示。');
      return;
    }
    const ok = speakText(getVoiceHintText(targetLine));
    if (!ok) {
      setSpeechError('当前设备暂时无法朗读，可以换成「首字」提示。');
    }
  }

  if (!targetLine) return null;
  if (!fullLineRevealed && !mode && !showFullLineButton) return null;

  return (
    <div
      className={`hint-center${fullLineRevealed ? ' is-full-line' : ''}`}
      aria-live="polite"
    >
      {fullLineRevealed ? (
        <p className="hint-center__full-line">{targetLine.text}</p>
      ) : (
        <>
          {mode === 'first' && (
            <p className="hint-center__text">
              首字提示：<strong>{firstChar}</strong>
            </p>
          )}

          {mode === 'scene' && (
            <p className="hint-center__text">画面提示：{targetLine.scene}</p>
          )}

          {mode === 'voice' && (
            <button
              type="button"
              className="hint-center__speaker"
              aria-label="播放语音提示"
              title="播放语音提示"
              onClick={playVoiceHint}
            >
              <Volume2 size={24} strokeWidth={1.8} aria-hidden="true" />
            </button>
          )}

          {mode === 'voice' && speechError && (
            <p className="hint-center__error">{speechError}</p>
          )}

          {showFullLineButton && (
            <button
              type="button"
              className="hint-center__reveal"
              onClick={onShowFullLine}
            >
              显示完整句子
            </button>
          )}
        </>
      )}
    </div>
  );
}
