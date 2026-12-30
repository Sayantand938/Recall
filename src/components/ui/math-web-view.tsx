import { memo, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview/lib/WebViewTypes';

import { AppText } from './app-text';
import { colors } from '@/theme/colors';

const KATEX_CSS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css';
const KATEX_JS_URL = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';

/** KaTeX renders at 1.21em by default; scale the host font size down so
 *  math matches the surrounding text size. */
const KATEX_EM = 1.21;

const INLINE_PLACEHOLDER_HEIGHT = 36;
const BLOCK_PLACEHOLDER_HEIGHT = 72;
/** Used before the root View reports its width (first layout pass). */
const FALLBACK_WIDTH = 320;

/** JSON-encode a string for embedding inside an inline <script> block.
 *  `<` is escaped so LaTeX containing `</script>` cannot break out of the
 *  script element; U+2028/U+2029 are escaped for older JS parsers. */
function escapeForInlineScript(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003C')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Build the WebView HTML for one formula. KaTeX loads from the jsDelivr
 * CDN (cached by the WebView after the first load). If the CDN is
 * unreachable the page falls back to showing the raw LaTeX source, and
 * the measured content size is posted back to React Native so the WebView
 * can resize itself. Colors come from theme tokens — the background is
 * OLED black so the WebView blends into the screen.
 */
function buildMathHtml(latex: string, displayMode: boolean, fontSize: number, color: string): string {
  const background = colors.background;
  const katexFontSize = Math.round(fontSize / KATEX_EM);
  const mathDisplay = displayMode ? 'block' : 'inline-block';
  const mathAlign = displayMode ? 'text-align: center;' : 'white-space: nowrap;';

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="${KATEX_CSS_URL}">
<script src="${KATEX_JS_URL}" onerror="window.__katexFailed=true"></script>
<style>
  html, body { margin: 0; padding: 0; background: ${background}; }
  #math {
    display: ${mathDisplay};
    box-sizing: border-box;
    ${displayMode ? 'width: 100%; padding: 8px 4px;' : 'padding: 4px;'}
    ${mathAlign}
    font-size: ${katexFontSize}px;
    line-height: normal;
    color: ${color};
  }
  #math .katex { color: ${color}; }
  #math .fallback {
    font-family: monospace;
    white-space: pre-wrap;
    word-break: break-all;
    color: ${color};
  }
</style>
</head>
<body>
<div id="math"></div>
<script>
(function () {
  var latex = ${escapeForInlineScript(latex)};
  var displayMode = ${displayMode ? 'true' : 'false'};
  var el = document.getElementById('math');
  function postSize() {
    try {
      var rect = el.getBoundingClientRect();
      window.ReactNativeWebView.postMessage(JSON.stringify({
        width: Math.ceil(rect.width) + 2,
        height: Math.ceil(rect.height) + 2
      }));
    } catch (e) {}
  }
  function showFallback() {
    el.className = 'fallback';
    el.textContent = (displayMode ? '$$' : '$') + latex + (displayMode ? '$$' : '$');
    postSize();
  }
  if (typeof window.katex === 'undefined' || window.__katexFailed) {
    showFallback();
    return;
  }
  try {
    window.katex.render(latex, el, { displayMode: displayMode, throwOnError: false });
  } catch (e) {
    showFallback();
    return;
  }
  postSize();
  window.addEventListener('load', postSize);
  if (document.fonts && document.fonts.ready) { document.fonts.ready.then(postSize); }
  if (typeof ResizeObserver !== 'undefined') { new ResizeObserver(postSize).observe(el); }
})();
</script>
</body>
</html>`;
}

export type MathWebViewProps = {
  latex: string;
  displayMode: boolean;
  fontSize: number;
  color: string;
  /** Width available to the whole text block; inline math never
   *  grows beyond it. 0 until the first layout pass. */
  maxWidth: number;
};

/**
 * One formula rendered by KaTeX inside a WebView. Memoized so parent
 * re-renders never reload the page, and mounted one frame late so a
 * screen holding several formulas stays responsive while navigating.
 * pointerEvents is disabled so taps and scrolls pass through to the
 * surrounding Pressable/ScrollView.
 */
export const MathWebView = memo(function MathWebView({
  latex,
  displayMode,
  fontSize,
  color,
  maxWidth,
}: MathWebViewProps) {
  // Measurement and failure are stored together with the formula they
  // belong to, so a prop change invalidates them by comparison during
  // render — no reset effect needed.
  const [measurement, setMeasurement] = useState<{
    latex: string;
    displayMode: boolean;
    width: number;
    height: number;
  } | null>(null);
  const [failure, setFailure] = useState<{ latex: string; displayMode: boolean } | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const size =
    measurement?.latex === latex && measurement.displayMode === displayMode ? measurement : null;
  const failed = failure?.latex === latex && failure.displayMode === displayMode;

  const html = useMemo(
    () => buildMathHtml(latex, displayMode, fontSize, color),
    [latex, displayMode, fontSize, color],
  );

  const rawSource = displayMode ? `$$${latex}$$` : `$${latex}$`;

  if (failed) {
    // WebView-level failure: fall back to the raw LaTeX source.
    return <AppText variant="small">{rawSource}</AppText>;
  }

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data: unknown = JSON.parse(event.nativeEvent.data);
      if (typeof data !== 'object' || data === null) return;
      const { width, height } = data as { width?: unknown; height?: unknown };
      if (typeof width !== 'number' || typeof height !== 'number') return;
      if (!Number.isFinite(width) || !Number.isFinite(height) || height <= 0) return;
      setMeasurement({
        latex,
        displayMode,
        width: maxWidth > 0 ? Math.min(Math.ceil(width), maxWidth) : Math.ceil(width),
        height: Math.ceil(height),
      });
    } catch {
      // Ignore malformed messages from the page.
    }
  };

  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={`Math: ${latex}`}
      style={displayMode ? { width: '100%' } : undefined}>
      {mounted ? (
        <WebView
          source={{ html }}
          originWhitelist={['*']}
          javaScriptEnabled
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          pointerEvents="none"
          onMessage={handleMessage}
          onError={() => setFailure({ latex, displayMode })}
          onHttpError={() => setFailure({ latex, displayMode })}
          style={{
            width: displayMode
              ? '100%'
              : (size?.width ?? (maxWidth > 0 ? maxWidth : FALLBACK_WIDTH)),
            height: size?.height ?? (displayMode ? BLOCK_PLACEHOLDER_HEIGHT : INLINE_PLACEHOLDER_HEIGHT),
            backgroundColor: colors.background,
          }}
        />
      ) : (
        // First-frame placeholder; the raw source stays readable until
        // the WebView takes over.
        <AppText variant="small">{rawSource}</AppText>
      )}
    </View>
  );
});
