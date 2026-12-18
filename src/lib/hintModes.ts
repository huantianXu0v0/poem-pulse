export type HintMode = 'first' | 'scene' | 'voice';

export const HINT_MODE_OPTIONS: ReadonlyArray<{
  id: HintMode;
  label: string;
  ariaLabel: string;
}> = [
  { id: 'first', label: '首字', ariaLabel: '首字提示' },
  { id: 'scene', label: '画面', ariaLabel: '画面提示' },
  { id: 'voice', label: '语音', ariaLabel: '语音首字提示' },
];
