/** Small, semantic visualizations that do not load the charting runtime. */
import { useState } from 'react';
import './simple-visuals.css';
export type PaceColor = 'emerald' | 'rose' | 'amber';
export type ProgressColor = PaceColor | 'cyan';
const clamp = (n: number) => Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0;

export function ProgressBar({ value, color, label }: { value: number; color: ProgressColor; label: string }) {
  const percent = clamp(value);
  return <div className="vf-simple-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} data-color={color}>
    <span style={{ width: `${percent}%` }} />
  </div>;
}

export function BarList({ data, valueFormatter }: { data: { name: string; value: number }[]; valueFormatter: (value: number) => string }) {
  const largest = data.reduce((max, item) => Number.isFinite(item.value) ? Math.max(max, item.value) : max, 0);
  return <dl className="vf-simple-bars">{data.map(({ name, value }, i) => {
    const safe = Number.isFinite(value) ? value : 0;
    const percent = largest > 0 ? clamp((safe / largest) * 100) : 0;
    return <div key={`${name}:${i}`} className="vf-simple-bar-row">
      <span aria-hidden="true" className="vf-simple-bar-fill" style={{ width: `${percent}%` }} />
      <dt>{name}</dt><dd>{valueFormatter(safe)}</dd>
    </div>;
  })}</dl>;
}

// One focusable range allows keyboard or touch inspection without adding one tab stop per day.
export function Tracker({ data, className = '' }: { data: { color: PaceColor; tooltip: string }[]; className?: string }) {
  const [selected, setSelected] = useState<number | null>(null);
  const selectedIndex = selected === null || data.length === 0 ? null : Math.min(selected, data.length - 1);
  const entry = selectedIndex !== null ? data[selectedIndex] : undefined;
  return <div className={`vf-simple-tracker ${className}`}>
    <div className="vf-simple-segments" aria-hidden="true">
      {data.map((item, index) => <span key={index} data-color={item.color} data-selected={selectedIndex === index} title={item.tooltip} onPointerDown={() => setSelected(index)} />)}
    </div>
    {data.length > 0 && <>
      <label className="vf-simple-tracker-control"><span className="sr-only">Inspect day in pacing tracker</span>
        <input type="range" min={0} max={Math.max(0, data.length - 1)} value={selectedIndex ?? 0} aria-valuetext={entry?.tooltip ?? data[0].tooltip} onChange={event => setSelected(Number(event.target.value))} />
      </label>
      <p className="vf-simple-tracker-detail" aria-live="polite">{entry?.tooltip ?? 'Drag or select the tracker to inspect a day.'}</p>
    </>}
  </div>;
}
