import React from 'react';

// Each curtain is a row of vertical rays standing on a wavy lower edge; CSS blur melts them into light.
const RAYS = 64;
const WIDTH = 1000;

function curtain({ base, slope, wave, height, phase }) {
  return Array.from({ length: RAYS }, (_, index) => {
    const x = index / (RAYS - 1);
    const edge = base + slope * x + wave * Math.sin(x * 6.2 + phase) + wave * 0.35 * Math.sin(x * 14 + phase * 2);
    const length = height * (0.72 + 0.28 * Math.sin(x * 23 + phase));
    const light = 0.5 + 0.3 * Math.sin(x * 9 + phase) + 0.2 * Math.sin(x * 41 + phase * 3);
    return { x: x * WIDTH - 10, y: edge - length, height: length, opacity: Math.max(0.08, light) };
  });
}

const curtains = [
  { name: 'far', rays: curtain({ base: 300, slope: -90, wave: 42, height: 330, phase: 0.6 }), stops: ['#7c3aed', '#1b6ef3', '#1b6ef3'] },
  { name: 'main', rays: curtain({ base: 250, slope: 110, wave: 55, height: 300, phase: 2.4 }), stops: ['#7c3aed', '#1b6ef3', '#00c2ff'] },
  { name: 'near', rays: curtain({ base: 330, slope: -150, wave: 34, height: 170, phase: 4.3 }), stops: ['#1b6ef3', '#00c2ff', '#00ffa3'] },
];

/** Decorative northern lights behind the sign-in form. */
export function Aurora() {
  return (
    <div className="aurora" aria-hidden="true">
      <div className="aurora-stars" />
      <div className="aurora-sky">
        {curtains.map(({ name, rays, stops }) => (
          <svg key={name} className={`aurora-curtain aurora-${name}`} viewBox={`0 0 ${WIDTH} 600`} preserveAspectRatio="xMidYMin slice" focusable="false">
            <defs>
              <linearGradient id={`aurora-${name}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={stops[0]} stopOpacity="0" />
                <stop offset=".35" stopColor={stops[0]} stopOpacity=".35" />
                <stop offset=".68" stopColor={stops[1]} stopOpacity=".75" />
                <stop offset=".9" stopColor={stops[2]} stopOpacity=".9" />
                <stop offset="1" stopColor={stops[2]} stopOpacity="0" />
              </linearGradient>
            </defs>
            {rays.map((ray) => <rect key={ray.x} x={ray.x} y={ray.y} width="20" height={ray.height} opacity={ray.opacity} fill={`url(#aurora-${name})`} />)}
          </svg>
        ))}
      </div>
      <div className="aurora-grain" />
    </div>
  );
}
