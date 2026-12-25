import { useEffect, useRef, useState } from 'react';
import { animate, stagger } from 'animejs';

// No matchMedia (test runner) or a reduced-motion preference means: show the final state at once.
export function motionEnabled() {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Staggers in every [data-reveal] element of the returned ref when `key` changes. */
export function useReveal(key) {
  const ref = useRef(null);
  useEffect(() => {
    const items = ref.current?.querySelectorAll('[data-reveal]');
    if (!items?.length || !motionEnabled()) return undefined;
    const animation = animate(items, {
      opacity: [0, 1],
      translateY: [18, 0],
      duration: 620,
      delay: stagger(55),
      ease: 'outCubic',
      onComplete: () => items.forEach((item) => { item.style.transform = ''; item.style.opacity = ''; }),
    });
    return () => { animation.revert(); };
  }, [key]);
  return ref;
}

/** Returns [ref, reveal]: reveal() scrolls the element with the ref to the top of the screen after the current update renders. */
export function useScrollIntoView() {
  const ref = useRef(null);
  const [calls, setCalls] = useState(0);
  useEffect(() => {
    // The test runner has no scrollIntoView.
    if (calls) ref.current?.scrollIntoView?.({ behavior: motionEnabled() ? 'smooth' : 'auto', block: 'start' });
  }, [calls]);
  return [ref, () => setCalls((count) => count + 1)];
}

/** True while loading, and for a short moment on first mount so the skeleton does not just flash. */
export function useSkeleton(loading, minimum = 650) {
  const [holding, setHolding] = useState(motionEnabled);
  useEffect(() => {
    if (!holding) return undefined;
    const timer = setTimeout(() => setHolding(false), minimum);
    return () => clearTimeout(timer);
  }, []);
  return loading || holding;
}

export function CountUp({ value }) {
  const [shown, setShown] = useState(() => (motionEnabled() ? 0 : value));
  const from = useRef(shown);
  useEffect(() => {
    if (!motionEnabled()) { setShown(value); return undefined; }
    const state = { current: from.current };
    const animation = animate(state, {
      current: value,
      duration: 900,
      ease: 'outExpo',
      onUpdate: () => { from.current = state.current; setShown(Math.round(state.current)); },
      onComplete: () => { from.current = value; setShown(value); },
    });
    return () => { animation.pause(); };
  }, [value]);
  return shown;
}
