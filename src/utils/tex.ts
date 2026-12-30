/** Split Markdown source on `$…$` (inline) and `$$…$$` (display) math.
 *  Used by math-plugin.ts to tokenize math for the MarkdownIt parser.
 *  `\$` is an escaped literal dollar. Unterminated delimiters stay text.
 *  Math rendering itself is handled by MathWebView (KaTeX via WebView)
 *  in markdown-text.tsx — this module only does delimiter splitting. */

export type MathPart =
  | { kind: 'text'; content: string }
  | { kind: 'inline'; content: string }
  | { kind: 'block'; content: string };

export function splitMath(text: string): MathPart[] {
  const parts: MathPart[] = [];
  let buffer = '';
  let i = 0;

  const flushText = () => {
    if (buffer.length > 0) {
      parts.push({ kind: 'text', content: buffer });
      buffer = '';
    }
  };

  while (i < text.length) {
    const ch = text[i];
    if (ch === '\\' && text[i + 1] === '$') {
      buffer += '$';
      i += 2;
      continue;
    }
    if (ch === '$' && text[i + 1] === '$') {
      const end = text.indexOf('$$', i + 2);
      if (end > i + 2) {
        flushText();
        parts.push({ kind: 'block', content: text.slice(i + 2, end) });
        i = end + 2;
        continue;
      }
      buffer += '$$';
      i += 2;
      continue;
    }
    if (ch === '$') {
      const end = text.indexOf('$', i + 1);
      if (end > i + 1) {
        const content = text.slice(i + 1, end);
        if (!content.includes('\n')) {
          flushText();
          parts.push({ kind: 'inline', content });
          i = end + 1;
          continue;
        }
      }
      buffer += '$';
      i += 1;
      continue;
    }
    buffer += ch;
    i += 1;
  }
  flushText();
  return parts;
}
