import { afterEach } from 'vitest';

// Tabs live in the address bar: start every test from "/".
afterEach(() => {
  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/');
});
