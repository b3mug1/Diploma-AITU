import { useEffect, useRef } from 'react';

// On phones every table row is drawn as a card, so each cell needs its column heading.
function labelCells(root) {
  root.querySelectorAll('table').forEach(table => {
    const headings = [...(table.tHead?.rows[0]?.cells || [])].map(cell => cell.textContent.trim());
    [...table.tBodies].forEach(body => [...body.rows].forEach(row => [...row.cells].forEach((cell, index) => {
      const label = headings[index] || '';
      if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
    })));
  });
}

export function useTableLabels() {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    labelCells(root);
    const observer = new MutationObserver(() => labelCells(root));
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);
  return ref;
}
