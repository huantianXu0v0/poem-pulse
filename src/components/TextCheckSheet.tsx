import { ArrowRight, RotateCcw, X } from 'lucide-react';
import { hanLength } from '../lib/text';

interface TextCheckSheetProps {
  input: string;
  onChange: (value: string) => void;
  onClear: () => void;
  onSubmit: () => void;
  onClose: () => void;
  voiceBusy: boolean;
}

export function TextCheckSheet({
  input,
  onChange,
  onClear,
  onSubmit,
  onClose,
  voiceBusy,
}: TextCheckSheetProps) {
  const count = hanLength(input);
  const canSubmit = count > 0 && !voiceBusy;

  return (
    <div className="text-check">
      <div className="text-check__head">
        <div>
          <p className="eyebrow">备用的手动检查</p>
          <h2>文字核对</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          aria-label="关闭文字核对"
        >
          <X size={19} aria-hidden="true" />
        </button>
      </div>

      <p className="text-check__lead">
        {voiceBusy
          ? '正在结束语音评测，稍等一下。'
          : '语音评测暂时不可用时，可以在这里手动输入整首诗，再检查。'}
      </p>

      <label className="sr-only" htmlFor="text-check-input">
        我背出的诗句
      </label>
      <textarea
        id="text-check-input"
        className="text-check__textarea"
        value={input}
        onChange={(event) => onChange(event.target.value)}
        readOnly={voiceBusy}
        rows={10}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        placeholder="只输入诗句正文，不用题目和作者……"
      />

      <div className="text-check__meta">
        <span>
          已输入 <strong>{count}</strong> 字
        </span>
        <span>标点、空格、换行不影响判分</span>
      </div>

      <div className="text-check__actions">
        <button
          type="button"
          className="btn btn--ghost"
          onClick={onClear}
          disabled={voiceBusy || input.length === 0}
        >
          <RotateCcw size={17} aria-hidden="true" />
          清空重来
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={onSubmit}
          disabled={!canSubmit}
        >
          {voiceBusy ? '正在结束…' : '背完了，检查一下'}
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
