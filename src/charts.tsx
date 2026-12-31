import { useState } from 'react';

/** Categorical slots in fixed order, validated for color-vision deficiency. */
export const SERIES = ['#257de0', '#f47230', '#00b894'];

const W = 640, H = 240, LEFT = 56, BOTTOM = 24, TOP = 8;

function niceStep(span: number) {
  const raw = span / 4 || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
}

/** A bar with 4px rounded data end, anchored to the zero line. Works above and below it. */
function bar(x: number, width: number, zero: number, end: number) {
  const r = Math.min(4, width / 2, Math.abs(zero - end));
  const s = end <= zero ? 1 : -1;
  return `M${x},${zero}V${end + s * r}Q${x},${end} ${x + r},${end}H${x + width - r}Q${x + width},${end} ${x + width},${end + s * r}V${zero}Z`;
}

export function GroupedBars({ labels, series, format, language }: {
  labels: string[];
  series: { name: string; values: number[] }[];
  format: (cents: number) => string;
  language: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values).map((v) => v / 100);
  const max = Math.max(0, ...all);
  const min = Math.min(0, ...all);
  const step = niceStep(max - min);
  const top = Math.ceil(max / step) * step || step;
  const bottom = Math.floor(min / step) * step;
  const y = (value: number) => TOP + ((top - value) / (top - bottom)) * (H - TOP - BOTTOM);
  const slot = (W - LEFT) / labels.length;
  const width = Math.min(18, (slot * 0.8 - 2 * (series.length - 1)) / series.length);
  const compact = new Intl.NumberFormat(language, { notation: 'compact' });
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
  const every = Math.ceil(labels.length / 12);

  return (
    <figure className="chart">
      <figcaption className="legend">
        {series.map((s, i) => (
          <span key={s.name}><i style={{ background: SERIES[i] }} />{s.name}</span>
        ))}
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => s.name).join(', ')} onMouseLeave={() => setActive(null)}>
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={LEFT} x2={W} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? '#9ca3af' : '#e5e7eb'} />
            <text x={LEFT - 6} y={y(tick) + 4} textAnchor="end">{compact.format(tick)}</text>
          </g>
        ))}
        {labels.map((label, i) => {
          const start = LEFT + i * slot + (slot - (width * series.length + 2 * (series.length - 1))) / 2;
          return (
            <g key={label} tabIndex={0} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onClick={() => setActive(i)}>
              <rect x={LEFT + i * slot} y={TOP} width={slot} height={H - TOP - BOTTOM} fill={active === i ? '#0000000a' : 'transparent'} />
              {series.map((s, j) =>
                s.values[i] ? <path key={s.name} d={bar(start + j * (width + 2), width, y(0), y(s.values[i] / 100))} fill={SERIES[j]} /> : null,
              )}
              {i % every === 0 && <text x={LEFT + i * slot + slot / 2} y={H - 6} textAnchor="middle">{label}</text>}
            </g>
          );
        })}
      </svg>
      <p className="readout" aria-live="polite">
        {active !== null && active < labels.length &&
          <>{labels[active]}: {series.map((s) => `${s.name} ${format(s.values[active])}`).join(' · ')}</>}
      </p>
    </figure>
  );
}
