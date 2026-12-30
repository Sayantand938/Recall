/** cli-output — plain, parseable text output helpers (TSV tables / CSV cells). */

export function tsv(rows: (string | number)[][]): void {
  for (const row of rows) console.log(row.join('\t'));
}

export function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
