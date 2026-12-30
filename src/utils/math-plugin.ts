import { splitMath } from './tex';

/** Structural token shapes (markdown-it is untyped in this project, so we
 *  describe only the fields the plugin touches). */
type MdToken = {
  type: string;
  tag: string;
  nesting: number;
  level: number;
  block: boolean;
  content: string;
  children: MdToken[] | null;
  markup: string;
  info: string;
  attrs: [string, string][] | null;
  map: [number, number] | null;
};

type MdState = { tokens: MdToken[] };

export type MarkdownItLike = {
  core: {
    ruler: {
      push: (name: string, fn: (state: MdState) => void) => void;
    };
  };
};

function expandTextToken(token: MdToken): MdToken[] {
  const parts = splitMath(token.content);
  if (parts.every((part) => part.kind === 'text')) return [token];
  return parts
    .filter((part) => part.content.length > 0)
    .map((part): MdToken => {
      if (part.kind === 'text') return { ...token, content: part.content };
      return {
        ...token,
        type: part.kind === 'block' ? 'math_block' : 'math_inline',
        content: part.content,
        markup: part.kind === 'block' ? '$$' : '$',
        children: null,
      };
    });
}

/** markdown-it core plugin: rewrite plain text tokens in inline content
 *  into `math_inline` / `math_block` tokens. Code spans/blocks contain no
 *  plain text tokens here, so `$` inside code is never parsed as math. */
export function mathPlugin(md: MarkdownItLike): void {
  md.core.ruler.push('math', (state) => {
    for (const token of state.tokens) {
      if (token.type === 'inline' && token.children) {
        token.children = token.children.flatMap((child) =>
          child.type === 'text' ? expandTextToken(child) : [child],
        );
      }
    }
  });
}
