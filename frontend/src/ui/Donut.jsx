import React, { useEffect, useRef, useState } from 'react';
import { animate, stagger } from 'animejs';
import { motionEnabled } from './motion';

const RADIUS = 60;
const LENGTH = 2 * Math.PI * RADIUS;
// Room for the two round caps plus a visible break between arcs.
const GAP = 11;

/** Ring chart with a labelled legend, so no value is carried by colour alone. */
export function Donut({ title, caption, segments }) {
  const [active, setActive] = useState(null);
  const ring = useRef(null);
  const total = segments.reduce((sum, item) => sum + item.value, 0);
  const visible = segments.filter((item) => item.value > 0);
  const signature = segments.map((item) => item.value).join();

  useEffect(() => {
    const arcs = ring.current?.querySelectorAll('.donut-arc');
    if (!arcs?.length || !motionEnabled()) return undefined;
    const animation = animate(arcs, {
      strokeDasharray: (arc) => [`0 ${LENGTH}`, arc.dataset.dash],
      duration: 1100,
      delay: stagger(120),
      ease: 'inOutQuart',
    });
    return () => { animation.pause(); };
  }, [signature]);

  let start = 0;
  const focused = active === null ? null : segments[active];

  return (
    <article className="donut-card" data-reveal>
      <h3>{title}</h3>
      <div className="donut-body">
        <div className="donut-figure">
          <svg ref={ring} viewBox="0 0 140 140" role="img"
            aria-label={`${title}: ${segments.map((item) => `${item.label} ${item.value}`).join(', ')}`}>
            <circle className="donut-track" cx="70" cy="70" r={RADIUS} />
            {visible.map((item) => {
              const share = (item.value / total) * LENGTH;
              const offset = start;
              start += share;
              const dash = `${Math.max(share - (visible.length > 1 ? GAP : 0), 1)} ${LENGTH}`;
              const index = segments.indexOf(item);
              return <circle key={item.label} className={`donut-arc ${active === index ? 'is-active' : ''}`}
                cx="70" cy="70" r={RADIUS} stroke={item.color} strokeDasharray={dash} data-dash={dash}
                strokeDashoffset={-offset} onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)} />;
            })}
          </svg>
          <div className="donut-center">
            <strong>{focused ? focused.value : total}</strong>
            <small>{focused ? `${total ? Math.round((focused.value / total) * 100) : 0}%` : caption}</small>
          </div>
        </div>
        <ul className="donut-legend">
          {segments.map((item, index) => (
            <li key={item.label} className={active === index ? 'is-active' : ''}
              onMouseEnter={() => setActive(index)} onMouseLeave={() => setActive(null)}>
              <i style={{ background: item.color }} />
              <span>{item.label}</span>
              <b>{item.value}</b>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
