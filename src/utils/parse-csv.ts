/** Parse CSV text (RFC 4180 basics: quoted fields, `""` escapes, CRLF/LF
 *  row breaks) into rows of cell strings. Used to render ```csv fences
 *  as real tables instead of code blocks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldWasQuoted = false;

  const endField = () => {
    row.push(fieldWasQuoted ? field : field.trim());
    field = '';
    fieldWasQuoted = false;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.length === 0) {
      inQuotes = true;
      fieldWasQuoted = true;
    } else if (ch === ',') {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch === '\r') {
      // Row break is the following \n (or a lone \r).
      if (text[i + 1] !== '\n') endRow();
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    endRow();
  }

  // Drop trailing fully-empty rows left by a final newline.
  while (rows.length > 0) {
    const last = rows[rows.length - 1];
    if (last && last.every((cell) => cell.trim() === '')) {
      rows.pop();
    } else {
      break;
    }
  }
  return rows;
}
