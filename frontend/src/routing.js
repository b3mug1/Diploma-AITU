import { useCallback, useEffect, useState } from 'react';

// Every section address the app knows, for any role. Keep in step with
// the SPA routes in frontend/nginx.conf.
export const knownSections = [
  'lockers', 'students', 'assignments', 'repairs', 'users',
  'home', 'requests', 'profile', 'guide',
  'queue', 'done',
  'notifications', 'audit', 'reports',
];

const NAVIGATE_EVENT = 'app-navigate';

/** The section part of a path: "/lockers/" -> "lockers", "/" -> "". */
export function pathSection(pathname = window.location.pathname) {
  return pathname.replace(/^\/+|\/+$/g, '');
}

/** "/l/<number>": the address printed on a locker sticker. */
export function isStickerPath(pathname = window.location.pathname) {
  return /^\/l\/[^/]+\/?$/.test(pathname);
}

export function isKnownPath(pathname = window.location.pathname) {
  const section = pathSection(pathname);
  return section === '' || knownSections.includes(section) || isStickerPath(pathname);
}

export function navigate(path, { replace = false } = {}) {
  if (path === window.location.pathname) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', path);
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function usePathname() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  useEffect(() => {
    const update = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', update);
    window.addEventListener(NAVIGATE_EVENT, update);
    return () => {
      window.removeEventListener('popstate', update);
      window.removeEventListener(NAVIGATE_EVENT, update);
    };
  }, []);
  return pathname;
}

/** A dashboard tab kept in the address bar: "/" shows the fallback tab. */
export function useRouteTab(ids, fallback) {
  const section = pathSection(usePathname());
  const tab = ids.includes(section) ? section : fallback;
  const setTab = useCallback((next) => navigate(`/${next}`), []);
  return [tab, setTab];
}
