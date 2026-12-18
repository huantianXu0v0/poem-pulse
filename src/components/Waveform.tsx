const BAR_HEIGHTS = [
  30, 52, 42, 72, 50, 86, 62, 38, 68, 48, 78, 58, 40, 70, 54, 82, 46, 64, 34, 74,
  52, 88, 60, 44, 70, 36, 56, 42,
];

export function Waveform({
  active,
  level = 0,
}: {
  active: boolean;
  /** 真实麦克风音量（约 0–100）。 */
  level?: number;
}) {
  const normalized = active
    ? Math.max(0, Math.min(100, level)) / 100
    : 0;

  return (
    <div className={`waveform${active ? ' is-active' : ''}`} aria-hidden="true">
      {BAR_HEIGHTS.map((height, index) => (
        <span
          key={index}
          style={{
            height: `${height}%`,
            transform: `scaleY(${(
              active
                ? 0.12 + normalized * (0.48 + (height / 100) * 0.52)
                : 0.25
            ).toFixed(3)})`,
          }}
        />
      ))}
    </div>
  );
}
