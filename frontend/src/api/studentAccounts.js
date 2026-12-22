import { request } from './api';

// Spreadsheet programs run cells that start like a formula.
const cell = (value) => `"${String(value).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

export function credentialsCsv(accounts) {
  const rows = [['student_code', 'full_name', 'username', 'password'],
    ...accounts.map((a) => [a.student_code, a.full_name, a.username, a.password])];
  return rows.map((row) => row.map(cell).join(',')).join('\r\n');
}

function download(text, name) {
  // The BOM makes spreadsheet programs read Cyrillic names correctly.
  const url = URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Creates accounts for students (with an id above `afterId`) who have none, and saves
 * their passwords to a file: the server shows each one only once. Returns how many.
 */
export async function issueStudentAccounts(afterId = 0) {
  const issued = [];
  try {
    for (;;) {
      const { accounts, remaining } = await request('/users/student-accounts', { method: 'POST', body: { after_id: afterId } });
      issued.push(...accounts);
      if (!remaining || !accounts.length) return issued.length;
    }
  } finally {
    // Whatever was created before a failure must not lose its password.
    if (issued.length) download(credentialsCsv(issued), 'student-accounts.csv');
  }
}
