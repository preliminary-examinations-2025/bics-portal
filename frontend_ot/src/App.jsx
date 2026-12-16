import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldAlert, Camera, Mic, Maximize, AlertTriangle, CheckSquare, Info, Award, Loader2, ArrowRight, Play,
  Check, X, Lock, Eye, Clock, Flag, BookOpen, FileText, Send, HelpCircle, ChevronDown, ExternalLink, ShieldCheck,
  Laptop, Smartphone, Tablet, Terminal, Code, Layers, FileCode, Maximize2, RotateCw, Grid, Copy, Paperclip, CheckCircle, Upload, Printer
} from 'lucide-react';
import Editor from '@monaco-editor/react';

// Modularized Views and Components
import { VerifyLoginView } from './views/VerifyLoginView';
import { LobbyLoadingView } from './views/LobbyLoadingView';
import { TermsConditionsView } from './views/TermsConditionsView';
import { SystemChecksView } from './views/SystemChecksView';
import { BiometricCheckView } from './views/BiometricCheckView';
import { GuidelinesSetupView } from './views/GuidelinesSetupView';
import { ActiveExamView } from './views/ActiveExamView';
import { EirfFormView } from './views/EirfFormView';
import { VerificationReviewView } from './views/VerificationReviewView';
import { FinishedView } from './views/FinishedView';
import { CustomAlertModal } from './components/common/CustomAlertModal';
import ExamBiosModal from './components/exam/ExamBiosModal';
import { isQuestionAnswered, buildFreshExamAnswers } from './utils/examAnswerStatus.js';
import { extractComprehensiveClientSecurity } from './utils/clientSecurity';
import { getBlazeFaceModel, preloadBlazeFaceIdle } from './utils/blazefaceLoader';
import { encryptPendingStorage, decryptPendingStorage } from './utils/eirfCrypto';
import { 
  saveOfflineSubmission, 
  getOfflineSubmission, 
  deleteOfflineSubmission,
  saveOfflineSnapshot, 
  getOfflineSnapshots, 
  clearOfflineSnapshots, 
  saveOfflineEvent, 
  getOfflineEvents, 
  clearOfflineEvents,
  saveOfflineDraft,
  getOfflineDraft,
  deleteOfflineDraft,
  clearOfflineDrafts,
  clearPendingSubmissionCache,
  drainOfflineProctoringQueues,
  isSubmissionFinalizedResponse,
  flushAllOfflineStorage
} from './utils/offlineDb';
import {
  recordFailedRequest,
  startServerOutage,
  endServerOutage,
  getPendingTelemetry,
  clearPendingTelemetry,
  flushTelemetryJournal,
  dispatchReconnectTelemetry,
  isServerOutageActive,
  getJournalEntries
} from './utils/telemetryJournal';
import { API_BASE, safeReadJson } from './api/client';

const getReturnUrl = (targetPath = '/coursework/online-tests') => {
  const isLocal = window.location.hostname === 'localhost' || 
                  window.location.hostname === '127.0.0.1' || 
                  window.location.hostname.startsWith('192.168.') || 
                  window.location.hostname.startsWith('10.') || 
                  window.location.hostname.startsWith('172.');
  const base = import.meta.env.VITE_DASHBOARD_URL || (
    isLocal
      ? 'http://localhost:5173'
      : window.location.origin.replace('ot-bics', 'bics-portal').replace('otbicsexam', 'bicsportal')
  );
  const cleanBase = base.replace(/\/+$/, '');
  let subPath = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  if (!subPath.startsWith('/main/')) {
    subPath = `/main${subPath}`;
  }
  const activeToken = (typeof window !== 'undefined' ? window.__BICS_OT_AUTH_TOKEN__ : '') ||
                      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('bics_ot_auth_token') || sessionStorage.getItem('bics_auth_token') : '') ||
                      (typeof localStorage !== 'undefined' ? localStorage.getItem('bics_auth_token') : '') ||
                      '';
  if (activeToken) {
    const sep = subPath.includes('?') ? '&' : '?';
    subPath = `${subPath}${sep}authToken=${encodeURIComponent(activeToken)}`;
  }
  return `${cleanBase}${subPath}`;
};



const DEFAULT_TEMPLATES = {
  c: ``,
  cpp: `#include <iostream>\nusing namespace std;\n\nint main() {\n    // Write your C++ code here\n    return 0;\n}`,
  python: ``,
  java: ``
};

// Helper component to render KaTeX math expressions + basic bold/italics/code markdown
const RichText = React.memo(function RichText({ text, style, className }) {
  const containerRef = useRef(null);

  const formatText = (raw) => {
    if (!raw) return '';

    const mathBlocks = [];
    const codeBlocks = [];
    const imageBlocks = [];
    let placeholderIndex = 0;
    let formatted = String(raw).replace(/\r\n/g, '\n');

    const escapeHtml = (str) => {
      if (!str) return '';
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    };

    // Extract markdown images BEFORE HTML escaping: ![alt](url) or [](image_url) or [alt](image_url)
    formatted = formatted.replace(/!?\[([^\]]*)\]\(([^)]+)\)/g, (match, alt, src) => {
      const cleanSrc = (src || '').trim();
      const isImage = match.startsWith('!') ||
        /\.(?:png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i.test(cleanSrc) ||
        /\/images\//i.test(cleanSrc) ||
        /\/drive\/images\//i.test(cleanSrc) ||
        /^data:image\//i.test(cleanSrc) ||
        !alt.trim();

      if (isImage) {
        const placeholder = `%%IMAGEBLOCK${placeholderIndex++}%%`;
        const isSafeUrl = /^(https?:\/\/|\/|data:image\/)/i.test(cleanSrc);
        imageBlocks.push({
          placeholder,
          alt: match.startsWith('!') ? escapeHtml((alt || '').trim()) : '',
          src: isSafeUrl ? escapeHtml(cleanSrc) : 'about:blank'
        });
        return placeholder;
      }
      return match;
    });

    // Temporarily extract triple-backtick code blocks
    formatted = formatted.replace(/```(?:cpp|c|python|java|html|css|js)?\n?([\s\S]*?)```/gi, (match, code) => {
      const placeholder = `%%CODEBLOCK${placeholderIndex++}%%`;
      codeBlocks.push({ placeholder, code: code.trim() });
      return placeholder;
    });

    // Temporarily extract double-dollar display math blocks with HTML escaping
    formatted = formatted.replace(/\$\$(.*?)\$\$/gs, (match, mathContent) => {
      const placeholder = `%%MATHBLOCKD${placeholderIndex++}%%`;
      mathBlocks.push({ placeholder, content: `$$${escapeHtml(mathContent)}$$` });
      return placeholder;
    });

    // Temporarily extract single-dollar inline math blocks with HTML escaping
    formatted = formatted.replace(/\$(.*?)\$/g, (match, mathContent) => {
      const placeholder = `%%MATHBLOCKI${placeholderIndex++}%%`;
      mathBlocks.push({ placeholder, content: `$${escapeHtml(mathContent)}$` });
      return placeholder;
    });

    // Temporarily extract \[...\] display math with HTML escaping
    formatted = formatted.replace(/\\\[(.*?)\\\]/gs, (match, mathContent) => {
      const placeholder = `%%MATHBLOCKD${placeholderIndex++}%%`;
      mathBlocks.push({ placeholder, content: `\\[${escapeHtml(mathContent)}\\]` });
      return placeholder;
    });

    // Temporarily extract \(...\) inline math with HTML escaping
    formatted = formatted.replace(/\\\((.*?)\\\)/g, (match, mathContent) => {
      const placeholder = `%%MATHBLOCKI${placeholderIndex++}%%`;
      mathBlocks.push({ placeholder, content: `\\(${escapeHtml(mathContent)}\\)` });
      return placeholder;
    });

    // Escape raw text sections for safety
    formatted = formatted
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

    // Markdown inline styling
    formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
    formatted = formatted.replace(/__(.*?)__/g, '<strong>$1</strong>');
    formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');
    formatted = formatted.replace(/_(.*?)_/g, '<em>$1</em>');
    formatted = formatted.replace(/`(.*?)`/g, '<code style="font-family: \'Roboto Mono\', Consolas, monospace; background-color: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-size: 90%; border: 1px solid #cbd5e1; color: #002147; font-weight: 600;">$1</code>');

    // Auto-detect and format raw/escaped HTML tags (excluding img) into markdown code pills
    formatted = formatted.replace(/&lt;(?:\/?(?!img)[a-z1-6]+(?:[\s=][^&>]*?)?)\/?&gt;/gi, (tag) => {
      return `<code style="font-family: 'Roboto Mono', Consolas, monospace; background-color: #e2e8f0; padding: 2px 6px; border-radius: 4px; font-size: 90%; border: 1px solid #cbd5e1; color: #002147; font-weight: 600;">${tag}</code>`;
    });

    // Horizontal rules --- → <hr>
    formatted = formatted.replace(/^[ \t]*-{3,}[ \t]*$/gm, '\n\n%%HRBLOCK%%\n\n');

    // Markdown headings ## → styled heading
    formatted = formatted.replace(/^#{1,2}\s+(.+)$/gm, (m, heading) => {
      return `\n\n%%HEADINGBLOCK%%${heading.trim()}%%ENDHEADINGBLOCK%%\n\n`;
    });

    // Convert section headers (Input, Output, Note, Constraints, etc.)
    formatted = formatted.replace(/^(?:#{1,6}\s+)?(?:&lt;h[1-6]&gt;)?(?:<strong>)?(Input|Output|Note|Notes|Constraints|Interaction|Sample Input|Sample Output|Explanation|Additional Requirements|Question):?(?:<\/strong>)?(?:&lt;\/h[1-6]&gt;)?$/gim, (m, title) => {
      return `%%SECTIONTITLE%%${title}%%ENDSECTIONTITLE%%`;
    });

    // Parse lines in a paragraph into formatted HTML with tab-indented points
    const parseLinesWithIndentation = (paragraphText) => {
      const lines = paragraphText.split('\n');
      const resultLines = [];

      lines.forEach((line) => {
        const rawLine = line;
        const trimmedLine = line.trim();
        if (!trimmedLine) return;

        // Check for sub-bullet (indented with 2+ spaces or tab)
        const subBulletMatch = rawLine.match(/^(\s{2,}|\t+)([-*•])\s+(.*)$/);
        if (subBulletMatch) {
          resultLines.push(`
            <div style="display: flex; gap: 8px; margin: 4px 0 4px 32px; align-items: flex-start;">
              <span style="font-weight: 700; color: #0284c7; font-size: 9pt; margin-top: 1px;">•</span>
              <div style="flex: 1; color: #334155; line-height: 1.65;">${subBulletMatch[3]}</div>
            </div>
          `);
          return;
        }

        // Check for numbered point or bullet point: 1. 2. 1) A. B. - * •
        const listMatch = trimmedLine.match(/^(([0-9]+|[A-Z])[\.\)]|[-*•])\s+(.*)$/);
        if (listMatch) {
          const marker = listMatch[1];
          const content = listMatch[3];
          const isBullet = marker === '-' || marker === '*' || marker === '•';

          resultLines.push(`
            <div style="display: flex; gap: 10px; margin: 6px 0 6px 16px; align-items: flex-start;">
              <span style="font-weight: bold; color: #0284c7; min-width: ${isBullet ? '12px' : '22px'}; font-family: ${isBullet ? 'sans-serif' : '\'Roboto Mono\', monospace'}; text-align: left;">
                ${isBullet ? '•' : marker}
              </span>
              <div style="flex: 1; color: #0f172a; line-height: 1.65; text-align: justify; text-align-last: left;">${content}</div>
            </div>
          `);
          return;
        }

        // Normal paragraph line
        resultLines.push(`<div style="line-height: 1.7; margin-bottom: 4px; text-align: justify; text-align-last: left;">${trimmedLine}</div>`);
      });

      return resultLines.join('');
    };

    // Parse markdown tables (| col | col | rows) before paragraph splitting
    formatted = formatted.replace(
      /((?:(?:\|[^\n]+\|[ \t]*)\n)+)/g,
      (block) => {
        const lines = block.trim().split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length < 2) return block;
        const isSep = (l) => /^\|[\s\-:|]+\|$/.test(l);
        if (!isSep(lines[1])) return block;
        const parseRow = (l) => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
        const headers = parseRow(lines[0]);
        const alignLine = parseRow(lines[1]);
        const align = alignLine.map(a => {
          if (/^:-+:$/.test(a)) return 'center';
          if (/^-+:$/.test(a)) return 'right';
          return 'left';
        });
        const bodyRows = lines.slice(2).map(parseRow);
        const thCells = headers.map((h, i) =>
          `<th style="padding:6px 12px;border:1px solid #cbd5e1;background:#e8eef7;color:#002147;font-size:8.5pt;text-align:${align[i]||'left'};white-space:nowrap;">${h}</th>`
        ).join('');
        const bodyHtml = bodyRows.map(row =>
          `<tr>${row.map((c, i) =>
            `<td style="padding:5px 12px;border:1px solid #e2e8f0;font-size:8.5pt;color:#334155;text-align:${align[i]||'left'};">${c}</td>`
          ).join('')}</tr>`
        ).join('');
        return `\n\n%%TABLEBLOCK%%<div style="overflow-x:auto;margin:10px 0;"><table style="border-collapse:collapse;width:100%;font-family:inherit;"><thead><tr>${thCells}</tr></thead><tbody>${bodyHtml}</tbody></table></div>%%ENDTABLEBLOCK%%\n\n`;
      }
    );

    // Split by double newlines into clean paragraphs
    const rawParagraphs = formatted.split(/\n\s*\n/);
    const htmlChunks = [];

    rawParagraphs.forEach((p) => {
      const trimmed = p.trim();
      if (!trimmed) return;

      // Table blocks — emit raw HTML directly
      if (trimmed.startsWith('%%TABLEBLOCK%%') && trimmed.endsWith('%%ENDTABLEBLOCK%%')) {
        const tableHtml = trimmed.replace(/^%%TABLEBLOCK%%/, '').replace(/%%ENDTABLEBLOCK%%$/, '');
        htmlChunks.push(tableHtml);
        return;
      }

      // Horizontal rule
      if (trimmed === '%%HRBLOCK%%') {
        htmlChunks.push(`<hr style="border:none;border-top:1px solid #cbd5e1;margin:14px 0;" />`);
        return;
      }

      // Heading blocks (## ...)
      if (trimmed.startsWith('%%HEADINGBLOCK%%') && trimmed.endsWith('%%ENDHEADINGBLOCK%%')) {
        const headingText = trimmed.replace(/^%%HEADINGBLOCK%%/, '').replace(/%%ENDHEADINGBLOCK%%$/, '');
        htmlChunks.push(`<div style="font-weight:700;font-size:10pt;color:#002147;margin:14px 0 6px 0;border-bottom:1px solid #e2e8f0;padding-bottom:4px;">${headingText}</div>`);
        return;
      }

      if (trimmed.includes('%%SECTIONTITLE%%')) {
        const parts = trimmed.split(/(%%SECTIONTITLE%%.*?%%ENDSECTIONTITLE%%)/g);
        parts.forEach(part => {
          const pt = part.trim();
          if (!pt) return;
          if (pt.startsWith('%%SECTIONTITLE%%') && pt.endsWith('%%ENDSECTIONTITLE%%')) {
            const titleName = pt.replace('%%SECTIONTITLE%%', '').replace('%%ENDSECTIONTITLE%%', '');
            htmlChunks.push(`<div class="cf-section-title" style="font-weight: bold; color: #002147; font-size: 10.5pt; margin-top: 14px; margin-bottom: 8px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; text-align: left;">${titleName}</div>`);
          } else {
            const content = parseLinesWithIndentation(pt);
            htmlChunks.push(`<div class="cf-paragraph" style="margin-bottom: 10px; line-height: 1.7; text-align: justify; text-align-last: left;">${content}</div>`);
          }
        });
      } else {
        const content = parseLinesWithIndentation(trimmed);
        htmlChunks.push(`<div class="cf-paragraph" style="margin-bottom: 10px; line-height: 1.7; text-align: justify; text-align-last: left;">${content}</div>`);
      }
    });

    let resultHtml = htmlChunks.length > 0 ? htmlChunks.join('') : parseLinesWithIndentation(formatted);

    // Restore Image Blocks into styled centered cards
    imageBlocks.forEach(({ placeholder, alt, src }) => {
      const captionHtml = alt ? `<div style="font-size: 8pt; color: #64748b; margin-top: 6px; font-style: italic; text-align: center;">${alt}</div>` : '';
      const imgHtml = `<div style="margin: 8px auto; width: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;"><img src="${src}" alt="${alt}" style="max-width: 100%; max-height: 280px; object-fit: contain; border-radius: 4px; display: block; margin: 0 auto; box-shadow: 0 1px 3px rgba(0,0,0,0.06);" />${captionHtml}</div>`;
      resultHtml = resultHtml.replace(placeholder, imgHtml);
    });

    // Restore Code Blocks with Light Theme
    codeBlocks.forEach(({ placeholder, code }) => {
      const escapedCode = code
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      const codeHtml = `<pre style="background-color: #f8fafc; color: #0f172a; padding: 12px 16px; border-radius: 6px; font-family: 'Fira Code', 'Consolas', monospace; font-size: 9.5pt; overflow-x: auto; margin: 12px 0; border: 1px solid #cbd5e1; line-height: 1.5; text-align: left;"><code>${escapedCode}</code></pre>`;
      resultHtml = resultHtml.replace(placeholder, codeHtml);
    });

    // Restore original LaTeX formulas back inside placeholders
    mathBlocks.forEach(({ placeholder, content }) => {
      resultHtml = resultHtml.replace(placeholder, content);
    });

    return resultHtml;
  };

  useEffect(() => {
    const renderMath = () => {
      if (containerRef.current && window.renderMathInElement) {
        try {
          window.renderMathInElement(containerRef.current, {
            delimiters: [
              { left: '$$', right: '$$', display: true },
              { left: '$', right: '$', display: false },
              { left: '\\(', right: '\\)', display: false },
              { left: '\\[', right: '\\]', display: true }
            ],
            throwOnError: false
          });
        } catch (err) {
          console.error("KaTeX auto-render failed:", err);
        }
      } else if (!window.renderMathInElement) {
        setTimeout(renderMath, 100);
      }
    };

    renderMath();
  }); // Run math rendering on every render cycle so KaTeX math is always preserved!

  return (
    <div
      ref={containerRef}
      style={style}
      className={className}
      dangerouslySetInnerHTML={{ __html: formatText(text) }}
    />
  );
}, (prevProps, nextProps) => {
  if (prevProps.text !== nextProps.text) return false;
  if (prevProps.className !== nextProps.className) return false;
  const s1 = prevProps.style || {};
  const s2 = nextProps.style || {};
  const keys1 = Object.keys(s1);
  const keys2 = Object.keys(s2);
  if (keys1.length !== keys2.length) return false;
  for (let key of keys1) {
    if (s1[key] !== s2[key]) return false;
  }
  return true;
});

// Low-opacity, repeating, rotated candidate email watermark overlay
function CandidateWatermark({ email }) {
  if (!email) return null;
  
  // We can repeat the email in a grid pattern
  const repeatedEmails = Array(12).fill(email);

  return (
    <div style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      pointerEvents: 'none',
      userSelect: 'none',
      zIndex: 10,
      overflow: 'hidden',
      display: 'grid',
      gridTemplateColumns: 'repeat(3, 1fr)',
      gridTemplateRows: 'repeat(4, 1fr)',
      opacity: 0.10,
      transform: 'rotate(-15deg) scale(1.2)'
    }}>
      {repeatedEmails.map((e, idx) => (
        <div key={idx} style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '11pt',
          fontWeight: 'bold',
          color: '#002147',
          fontFamily: 'monospace'
        }}>
          {e}
        </div>
      ))}
    </div>
  );
}

function clearScopedOtStorage(storage) {
  if (!storage) return;
  try {
    for (let i = storage.length - 1; i >= 0; i--) {
      const key = storage.key(i);
      if (
        key &&
        (key.startsWith('bics_') || key.startsWith('kata_') || key === 'token')
      ) {
        storage.removeItem(key);
      }
    }
  } catch (e) {}
}

function LogoutHandler() {
  useEffect(() => {
    clearScopedOtStorage(typeof localStorage !== 'undefined' ? localStorage : null);
    clearScopedOtStorage(typeof sessionStorage !== 'undefined' ? sessionStorage : null);

    const isFramed = typeof window !== 'undefined' && window.self !== window.top;
    if (isFramed) {
      try {
        window.parent.postMessage({ type: 'OT_LOGOUT_SUCCESS' }, '*');
      } catch (e) {}
      return;
    }

    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const target = isLocal ? 'http://localhost:5173/main/login?clean=1' : '/main/login?clean=1';
    window.location.replace(target);
  }, []);

  return <div style={{ minHeight: '100vh', background: '#ffffff' }} />;
}

// Error Boundary to prevent white-screen crashes on uncaught render anomalies
class ExamErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("[EXAM_ERROR_BOUNDARY]: Uncaught render exception:", error, errorInfo);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc', padding: '24px', fontFamily: 'sans-serif' }}>
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #fed7aa', borderRadius: '8px', padding: '32px', maxWidth: '520px', width: '100%', textAlign: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.05)' }}>
            <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: '#fff7ed', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <span style={{ fontSize: '24px' }}>⚠️</span>
            </div>
            <h2 style={{ fontSize: '13pt', color: '#002147', margin: '0 0 8px 0', fontWeight: '700' }}>Examination Session Recovery</h2>
            <p style={{ fontSize: '9pt', color: '#64748b', lineHeight: '1.5', margin: '0 0 20px 0' }}>
              An unexpected render anomaly occurred in the examination workspace. Your responses, drafts, and proctoring telemetry are safely preserved.
            </p>
            <button 
              onClick={() => window.location.reload()}
              style={{ backgroundColor: '#002147', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '10px 24px', fontSize: '9pt', fontWeight: 'bold', cursor: 'pointer' }}
            >
              Resume Examination
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  const isLogout = typeof window !== 'undefined' && (
    window.location.pathname.includes('/logout') || 
    window.location.search.includes('clean=1')
  );

  const [token, setToken] = useState('');

  const getActiveAuthToken = () => {
    if (typeof window === 'undefined') return '';
    const storedAuth = window.__BICS_OT_AUTH_TOKEN__ ||
                       sessionStorage.getItem('bics_ot_auth_token') ||
                       window.__BICS_AUTH_TOKEN__ ||
                       sessionStorage.getItem('bics_auth_token') ||
                       localStorage.getItem('bics_auth_token') ||
                       localStorage.getItem('token') ||
                       sessionStorage.getItem('token') ||
                       '';
    if (storedAuth && typeof storedAuth === 'string' && storedAuth.startsWith('eyJ')) {
      return storedAuth.trim();
    }
    if (token && typeof token === 'string' && token.startsWith('eyJ')) {
      return token.trim();
    }
    return '';
  };

  const getActiveExamToken = () => {
    if (token && typeof token === 'string') return token.trim();
    if (typeof window === 'undefined') return '';
    return window.__BICS_EXAM_TOKEN__ ||
           sessionStorage.getItem('bics_exam_token') ||
           '';
  };

  const [loading, setLoading] = useState(true);
  const [verifyError, setVerifyError] = useState('');
  const [verifyErrorKind, setVerifyErrorKind] = useState('forbidden');
  const lastVerifyActionRef = useRef(null);

  const [isDesktop, setIsDesktop] = useState(window.innerWidth >= 1024);

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 1024);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [hasPendingSubmit, setHasPendingSubmit] = useState(false);
  const [syncStatus, setSyncStatus] = useState('');

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [networkQuality, setNetworkQuality] = useState('good'); // 'good' | 'fair' | 'poor' | 'disconnected'
  const [serverNotice, setServerNotice] = useState('');
  const [disconnectCountdown, setDisconnectCountdown] = useState(null);
  const disconnectTimerRef = useRef(null);
  const disconnectDeadlineRef = useRef(null);
  const offlineStartMonotonicRef = useRef(null);
  const consecutiveMissesRef = useRef(0);
  const offlineDebounceTimerRef = useRef(null);
  const lastCheckpointRef = useRef({ serverTime: null, checkpointToken: null, localMonotonic: null });
  const inFlightHeartbeatRef = useRef(false);

  // Probe global internet reachability independently of BICS backend
  const checkGlobalInternetAccess = async () => {
    if (!navigator.onLine) return false;
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      await fetch('https://www.gstatic.com/generate_204', {
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal
      });
      clearTimeout(timeout);
      return true;
    } catch (_) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 2000);
        await fetch('https://cloudflare.com/cdn-cgi/trace', {
          mode: 'no-cors',
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeout);
        return true;
      } catch (_) {
        return false;
      }
    }
  };

  // Authoritative Server Time Synchronization Engine
  const serverClockOffsetRef = useRef(0);
  const serverExpiresAtRef = useRef(null);

  const calibrateServerTime = (data) => {
    if (!data) return;
    if (typeof data.serverTime === 'number') {
      serverClockOffsetRef.current = data.serverTime - Date.now();
    }
    if (typeof data.expiresAt === 'number') {
      serverExpiresAtRef.current = data.expiresAt;
    } else if (data.submission?.startedAt && (data.test?.duration || test?.duration)) {
      const dur = Number(data.test?.duration || test?.duration || 60);
      serverExpiresAtRef.current = new Date(data.submission.startedAt).getTime() + (dur * 60 * 1000);
    }
    if (typeof data.remainingSeconds === 'number') {
      setExamTimeLeft(data.remainingSeconds);
    }
  };

  useEffect(() => {
    const handleOnlineStatus = () => setIsOnline(true);
    const handleOfflineStatus = () => setIsOnline(false);

    window.addEventListener('online', handleOnlineStatus);
    window.addEventListener('offline', handleOfflineStatus);

    return () => {
      window.removeEventListener('online', handleOnlineStatus);
      window.removeEventListener('offline', handleOfflineStatus);
    };
  }, []);
  
  // Authenticated states
  const [candidate, setCandidate] = useState(null);
  const [test, setTest] = useState(null);
  const [submission, setSubmission] = useState(null);

  // Flow views: verify_login, lobby_loading, guidelines_setup, active_exam, finished, eirf_form
  const [flow, setFlow] = useState('verify_login'); 
  const [lobbyMessage, setLobbyMessage] = useState('');

  // EIRF Form State
  const [eirfDetails, setEirfDetails] = useState(null);
  const [eirfPrimaryCause, setEirfPrimaryCause] = useState('FULLSCREEN_EXIT');
  const [eirfAckUnderstand, setEirfAckUnderstand] = useState('Yes');
  const [eirfWarningCount, setEirfWarningCount] = useState('3 warnings (Auto-Submitted)');
  const [eirfTabReason, setEirfTabReason] = useState('');
  const [eirfFullscreenReason, setEirfFullscreenReason] = useState('');
  const [eirfInterruptions, setEirfInterruptions] = useState([]);
  const [eirfPeripherals, setEirfPeripherals] = useState('No, no peripherals were connected');
  const [eirfExplanation, setEirfExplanation] = useState('');
  const [eirfDeclarationChecked, setEirfDeclarationChecked] = useState(false);
  const [submittingEirf, setSubmittingEirf] = useState(false);
  const [eirfSuccessMessage, setEirfSuccessMessage] = useState('');
  const [eirfErrorMessage, setEirfErrorMessage] = useState('');
  const [eirfTimeLeft, setEirfTimeLeft] = useState('');
  const [isSubmitBtnHovered, setIsSubmitBtnHovered] = useState(false);

  // Proctoring Duration Tracking Refs
  const fsExitStartTimeRef = useRef(null);
  const tabExitStartTimeRef = useRef(null);

  // Proctoring setup calibration states
  const [webcamGranted, setWebcamGranted] = useState(false);
  const [webcamStream, setWebcamStream] = useState(null);
  const [micGranted, setMicGranted] = useState(false);
  const [micStream, setMicStream] = useState(null);
  const [isAuthorizingMedia, setIsAuthorizingMedia] = useState(false);
  const isAuthorizingMediaRef = useRef(false);
  const [mediaPermissionError, setMediaPermissionError] = useState('');
  const activeWebcamStreamRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFocused, setIsFocused] = useState(true);
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentRulesChecked, setConsentRulesChecked] = useState(false);
  const [consentProctoringChecked, setConsentProctoringChecked] = useState(false);
  const [baselinePhoto, setBaselinePhoto] = useState(null);
  const [securityMetadata, setSecurityMetadata] = useState(null);
  const [ambientNoiseFloorDb, setAmbientNoiseFloorDb] = useState(30);
  const [multiDisplayDetected, setMultiDisplayDetected] = useState(false);
  const [systemChecksCompleted, setSystemChecksCompleted] = useState(false);
  const [startTicket, setStartTicket] = useState(() => (typeof window !== 'undefined' ? sessionStorage.getItem('bics_start_ticket') || '' : ''));
  const [biometricsCache, setBiometricsCache] = useState(null);
  const [isStartingExam, setIsStartingExam] = useState(false);
  const isStartingExamRef = useRef(false);

  // Early Client Security Metadata & Display Configuration Detection
  useEffect(() => {
    let isMounted = true;
    extractComprehensiveClientSecurity()
      .then(meta => {
        if (isMounted && meta) {
          if (meta.isExtendedDisplay) setMultiDisplayDetected(true);
          setSecurityMetadata(prev => ({ ...meta, ...(prev || {}) }));
        }
      })
      .catch(err => {
        console.warn("Client security metadata notice:", err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Active Exam states
  const [examAnswers, setExamAnswers] = useState([]);
  const [selectedQuestionIndex, setSelectedQuestionIndex] = useState(0);
  const [showQuestionPalette, setShowQuestionPalette] = useState(false);
  const activeQuestionBtnRef = useRef(null);
  const navTrackRef = useRef(null);

  useEffect(() => {
    if (navTrackRef.current && activeQuestionBtnRef.current) {
      const track = navTrackRef.current;
      const btn = activeQuestionBtnRef.current;
      const trackWidth = track.clientWidth;
      const btnLeft = btn.offsetLeft;
      const btnWidth = btn.clientWidth;
      track.scrollTo({
        left: btnLeft - trackWidth / 2 + btnWidth / 2,
        behavior: 'smooth'
      });
    }
  }, [selectedQuestionIndex]);
  const [draftMCQ, setDraftMCQ] = useState(null);
  const [draftCode, setDraftCode] = useState('');
  const [draftLanguage, setDraftLanguage] = useState('cpp');
  const [draftHtml, setDraftHtml] = useState('');
  const [draftCss, setDraftCss] = useState('');
  const [draftJs, setDraftJs] = useState('');
  const [draftQIdx, setDraftQIdx] = useState(null);
  const [webActiveTab, setWebActiveTab] = useState('html'); // 'html' | 'css' | 'js'
  const [webConsoleLogs, setWebConsoleLogs] = useState([]); // Console output array
  const [isFullWebStudioOpen, setIsFullWebStudioOpen] = useState(false);
  const [webStudioViewportMode, setWebStudioViewportMode] = useState('desktop'); // 'desktop' | 'tablet' | 'mobile'
  const [webStudioConsoleOpen, setWebStudioConsoleOpen] = useState(false);
  const [examTimeLeft, setExamTimeLeft] = useState(0);
  const [devModeActive, setDevModeActive] = useState(false);
  const [proctoringWarnings, setProctoringWarnings] = useState({ fullscreenExits: 0, tabSwitches: 0, inspectAttempts: 0 });
  const [showWarningModal, setShowWarningModal] = useState(false);

  const isPreviewIframeFocused = () => {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    return Boolean(active && (
      active.tagName === 'IFRAME' ||
      active.id === 'web-sandbox-preview' ||
      active.id === 'web-studio-sandbox-preview'
    ));
  };

  const setWarningModalWithReset = (nextOpen) => {
    if (!nextOpen) {
      tabExitStartTimeRef.current = null;
    }
    setShowWarningModal(nextOpen);
  };
  const [showQuestionInfoModal, setShowQuestionInfoModal] = useState(false);
  const [submittingExam, setSubmittingExam] = useState(false);
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [runResults, setRunResults] = useState(null);
  const [compileError, setCompileError] = useState(null);
  const [consoleTab, setConsoleTab] = useState('testcase'); // 'testcase' or 'result'
  const [activeProctorToasts, setActiveProctorToasts] = useState({});

  // Authentic pre-exam click telemetry & option state tracking refs
  const consentAcceptedTimeRef = useRef(typeof window !== 'undefined' ? (sessionStorage.getItem('bics_consent_accepted_at') || null) : null);
  const proctoringAllowedTimeRef = useRef(typeof window !== 'undefined' ? (sessionStorage.getItem('bics_proctoring_allowed_at') || null) : null);
  const lastLoggedOptionRef = useRef({}); // { [qId]: serializedOption }
  const lastLoggedCodeRef = useRef({});   // { [qId]: sourceCode }
  const lastLoggedWebRef = useRef({});    // { [qId]: `${html}__${css}__${js}` }

  // Manual dismissal cooldown tracking (15-second grace period prevents background loops from immediately re-badgering candidate)
  const toastDismissedCooldownRef = useRef({});

  // Helper functions for persistent multi-toast proctoring alerts
  const addProctorToast = (id, toastData) => {
    // If the candidate manually dismissed this toast within the 15-second grace period, suppress re-pop
    const cooldownExpiry = toastDismissedCooldownRef.current[id] || 0;
    if (Date.now() < cooldownExpiry) {
      return;
    }

    setActiveProctorToasts(prev => ({
      ...prev,
      [id]: {
        id,
        title: toastData.title || 'Proctor Reminder',
        message: toastData.message || toastData.body || '',
        type: toastData.type || 'warning',
        persistent: toastData.persistent !== false,
        duration: toastData.duration || 6000,
        timestamp: Date.now(),
        ...toastData
      }
    }));
  };

  const removeProctorToast = (id, isManualDismiss = false) => {
    // Record 15-second manual dismissal snooze for this warning category ONLY when candidate explicitly clicks dismiss (X)
    if (isManualDismiss && id && id !== 'legacy_warning') {
      toastDismissedCooldownRef.current[id] = Date.now() + 15000;
    }

    setActiveProctorToasts(prev => {
      if (!prev || typeof prev !== 'object') return {};
      const next = { ...prev };
      delete next[id];
      return next;
    });

    // Synchronously clear webcamProctorWarning so ProctorToast does not re-instantiate it as legacy_warning
    setWebcamProctorWarning('');
  };

  const clearAllProctorToasts = () => {
    setActiveProctorToasts({});
    setWebcamProctorWarning('');
  };

  // Toast Notification for Blocked Actions & Minor Proctoring Alerts
  const showToast = (message, title = 'Proctor Warning', type = 'warning', persistent = false, duration = 6000) => {
    const toastId = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    addProctorToast(toastId, {
      title,
      message,
      type,
      persistent,
      duration
    });
    setWebcamProctorWarning({ title, message, type });
  };

  // Cooldown window refs for Deduplication of Fullscreen Exit & Blur (Item 3.1)
  const lastFullscreenExitTimeRef = useRef(0);
  const lastWindowBlurTimeRef = useRef(0);
  const lastTabWarningTimeRef = useRef(0);
  const DEDUPLICATION_WINDOW_MS = 600;

  // BICS BIOS Utility State & Invigilator Focus Guard
  const [isBiosOpen, setIsBiosOpen] = useState(false);
  const isBiosOpenRef = useRef(false);
  const handleCloseBiosRef = useRef(null);
  const commitActiveDraftToAnswersRef = useRef(null);
  useEffect(() => {
    isBiosOpenRef.current = isBiosOpen;
  }, [isBiosOpen]);
  const isInvigilatorActionRef = useRef(false);
  const biosAutoExpiryTimeoutRef = useRef(null);
  const f2PressCountRef = useRef(0);
  const lastF2PressTimeRef = useRef(0);
  const lastBiosCloseTimeRef = useRef(0);

  // Auto-commit draft tracking refs (Item 3)
  const prevSelectedQuestionIndexRef = useRef(0);
  const examAnswersRef = useRef(examAnswers);
  const draftQIdxRef = useRef(draftQIdx);
  const draftMCQRef = useRef(draftMCQ);
  const draftCodeRef = useRef(draftCode);
  const draftLanguageRef = useRef(draftLanguage);
  const draftHtmlRef = useRef(draftHtml);
  const draftCssRef = useRef(draftCss);
  const draftJsRef = useRef(draftJs);

  useEffect(() => { examAnswersRef.current = examAnswers; }, [examAnswers]);
  useEffect(() => { draftQIdxRef.current = draftQIdx; }, [draftQIdx]);
  useEffect(() => { draftMCQRef.current = draftMCQ; }, [draftMCQ]);
  useEffect(() => { draftCodeRef.current = draftCode; }, [draftCode]);
  useEffect(() => { draftLanguageRef.current = draftLanguage; }, [draftLanguage]);
  useEffect(() => { draftHtmlRef.current = draftHtml; }, [draftHtml]);
  useEffect(() => { draftCssRef.current = draftCss; }, [draftCss]);
  useEffect(() => { draftJsRef.current = draftJs; }, [draftJs]);

  const setDraftMCQSafely = (val) => {
    const next = typeof val === 'function' ? val(draftMCQRef.current) : val;
    draftMCQRef.current = next;
    setDraftMCQ(next);
  };
  const setDraftCodeSafely = (val) => {
    const next = typeof val === 'function' ? val(draftCodeRef.current) : val;
    draftCodeRef.current = next;
    setDraftCode(next);
  };
  const setDraftLanguageSafely = (val) => {
    const next = typeof val === 'function' ? val(draftLanguageRef.current) : val;
    draftLanguageRef.current = next;
    setDraftLanguage(next);
  };
  const setDraftHtmlSafely = (val) => {
    const next = typeof val === 'function' ? val(draftHtmlRef.current) : val;
    draftHtmlRef.current = next;
    setDraftHtml(next);
  };
  const setDraftCssSafely = (val) => {
    const next = typeof val === 'function' ? val(draftCssRef.current) : val;
    draftCssRef.current = next;
    setDraftCss(next);
  };
  const setDraftJsSafely = (val) => {
    const next = typeof val === 'function' ? val(draftJsRef.current) : val;
    draftJsRef.current = next;
    setDraftJs(next);
  };
  const setDraftQIdxSafely = (val) => {
    const next = typeof val === 'function' ? val(draftQIdxRef.current) : val;
    draftQIdxRef.current = next;
    setDraftQIdx(next);
  };

  // Custom Modal dialog system (replaces browser alert/confirm to prevent fullscreen loss)
  const [customModal, setCustomModal] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'OK',
    cancelText: 'Cancel',
    onConfirm: null,
    isAlert: false,
    code: null
  });

  // Finished flow step (1: Test Submitted (5s), 2: Redirecting to candidate dashboard (2s))
  const [finishedStep, setFinishedStep] = useState(1);

  // Auto-kickout timer when verifyError is set (unauthorized view)
  const [kickoutCount, setKickoutCount] = useState(5);

  // Verification Review & Objection States (for /submissions/:id view)
  const [verificationInstructionsModalOpen, setVerificationInstructionsModalOpen] = useState(false);
  const [verificationConsentChecked, setVerificationConsentChecked] = useState(false);
  const [objectionModal, setObjectionModal] = useState({
    isOpen: false,
    questionIndex: null,
    questionId: '',
    reason: 'Testcase evaluation discrepancy',
    details: '',
    attachments: [],
    uploadingAttachment: false,
    submitting: false,
    error: '',
    success: '',
    submittedObjectionId: null,
    copiedId: false
  });

  const handleCloseObjectionModal = () => {
    setObjectionModal({
      isOpen: false,
      questionIndex: null,
      questionId: '',
      reason: 'Testcase evaluation discrepancy',
      details: '',
      attachments: [],
      uploadingAttachment: false,
      submitting: false,
      error: '',
      success: '',
      submittedObjectionId: null,
      copiedId: false
    });
  };

  const handleCopyObjectionId = (objId) => {
    if (!objId) return;
    try {
      navigator.clipboard.writeText(objId);
      setObjectionModal(prev => ({ ...prev, copiedId: true }));
      setTimeout(() => {
        setObjectionModal(prev => ({ ...prev, copiedId: false }));
      }, 5000);
    } catch (e) {
      console.error("Clipboard copy failed:", e);
    }
  };

  const handleObjectionFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setObjectionModal(prev => ({ ...prev, uploadingAttachment: true, error: '' }));
    const formData = new FormData();
    formData.append('imageFile', file);
    try {
      const authToken = getActiveAuthToken();
      const examToken = getActiveExamToken();
      const headers = {};
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      if (examToken) headers['x-exam-token'] = examToken;
      const res = await fetch(`${API_BASE}/tests/upload-proof`, {
        method: 'POST',
        headers,
        body: formData
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setObjectionModal(prev => ({
          ...prev,
          uploadingAttachment: false,
          attachments: [...(prev.attachments || []), data.url]
        }));
      } else {
        setObjectionModal(prev => ({ ...prev, uploadingAttachment: false, error: data.error || 'Failed to upload supporting document.' }));
      }
    } catch (err) {
      console.error(err);
      setObjectionModal(prev => ({ ...prev, uploadingAttachment: false, error: 'Network error while uploading supporting document.' }));
    }
  };

  const handleSubmitObjection = async () => {
    if (!objectionModal.details.trim()) {
      setObjectionModal(prev => ({ ...prev, error: 'Please provide detailed remarks explaining your grievance.' }));
      return;
    }

    setObjectionModal(prev => ({ ...prev, submitting: true, error: '' }));
    try {
      const res = await fetch(`${API_BASE}/tests/objection/${submission.id || submission._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: objectionModal.questionId,
          questionIndex: objectionModal.questionIndex,
          reason: objectionModal.reason,
          details: objectionModal.details,
          attachments: objectionModal.attachments || []
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setObjectionModal(prev => ({ ...prev, submitting: false, error: data.error || 'Failed to submit objection.' }));
        return;
      }

      setSubmission(prev => ({
        ...prev,
        objections: data.objections || [
          ...(prev.objections || []).filter(o => o.questionIndex !== objectionModal.questionIndex),
          {
            objectionId: data.objectionId || `OBJ-${new Date().getFullYear()}-8F3A1`,
            questionId: String(objectionModal.questionId),
            questionIndex: Number(objectionModal.questionIndex),
            reason: objectionModal.reason,
            details: objectionModal.details,
            attachments: objectionModal.attachments || [],
            status: 'pending',
            raisedAt: new Date()
          }
        ]
      }));

      setObjectionModal(prev => ({
        ...prev,
        submitting: false,
        submittedObjectionId: data.objectionId || `OBJ-${new Date().getFullYear()}-8F3A1`,
        success: 'Objection submitted successfully! Your grievance has been recorded for committee review.'
      }));
    } catch (err) {
      console.error(err);
      setObjectionModal(prev => ({ ...prev, submitting: false, error: 'Network error while submitting objection.' }));
    }
  };
  const [webDevPreviewTabs, setWebDevPreviewTabs] = useState({}); // { [qIndex]: 'html' | 'css' | 'js' | 'preview' }

  // DOM Refs
  const calibVideoRef = useRef(null);
  const examVideoRef = useRef(null);
  const blazefaceModelRef = useRef(null);
  const faceAwayDurationRef = useRef(0);
  const faceMissingDurationRef = useRef(0);
  const multiFaceDurationRef = useRef(0);
  const [webcamProctorWarning, setWebcamProctorWarning] = useState('');

  // Computed setup condition
  const setupReady = webcamGranted && micGranted && isFullscreen && isFocused;

  // Set Google ecosystem font starting at the terms page ('terms_conditions') onwards.
  // The login page ('verify_login') strictly retains the main portal's font (verdana, arial, sans-serif).
  useEffect(() => {
    const isProctoringOrLater = ['terms_conditions', 'system_checks', 'biometric_check', 'guidelines_setup', 'active_exam', 'finished', 'verification_review', 'eirf_form'].includes(flow);
    if (isProctoringOrLater) {
      document.body.classList.add('ot-google-font');
    } else {
      document.body.classList.remove('ot-google-font');
    }

    if (flow === 'eirf_form') {
      document.documentElement.classList.add('eirf-active');
      document.body.classList.add('eirf-active');
    } else {
      document.documentElement.classList.remove('eirf-active');
      document.body.classList.remove('eirf-active');
    }

    return () => {
      document.body.classList.remove('ot-google-font');
      document.documentElement.classList.remove('eirf-active');
      document.body.classList.remove('eirf-active');
    };
  }, [flow]);

  // Heartbeat ping loop to keep Render backend awake & fetch config
  useEffect(() => {
    const pingBackend = async () => {
      try {
        const res = await fetch(`${API_BASE}/config`);
        if (res.ok) {
          const cfg = await res.json();
          if (cfg && cfg.devModeActive !== undefined) {
            setDevModeActive(!!cfg.devModeActive);
          }
        }
      } catch (err) {
        console.warn("Config fetch failed:", err);
      }
      try {
        await fetch(`${API_BASE}/health`);
      } catch (err) {
        console.warn("Backend heartbeat ping failed:", err);
      }
    };
    pingBackend();
    const interval = setInterval(pingBackend, 300000);
    return () => clearInterval(interval);
  }, []);

  // Asynchronously harvest client security in the background early (zero ML, zero WebGL overhead)
  useEffect(() => {
    extractComprehensiveClientSecurity().catch(() => {});
  }, []);

  // Sync shared BlazeFace singleton instance non-blockingly when webcam stream connects
  useEffect(() => {
    if (!webcamStream) return;
    let active = true;

    getBlazeFaceModel({ prewarm: false }).then(model => {
      if (active && model) {
        blazefaceModelRef.current = model;
      }
    }).catch(() => {});

    return () => { active = false; };
  }, [webcamStream]);

  // Helper trigger methods for custom modal system
  const triggerCustomAlert = (title, message, code = null) => {
    setCustomModal({
      isOpen: true,
      title,
      message,
      confirmText: 'Close',
      cancelText: '',
      onConfirm: null,
      isAlert: true,
      code
    });
  };

  const clearMediaPermissionModal = () => {
    setMediaPermissionError('');
    setCustomModal(prev => (
      prev?.isOpen && prev?.code === 'MEDIA_PERMISSION'
        ? { ...prev, isOpen: false, code: null }
        : prev
    ));
  };

  const triggerCustomConfirm = (title, message, onConfirmCallback) => {
    setCustomModal({
      isOpen: true,
      title,
      message,
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      onConfirm: onConfirmCallback,
      isAlert: false,
      code: null
    });
  };

  // Fetch evaluated answer sheet for /assessment/evaluation/:id
  const loadSubmissionVerification = async (subId) => {
    lastVerifyActionRef.current = () => loadSubmissionVerification(subId);
    setLoading(true);
    setVerifyError('');
    setVerifyErrorKind('forbidden');
    try {
      const res = await fetch(`${API_BASE}/tests/evaluation/${subId}`);
      const data = await safeReadJson(res);
      if (!res.ok || !data || !data.success) {
        const isTransient = res.status >= 500 || !data;
        setVerifyErrorKind(isTransient ? 'transient' : 'forbidden');
        setVerifyError(
          (data && data.error) ||
          (isTransient
            ? "Temporary server connection issue while loading your evaluated answer sheet. Please retry."
            : "Unable to access evaluated answer sheet verification.")
        );
        setLoading(false);
        return;
      }

      setCandidate(data.candidate);
      setTest(data.test);
      setSubmission(data.submission);
      setFlow('verification_review');
      setLoading(false);

      // Check if student has already acknowledged instructions for this submission
      const ackKey = `bics_verif_ack_${subId}`;
      if (!localStorage.getItem(ackKey)) {
        setVerificationInstructionsModalOpen(true);
        setVerificationConsentChecked(false);
      }
    } catch (err) {
      console.error("Verification fetch failed:", err);
      setVerifyErrorKind('transient');
      setVerifyError("Network Error: Unable to establish secure link to verify evaluated paper.");
      setLoading(false);
    }
  };

  const loadEirfDetails = async (subId, tokenFromUrl) => {
    lastVerifyActionRef.current = () => loadEirfDetails(subId, tokenFromUrl);
    setLoading(true);
    setVerifyError('');
    setVerifyErrorKind('forbidden');
    try {
      const urlToken = tokenFromUrl || new URLSearchParams(window.location.search).get('token') || '';
      const queryParam = urlToken ? `?token=${encodeURIComponent(urlToken)}` : '';
      const headers = { 'Content-Type': 'application/json' };
      if (urlToken) {
        headers['x-eirf-token'] = urlToken;
      }
      const res = await fetch(`${API_BASE}/test/eirf/details/${subId}${queryParam}`, { headers });
      const data = await safeReadJson(res);
      if (!res.ok || !data || data.error || (data.isExpired && !data.existingReport)) {
        const isTransient = res.status >= 500 || !data;
        setVerifyErrorKind(isTransient ? 'transient' : 'forbidden');
        setVerifyError(
          (data && data.error) ||
          (isTransient
            ? "Temporary connection issue while loading the Emergency Incident Report Form (EIRF). Please retry."
            : "The Emergency Incident Report Form (EIRF) is closed, moved, or unavailable at this link.")
        );
        document.title = isTransient ? "Connection Interrupted | BICS Portal" : "EIRF - Link Closed / Unavailable | BICS Portal";
        setLoading(false);
        return;
      }
      setEirfDetails({ ...data, token: urlToken || data.token });
      setFlow('eirf_form');
      const eTitle = data.testTitle || 'BICS Examination';
      document.title = `Emergency Incident Report Form (EIRF) - ${eTitle} | BICS Portal`;
    } catch (err) {
      console.error("Error loading EIRF details:", err);
      setVerifyErrorKind('transient');
      setVerifyError("Network Error: Unable to reach the server for the Emergency Incident Report Form (EIRF). Please retry.");
      document.title = "Connection Interrupted | BICS Portal";
    } finally {
      setLoading(false);
    }
  };

  // 1. Initial Load: Parse path and query parameters for test, verification, or EIRF route
  useEffect(() => {
    const rawPath = window.location.pathname;
    const searchParams = new URLSearchParams(window.location.search);
    const hostname = window.location.hostname;

    const isLocal = hostname === 'localhost' || 
                    hostname === '127.0.0.1' || 
                    hostname.startsWith('192.168.') || 
                    hostname.startsWith('10.') || 
                    hostname.startsWith('172.');

    // 1. Strict Domain Enforcement: Production tests must run strictly on bicsportal.netlify.app
    if (!isLocal && hostname !== 'bicsportal.netlify.app') {
      setVerifyError("You do not have permission to view this directory or page using the credentials that you supplied.");
      setLoading(false);
      return;
    }

    // Strip trailing slashes
    let path = rawPath.replace(/\/+$/, '') || '/';

    // 1. Strict Test Route: /assessment/test?token=****
    if (path === '/assessment/test') {
      const parsedToken = searchParams.get('token');
      const urlAuthToken = searchParams.get('authToken') || searchParams.get('jwt');
      if (urlAuthToken) {
        sessionStorage.setItem('bics_ot_auth_token', urlAuthToken);
        sessionStorage.setItem('bics_auth_token', urlAuthToken);
        localStorage.setItem('bics_auth_token', urlAuthToken);
        if (typeof window !== 'undefined') window.__BICS_OT_AUTH_TOKEN__ = urlAuthToken;
        // Do NOT strip authToken from URL — preserve it for page refreshes and debugging

        try {
          const decodeJwt = (t) => {
            try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
          };
          const urlPayload = decodeJwt(urlAuthToken);
          if (urlPayload) {
            const userObj = {
              id: urlPayload.id || urlPayload.userId || urlPayload.username,
              username: urlPayload.username || urlPayload.name || urlPayload.id,
              role: urlPayload.role || 'student',
              name: urlPayload.name || urlPayload.fullName || urlPayload.username || 'Student'
            };
            const exp = (urlPayload.exp ? urlPayload.exp * 1000 : null) || (Date.now() + 24 * 60 * 60 * 1000);
            localStorage.setItem('bics_session', JSON.stringify({ user: userObj, expiry: exp }));
            localStorage.removeItem('token');
            sessionStorage.removeItem('token');
            // Notify any open main portal tab that the student session is active
            try {
              if (typeof BroadcastChannel !== 'undefined') {
                const ch = new BroadcastChannel('bics_auth_sync');
                ch.postMessage({ type: 'BICS_LOGIN', user: userObj, token: urlAuthToken });
                ch.close();
              }
            } catch {}
          }
        } catch {}
      }
      if (parsedToken) {
        sessionStorage.setItem('bics_exam_token', parsedToken);
        if (typeof window !== 'undefined') window.__BICS_EXAM_TOKEN__ = parsedToken;
      }
      if (!parsedToken) {
        setVerifyError("You do not have permission to view this directory or page using the credentials that you supplied.");
        setLoading(false);
        return;
      }
      setToken(parsedToken);
      verifyExamToken(parsedToken);
      return;
    }

    // 2. Strict EIRF Routes: /assessment/evaluation/eirf/:submissionId?token=... OR /assessment/eirf/:submissionId?token=...
    if (path.startsWith('/assessment/evaluation/eirf/') || path.startsWith('/assessment/eirf/')) {
      const parts = path.split('/').filter(Boolean);
      // For /assessment/evaluation/eirf/:submissionId -> parts: ['assessment', 'evaluation', 'eirf', ':id']
      // For /assessment/eirf/:submissionId -> parts: ['assessment', 'eirf', ':id']
      const eirfSubId = (parts[2] === 'eirf' ? parts[3] : parts[2]) || searchParams.get('submissionId') || searchParams.get('id');
      const parsedToken = searchParams.get('token');

      if (!parsedToken) {
        setVerifyError("Security Authorization Required: Invalid or missing EIRF access token. Please access the Emergency Incident Report Form using the secure magic link delivered to your registered email.");
        document.title = "EIRF - Access Denied | BICS Portal";
        setLoading(false);
        return;
      }

      if (eirfSubId) {
        loadEirfDetails(eirfSubId, parsedToken);
        return;
      }
      setVerifyError("You do not have permission to view this directory or page using the credentials that you supplied.");
      setLoading(false);
      return;
    }

    // 3. Strict Answer Sheet Verification Routes: /assessment/evaluation/answer-sheet/:submissionId OR /assessment/evaluation/:submissionId
    if (path.startsWith('/assessment/evaluation/answer-sheet/') || path.startsWith('/assessment/evaluation/')) {
      const parts = path.split('/').filter(Boolean);
      // For /assessment/evaluation/answer-sheet/:id -> parts: ['assessment', 'evaluation', 'answer-sheet', ':id']
      // For /assessment/evaluation/:id -> parts: ['assessment', 'evaluation', ':id']
      const subId = (parts[2] === 'answer-sheet' ? parts[3] : parts[2]) || searchParams.get('submissionId') || searchParams.get('id');
      if (subId && subId !== 'eirf' && subId !== 'answer-sheet') {
        loadSubmissionVerification(subId);
        return;
      }
      setVerifyError("You do not have permission to view this directory or page using the credentials that you supplied.");
      setLoading(false);
      return;
    }

    // 4. Any other route is strictly rejected with server forbidden error
    setVerifyError("You do not have permission to view this directory or page using the credentials that you supplied.");
    setLoading(false);
  }, []);

  // Dynamically update browser tab title based on route and examination/verification state
  useEffect(() => {
    const isEirfRoute = window.location.pathname.startsWith('/assessment/evaluation/eirf') || window.location.pathname.startsWith('/assessment/eirf') || flow === 'eirf_form';
    const isSubmissionsRoute = window.location.pathname.startsWith('/assessment/evaluation/answer-sheet') || window.location.pathname.startsWith('/assessment/evaluation') || flow === 'verification_review';

    if (verifyError) {
      document.title = "Server Error";
      return;
    }

    if (isEirfRoute) {
      const eTitle = eirfDetails?.testTitle || test?.title;
      document.title = eTitle
        ? `Emergency Incident Report Form (EIRF) - ${eTitle} | BICS Portal`
        : "Emergency Incident Report Form (EIRF) | BICS Portal";
    } else if (isSubmissionsRoute) {
      if (test?.title) {
        document.title = `Evaluation Review - ${test.title} | BICS Portal`;
      } else {
        document.title = "Assessment Evaluation Review | BICS Examination Portal";
      }
    } else {
      if (test?.title) {
        document.title = `BICS Terminal - ${test.title} | BICS Portal`;
      } else {
        document.title = "BICS Terminal";
      }
    }
  }, [flow, test, eirfDetails, verifyError]);

  // Auto-redirect timer when flow === 'finished' (keeps fullscreen until redirection)
  useEffect(() => {
    if (flow !== 'finished' || hasPendingSubmit) return;
    
    const t1 = setTimeout(() => {
      setFinishedStep(2);
    }, 5000);

    const t2 = setTimeout(() => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(err => console.warn(err));
      }
      window.location.href = getReturnUrl('/coursework/online-tests');
    }, 7000);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [flow, hasPendingSubmit]);

  // Objection modal actions for verification paper review
  const handleOpenObjectionModal = (qIndex, qId) => {
    setObjectionModal({
      isOpen: true,
      questionIndex: qIndex,
      questionId: qId,
      reason: 'Testcase evaluation discrepancy',
      details: '',
      attachments: [],
      uploadingAttachment: false,
      submitting: false,
      error: '',
      success: '',
      submittedObjectionId: null,
      copiedId: false
    });
  };

  const verifyExamToken = async (tokenStr) => {
    lastVerifyActionRef.current = () => verifyExamToken(tokenStr);
    setLoading(true);
    setVerifyError('');
    setVerifyErrorKind('forbidden');
    try {
      const res = await fetch(`${API_BASE}/tests/verify-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: tokenStr })
      });
      const data = await safeReadJson(res);
      if (!res.ok || !data || !data.success) {
        const isTransient = res.status >= 500 || !data;
        setVerifyErrorKind(isTransient ? 'transient' : 'forbidden');
        setVerifyError(
          (data && data.error) ||
          (isTransient
            ? "Examination server is waking up or temporarily unreachable. Please retry."
            : "Failed to verify exam security token.")
        );
        setLoading(false);
        return;
      }

      setCandidate(data.candidate);
      setTest(data.test);
      if (data.devModeActive !== undefined) {
        setDevModeActive(!!data.devModeActive);
      }
      if (data.submission) {
        setSubmission(data.submission);
        const alreadyDone = ['submitted', 'auto-submitted', 'evaluated'].includes(data.submission.status);
        if (alreadyDone) {
          clearPendingSubmissionCache(data.submission.id || data.submission._id).catch(() => {});
          setHasPendingSubmit(false);
        }
      }

      if (data.authToken || data.token) {
        const tokenVal = data.authToken || data.token;
        sessionStorage.setItem('bics_ot_auth_token', tokenVal);
        if (typeof window !== 'undefined') window.__BICS_OT_AUTH_TOKEN__ = tokenVal;
      }
      
      // Only restore cached drafts when resuming an existing server submission attempt;
      // never carry over un-scoped / previous-attempt drafts onto a fresh session.
      const activeSubId = data.submission?.id || data.submission?._id || null;
      const legacyDraftKey = `bics_draft_${data.test.id}_${data.candidate.id}`;
      const newAttemptDraftKey = `${legacyDraftKey}_new_attempt`;
      let answersArr = [];
      if (activeSubId) {
        const storageKey = `${legacyDraftKey}_${activeSubId}`;
        const cached = localStorage.getItem(storageKey);
        if (cached) {
          try {
            answersArr = JSON.parse(cached);
          } catch (e) {
            console.warn("Failed to parse cached localStorage answers:", e);
          }
        }
        if ((!answersArr || answersArr.length === 0) && Array.isArray(data.submission?.answers) && data.submission.answers.length > 0) {
          answersArr = data.submission.answers;
        }
      } else {
        try {
          localStorage.removeItem(legacyDraftKey);
          localStorage.removeItem(newAttemptDraftKey);
          deleteOfflineDraft(legacyDraftKey).catch(() => {});
          deleteOfflineDraft(newAttemptDraftKey).catch(() => {});
        } catch {}
      }

      const initialAnswers = activeSubId
        ? buildFreshExamAnswers(data.test.questions).map((fresh) => {
            const cachedAns = answersArr.find(a => String(a.questionId) === String(fresh.questionId));
            if (!cachedAns) return fresh;
            return {
              ...fresh,
              selectedOptionIndex: cachedAns.selectedOptionIndex ?? null,
              selectedOptionIndices: cachedAns.selectedOptionIndices || (cachedAns.selectedOptionIndex !== undefined && cachedAns.selectedOptionIndex !== null ? [cachedAns.selectedOptionIndex] : []),
              submittedCode: cachedAns.submittedCode ?? fresh.submittedCode,
              selectedLanguage: cachedAns.selectedLanguage || 'cpp',
              submittedHtml: (cachedAns.submittedHtml !== undefined && cachedAns.submittedHtml !== null && cachedAns.submittedHtml !== '') ? cachedAns.submittedHtml : fresh.submittedHtml,
              submittedCss: (cachedAns.submittedCss !== undefined && cachedAns.submittedCss !== null && cachedAns.submittedCss !== '') ? cachedAns.submittedCss : fresh.submittedCss,
              submittedJs: (cachedAns.submittedJs !== undefined && cachedAns.submittedJs !== null && cachedAns.submittedJs !== '') ? cachedAns.submittedJs : fresh.submittedJs,
              testCaseResults: cachedAns.testCaseResults || [],
              rawResults: cachedAns.rawResults || (Array.isArray(cachedAns.testCaseResults) && cachedAns.testCaseResults.length > 0 ? cachedAns.testCaseResults : null),
              compileError: cachedAns.compileError || null,
              consoleTab: cachedAns.consoleTab || (cachedAns.testCaseResults?.length > 0 || cachedAns.compileError ? 'result' : 'testcase'),
              score: cachedAns.score !== undefined ? cachedAns.score : 0,
              isSavedByUser: !!cachedAns.isSavedByUser
            };
          })
        : buildFreshExamAnswers(data.test.questions);

      examAnswersRef.current = initialAnswers;
      setExamAnswers(initialAnswers);
      setLoading(false);
    } catch (err) {
      console.error(err);
      setVerifyErrorKind('transient');
      setVerifyError("Network Error: Unable to establish secure link to database.");
      setLoading(false);
    }
  };

  // 2. Perform Mock Verification Loader Delay
  const handleLoginToTest = () => {
    setFlow('lobby_loading');
    
    const messages = [
      "Securing network routing tunnel...",
      "Acquiring examination token credentials...",
      "Validating candidate authorization...",
      "Activating secure testing protocol...",
      "Redirecting to Test Setup (Step 1: Terms and conditions)..."
    ];

    let step = 0;
    setLobbyMessage(messages[0]);
    
    const interval = setInterval(() => {
      step++;
      if (step < messages.length) {
        setLobbyMessage(messages[step]);
      } else {
        clearInterval(interval);
        setFlow('terms_conditions');
      }
    }, 400);
  };

  const getActiveFullscreenElement = () => (
    typeof document !== 'undefined'
      ? (document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement || null)
      : null
  );

  const exitFullscreenSafely = async () => {
    try {
      if (typeof document === 'undefined' || !getActiveFullscreenElement()) return;
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      else if (document.mozCancelFullScreen) await document.mozCancelFullScreen();
      else if (document.msExitFullscreen) await document.msExitFullscreen();
    } catch (e) {
      console.warn("Fullscreen exit notice:", e);
    } finally {
      setIsFullscreen(Boolean(getActiveFullscreenElement()));
    }
  };

  const queryMediaPermissionState = async (name) => {
    try {
      if (typeof navigator === 'undefined' || !navigator.permissions || typeof navigator.permissions.query !== 'function') {
        return 'unknown';
      }
      const status = await navigator.permissions.query({ name });
      return status?.state || 'unknown';
    } catch (_) {
      return 'unknown';
    }
  };

  const hasLiveMediaTracks = (stream) => {
    if (!stream || typeof stream.getVideoTracks !== 'function' || typeof stream.getAudioTracks !== 'function') {
      return false;
    }
    const videoLive = stream.getVideoTracks().some(t => t.readyState === 'live');
    const audioLive = stream.getAudioTracks().some(t => t.readyState === 'live');
    return videoLive && audioLive;
  };

  const stopActiveMediaStreams = () => {
    const activeStream = activeWebcamStreamRef.current || webcamStream;
    activeWebcamStreamRef.current = null;
    if (activeStream && typeof activeStream.getTracks === 'function') {
      activeStream.getTracks().forEach(t => {
        try { t.stop(); } catch (_) {}
      });
    }
    if (micStream && typeof micStream.getTracks === 'function') {
      micStream.getTracks().forEach(t => {
        try { t.stop(); } catch (_) {}
      });
    }
    setWebcamStream(null);
  };

  useEffect(() => {
    return () => {
      const activeStream = activeWebcamStreamRef.current;
      activeWebcamStreamRef.current = null;
      if (activeStream && typeof activeStream.getTracks === 'function') {
        activeStream.getTracks().forEach(t => {
          try { t.stop(); } catch (_) {}
        });
      }
    };
  }, []);

  const attachStreamLifecycleListeners = (stream) => {
    const previous = activeWebcamStreamRef.current;
    if (previous && previous !== stream && typeof previous.getTracks === 'function') {
      activeWebcamStreamRef.current = null;
      previous.getTracks().forEach(t => {
        try { t.stop(); } catch (_) {}
      });
    }
    activeWebcamStreamRef.current = stream;

    if (stream && typeof stream.getTracks === 'function') {
      stream.getTracks().forEach(track => {
        track.addEventListener('ended', () => {
          if (activeWebcamStreamRef.current !== stream) return;
          const vLive = stream.getVideoTracks().some(t => t.readyState === 'live');
          const aLive = stream.getAudioTracks().some(t => t.readyState === 'live');
          if (!vLive) {
            setWebcamGranted(false);
            setWebcamStream(null);
          }
          if (!aLive) {
            setMicGranted(false);
          }
        });
      });
    }
  };

  const acquireCameraAndMicStream = async () => {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 } }, audio: true });
    } catch (err) {
      if (err?.name === 'OverconstrainedError' || err?.name === 'ConstraintNotSatisfiedError' || err?.name === 'TypeError') {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      }
      throw err;
    }
  };

  const applyAuthorizedStream = (stream) => {
    attachStreamLifecycleListeners(stream);
    setWebcamStream(stream);
    setWebcamGranted(true);
    setMicGranted(true); // Grant microphone concurrently as well
    clearMediaPermissionModal();
    const nowIso = new Date().toISOString();
    proctoringAllowedTimeRef.current = nowIso;
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('bics_proctoring_allowed_at', nowIso);
    }
    // Schedule background idle preload now that candidate granted camera permission
    preloadBlazeFaceIdle();
    setTimeout(() => {
      if (calibVideoRef.current) {
        calibVideoRef.current.srcObject = stream;
      }
    }, 100);
  };

  const handleLockFullscreen = async () => {
    try {
      const elem = document.documentElement;
      if (elem.requestFullscreen) await elem.requestFullscreen();
      else if (elem.webkitRequestFullscreen) await elem.webkitRequestFullscreen();
      else if (elem.mozRequestFullScreen) await elem.mozRequestFullScreen();
      else if (elem.msRequestFullscreen) await elem.msRequestFullscreen();
      setIsFullscreen(Boolean(getActiveFullscreenElement()));
    } catch (e) {
      console.warn("Fullscreen request notice:", e);
      setIsFullscreen(Boolean(getActiveFullscreenElement()));
    }
  };

  const handleCompleteBiometricGate = (data) => {
    const isCurrentlyFullscreen = !!getActiveFullscreenElement();
    if (!isCurrentlyFullscreen) {
      setIsFullscreen(false);
      return;
    }
    const { baselinePhoto: photo, securityMetadata: meta, ambientFloorDb } = data || {};
    if (photo) setBaselinePhoto(photo);
    if (meta) setSecurityMetadata(meta);
    if (ambientFloorDb) setAmbientNoiseFloorDb(ambientFloorDb);
    setBiometricsCache(prev => ({ ...prev, ...data }));
    setFlow('guidelines_setup');
  };

  // 3. Proctoring Permissions Setup (Requests camera and microphone concurrently)
  const handleAuthorizeCamera = async () => {
    if (isAuthorizingMediaRef.current) return;

    // Reuse existing live stream cleanly without re-prompting (critical for Incognito ephemeral grants)
    if (hasLiveMediaTracks(webcamStream)) {
      applyAuthorizedStream(webcamStream);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const msg = "Camera and microphone APIs are unavailable in this browser or context. Open the examination over HTTPS or localhost using Chrome/Edge.";
      setMediaPermissionError(msg);
      triggerCustomAlert("Browser Not Supported", msg, 'MEDIA_PERMISSION');
      return;
    }

    isAuthorizingMediaRef.current = true;
    setIsAuthorizingMedia(true);
    clearMediaPermissionModal();

    try {
      const [camState, micState] = await Promise.all([
        queryMediaPermissionState('camera'),
        queryMediaPermissionState('microphone')
      ]);

      // In Chrome Incognito, permissions start as 'prompt' (or may be 'denied').
      // Requesting getUserMedia() while DOM fullscreen hides the omnibox causes Chromium
      // to auto-dismiss the permission prompt with NotAllowedError: Permission dismissed.
      const needsPromptOrUnblock = camState !== 'granted' || micState !== 'granted';
      if (getActiveFullscreenElement() && needsPromptOrUnblock) {
        await exitFullscreenSafely();
        await new Promise(r => setTimeout(r, 180));
      }

      const stream = await acquireCameraAndMicStream();
      applyAuthorizedStream(stream);
    } catch (err) {
      console.error("[Proctoring Media Authorization Error]:", err);

      const errName = err?.name || '';
      const errMsg = String(err?.message || '').toLowerCase();

      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError' || errMsg.includes('dismissed')) {
        const [postCamState, postMicState] = await Promise.all([
          queryMediaPermissionState('camera'),
          queryMediaPermissionState('microphone')
        ]);

        // Recovery check if user granted both permissions in the address bar during a dismissed/raced call
        if (postCamState === 'granted' && postMicState === 'granted') {
          try {
            const recoveredStream = await acquireCameraAndMicStream();
            applyAuthorizedStream(recoveredStream);
            return;
          } catch (retryErr) {
            console.warn("[Proctoring Media Recovery Retry Notice]:", retryErr);
          }
        }

        const isDismissed = errMsg.includes('dismissed') || postCamState === 'prompt' || postMicState === 'prompt';
        if (isDismissed) {
          const msg = "The browser dismissed the Camera & Microphone permission prompt before access was granted.\n\nIf you are testing in Incognito or Private mode, ensure fullscreen is off while granting access, click \"Authorize Camera & Mic\" again, and choose \"Allow\" in the top-left browser prompt.";
          setMediaPermissionError(msg);
          triggerCustomAlert("Permission Prompt Dismissed", msg, 'MEDIA_PERMISSION');
        } else {
          const msg = "Camera or microphone permission is currently blocked in your browser.\n\nClick the camera/site-settings icon in your browser's address bar, set both Camera and Microphone to \"Allow\", and click \"Authorize Camera & Mic\" again.";
          setMediaPermissionError(msg);
          triggerCustomAlert("Camera & Microphone Blocked", msg, 'MEDIA_PERMISSION');
        }
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        const msg = "No functional webcam camera or microphone was detected on this system. Please connect both a physical camera and microphone and retry.";
        setMediaPermissionError(msg);
        triggerCustomAlert("Hardware Not Found", msg, 'MEDIA_PERMISSION');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError' || errName === 'AbortError') {
        const msg = "Your camera or microphone is currently in use by another application or browser tab. Close other video/meeting apps and click \"Authorize Camera & Mic\" again.";
        setMediaPermissionError(msg);
        triggerCustomAlert("Device In Use", msg, 'MEDIA_PERMISSION');
      } else {
        const msg = "Proctoring checks require active webcam camera and microphone audio access to verify candidate identity.";
        setMediaPermissionError(msg);
        triggerCustomAlert("Access Denied", msg, 'MEDIA_PERMISSION');
      }
    } finally {
      isAuthorizingMediaRef.current = false;
      setIsAuthorizingMedia(false);
    }
  };

  // Refs to track logged warnings and prevent duplicate logs or duplicate auto-submits
  const lastLoggedWarnings = useRef({ fullscreenExits: 0, tabSwitches: 0, inspectAttempts: 0 });
  const isAutoSubmittedRef = useRef(false);
  const proctoringEventsRef = useRef([]);
  const checkedEventIdsRef = useRef(new Set());

  const getProctoringLogPayload = (warningsObj) => ({
    fullscreenExits: warningsObj?.fullscreenExits || 0,
    tabSwitches: warningsObj?.tabSwitches || 0,
    inspectAttempts: warningsObj?.inspectAttempts || 0,
    webcamStatus: warningsObj?.webcamStatus || 'active',
    events: proctoringEventsRef.current || []
  });

  // Handle warnings changes (Alerts, logs syncing, and auto-submit)
  useEffect(() => {
    if (flow !== 'active_exam') return;
    
    const { fullscreenExits, tabSwitches, inspectAttempts } = proctoringWarnings;
    const total = (fullscreenExits || 0) + (tabSwitches || 0) + (inspectAttempts || 0);
    if (total === 0) return;

    // Check if we need to auto-submit
    if (total >= 3) {
      if (devModeActive) {
        // Dev Mode Active: Bypass auto-submit on >= 3 warnings to facilitate developer testing & auditing!
        console.log(`[DEV MODE ACTIVE] Major proctoring violations reached ${total} >= 3. Auto-submit bypassed.`);
        const newFS = (fullscreenExits || 0) > (lastLoggedWarnings.current.fullscreenExits || 0);
        const newTab = (tabSwitches || 0) > (lastLoggedWarnings.current.tabSwitches || 0);
        const newInspect = (inspectAttempts || 0) > (lastLoggedWarnings.current.inspectAttempts || 0);

        if (newFS || newTab || newInspect) {
          setShowWarningModal(true);
          if (newFS) {
            lastLoggedWarnings.current.fullscreenExits = fullscreenExits || 0;
            syncProctoringLogs(proctoringWarnings, 'FULLSCREEN_EXIT', `[DEV MODE] Candidate exited fullscreen mode. Total warnings: ${total} (Auto-submit bypassed)`);
          }
          if (newTab) {
            lastLoggedWarnings.current.tabSwitches = tabSwitches || 0;
            syncProctoringLogs(proctoringWarnings, 'TAB_SWITCH', `[DEV MODE] Candidate switched tab or lost focus. Total warnings: ${total} (Auto-submit bypassed)`);
          }
          if (newInspect) {
            lastLoggedWarnings.current.inspectAttempts = inspectAttempts || 0;
            syncProctoringLogs(proctoringWarnings, 'DEVTOOLS_OPENED', `[DEV MODE] Candidate accessed developer tools. Total warnings: ${total} (Auto-submit bypassed)`);
          }
        }
        return;
      }

      if (!isAutoSubmittedRef.current) {
        isAutoSubmittedRef.current = true;
        const newFS = (fullscreenExits || 0) > (lastLoggedWarnings.current.fullscreenExits || 0);
        const newTab = (tabSwitches || 0) > (lastLoggedWarnings.current.tabSwitches || 0);
        const newInspect = (inspectAttempts || 0) > (lastLoggedWarnings.current.inspectAttempts || 0);
        let finalEventType = 'DEVTOOLS_OPENED';
        let finalMsg = `Candidate accessed developer tools / inspect element. Total warnings: 3 / 3 (Auto-Submission Triggered)`;
        if (newFS) {
          finalEventType = 'FULLSCREEN_EXIT';
          finalMsg = `Candidate exited fullscreen mode. Total warnings: 3 / 3 (Auto-Submission Triggered)`;
        } else if (newTab) {
          finalEventType = 'TAB_SWITCH';
          finalMsg = `Candidate switched tab or lost focus. Total warnings: 3 / 3 (Auto-Submission Triggered)`;
        }
        
        lastLoggedWarnings.current.fullscreenExits = fullscreenExits || 0;
        lastLoggedWarnings.current.tabSwitches = tabSwitches || 0;
        lastLoggedWarnings.current.inspectAttempts = inspectAttempts || 0;

        syncProctoringLogs(proctoringWarnings, finalEventType, finalMsg).finally(() => {
          autoSubmitExam(proctoringWarnings, 'strikes_exceeded');
        });
      }
      return;
    }

    // Check if we have new warnings to log
    const newFS = (fullscreenExits || 0) > (lastLoggedWarnings.current.fullscreenExits || 0);
    const newTab = (tabSwitches || 0) > (lastLoggedWarnings.current.tabSwitches || 0);
    const newInspect = (inspectAttempts || 0) > (lastLoggedWarnings.current.inspectAttempts || 0);

    if (newFS || newTab || newInspect) {
      setShowWarningModal(true);
      if (newFS) {
        lastLoggedWarnings.current.fullscreenExits = fullscreenExits || 0;
        syncProctoringLogs(proctoringWarnings, 'FULLSCREEN_EXIT', `Candidate exited fullscreen mode. Total warnings: ${total} / 3`);
      }
      if (newTab) {
        lastLoggedWarnings.current.tabSwitches = tabSwitches || 0;
        syncProctoringLogs(proctoringWarnings, 'TAB_SWITCH', `Candidate switched tab or lost focus. Total warnings: ${total} / 3`);
      }
      if (newInspect) {
        lastLoggedWarnings.current.inspectAttempts = inspectAttempts || 0;
        syncProctoringLogs(proctoringWarnings, 'DEVTOOLS_OPENED', `Candidate attempted to open developer tools / inspect element. Total warnings: ${total} / 3`);
      }
    }
  }, [proctoringWarnings, flow, devModeActive]);

  // Check Fullscreen state with duration tracking & Deduplication (Item 3.1)
  useEffect(() => {
    const onFSChange = () => {
      const fs = !!getActiveFullscreenElement();
      setIsFullscreen(fs);
      
      if (flow === 'active_exam') {
        if (!fs) {
          if (isInvigilatorActionRef.current || (Date.now() - lastBiosCloseTimeRef.current < 2000)) {
            console.log('[Proctoring Focus Guard] Fullscreen exit suppressed for authorized invigilator action or BIOS exit grace period.');
            return;
          }
          const now = Date.now();
          fsExitStartTimeRef.current = now;
          lastFullscreenExitTimeRef.current = now;

          // Deduplication: If a window blur occurred within the last 600ms, merge into a single incident
          const timeSinceBlur = now - lastWindowBlurTimeRef.current;
          if (timeSinceBlur < DEDUPLICATION_WINDOW_MS) {
            console.log(`[Proctoring Deduplication] Fullscreen exit within ${timeSinceBlur}ms of blur. Reconciled as single incident.`);
            syncProctoringLogs(
              proctoringWarnings,
              'FULLSCREEN_DEDUP',
              `Candidate exited fullscreen mode (reconciled with window blur incident).`
            );
          } else {
            setProctoringWarnings(prev => ({ ...prev, fullscreenExits: prev.fullscreenExits + 1 }));
          }
          setShowWarningModal(true);
        } else {
          // Fullscreen confirmed active; clear invigilator shield
          isInvigilatorActionRef.current = false;
          if (fsExitStartTimeRef.current) {
            const startTime = fsExitStartTimeRef.current;
            const endTime = Date.now();
            const durationSeconds = Math.max(1, Math.round((endTime - startTime) / 1000));
            fsExitStartTimeRef.current = null;
            handleProctorResolved('FULLSCREEN_EXIT');
            setShowWarningModal(false);
            syncProctoringLogs(
              proctoringWarnings,
              'FULLSCREEN_RETURNED',
              `Candidate returned to fullscreen after ${durationSeconds} seconds.`,
              startTime,
              endTime,
              durationSeconds
            );
          }
        }
      }
    };

    document.addEventListener('fullscreenchange', onFSChange);
    document.addEventListener('webkitfullscreenchange', onFSChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFSChange);
      document.removeEventListener('webkitfullscreenchange', onFSChange);
    };
  }, [flow, proctoringWarnings, isBiosOpen]);

  // Check Window Focus and Tab Visibility state with duration tracking & Deduplication (Item 3.1)
  useEffect(() => {
    const handleFocusLost = (source = 'blur') => {
      if (flow !== 'active_exam') return;
      if (isInvigilatorActionRef.current || (Date.now() - lastBiosCloseTimeRef.current < 2000)) {
        console.log('[Proctoring Focus Guard] Focus loss suppressed for authorized invigilator action or BIOS exit grace period.');
        tabExitStartTimeRef.current = null;
        return;
      }

      // Immediately ignore blurs caused by interacting with embedded Web Preview iframes
      if (source === 'blur' && isPreviewIframeFocused()) {
        tabExitStartTimeRef.current = null;
        setIsFocused(true);
        return;
      }

      const now = Date.now();
      setTimeout(() => {
        if (isPreviewIframeFocused()) {
          tabExitStartTimeRef.current = null;
          setIsFocused(true);
          return;
        }

        // Only treat blur as tab/window departure if document actually lost focus or visibility became hidden
        if (source === 'blur' && typeof document.hasFocus === 'function' && document.hasFocus() && document.visibilityState !== 'hidden') {
          tabExitStartTimeRef.current = null;
          setIsFocused(true);
          return;
        }

        // Deduplication: If fullscreen was exited within the last 600ms, merge into fullscreen exit incident
        const timeSinceFS = now - lastFullscreenExitTimeRef.current;
        if (timeSinceFS < DEDUPLICATION_WINDOW_MS) {
          console.log(`[Proctoring Deduplication] Focus lost within ${timeSinceFS}ms of fullscreen exit. Merged.`);
          tabExitStartTimeRef.current = null;
          syncProctoringLogs(
            proctoringWarnings,
            'TAB_SWITCH_DEDUP',
            `Candidate lost window focus during fullscreen exit transition.`
          );
          return;
        }

        if (!tabExitStartTimeRef.current) {
          tabExitStartTimeRef.current = now;
        }
        lastWindowBlurTimeRef.current = now;
        setIsFocused(false);

        // Avoid double-counting if both blur and visibilitychange fire on the same tab switch
        if (now - lastTabWarningTimeRef.current < 1000) {
          return;
        }
        lastTabWarningTimeRef.current = now;

        setProctoringWarnings(prev => ({ ...prev, tabSwitches: prev.tabSwitches + 1 }));
      }, 80);
    };

    const handleFocusGained = (source = 'focus') => {
      if (flow !== 'active_exam') return;
      if (isInvigilatorActionRef.current) {
        if (!isBiosOpen) {
          isInvigilatorActionRef.current = false;
        }
        setIsFocused(true);
        return;
      }
      setIsFocused(true);
      handleProctorResolved('TAB_SWITCH');

      if (tabExitStartTimeRef.current) {
        const startTime = tabExitStartTimeRef.current;
        const endTime = Date.now();
        const durationSeconds = Math.max(1, Math.round((endTime - startTime) / 1000));
        tabExitStartTimeRef.current = null;
        syncProctoringLogs(
          proctoringWarnings,
          'TAB_RETURNED',
          `Candidate returned focus after switching tabs/leaving window for ${durationSeconds} seconds.`,
          startTime,
          endTime,
          durationSeconds
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        if (isInvigilatorActionRef.current) return;
        handleFocusLost('visibility');
      } else if (document.visibilityState === 'visible') {
        handleFocusGained('visibility');
      }
    };

    window.addEventListener('blur', handleFocusLost);
    window.addEventListener('focus', handleFocusGained);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', handleFocusLost);
      window.removeEventListener('focus', handleFocusGained);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [flow, proctoringWarnings, isBiosOpen]);

  // Start active exam and transition (Calls backend to register submission only when Start Test is clicked)
  const handleStartExam = async () => {
    if (isStartingExamRef.current) return;

    const isCurrentlyFullscreen = !!getActiveFullscreenElement();
    if (!consentRulesChecked || !consentProctoringChecked || !isCurrentlyFullscreen) {
      if (!isCurrentlyFullscreen) setIsFullscreen(false);
      return;
    }

    isStartingExamRef.current = true;
    setIsStartingExam(true);
    
    try {
      let verifiedStream = activeWebcamStreamRef.current || webcamStream;
      if (!hasLiveMediaTracks(verifiedStream)) {
        const [camState, micState] = await Promise.all([
          queryMediaPermissionState('camera'),
          queryMediaPermissionState('microphone')
        ]);
        if (camState === 'granted' && micState === 'granted' && navigator.mediaDevices?.getUserMedia) {
          try {
            const refreshedStream = await acquireCameraAndMicStream();
            applyAuthorizedStream(refreshedStream);
            verifiedStream = refreshedStream;
          } catch (mediaErr) {
            console.warn("[Pre-Start Media Refresh Failed]:", mediaErr);
          }
        }
        if (!hasLiveMediaTracks(verifiedStream)) {
          setWebcamGranted(false);
          setMicGranted(false);
          const msg = "Webcam camera and microphone access is inactive or was revoked. Please re-authorize Camera & Mic on System Checks before starting the test.";
          setMediaPermissionError(msg);
          isStartingExamRef.current = false;
          setIsStartingExam(false);
          setFlow('system_checks');
          triggerCustomAlert("Proctoring Permission Required", msg, 'MEDIA_PERMISSION');
          return;
        }
      }

      const activeToken = getActiveAuthToken();
      const examSecurityToken = getActiveExamToken() ||
                                (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('token') || '' : '');
      const activeStartTicket = startTicket || (typeof window !== 'undefined' ? sessionStorage.getItem('bics_start_ticket') || '' : '');

      const reqHeaders = { 'Content-Type': 'application/json' };
      if (activeToken) reqHeaders['Authorization'] = `Bearer ${activeToken}`;
      if (examSecurityToken) reqHeaders['x-exam-token'] = examSecurityToken;
      if (activeStartTicket) reqHeaders['x-exam-start-ticket'] = activeStartTicket;

      const res = await fetch(`${API_BASE}/tests/start/${test.id || test._id}`, {
        method: 'POST',
        headers: reqHeaders,
        body: JSON.stringify({
          candidateId: candidate.id || candidate._id,
          candidateName: candidate.name,
          studentId: candidate.studentId,
          token: examSecurityToken,
          startTicket: activeStartTicket,
          baselinePhotoUrl: baselinePhoto || '',
          biometricResult: biometricsCache?.biometricResult || null,
          securityMetadata: securityMetadata || {}
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        isStartingExamRef.current = false;
        setIsStartingExam(false);
        triggerCustomAlert("Initialization Blocked", data.error || "Failed to initialize secure exam attempt. Re-attempts are prohibited.");
        return;
      }
      
      setSubmission(data.submission);
      calibrateServerTime(data);

      // Ensure brand-new attempts start cleanly from current test starter templates
      if (!Array.isArray(data.submission?.answers) || data.submission.answers.length === 0) {
        const tId = test.id || test._id;
        const cId = candidate.id || candidate._id;
        try {
          localStorage.removeItem(`bics_draft_${tId}_${cId}`);
          localStorage.removeItem(`bics_draft_${tId}_${cId}_new_attempt`);
          deleteOfflineDraft(`bics_draft_${tId}_${cId}`).catch(() => {});
          deleteOfflineDraft(`bics_draft_${tId}_${cId}_new_attempt`).catch(() => {});
        } catch {}

        const freshAnswers = buildFreshExamAnswers(test.questions || []);
        examAnswersRef.current = freshAnswers;
        setExamAnswers(freshAnswers);
        prevSelectedQuestionIndexRef.current = 0;
        setSelectedQuestionIndex(0);
        const firstQ = test.questions?.[0];
        if (firstQ) {
          const isFirstMulti = Boolean(firstQ.type === 'mcc' || firstQ.isMultiChoice === true || (Array.isArray(firstQ.correctOptionIndices) && firstQ.correctOptionIndices.length > 1));
          setDraftMCQSafely(isFirstMulti ? [] : null);
          setDraftCodeSafely(firstQ.initialTemplate || DEFAULT_TEMPLATES.cpp);
          setDraftLanguageSafely('cpp');
          setDraftHtmlSafely(firstQ.initialHtml || firstQ.initialCode?.html || '');
          setDraftCssSafely(firstQ.initialCss || firstQ.initialCode?.css || '');
          setDraftJsSafely(firstQ.initialJs || firstQ.initialCode?.js || '');
          setDraftQIdxSafely(0);
        }
      }

      // Clean slate on exam start: prevent any state leakage from previous sessions
      isAutoSubmittedRef.current = false;
      lastLoggedWarnings.current = { fullscreenExits: 0, tabSwitches: 0, inspectAttempts: 0 };
      setProctoringWarnings({ fullscreenExits: 0, tabSwitches: 0, inspectAttempts: 0 });
      clearMediaPermissionModal();

      // Retrieve authentic historical user click timestamps
      const consentTime = consentAcceptedTimeRef.current || (typeof window !== 'undefined' ? sessionStorage.getItem('bics_consent_accepted_at') : null) || new Date().toISOString();
      const proctorTime = proctoringAllowedTimeRef.current || (typeof window !== 'undefined' ? sessionStorage.getItem('bics_proctoring_allowed_at') : null) || new Date().toISOString();

      // Populate local events with server-provided authoritative initial events (including TEST_STARTED)
      if (Array.isArray(data.submission?.proctoringLog?.events) && data.submission.proctoringLog.events.length > 0) {
        proctoringEventsRef.current = [...data.submission.proctoringLog.events];
      }

      // Log consent and proctoring acceptance
      logProctoringEvent(data.submission, 'CONSENT_ACCEPTED', 'Malpractice undertaking (Clause 4) & Proctoring consent (Clause 2) accepted.', null, null, 0, consentTime);
      logProctoringEvent(data.submission, 'PROCTORING_ALLOWED', 'Webcam and microphone access allowed.', null, null, 0, proctorTime);

      // Upload baseline photograph to server / Cloudinary
      if (baselinePhoto && data.submission) {
        const subId = data.submission.id || data.submission._id;
        const userAuth = getActiveAuthToken();
        const examToken = getActiveExamToken();
        fetch(`${API_BASE}/tests/proctoring/snapshot/${subId}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
            ...(examToken ? { 'x-exam-token': examToken } : {})
          },
          body: JSON.stringify({
            image: baselinePhoto,
            eventType: 'BASELINE_REFERENCE',
            details: 'Initial biometric reference portrait captured during onboarding.',
            studentId: candidate?.studentId || data.submission?.studentId || ''
          })
        }).catch(err => console.warn("Baseline photo background upload notice:", err));
      }

      // Ensure local telemetry journal and stale state are fresh for the newly started exam session
      flushTelemetryJournal();
      setFlow('active_exam');
      setTimeout(() => {
        if (examVideoRef.current && (verifiedStream || webcamStream)) {
          examVideoRef.current.srcObject = verifiedStream || webcamStream;
        }
      }, 100);
    } catch (err) {
      isStartingExamRef.current = false;
      setIsStartingExam(false);
      console.error(err);
      triggerCustomAlert("Security Sync Error", "Unable to sync starting attempt with database. Verify your connection.");
    }
  };

  // 4. Authoritative Server-Synchronized Timer Countdown hook (Ticks smoothly per second)
  useEffect(() => {
    if (flow !== 'active_exam') return;

    const timer = setInterval(() => {
      let remainingSec = 0;
      if (serverExpiresAtRef.current) {
        const currentServerTime = Date.now() + serverClockOffsetRef.current;
        remainingSec = Math.max(0, Math.round((serverExpiresAtRef.current - currentServerTime) / 1000));
      } else if (submission?.startedAt && test?.duration) {
        const currentServerTime = Date.now() + serverClockOffsetRef.current;
        const startedAtMs = new Date(submission.startedAt).getTime();
        const totalDurationMs = Number(test.duration) * 60 * 1000;
        remainingSec = Math.max(0, Math.round((startedAtMs + totalDurationMs - currentServerTime) / 1000));
      } else {
        setExamTimeLeft(prev => {
          remainingSec = Math.max(0, prev - 1);
          return remainingSec;
        });
      }

      setExamTimeLeft(remainingSec);
      if (remainingSec <= 0) {
        clearInterval(timer);
        finalizeExamSubmission(examAnswersRef.current || examAnswers, proctoringWarnings, 'submitted', 'timer_completed');
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [flow, submission, test, proctoringWarnings]);

  // Minor proctoring warning counter (Threshold: 5% of actual exam duration in seconds)
  const minorWarningSecondsRef = useRef(0);
  const [minorWarningCount, setMinorWarningCount] = useState(0);
  const hasTriggeredMinorEirfRef = useRef(false);

  const getMinorWarningThresholdSeconds = () => {
    const durMin = Number(test?.duration || 60);
    return Math.max(10, Math.round((durMin * 60) * 0.05));
  };

  const incrementMinorWarning = (reason = 'minor_violation') => {
    minorWarningSecondsRef.current += 1;
    const count = minorWarningSecondsRef.current;
    setMinorWarningCount(count);

    const thresholdSec = getMinorWarningThresholdSeconds();
    if (count >= thresholdSec && !hasTriggeredMinorEirfRef.current) {
      hasTriggeredMinorEirfRef.current = true;
      console.warn(`[PROCTORING_THRESHOLD]: ${count}s of minor proctoring warnings reached (5% threshold of ${test?.duration || 60}m exam: ${thresholdSec}s, reason: ${reason}). Telemetry logged for post-exam evaluation.`);

      logProctoringEvent(
        submission,
        'MINOR_WARNINGS_EXCEEDED',
        `Cumulative minor proctoring violations reached threshold: ${count} seconds (5% of ${test?.duration || 60}m duration, ${reason}). EIRF incident flag activated.`
      );

      captureEvidenceSnapshot(
        'MINOR_WARNINGS_EXCEEDED',
        `Cumulative minor proctoring violations reached threshold: ${count} seconds (5% of ${test?.duration || 60}m duration, ${reason}). EIRF incident flag activated.`
      );

      addProctorToast('MINOR_WARNINGS_EXCEEDED', {
        id: 'MINOR_WARNINGS_EXCEEDED',
        title: 'System Security Notice',
        message: 'Multiple system security notices have been logged for this session.',
        persistent: true
      });

      setWebcamProctorWarning('Multiple system security notices have been logged for this session.');

      if (submission) {
        saveOfflineSubmission({
          submissionId: submission._id || submission.id,
          candidateName: candidate?.name || submission.candidateName,
          studentId: candidate?.studentId || submission.studentId,
          answers: examAnswers || [],
          proctoringLog: getProctoringLogPayload(proctoringWarnings)
        }).catch(() => {});
        // Mid-exam: log proctoring telemetry; authoritative EIRF evaluation is performed exclusively by the server upon submission
      }
    }
  };

  // Passive compliance decay: decay transient minor violation count when compliant to avoid odometer accumulation
  const decayMinorWarning = () => {
    if (minorWarningSecondsRef.current > 0) {
      minorWarningSecondsRef.current = Math.max(0, minorWarningSecondsRef.current - 1);
      setMinorWarningCount(minorWarningSecondsRef.current);
    }
  };

  // Continuously ensure active exam video element is linked to webcam stream & playing smoothly
  useEffect(() => {
    let active = true;
    if (flow === 'active_exam' && webcamStream && examVideoRef.current) {
      const vid = examVideoRef.current;
      if (vid.srcObject !== webcamStream) {
        vid.srcObject = webcamStream;
      }
      if (vid.paused) {
        vid.play().catch(e => {
          if (e.name !== 'AbortError' && !e.message?.includes('interrupted') && active) {
            console.warn("[ExamVideoPlayNotice]:", e.message);
          }
        });
      }
    }
    return () => { active = false; };
  }, [flow, webcamStream]);

  // Proctoring snapshot capture helper & violation dispatcher
  const lastSnapshotTimeRef = useRef({});
  const lastGlobalMinorSnapshotAtRef = useRef(0);
  const minorSnapshotCountRef = useRef(0);
  const lastContinuityCheckTimeRef = useRef(Date.now());
  const voiceWarningExpiryRef = useRef(0);

  const captureEvidenceSnapshot = async (eventType, details, retryCount = 0) => {
    try {
      if (!submission) return;
      const subId = submission.id || submission._id;
      if (!subId) return;

      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let frameDrawn = false;

      // Method 1: Direct ImageCapture from live webcam video track (highest reliability, bypasses DOM buffering)
      if (webcamStream) {
        const videoTrack = webcamStream.getVideoTracks().find(t => t.readyState === 'live' && t.enabled !== false);
        if (videoTrack && typeof window.ImageCapture === 'function') {
          try {
            const imageCapture = new window.ImageCapture(videoTrack);
            const bitmap = await imageCapture.grabFrame();
            if (bitmap && bitmap.width > 0) {
              // Natural unmirrored frame for forensic record
              ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
              ctx.setTransform(1, 0, 0, 1, 0, 0);
              frameDrawn = true;
            }
          } catch (icErr) {
            console.warn("[Snapshot ImageCapture notice]:", icErr.message);
          }
        }
      }

      // Method 2: Fallback to examVideoRef element
      if (!frameDrawn) {
        let vid = examVideoRef.current;
        if (vid) {
          if (webcamStream && vid.srcObject !== webcamStream) {
            vid.srcObject = webcamStream;
            vid.play().catch(() => {});
          }
          if (vid.readyState >= 2) {
            // Natural unmirrored frame for forensic record
            ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            frameDrawn = true;
          } else if (webcamStream && retryCount < 3) {
            // Buffer wait retry
            setTimeout(() => {
              captureEvidenceSnapshot(eventType, details, retryCount + 1);
            }, 250);
            return;
          }
        }
      }

      // Method 3: Fallback security frame if camera track momentarily dropped
      if (!frameDrawn) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 15px Roboto, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CAMERA FRAME BUFFERING AT INCIDENT TIMESTAMP', canvas.width / 2, canvas.height / 2 - 12);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '11px Roboto, sans-serif';
        ctx.fillText(`Violation: ${eventType}`, canvas.width / 2, canvas.height / 2 + 12);
        ctx.textAlign = 'left';
        frameDrawn = true;
      }

      // Security watermark band
      ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(0, canvas.height - 26, canvas.width, 26);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10.5px Roboto, sans-serif';
      const timeStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
      const studentLabel = candidate?.studentId || candidate?.name || 'Candidate';
      ctx.fillText(`BICS SECURE PROCTOR [${studentLabel}] • ${eventType} • ${timeStr} UTC`, 12, canvas.height - 9);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
      const studentId = candidate?.studentId || submission?.studentId || '';

      console.log(`[Evidence Snapshot Captured]: ${eventType} -> Uploading to server for ${subId}`);

      if (isOnline) {
        const userAuth = getActiveAuthToken();
        const examToken = getActiveExamToken();
        fetch(`${API_BASE}/tests/proctoring/snapshot/${subId}`, {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
            ...(examToken ? { 'x-exam-token': examToken } : {})
          },
          body: JSON.stringify({
            image: dataUrl,
            eventType,
            details,
            studentId
          })
        }).then(async res => {
          if (!res.ok) {
            saveOfflineSnapshot({ submissionId: subId, image: dataUrl, eventType, details, studentId }).catch(() => {});
          } else {
            const data = await res.json().catch(() => ({}));
            console.log(`[Snapshot Saved]: Successfully stored ${eventType} snapshot #${data.snapshotCount}`);
          }
        }).catch(() => {
          saveOfflineSnapshot({ submissionId: subId, image: dataUrl, eventType, details, studentId }).catch(() => {});
        });
      } else {
        saveOfflineSnapshot({ submissionId: subId, image: dataUrl, eventType, details, studentId }).catch(() => {});
      }
    } catch (err) {
      console.warn("Evidence snapshot capture error:", err);
    }
  };

  const logProctoringEvent = async (subObj, type, details, startTime, endTime, durationSeconds, customTimestamp) => {
    try {
      if (isAutoSubmittedRef.current || submittingExam || flow === 'finished') {
        if (type !== 'TEST_SUBMITTED' && type !== 'TEST_AUTO_SUBMITTED') return;
      }
      const targetSub = subObj || submission;
      if (!targetSub) return;
      const subId = targetSub.id || targetSub._id;

      // Prevent duplicate TEST_STARTED from being pushed or dispatched from client
      if (type === 'TEST_STARTED' && proctoringEventsRef.current.some(e => e.type === 'TEST_STARTED')) {
        return;
      }

      // Always anchor to server-calibrated clock to eliminate client machine time drift
      const serverSyncedIso = new Date(Date.now() + (serverClockOffsetRef.current || 0)).toISOString();

      const evtObj = {
        type,
        details,
        timestamp: customTimestamp ? new Date(customTimestamp).toISOString() : serverSyncedIso,
        startTime: startTime ? new Date(startTime).toISOString() : null,
        endTime: endTime ? new Date(endTime).toISOString() : null,
        durationSeconds: durationSeconds ? Number(durationSeconds) : 0
      };

      if (!proctoringEventsRef.current) proctoringEventsRef.current = [];
      proctoringEventsRef.current.push(evtObj);

      if (isOnline) {
        fetch(`${API_BASE}/tests/proctoring/event/${subId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(evtObj)
        }).catch(() => {
          saveOfflineEvent({ submissionId: subId, ...evtObj }).catch(() => {});
        });
      } else {
        saveOfflineEvent({ submissionId: subId, ...evtObj }).catch(() => {});
      }
    } catch (e) {
      console.error("Failed to log proctoring event:", e);
    }
  };

  // Dispatch violation warning to candidate, take snapshot immediately on first call,
  // and continue taking snapshots for persistent warnings.
  const handleProctorViolation = (eventType, warningMessage, logDetails) => {
    const title = 'System Security Notice';
    let persistent = true;

    if (
      eventType === 'DEVTOOLS_OPENED' || 
      eventType === 'CLIPBOARD_ATTEMPT' || 
      eventType === 'RIGHT_CLICK_BLOCKED'
    ) {
      persistent = false; // Transient 6-second notice
    } else if (
      eventType === 'NETWORK_OFFLINE' || 
      eventType === 'EIRF_FLAG' || 
      eventType === 'MINOR_WARNINGS_EXCEEDED' ||
      eventType === 'FACE_MISSING' ||
      eventType === 'MULTI_FACE' ||
      eventType === 'LOOKING_AWAY' ||
      eventType === 'VOICE_DETECTED'
    ) {
      persistent = true;
    }

    // Do NOT trigger toast notifications for FULLSCREEN_EXIT and TAB_SWITCH
    // since there is already a dedicated modal dialog (ExamProctorOverlay) alerting the candidate.
    // Also do NOT trigger toast notifications or warning banners for FACE_MISMATCH to avoid candidate anxiety;
    // continue logging it silently to server proctoring telemetry for administrator inspection.
    const isModalOrSilentViolation = eventType === 'FULLSCREEN_EXIT' || eventType === 'TAB_SWITCH' || eventType === 'FACE_MISMATCH';
    if (!isModalOrSilentViolation) {
      const cooldownExpiry = toastDismissedCooldownRef.current[eventType] || 0;
      if (Date.now() >= cooldownExpiry) {
        addProctorToast(eventType, {
          id: eventType,
          title,
          message: warningMessage || '',
          persistent,
          duration: persistent ? 0 : 6000
        });

        setWebcamProctorWarning(warningMessage);
      }
    }
    const now = Date.now();
    const lastTime = lastSnapshotTimeRef.current[eventType] || 0;
    const isCriticalAction =
      eventType === 'DEVTOOLS_OPENED' ||
      eventType === 'FULLSCREEN_EXIT' ||
      eventType === 'TAB_SWITCH' ||
      eventType === 'CLIPBOARD_ATTEMPT' ||
      eventType === 'MINOR_WARNINGS_EXCEEDED';
    const cooldownMs = isCriticalAction ? 2000 : 20000;

    if (lastTime === 0 || (now - lastTime) >= cooldownMs) {
      lastSnapshotTimeRef.current[eventType] = now;
      logProctoringEvent(submission, eventType, logDetails);

      // Rate-limit non-critical minor snapshots globally (min 15s gap, max 25 per session) to prevent Cloudinary/OOM spikes
      const canCaptureSnapshot = isCriticalAction || (
        minorSnapshotCountRef.current < 25 &&
        (now - lastGlobalMinorSnapshotAtRef.current) >= 15000
      );
      if (canCaptureSnapshot) {
        if (!isCriticalAction) {
          lastGlobalMinorSnapshotAtRef.current = now;
          minorSnapshotCountRef.current += 1;
        }
        captureEvidenceSnapshot(eventType, logDetails);
      }
    }
  };

  // Reset violation tracking when resolved (do not clear snapshot cooldown on noisy ambient streams)
  const handleProctorResolved = (eventType) => {
    const isNoisyAmbient =
      eventType === 'VOICE_DETECTED' ||
      eventType === 'MULTI_FACE' ||
      eventType === 'FACE_MISSING' ||
      eventType === 'LOOKING_AWAY';
    if (!isNoisyAmbient) {
      lastSnapshotTimeRef.current[eventType] = 0;
    }
    // Clear snooze cooldown because condition is legitimately resolved; future violation should alert immediately
    if (toastDismissedCooldownRef.current[eventType]) {
      delete toastDismissedCooldownRef.current[eventType];
    }
    removeProctorToast(eventType, false);
  };

  // Handle major proctoring violations for Inspect / Developer Tools access
  const lastInspectWarningTimeRef = useRef(0);
  const handleInspectViolation = (vector = 'devtools', detail = '') => {
    if (flow !== 'active_exam') return;
    const now = Date.now();
    // 2-second debouncing to prevent multiple strikes for a single inspection action
    if (now - lastInspectWarningTimeRef.current < 2000) return;
    lastInspectWarningTimeRef.current = now;

    handleProctorViolation(
      'DEVTOOLS_OPENED',
      'Developer tools and inspection shortcuts are disabled by the system in active test environment.',
      `DevTools / Inspect element detected via ${vector}: ${detail}`
    );

    setProctoringWarnings(prev => ({
      ...prev,
      inspectAttempts: (prev.inspectAttempts || 0) + 1
    }));
  };

  // BICS BIOS Diagnostic Utility Event Handlers
  const handleBeforeInvigilatorAction = () => {
    isInvigilatorActionRef.current = true;
  };

  const handleBiosUnauthorizedAccess = (attempts = 1) => {
    incrementMinorWarning('PROCTOR_BIOS_UNAUTHORIZED_ACCESS');
    handleProctorViolation(
      'PROCTOR_BIOS_UNAUTHORIZED_ACCESS',
      'Unauthorized attempt to access system BIOS diagnostic terminal.',
      `Candidate triggered BIOS utility and failed security PIN challenge (${attempts} attempt(s)).`
    );
  };

  const handleBiosAuthorizedAccess = (expirySec = 180) => {
    isInvigilatorActionRef.current = true;
    if (biosAutoExpiryTimeoutRef.current) {
      clearTimeout(biosAutoExpiryTimeoutRef.current);
    }
    biosAutoExpiryTimeoutRef.current = setTimeout(() => {
      console.log(`[BICS BIOS] Authorized invigilator session expired (${expirySec}s). Restoring proctoring.`);
      handleCloseBios('auto_expiry');
    }, expirySec * 1000);

    syncProctoringLogs(
      proctoringWarnings,
      'INVIGILATOR_BIOS_ACCESS',
      `Authorized invigilator accessed BICS BIOS terminal diagnostics (${expirySec}s authorization). Zero candidate penalty.`
    );
  };

  const handleForceSyncAnswersFromBios = async () => {
    if (!test || !candidate || !submission) {
      return { success: false, error: 'No active submission found' };
    }
    const subId = submission._id || submission.id;
    const current = typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : (examAnswersRef.current || examAnswers);
    
    // 1. Always ensure local vault backup
    await saveOfflineDraft(`bics_draft_${test?.id || test?._id}_${candidate?.id || candidate?._id}_${subId}`, current);

    // 2. Dispatch to central server draft API
    try {
      const token = getActiveAuthToken();
      const examToken = getActiveExamToken();
      const res = await fetch(`${API_BASE}/tests/draft/${subId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
          ...(examToken ? { 'x-exam-token': examToken } : {})
        },
        body: JSON.stringify({
          answers: current,
          proctoringLog: {
            ...proctoringWarnings,
            flushedAt: new Date().toISOString(),
            flushSource: 'invigilator_bios'
          }
        })
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        return { success: true, answersCount: data.answersCount || (Array.isArray(current) ? current.filter(Boolean).length : 0) };
      } else {
        const errData = await res.json().catch(() => ({}));
        return { success: false, error: errData.error || `HTTP ${res.status}` };
      }
    } catch (netErr) {
      return { success: false, error: netErr.message || 'Network unreachable' };
    }
  };

  const handleCloseBios = async (reason = 'manual') => {
    if (biosAutoExpiryTimeoutRef.current) {
      clearTimeout(biosAutoExpiryTimeoutRef.current);
      biosAutoExpiryTimeoutRef.current = null;
    }
    isBiosOpenRef.current = false;
    setIsBiosOpen(false);

    // Set grace timestamp so exit transitions don't trigger false proctoring penalties
    lastBiosCloseTimeRef.current = Date.now();

    // Clear the invigilator shield once fullscreen is confirmed back, or after grace period
    if (getActiveFullscreenElement()) {
      isInvigilatorActionRef.current = false;
    } else {
      setTimeout(() => {
        isInvigilatorActionRef.current = false;
      }, 2500);
    }

    if (reason === 'auto_expiry') {
      syncProctoringLogs(
        proctoringWarnings,
        'INVIGILATOR_BIOS_AUTO_EXPIRED',
        'Authorized invigilator session expired after 180s. Return to fullscreen prompt displayed to candidate without penalty.'
      );
    }

    // Check if fullscreen is currently active
    const fsEl = getActiveFullscreenElement();
    if (!fsEl) {
      if (reason === 'auto_expiry') {
        // Zero penalty on auto-expiry: prompt candidate politely with user gesture permission
        setCustomModal({
          isOpen: true,
          title: 'Invigilator Session Expired',
          message: 'The invigilator diagnostic session has ended. Please click "Resume Fullscreen Exam" to continue your examination.',
          confirmText: 'Resume Fullscreen Exam',
          cancelText: '',
          isAlert: true,
          onConfirm: async () => {
            try {
              const el = document.documentElement;
              const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
              if (req) {
                await req.call(el);
                setIsFullscreen(true);
                setShowWarningModal(false);
              }
            } catch (fsErr) {
              console.warn('[Prompt Fullscreen] Error returning to fullscreen:', fsErr);
            }
          }
        });
        return;
      }

      // Manual close attempt with user gesture
      try {
        const el = document.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
        if (req) {
          await req.call(el);
          setIsFullscreen(true);
          setShowWarningModal(false);
        }
      } catch (err) {
        console.warn('[BIOS Exit] Auto-fullscreen attempt error:', err);
        // A failed fullscreen request is NEVER candidate misconduct or a direct strike.
        const currentFs = getActiveFullscreenElement();
        if (currentFs) {
          setIsFullscreen(true);
          setShowWarningModal(false);
        } else {
          // If fullscreen is not active, prompt candidate politely with user gesture permission without penalty
          setCustomModal({
            isOpen: true,
            title: 'Resume Fullscreen Exam',
            message: 'Invigilator diagnostic session has ended. Please click "Resume Fullscreen Exam" to return to full-screen examination mode.',
            confirmText: 'Resume Fullscreen Exam',
            cancelText: '',
            isAlert: true,
            onConfirm: async () => {
              try {
                const el = document.documentElement;
                const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
                if (req) {
                  await req.call(el);
                  setIsFullscreen(true);
                  setShowWarningModal(false);
                }
              } catch (fsErr) {
                console.warn('[Prompt Fullscreen] Error returning to fullscreen:', fsErr);
              }
            }
          });
        }
      }
    }
  };
  handleCloseBiosRef.current = handleCloseBios;

  // Global BICS BIOS Trigger (Available across all exam lifecycle states: Ctrl+Shift+Alt+B or 3x F2)
  // Stable ref-based handler registered once on mount so it always precedes blockKeydown in capture order
  useEffect(() => {
    const handleGlobalBiosKey = (e) => {
      // Ignore key repeat so holding keys does not toggle BIOS open and shut
      if (e.repeat) return;

      const isModifier = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();

      if (
        (isModifier && e.shiftKey && e.altKey && key === 'b') ||
        (key === 'f2' && e.ctrlKey && e.altKey)
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        if (isBiosOpenRef.current) {
          if (typeof handleCloseBiosRef.current === 'function') {
            handleCloseBiosRef.current();
          } else {
            isBiosOpenRef.current = false;
            setIsBiosOpen(false);
          }
        } else {
          if (typeof commitActiveDraftToAnswersRef.current === 'function') {
            commitActiveDraftToAnswersRef.current();
          }
          // Do NOT suppress guards prior to server PIN verification
          isInvigilatorActionRef.current = false;
          isBiosOpenRef.current = true;
          setIsBiosOpen(true);
        }
        return;
      }

      if (key === 'f2') {
        const now = Date.now();
        if (now - lastF2PressTimeRef.current < 1500) {
          f2PressCountRef.current += 1;
        } else {
          f2PressCountRef.current = 1;
        }
        lastF2PressTimeRef.current = now;
        if (f2PressCountRef.current >= 3) {
          f2PressCountRef.current = 0;
          e.preventDefault();
          e.stopPropagation();
          if (typeof e.stopImmediatePropagation === 'function') {
            e.stopImmediatePropagation();
          }
          if (isBiosOpenRef.current) {
            if (typeof handleCloseBiosRef.current === 'function') {
              handleCloseBiosRef.current();
            } else {
              isBiosOpenRef.current = false;
              setIsBiosOpen(false);
            }
          } else {
            if (typeof commitActiveDraftToAnswersRef.current === 'function') {
              commitActiveDraftToAnswersRef.current();
            }
            // Do NOT suppress guards prior to server PIN verification
            isInvigilatorActionRef.current = false;
            isBiosOpenRef.current = true;
            setIsBiosOpen(true);
          }
        }
      }
    };

    window.addEventListener('keydown', handleGlobalBiosKey, true);
    return () => window.removeEventListener('keydown', handleGlobalBiosKey, true);
  }, []);

  // ML webcam face proctoring loop
  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;
    
    let active = true;
    let frameId;
    
    const trackFace = async () => {
      if (!active) return;
      
      const video = examVideoRef.current;
      const model = blazefaceModelRef.current;
      
      if (video && model && video.readyState >= 2) {
        try {
          // Detect faces in the video frame
          const predictions = await model.estimateFaces(video, false);
          
          if (!active) return;
          
          if (predictions.length === 0) {
            // No face detected! (Continuous per-second warning count)
            faceMissingDurationRef.current += 1;
            multiFaceDurationRef.current = 0;
            incrementMinorWarning('FACE_MISSING');
            
            // Only trigger violation toast on state entry (duration === 3) or periodic cadence (every 10s)
            if (faceMissingDurationRef.current >= 3 && (faceMissingDurationRef.current === 3 || faceMissingDurationRef.current % 10 === 0)) {
              handleProctorViolation(
                'FACE_MISSING',
                'Your face is not clearly visible in the camera frame. Please position yourself facing the webcam.',
                'No face detected in webcam stream.'
              );
            }
          } else if (predictions.length > 1) {
            // Multiple faces detected!
            multiFaceDurationRef.current += 1;
            faceMissingDurationRef.current = 0;
            faceAwayDurationRef.current = 0;
            incrementMinorWarning('MULTI_FACE');
            
            // Multiple faces is a critical proctoring violation: dispatch on state entry or periodic interval
            if (multiFaceDurationRef.current === 1 || multiFaceDurationRef.current % 8 === 0) {
              handleProctorViolation(
                'MULTI_FACE',
                'More than one face was detected in the camera frame. Please ensure you are alone in the room.',
                'Multiple faces detected in webcam stream.'
              );
            }
          } else {
            multiFaceDurationRef.current = 0;
            faceMissingDurationRef.current = 0;
            // Exactly one face detected. Inspect landmarks!
            const prediction = predictions[0];
            const landmarks = prediction.landmarks; // [right_eye, left_eye, nose, mouth, right_ear, left_ear]
            
            if (landmarks && landmarks.length >= 3) {
              const rightEye = landmarks[0];
              const leftEye = landmarks[1];
              const nose = landmarks[2];
              
              const eyeCenterX = (rightEye[0] + leftEye[0]) / 2;
              const eyeDistance = Math.abs(rightEye[0] - leftEye[0]);
              
              if (eyeDistance > 0) {
                const offsetRatio = (nose[0] - eyeCenterX) / eyeDistance;
                
                // Widescreen monitor recalibration: 0.36 yaw ratio cutoff with >= 4.0s sustained dwell time
                const LOOKING_AWAY_YAW_RATIO = 0.36;
                const LOOKING_AWAY_SUSTAINED_FRAMES = 4;
                if (Math.abs(offsetRatio) > LOOKING_AWAY_YAW_RATIO) {
                  faceAwayDurationRef.current += 1;
                  incrementMinorWarning('LOOKING_AWAY');
                  
                  if (faceAwayDurationRef.current >= LOOKING_AWAY_SUSTAINED_FRAMES && (faceAwayDurationRef.current === LOOKING_AWAY_SUSTAINED_FRAMES || faceAwayDurationRef.current % 10 === 0)) {
                    handleProctorViolation(
                      'LOOKING_AWAY',
                      'Gaze deviation was detected. Please keep your attention focused forward on the test screen.',
                      'Candidate is turned away / looking away from screen.'
                    );
                  }
                } else {
                  // Face is facing forward and valid!
                  faceAwayDurationRef.current = 0;
                  handleProctorResolved('FACE_MISSING');
                  handleProctorResolved('MULTI_FACE');
                  handleProctorResolved('LOOKING_AWAY');
                  setWebcamProctorWarning(prev => {
                    if (prev.includes('face') || prev.includes('facing')) return '';
                    return prev;
                  });
                  decayMinorWarning();

                  // Periodic continuous identity verification (Phase 3.1: every 60s)
                  const nowTs = Date.now();
                  if (nowTs - lastContinuityCheckTimeRef.current >= 60000 && submission) {
                    lastContinuityCheckTimeRef.current = nowTs;
                    try {
                      const subId = submission.id || submission._id;
                      const checkCanvas = document.createElement('canvas');
                      checkCanvas.width = 160;
                      checkCanvas.height = 120;
                      const cCtx = checkCanvas.getContext('2d');
                      // Mirror frame horizontally to align with mirrored baselinePhoto orientation
                      cCtx.translate(checkCanvas.width, 0);
                      cCtx.scale(-1, 1);
                      cCtx.drawImage(video, 0, 0, checkCanvas.width, checkCanvas.height);
                      const cropData = checkCanvas.toDataURL('image/jpeg', 0.75);

                      const activeToken = getActiveAuthToken();
                      const examToken = getActiveExamToken();
                      const cHeaders = { 'Content-Type': 'application/json' };
                      if (activeToken) cHeaders['Authorization'] = `Bearer ${activeToken}`;
                      if (examToken) cHeaders['x-exam-token'] = examToken;

                      fetch(`${API_BASE}/tests/biometrics/continuity/${subId}`, {
                        method: 'POST',
                        headers: cHeaders,
                        body: JSON.stringify({ liveFrame: cropData })
                      }).then(r => r.json()).then(cData => {
                        if (cData && cData.mismatch) {
                          handleProctorViolation(
                            'FACE_MISMATCH',
                            'Facial identity check detected possible deviation from your baseline portrait.',
                            `Continuous identity mismatch (Similarity: ${Math.round((cData.similarityScore || 0) * 100)}%).`
                          );
                        }
                      }).catch(() => {});
                    } catch (_) {}
                  }
                }
              } else {
                faceAwayDurationRef.current = 0;
                handleProctorResolved('FACE_MISSING');
                handleProctorResolved('MULTI_FACE');
                handleProctorResolved('LOOKING_AWAY');
                setWebcamProctorWarning(prev => {
                  if (prev.includes('face') || prev.includes('facing')) return '';
                  return prev;
                });
              }
            } else {
              faceAwayDurationRef.current = 0;
              handleProctorResolved('FACE_MISSING');
              handleProctorResolved('MULTI_FACE');
              handleProctorResolved('LOOKING_AWAY');
              setWebcamProctorWarning(prev => {
                if (prev.includes('face') || prev.includes('facing')) return '';
                return prev;
              });
            }
          }
        } catch (e) {
          console.warn("[PROCTOR_ML_LOOP_ERROR]: Face prediction loop caught exception:", e.message);
        }
      }

      // Continuous monitor for fullscreen exits and tab switches: ensure modal warning overlay is active without spamming log events
      if (!getActiveFullscreenElement() && fsExitStartTimeRef.current) {
        setShowWarningModal(true);
      }

      if (tabExitStartTimeRef.current) {
        if ((typeof document.hasFocus === 'function' && document.hasFocus()) || isPreviewIframeFocused()) {
          tabExitStartTimeRef.current = null;
        } else {
          setShowWarningModal(true);
        }
      }
      
      if (active) {
        frameId = setTimeout(trackFace, 1000); // 1 FPS check instead of 10 FPS to eliminate GPU & main-thread freezing
      }
    };
    
    // Start loop after a short delay (1.5s) to allow Monaco and UI to finish painting
    const initDelay = setTimeout(trackFace, 1500);
    
    return () => {
      active = false;
      clearTimeout(initDelay);
      clearTimeout(frameId);
    };
  }, [flow, submission, isOnline]);

  // Web Audio API ambient voice proctoring loop during active exam
  useEffect(() => {
    if (flow !== 'active_exam' || !submission || !webcamStream) return;
    if (typeof webcamStream.getAudioTracks === 'function' && webcamStream.getAudioTracks().length === 0) return;

    let active = true;
    let audioCtx = null;
    let intervalId = null;
    let sustainedVoiceCount = 0;
    let resumeAudio = null;

    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioCtx = new AudioContextClass();
        if (audioCtx.state === 'suspended') {
          audioCtx.resume().catch(() => {});
        }

        resumeAudio = () => {
          if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }
        };
        window.addEventListener('click', resumeAudio);
        window.addEventListener('keydown', resumeAudio);

        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.3;

        // Vocal Bandpass Filtering (300 Hz - 3000 Hz human speech formant isolation - Item 3.3)
        const highpass = audioCtx.createBiquadFilter();
        highpass.type = 'highpass';
        highpass.frequency.setValueAtTime(300, audioCtx.currentTime);

        const lowpass = audioCtx.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(3000, audioCtx.currentTime);

        const source = audioCtx.createMediaStreamSource(webcamStream);
        source.connect(highpass);
        highpass.connect(lowpass);
        lowpass.connect(analyser);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const timeData = new Uint8Array(analyser.fftSize);

        // Safe floor baseline: clamp between 20 and 32 dB
        const safeFloor = Math.min(32, Math.max(20, ambientNoiseFloorDb || 26));

        intervalId = setInterval(() => {
          if (!active) return;

          // Proactive keep-alive: if browser suspended AudioContext due to modal focus shift, auto-resume immediately
          if (audioCtx && audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
          }

          // 1. Time-domain RMS & Peak Amplitude for Crest Factor Impulse Rejection (Item 3.3)
          analyser.getByteTimeDomainData(timeData);
          let sumSquares = 0;
          let peakAmplitude = 0;
          for (let i = 0; i < timeData.length; i++) {
            const norm = Math.abs((timeData[i] - 128) / 128);
            if (norm > peakAmplitude) peakAmplitude = norm;
            sumSquares += norm * norm;
          }
          const rms = Math.sqrt(sumSquares / timeData.length);

          // Crest Factor = Peak / RMS
          // Mechanical keyboard typing & mouse/trackpad clicks create brief sharp impulse spikes (Crest Factor >= 4.5)
          // Voiced human speech exhibits continuous harmonic formants with moderate Crest Factor (2.2 - 3.8)
          const crestFactor = rms > 0.005 ? (peakAmplitude / rms) : 0;
          const isMechanicalImpulse = crestFactor >= 4.5;

          // 2. Speech frequency band energy (bins 3 [~280 Hz] to 32 [~3000 Hz])
          analyser.getByteFrequencyData(freqData);
          let speechSum = 0;
          let speechBinCount = Math.min(32, freqData.length);
          let peakSpeechEnergy = 0;
          for (let i = 3; i < speechBinCount; i++) {
            speechSum += freqData[i];
            if (freqData[i] > peakSpeechEnergy) peakSpeechEnergy = freqData[i];
          }
          const speechAvg = speechSum / Math.max(1, speechBinCount - 3);

          // 3. Calibrated decibel metric (22 dB to 100 dB)
          const currentDb = Math.min(100, Math.round(
            22 + Math.min(78, (rms * 160) + (speechAvg / 255) * 35)
          ));

          // 4. Voice vs Impulse Rejection (Requires continuous non-impulsive human speech)
          const isShouting = !isMechanicalImpulse && (currentDb >= 62 || (rms >= 0.18 && speechAvg >= 70));
          const isVoicedSpeech = !isMechanicalImpulse && (currentDb >= Math.max(48, safeFloor + 16) || (rms >= 0.08 && speechAvg >= 45));

          if (isShouting || isVoicedSpeech) {
            sustainedVoiceCount += isShouting ? 2 : 1;
            // Sustained speech requirement: require >= 1.0s continuous vocal speech (10 intervals of 100ms)
            if (sustainedVoiceCount >= 10) {
              voiceWarningExpiryRef.current = Date.now() + 5000; // Keep visible for at least 5 seconds
              // Increment minor warning counter and alert toast on initial 1s threshold or periodic 1s intervals
              if (sustainedVoiceCount % 10 === 0) {
                incrementMinorWarning('VOICE_DETECTED');
                handleProctorViolation(
                  'VOICE_DETECTED',
                  'Background audio or voice activity was detected by the proctoring system. Please maintain silence.',
                  `High voice detected (${currentDb} dB, RMS: ${rms.toFixed(2)}, Crest Factor: ${crestFactor.toFixed(2)}).`
                );
              }
            }
          } else {
            sustainedVoiceCount = Math.max(0, sustainedVoiceCount - 1);
            if (sustainedVoiceCount === 0 && Date.now() > voiceWarningExpiryRef.current) {
              handleProctorResolved('VOICE_DETECTED');
              setWebcamProctorWarning(prev => (prev.includes('voice') || prev.includes('audio') || prev.includes('High voice') ? '' : prev));
              decayMinorWarning();
            }
          }
        }, 100);
      }
    } catch (e) {
      console.warn("Active exam audio proctoring init error:", e);
    }

    return () => {
      active = false;
      if (resumeAudio) {
        window.removeEventListener('click', resumeAudio);
        window.removeEventListener('keydown', resumeAudio);
      }
      if (intervalId) clearInterval(intervalId);
      if (audioCtx && audioCtx.state !== 'closed') {
        audioCtx.close().catch(() => {});
      }
    };
  }, [flow, submission, webcamStream, ambientNoiseFloorDb]);

  // Strict Copy-Paste & Right-Click Lockdown during Active Examination (Item B6)
  const clipboardWarningExpiryRef = useRef(0);
  const handleClipboardAttempt = (action = 'clipboard_action') => {
    const act = String(action || 'copy').toLowerCase();
    let warningMsg = 'The copy action is blocked by the system in active test environment.';
    if (act.includes('paste')) {
      warningMsg = 'The paste action is blocked by the system in active test environment.';
    } else if (act.includes('cut')) {
      warningMsg = 'The cut action is blocked by the system in active test environment.';
    } else if (act.includes('drag') || act.includes('drop')) {
      warningMsg = 'Drag and drop operations are blocked by the system in active test environment.';
    }
    clipboardWarningExpiryRef.current = Date.now() + 6000;
    handleProctorViolation(
      'CLIPBOARD_ATTEMPT',
      warningMsg,
      `Candidate attempted unauthorized clipboard operation (${act}) in active exam workspace.`
    );
  };

  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;

    const blockEvent = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      handleClipboardAttempt(e.type);
      return false;
    };

    const blockDragDrop = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      if (e.type === 'drop') {
        handleClipboardAttempt('drag_drop');
      }
      return false;
    };

    const blockKeydown = (e) => {
      const isModifier = e.ctrlKey || e.metaKey;
      const key = (e.key || '').toLowerCase();
      const isInsert = e.key === 'Insert';

      // BICS BIOS Diagnostic Utility Trigger: Handled globally by handleGlobalBiosKey, allow through untouched
      if (
        (isModifier && e.shiftKey && e.altKey && key === 'b') ||
        (key === 'f2' && e.ctrlKey && e.altKey) ||
        key === 'f2'
      ) {
        return;
      }

      // Block Inspect / Developer Tools / View Source shortcuts
      if (
        key === 'f12' || e.keyCode === 123 ||
        (isModifier && e.shiftKey && (key === 'i' || key === 'j' || key === 'c' || key === 'k')) ||
        (isModifier && key === 'u') ||
        (isModifier && e.altKey && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        handleInspectViolation('KEYBOARD_SHORTCUT', e.key || 'DevTools shortcut');
        return false;
      }

      if (
        (isModifier && (key === 'c' || key === 'v' || key === 'x' || isInsert)) ||
        (e.shiftKey && isInsert)
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof e.stopImmediatePropagation === 'function') {
          e.stopImmediatePropagation();
        }
        const action = (key === 'v' || (e.shiftKey && isInsert)) ? 'paste' : (key === 'x' ? 'cut' : 'copy');
        handleClipboardAttempt(action);
        return false;
      }
    };

    const blockContextMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (typeof e.stopImmediatePropagation === 'function') {
        e.stopImmediatePropagation();
      }
      // Requirement 2: Simply block right click and treat as minor warning (do NOT increment major inspectAttempts)
      incrementMinorWarning('RIGHT_CLICK_BLOCKED');
      handleProctorViolation(
        'RIGHT_CLICK_BLOCKED',
        'The right-click menu is blocked by the system in active test environment.',
        'Right-click context menu attempt blocked in active exam workspace.'
      );
      return false;
    };

    window.addEventListener('copy', blockEvent, true);
    window.addEventListener('cut', blockEvent, true);
    window.addEventListener('paste', blockEvent, true);
    window.addEventListener('dragover', blockDragDrop, true);
    window.addEventListener('dragenter', blockDragDrop, true);
    window.addEventListener('drop', blockDragDrop, true);
    window.addEventListener('keydown', blockKeydown, true);
    window.addEventListener('contextmenu', blockContextMenu, true);

    document.addEventListener('copy', blockEvent, true);
    document.addEventListener('cut', blockEvent, true);
    document.addEventListener('paste', blockEvent, true);
    document.addEventListener('dragover', blockDragDrop, true);
    document.addEventListener('dragenter', blockDragDrop, true);
    document.addEventListener('drop', blockDragDrop, true);
    document.addEventListener('contextmenu', blockContextMenu, true);

    const dismissInterval = setInterval(() => {
      if (clipboardWarningExpiryRef.current && Date.now() > clipboardWarningExpiryRef.current) {
        clipboardWarningExpiryRef.current = 0;
        handleProctorResolved('CLIPBOARD_ATTEMPT');
        setWebcamProctorWarning(prev => (prev.includes('CLIPBOARD LOCKDOWN') ? '' : prev));
      }
    }, 1000);

    return () => {
      window.removeEventListener('copy', blockEvent, true);
      window.removeEventListener('cut', blockEvent, true);
      window.removeEventListener('paste', blockEvent, true);
      window.removeEventListener('dragover', blockDragDrop, true);
      window.removeEventListener('dragenter', blockDragDrop, true);
      window.removeEventListener('drop', blockDragDrop, true);
      window.removeEventListener('keydown', blockKeydown, true);
      window.removeEventListener('contextmenu', blockContextMenu, true);

      document.removeEventListener('copy', blockEvent, true);
      document.removeEventListener('cut', blockEvent, true);
      document.removeEventListener('paste', blockEvent, true);
      document.removeEventListener('dragover', blockDragDrop, true);
      document.removeEventListener('dragenter', blockDragDrop, true);
      document.removeEventListener('drop', blockDragDrop, true);
      document.removeEventListener('contextmenu', blockContextMenu, true);
      clearInterval(dismissInterval);
    };
  }, [flow, submission]);

  // WebRTC Live stream proctoring signal responder (for Admin Live Monitor)
  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;

    let active = true;
    let pc = null;
    const subId = submission.id || submission._id;
    let processedEventIds = new Set();
    let pendingIceCandidates = [];

    const checkAdminSignals = async () => {
      try {
        const res = await fetch(`${API_BASE}/tests/proctoring/signal/${subId}?sender=admin`);
        if (res.ok && active) {
          const data = await res.json();
          const signals = data.signals || [];
          for (let sig of signals) {
            const sigId = sig.id || sig._id || sig.timestamp || sig.data;
            if (processedEventIds.has(sigId)) continue;
            processedEventIds.add(sigId);

            if (sig.type === 'sdp') {
              console.log("WebRTC: Received Admin Connection request.");
              const offer = JSON.parse(sig.data);

              if (pc) {
                pc.close();
              }

              pc = new RTCPeerConnection({
                iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
              });

              if (webcamStream) {
                webcamStream.getTracks().forEach(track => {
                  pc.addTrack(track, webcamStream);
                });
              }

              // Send candidate generated local ICE candidates
              pc.onicecandidate = (event) => {
                if (event.candidate) {
                  fetch(`${API_BASE}/tests/proctoring/signal/${subId}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ sender: 'candidate', type: 'ice', data: JSON.stringify(event.candidate) })
                  }).catch(err => console.error(err));
                }
              };

              await pc.setRemoteDescription(new RTCSessionDescription(offer));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);

              // Post SDP answer back
              await fetch(`${API_BASE}/tests/proctoring/signal/${subId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ sender: 'candidate', type: 'sdp', data: JSON.stringify(answer) })
              });

              // Process any pending ICE candidates received before remote description was set
              for (let cand of pendingIceCandidates) {
                try {
                  await pc.addIceCandidate(new RTCIceCandidate(cand));
                } catch (e) {
                  console.warn("WebRTC: Error adding queued ICE candidate:", e);
                }
              }
              pendingIceCandidates = [];
            } else if (sig.type === 'ice') {
              // Add Admin ICE candidate
              const candidate = JSON.parse(sig.data);
              if (pc && pc.remoteDescription && pc.remoteDescription.type) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate));
              } else {
                pendingIceCandidates.push(candidate);
              }
            }
          }
        }
      } catch (err) {
        console.error("WebRTC responder error:", err);
      }
    };

    const interval = setInterval(checkAdminSignals, 3000);

    return () => {
      active = false;
      clearInterval(interval);
      if (pc) {
        pc.close();
      }
    };
  }, [flow, submission, webcamStream]);

  // Poll candidate submission status for admin warning and disqualification events
  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;

    let active = true;
    const subId = submission.id || submission._id;
    if (!checkedEventIdsRef.current) checkedEventIdsRef.current = new Set();
    const checkedEventIds = checkedEventIdsRef.current;

    const checkAdminMessages = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/tests/submitted?id=${candidate?.id || candidate?._id}`);
        if (res.ok && active) {
          const subs = await res.json();
          const match = subs.find(s => (s.submission?.id || s.submission?._id) === subId);
          if (match && match.submission) {
            const pLog = match.submission.proctoringLog || {};
            const events = pLog.events || [];
            
            const hasDisqualified = events.some(e => e.type === 'DISQUALIFIED');
            if (hasDisqualified) {
              clearInterval(checkAdminMessages);
              triggerCustomAlert("Malpractice Terminated", "This exam attempt has been terminated remotely by the Administrator due to proctoring/malpractice violations.");
              setFlow('finished');
              if (document.fullscreenElement) {
                document.exitFullscreen().catch(err => console.warn(err));
              }
              return;
            }

            events.forEach(e => {
              const eventId = e._id || e.timestamp;
              if (e.type === 'ADMIN_WARNING' && !checkedEventIds.has(eventId)) {
                checkedEventIds.add(eventId);
                triggerCustomAlert("ADMINISTRATOR WARNING", `Message from Proctor: "${e.details}"`);
              }
            });
          }
        }
      } catch (e) {
        console.error("Warning checker error:", e);
      }
    }, 4000);

    return () => {
      active = false;
      clearInterval(checkAdminMessages);
    };
  }, [flow, submission, candidate]);

  // Auto-commit previous question draft buffers and sync current question values into draft buffers (Item 3)
  useEffect(() => {
    if (!test || !test.questions) return;

    const prevIndex = prevSelectedQuestionIndexRef.current;
    let currentAnswers = examAnswersRef.current;
    let committedPrevAnswers = null;

    // If switching away from a valid previous question index whose drafts match prevIndex, auto-commit them
    if (
      prevIndex !== undefined &&
      prevIndex !== null &&
      prevIndex !== selectedQuestionIndex &&
      draftQIdxRef.current === prevIndex &&
      test.questions[prevIndex]
    ) {
      const updated = [...currentAnswers];
      if (updated[prevIndex]) {
        const prevQuest = test.questions[prevIndex];
        if (prevQuest.type === 'web') {
          const starterHtml = prevQuest.initialHtml || prevQuest.initialCode?.html || '';
          const starterCss = prevQuest.initialCss || prevQuest.initialCode?.css || '';
          const starterJs = prevQuest.initialJs || prevQuest.initialCode?.js || '';

          const rawHtml = draftHtmlRef.current;
          const rawCss = draftCssRef.current;
          const rawJs = draftJsRef.current;

          const finalHtml = (rawHtml !== undefined && rawHtml !== null && rawHtml !== '')
            ? rawHtml
            : (updated[prevIndex]?.submittedHtml || starterHtml);
          const finalCss = (rawCss !== undefined && rawCss !== null && rawCss !== '')
            ? rawCss
            : (updated[prevIndex]?.submittedCss || starterCss);
          const finalJs = (rawJs !== undefined && rawJs !== null && rawJs !== '')
            ? rawJs
            : (updated[prevIndex]?.submittedJs || starterJs);

          updated[prevIndex] = {
            ...updated[prevIndex],
            submittedHtml: finalHtml,
            submittedCss: finalCss,
            submittedJs: finalJs
          };
        } else if (prevQuest.type === 'coding') {
          updated[prevIndex] = {
            ...updated[prevIndex],
            submittedCode: draftCodeRef.current,
            selectedLanguage: draftLanguageRef.current
          };
        } else {
          const isPrevMulti = Boolean(prevQuest.type === 'mcc' || prevQuest.isMultiChoice === true || (Array.isArray(prevQuest.correctOptionIndices) && prevQuest.correctOptionIndices.length > 1));
          const prevDraftVal = draftMCQRef.current;
          const prevSelIdx = isPrevMulti
            ? (Array.isArray(prevDraftVal) && prevDraftVal.length > 0 ? prevDraftVal[0] : (typeof prevDraftVal === 'number' ? prevDraftVal : null))
            : (typeof prevDraftVal === 'number' ? prevDraftVal : (Array.isArray(prevDraftVal) && prevDraftVal.length > 0 ? prevDraftVal[0] : null));
          const prevMultiIdx = isPrevMulti
            ? (Array.isArray(prevDraftVal) ? prevDraftVal : (prevDraftVal !== null && prevDraftVal !== undefined ? [Number(prevDraftVal)] : []))
            : (prevSelIdx !== null && prevSelIdx !== undefined ? [Number(prevSelIdx)] : []);

          updated[prevIndex] = {
            ...updated[prevIndex],
            selectedOptionIndex: prevSelIdx,
            selectedOptionIndices: prevMultiIdx
          };
        }
        currentAnswers = updated;
        committedPrevAnswers = updated;
        examAnswersRef.current = updated;
        setExamAnswers(updated);

        // Immediate background cache update in localStorage & IndexedDB
        const subId = submission?.id || submission?._id || 'new_attempt';
        const storageKey = `bics_draft_${test.id}_${candidate?.id}_${subId}`;
        safePersistDraft(storageKey, updated);
      }
    }

    // Now update prevIndex to current selectedQuestionIndex
    prevSelectedQuestionIndexRef.current = selectedQuestionIndex;

    // Load active question drafts synchronously into refs & state before any draft sync runs
    if (test.questions[selectedQuestionIndex]) {
      const activeAns = currentAnswers[selectedQuestionIndex];
      const activeQuest = test.questions[selectedQuestionIndex];
      const isMulti = Boolean(activeQuest.type === 'mcc' || activeQuest.isMultiChoice === true || (Array.isArray(activeQuest.correctOptionIndices) && activeQuest.correctOptionIndices.length > 1));
      if (isMulti) {
        setDraftMCQSafely(Array.isArray(activeAns?.selectedOptionIndices) ? activeAns.selectedOptionIndices : (activeAns?.selectedOptionIndex !== undefined && activeAns?.selectedOptionIndex !== null ? [activeAns.selectedOptionIndex] : []));
      } else {
        const singleVal = activeAns?.selectedOptionIndex !== undefined && activeAns?.selectedOptionIndex !== null
          ? activeAns.selectedOptionIndex
          : (Array.isArray(activeAns?.selectedOptionIndices) && activeAns.selectedOptionIndices.length > 0 ? activeAns.selectedOptionIndices[0] : null);
        setDraftMCQSafely(singleVal);
      }
      setDraftCodeSafely(activeAns?.submittedCode ?? (activeQuest.initialTemplate || DEFAULT_TEMPLATES.cpp));
      setDraftLanguageSafely(activeAns?.selectedLanguage ?? 'cpp');
      const starterHtml = activeQuest.initialHtml || activeQuest.initialCode?.html || '';
      const starterCss = activeQuest.initialCss || activeQuest.initialCode?.css || '';
      const starterJs = activeQuest.initialJs || activeQuest.initialCode?.js || '';

      const resolvedHtml = (activeAns?.submittedHtml !== undefined && activeAns?.submittedHtml !== null && activeAns?.submittedHtml !== '')
        ? activeAns.submittedHtml
        : starterHtml;
      const resolvedCss = (activeAns?.submittedCss !== undefined && activeAns?.submittedCss !== null && activeAns?.submittedCss !== '')
        ? activeAns.submittedCss
        : starterCss;
      const resolvedJs = (activeAns?.submittedJs !== undefined && activeAns?.submittedJs !== null && activeAns?.submittedJs !== '')
        ? activeAns.submittedJs
        : starterJs;

      setDraftHtmlSafely(resolvedHtml);
      setDraftCssSafely(resolvedCss);
      setDraftJsSafely(resolvedJs);
      setDraftQIdxSafely(selectedQuestionIndex);
      setWebActiveTab('html');
      setWebConsoleLogs([]);

      // Restore latest C++ / coding evaluation state if previously submitted:
      if (activeAns?.rawResults && activeAns.rawResults.length > 0) {
        setRunResults(activeAns.rawResults);
        setCompileError(null);
        setConsoleTab(activeAns.consoleTab || 'result');
      } else if (activeAns?.testCaseResults && activeAns.testCaseResults.length > 0) {
        setRunResults(activeAns.testCaseResults);
        setCompileError(activeAns.compileError || null);
        setConsoleTab(activeAns.consoleTab || 'result');
      } else if (activeAns?.compileError) {
        setRunResults(null);
        setCompileError(activeAns.compileError);
        setConsoleTab('result');
      } else {
        setRunResults(null);
        setCompileError(null);
        setConsoleTab('testcase');
      }
    }

    if (committedPrevAnswers) {
      // Auto-save to server draft only after active drafts reflect selectedQuestionIndex
      saveServerDraft(committedPrevAnswers);
    }
  }, [selectedQuestionIndex, test]);

  // Listen for iframe log and error events from HTML/CSS/JS preview
  useEffect(() => {
    const handleMessage = (e) => {
      if (e.data && e.data.type === 'IFRAME_CONSOLE_LOG') {
        setWebConsoleLogs(prev => [...prev, { level: e.data.level, text: e.data.text }]);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // Safe persistent draft helper: caches to localStorage with fallback to IndexedDB on quota limits
  const safePersistDraft = (storageKey, data) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch (e) {
      console.warn("[Draft Persistence] LocalStorage quota exceeded, fallback to IndexedDB:", e);
    }
    saveOfflineDraft(storageKey, data).catch(() => {});
  };

  // Helper to format option letters (handles single letter 'A' or multiple '[A, C]')
  const formatOptionLabel = (val, isMulti) => {
    if (isMulti) {
      if (!Array.isArray(val) || val.length === 0) return 'None';
      return val.map(idx => String.fromCharCode(65 + Number(idx))).join(', ');
    }
    if (val === null || val === undefined) return 'None';
    return String.fromCharCode(65 + Number(val));
  };

  // Centralized telemetry recorder for objective questions (MCQ / SCC / MCC)
  const recordOptionMarked = (qIndex, newSelection, isExplicitReset = false) => {
    if (!test?.questions || !test.questions[qIndex]) return;
    const qObj = test.questions[qIndex];
    const qNum = qIndex + 1;
    const qId = String(qObj.id || qObj._id || `q_${qNum}`);
    const isMulti = Boolean(qObj.type === 'mcc' || qObj.isMultiChoice === true || (Array.isArray(qObj.correctOptionIndices) && qObj.correctOptionIndices.length > 1));

    const serialized = JSON.stringify(newSelection);
    if (!isExplicitReset && lastLoggedOptionRef.current[qId] === serialized) {
      return; // Already logged this exact option state for this question
    }
    lastLoggedOptionRef.current[qId] = serialized;

    const isCleared = isExplicitReset || (isMulti 
      ? (!Array.isArray(newSelection) || newSelection.length === 0)
      : (newSelection === null || newSelection === undefined));

    const label = formatOptionLabel(newSelection, isMulti);
    const details = isCleared 
      ? `Cleared answer selection for Q${qNum}.` 
      : (isMulti 
          ? `Marked options [${label}] for Q${qNum}.` 
          : `Marked option ${label} for Q${qNum}.`);

    logProctoringEvent(submission, isCleared ? 'OPTION_CLEARED' : 'OPTION_MARKED', details);
  };

  // Wrapper for draft MCQ state changes that records telemetry immediately on user action
  const handleDraftMCQChange = (newVal) => {
    setDraftQIdxSafely(selectedQuestionIndex);
    setDraftMCQSafely(newVal);
    recordOptionMarked(selectedQuestionIndex, newVal);
  };

  // Handler for explicit starter code reset action
  const handleCodeReset = (qIndex, qType) => {
    const qNum = qIndex + 1;
    if (qType === 'coding') {
      const langName = (draftLanguageRef.current || draftLanguage || 'cpp').toUpperCase() === 'CPP' ? 'C++' : (draftLanguageRef.current || draftLanguage || 'C++');
      logProctoringEvent(submission, 'CODE_RESET', `Reset ${langName} code for Q${qNum} to starter template.`);
    } else if (qType === 'web') {
      logProctoringEvent(submission, 'WEB_RESET', `Reset Web Dev files for Q${qNum} to initial starter templates.`);
    }
  };

  // Synchronously commit active draft buffers into examAnswersRef.current and return latest answers
  const commitActiveDraftToAnswers = () => {
    const currentList = Array.isArray(examAnswersRef.current) ? [...examAnswersRef.current] : [...examAnswers];
    if (test?.questions && test.questions[selectedQuestionIndex] && draftQIdxRef.current === selectedQuestionIndex) {
      const activeQ = test.questions[selectedQuestionIndex];
      const qNum = selectedQuestionIndex + 1;
      const qId = String(activeQ.id || activeQ._id || `q_${qNum}`);
      const existing = currentList[selectedQuestionIndex] || { questionId: activeQ.id, type: activeQ.type };
      const curMCQ = draftMCQRef.current;
      const curCode = draftCodeRef.current;
      const curLang = draftLanguageRef.current;
      const curHtml = draftHtmlRef.current;
      const curCss = draftCssRef.current;
      const curJs = draftJsRef.current;

      if (activeQ.type === 'web') {
        currentList[selectedQuestionIndex] = {
          ...existing,
          submittedHtml: curHtml !== undefined ? curHtml : existing.submittedHtml,
          submittedCss: curCss !== undefined ? curCss : existing.submittedCss,
          submittedJs: curJs !== undefined ? curJs : existing.submittedJs
        };
      } else if (activeQ.type === 'coding') {
        currentList[selectedQuestionIndex] = {
          ...existing,
          submittedCode: curCode !== undefined ? curCode : existing.submittedCode,
          selectedLanguage: curLang || existing.selectedLanguage || 'cpp'
        };
      } else {
        const isMulti = Boolean(activeQ.type === 'mcc' || activeQ.isMultiChoice === true || (Array.isArray(activeQ.correctOptionIndices) && activeQ.correctOptionIndices.length > 1));
        const selOptIndex = isMulti
          ? (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : (typeof curMCQ === 'number' ? curMCQ : null))
          : (typeof curMCQ === 'number' ? curMCQ : (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : null));
        const multiIndices = isMulti
          ? (Array.isArray(curMCQ) ? curMCQ : (curMCQ !== null && curMCQ !== undefined ? [Number(curMCQ)] : []))
          : (selOptIndex !== null && selOptIndex !== undefined ? [Number(selOptIndex)] : []);
        currentList[selectedQuestionIndex] = {
          ...existing,
          selectedOptionIndex: selOptIndex,
          selectedOptionIndices: multiIndices
        };
      }
      examAnswersRef.current = currentList;
      setExamAnswers(currentList);

      // Telemetry sync on question switch:
      if (activeQ.type === 'mcq' || activeQ.type === 'scc' || activeQ.type === 'mcc') {
        recordOptionMarked(selectedQuestionIndex, curMCQ);
      } else if (activeQ.type === 'coding') {
        if (curCode && (curCode || '').trim().length > 0 && lastLoggedCodeRef.current[qId] !== curCode) {
          lastLoggedCodeRef.current[qId] = curCode;
          const lines = (curCode || '').split('\n').length;
          const chars = (curCode || '').length;
          const langName = (curLang || 'cpp').toUpperCase() === 'CPP' ? 'C++' : (curLang || 'C++');
          logProctoringEvent(submission, 'CODE_SAVED', `Saved ${langName} code for Q${qNum} (${lines} lines, ${chars} chars).`);
        }
      } else if (activeQ.type === 'web') {
        const combinedWeb = `${curHtml || ''}__${curCss || ''}__${curJs || ''}`;
        const hasContent = (curHtml || '').trim().length > 0 || (curCss || '').trim().length > 0 || (curJs || '').trim().length > 0;
        if (hasContent && lastLoggedWebRef.current[qId] !== combinedWeb) {
          lastLoggedWebRef.current[qId] = combinedWeb;
          const hLen = (curHtml || '').length;
          const cLen = (curCss || '').length;
          const jLen = (curJs || '').length;
          logProctoringEvent(submission, 'WEB_SAVED', `Saved Web Dev solution for Q${qNum} (HTML: ${hLen} chars, CSS: ${cLen} chars, JS: ${jLen} chars).`);
        }
      }
    }
    return currentList;
  };
  commitActiveDraftToAnswersRef.current = commitActiveDraftToAnswers;

  // Sync draft buffers into global answers list
  const handleSaveAndNext = () => {
    const activeQuestion = test?.questions?.[selectedQuestionIndex];
    const updated = [...(examAnswersRef.current || examAnswers)];
    const existing = updated[selectedQuestionIndex] || { questionId: activeQuestion?.id, type: activeQuestion?.type };
    const draftMatchesActive = draftQIdxRef.current === selectedQuestionIndex;
    const curMCQ = draftMatchesActive ? draftMCQRef.current : (existing.selectedOptionIndices?.length ? existing.selectedOptionIndices : existing.selectedOptionIndex);
    const curCode = draftMatchesActive ? draftCodeRef.current : (existing.submittedCode ?? (activeQuestion?.initialTemplate || DEFAULT_TEMPLATES.cpp));
    const curLang = draftMatchesActive ? draftLanguageRef.current : (existing.selectedLanguage || 'cpp');
    const starterHtml = activeQuestion?.initialHtml || activeQuestion?.initialCode?.html || '';
    const starterCss = activeQuestion?.initialCss || activeQuestion?.initialCode?.css || '';
    const starterJs = activeQuestion?.initialJs || activeQuestion?.initialCode?.js || '';

    const curHtml = draftMatchesActive
      ? ((draftHtmlRef.current !== undefined && draftHtmlRef.current !== null && draftHtmlRef.current !== '') ? draftHtmlRef.current : (existing.submittedHtml || starterHtml))
      : (existing.submittedHtml || starterHtml);
    const curCss = draftMatchesActive
      ? ((draftCssRef.current !== undefined && draftCssRef.current !== null && draftCssRef.current !== '') ? draftCssRef.current : (existing.submittedCss || starterCss))
      : (existing.submittedCss || starterCss);
    const curJs = draftMatchesActive
      ? ((draftJsRef.current !== undefined && draftJsRef.current !== null && draftJsRef.current !== '') ? draftJsRef.current : (existing.submittedJs || starterJs))
      : (existing.submittedJs || starterJs);

    const hasAnswered = isQuestionAnswered(
      activeQuestion,
      existing,
      {
        draftMCQ: curMCQ,
        draftCode: curCode,
        draftLanguage: curLang,
        draftHtml: curHtml,
        draftCss: curCss,
        draftJs: curJs
      }
    );

    if (activeQuestion?.type === 'web') {
      updated[selectedQuestionIndex] = {
        ...existing,
        submittedHtml: curHtml,
        submittedCss: curCss,
        submittedJs: curJs,
        isSavedByUser: hasAnswered
      };
    } else if (activeQuestion?.type === 'coding') {
      updated[selectedQuestionIndex] = {
        ...existing,
        submittedCode: curCode,
        selectedLanguage: curLang,
        isSavedByUser: hasAnswered
      };
    } else {
      const isMulti = Boolean(activeQuestion && (activeQuestion.type === 'mcc' || activeQuestion.isMultiChoice === true || (Array.isArray(activeQuestion.correctOptionIndices) && activeQuestion.correctOptionIndices.length > 1)));
      const selOptIndex = isMulti
        ? (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : (typeof curMCQ === 'number' ? curMCQ : null))
        : (typeof curMCQ === 'number' ? curMCQ : (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : null));
      const multiIndices = isMulti
        ? (Array.isArray(curMCQ) ? curMCQ : (curMCQ !== null && curMCQ !== undefined ? [Number(curMCQ)] : []))
        : (selOptIndex !== null && selOptIndex !== undefined ? [Number(selOptIndex)] : []);

      updated[selectedQuestionIndex] = {
        ...existing,
        selectedOptionIndex: selOptIndex,
        selectedOptionIndices: multiIndices,
        isSavedByUser: hasAnswered
      };
    }
    examAnswersRef.current = updated;
    setExamAnswers(updated);

    if (activeQuestion) {
      const qNum = selectedQuestionIndex + 1;
      const qId = String(activeQuestion.id || activeQuestion._id || `q_${qNum}`);
      if (activeQuestion.type === 'mcq' || activeQuestion.type === 'scc' || activeQuestion.type === 'mcc') {
        recordOptionMarked(selectedQuestionIndex, curMCQ);
      } else if (activeQuestion.type === 'coding') {
        lastLoggedCodeRef.current[qId] = curCode;
        const lines = (curCode || '').split('\n').length;
        const chars = (curCode || '').length;
        const langName = (curLang || 'cpp').toUpperCase() === 'CPP' ? 'C++' : (curLang || 'C++');
        logProctoringEvent(submission, 'CODE_SAVED', `Saved ${langName} code for Q${qNum} (${lines} lines, ${chars} chars).`);
      } else if (activeQuestion.type === 'web') {
        lastLoggedWebRef.current[qId] = `${curHtml || ''}__${curCss || ''}__${curJs || ''}`;
        const hLen = (curHtml || '').length;
        const cLen = (curCss || '').length;
        const jLen = (curJs || '').length;
        logProctoringEvent(submission, 'WEB_SAVED', `Saved Web Dev solution for Q${qNum} (HTML: ${hLen} chars, CSS: ${cLen} chars, JS: ${jLen} chars).`);
      }
    }
    
    // Save to localStorage & IndexedDB cache using unique submission ID
    const subId = submission?.id || submission?._id || 'new_attempt';
    const storageKey = `bics_draft_${test.id}_${candidate.id}_${subId}`;
    safePersistDraft(storageKey, updated);

    // Auto-save to server draft
    saveServerDraft(updated);

    if (selectedQuestionIndex < (test.questions?.length || 1) - 1) {
      setSelectedQuestionIndex(selectedQuestionIndex + 1);
    }
  };

  // Auto-save active progress to localStorage & IndexedDB every 3 seconds to recover from crashes
  useEffect(() => {
    if (flow !== 'active_exam' || !submission || !test || !candidate || examAnswers.length === 0) return;

    const interval = setInterval(() => {
      if (draftQIdxRef.current !== selectedQuestionIndex) return;
      const updated = [...(examAnswersRef.current || examAnswers)];
      if (updated[selectedQuestionIndex]) {
        const curQ = test?.questions?.[selectedQuestionIndex];
        if (curQ?.type === 'web') {
          updated[selectedQuestionIndex] = {
            ...updated[selectedQuestionIndex],
            submittedHtml: draftHtmlRef.current,
            submittedCss: draftCssRef.current,
            submittedJs: draftJsRef.current
          };
        } else if (curQ?.type === 'coding') {
          updated[selectedQuestionIndex] = {
            ...updated[selectedQuestionIndex],
            submittedCode: draftCodeRef.current,
            selectedLanguage: draftLanguageRef.current
          };
        } else {
          const curMCQ = draftMCQRef.current;
          const isCurMulti = Boolean(curQ && (curQ.type === 'mcc' || curQ.isMultiChoice === true || (Array.isArray(curQ.correctOptionIndices) && curQ.correctOptionIndices.length > 1)));
          const selOptIndex = isCurMulti
            ? (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : (typeof curMCQ === 'number' ? curMCQ : null))
            : (typeof curMCQ === 'number' ? curMCQ : (Array.isArray(curMCQ) && curMCQ.length > 0 ? curMCQ[0] : null));
          const multiIndices = isCurMulti
            ? (Array.isArray(curMCQ) ? curMCQ : (curMCQ !== null && curMCQ !== undefined ? [Number(curMCQ)] : []))
            : (selOptIndex !== null && selOptIndex !== undefined ? [Number(selOptIndex)] : []);

          updated[selectedQuestionIndex] = {
            ...updated[selectedQuestionIndex],
            selectedOptionIndex: selOptIndex,
            selectedOptionIndices: multiIndices
          };
        }
        examAnswersRef.current = updated;
        const subId = submission?.id || submission?._id || 'new_attempt';
        const storageKey = `bics_draft_${test.id}_${candidate.id}_${subId}`;
        safePersistDraft(storageKey, updated);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [test, candidate, submission, examAnswers, selectedQuestionIndex, draftMCQ, draftCode, draftLanguage, draftHtml, draftCss, draftJs]);

  // Liveness Heartbeat for Server Dead-Man's Switch (Item 2.4)
  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;

    const subId = submission._id || submission.id;
    if (!subId) return;

    const sendHeartbeat = async () => {
      if (inFlightHeartbeatRef.current) return;
      inFlightHeartbeatRef.current = true;

      // If browser OS network adapter is severed, initiate client disconnect policy
      if (!navigator.onLine) {
        consecutiveMissesRef.current += 1;
        setNetworkQuality('disconnected');
        startDisconnectCountdown();
        inFlightHeartbeatRef.current = false;
        return;
      }

      const startTime = performance.now();
      try {
        const res = await fetch(`${API_BASE}/tests/heartbeat/${subId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000) // 10-second timeout for Render cold-starts
        });

        const rtt = performance.now() - startTime;

        // ANY response (200..599) proves candidate's physical connection to server origin is intact!
        consecutiveMissesRef.current = 0;
        cancelDisconnectCountdown();

        if (res.ok) {
          const data = await res.json();

          // Check if a client-tracked server outage was active and just resolved!
          if (isServerOutageActive()) {
            const recovery = endServerOutage(subId);
            if (recovery?.event) {
              saveOfflineEvent({ submissionId: subId, ...recovery.event }).catch(() => {});
            }
            if (recovery?.telemetry) {
              const activeAuth = getActiveAuthToken();
              const activeExamToken = getActiveExamToken();
              dispatchReconnectTelemetry(API_BASE, activeAuth, activeExamToken, recovery.telemetry).then((recRes) => {
                if (recRes?.verified) {
                  console.log('[RECONNECT TELEMETRY] Verified by server against incident:', recRes.incidentId);
                }
              }).catch(() => {});
            }
            logProctoringEvent(
              submission,
              'SERVER_SYNCING_RECOVERED',
              `Backend connection restored after ${recovery?.telemetry?.outageWindow?.durationSeconds || 0}s outage (${recovery?.telemetry?.failedRequestsCount || 0} requests buffered). Amber Wi-Fi and server sync banner dismissed.`,
              null,
              null,
              recovery?.telemetry?.outageWindow?.durationSeconds || 0
            );

            // Proactively drain queued offline events sequentially without flooding server
            const userAuth = getActiveAuthToken();
            const examToken = getActiveExamToken();
            drainOfflineProctoringQueues(API_BASE, subId, {
              ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
              ...(examToken ? { 'x-exam-token': examToken } : {})
            }, { includeSnapshots: false }).catch(() => {});
          } else {
            // Retry any unacknowledged pending telemetry from earlier attempt
            const existingPending = getPendingTelemetry();
            if (existingPending) {
              const activeAuth = getActiveAuthToken();
              const activeExamToken = getActiveExamToken();
              dispatchReconnectTelemetry(API_BASE, activeAuth, activeExamToken, existingPending).catch(() => {});
            }
          }

          // Store cryptographic server-signed checkpoint for tamper-proof time anchoring
          if (data.checkpointToken && typeof data.serverTime === 'number') {
            lastCheckpointRef.current = {
              serverTime: data.serverTime,
              checkpointToken: data.checkpointToken,
              localMonotonic: performance.now()
            };
          }
          setNetworkQuality(rtt >= 2000 ? 'fair' : 'good');
          setServerNotice('');
          removeProctorToast('SERVER_OFFLINE');
          calibrateServerTime(data);
          // If server finalized submission due to timeout or proctor action, transition to finished
          if (data.status && data.status !== 'started') {
            clearPendingSubmissionCache(subId).catch(() => {});
            setHasPendingSubmit(false);
            setFlow('finished');
            setFinishedStep(1);
          }
        } else if (res.status >= 500) {
          // Server 5xx: Server is compiling, crashing, or restarting; physical network is FINE
          let errText = '';
          try { errText = await res.text(); } catch (_) {}
          recordFailedRequest({
            endpoint: `/api/tests/heartbeat/${subId}`,
            method: 'POST',
            errorType: 'HTTP_5XX',
            httpStatus: res.status,
            submissionId: subId,
            durationMs: rtt,
            responseSnippet: errText,
            canaryProbe: 'UNCHECKED',
            networkQuality: 'fair'
          });
          const outageEvt = startServerOutage(subId, `HTTP_${res.status}`);
          if (outageEvt) {
            saveOfflineEvent({ submissionId: subId, ...outageEvt }).catch(() => {});
            logProctoringEvent(
              submission,
              'SERVER_SYNCING_ENGAGED',
              `Backend returned HTTP ${res.status}. Physical network link operational (Amber Wi-Fi). Server synchronizing banner displayed. Keystrokes safely cached locally.`,
              null,
              null,
              0
            );
          }
          setNetworkQuality(rtt >= 2000 ? 'fair' : 'good');
          setServerNotice('Server synchronizing — local auto-save active. Your exam continues uninterrupted.');
          addProctorToast('SERVER_OFFLINE', {
            id: 'SERVER_OFFLINE',
            title: 'System Notice',
            message: 'Server is synchronizing. Your answers are securely cached locally on this device.',
            type: 'info',
            persistent: true
          });
          // Do NOT start disconnect countdown!
        } else if (res.status >= 400) {
          // 4xx Client Error / Server Rejection (e.g. 429 Throttle, 409 Conflict, 403 Forbidden)
          let errText = '';
          try { errText = await res.text(); } catch (_) {}
          recordFailedRequest({
            endpoint: `/api/tests/heartbeat/${subId}`,
            method: 'POST',
            errorType: 'HTTP_4XX',
            httpStatus: res.status,
            submissionId: subId,
            durationMs: rtt,
            responseSnippet: errText,
            canaryProbe: 'UNCHECKED',
            networkQuality: 'good'
          });
          setNetworkQuality('good');
          setServerNotice('');
          removeProctorToast('SERVER_OFFLINE');
        } else {
          setNetworkQuality('good');
          setServerNotice('');
          removeProctorToast('SERVER_OFFLINE');
        }
      } catch (err) {
        // Request timed out or network error. Distinguish Client-Side vs Server-Side failure!
        const rtt = performance.now() - startTime;
        if (!navigator.onLine) {
          recordFailedRequest({
            endpoint: `/api/tests/heartbeat/${subId}`,
            method: 'POST',
            errorType: 'FETCH_FAILED',
            httpStatus: null,
            submissionId: subId,
            durationMs: rtt,
            responseSnippet: err.message,
            canaryProbe: 'GSTATIC_UNREACHABLE',
            networkQuality: 'disconnected'
          });
          consecutiveMissesRef.current += 1;
          setNetworkQuality('disconnected');
          startDisconnectCountdown();
        } else {
          // Test global internet reachability via gstatic 204 canary
          const hasGlobalInternet = await checkGlobalInternetAccess();
          recordFailedRequest({
            endpoint: `/api/tests/heartbeat/${subId}`,
            method: 'POST',
            errorType: err.name === 'TimeoutError' || err.name === 'AbortError' ? 'TIMEOUT' : 'FETCH_FAILED',
            httpStatus: null,
            submissionId: subId,
            durationMs: rtt,
            responseSnippet: err.message,
            canaryProbe: hasGlobalInternet ? 'GSTATIC_REACHABLE' : 'GSTATIC_UNREACHABLE',
            networkQuality: hasGlobalInternet ? 'fair' : 'disconnected'
          });

          if (hasGlobalInternet) {
            // Student has verified global internet via Google 204; BICS backend is down/unreachable!
            const outageEvt = startServerOutage(subId, 'FETCH_FAILED_SERVER_OFFLINE');
            if (outageEvt) {
              saveOfflineEvent({ submissionId: subId, ...outageEvt }).catch(() => {});
              logProctoringEvent(
                submission,
                'SERVER_SYNCING_ENGAGED',
                `Backend heartbeat timed out/unreachable. Global internet access confirmed via gstatic.com 204 (Amber Wi-Fi). Keystrokes safely cached locally.`,
                null,
                null,
                0
              );
            }
            // Candidate continues exam undisturbed. Local drafts are continuously saved.
            setNetworkQuality('fair');
            setServerNotice('Server offline — local auto-save active. Your exam continues uninterrupted.');
            addProctorToast('SERVER_OFFLINE', {
              id: 'SERVER_OFFLINE',
              title: 'System Notice',
              message: 'Server is synchronizing. Your answers are securely cached locally on this device.',
              type: 'info',
              persistent: true
            });
            // Do NOT start disconnect countdown!
          } else {
            // Student cannot reach external internet; client network is cut off!
            consecutiveMissesRef.current += 1;
            const misses = consecutiveMissesRef.current;
            if (misses >= 2) {
              setNetworkQuality('disconnected');
              startDisconnectCountdown();
            } else {
              setNetworkQuality('poor');
            }
          }
        }
      } finally {
        inFlightHeartbeatRef.current = false;
      }
    };

    // Immediate ping + periodic 5-second pulse
    sendHeartbeat();
    const interval = setInterval(sendHeartbeat, 5000);
    return () => clearInterval(interval);
  }, [flow, submission]);

  // Navigator.sendBeacon auto-finalization on browser close / page navigation (Item 2.4)
  useEffect(() => {
    if (flow !== 'active_exam' || !submission) return;

    const subId = submission._id || submission.id;
    if (!subId) return;

    const handleBeforeUnload = (e) => {
      // Standard browser confirmation prompt to prevent accidental reload/close
      e.preventDefault();
      e.returnValue = 'You have an active examination session in progress. Are you sure you want to leave?';
      return e.returnValue;
    };

    const handlePageHide = () => {
      try {
        if (navigator.sendBeacon) {
          const userAuth = getActiveAuthToken();
          const examTokenVal = getActiveExamToken();
          const payload = JSON.stringify({
            submissionId: subId,
            status: 'auto-submitted',
            reason: 'PAGEHIDE_DISCONNECT',
            authToken: userAuth,
            examToken: examTokenVal,
            answers: typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : examAnswersRef.current,
            proctoringLog: getProctoringLogPayload(proctoringWarnings)
          });
          const blob = new Blob([payload], { type: 'application/json' });
          navigator.sendBeacon(`${API_BASE}/tests/beacon-disconnect`, blob);
        }
      } catch (err) {
        console.warn("sendBeacon failed:", err);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [flow, submission, proctoringWarnings]);

  // Auto-sync pending submissions when connection comes back online
  const inFlightAutoSyncRef = useRef(false);
  useEffect(() => {
    if (!submission || submittingExam) return;
    
    const subId = submission._id || submission.id;
    const pendingSubmitKey = `bics_pending_submit_${subId}`;
    const cachedPayload = localStorage.getItem(pendingSubmitKey);
    
    if (cachedPayload) {
      if (['submitted', 'auto-submitted', 'evaluated'].includes(submission.status)) {
        clearPendingSubmissionCache(subId).catch(() => {});
        setHasPendingSubmit(false);
        return;
      }

      setHasPendingSubmit(true);
      
      if (isOnline && !inFlightAutoSyncRef.current) {
        const syncDraft = async () => {
          inFlightAutoSyncRef.current = true;
          setSyncStatus('initiating');
          try {
            const payload = await decryptPendingStorage(cachedPayload, subId);
            if (!payload) throw new Error("Unable to decrypt cached offline payload");
            const userAuth = getActiveAuthToken();
            const examToken = getActiveExamToken();
            setSyncStatus('uploading');
            const res = await fetch(`${API_BASE}/tests/submit`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
                ...(examToken ? { 'x-exam-token': examToken } : {})
              },
              body: JSON.stringify(payload)
            });
            setSyncStatus('processing');
            const data = await safeReadJson(res);
            const { finalized } = isSubmissionFinalizedResponse(res, data);
            if (finalized) {
              await clearPendingSubmissionCache(subId);
              flushTelemetryJournal();
              flushAllOfflineStorage(subId).catch(() => {});
              setSyncStatus('completed');
              setHasPendingSubmit(false);
              setFlow('finished');
              setFinishedStep(1);
            } else {
              setSyncStatus('failed');
            }
          } catch (err) {
            setSyncStatus('failed');
            console.warn("Auto-sync background submission failed:", err.message);
          } finally {
            inFlightAutoSyncRef.current = false;
          }
        };
        syncDraft();
      }
    } else {
      setHasPendingSubmit(false);
    }
  }, [isOnline, submission, submittingExam]);

  // Switch editor language and auto-populate default templates if editor is blank/default
  const handleLanguageChange = (newLang) => {
    setDraftQIdxSafely(selectedQuestionIndex);
    setDraftLanguageSafely(newLang);
    
    // Normalize code text values for comparison
    const norm = (str) => (str || '').replace(/\r\n/g, '\n').trim();
    
    const currentNorm = norm(draftCodeRef.current ?? draftCode);
    const cppDefaultNorm = norm(DEFAULT_TEMPLATES.cpp);
    const initialTemplateNorm = norm(test?.questions?.[selectedQuestionIndex]?.initialTemplate);
    
    // Check if the current code is default or empty
    const isCurrentlyDefault = 
      currentNorm === '' || 
      currentNorm === cppDefaultNorm || 
      currentNorm === initialTemplateNorm ||
      Object.values(DEFAULT_TEMPLATES).some(tpl => norm(tpl) === currentNorm);
      
    if (isCurrentlyDefault) {
      setDraftCodeSafely(DEFAULT_TEMPLATES[newLang]);
    }
  };

  const saveServerDraft = async (answersList) => {
    try {
      if (!submission || isAutoSubmittedRef.current || submittingExam || flow === 'finished') return;
      const subId = submission._id || submission.id;
      if (Array.isArray(answersList)) {
        examAnswersRef.current = answersList;
      }
      const finalAnswers = typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : (answersList || examAnswersRef.current || []);
      const userAuth = getActiveAuthToken();
      const examToken = getActiveExamToken();

      const res = await fetch(`${API_BASE}/tests/draft/${subId}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
          ...(examToken ? { 'x-exam-token': examToken } : {})
        },
        body: JSON.stringify({
          submissionId: subId,
          answers: finalAnswers,
          proctoringLog: getProctoringLogPayload(proctoringWarnings)
        })
      });

      if (res.ok) {
        const data = await res.json().catch(() => ({}));
        calibrateServerTime(data);
      } else if (res.status === 409) {
        console.warn("[Draft] Exam attempt is finalized or reaped on server. Halting further draft saves.");
      }
    } catch (e) {
      console.warn("Failed to sync background draft with database:", e);
    }
  };


  const handleRunCode = async () => {
    const activeQuestion = test?.questions?.[selectedQuestionIndex];
    if (!activeQuestion) return;
    const allCases = activeQuestion.testCases || [];
    if (allCases.length === 0) {
      triggerCustomAlert("No Test Cases", "This coding question does not have any test cases configured by the administrator.");
      return;
    }

    setIsRunningCode(true);
    setConsoleTab('result');
    setRunResults(null);
    setCompileError(null);
    const langName = (draftLanguage || 'cpp').toUpperCase() === 'CPP' ? 'C++' : (draftLanguage || 'C++');
    const tcCount = allCases.length;
    logProctoringEvent(submission, 'CODE_RUN', `Ran ${langName} compilation for Q${selectedQuestionIndex + 1} (${tcCount} test case${tcCount === 1 ? '' : 's'}).`);

    try {
      const userAuth = getActiveAuthToken();
      const examToken = getActiveExamToken();

      const res = await fetch(`${API_BASE}/tests/run`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
          ...(examToken ? { 'x-exam-token': examToken } : {})
        },
        body: JSON.stringify({
          questionId: activeQuestion.id || activeQuestion._id,
          testId: test?.id || test?._id,
          sourceCode: draftCode,
          testCases: allCases,
          timeLimitMs: activeQuestion.timeLimitMs || 2000,
          memoryLimitMb: activeQuestion.memoryLimitMb || 128,
          token: examToken
        })
      });
      const data = await res.json();
      if (res.ok) {
        if (data.status === 'Compilation Error') {
          setCompileError(data.compileError || "Failed to compile C++ code.");
          const formattedErrResults = allCases.map(tc => ({
            status: 'Compilation Error',
            points: Number(tc.points || 0),
            scoredPoints: 0,
            actualOutput: data.compileError || 'Compilation Error',
            expectedOutput: tc.output || '',
            input: tc.input || ''
          }));
          setExamAnswers(prev => {
            const updated = [...prev];
            const qId = activeQuestion.id || activeQuestion._id;
            const existingIdx = updated.findIndex(a => String(a.questionId) === String(qId));
            if (existingIdx !== -1) {
              updated[existingIdx] = {
                ...updated[existingIdx],
                submittedCode: draftCode,
                selectedLanguage: draftLanguage,
                testCaseResults: formattedErrResults,
                rawResults: null,
                compileError: data.compileError || "Failed to compile C++ code.",
                consoleTab: 'result',
                score: 0
              };
            }
            examAnswersRef.current = updated;
            const subId = submission?.id || submission?._id || 'new_attempt';
            safePersistDraft(`bics_draft_${test.id}_${candidate.id}_${subId}`, updated);
            saveServerDraft(updated);
            return updated;
          });
        } else {
          const rawResults = data.results || [];
          setRunResults(rawResults);
          const formattedResults = rawResults.map((r, rIdx) => {
            const tc = allCases[rIdx] || {};
            const isAccepted = r.status === 'Accepted' || r.status === 'passed';
            const pts = Number(r.points !== undefined ? r.points : (tc.points || 0));
            const scored = isAccepted ? pts : 0;
            return {
              status: r.status || 'Failed',
              points: pts,
              scoredPoints: scored,
              actualOutput: r.actualOutput !== undefined ? r.actualOutput : (r.stdout || ''),
              expectedOutput: r.expectedOutput !== undefined ? r.expectedOutput : (tc.output || ''),
              input: r.input !== undefined ? r.input : (tc.input || ''),
              isSample: r.isSample !== undefined ? r.isSample : (tc.isSample ?? (rIdx === 0)),
              executionTimeMs: r.executionTimeMs,
              memoryUsedKb: r.memoryUsedKb
            };
          });
          const questionScore = formattedResults.reduce((acc, curr) => acc + curr.scoredPoints, 0);

          setExamAnswers(prev => {
            const updated = [...prev];
            const qId = activeQuestion.id || activeQuestion._id;
            const existingIdx = updated.findIndex(a => String(a.questionId) === String(qId));
            if (existingIdx !== -1) {
              updated[existingIdx] = {
                ...updated[existingIdx],
                submittedCode: draftCode,
                selectedLanguage: draftLanguage,
                testCaseResults: formattedResults,
                rawResults: rawResults,
                compileError: null,
                consoleTab: 'result',
                score: questionScore
              };
            } else {
              updated.push({
                questionId: qId,
                type: 'coding',
                submittedCode: draftCode,
                selectedLanguage: draftLanguage,
                testCaseResults: formattedResults,
                rawResults: rawResults,
                compileError: null,
                consoleTab: 'result',
                score: questionScore
              });
            }
            examAnswersRef.current = updated;
            const subId = submission?.id || submission?._id || 'new_attempt';
            safePersistDraft(`bics_draft_${test.id}_${candidate.id}_${subId}`, updated);
            saveServerDraft(updated);
            return updated;
          });
        }
      } else {
        setCompileError(data.error || "Execution failed. Server error.");
      }
    } catch (err) {
      console.error(err);
      setCompileError("Network error. Failed to communicate with compiler.");
    } finally {
      setIsRunningCode(false);
    }
  };

  const syncProctoringLogs = async (warningsObj, eventType, eventDetails, startTime, endTime, durationSeconds) => {
    try {
      if (!submission) return;
      const subId = submission._id || submission.id;

      if (eventType) {
        await logProctoringEvent(submission, eventType, eventDetails, startTime, endTime, durationSeconds);
        // Fail-safe snapshot capture for any logged warning event
        const now = Date.now();
        const lastTime = lastSnapshotTimeRef.current[eventType] || 0;
        if (now - lastTime >= 2000) {
          lastSnapshotTimeRef.current[eventType] = now;
          captureEvidenceSnapshot(eventType, eventDetails);
        }
      }

      const latestAnswers = typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : (examAnswersRef.current || examAnswers);
      const pLogPayload = getProctoringLogPayload(warningsObj);
      const userAuth = getActiveAuthToken();
      const examToken = getActiveExamToken();

      await fetch(`${API_BASE}/tests/draft/${subId}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
          ...(examToken ? { 'x-exam-token': examToken } : {})
        },
        body: JSON.stringify({
          submissionId: subId,
          answers: latestAnswers,
          proctoringLog: pLogPayload
        })
      });
    } catch (e) {
      console.error(e);
    }
  };

  const handleManualSubmitExam = () => {
    if (examTimeLeft > 300) {
      triggerCustomAlert(
        "Submission Locked",
        "Manual exam submission is only permitted during the final 5 minutes of the examination. Please continue reviewing your questions and solutions."
      );
      return;
    }
    triggerCustomConfirm(
      "Submit Examination?",
      "Are you sure you want to finalize and submit your exam answers? You will not be able to re-enter this exam.",
      () => {
        finalizeExamSubmission(examAnswers, proctoringWarnings, 'submitted', 'manual');
      }
    );
  };

  const autoSubmitExam = (warningsObj, reason = 'auto-submitted') => {
    finalizeExamSubmission(examAnswers, warningsObj, 'auto-submitted', reason);
  };

  const isFinalizingRef = useRef(false);
  const finalizeExamSubmission = async (answersList, warningsObj, statusVal, reasonVal = 'manual') => {
    if (isFinalizingRef.current) return;
    isFinalizingRef.current = true;
    setSubmittingExam(true);
    const subId = submission?._id || submission?.id;
    if (!subId) {
      setSubmittingExam(false);
      isFinalizingRef.current = false;
      triggerCustomAlert("Submission Error", "Active examination submission could not be verified. Please check your internet connection and refresh.");
      return;
    }
    const finalAnswers = typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : (answersList || examAnswersRef.current || []);

    const fullPLog = getProctoringLogPayload(warningsObj);
    const isActuallyOnline = Boolean(navigator.onLine && isOnline);

    const elapsedSinceCheckpoint = (lastCheckpointRef.current?.localMonotonic && lastCheckpointRef.current?.serverTime)
      ? Math.max(0, Math.round(performance.now() - lastCheckpointRef.current.localMonotonic))
      : 0;
    const serverAnchoredCompletionTime = (lastCheckpointRef.current?.serverTime)
      ? new Date(lastCheckpointRef.current.serverTime + elapsedSinceCheckpoint).toISOString()
      : new Date().toISOString();

    const payload = {
      submissionId: subId,
      studentId: candidate?.studentId || submission?.studentId || '',
      candidateName: candidate?.name || submission?.candidateName || 'Candidate',
      testTitle: submission?.testTitle || test?.title || 'BICS Examination',
      answers: finalAnswers,
      proctoringLog: fullPLog,
      status: statusVal,
      submissionReason: reasonVal,
      clientCompletedAt: serverAnchoredCompletionTime,
      lastCheckpointToken: lastCheckpointRef.current?.checkpointToken || null,
      lastCheckpointServerTime: lastCheckpointRef.current?.serverTime || null,
      elapsedSinceCheckpointMs: elapsedSinceCheckpoint,
      isOfflineSync: !isActuallyOnline || Boolean(serverNotice),
      reconnectTelemetry: getPendingTelemetry() || (getJournalEntries().length > 0 ? {
        submissionId: subId,
        failedRequestsCount: getJournalEntries().length,
        failedRequestsJournal: getJournalEntries()
      } : null)
    };

    // Offline / disconnect data is preserved in IndexedDB & localStorage without triggering file downloads

    if (!isActuallyOnline) {
      if (offlineStartMonotonicRef.current !== null) {
        const elapsedOffline = Math.round(((performance.now() - offlineStartMonotonicRef.current) / 1000) * 10) / 10;
        if (!fullPLog.events) fullPLog.events = [];
        fullPLog.events.push({
          type: 'NETWORK_OFFLINE',
          details: `Candidate finalized exam while offline (${elapsedOffline}s elapsed disconnected).`,
          timestamp: new Date().toISOString(),
          durationSeconds: elapsedOffline
        });
      }

      const pendingSubmitKey = `bics_pending_submit_${subId}`;

      // 1. High-capacity IndexedDB persistence (Item 8)
      saveOfflineSubmission(payload).catch(() => {});

      // 2. Encrypted fallback in localStorage
      try {
        const encryptedPending = await encryptPendingStorage(payload, subId);
        localStorage.setItem(pendingSubmitKey, encryptedPending);
      } catch (storageErr) {
        localStorage.setItem(pendingSubmitKey, JSON.stringify(payload));
      }
      setHasPendingSubmit(true);
      
      stopActiveMediaStreams();
      localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}`);
      localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}_${subId}`);
      deleteOfflineDraft(`bics_draft_${test.id}_${candidate.id}_${subId}`).catch(() => {});
      deleteOfflineDraft(`bics_draft_${test.id}_${candidate.id}`).catch(() => {});

      setFlow('finished');
      setFinishedStep(1);
      setSubmittingExam(false);
      return;
    }

    // Authoritative online submission pipeline with retry & collision prevention
    let submitSuccess = false;
    let submitErrorMsg = null;
    const maxRetries = 3;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetch(`${API_BASE}/tests/submit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (data.success || res.status === 409 || data.isFinalized || (data.error && data.error.includes("permanently closed"))) {
          if (data.submission) {
            setSubmission(data.submission);
          }
          submitSuccess = true;
          break;
        } else if (data.error && data.error.includes("already being processed")) {
          // Concurrent save collision on server (e.g. background heartbeat was saving doc), wait and retry
          if (attempt < maxRetries) {
            await new Promise(r => setTimeout(r, 600));
          } else {
            submitErrorMsg = data.error;
          }
        } else {
          submitErrorMsg = data.error || "Submission rejected by server.";
          break;
        }
      } catch (fetchErr) {
        console.warn(`Submission attempt ${attempt} encountered network error:`, fetchErr);
        submitErrorMsg = fetchErr.message || "Network request failed";
        if (attempt < maxRetries) {
          await new Promise(r => setTimeout(r, 500 * attempt));
        }
      }
    }

    if (submitSuccess) {
      // 1. Fully flush telemetry journal (in-memory ring buffer, active outage, pending telemetry, and sessionStorage)
      flushTelemetryJournal();

      // 2. Clear all local storage drafts and pending submit keys
      localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}`);
      localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}_${subId}`);
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('bics_pending_submit_') || k.startsWith('bics_draft_'))) {
          localStorage.removeItem(k);
        }
      }

      // 3. Flush IndexedDB storage completely for this submission (submissions, events, snapshots, drafts)
      flushAllOfflineStorage(subId).catch(() => {});

      // 4. Clean exam session tokens from sessionStorage
      try {
        sessionStorage.removeItem('bics_bios_attempt_count');
        sessionStorage.removeItem('bics_start_ticket');
        sessionStorage.removeItem('bics_biometric_token');
        sessionStorage.removeItem('bics_consent_accepted_at');
        sessionStorage.removeItem('bics_proctoring_allowed_at');
        sessionStorage.removeItem('bics_exam_token');
      } catch (e) {}

      // Drain any queued offline proctoring snapshots sequentially
      const userAuth = getActiveAuthToken();
      const examToken = getActiveExamToken();
      drainOfflineProctoringQueues(API_BASE, subId, {
        ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
        ...(examToken ? { 'x-exam-token': examToken } : {})
      }, { includeSnapshots: true }).catch(() => {});

      stopActiveMediaStreams();

      // Deterministically purge any lingering offline pending submit items
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('bics_pending_submit_')) {
          localStorage.removeItem(k);
        }
      }

      setHasPendingSubmit(false);
      setFlow('finished');
      setFinishedStep(1);
      setSubmittingExam(false);
      return;
    }

    // Only if all online submission attempts failed:
    console.error("Submission failed across all attempts, caching payload locally in IndexedDB:", submitErrorMsg);
    const pendingSubmitKey = `bics_pending_submit_${subId}`;
    payload.hasEirfFlag = Boolean(submission?.hasEirfFlag);
    payload.eirfStatus = submission?.eirfStatus || 'none';

    saveOfflineSubmission(payload).catch(() => {});
    try {
      const encryptedPending = await encryptPendingStorage(payload, subId);
      localStorage.setItem(pendingSubmitKey, encryptedPending);
    } catch (storageErr) {
      localStorage.setItem(pendingSubmitKey, JSON.stringify(payload));
    }
    setHasPendingSubmit(true);
    setSubmission(prev => prev ? ({ ...prev, hasEirfFlag: payload.hasEirfFlag, eirfStatus: payload.eirfStatus }) : prev);

    stopActiveMediaStreams();
    localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}`);
    localStorage.removeItem(`bics_draft_${test.id}_${candidate.id}_${subId}`);
    deleteOfflineDraft(`bics_draft_${test.id}_${candidate.id}_${subId}`).catch(() => {});
    deleteOfflineDraft(`bics_draft_${test.id}_${candidate.id}`).catch(() => {});

    setFlow('finished');
    setFinishedStep(1);
    setSubmittingExam(false);
  };

  const cancelDisconnectCountdown = () => {
    if (disconnectTimerRef.current) {
      clearInterval(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    disconnectDeadlineRef.current = null;
    setDisconnectCountdown(null);
    removeProctorToast('NETWORK_OFFLINE');
  };

  const startDisconnectCountdown = () => {
    addProctorToast('NETWORK_OFFLINE', {
      id: 'NETWORK_OFFLINE',
      title: 'Network Notice',
      message: 'Network connection lost. Reconnecting... (120s grace period). Answers are cached locally.',
      type: 'warning',
      persistent: true
    });

    // If timer is already running with an active deadline, keep it ticking smoothly
    if (disconnectDeadlineRef.current && disconnectTimerRef.current) {
      return;
    }

    if (!disconnectDeadlineRef.current) {
      disconnectDeadlineRef.current = Date.now() + 120000; // Exactly 120 seconds
    }

    const initialSec = Math.max(0, Math.ceil((disconnectDeadlineRef.current - Date.now()) / 1000));
    setDisconnectCountdown(initialSec);
    setNetworkQuality('disconnected');

    if (disconnectTimerRef.current) {
      clearInterval(disconnectTimerRef.current);
    }

    disconnectTimerRef.current = setInterval(() => {
      if (!disconnectDeadlineRef.current) {
        clearInterval(disconnectTimerRef.current);
        disconnectTimerRef.current = null;
        setDisconnectCountdown(null);
        return;
      }

      const remaining = Math.max(0, Math.ceil((disconnectDeadlineRef.current - Date.now()) / 1000));
      setDisconnectCountdown(remaining);

      if (remaining <= 0) {
        clearInterval(disconnectTimerRef.current);
        disconnectTimerRef.current = null;
        disconnectDeadlineRef.current = null;
        setDisconnectCountdown(0);
        console.warn("[Network Disconnect] 120 seconds elapsed without connection. Auto-finalizing exam.");
        const finalAnswers = typeof commitActiveDraftToAnswers === 'function' ? commitActiveDraftToAnswers() : (examAnswersRef.current || examAnswers);
        finalizeExamSubmission(finalAnswers, proctoringWarnings, 'auto-submitted', 'disconnect_timeout');
      }
    }, 1000);
  };

  useEffect(() => {
    if (flow !== 'active_exam') {
      cancelDisconnectCountdown();
    }
  }, [flow]);

  // Active exam network listener: keep proctoring active, download payload, mark EIRF flag, and sync on reconnect (Items 7 & 8)
  useEffect(() => {
    if (!submission) return;
    const subId = submission.id || submission._id;

    const onOnline = () => {
      if (offlineDebounceTimerRef.current) {
        clearTimeout(offlineDebounceTimerRef.current);
        offlineDebounceTimerRef.current = null;
      }
      cancelDisconnectCountdown();
      setNetworkQuality('good');
      setWebcamProctorWarning('');
      if (offlineStartMonotonicRef.current !== null) {
        const durationSec = Math.round(((performance.now() - offlineStartMonotonicRef.current) / 1000) * 10) / 10;
        offlineStartMonotonicRef.current = null;
        if (durationSec >= 15) {
          logProctoringEvent(
            submission,
            'NETWORK_OFFLINE',
            `Candidate network disconnected for ${durationSec} seconds during active examination session.`,
            null,
            null,
            durationSec
          );
        } else {
          logProctoringEvent(
            submission,
            'NETWORK_JITTER_RECOVERED',
            `Transient network reconnection after ${durationSec}s jitter.`,
            null,
            null,
            durationSec
          );
        }
      }

      // Drain queued offline proctoring events & snapshots sequentially with auth
      const userAuth = getActiveAuthToken();
      const examToken = getActiveExamToken();
      drainOfflineProctoringQueues(API_BASE, subId, {
        ...(userAuth ? { 'Authorization': `Bearer ${userAuth}` } : {}),
        ...(examToken ? { 'x-exam-token': examToken } : {})
      }, { includeSnapshots: true }).catch(() => {});
    };

    const onOffline = () => {
      if (flow === 'active_exam') {
        offlineStartMonotonicRef.current = performance.now();
        // Do not trigger file downloads mid-exam. Persist active draft silently to IndexedDB
        if (submission) {
          const subId = submission._id || submission.id;
          saveOfflineDraft(`bics_draft_${test?.id}_${candidate?.id}_${subId}`, examAnswersRef.current || examAnswers).catch(() => {});
        }

        // 3.5s debounce before declaring client offline
        if (offlineDebounceTimerRef.current) clearTimeout(offlineDebounceTimerRef.current);
        offlineDebounceTimerRef.current = setTimeout(() => {
          if (!navigator.onLine) {
            setNetworkQuality('disconnected');
            setWebcamProctorWarning("Network Offline: Local auto-save active. Reconnecting... (120s grace period)");
            startDisconnectCountdown();
          }
        }, 3500);
      }
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [submission, flow, candidate, examAnswers, proctoringWarnings]);

  const formatTimer = (totalSeconds) => {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Center 3-line Footer element helper
  const CenteredFooter = () => (
    <footer className="app-footer" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '3px', padding: '20px 10px', fontSize: '8.5pt', lineHeight: '1.4', width: '100%', borderTop: '1px solid var(--cf-border)', backgroundColor: '#ffffff' }}>
      <div style={{ fontWeight: 'bold', color: '#002147' }}>BICS Online Test Module</div>
      <div style={{ color: '#555' }}>Managed by Preliminary Examinations 2026</div>
      <div style={{ color: '#777', fontSize: '8pt' }}>All rights reserved © 2026</div>
    </footer>
  );

  // Handle clean logout if requested
  if (isLogout) {
    return <LogoutHandler />;
  }

  // VIEW: Screen Size Blocker (Desktop Check)
  if (!isDesktop) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', backgroundColor: '#f1f5f9' }}>
        <header className="app-header">
          <div className="header-left" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <img 
              src={`${import.meta.env.BASE_URL}bics_logo.png`} 
              onError={(e) => { if (!e.currentTarget.dataset.fallback) { e.currentTarget.dataset.fallback = 'true'; e.currentTarget.src = '/bics_logo.png'; } }} 
              alt="BICS Logo" 
              style={{ height: '34px', width: '34px', objectFit: 'contain' }} 
            />
            <span className="pixel-logo">BICS Terminal</span>
          </div>
          <div className="header-right">
            <img 
              src={`${import.meta.env.BASE_URL}logo.png`} 
              onError={(e) => { if (!e.currentTarget.dataset.fallback) { e.currentTarget.dataset.fallback = 'true'; e.currentTarget.src = '/logo.png'; } }} 
              alt="Portal Logo" 
              className="pe-logo" 
              style={{ height: '34px' }} 
            />
          </div>
        </header>
        
        <div style={{ display: 'flex', flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: '40px 20px' }}>
          <div className="cf-card" style={{ maxWidth: '600px', width: '100%', padding: '0', border: '1px solid #cbd5e1', backgroundColor: '#fff', overflow: 'hidden', boxShadow: '0 10px 15px -3px rgba(0, 0, 0, 0.05)' }}>
            
            <div style={{ backgroundColor: '#fef2f2', borderBottom: '1px solid #fee2e2', padding: '15px 25px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <ShieldAlert size={24} style={{ color: '#ef4444' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <h3 style={{ fontSize: '11pt', color: '#b91c1c', fontWeight: 'bold', margin: 0 }}>DESKTOP VIEWPORT REQUIRED</h3>
                <span style={{ fontSize: '7.5pt', color: '#7f1d1d', fontFamily: 'monospace' }}>Device validation check failed (SCREEN_WIDTH &lt; 1024px)</span>
              </div>
            </div>

            <div style={{ padding: '25px', textAlign: 'center' }}>
              <div style={{ borderLeft: '4px solid #f59e0b', backgroundColor: '#fef3c7', padding: '12px 15px', color: '#78350f', fontSize: '9pt', borderRadius: '4px', marginBottom: '20px', textAlign: 'left', lineHeight: '1.5' }}>
                <strong>Access Blocked:</strong> To ensure exam integrity and support the coding compiler's code-editor layouts, the Online Test Terminal can only be accessed on desktop screens (monitors or laptops). Mobile and tablet viewports are strictly blocked.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '15px', padding: '20px', border: '1px dashed #cbd5e1', borderRadius: '8px', backgroundColor: '#f8fafc', marginBottom: '20px' }}>
                <div style={{ fontSize: '10pt', fontWeight: 'bold', color: '#1e293b' }}>
                  Your Current Resolution: {window.innerWidth}px x {window.innerHeight}px
                </div>
                <p style={{ fontSize: '8.5pt', color: '#64748b', margin: 0, lineHeight: '1.5' }}>
                  Please switch to a desktop or laptop device, or maximize your browser window if you are already on a computer, to automatically unlock the terminal.
                </p>
              </div>

              <div style={{ fontSize: '8pt', color: '#94a3b8' }}>
                Waiting for screen resize detection...
              </div>
            </div>

          </div>
        </div>
        
        <CenteredFooter />
      </div>
    );
  }

  // VIEW: Loader spinner
  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc' }}>
        <Loader2 className="spinner" size={48} />
        <span style={{ fontSize: '10.5pt', fontWeight: 'bold', color: '#333', marginTop: '15px' }}>Verifying Examination Security Tunnel...</span>
      </div>
    );
  }

  // VIEW: Server Error / Unauthorized access template copied directly from FORBIDDEN_HTML_PAGE in backend/server.js
  if (verifyError) {
    document.title = verifyErrorKind === 'transient' ? "Connection Interrupted | BICS Portal" : "Server Error";

    if (verifyErrorKind === 'transient') {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', backgroundColor: '#f8fafc', padding: '24px', fontFamily: 'Arial, "Segoe UI", sans-serif' }}>
          <div style={{ maxWidth: '520px', width: '100%', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '28px', boxShadow: '0 4px 12px rgba(0, 0, 0, 0.05)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#b45309', marginBottom: '12px' }}>
              <AlertTriangle size={26} />
              <h1 style={{ fontSize: '15px', fontWeight: 'bold', margin: 0, color: '#002147' }}>
                Connection Interrupted — Examination Server Unreachable
              </h1>
            </div>
            <p style={{ fontSize: '13px', color: '#475569', lineHeight: '1.55', margin: '0 0 20px 0' }}>
              {verifyError}
            </p>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              {typeof lastVerifyActionRef.current === 'function' && (
                <button
                  type="button"
                  onClick={() => lastVerifyActionRef.current && lastVerifyActionRef.current()}
                  style={{ backgroundColor: '#002147', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '9px 18px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  Retry Connection
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  window.location.href = getReturnUrl('/home');
                }}
                style={{ backgroundColor: '#f1f5f9', color: '#1e293b', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '9px 18px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}
              >
                Return to BICS Portal
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div style={{ margin: 0, padding: 0, width: '100%', minHeight: '100vh', backgroundColor: '#e6e6e6', fontFamily: 'Arial, "Segoe UI", sans-serif', boxSizing: 'border-box' }}>
        <div className="header-bar" style={{ backgroundColor: '#505050', color: '#ffffff', fontSize: '20px', fontWeight: 'normal', padding: '10px 20px' }}>
          Server Error
        </div>
        <div className="main-container" style={{ margin: '15px 20px', backgroundColor: '#ffffff', border: '1px solid #d4d4d4', padding: '12px' }}>
          <div className="error-card" style={{ border: '1px solid #dcdcdc', padding: '12px 16px', backgroundColor: '#ffffff' }}>
            <h1 className="error-title" style={{ color: '#cc0000', fontSize: '16px', fontWeight: 'bold', margin: '0 0 6px 0' }}>
              403 - Forbidden: Access is denied.
            </h1>
            <p className="error-message" style={{ color: '#000000', fontSize: '13px', fontWeight: 'bold', margin: 0 }}>
              {verifyError}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const renderFlowView = () => {
    // VIEW: Login Page
    if (flow === 'verify_login') {
      return (
        <VerifyLoginView
          candidate={candidate}
          handleLoginToTest={handleLoginToTest}
        />
      );
    }

    // VIEW: Lobby Loading Effect
    if (flow === 'lobby_loading') {
      return (
        <LobbyLoadingView
          lobbyMessage={lobbyMessage}
        />
      );
    }

    // VIEW: Step 2 - Terms and Conditions & Undertaking
    if (flow === 'terms_conditions') {
      return (
        <div key={flow} className="bics-view-transition">
          <TermsConditionsView
            test={test}
            candidate={candidate}
            consentRulesChecked={consentRulesChecked}
            setConsentRulesChecked={setConsentRulesChecked}
            consentProctoringChecked={consentProctoringChecked}
            setConsentProctoringChecked={setConsentProctoringChecked}
            onProceedToSystemChecks={() => {
              const nowIso = new Date().toISOString();
              consentAcceptedTimeRef.current = nowIso;
              if (typeof window !== 'undefined') {
                sessionStorage.setItem('bics_consent_accepted_at', nowIso);
              }
              setFlow('system_checks');
            }}
          />
        </div>
      );
    }

    // VIEW: Step 3 - System & Hardware Compatibility Checks
    if (flow === 'system_checks') {
      return (
        <div key={flow} className="bics-view-transition">
          <SystemChecksView
            test={test}
            candidate={candidate}
            securityMetadata={securityMetadata}
            multiDisplayDetected={multiDisplayDetected}
            isFullscreen={isFullscreen}
            isFocused={isFocused}
            webcamGranted={webcamGranted}
            micGranted={micGranted}
            isAuthorizingMedia={isAuthorizingMedia}
            mediaPermissionError={mediaPermissionError}
            systemChecksCompleted={systemChecksCompleted}
            onCompleteSystemChecks={() => setSystemChecksCompleted(true)}
            onStartTicketReceived={(ticket) => setStartTicket(ticket)}
            handleAuthorizeCamera={handleAuthorizeCamera}
            handleLockFullscreen={handleLockFullscreen}
            onBackToTerms={() => setFlow('terms_conditions')}
            onProceedToBiometrics={() => {
              setSystemChecksCompleted(true);
              setFlow('biometric_check');
            }}
          />
        </div>
      );
    }

    // VIEW: Step 4 - Biometric & Hardware Verification Gate
    if (flow === 'biometric_check') {
      return (
        <div key={flow} className="bics-view-transition">
          <BiometricCheckView
            candidate={candidate}
            test={test}
            webcamStream={webcamStream}
            webcamGranted={webcamGranted}
            micGranted={micGranted}
            isAuthorizingMedia={isAuthorizingMedia}
            mediaPermissionError={mediaPermissionError}
            isFullscreen={isFullscreen}
            isFocused={isFocused}
            savedBiometrics={biometricsCache}
            onSaveBiometricsCache={(update) => setBiometricsCache(prev => ({ ...prev, ...update }))}
            blazefaceModelRef={blazefaceModelRef}
            handleAuthorizeCamera={handleAuthorizeCamera}
            handleLockFullscreen={handleLockFullscreen}
            onBackToSystemChecks={() => setFlow('system_checks')}
            onCompleteBiometricGate={handleCompleteBiometricGate}
          />
        </div>
      );
    }

    // VIEW: Step 5 - Guidelines & Proctoring Setup (With 1.00 min holding countdown)
    if (flow === 'guidelines_setup') {
      return (
        <div key={flow} className="bics-view-transition">
          <GuidelinesSetupView
            test={test}
            candidate={candidate}
            isFullscreen={isFullscreen}
            handleLockFullscreen={handleLockFullscreen}
            onBackToBiometrics={() => setFlow('biometric_check')}
            handleStartExam={handleStartExam}
            isStartingExam={isStartingExam}
            devModeActive={devModeActive}
          />
        </div>
      );
    }

    // VIEW: Active Proctoring Examination Workspace (Image 3 style)
    if (flow === 'active_exam') {
      return (
        <div style={{ height: '100vh', width: '100vw', overflow: 'hidden', position: 'relative', display: 'flex', flexDirection: 'column' }}>
          <ActiveExamView
            devModeActive={devModeActive}
            test={test}
            candidate={candidate}
            examTimeLeft={examTimeLeft}
            isOnline={isOnline}
            networkQuality={networkQuality}
            serverNotice={serverNotice}
            disconnectCountdown={disconnectCountdown}
            submittingExam={submittingExam}
            handleManualSubmitExam={handleManualSubmitExam}
            webcamProctorWarning={webcamProctorWarning}
            onDismissProctorWarning={() => setWebcamProctorWarning('')}
            activeProctorToasts={activeProctorToasts}
            onDismissProctorToast={(id) => removeProctorToast(id, true)}
            onNetworkDropToast={(msg) => addProctorToast('NETWORK_OFFLINE', {
              id: 'NETWORK_OFFLINE',
              title: 'Network Notice',
              message: msg,
              type: 'warning',
              persistent: true
            })}
            examVideoRef={examVideoRef}
            webcamStream={webcamStream}
            isSidebarOpen={isSidebarOpen}
            setIsSidebarOpen={setIsSidebarOpen}
            showQuestionPalette={showQuestionPalette}
            setShowQuestionPalette={setShowQuestionPalette}
            selectedQuestionIndex={selectedQuestionIndex}
            setSelectedQuestionIndex={setSelectedQuestionIndex}
            examAnswers={examAnswers}
            examAnswersRef={examAnswersRef}
            setExamAnswers={setExamAnswers}
            draftMCQ={draftMCQ}
            setDraftMCQ={handleDraftMCQChange}
            handleCodeReset={handleCodeReset}
            draftCode={draftCode}
            setDraftCode={setDraftCodeSafely}
            draftLanguage={draftLanguage}
            draftQIdx={draftQIdx}
            setDraftQIdx={setDraftQIdxSafely}
            handleLanguageChange={handleLanguageChange}
            webActiveTab={webActiveTab}
            setWebActiveTab={setWebActiveTab}
            draftHtml={draftHtml}
            setDraftHtml={setDraftHtmlSafely}
            draftCss={draftCss}
            setDraftCss={setDraftCssSafely}
            draftJs={draftJs}
            setDraftJs={setDraftJsSafely}
            consoleTab={consoleTab}
            setConsoleTab={setConsoleTab}
            isRunningCode={isRunningCode}
            handleRunCode={handleRunCode}
            runResults={runResults}
            compileError={compileError}
            handleSaveAndNext={handleSaveAndNext}
            triggerCustomConfirm={triggerCustomConfirm}
            showQuestionInfoModal={showQuestionInfoModal}
            setShowQuestionInfoModal={setShowQuestionInfoModal}
            showWarningModal={showWarningModal}
            setShowWarningModal={setWarningModalWithReset}
            proctoringWarnings={proctoringWarnings}
            customModal={customModal}
            setCustomModal={setCustomModal}
            suppressCustomModal={true}
            isFullWebStudioOpen={isFullWebStudioOpen}
            setIsFullWebStudioOpen={setIsFullWebStudioOpen}
            webStudioViewportMode={webStudioViewportMode}
            setWebStudioViewportMode={setWebStudioViewportMode}
            webStudioConsoleOpen={webStudioConsoleOpen}
            setWebStudioConsoleOpen={setWebStudioConsoleOpen}
            webConsoleLogs={webConsoleLogs}
            setWebConsoleLogs={setWebConsoleLogs}
            saveServerDraft={saveServerDraft}
            activeQuestionBtnRef={activeQuestionBtnRef}
            navTrackRef={navTrackRef}
            setTest={setTest}
            onClipboardAttempt={handleClipboardAttempt}
          />
        </div>
      );
    }

    // VIEW: Emergency Incident Report Form (EIRF) Filing Terminal
    if (flow === 'eirf_form') {
      return (
        <div style={{ minHeight: '100vh', width: '100%', position: 'relative', backgroundColor: '#f8fafc' }}>
          <EirfFormView
            eirfDetails={eirfDetails}
            eirfDeclarationChecked={eirfDeclarationChecked}
            setEirfDeclarationChecked={setEirfDeclarationChecked}
            eirfExplanation={eirfExplanation}
            setEirfExplanation={setEirfExplanation}
            eirfPrimaryCause={eirfPrimaryCause}
            eirfAckUnderstand={eirfAckUnderstand}
            setEirfAckUnderstand={setEirfAckUnderstand}
            eirfWarningCount={eirfWarningCount}
            setEirfWarningCount={setEirfWarningCount}
            eirfTabReason={eirfTabReason}
            setEirfTabReason={setEirfTabReason}
            eirfFullscreenReason={eirfFullscreenReason}
            setEirfFullscreenReason={setEirfFullscreenReason}
            eirfInterruptions={eirfInterruptions}
            setEirfInterruptions={setEirfInterruptions}
            eirfPeripherals={eirfPeripherals}
            setEirfPeripherals={setEirfPeripherals}
            submittingEirf={submittingEirf}
            setSubmittingEirf={setSubmittingEirf}
            eirfErrorMessage={eirfErrorMessage}
            setEirfErrorMessage={setEirfErrorMessage}
            eirfSuccessMessage={eirfSuccessMessage}
            setEirfSuccessMessage={setEirfSuccessMessage}
            isSubmitBtnHovered={isSubmitBtnHovered}
            setIsSubmitBtnHovered={setIsSubmitBtnHovered}
            loadEirfDetails={loadEirfDetails}
          />
        </div>
      );
    }

    // VIEW: Evaluated Answer Sheet Verification Review (Long vertically scrollable paper)
    if (flow === 'verification_review') {
      return (
        <div style={{ height: '100vh', width: '100vw', overflowY: 'auto', overflowX: 'hidden', position: 'relative' }}>
          <VerificationReviewView
            candidate={candidate}
            test={test}
            submission={submission}
            webDevPreviewTabs={webDevPreviewTabs}
            setWebDevPreviewTabs={setWebDevPreviewTabs}
            verificationInstructionsModalOpen={verificationInstructionsModalOpen}
            setVerificationInstructionsModalOpen={setVerificationInstructionsModalOpen}
            verificationConsentChecked={verificationConsentChecked}
            setVerificationConsentChecked={setVerificationConsentChecked}
            handleOpenObjectionModal={handleOpenObjectionModal}
            objectionModal={objectionModal}
            setObjectionModal={setObjectionModal}
            handleCloseObjectionModal={handleCloseObjectionModal}
            handleCopyObjectionId={handleCopyObjectionId}
            handleObjectionFileUpload={handleObjectionFileUpload}
            handleSubmitObjection={handleSubmitObjection}
          />
        </div>
      );
    }

    // VIEW: Submission Complete screen
    if (flow === 'finished') {
      return (
        <FinishedView
          finishedStep={finishedStep}
          setFinishedStep={setFinishedStep}
          submission={submission}
          hasPendingSubmit={hasPendingSubmit}
          setHasPendingSubmit={setHasPendingSubmit}
          isOnline={isOnline}
          syncStatus={syncStatus}
          setSyncStatus={setSyncStatus}
          triggerCustomAlert={triggerCustomAlert}
        />
      );
    }

    return null;
  };

  return (
    <>
      {renderFlowView()}
      <CustomAlertModal customModal={customModal} setCustomModal={setCustomModal} />
      <ExamBiosModal
        isOpen={isBiosOpen}
        onClose={handleCloseBios}
        candidate={candidate}
        test={test}
        submission={submission}
        examTimeLeft={examTimeLeft}
        answers={examAnswersRef.current || examAnswers}
        questions={test?.questions || []}
        activeDraft={{
          qIndex: selectedQuestionIndex,
          draftMCQ: draftMCQRef.current ?? draftMCQ,
          draftCode: draftCodeRef.current ?? draftCode,
          draftLanguage: draftLanguageRef.current ?? draftLanguage,
          draftHtml: draftHtmlRef.current ?? draftHtml,
          draftCss: draftCssRef.current ?? draftCss,
          draftJs: draftJsRef.current ?? draftJs
        }}
        apiBase={API_BASE}
        authToken={getActiveAuthToken()}
        examToken={getActiveExamToken()}
        onUnauthorizedAccess={handleBiosUnauthorizedAccess}
        onAuthorizedAccess={handleBiosAuthorizedAccess}
        onBeforeInvigilatorAction={handleBeforeInvigilatorAction}
        onForceSyncAnswers={handleForceSyncAnswersFromBios}
      />
    </>
  );
}

export default function App() {
  return (
    <ExamErrorBoundary>
      <AppContent />
    </ExamErrorBoundary>
  );
}