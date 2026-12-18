/**
 * 浏览器语音合成。
 * 既用于朗读整首诗（听范读），也用于朗读提示的首字。
 * 若浏览器或系统没有中文语音，调用方会给出文字降级提示。
 */
export interface SpeakOptions {
  rate?: number;
  onEnd?: () => void;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined' &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

function pickChineseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return (
    voices.find((voice) => voice.lang.toLowerCase() === 'zh-cn') ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith('zh'))
  );
}

export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSynthesisSupported() || !text.trim()) return false;

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = options.rate ?? 0.72;
    utterance.pitch = 1;
    utterance.volume = 1;

    const voice = pickChineseVoice(synth.getVoices());
    if (voice) utterance.voice = voice;

    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (activeUtterance === utterance) activeUtterance = null;
      options.onEnd?.();
    };

    activeUtterance = utterance;
    utterance.onend = settle;
    utterance.onerror = settle;

    synth.speak(utterance);
    return true;
  } catch {
    activeUtterance = null;
    return false;
  }
}

export function stopSpeaking(): void {
  activeUtterance = null;
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // 忽略浏览器兼容性异常。
    }
  }
}
