import {
  ChevronLeft,
  Eye,
  EyeOff,
  Lightbulb,
  Mic,
  Square,
  Volume2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PoemUnavailable } from '../components/PoemUnavailable';
import { useAppData } from '../context/AppDataContext';
import { formatPoemMeta, getPoemById } from '../data/poems';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import {
  isSpeechSynthesisSupported,
  speakText,
  stopSpeaking,
} from '../lib/speech';
import type { Poem } from '../types';
import '../styles/poem-preview.css';

export function PoemPreviewPage() {
  const { poemId } = useParams<{ poemId: string }>();
  const poem = getPoemById(poemId);

  if (!poem) return <PoemUnavailable />;
  return <PoemPreview key={poem.id} poem={poem} />;
}

function PoemPreview({ poem }: { poem: Poem }) {
  useDocumentTitle(`《${poem.title}》 · Poempulse`);
  const { data } = useAppData();
  const [masked, setMasked] = useState(false);
  const [reading, setReading] = useState(false);
  const ttsSupported = useMemo(() => isSpeechSynthesisSupported(), []);
  const progress = data.progress[poem.id];

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  function toggleReading() {
    if (!ttsSupported) return;

    if (reading) {
      stopSpeaking();
      setReading(false);
      return;
    }

    const started = speakText(
      poem.lines.map((line) => line.text).join(''),
      {
        rate: 0.86,
        onEnd: () => setReading(false),
      },
    );
    if (started) setReading(true);
  }

  return (
    <div className="poem-preview">
      <header className="poem-preview__bar">
        <Link to="/" className="poem-preview__back" aria-label="返回诗库">
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
        <div className="poem-preview__heading">
          <p className="poem-preview__eyebrow">先看全诗，再背给自己听</p>
          <h1 className="poem-preview__title">{poem.title}</h1>
          <p className="poem-preview__meta">{formatPoemMeta(poem)}</p>
        </div>
        <span className="poem-preview__chip">
          {progress ? `最佳 ${progress.bestScore} 分` : '还没有背过'}
        </span>
      </header>

      <div className="poem-preview__main">
        <div className={`poem-preview__paper${masked ? ' is-masked' : ''}`}>
          {masked ? (
            <div className="poem-preview__mask">
              <EyeOff size={30} strokeWidth={1.7} aria-hidden="true" />
              <p>诗句已经遮住了</p>
              <span>试着从头背一遍，想不起来就点「显示原文」。</span>
            </div>
          ) : (
            <div className="poem-preview__lines">
              {poem.lines.map((line, index) => (
                <p key={`${line.text}-${index}`}>{line.text}</p>
              ))}
            </div>
          )}
        </div>

        <p className="poem-preview__tip">
          <Lightbulb size={16} aria-hidden="true" />
          先读两遍，再遮住试背；准备好了就整首连起来背。
        </p>
      </div>

      <footer className="poem-preview__footer">
        <div className="poem-preview__tools">
          <button
            type="button"
            className={`preview-tool${reading ? ' is-active' : ''}`}
            onClick={toggleReading}
            aria-pressed={reading}
            disabled={!ttsSupported}
            title={ttsSupported ? undefined : '当前设备不支持语音朗读'}
          >
            {reading ? (
              <Square size={15} fill="currentColor" strokeWidth={0} aria-hidden="true" />
            ) : (
              <Volume2 size={19} aria-hidden="true" />
            )}
            {reading ? '停止范读' : '听范读'}
          </button>
          <button
            type="button"
            className={`preview-tool${masked ? ' is-active' : ''}`}
            onClick={() => setMasked((current) => !current)}
            aria-pressed={masked}
          >
            {masked ? (
              <Eye size={18} aria-hidden="true" />
            ) : (
              <EyeOff size={18} aria-hidden="true" />
            )}
            {masked ? '显示原文' : '遮住试背'}
          </button>
        </div>

        {!ttsSupported && (
          <p className="poem-preview__tts-note">当前设备不支持语音朗读，仍可遮住试背。</p>
        )}

        <Link to={`/practice/${poem.id}`} className="poem-preview__start">
          进入整篇背诵
          <Mic size={19} aria-hidden="true" />
        </Link>
      </footer>
    </div>
  );
}
