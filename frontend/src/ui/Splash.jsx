import React, { useEffect, useRef, useState } from 'react';
import { createTimeline, stagger } from 'animejs';
import { motionEnabled } from './motion';

/** One-time opening animation: locker doors assemble, then the app fades in. */
export function Splash() {
  const [visible, setVisible] = useState(motionEnabled);
  const ref = useRef(null);
  useEffect(() => {
    if (!visible) return undefined;
    const doors = ref.current.querySelectorAll('.splash-doors i');
    const timeline = createTimeline({ onComplete: () => setVisible(false) })
      .add(doors, { opacity: [0, 1], translateY: [40, 0], scale: [0.6, 1], duration: 520, delay: stagger(70), ease: 'outBack' })
      .add(ref.current.querySelector('p'), { opacity: [0, 1], translateY: [10, 0], duration: 350 }, '-=200')
      .add(ref.current, { opacity: [1, 0], duration: 380, ease: 'inQuad' }, '+=250');
    // Never leave the overlay up if the tab throttles animation frames.
    const fallback = setTimeout(() => setVisible(false), 3000);
    return () => { clearTimeout(fallback); timeline.pause(); };
  }, []);
  if (!visible) return null;
  return (
    <div className="splash" ref={ref} aria-hidden="true">
      <div className="splash-doors"><i /><i /><i /><i /><i /><i /></div>
      <p>AITU Lockers</p>
    </div>
  );
}
