/** Minimal TeX-to-Unicode conversion for stub math rendering.
 *  Equations render as readable Unicode text (e.g. `x²`, `α ≤ √(x)`),
 *  not fully typeset fractions — a KaTeX/WebView renderer can replace
 *  this later without changing callers. */

const SYMBOLS: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ',
  phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃',
  nexists: '∄', emptyset: '∅', varnothing: '∅',
  le: '≤', ge: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡', sim: '∼',
  simeq: '≃', propto: '∝',
  times: '×', cdot: '·', div: '÷', pm: '±', mp: '∓',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', supset: '⊃',
  supseteq: '⊇', cup: '∪', cap: '∩', setminus: '∖',
  to: '→', rightarrow: '→', leftarrow: '←', uparrow: '↑', downarrow: '↓',
  Rightarrow: '⇒', Leftarrow: '⇐', implies: '⇒', iff: '⇔',
  longrightarrow: '⟶',
  sum: 'Σ', prod: 'Π', int: '∫', oint: '∮',
  angle: '∠', perp: '⊥', parallel: '∥', mid: '∣', nmid: '∤',
  circ: '∘', prime: '′',
  left: '', right: '', quad: ' ', qquad: ' ',
};

const FUNCTIONS = new Set([
  'log', 'ln', 'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'sinh', 'cosh',
  'tanh', 'exp', 'min', 'max', 'lim', 'det', 'gcd', 'lcm', 'arg',
]);

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶',
  '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽',
  ')': '⁾', n: 'ⁿ', i: 'ⁱ', x: 'ˣ', ' ': ' ',
};

const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆',
  '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '=': '₌', '(': '₍',
  ')': '₎', a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ',
  m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ',
  v: 'ᵥ', x: 'ₓ', ' ': ' ',
};

const PLACEHOLDERS: Record<string, string> = {
  '{': '\u0001', '}': '\u0002', $: '\u0003', '%': '\u0004', _: '\u0005',
  '&': '\u0006', '#': '\u0007', '\\': '\u0008',
};

function parseBraceGroup(s: string, openIndex: number): { content: string; end: number } | null {
  let depth = 0;
  for (let i = openIndex; i < s.length; i += 1) {
    if (s[i] === '{') depth += 1;
    if (s[i] === '}') {
      depth -= 1;
      if (depth === 0) return { content: s.slice(openIndex + 1, i), end: i + 1 };
    }
  }
  return null;
}

function skipSpaces(s: string, i: number): number {
  let j = i;
  while (j < s.length && s[j] === ' ') j += 1;
  return j;
}

function replaceFractions(s: string): string {
  let result = s;
  for (let iter = 0; iter < 50; iter += 1) {
    const match = /\\(?:d|t)?frac(?![a-zA-Z])/.exec(result);
    if (!match) return result;
    const start = match.index;
    const firstOpen = skipSpaces(result, start + match[0].length);
    if (result[firstOpen] !== '{') return result;
    const first = parseBraceGroup(result, firstOpen);
    if (!first) return result;
    const secondOpen = skipSpaces(result, first.end);
    if (result[secondOpen] !== '{') return result;
    const second = parseBraceGroup(result, secondOpen);
    if (!second) return result;
    result = `${result.slice(0, start)}(${first.content})/(${second.content})${result.slice(second.end)}`;
  }
  return result;
}

function replaceSqrt(s: string): string {
  let result = s;
  for (let iter = 0; iter < 50; iter += 1) {
    const index = result.indexOf('\\sqrt');
    if (index === -1) return result;
    const after = skipSpaces(result, index + 5);
    if (result[after] === '[') {
      // \\sqrt[n]{x} — drop the optional index, keep the radicand.
      const close = result.indexOf(']', after);
      if (close === -1) return result;
      const brace = skipSpaces(result, close + 1);
      if (result[brace] !== '{') return result;
      const group = parseBraceGroup(result, brace);
      if (!group) return result;
      result = `${result.slice(0, index)}√(${group.content})${result.slice(group.end)}`;
      continue;
    }
    if (result[after] === '{') {
      const group = parseBraceGroup(result, after);
      if (!group) return result;
      result = `${result.slice(0, index)}√(${group.content})${result.slice(group.end)}`;
      continue;
    }
    const ch = result[after] ?? '';
    result = `${result.slice(0, index)}√${ch}${result.slice(after + 1)}`;
  }
  return result;
}

function mapScript(content: string, map: Record<string, string>, marker: string): string {
  const chars = [...content];
  if (chars.every((ch) => map[ch] !== undefined)) {
    return chars.map((ch) => map[ch]).join('');
  }
  return `${marker}(${content})`;
}

function replaceScripts(s: string): string {
  let result = s;
  for (let iter = 0; iter < 100; iter += 1) {
    const sup = result.indexOf('^{');
    const sub = result.indexOf('_{');
    const at = sup === -1 ? sub : sub === -1 ? sup : Math.min(sup, sub);
    if (at === -1) break;
    const isSup = result[at] === '^';
    const group = parseBraceGroup(result, at + 1);
    if (!group) break;
    const mapped = mapScript(group.content, isSup ? SUPERSCRIPT : SUBSCRIPT, isSup ? '^' : '_');
    result = `${result.slice(0, at)}${mapped}${result.slice(group.end)}`;
  }
  // Bare scripts without braces: x^10, y_1 (whole alphanumeric run)
  result = result.replace(/([^\s])\^([0-9a-zA-Z+\-]+)/g, (_m, base: string, seq: string) => {
    const chars = [...seq];
    return chars.every((ch) => SUPERSCRIPT[ch] !== undefined)
      ? `${base}${chars.map((ch) => SUPERSCRIPT[ch]).join('')}`
      : `${base}^${seq}`;
  });
  result = result.replace(/([^\s])_([0-9a-zA-Z+\-]+)/g, (_m, base: string, seq: string) => {
    const chars = [...seq];
    return chars.every((ch) => SUBSCRIPT[ch] !== undefined)
      ? `${base}${chars.map((ch) => SUBSCRIPT[ch]).join('')}`
      : `${base}_${seq}`;
  });
  return result;
}

export function texToUnicode(tex: string): string {
  let s = tex;
  // Protect escaped literals so brace/script parsing ignores them.
  s = s.replace(/\\([{}$%_&#\\])/g, (_m, ch: string) => PLACEHOLDERS[ch] ?? ch);
  s = s.replace(/\\[,;: ]/g, ' ');
  s = replaceFractions(s);
  s = replaceSqrt(s);
  s = replaceScripts(s);
  s = s.replace(/\\([a-zA-Z]+)/g, (_m, name: string) => {
    if (SYMBOLS[name] !== undefined) return SYMBOLS[name];
    if (FUNCTIONS.has(name)) return name;
    return name;
  });
  s = s.replace(/\\text\{([^{}]*)\}/g, '$1');
  s = s.replace(/[{}]/g, '');
  s = s.replace(/~/g, ' ');
  for (const [ch, placeholder] of Object.entries(PLACEHOLDERS)) {
    s = s.replaceAll(placeholder, ch);
  }
  return s.replace(/\s+/g, ' ').trim();
}

export type MathPart =
  | { kind: 'text'; content: string }
  | { kind: 'inline'; content: string }
  | { kind: 'block'; content: string };

/** Split Markdown source on `$…$` (inline) and `$$…$$` (display) math.
 *  `\$` is an escaped literal dollar. Unterminated delimiters stay text. */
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
