import React, { useEffect, useRef, useState } from 'react';
import { createTimeline } from 'animejs';
import { Logo } from './Logo';
import { motionEnabled } from './motion';

/** One-time opening animation: the logo pops in, then the app fades in. */
export function Splash() {
  const [visible, setVisible] = useState(motionEnabled);
  const ref = useRef(null);
  useEffect(() => {
    if (!visible) return undefined;
    const timeline = createTimeline({ onComplete: () => setVisible(false) })
      .add(ref.current.querySelector('.splash-logo'), { opacity: [0, 1], translateY: [24, 0], scale: [0.6, 1], rotate: [-6, 0], duration: 620, ease: 'outBack' })
      .add(ref.current.querySelector('p'), { opacity: [0, 1], translateY: [10, 0], duration: 350 }, '-=220')
      .add(ref.current, { opacity: [1, 0], duration: 380, ease: 'inQuad' }, '+=250');
    // Never leave the overlay up if the tab throttles animation frames.
    const fallback = setTimeout(() => setVisible(false), 3000);
    return () => { clearTimeout(fallback); timeline.pause(); };
  }, []);
  if (!visible) return null;
  return (
    <div className="splash" ref={ref} aria-hidden="true">
      <Logo className="splash-logo" size={96} />
      <p>Lockera</p>
    </div>
  );
}
