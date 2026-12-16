import { injectLoopGuards } from './codeSandboxGuard.js';
import {
  SANDBOX_RUNTIME_ASSET_MAP,
  resolveSandboxAssetUri
} from './sandboxAssets.js';

export const SANDBOX_CSP_CONTENT = [
  "default-src 'none'",
  'base-uri https://invalid-sandbox-origin.invalid',
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  'media-src data: blob:',
  "connect-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "form-action 'none'"
].join('; ') + ';';

/**
 * Resolves the active HTML, CSS, and JS strings for a Web Development question.
 * When `draftQIdx !== selectedQuestionIndex` (e.g., Render-1 of a question switch
 * before passive useEffect syncs React state), it ignores stale drafts from the
 * previous question and resolves directly from `answer` or starter `initial*` code.
 */
export function resolveWebQuestionDrafts({
  question,
  answer,
  selectedQuestionIndex,
  draftQIdx,
  draftHtml,
  draftCss,
  draftJs
} = {}) {
  if (!question) {
    return { html: '', css: '', js: '', isCurrent: false };
  }

  const starterHtml = question.initialHtml || question.initialCode?.html || '';
  const starterCss = question.initialCss || question.initialCode?.css || '';
  const starterJs = question.initialJs || question.initialCode?.js || '';

  const fallbackHtml = (answer && answer.submittedHtml !== undefined && answer.submittedHtml !== null && answer.submittedHtml !== '')
    ? answer.submittedHtml
    : starterHtml;
  const fallbackCss = (answer && answer.submittedCss !== undefined && answer.submittedCss !== null && answer.submittedCss !== '')
    ? answer.submittedCss
    : starterCss;
  const fallbackJs = (answer && answer.submittedJs !== undefined && answer.submittedJs !== null && answer.submittedJs !== '')
    ? answer.submittedJs
    : starterJs;

  const isCurrent =
    draftQIdx !== undefined &&
    draftQIdx !== null &&
    draftQIdx === selectedQuestionIndex;

  return {
    html: isCurrent
      ? ((draftHtml !== undefined && draftHtml !== null && draftHtml !== '') ? draftHtml : fallbackHtml)
      : fallbackHtml,
    css: isCurrent
      ? ((draftCss !== undefined && draftCss !== null && draftCss !== '') ? draftCss : fallbackCss)
      : fallbackCss,
    js: isCurrent
      ? ((draftJs !== undefined && draftJs !== null && draftJs !== '') ? draftJs : fallbackJs)
      : fallbackJs,
    isCurrent
  };
}

function escapeStyleContent(css) {
  return String(css || '').replace(/<\/style/gi, '<\\/style');
}

function escapeScriptContent(js) {
  return String(js || '').replace(/<\/script/gi, '<\\/script');
}

/**
 * Rewrites local CSS `url(...)` references (e.g. `url("painting.jpg")`) to bundled Data URIs.
 * Leaves external URLs untouched so CSP blocks outbound requests cleanly.
 */
export function rewriteLocalAssetsInCss(css) {
  return String(css || '').replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, _quote, rawUrl) => {
    const resolved = resolveSandboxAssetUri(rawUrl);
    return resolved ? `url("${resolved}")` : full;
  });
}

function rewriteSrcsetValue(srcsetVal) {
  return String(srcsetVal || '')
    .split(',')
    .map((candidate) => {
      const trimmed = candidate.trim();
      if (!trimmed) return candidate;
      const parts = trimmed.split(/\s+/);
      const resolved = resolveSandboxAssetUri(parts[0]);
      if (!resolved) return candidate;
      parts[0] = resolved;
      return parts.join(' ');
    })
    .join(', ');
}

/**
 * Rewrites local relative `src`, `poster`, `srcset`, and inline `<style>` `url(...)` references
 * inside HTML markup while preserving `<script>` code blocks intact.
 */
export function rewriteLocalAssetsInHtml(html) {
  const input = String(html || '');
  // Split around <script>...</script> so JS string literals inside HTML aren't regex-mangled.
  const segments = input.split(/(<script\b[^>]*>[\s\S]*?<\/script>)/gi);

  return segments
    .map((seg, idx) => {
      if (idx % 2 === 1) return seg;

      // Strip candidate-supplied CSP/base tags inside full HTML submissions.
      let sanitized = seg
        .replace(/<meta\b[^>]*http-equiv\s*=\s*['"]?Content-Security-Policy['"]?[^>]*>/gi, '')
        .replace(/<base\b[^>]*>/gi, '');

      // Rewrite <style>...</style> blocks cleanly.
      sanitized = sanitized.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_m, open, body, close) => {
        return `${open}${rewriteLocalAssetsInCss(body)}${close}`;
      });

      // Rewrite local attributes on non-script HTML tags.
      sanitized = sanitized.replace(/<([a-zA-Z][a-zA-Z0-9-]*)\b([^>]*)>/g, (tagFull, tagName, attrs) => {
        if (!attrs || /^script$/i.test(tagName)) return tagFull;

        let nextAttrs = attrs.replace(
          /(\s(?:src|poster)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
          (attrFull, prefix, dq, sq, uq) => {
            const rawVal = dq !== undefined ? dq : (sq !== undefined ? sq : uq);
            const resolved = resolveSandboxAssetUri(rawVal);
            return resolved ? `${prefix}"${resolved}"` : attrFull;
          }
        );

        nextAttrs = nextAttrs.replace(
          /(\ssrcset\s*=\s*)(?:"([^"]*)"|'([^']*)')/gi,
          (attrFull, prefix, dq, sq) => {
            const rawVal = dq !== undefined ? dq : sq;
            const rewritten = rewriteSrcsetValue(rawVal);
            return rewritten !== rawVal ? `${prefix}"${rewritten}"` : attrFull;
          }
        );

        return `<${tagName}${nextAttrs}>`;
      });

      return sanitized;
    })
    .join('');
}

const SERIALIZED_ASSET_MAP = JSON.stringify(SANDBOX_RUNTIME_ASSET_MAP);
let _cachedConsoleShimScript = null;

function buildConsoleShimScript() {
  if (_cachedConsoleShimScript) return _cachedConsoleShimScript;

  _cachedConsoleShimScript = `(function() {
  var ASSET_MAP = ${SERIALIZED_ASSET_MAP};
  var URI_SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:|\\/\\/)/i;

  function serializeArg(val) {
    if (typeof val === 'string') return val;
    if (val instanceof Error) return val.message || String(val);
    if (typeof val === 'object' && val !== null) {
      try { return JSON.stringify(val); } catch (_) { return String(val); }
    }
    return String(val);
  }
  function emitLog(level, argsLike) {
    try {
      var text = Array.prototype.map.call(argsLike, serializeArg).join(' ');
      window.parent.postMessage({ type: 'WEB_CONSOLE_LOG', level: level, text: text }, '*');
      window.parent.postMessage({ type: 'IFRAME_CONSOLE_LOG', level: level, text: text }, '*');
    } catch (_) {}
  }
  function emitDirect(level, msg) {
    emitLog(level, [msg]);
  }

  var _log = console.log;
  var _warn = console.warn;
  var _err = console.error;
  console.log = function() {
    if (_log) _log.apply(console, arguments);
    emitLog('log', arguments);
  };
  console.warn = function() {
    if (_warn) _warn.apply(console, arguments);
    emitLog('warn', arguments);
  };
  console.error = function() {
    if (_err) _err.apply(console, arguments);
    emitLog('error', arguments);
  };
  window.onerror = function(msg, url, line) {
    var errText = String(msg || 'Script Error') + (line ? ' (line ' + line + ')' : '');
    emitDirect('error', errText);
    return true;
  };
  window.addEventListener('unhandledrejection', function(event) {
    var reason = event && event.reason ? (event.reason.message || String(event.reason)) : 'Unhandled Promise rejection';
    emitDirect('error', reason);
  });

  function resolveLocalAsset(rawUrl) {
    if (typeof rawUrl !== 'string') return null;
    var trimmed = rawUrl.trim();
    if (!trimmed || URI_SCHEME_RE.test(trimmed)) return null;
    var clean = trimmed.split(/[?#]/)[0].replace(/\\\\/g, '/').replace(/^(\\.\\/|\\/)+/, '');
    var parts = clean.split('/');
    var base = (parts[parts.length - 1] || '').toLowerCase();
    return Object.prototype.hasOwnProperty.call(ASSET_MAP, base) ? ASSET_MAP[base] : null;
  }

  function rewriteHtmlFragmentAssets(fragment) {
    if (typeof fragment !== 'string' || fragment.indexOf('src') === -1) return fragment;
    return fragment.replace(/(<(?:img|source)\\b[^>]*?\\ssrc\\s*=\\s*)(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/gi, function(full, prefix, dq, sq, uq) {
      var val = dq !== undefined ? dq : (sq !== undefined ? sq : uq);
      var resolved = resolveLocalAsset(val);
      return resolved ? prefix + '"' + resolved + '"' : full;
    });
  }

  try {
    var srcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (srcDesc && srcDesc.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: srcDesc.enumerable,
        get: srcDesc.get,
        set: function(val) {
          var resolved = resolveLocalAsset(val);
          return srcDesc.set.call(this, resolved || val);
        }
      });
    }
    var origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, value) {
      if (typeof name === 'string' && name.toLowerCase() === 'src' && (this.tagName === 'IMG' || this.tagName === 'SOURCE')) {
        var resolved = resolveLocalAsset(String(value));
        if (resolved) value = resolved;
      }
      return origSetAttr.call(this, name, value);
    };
    var innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    if (innerDesc && innerDesc.set) {
      Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: true,
        enumerable: innerDesc.enumerable,
        get: innerDesc.get,
        set: function(val) {
          return innerDesc.set.call(this, rewriteHtmlFragmentAssets(val));
        }
      });
    }
  } catch (_) {}

  document.addEventListener('securitypolicyviolation', function(e) {
    var target = (e && e.blockedURI) ? e.blockedURI : 'external resource';
    var directive = (e && e.effectiveDirective) ? e.effectiveDirective : 'policy';
    emitDirect('error', '[Sandbox Security] Blocked external ' + directive + ' request (' + target + '). Outbound network calls are disabled.');
  });

  window.addEventListener('error', function(e) {
    var t = e && e.target;
    if (t && t.tagName === 'IMG') {
      var rawSrc = t.getAttribute('src') || '';
      if (rawSrc && rawSrc.indexOf('data:') !== 0) {
        emitDirect('warn', '[Sandbox Assets] Image "' + rawSrc + '" failed to load. Check bundled asset filenames in the Assets panel.');
      }
    }
  }, true);

  try {
    window.fetch = function(url) {
      emitDirect('error', '[Sandbox Security] Blocked fetch("' + String(url || '') + '"): outbound network calls are disabled.');
      return Promise.reject(new TypeError('Outbound network requests are disabled in the exam sandbox.'));
    };
    window.XMLHttpRequest = function() {
      return {
        open: function(_m, url) {
          emitDirect('error', '[Sandbox Security] Blocked XMLHttpRequest("' + String(url || '') + '"): outbound network calls are disabled.');
          throw new Error('Outbound XMLHttpRequest is disabled in the exam sandbox.');
        },
        send: function() {},
        setRequestHeader: function() {}
      };
    };
    window.WebSocket = function(url) {
      emitDirect('error', '[Sandbox Security] Blocked WebSocket("' + String(url || '') + '"): outbound network calls are disabled.');
      throw new Error('WebSocket connections are disabled in the exam sandbox.');
    };
    window.EventSource = function(url) {
      emitDirect('error', '[Sandbox Security] Blocked EventSource("' + String(url || '') + '"): outbound network calls are disabled.');
      throw new Error('EventSource connections are disabled in the exam sandbox.');
    };
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      Object.defineProperty(navigator, 'sendBeacon', {
        configurable: true,
        value: function(url) {
          emitDirect('error', '[Sandbox Security] Blocked navigator.sendBeacon("' + String(url || '') + '"): outbound network calls are disabled.');
          return false;
        }
      });
    }
  } catch (_) {}
})();`;

  return _cachedConsoleShimScript;
}

/**
 * Compiles HTML, CSS, and guarded JS into an isolated srcDoc HTML document.
 * Handles both HTML body fragments and full `<!DOCTYPE html>...</html>` templates.
 */
export function buildWebPreviewSrcDoc({
  html = '',
  css = '',
  js = '',
  timeoutMs = 2000
} = {}) {
  const rewrittenCss = escapeStyleContent(rewriteLocalAssetsInCss(css));
  const rewrittenHtml = rewriteLocalAssetsInHtml(html);
  const guardedJs = escapeScriptContent(injectLoopGuards(js || '', timeoutMs));
  const shimScript = escapeScriptContent(buildConsoleShimScript());

  const securityHeadPrefix = `<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${SANDBOX_CSP_CONTENT}">
<base href="https://invalid-sandbox-origin.invalid/">
<script>
${shimScript}
</script>`;

  const baseAndUserStyle = `<style>
  html, body {
    margin: 0;
    padding: 10px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    word-wrap: break-word;
    box-sizing: border-box;
  }
  *, *:before, *:after {
    box-sizing: inherit;
  }
  ${rewrittenCss}
</style>`;

  const userScriptBlock = `<script>
  try {
    ${guardedJs}
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
  }
</script>`;

  const isFullHtmlDoc =
    /<\s*html\b/i.test(rewrittenHtml) &&
    /<\/\s*head\s*>/i.test(rewrittenHtml) &&
    /<\/\s*body\s*>/i.test(rewrittenHtml);

  if (isFullHtmlDoc) {
    let doc = rewrittenHtml;
    if (/<\s*head\b[^>]*>/i.test(doc)) {
      doc = doc.replace(/<\s*head\b[^>]*>/i, (match) => `${match}\n${securityHeadPrefix}`);
    } else {
      doc = doc.replace(/<\/\s*head\s*>/i, (match) => `${securityHeadPrefix}\n${match}`);
    }
    doc = doc.replace(/<\/\s*head\s*>/i, (match) => `${baseAndUserStyle}\n${match}`);
    doc = doc.replace(/<\/\s*body\s*>/i, (match) => `${userScriptBlock}\n${match}`);
    return doc;
  }

  return `<!DOCTYPE html>
<html>
  <head>
    ${securityHeadPrefix}
    ${baseAndUserStyle}
  </head>
  <body>
    ${rewrittenHtml}
    ${userScriptBlock}
  </body>
</html>`;
}
