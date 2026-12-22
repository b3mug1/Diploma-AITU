import { expect, it } from 'vitest';
import { credentialsCsv } from './studentAccounts';

it('keeps names from running as spreadsheet formulas', () => {
  const csv = credentialsCsv([{ student_code: 'SYN-1', full_name: '=2+2 "x"', username: 'syn-1', password: '-abc' }]);
  expect(csv.split('\r\n')[1]).toBe(`"SYN-1","'=2+2 ""x""","syn-1","'-abc"`);
});
