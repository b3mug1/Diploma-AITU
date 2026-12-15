import React, { useState } from 'react';
import { t } from '../i18n/i18n';

const WIDTH = 640;
const HEIGHT = 260;
const PAD = { top: 12, right: 12, bottom: 28, left: 34 };

function niceMax(value) {
  if (value <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(value / 4));
  const unit = [1, 2, 5, 10].map(n => n * step).find(n => n * 4 >= value);
  return unit * 4;
}

// Top corners rounded, bottom flat on the baseline.
function barPath(x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + radius}Q${x},${y} ${x + radius},${y}H${x + w - radius}Q${x + w},${y} ${x + w},${y + radius}V${y + h}Z`;
}

/** Grouped columns: `categories` = [{ label, values: [n, n] }], `series` = [{ name, color }]. */
export function BarChart({ title, categories, series }) {
  const [active, setActive] = useState(null);
  const max = niceMax(Math.max(0, ...categories.flatMap(item => item.values)));
  const plotW = WIDTH - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / categories.length;
  const barW = Math.min(14, (band - 8) / series.length - 2);
  const groupW = series.length * barW + (series.length - 1) * 2;
  const y = value => PAD.top + plotH - (value / max) * plotH;
  const ticks = [0, 1, 2, 3, 4].map(step => (max / 4) * step);
  const shown = active === null ? null : categories[active];
  return <figure className="bar-chart">
    <figcaption>{title}</figcaption>
    <ul className="chart-legend">{series.map(item => <li key={item.name}><span className="chart-swatch" style={{ background: item.color }} />{item.name}</li>)}</ul>
    <div className="chart-frame">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={title} onMouseLeave={() => setActive(null)}>
        {ticks.map(tick => <g key={tick}>
          <line className="chart-grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} />
          <text className="chart-axis" x={PAD.left - 6} y={y(tick) + 4} textAnchor="end">{Math.round(tick)}</text>
        </g>)}
        {categories.map((item, index) => {
          const left = PAD.left + band * index;
          const start = left + (band - groupW) / 2;
          return <g key={item.label + index}>
            {active === index && <rect className="chart-hover" x={left} y={PAD.top} width={band} height={plotH} />}
            {item.values.map((value, seriesIndex) => value > 0 && <path key={seriesIndex} d={barPath(start + seriesIndex * (barW + 2), y(value), barW, (value / max) * plotH, 4)} fill={series[seriesIndex].color} />)}
            <text className="chart-axis" x={left + band / 2} y={HEIGHT - 8} textAnchor="middle">{item.label}</text>
            <rect className="chart-hit" x={left} y={PAD.top} width={band} height={plotH + PAD.bottom} fill="transparent" onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)} tabIndex={0} aria-label={`${item.label}: ${item.values.map((value, i) => `${series[i].name} ${value}`).join(', ')}`} />
          </g>;
        })}
      </svg>
      {shown && <div className="chart-tip" style={{ left: `${((PAD.left + band * (active + 0.5)) / WIDTH) * 100}%` }} aria-hidden="true">
        <b>{shown.label}</b>
        {shown.values.map((value, i) => <span key={series[i].name}><i className="chart-swatch" style={{ background: series[i].color }} />{series[i].name}: {value}</span>)}
      </div>}
    </div>
    <details className="chart-table">
      <summary>{t('Показать таблицей')}</summary>
      <div className="table-wrap"><table><thead><tr><th></th>{series.map(item => <th key={item.name}>{item.name}</th>)}</tr></thead>
        <tbody>{categories.map((item, index) => <tr key={item.label + index}><td>{item.label}</td>{item.values.map((value, i) => <td key={i}>{value}</td>)}</tr>)}</tbody></table></div>
    </details>
  </figure>;
}
