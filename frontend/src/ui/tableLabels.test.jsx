// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { useTableLabels } from './tableLabels';

afterEach(cleanup);

function Demo({ rows }) {
  const ref = useTableLabels();
  return <div ref={ref}><table><thead><tr><th>Шкафчик</th><th>Статус</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row}><td>{row}</td><td>Свободен</td></tr>)}</tbody></table></div>;
}

const labels = container => [...container.querySelectorAll('td')].map(cell => cell.getAttribute('data-label'));

it('labels cells with their column heading, including rows added later', async () => {
  const { container, rerender } = render(<Demo rows={['A-1']} />);
  expect(labels(container)).toEqual(['Шкафчик', 'Статус']);

  rerender(<Demo rows={['A-1', 'A-2']} />);
  await waitFor(() => expect(labels(container)).toEqual(['Шкафчик', 'Статус', 'Шкафчик', 'Статус']));
});
