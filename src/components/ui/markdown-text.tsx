import { Text, View } from 'react-native';
import Markdown, { MarkdownIt } from 'react-native-markdown-display';

import { CsvTable } from './csv-table';
import { MathWebView } from './math-web-view';
import { colors, fonts, radius } from '@/theme/colors';
import { mathPlugin } from '@/utils/math-plugin';

const markdownIt = MarkdownIt({ typographer: true });
mathPlugin(markdownIt);

export type MarkdownTextProps = {
  children: string;
  small?: boolean;
};

/** Renders Markdown stored in note fields (Question, Options, Explanation)
 *  with `$…$` / `$$…$$` math (rendered as KaTeX via WebView) and ```csv
 *  fences rendered as real tables. The Answer field is an integer 1–4 and
 *  never renders through Markdown. Styles come from the token source —
 *  this renderer takes a style object, so token classes cannot be used.
 *
 *  Math is rendered by MathWebView (KaTeX in a WebView) rather than
 *  Unicode text — proper LaTeX rendering for fractions, sums, roots, etc.
 *  Each formula is one WebView; the component is memoized and the WebView
 *  HTTP cache shares KaTeX CDN assets across instances. */
export function MarkdownText({ children, small = false }: MarkdownTextProps) {
  const bodySize = small ? 14 : 16;
  const bodyLeading = small ? 20 : 24;

  return (
    <View onLayout={() => {}}>
      <Markdown
        markdownit={markdownIt}
        rules={{
          math_inline: (node) => (
            <MathWebView
              key={node.key}
              latex={node.content}
              displayMode={false}
              fontSize={bodySize}
              color={colors.textPrimary}
              maxWidth={0}
            />
          ),
          math_block: (node) => (
            <MathWebView
              key={node.key}
              latex={node.content}
              displayMode
              fontSize={bodySize + 4}
              color={colors.textPrimary}
              maxWidth={0}
            />
          ),
          fence: (node, _children, _parent, styles) => {
            const info = (node as typeof node & { sourceInfo?: string }).sourceInfo;
            if (info?.trim().toLowerCase() === 'csv') {
              return <CsvTable key={node.key} csv={node.content} />;
            }
            let { content } = node;
            if (typeof content === 'string' && content.endsWith('\n')) {
              content = content.substring(0, content.length - 1);
            }
            return (
              <Text key={node.key} style={[styles.fence]}>
                {content}
              </Text>
            );
          },
        }}
      style={{
        body: { color: colors.textPrimary, fontSize: bodySize, lineHeight: bodyLeading, fontFamily: fonts.jbRegular },
        paragraph: { color: colors.textPrimary, fontSize: bodySize, lineHeight: bodyLeading, fontFamily: fonts.jbRegular },
        heading1: { color: colors.textPrimary, fontSize: 24, fontFamily: fonts.jbBold, lineHeight: 32 },
        heading2: { color: colors.textPrimary, fontSize: 20, fontFamily: fonts.jbBold, lineHeight: 28 },
        heading3: { color: colors.textPrimary, fontSize: 17, fontFamily: fonts.jbBold, lineHeight: 24 },
        heading4: { color: colors.textPrimary, fontSize: bodySize, fontFamily: fonts.jbBold, lineHeight: bodyLeading },
        heading5: { color: colors.textPrimary, fontSize: bodySize, fontFamily: fonts.jbBold, lineHeight: bodyLeading },
        heading6: { color: colors.textPrimary, fontSize: bodySize, fontFamily: fonts.jbBold, lineHeight: bodyLeading },
        strong: { color: colors.textPrimary, fontFamily: fonts.jbBold },
        em: { color: colors.textPrimary, fontFamily: fonts.jbRegularItalic },
        link: { color: colors.textSecondary, textDecorationLine: 'underline', fontFamily: fonts.jbRegular },
        code_inline: {
          backgroundColor: colors.surfaceElevated,
          color: colors.textPrimary,
          borderRadius: Number.parseInt(radius.chip, 10),
          paddingHorizontal: 4,
          fontFamily: fonts.jbRegular,
        },
        code_block: {
          backgroundColor: colors.surface,
          color: colors.textPrimary,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Number.parseInt(radius.widget, 10),
          padding: 12,
          fontFamily: fonts.jbRegular,
        },
        fence: {
          backgroundColor: colors.surface,
          color: colors.textPrimary,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: Number.parseInt(radius.widget, 10),
          padding: 12,
          fontFamily: fonts.jbRegular,
        },
        blockquote: {
          backgroundColor: colors.surface,
          borderLeftColor: colors.border,
          borderLeftWidth: 3,
          paddingLeft: 12,
          paddingVertical: 4,
          marginVertical: 4,
        },
        bullet_list_icon: { color: colors.textSecondary },
        ordered_list_icon: { color: colors.textSecondary },
        hr: { backgroundColor: colors.border, height: 1 },
      }}>
        {children}
      </Markdown>
    </View>
  );
}
