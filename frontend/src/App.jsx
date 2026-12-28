import Header from './components/Header';
import Sidebar from './components/Sidebar';
import LedgerUploadForm from './components/LedgerUploadForm';
import RichText from './components/RichText';
import StudentProctorDashboard from './components/StudentProctorDashboard';
import { formatMediaUrl } from './utils/media';

import NotFound from './pages/NotFound';
import Login from './pages/Login';
import HomeDashboard from './pages/HomeDashboard';
import StudentRegistration from './pages/StudentRegistration';
import StudentInfo from './pages/StudentInfo';
import ExaminationScheduleView from './pages/ExaminationScheduleView';
import DigitalAttendanceView from './pages/DigitalAttendanceView';
import LecturesView, { extractYouTubeId } from './pages/LecturesView';
import MaterialsView from './pages/MaterialsView';
import OnlineTestsView from './pages/OnlineTestsView';
import SubmissionsView from './pages/SubmissionsView';
import HallTicketView from './pages/HallTicketView';
import SubmissionsVerificationView from './pages/SubmissionsVerificationView';
import CounterfoilView from './pages/CounterfoilView';
import SupportTicketView from './pages/SupportTicketView';
import CourseFeedbackView from './pages/CourseFeedbackView';
import StudentCoC from './pages/StudentCoC';
import ExitFormView from './pages/ExitFormView';
import ChangePassword from './pages/ChangePassword';
import StudentObjectionsView from './pages/StudentObjectionsView';
import StudentResultsView from './pages/StudentResultsView';
import StudentTranscriptsView from './pages/StudentTranscriptsView';
import TranscriptVerifyView from './pages/TranscriptVerifyView';
import StudentBacklogsView from './pages/StudentBacklogsView';

import AdminDashboard from './pages/admin/AdminDashboard';
import AdminCandidates from './pages/admin/AdminCandidates';
import AdminCoursework from './pages/admin/AdminCoursework';
import AdminCoursesManager from './pages/admin/AdminCoursesManager';
import AdminTests from './pages/admin/AdminTests';
import AdminLogs from './pages/admin/AdminLogs';
import AdminProctoring from './pages/admin/AdminProctoring';
import AdminTickets from './pages/admin/AdminTickets';
import AdminSubmissions from './pages/admin/AdminSubmissions';
import AdminObjections from './pages/admin/AdminObjections';
import AdminRecycleBin from './pages/admin/AdminRecycleBin';
import AdminAttendance from './pages/admin/AdminAttendance';
import AdminCounterfoilView from './pages/admin/AdminCounterfoilView';
import AdminMarksLedger from './pages/admin/AdminMarksLedger';
import AdminResults from './pages/admin/AdminResults';
import AdminTranscripts from './pages/admin/AdminTranscripts';
import AdminBacklogsReEse from './pages/admin/AdminBacklogsReEse';
import AdminDatabaseViewer from './pages/admin/AdminDatabaseViewer';
import AdminEmails from './pages/admin/AdminEmails';
import AdminKataManager from './pages/admin/AdminKataManager';
import AdminMediaDrive from './pages/admin/AdminMediaDrive';
import AdminSystemHealth from './pages/admin/AdminSystemHealth';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { API_BASE, getAuthToken, setAuthToken, clearAuthToken, safeReadJson } from './api/client';
import { 
  Menu, X, Bell, User, Lock, LogOut, ChevronDown, ChevronRight, 
  Upload, FileText, CheckCircle, AlertTriangle, HelpCircle, Calendar, ShieldAlert,
  Key, Video, BookOpen, ClipboardList, Settings, Users,
  GraduationCap, MessageSquare, Loader2, Clock, XCircle, Image, FileEdit, Activity,
  Volume2, VolumeX, Eye, Play, Pause, RefreshCw, Trash2, Ticket, Mail, LifeBuoy,
  Check, Plus, Code, Home, Phone, Layers, Printer, ExternalLink, Download, Flag, RotateCcw
} from 'lucide-react';
import Editor from '@monaco-editor/react';

const isStudentRole = (role) => role === 'student' || role === 'candidate';

class PortalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[PORTAL_ERROR_BOUNDARY]: Uncaught render error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#f1f5f9', padding: '24px' }}>
          <div className="cf-card" style={{ maxWidth: '520px', width: '100%', padding: '28px', margin: 0, textAlign: 'center', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '14px', color: '#d97706' }}>
              <AlertTriangle size={40} />
            </div>
            <h2 style={{ fontSize: '13pt', color: '#002147', margin: '0 0 10px 0', fontWeight: 'bold' }}>
              Portal Recovery Mode
            </h2>
            <p style={{ fontSize: '9.5pt', color: '#475569', lineHeight: '1.6', marginBottom: '20px' }}>
              An unexpected display issue occurred while loading this page. Your session data is safe.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="cf-btn-primary"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                  window.location.href = '/main/home';
                }}
              >
                Return to Home
              </button>
              <button
                type="button"
                className="cf-btn-secondary"
                onClick={() => window.location.reload()}
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function PortalDataStateCard({ title = 'Synchronizing Portal Data', loading = false, error = '', message = 'Loading required portal data...', onRetry }) {
  return (
    <div className="cf-card">
      <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <RefreshCw size={15} className={loading ? 'spin-smooth' : ''} style={{ color: '#3b5998' }} />
        <span>{title}</span>
      </div>
      {error ? (
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', flexDirection: 'column', gap: '10px', alignItems: 'flex-start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 'bold' }}>
            <AlertTriangle size={16} />
            <span>Connection Issue</span>
          </div>
          <p style={{ margin: 0, fontSize: '9.5pt', lineHeight: '1.5' }}>{error}</p>
          {typeof onRetry === 'function' && (
            <button type="button" className="cf-btn-primary" onClick={onRetry} disabled={loading}>
              {loading ? 'Reconnecting...' : 'Retry Connection'}
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '22px 12px', color: '#475569', fontSize: '9.5pt' }}>
          <Loader2 size={18} className="spinner" style={{ color: '#3b5998', flexShrink: 0 }} />
          <span>{message}</span>
        </div>
      )}
    </div>
  );
}

const COURSES_LIST = [
  "R526CS01T - Introduction to Computer Science",
  "R526CS02T - Programming Fundamentals with C++",
  "R526CS03T - Basics of Web Development",
  "R526CS04T - Mathematical Thinking",
  "R526CS02L - Programming Fundamentals with C++ Lab",
  "R526CS03L - Basics of Web Development Lab"
];

const PATH_TO_VIEW_MAP = {
  '/': 'login',
  '': 'login',
  '/login': 'login',
  '/main': 'login',
  '/main/login': 'login',
  '/home': 'announcements',
  '/main/home': 'announcements',
  '/student/course-registration': 'register',
  '/main/student/course-registration': 'register',
  '/student/information': 'info',
  '/main/student/information': 'info',
  '/student/coc': 'conduct',
  '/main/student/coc': 'conduct',
  '/student/information/change-password': 'changepassword',
  '/main/student/information/change-password': 'changepassword',
  '/coursework/lectures': 'lectures',
  '/main/coursework/lectures': 'lectures',
  '/lectures': 'lectures',
  '/main/lectures': 'lectures',
  '/coursework/materials': 'materials',
  '/main/coursework/materials': 'materials',
  '/coursework/online-tests': 'tests',
  '/main/coursework/online-tests': 'tests',
  '/submissions/classroom': 'submissions',
  '/main/submissions/classroom': 'submissions',
  '/submissions/verification': 'verification',
  '/main/submissions/verification': 'verification',
  '/submissions/objections': 'objections',
  '/main/submissions/objections': 'objections',
  '/submissions/counterfoil': 'counterfoil',
  '/main/submissions/counterfoil': 'counterfoil',
  '/examination/attendance': 'attendance',
  '/main/examination/attendance': 'attendance',
  '/examination/schedule': 'attendance',
  '/main/examination/schedule': 'attendance',
  '/examination/hall-ticket': 'hallticket',
  '/main/examination/hall-ticket': 'hallticket',
  '/examination/objections': 'objections',
  '/main/examination/objections': 'objections',
  '/examination/counterfoil': 'counterfoil',
  '/main/examination/counterfoil': 'counterfoil',
  '/support/ticket': 'contact',
  '/main/support/ticket': 'contact',
  '/support/feedback/general': 'contact',
  '/main/support/feedback/general': 'contact',
  '/support/feedback': 'midsem',
  '/main/support/feedback': 'midsem',
  '/exit/form': 'exit',
  '/main/exit/form': 'exit',
  '/student/results': 'results',
  '/main/student/results': 'results',
  '/academic/results': 'results',
  '/main/academic/results': 'results',
  '/student/transcripts': 'transcripts',
  '/main/student/transcripts': 'transcripts',
  '/student/backlogs': 'backlogs',
  '/main/student/backlogs': 'backlogs',
  '/admin/dashboard': 'admin',
  '/main/admin/dashboard': 'admin',
  '/admin/candidates': 'admin_candidates',
  '/admin/attendance': 'admin_attendance',
  '/admin/coursework': 'admin_coursework',
  '/admin/courses': 'admin_courses',
  '/main/admin/courses': 'admin_courses',
  '/admin/logs': 'admin_logs',
  '/admin/proctoring': 'admin_proctoring',
  '/admin/tickets': 'admin_tickets',
  '/admin/submissions': 'admin_submissions',
  '/admin/tests': 'admin_tests',
  '/admin/objections': 'admin_objections',
  '/admin/recyclebin': 'admin_recyclebin',
  '/admin/counterfoil': 'admin_counterfoil',
  '/admin/marks-ledger': 'admin_marks_ledger',
  '/admin/results': 'admin_results',
  '/main/admin/results': 'admin_results',
  '/admin/transcripts': 'admin_transcripts',
  '/main/admin/transcripts': 'admin_transcripts',
  '/admin/backlogs': 'admin_backlogs',
  '/main/admin/backlogs': 'admin_backlogs',
  '/admin/database': 'admin_database',
  '/admin/emails': 'admin_emails',
  '/admin/media': 'admin_media',
  '/main/admin/media': 'admin_media',
  '/admin/system-health': 'admin_system_health',
  '/main/admin/system-health': 'admin_system_health',
  '/admin/kata': 'admin_kata'
};

// Helper component to render KaTeX math expressions + basic bold/italics/code markdown
function parseJwtExp(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(base64));
    return json.exp ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

function parseJwtUser(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (payload && (payload.username || payload.id || payload.role)) {
      return {
        id: payload.id || payload.userId || payload.username,
        username: payload.username || payload.name || payload.id,
        role: payload.role || 'student',
        name: payload.name || payload.fullName || payload.username
      };
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeRedirectTarget(target) {
  if (!target || typeof target !== 'string') return null;
  let trimmed = target.trim();
  try {
    while (trimmed.startsWith('%2F') || trimmed.startsWith('%2f') || trimmed.includes('%2F') || trimmed.includes('%2f')) {
      const next = decodeURIComponent(trimmed);
      if (next === trimmed) break;
      trimmed = next;
    }
  } catch (e) {}

  // Unwrap nested redirects (e.g. /login?redirect=/workspace/... or /main/login?redirect=/workspace/...)
  while (trimmed.includes('redirect=')) {
    try {
      const dummyUrl = new URL(trimmed.startsWith('http') ? trimmed : `http://dummy.local${trimmed.startsWith('/') ? '' : '/'}${trimmed}`);
      const inner = dummyUrl.searchParams.get('redirect') || dummyUrl.searchParams.get('returnUrl');
      if (inner && inner !== trimmed) {
        trimmed = inner.trim();
        try { trimmed = decodeURIComponent(trimmed); } catch (e) {}
      } else {
        break;
      }
    } catch (e) {
      break;
    }
  }

  const lower = trimmed.toLowerCase();
  if (
    !trimmed ||
    lower.includes('logout') ||
    lower.includes('clean=1') ||
    lower === '/' ||
    lower === '/login' ||
    lower === '/main' ||
    lower === '/main/login' ||
    lower.startsWith('/login') ||
    lower.startsWith('/main/login') ||
    lower.startsWith('/?redirect=/login')
  ) {
    return null;
  }
  return trimmed;
}

function PortalApp() {
  const toLocalISOString = (dateOrStr) => {
    if (!dateOrStr) return '';
    const date = new Date(dateOrStr);
    if (isNaN(date.getTime())) return '';
    const offset = date.getTimezoneOffset();
    const localDate = new Date(date.getTime() - (offset * 60 * 1000));
    return localDate.toISOString().substring(0, 16);
  };

  const handleLogoutRef = useRef(null);

  // Synchronous storage purge on clean=1 or /logout URL before any state initialization
  if (typeof window !== 'undefined') {
    const isClean = window.location.search.includes('clean=1') || window.location.pathname.includes('/logout');
    if (isClean) {
      clearAuthToken();
      try {
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
        localStorage.removeItem('kata_handle');
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
    }
  }

  const [user, setUser] = useState(() => {
    try {
      const isClean = typeof window !== 'undefined' && (window.location.search.includes('clean=1') || window.location.pathname.includes('/logout'));
      if (isClean) return null;

      // Check if URL has incoming authToken (e.g. returning from OT terminal)
      let token = null;
      if (typeof window !== 'undefined') {
        try {
          const sp = new URLSearchParams(window.location.search);
          const urlAuth = sp.get('authToken') || sp.get('jwt');
          if (urlAuth && urlAuth.startsWith('eyJ')) {
            const derivedFromUrl = parseJwtUser(urlAuth);
            if (derivedFromUrl) {
              setAuthToken(urlAuth, true);
              const exp = parseJwtExp(urlAuth) || (Date.now() + 24 * 60 * 60 * 1000);
              localStorage.setItem('bics_session', JSON.stringify({ user: derivedFromUrl, expiry: exp }));
              sessionStorage.setItem('bics_session', JSON.stringify({ user: derivedFromUrl, expiry: exp }));
              // Cleanly strip authToken from query params without reloading
              sp.delete('authToken');
              sp.delete('jwt');
              const cleanSearch = sp.toString() ? `?${sp.toString()}` : '';
              const cleanUrl = window.location.pathname + cleanSearch + (window.location.hash || '');
              window.history.replaceState({}, document.title, cleanUrl);
              return derivedFromUrl;
            }
          }
        } catch (_) {}
      }

      if (!token) {
        token = getAuthToken();
      }
      if (!token) return null;

      const expMs = parseJwtExp(token);
      if (expMs && Date.now() >= expMs) {
        clearAuthToken();
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
        return null;
      }

      const stored = localStorage.getItem('bics_session');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.user && (!parsed.expiry || Date.now() < parsed.expiry)) {
          // Cross-validate: session role must match the JWT decoded role
          // Prevents stale admin sessions from leaking when a new user logs in
          const derivedForCheck = parseJwtUser(token);
          if (derivedForCheck && parsed.user.role !== derivedForCheck.role) {
            // Role mismatch — update session to match the active token rather than wiping the valid token
            localStorage.setItem('bics_session', JSON.stringify({ user: derivedForCheck, expiry: parsed.expiry }));
            return derivedForCheck;
          } else {
            return parsed.user;
          }
        } else {
          localStorage.removeItem('bics_session');
        }
      }
      const temp = sessionStorage.getItem('bics_session');
      if (temp) {
        const parsed = JSON.parse(temp);
        if (parsed?.user) {
          const derivedForCheck = parseJwtUser(token);
          if (derivedForCheck && parsed.user.role !== derivedForCheck.role) {
            sessionStorage.removeItem('bics_session');
            return derivedForCheck;
          } else {
            return parsed.user;
          }
        }
      }

      // Synchronously decode user from valid token so user is never null on frame 0
      const derived = parseJwtUser(token);
      if (derived) return derived;
    } catch (e) {
      console.error(e);
    }
    return null;
  });
  const [studentProfile, setStudentProfile] = useState(null); // Full candidate details
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [ledgerQrData, setLedgerQrData] = useState(null);
  const [systemConfig, setSystemConfig] = useState(null);
  const [dynamicCourses, setDynamicCourses] = useState([]);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState('');
  const [activeTestsLoading, setActiveTestsLoading] = useState(false);
  const [activeTestsError, setActiveTestsError] = useState('');
  const [submittedTestsLoading, setSubmittedTestsLoading] = useState(false);
  const [submittedTestsError, setSubmittedTestsError] = useState('');
  
  // Navigation & recovery refs
  const location = useLocation();
  const navigate = useNavigate();
  const isRedirectingRef = useRef(false);
  const isLoggingOutRef = useRef(false);
  const redirectSafetyTimerRef = useRef(null);
  const enterTestSafetyTimerRef = useRef(null);
  const lastFetchedUserIdRef = useRef(null);
  const lastWakeSyncAtRef = useRef(0);
  const lastSessionVerifyAtRef = useRef(0);
  const wakeSyncRef = useRef(null);

  const [view, setViewState] = useState(() => {
    const isClean = typeof window !== 'undefined' && (window.location.search.includes('clean=1') || window.location.pathname.includes('/logout'));
    if (isClean) return 'login';

    if (location.pathname.includes('/verify-transcript/')) {
      return 'verify_transcript';
    }

    const norm = location.pathname.startsWith('/main/') ? location.pathname.replace(/^\/main/, '') : location.pathname;
    const matched = PATH_TO_VIEW_MAP[location.pathname] !== undefined ? PATH_TO_VIEW_MAP[location.pathname] : PATH_TO_VIEW_MAP[norm];

    // If user is already authenticated and lands on login or root routes, initialize view directly to their home dashboard
    if (user && (matched === 'login' || location.pathname === '/' || location.pathname === '/main' || location.pathname === '/login' || location.pathname === '/main/login')) {
      return user.role === 'admin' ? 'admin' : 'announcements';
    }

    return matched !== undefined ? matched : 'not_found';
  });

  const viewToPathMap = {
    login: '/login',
    announcements: '/home',
    register: '/student/course-registration',
    info: '/student/information',
    conduct: '/student/coc',
    changepassword: '/student/information/change-password',
    lectures: '/coursework/lectures',
    materials: '/coursework/materials',
    tests: '/coursework/online-tests',
    onlinetest: '/coursework/online-tests',
    submissions: '/submissions/classroom',
    verification: '/submissions/verification',
    objections: '/submissions/objections',
    counterfoil: '/examination/counterfoil',
    attendance: '/examination/attendance',
    schedule: '/examination/attendance',
    hallticket: '/examination/hall-ticket',
    contact: '/support/ticket',
    midsem: '/support/feedback',
    endsem: '/support/feedback',
    exit: '/exit/form',
    results: '/student/results',
    transcripts: '/student/transcripts',
    backlogs: '/student/backlogs',
    admin: '/admin/dashboard',
    admin_candidates: '/admin/candidates',
    admin_attendance: '/admin/attendance',
    admin_coursework: '/admin/coursework',
    admin_courses: '/admin/courses',
    admin_logs: '/admin/logs',
    admin_proctoring: '/admin/proctoring',
    admin_tickets: '/admin/tickets',
    admin_submissions: '/admin/submissions',
    admin_tests: '/admin/tests',
    admin_objections: '/admin/objections',
    admin_recyclebin: '/admin/recyclebin',
    admin_counterfoil: '/admin/counterfoil',
    admin_marks_ledger: '/admin/marks-ledger',
    admin_results: '/admin/results',
    admin_transcripts: '/admin/transcripts',
    admin_backlogs: '/admin/backlogs',
    admin_database: '/admin/database',
    admin_emails: '/admin/emails',
    admin_media: '/admin/media',
    admin_system_health: '/admin/system-health',
    admin_kata: '/admin/kata'
  };

  const setView = (newView) => {
    setViewState(newView);
    const targetPath = viewToPathMap[newView];
    if (targetPath) {
      if (newView === 'lectures') {
        const vId = selectedLecture ? (selectedLecture.youtubeId || (selectedLecture.youtubeUrl ? extractYouTubeId(selectedLecture.youtubeUrl) : '')) : '';
        const targetUrl = vId ? `/coursework/lectures?v=${vId}` : '/coursework/lectures';
        navigate(targetUrl);
      } else {
        // Strip any query parameters when navigating to any non-lectures view
        navigate(targetPath);
      }
    }
  };

  const checkRolePermission = (targetView, role) => {
    if (targetView === 'login') return true;
    if (targetView === 'changepassword') return true;
    if (role === 'admin') {
      return ['admin', 'admin_candidates', 'admin_attendance', 'admin_coursework', 'admin_courses', 'admin_tests', 'admin_logs', 'admin_database', 'admin_emails', 'admin_media', 'admin_system_health', 'admin_proctoring', 'admin_tickets', 'admin_submissions', 'admin_objections', 'admin_recyclebin', 'admin_counterfoil', 'admin_marks_ledger', 'admin_results', 'admin_transcripts', 'admin_backlogs', 'admin_kata'].includes(targetView);
    }
    if (isStudentRole(role)) {
      return ['announcements', 'register', 'info', 'conduct', 'attendance', 'schedule', 'hallticket', 'verification', 'counterfoil', 'objections', 'contact', 'midsem', 'endsem', 'exit', 'results', 'transcripts', 'backlogs', 'onlinetest', 'onlinetest_setup', 'lectures', 'materials', 'tests', 'submissions'].includes(targetView);
    }
    return false;
  };

  const handlePostLoginRedirect = (userObj, token) => {
    if (redirectSafetyTimerRef.current) {
      clearTimeout(redirectSafetyTimerRef.current);
      redirectSafetyTimerRef.current = null;
    }

    let targetRedirect = null;
    try {
      targetRedirect = sessionStorage.getItem('bics_redirect_url') || localStorage.getItem('bics_redirect_url');
    } catch (e) {}

    if (!targetRedirect) {
      const queryParams = new URLSearchParams(window.location.search);
      targetRedirect = queryParams.get('redirect') || queryParams.get('returnUrl');
    }

    const defaultRoleView = userObj?.role === 'admin' ? 'admin' : 'announcements';
    const defaultRolePath = userObj?.role === 'admin' ? '/admin/dashboard' : '/home';

    if (!targetRedirect || typeof targetRedirect !== 'string') {
      try {
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      isRedirectingRef.current = true;
      setLoadingMessage("Opening portal...");
      setViewState(defaultRoleView);
      navigate(defaultRolePath, { replace: true });
      setTimeout(() => {
        isRedirectingRef.current = false;
        setAuthLoading(false);
        setLoadingMessage('');
      }, 300);
      return;
    }

    const cleanRedirect = sanitizeRedirectTarget(targetRedirect);
    if (!cleanRedirect) {
      try {
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      isRedirectingRef.current = true;
      setLoadingMessage("Opening portal...");
      setViewState(defaultRoleView);
      navigate(defaultRolePath, { replace: true });
      setTimeout(() => {
        isRedirectingRef.current = false;
        setAuthLoading(false);
        setLoadingMessage('');
      }, 300);
      return;
    }

    // Circuit breaker to halt rapid bouncing on redirect targets
    try {
      const now = Date.now();
      const lastTs = parseInt(sessionStorage.getItem('bics_portal_redirect_ts') || '0', 10);
      let loopCount = parseInt(sessionStorage.getItem('bics_portal_redirect_count') || '0', 10);
      if (now - lastTs < 3000) {
        loopCount += 1;
      } else {
        loopCount = 1;
      }
      sessionStorage.setItem('bics_portal_redirect_ts', String(now));
      sessionStorage.setItem('bics_portal_redirect_count', String(loopCount));

      if (loopCount > 3) {
        console.warn('[CircuitBreaker] Rapid post-login redirect loop detected. Halting at home dashboard.');
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
        isRedirectingRef.current = true;
        setLoadingMessage("Opening portal...");
        setViewState(defaultRoleView);
        navigate(defaultRolePath, { replace: true });
        setTimeout(() => {
          isRedirectingRef.current = false;
          setAuthLoading(false);
          setLoadingMessage('');
        }, 300);
        return;
      }
    } catch (e) {}

    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

    // A. Athenaeum & Workspace URL Redirection (handles both local port 5175 and production proxy /athenaeum/* or /workspace/*)
    if (cleanRedirect.includes('/athenaeum') || cleanRedirect.includes('/workspace')) {
      try {
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      isRedirectingRef.current = true;
      setLoadingMessage("Opening Athenaeum...");

      let wsPath = cleanRedirect;
      if (cleanRedirect.includes('/athenaeum')) {
        const wsIdx = cleanRedirect.indexOf('/athenaeum');
        wsPath = cleanRedirect.slice(wsIdx);
      } else {
        const wsIdx = cleanRedirect.indexOf('/workspace');
        wsPath = cleanRedirect.slice(wsIdx).replace(/^\/workspace/, '/athenaeum');
      }
      if (wsPath === '/athenaeum' || wsPath === '/athenaeum/' || wsPath === '/workspace' || wsPath === '/workspace/') {
        wsPath = '/athenaeum/kata';
      }
      try {
        const dummyUrl = new URL(wsPath, 'http://dummy.local');
        dummyUrl.searchParams.delete('authToken');
        dummyUrl.searchParams.delete('token');
        wsPath = dummyUrl.pathname + (dummyUrl.search ? dummyUrl.search : '') + dummyUrl.hash;
      } catch (e) {}

      const authToken = token || getAuthToken() || '';
      let finalWsUrl = isLocal ? `http://localhost:5175${wsPath}` : wsPath;
      if (authToken) {
        const sep = finalWsUrl.includes('?') ? '&' : '?';
        finalWsUrl = `${finalWsUrl}${sep}authToken=${encodeURIComponent(authToken)}`;
      }
      redirectSafetyTimerRef.current = setTimeout(() => {
        isRedirectingRef.current = false;
        setAuthLoading(false);
        setLoadingMessage('');
      }, 10000);
      window.location.replace(finalWsUrl);
      return;
    }

    // B. Assessment Exam URL Redirection (Strict /assessment routes)
    if (cleanRedirect.includes('/assessment') || cleanRedirect.includes('/terminal')) {
      try {
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      isRedirectingRef.current = true;
      setLoadingMessage("Opening Assessment Portal...");

      const termIdx = cleanRedirect.includes('/assessment') ? cleanRedirect.indexOf('/assessment') : cleanRedirect.indexOf('/terminal');
      let termPath = cleanRedirect.slice(termIdx).replace(/^\/terminal/, '/assessment');
      try {
        const dummyUrl = new URL(termPath, 'http://dummy.local');
        dummyUrl.searchParams.delete('authToken');
        termPath = dummyUrl.pathname + (dummyUrl.search ? dummyUrl.search : '') + dummyUrl.hash;
      } catch (e) {}

      const authToken = token || getAuthToken() || '';
      let finalTermUrl = isLocal ? `http://localhost:5174${termPath}` : termPath;
      if (authToken) {
        const sep = finalTermUrl.includes('?') ? '&' : '?';
        finalTermUrl = `${finalTermUrl}${sep}authToken=${encodeURIComponent(authToken)}`;
      }
      redirectSafetyTimerRef.current = setTimeout(() => {
        isRedirectingRef.current = false;
        setAuthLoading(false);
        setLoadingMessage('');
      }, 10000);
      window.location.replace(finalTermUrl);
      return;
    }

    // C. Main Portal URL Redirection
    let pathname = cleanRedirect;
    let search = '';
    let hash = '';
    try {
      if (cleanRedirect.startsWith('http://') || cleanRedirect.startsWith('https://')) {
        const parsed = new URL(cleanRedirect);
        pathname = parsed.pathname;
        search = parsed.search;
        hash = parsed.hash;
      } else {
        const qIdx = cleanRedirect.indexOf('?');
        const hIdx = cleanRedirect.indexOf('#');
        if (qIdx !== -1) {
          pathname = cleanRedirect.slice(0, qIdx);
          search = hIdx !== -1 ? cleanRedirect.slice(qIdx, hIdx) : cleanRedirect.slice(qIdx);
        } else if (hIdx !== -1) {
          pathname = cleanRedirect.slice(0, hIdx);
        }
        if (hIdx !== -1) {
          hash = cleanRedirect.slice(hIdx);
        }
      }
    } catch (e) {
      pathname = cleanRedirect;
    }

    const norm = pathname.replace(/^\/main/, '') || '/';
    const matched = PATH_TO_VIEW_MAP[pathname] !== undefined ? PATH_TO_VIEW_MAP[pathname] : (PATH_TO_VIEW_MAP[norm] !== undefined ? PATH_TO_VIEW_MAP[norm] : undefined);

    try {
      sessionStorage.removeItem('bics_redirect_url');
      localStorage.removeItem('bics_redirect_url');
    } catch (e) {}

    if (matched && matched !== 'not_found' && matched !== 'login' && checkRolePermission(matched, userObj?.role)) {
      isRedirectingRef.current = true;
      setLoadingMessage("Loading portal...");
      setViewState(matched);
      const relativeTarget = (norm.startsWith('/') ? norm : '/' + norm) + search + hash;
      navigate(relativeTarget, { replace: true });
      setTimeout(() => {
        isRedirectingRef.current = false;
        setAuthLoading(false);
        setLoadingMessage('');
      }, 300);
      return;
    }

    // Fallback if not matched or unauthorized
    isRedirectingRef.current = true;
    setLoadingMessage("Loading portal...");
    setViewState(defaultRoleView);
    navigate(defaultRolePath, { replace: true });
    setTimeout(() => {
      isRedirectingRef.current = false;
      setAuthLoading(false);
      setLoadingMessage('');
    }, 300);
  };

  useEffect(() => {
    if (isRedirectingRef.current) {
      return;
    }

    if (location.pathname.includes('/verify-transcript/')) {
      return;
    }

    // 1. Strictly strip ?v= query parameter if user is on any non-lectures route
    if (location.pathname !== '/coursework/lectures' && location.pathname !== '/main/coursework/lectures') {
      if (location.search && new URLSearchParams(location.search).has('v')) {
        navigate(location.pathname, { replace: true });
      }
    }
    // 2. Automatically rewrite shortcut /lectures to /coursework/lectures
    if (location.pathname === '/lectures' || location.pathname === '/main/lectures') {
      navigate('/coursework/lectures' + location.search, { replace: true });
      return;
    }

    const norm = location.pathname.startsWith('/main/') ? location.pathname.replace(/^\/main/, '') : location.pathname;
    const matched = PATH_TO_VIEW_MAP[location.pathname] !== undefined ? PATH_TO_VIEW_MAP[location.pathname] : PATH_TO_VIEW_MAP[norm];
    const nextView = matched !== undefined ? matched : 'not_found';

    const isLoginPath = location.pathname === '/login' || 
                        location.pathname === '/main/login' || 
                        location.pathname === '/' || 
                        location.pathname === '/main' || 
                        location.pathname === '';

    if (!user) {
      // If not logged in, capture attempted path (including query and hash) and redirect to login
      if (!isLoginPath) {
        // Anti-Loop Circuit Breaker
        try {
          const now = Date.now();
          const lastTs = parseInt(sessionStorage.getItem('bics_unauth_redirect_ts') || '0', 10);
          let loopCount = parseInt(sessionStorage.getItem('bics_unauth_redirect_count') || '0', 10);
          if (now - lastTs < 3000) {
            loopCount += 1;
          } else {
            loopCount = 1;
          }
          sessionStorage.setItem('bics_unauth_redirect_ts', String(now));
          sessionStorage.setItem('bics_unauth_redirect_count', String(loopCount));

          if (loopCount > 4) {
            console.warn('[CircuitBreaker] Rapid unauthenticated redirect loop detected. Halting at clean login.');
            sessionStorage.removeItem('bics_redirect_url');
            localStorage.removeItem('bics_redirect_url');
            navigate('/login', { replace: true });
            setViewState('login');
            return;
          }
        } catch (e) {}

        const fullCurrentPath = location.pathname + location.search + location.hash;
        const sanitized = sanitizeRedirectTarget(fullCurrentPath);
        if (sanitized) {
          try {
            sessionStorage.setItem('bics_redirect_url', sanitized);
          } catch (e) {}
          navigate(`/login?redirect=${encodeURIComponent(sanitized)}`, { replace: true });
        } else {
          try {
            sessionStorage.removeItem('bics_redirect_url');
            localStorage.removeItem('bics_redirect_url');
          } catch (e) {}
          navigate('/login', { replace: true });
        }
        setViewState('login');
        return;
      } else {
        // If landing on login path, check if redirect query param is present
        const searchParams = new URLSearchParams(location.search);
        const rawParam = searchParams.get('redirect') || searchParams.get('returnUrl');
        const sanitized = sanitizeRedirectTarget(rawParam);
        if (sanitized) {
          try {
            sessionStorage.setItem('bics_redirect_url', sanitized);
          } catch (e) {}
        } else {
          try {
            sessionStorage.removeItem('bics_redirect_url');
            localStorage.removeItem('bics_redirect_url');
          } catch (e) {}
        }
      }
    } else {
      // When logged in, if on login, not_found, or unauthorized path:
      if (nextView === 'not_found' || nextView === 'login' || !isViewAllowed(nextView)) {
        const searchParams = new URLSearchParams(location.search);
        const rawParam = searchParams.get('redirect') || searchParams.get('returnUrl') || sessionStorage.getItem('bics_redirect_url');
        const redirectParam = sanitizeRedirectTarget(rawParam);
        if (redirectParam) {
          handlePostLoginRedirect(user, getAuthToken());
          return;
        }

        const defaultPath = user.role === 'admin' ? '/admin/dashboard' : '/home';
        const defaultView = user.role === 'admin' ? 'admin' : 'announcements';
        if (location.pathname !== defaultPath) {
          navigate(defaultPath, { replace: true });
          setViewState(defaultView);
          return;
        }
      }
    }

    if (nextView !== view) {
      setViewState(nextView);
    }
  }, [location.pathname, location.search, user]);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [dropdowns, setDropdowns] = useState({
    student: true,
    coursework: true,
    submissions: true,
    workspace: true,
    exam: true,
    academic: true,
    feedback: true
  });

  useEffect(() => {
    if (isMobileSidebarOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isMobileSidebarOpen]);

  // 1. Cross-portal logout broadcast channel & window message listener
  useEffect(() => {
    const handleLogoutEvent = () => {
      clearAuthToken();
      if (redirectSafetyTimerRef.current) {
        clearTimeout(redirectSafetyTimerRef.current);
        redirectSafetyTimerRef.current = null;
      }
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
        enterTestSafetyTimerRef.current = null;
      }
      isRedirectingRef.current = false;
      isLoggingOutRef.current = false;
      lastFetchedUserIdRef.current = null;
      setAuthLoading(false);
      setLoadingMessage('');
      setEnteringTestId(null);
      setUser(null);
      setStudentProfile(null);
      setProfileError('');
      setActiveStudentTests([]);
      setSubmittedTestsList([]);
      setStudentSubmissions([]);
      setStudentObjectionsList([]);
      setStudentTickets([]);
      setLedgerQrData(null);
      try {
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
        localStorage.removeItem('kata_handle');
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      setViewState('login');
      if (!window.location.pathname.includes('/verify-transcript/')) {
        navigate('/login', { replace: true });
      }
    };

    const handleMessage = (e) => {
      if (e.data?.type === 'BICS_LOGOUT' || e.data?.type === 'KATA_LOGOUT_SUCCESS') {
        handleLogoutEvent();
      }
    };
    window.addEventListener('message', handleMessage);

    // Native Cross-Tab Storage Event Synchronization
    const handleStorageEvent = (e) => {
      if (e.key === 'bics_logout_signal' || (e.key === 'bics_session' && !e.newValue)) {
        handleLogoutEvent();
        return;
      }
      if (e.key === 'bics_auth_token' || e.key === 'bics_session' || e.key === 'bics_login_signal') {
        const freshToken = getAuthToken();
        if (!freshToken) {
          handleLogoutEvent();
          return;
        }
        const derived = parseJwtUser(freshToken);
        if (derived) {
          setUser(prev => {
            if (prev && prev.id === derived.id && prev.role === derived.role) return prev;
            return derived;
          });
          const targetView = derived.role === 'admin' ? 'admin' : 'announcements';
          setViewState(v => {
            if (derived.role === 'admin' && v !== 'admin' && !v.startsWith('admin_')) return 'admin';
            if (derived.role !== 'admin' && (v === 'admin' || v.startsWith('admin_'))) return 'announcements';
            return v;
          });
        }
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    let channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('bics_auth_sync');
        channel.onmessage = (e) => {
          if (e.data?.type === 'BICS_LOGOUT') {
            handleLogoutEvent();
          } else if (e.data?.type === 'BICS_LOGIN') {
            const freshToken = e.data.token || getAuthToken();
            if (freshToken) {
              const derived = parseJwtUser(freshToken);
              if (derived) {
                setUser(derived);
                const defaultView = derived.role === 'admin' ? 'admin' : 'announcements';
                const defaultPath = derived.role === 'admin' ? '/admin/dashboard' : '/home';
                setViewState(defaultView);
                navigate(defaultPath, { replace: true });
              }
            }
          } else if (e.data?.type === 'BICS_SESSION_EVICTED') {
            const freshToken = getAuthToken();
            if (!freshToken) {
              handleLogoutEvent();
            } else {
              try {
                const derived = parseJwtUser(freshToken);
                if (derived) {
                  setUser(derived);
                  const defaultView = derived.role === 'admin' ? 'admin' : 'announcements';
                  setViewState(defaultView);
                }
              } catch {}
            }
          }
        };
      }
    } catch (e) {}

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('storage', handleStorageEvent);
      if (channel) {
        try { channel.close(); } catch (e) {}
      }
    };
  }, [navigate]);

  // Clean up clean=1 query param from address bar without reloading
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('clean=1')) {
      const cleanSearch = window.location.search.replace(/[?&]clean=1/, '').replace(/^&/, '?');
      const cleanUrl = window.location.pathname + cleanSearch + (window.location.hash || '');
      window.history.replaceState({}, document.title, cleanUrl || '/main/login');
    }
  }, []);

  const verifySessionWithBackend = async () => {
    if (typeof window === 'undefined') return;
    if (window.location.search.includes('clean=1') || window.location.pathname.includes('/logout')) {
      return;
    }

    const token = getAuthToken();
    if (!token) return;

    const expMs = parseJwtExp(token);
    if (expMs && Date.now() >= expMs) {
      console.warn('[Session] Stored JWT expired by exp claim. Purging session.');
      clearAuthToken();
      try {
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
      } catch (e) {}
      setUser(null);
      return;
    }

    lastSessionVerifyAtRef.current = Date.now();
    try {
      const res = await fetch(`${API_BASE}/verify-session`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      // Only purge credentials on authoritative 401/403 or explicit ok { valid: false }
      if (res.status === 401 || res.status === 403) {
        console.warn('[Session] Backend rejected session token with status', res.status);
        clearAuthToken();
        try {
          localStorage.removeItem('bics_session');
          sessionStorage.removeItem('bics_session');
        } catch (e) {}
        setUser(null);
        setStudentProfile(null);
        setViewState('login');
        if (!window.location.pathname.includes('/verify-transcript/')) {
          navigate('/login', { replace: true });
        }
        return;
      }

      if (!res.ok) {
        console.warn('[Session] Transient verify-session server status:', res.status);
        return;
      }

      const data = await safeReadJson(res);
      if (!data) {
        console.warn('[Session] Non-JSON verify-session response received; preserving local session.');
        return;
      }

      if (data.valid === false) {
        console.warn('[Session] Backend reported session is invalid or revoked. Clearing credentials.');
        clearAuthToken();
        try {
          localStorage.removeItem('bics_session');
          sessionStorage.removeItem('bics_session');
        } catch (e) {}
        setUser(null);
        setStudentProfile(null);
        setViewState('login');
        if (!window.location.pathname.includes('/verify-transcript/')) {
          navigate('/login', { replace: true });
        }
        return;
      }

      if (data.valid && data.user) {
        setUser(prev => {
          if (!prev) return data.user;
          const nextId = data.user.id || prev.id;
          const nextRole = data.user.role || prev.role;
          const nextUsername = data.user.username || prev.username;
          const nextStudentId = data.user.studentId || prev.studentId;
          const nextName = (prev.name && prev.name !== 'Student' && data.user.name === nextUsername)
            ? prev.name
            : (data.user.name || prev.name);

          if (
            prev.id === nextId &&
            prev.role === nextRole &&
            prev.username === nextUsername &&
            prev.studentId === nextStudentId &&
            prev.name === nextName
          ) {
            return prev;
          }

          return {
            ...prev,
            ...data.user,
            id: nextId,
            role: nextRole,
            username: nextUsername,
            studentId: nextStudentId,
            name: nextName
          };
        });
      }
    } catch (err) {
      console.warn('[Session] verify-session error:', err);
    }
  };

  // 2. Active session verification with backend on startup
  useEffect(() => {
    verifySessionWithBackend();
  }, []);

  // 3. Proactive expiration timer: Sign out portal automatically when JWT expires
  useEffect(() => {
    if (!user) return;
    const token = getAuthToken();
    const expMs = parseJwtExp(token);
    if (expMs) {
      const remaining = expMs - Date.now();
      if (remaining <= 0) {
        if (handleLogoutRef.current) {
          handleLogoutRef.current();
        }
        return;
      }
      const timer = setTimeout(() => {
        if (handleLogoutRef.current) {
          handleLogoutRef.current();
        }
      }, remaining);
      return () => clearTimeout(timer);
    }
  }, [user]);

  // Heartbeat ping loop to keep Render backend awake
  useEffect(() => {
    const pingBackend = async () => {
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

  // Browser bfcache (pageshow) + tab visibility/online wake recovery
  useEffect(() => {
    const handlePageShow = (event) => {
      if (redirectSafetyTimerRef.current) {
        clearTimeout(redirectSafetyTimerRef.current);
        redirectSafetyTimerRef.current = null;
      }
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
        enterTestSafetyTimerRef.current = null;
      }
      isRedirectingRef.current = false;
      setEnteringTestId(null);
      setAuthLoading(false);
      setLoadingMessage('');

      if (event?.persisted && typeof wakeSyncRef.current === 'function') {
        wakeSyncRef.current(true);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && typeof wakeSyncRef.current === 'function') {
        wakeSyncRef.current(false);
      }
    };

    const handleOnline = () => {
      if (typeof wakeSyncRef.current === 'function') {
        wakeSyncRef.current(true);
      }
    };

    const handlePageHide = () => {
      if (redirectSafetyTimerRef.current) {
        clearTimeout(redirectSafetyTimerRef.current);
        redirectSafetyTimerRef.current = null;
      }
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
        enterTestSafetyTimerRef.current = null;
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (redirectSafetyTimerRef.current) clearTimeout(redirectSafetyTimerRef.current);
      if (enterTestSafetyTimerRef.current) clearTimeout(enterTestSafetyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const flushPendingLogs = async () => {
      try {
        const queueStr = localStorage.getItem('bics_pending_logs');
        if (!queueStr) return;
        const queue = JSON.parse(queueStr);
        if (queue.length === 0) return;

        let successCount = 0;
        for (let item of queue) {
          const res = await fetch(`${API_BASE}/log-client-error`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(item)
          });
          if (res.ok) {
            successCount++;
          }
        }
        const remaining = queue.slice(successCount);
        if (remaining.length === 0) {
          localStorage.removeItem('bics_pending_logs');
        } else {
          localStorage.setItem('bics_pending_logs', JSON.stringify(remaining));
        }
      } catch (e) {
        console.warn("Log flushing error:", e);
      }
    };
    flushPendingLogs();
    const interval = setInterval(flushPendingLogs, 15000);
    return () => clearInterval(interval);
  }, []);

  // Auto-sync any pending test submissions cached in browser local storage
  useEffect(() => {
    const syncAllPendingSubmissions = async () => {
      if (!navigator.onLine) return;
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('bics_pending_submit_')) {
            const cachedPayload = localStorage.getItem(key);
            if (cachedPayload) {
              const payload = JSON.parse(cachedPayload);
              const res = await fetch(`${API_BASE}/tests/submit`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });
              const data = await res.json();
              if (data.success) {
                localStorage.removeItem(key);
                console.log(`Auto-synced pending submission for key: ${key}`);
              }
            }
          }
        }
      } catch (err) {
        console.warn("Global background sync of pending submissions failed:", err);
      }
    };

    syncAllPendingSubmissions();
    window.addEventListener('online', syncAllPendingSubmissions);
    const interval = setInterval(syncAllPendingSubmissions, 30000); // Check every 30s
    return () => {
      window.removeEventListener('online', syncAllPendingSubmissions);
      clearInterval(interval);
    };
  }, []);

  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Login inputs
  const [loginCreds, setLoginCreds] = useState({ username: '', password: '' });
  const [loginError, setLoginError] = useState('');

  // Captcha and session persistence states
  const [rememberMe, setRememberMe] = useState(false);
  const [captchaCode, setCaptchaCode] = useState('');
  const [captchaInput, setCaptchaInput] = useState('');

  // Email verification state variables
  const [verificationEmailCode, setVerificationEmailCode] = useState('');
  const [verificationError, setVerificationError] = useState('');
  const [verificationSuccess, setVerificationSuccess] = useState('');
  const [sendingVerificationCode, setSendingVerificationCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verificationCodeSent, setVerificationCodeSent] = useState(false);
  const [verificationCooldown, setVerificationCooldown] = useState(0);

  useEffect(() => {
    if (verificationCooldown <= 0) return;
    const timer = setInterval(() => {
      setVerificationCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [verificationCooldown]);

  // Change Password Security state variables
  const [changePasswordCaptchaCode, setChangePasswordCaptchaCode] = useState('');
  const [changePasswordCaptchaInput, setChangePasswordCaptchaInput] = useState('');
  const [changePasswordEmailCode, setChangePasswordEmailCode] = useState('');
  const [changePasswordCodeSent, setChangePasswordCodeSent] = useState(false);
  const [sendingChangePasswordCode, setSendingChangePasswordCode] = useState(false);
  const [changePasswordCooldown, setChangePasswordCooldown] = useState(0);

  useEffect(() => {
    if (changePasswordCooldown <= 0) return;
    const timer = setInterval(() => {
      setChangePasswordCooldown(prev => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [changePasswordCooldown]);

  // Admin access guard: prevent admin from accessing change password view
  useEffect(() => {
    if (user?.role === 'admin' && view === 'changepassword') {
      setView('admin');
      setAdminError && setAdminError("Admin credentials are configuration-authoritative and managed strictly via .env");
    }
  }, [user, view]);

  const generateChangePasswordCaptcha = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setChangePasswordCaptchaCode(result);
    setChangePasswordCaptchaInput('');
  };

  const generateCaptcha = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let result = '';
    for (let i = 0; i < 5; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setCaptchaCode(result);
    setCaptchaInput('');
  };

  // Admin states
  const [candidatesList, setCandidatesList] = useState([]);
  const [newCandidate, setNewCandidate] = useState({ studentId: '', name: '', username: '', password: '', eligible: false });
  const [newAnnouncement, setNewAnnouncement] = useState('');
  const [adminMessage, setAdminMessage] = useState('');
  const [adminError, setAdminError] = useState('');

  const createInitialRegForm = () => ({
    legalName: '',
    preferredName: '',
    dob: '',
    gender: '',
    bloodGroup: '',
    nationality: 'Indian',
    motherTongue: '',
    abcApaarId: '',
    govtIdType: '',
    govtIdLast4: '',
    permanentAddress: '',
    localAddress: '',
    billingAddress: '',
    residenceType: 'Day Scholar (With Family)',
    hostelBlockOrPgDetails: '',
    permStruct: { line1: '', line2: '', city: '', district: '', state: '', pincode: '', country: 'India' },
    localStruct: { line1: '', line2: '', city: '', district: '', state: '', pincode: '', country: 'India' },
    fatherName: '',
    fatherOccupation: '',
    fatherPhone: '',
    motherName: '',
    motherOccupation: '',
    motherPhone: '',
    emergencyName: '',
    emergencyRelation: '',
    emergencyAddress: '',
    emergencyPhone: '',
    emergencyEmail: '',
    personalPhone: '',
    alternatePhone: '',
    personalEmail: '',
    collegeEmail: '',
    xBoard: '',
    xSchool: '',
    xYear: '',
    xScoreType: 'Percentage',
    xScoreValue: '',
    xiiBoard: '',
    xiiStream: '',
    xiiInstitution: '',
    xiiYear: '',
    xiiScoreType: 'Percentage',
    xiiScoreValue: '',
    admissionMode: 'Regular Merit / CAP',
    priorComputingSkills: [],
    accommodationRequired: false,
    accommodationDetails: '',
    medicalNotes: '',
    hasPersonalLaptop: 'Yes',
    preferredOs: 'Windows',
    githubHandle: ''
  });

  // Student registration inputs
  const [regForm, setRegForm] = useState(createInitialRegForm);
  const regDirtyRef = useRef(false);
  const markRegDirty = useCallback(() => {
    regDirtyRef.current = true;
  }, []);
  const [photoFile, setPhotoFile] = useState(null);
  const [sigFile, setSigFile] = useState(null);
  const [undertakingFile, setUndertakingFile] = useState(null);
  const [supportingDocFile, setSupportingDocFile] = useState(null);
  const [regSuccess, setRegSuccess] = useState('');
  const [regError, setRegError] = useState('');
  const regSubmissionExtrasRef = useRef({
    termsAccepted: false,
    acceptedTermsVersion: 'v2026.2',
    securityMetadata: {},
    undertakingRefId: '',
    draftStorageKey: ''
  });
  const [adminRegRemarks, setAdminRegRemarks] = useState('');

  const compressImage = (file, maxBytes, callback) => {
    if (!file || !file.type.startsWith('image/')) {
      callback(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        const maxDim = 1200;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        canvas.toBlob((blob) => {
          if (!blob) {
            callback(file);
            return;
          }
          const compressedFile = new File([blob], file.name, {
            type: 'image/jpeg',
            lastModified: Date.now()
          });
          callback(compressedFile);
        }, 'image/jpeg', 0.7);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (!file) {
      setPhotoFile(null);
      return;
    }
    setRegError('');
    if (file.type.startsWith('image/')) {
      compressImage(file, 2 * 1024 * 1024, (compressed) => {
        if (compressed.size > 2 * 1024 * 1024) {
          setRegError("Profile Photo is too large (exceeds 2 MB limit even after compression). Please upload a smaller image.");
          setPhotoFile(null);
          e.target.value = '';
        } else {
          setPhotoFile(compressed);
        }
      });
    } else {
      if (file.size > 2 * 1024 * 1024) {
        setRegError("Profile Photo file size cannot exceed 2 MB.");
        setPhotoFile(null);
        e.target.value = '';
      } else {
        setPhotoFile(file);
      }
    }
  };

  const handleSigChange = (e) => {
    const file = e.target.files[0];
    if (!file) {
      setSigFile(null);
      return;
    }
    setRegError('');
    if (file.type.startsWith('image/')) {
      compressImage(file, 2 * 1024 * 1024, (compressed) => {
        if (compressed.size > 2 * 1024 * 1024) {
          setRegError("Signature Image is too large (exceeds 2 MB limit even after compression). Please upload a smaller image.");
          setSigFile(null);
          e.target.value = '';
        } else {
          setSigFile(compressed);
        }
      });
    } else {
      if (file.size > 2 * 1024 * 1024) {
        setRegError("Signature Image file size cannot exceed 2 MB.");
        setSigFile(null);
        e.target.value = '';
      } else {
        setSigFile(file);
      }
    }
  };

  const handleUndertakingChange = (e) => {
    const file = e.target.files[0];
    if (!file) {
      setUndertakingFile(null);
      return;
    }
    setRegError('');
    if (file.size > 4 * 1024 * 1024) {
      setRegError("Signed Undertaking scan cannot exceed 4 MB. Please compress your file before uploading.");
      setUndertakingFile(null);
      e.target.value = '';
    } else {
      setUndertakingFile(file);
    }
  };

  const handleSupportingDocChange = (e) => {
    const file = e.target.files[0];
    if (!file) {
      setSupportingDocFile(null);
      return;
    }
    setRegError('');
    if (file.size > 4 * 1024 * 1024) {
      setRegError("Supporting document cannot exceed 4 MB.");
      setSupportingDocFile(null);
      e.target.value = '';
    } else {
      setSupportingDocFile(file);
    }
  };
  const [showRegConfirmModal, setShowRegConfirmModal] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);

  // Consent checkbox
  const [consentChecked, setConsentChecked] = useState(false);
  const [consentSuccess, setConsentSuccess] = useState('');

  // Change password inputs
  const [pwdForm, setPwdForm] = useState({ newPassword: '', confirmPassword: '' });
  const [pwdMessage, setPwdMessage] = useState('');
  const [pwdError, setPwdError] = useState('');

  // Feedback states (course -> qIndex -> value)
  const [feedbackType, setFeedbackType] = useState('mid');
  const [feedbackAnswers, setFeedbackAnswers] = useState({});
  const [feedbackSuccess, setFeedbackSuccess] = useState('');
  const [activeCourseFeedbackIdx, setActiveCourseFeedbackIdx] = useState(0);

  // Strictly reset feedback answers and active course index when candidate or view changes
  useEffect(() => {
    setFeedbackAnswers({});
    setActiveCourseFeedbackIdx(0);
    setFeedbackSuccess('');
  }, [user?.id, studentProfile?._id, view, feedbackType]);

  // Admin Examination Attendance Sheet states
  const [attendanceCourseCode, setAttendanceCourseCode] = useState('R526CS01T');
  const [attendanceLabSheetType, setAttendanceLabSheetType] = useState('written'); // 'written' | 'online' | 'viva'
  const [attendanceRoomNo, setAttendanceRoomNo] = useState('AL 001');
  const [attendanceBenchPosition, setAttendanceBenchPosition] = useState('Left');
  const [attendanceEligibilityFilter, setAttendanceEligibilityFilter] = useState('all'); // 'all' | 'eligible_only'
  const [attendanceExamTypeOverride, setAttendanceExamTypeOverride] = useState(''); // '' (auto-synced with adminExamType) | 'MST' | 'ESE'
  const [attendanceMainHeader, setAttendanceMainHeader] = useState('Basic Introductory Computer Science (BICS) Course');
  const [attendanceSubHeader, setAttendanceSubHeader] = useState('Conducted by Preliminary Examinations 2026');
  const [attendanceDegree, setAttendanceDegree] = useState('Bachelor of Technology');
  const [attendanceProgram, setAttendanceProgram] = useState('Computer Engineering');
  const [attendanceExamName, setAttendanceExamName] = useState('');
  const [attendanceSemester, setAttendanceSemester] = useState('I');
  const [attendanceStudentsPerPage, setAttendanceStudentsPerPage] = useState(18);
  const [attendanceCustomDate, setAttendanceCustomDate] = useState('');
  const [attendanceCustomTime, setAttendanceCustomTime] = useState('');
  const [attendanceCustomMarks, setAttendanceCustomMarks] = useState('');

  // Exit Form state
  const [exitAnswers, setExitAnswers] = useState({ reason: '', recommendation: '', rating: '5' });
  const [exitSuccess, setExitSuccess] = useState('');

  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [adminTimetableNotice, setAdminTimetableNotice] = useState('');
  const [adminExamType, setAdminExamType] = useState('midsem');
  const [adminTimetable, setAdminTimetable] = useState([
    { code: "R526CS01T", course: "Introduction to Computer Science", date: '2026-09-11', time: '03:15 PM to 04:45 PM', marks: 100, mode: 'Online Proctored', reportTime: '02:45 PM' },
    { code: "R526CS02T", course: "Programming Fundamentals with C++", date: '2026-09-12', time: '03:15 PM to 04:45 PM', marks: 100, mode: 'Online Proctored', reportTime: '02:45 PM' },
    { code: "R526CS03T", course: "Basics of Web Development", date: '2026-09-13', time: '03:15 PM to 04:45 PM', marks: 100, mode: 'Online Proctored', reportTime: '02:45 PM' },
    { code: "R526CS04T", course: "Mathematical Thinking", date: '2026-09-14', time: '03:15 PM to 04:45 PM', marks: 100, mode: 'Online Proctored', reportTime: '02:45 PM' },
    { code: "R526CS02L", course: "Programming Fundamentals with C++ Lab", date: '2026-09-15', time: '02:00 PM to 05:00 PM', marks: 50, mode: 'Computer Lab', reportTime: '01:30 PM' },
    { code: "R526CS03L", course: "Basics of Web Development Lab", date: '2026-09-16', time: '02:00 PM to 05:00 PM', marks: 50, mode: 'Computer Lab', reportTime: '01:30 PM' }
  ]);
  const [adminClassTests, setAdminClassTests] = useState([]);

  // CourseWork states
  const [videoLectures, setVideoLectures] = useState([]);
  const [courseMaterials, setCourseMaterials] = useState([]);
  const [selectedLecture, setSelectedLecture] = useState(null);

  // Admin System Logs & Live Proctoring Monitoring states
  const [systemLogs, setSystemLogs] = useState([]);
  const [systemLogsMeta, setSystemLogsMeta] = useState(null);
  const [systemLogLimit, setSystemLogLimit] = useState(100);
  const [logSearch, setLogSearch] = useState('');
  const [liveSubmissions, setLiveSubmissions] = useState([]);
  const [selectedProctorTest, setSelectedProctorTest] = useState(null);
  const [selectedProctorStudent, setSelectedProctorStudent] = useState(null);
  const [logFilterActor, setLogFilterActor] = useState('');
  const [logFilterAction, setLogFilterAction] = useState('ALL');
  const [logFilterSeverity, setLogFilterSeverity] = useState('ALL');
  const [logPage, setLogPage] = useState(1);

  // Tickets & Contact Helpdesk states
  const [contactCategory, setContactCategory] = useState('suggestion');
  const [contactSubject, setContactSubject] = useState('');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSuccess, setContactSuccess] = useState('');
  const [contactError, setContactError] = useState('');
  const [studentTickets, setStudentTickets] = useState([]);
  const [contactSubView, setContactSubView] = useState('form');
  const [isSubmittingContact, setIsSubmittingContact] = useState(false);

  const [adminTickets, setAdminTickets] = useState([]);
  const [selectedAdminTicket, setSelectedAdminTicket] = useState(null);
  const [adminTicketResolutionFeedback, setAdminTicketResolutionFeedback] = useState('');
  const [adminTicketResolutionStatus, setAdminTicketResolutionStatus] = useState('resolved');
  const [adminTicketFilterCategory, setAdminTicketFilterCategory] = useState('ALL');
  const [adminTicketFilterStatus, setAdminTicketFilterStatus] = useState('ALL');

  const fetchStudentTickets = async (candidateId) => {
    try {
      const res = await fetch(`${API_BASE}/candidate/tickets/list/${candidateId}`);
      if (res.ok) {
        const data = await res.json();
        setStudentTickets(data.tickets || []);
      }
    } catch (e) {
      console.error("Error fetching student tickets:", e);
    }
  };

  const fetchAdminTickets = async () => {
    setLoadingMessage("Synchronizing helpdesk tickets...");
    try {
      const res = await fetch(`${API_BASE}/admin/tickets`);
      if (res.ok) {
        const data = await res.json();
        setAdminTickets(data.tickets || []);
      }
    } catch (e) {
      console.error("Error fetching admin tickets:", e);
    } finally {
      setLoadingMessage('');
    }
  };

  const fetchSystemLogs = async (params = {}) => {
    setLoadingMessage("Loading system audit logs...");
    try {
      const page = params.page || logPage || 1;
      const limit = params.limit || systemLogLimit || 100;
      const actor = params.actor !== undefined ? params.actor : (logFilterActor || '');
      const action = params.action !== undefined ? params.action : (logFilterAction || 'ALL');
      const severity = params.severity !== undefined ? params.severity : (logFilterSeverity || 'ALL');
      const search = params.search !== undefined ? params.search : (logSearch || '');

      const q = new URLSearchParams();
      q.set('page', String(page));
      q.set('limit', String(limit));
      if (actor) q.set('actor', actor);
      if (action && action !== 'ALL') q.set('action', action);
      if (severity && severity !== 'ALL') q.set('severity', severity);
      if (search) q.set('search', search);

      const token = getAuthToken();
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE}/admin/system-logs?${q.toString()}`, { headers });
      if (res.ok) {
        const data = await safeReadJson(res);
        if (Array.isArray(data)) {
          setSystemLogs(data);
          setSystemLogsMeta({
            totalCount: data.length,
            page: 1,
            limit: data.length,
            totalPages: 1,
            startIndex: data.length > 0 ? 1 : 0,
            endIndex: data.length
          });
        } else if (data && Array.isArray(data.logs)) {
          setSystemLogs(data.logs);
          setSystemLogsMeta({
            totalCount: data.totalCount || 0,
            page: data.page || page,
            limit: data.limit || limit,
            totalPages: data.totalPages || 1,
            startIndex: data.startIndex || 0,
            endIndex: data.endIndex || 0
          });
        }
      }
    } catch (e) {
      console.error("Error fetching system logs:", e);
    } finally {
      setLoadingMessage('');
    }
  };

  const fetchLiveSubmissions = async (targetTestId = null) => {
    try {
      let testsToQuery = Array.isArray(adminTests) ? adminTests : [];
      if (testsToQuery.length === 0) {
        try {
          const tRes = await fetch(`${API_BASE}/admin/tests`);
          if (tRes.ok) {
            const fetchedTests = await tRes.json();
            if (Array.isArray(fetchedTests)) {
              testsToQuery = fetchedTests;
              setAdminTests(fetchedTests);
            }
          }
        } catch (tErr) {
          console.error("Error auto-fetching admin tests for proctoring:", tErr);
        }
      }

      let allSubs = [];
      const filterList = targetTestId
        ? testsToQuery.filter(t => String(t.id || t._id) === String(targetTestId))
        : testsToQuery;

      if (targetTestId && filterList.length === 0) {
        const res = await fetch(`${API_BASE}/admin/tests/submissions/${targetTestId}`);
        if (res.ok) {
          const subs = await res.json();
          if (Array.isArray(subs)) allSubs = subs;
        }
      } else {
        const queryList = filterList.length > 0 ? filterList : testsToQuery;
        for (let test of queryList) {
          const testId = test.id || test._id;
          if (!testId) continue;
          const res = await fetch(`${API_BASE}/admin/tests/submissions/${testId}`);
          if (res.ok) {
            const subs = await res.json();
            if (Array.isArray(subs)) {
              allSubs = [...allSubs, ...subs];
            }
          }
        }
      }

      setLiveSubmissions(prev => {
        const currentList = Array.isArray(prev) ? prev : [];
        if (targetTestId) {
          const remaining = currentList.filter(s => String(s.testId) !== String(targetTestId));
          return [...remaining, ...allSubs];
        }
        return allSubs;
      });
    } catch (e) {
      console.error("Error fetching live submissions:", e);
    }
  };

  const [submissionsLoading, setSubmissionsLoading] = useState(true);

  const fetchStudentSubmissions = async (paramStudentId) => {
    const token = getAuthToken();
    if (isLoggingOutRef.current || !token) {
      setSubmissionsLoading(false);
      return;
    }
    const rawId = studentProfile?.id || studentProfile?._id || user?.id || user?._id || paramStudentId;
    if (!rawId || rawId === 'STU1001' || rawId === 'admin') {
      setSubmissionsLoading(false);
      return;
    }
    if (isLoggingOutRef.current) {
      setSubmissionsLoading(false);
      return;
    }
    const studentId = rawId;
    setSubmissionsLoading(true);
    setLoadingMessage("Synchronizing Classroom Submissions...");
    try {
      const res = await fetch(`${API_BASE}/student/submissions/${studentId}`);
      if (res.ok) {
        const data = await safeReadJson(res);
        if (Array.isArray(data)) {
          setStudentSubmissions(data);
        }
      }
      
      if (isLoggingOutRef.current) return;

      // Fetch corresponding QR verification code details (align default with HallTicketView)
      const semType = systemConfig?.examType === 'midsem' ? 'mid' : 'end';
      const qrRes = await fetch(`${API_BASE}/candidate/ledger-qr-data/${studentId}?type=${semType}`);
      if (qrRes.ok) {
        const qrData = await safeReadJson(qrRes);
        if (qrData) {
          setLedgerQrData(qrData);
        }
      }
    } catch (e) {
      if (!isLoggingOutRef.current) {
        console.error("Error fetching student submissions:", e);
      }
    } finally {
      setSubmissionsLoading(false);
      setLoadingMessage('');
    }
  };

  const fetchAdminSubmissions = async () => {
    setLoadingMessage("Loading Classroom Submissions Ledger...");
    try {
      const res = await fetch(`${API_BASE}/admin/submissions`);
      if (res.ok) {
        const data = await res.json();
        setAdminSubmissions(data || []);
      }
    } catch (e) {
      console.error("Error fetching admin submissions:", e);
    } finally {
      setLoadingMessage('');
    }
  };

  const saveAdminSubmission = async (sub) => {
    setLoadingMessage("Saving submission details...");
    const toUtcString = (val) => {
      if (!val) return null;
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d.toISOString();
    };
    const payload = {
      ...sub,
      submissionDate: toUtcString(sub.submissionDate),
      dueDate: toUtcString(sub.dueDate)
    };
    try {
      const res = await fetch(`${API_BASE}/admin/submissions/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          fetchAdminSubmissions();
          setSubmissionSuccess("Submission saved successfully.");
          setShowSubmissionModal(false);
          setEditingSubmission(null);
          setTimeout(() => setSubmissionSuccess(''), 3000);
        } else {
          setSubmissionError(data.error || "Failed to save submission.");
        }
      } else {
        const errData = await res.json();
        setSubmissionError(errData.error || "Server error occurred.");
      }
    } catch (e) {
      console.error("Error saving submission:", e);
      setSubmissionError("Network error: Could not contact server.");
    } finally {
      setLoadingMessage('');
    }
  };

  const deleteAdminSubmission = async (id) => {
    setLoadingMessage("Deleting submission record...");
    try {
      const res = await fetch(`${API_BASE}/admin/submissions/${id}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        fetchAdminSubmissions();
        setSubmissionSuccess("Submission deleted successfully.");
        setTimeout(() => setSubmissionSuccess(''), 3000);
      }
    } catch (e) {
      console.error("Error deleting submission:", e);
    } finally {
      setLoadingMessage('');
    }
  };

  // Admin CourseWork creation states
  const [newLecture, setNewLecture] = useState({ section: '', title: '', youtubeUrl: '' });
  const [newMaterial, setNewMaterial] = useState({ section: '', title: '', fileUrl: '' });
  const [materialFile, setMaterialFile] = useState(null);
  const [courseworkSuccess, setCourseworkSuccess] = useState('');
  const [courseworkError, setCourseworkError] = useState('');

  // Online Test Module states
  const [allowedTestAccess, setAllowedTestAccess] = useState(false);
  const [activeExam, setActiveExam] = useState(null);
  const [activeSubmission, setActiveSubmission] = useState(null);
  const [examAnswers, setExamAnswers] = useState([]); // Array of { questionId, type, selectedOptionIndex, submittedCode }
  const [selectedQuestionIndex, setSelectedQuestionIndex] = useState(0);
  const [proctoringWarnings, setProctoringWarnings] = useState({ fullscreenExits: 0, tabSwitches: 0 });
  const [proctoringAlertMessage, setProctoringAlertMessage] = useState('');
  const [showProctoringWarningModal, setShowProctoringWarningModal] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [cameraStream, setCameraStream] = useState(null);
  const [examConsentChecked, setExamConsentChecked] = useState(false);
  const [activeStudentTests, setActiveStudentTests] = useState([]);
  const [enteringTestId, setEnteringTestId] = useState(null);
  const [submittedTestsList, setSubmittedTestsList] = useState([]);
  const [selectedVerificationTestId, setSelectedVerificationTestId] = useState('');

  // Re-evaluation form states
  const [showReevalForm, setShowReevalForm] = useState(false);
  const [reevalComplaintText, setReevalComplaintText] = useState('');
  const [reevalSelectedQuestions, setReevalSelectedQuestions] = useState([]);
  const [reevalProofUrls, setReevalProofUrls] = useState([]);
  const [reevalUploading, setReevalUploading] = useState(false);
  const [reevalSubmitting, setReevalSubmitting] = useState(false);

  // Admin Re-evaluation grading states
  const [adminReevalStatus, setAdminReevalStatus] = useState('pending');
  const [adminReevalResolutionFeedback, setAdminReevalResolutionFeedback] = useState('');
  const [adminGradingAnswers, setAdminGradingAnswers] = useState({});
  const [adminManuallyEditedScores, setAdminManuallyEditedScores] = useState({});
  const adminManuallyEditedScoresRef = useRef({});
  const lastVerifiedSubmissionIdRef = useRef(null);

  // Admin Exam configuration states
  const [adminTests, setAdminTests] = useState([]);
  const [showTestCreator, setShowTestCreator] = useState(false);
  const [creatorStep, setCreatorStep] = useState(1); // 1 = Details, 2 = Questions, 3 = Review
  const [editingQuestionIdx, setEditingQuestionIdx] = useState(null); // null = Question list view, index = specific question editor
  const [editingTestConfigId, setEditingTestConfigId] = useState(null); // null = new, string = existing test ID
  const [newExamTitle, setNewExamTitle] = useState('');
  const [newExamCourse, setNewExamCourse] = useState('');
  const [newExamCourseCode, setNewExamCourseCode] = useState('');
  const [newExamMarks, setNewExamMarks] = useState(100);
  const [newExamInstructions, setNewExamInstructions] = useState('');
  const [newExamDuration, setNewExamDuration] = useState(60);
  const [newExamStart, setNewExamStart] = useState('');
  const [newExamEnd, setNewExamEnd] = useState('');
  const [newExamQuestions, setNewExamQuestions] = useState([]); // Questions array builder
  const [newExamEnableAiEvaluation, setNewExamEnableAiEvaluation] = useState(false); // Autonomous Web AI evaluation toggle
  const [newExamEnablePartialCredit, setNewExamEnablePartialCredit] = useState(false); // Partial credit toggle for MCC questions (default false = binary)
  const [imageUploadingIdx, setImageUploadingIdx] = useState(-1); // Question image upload loader tracker
  const [adminExamSubmissions, setAdminExamSubmissions] = useState([]);
  const [adminActiveWebTabs, setAdminActiveWebTabs] = useState({});
  const [studentActiveWebTabs, setStudentActiveWebTabs] = useState({});

  // Admin Objections states
  const [adminObjectionsList, setAdminObjectionsList] = useState([]);
  const [studentObjectionsList, setStudentObjectionsList] = useState([]);

  const fetchStudentObjections = async (candId) => {
    const targetId = candId || (user?.id || user?._id);
    if (!targetId) return;
    try {
      const res = await fetch(`${API_BASE}/tests/objections/student?id=${targetId}`);
      if (res.ok) {
        const data = await res.json();
        setStudentObjectionsList(Array.isArray(data) ? data : []);
      } else {
        setStudentObjectionsList([]);
      }
    } catch (err) {
      console.error("Failed to fetch candidate objections:", err);
      setStudentObjectionsList([]);
    }
  };
  const [adminObjectionsFilter, setAdminObjectionsFilter] = useState('all');
  const [adminObjectionModal, setAdminObjectionModal] = useState({
    isOpen: false,
    objection: null,
    status: 'resolved',
    revisedMarks: 0,
    adminRemarks: '',
    submitting: false,
    error: '',
    success: ''
  });

  // Admin Recycle Bin & Unified Email Center States
  const [recycleBinItems, setRecycleBinItems] = useState([]);
  const [recycleBinLoading, setRecycleBinLoading] = useState(false);
  const [recycleBinError, setRecycleBinError] = useState('');
  const [recycleBinSuccess, setRecycleBinSuccess] = useState('');
  const [adminEmailPendingCount, setAdminEmailPendingCount] = useState(0);

  // Student exam workspace draft state variables
  // Digital Submission Tracker States
  const [studentSubmissions, setStudentSubmissions] = useState([]);
  const [adminSubmissions, setAdminSubmissions] = useState([]);
  const [activeSubmissionTab, setActiveSubmissionTab] = useState('all'); // all, assignment, practical, class_test
  const [showSubmissionModal, setShowSubmissionModal] = useState(false);
  const [editingSubmission, setEditingSubmission] = useState(null); // null = new, object = editing
  const [submissionError, setSubmissionError] = useState('');
  const [submissionSuccess, setSubmissionSuccess] = useState('');
  const [isSubmittingWebhook, setIsSubmittingWebhook] = useState(false);
  const [webhookSimPayload, setWebhookSimPayload] = useState({
    email: 'siyam.bubere@school.edu',
    studentId: 'STU1001',
    courseCode: 'R526CS01T',
    courseName: 'Introduction to Computer Science',
    title: 'Assignment 1: Number Systems & Logic Gates',
    type: 'assignment',
    submissionDate: toLocalISOString(new Date()),
    dueDate: toLocalISOString(new Date(Date.now() + 86400000)),
    score: 18,
    maxScore: 20,
    classroomLink: 'https://classroom.google.com/c/R526CS01T'
  });

  const [draftMCQ, setDraftMCQ] = useState(-1);
  const [draftCode, setDraftCode] = useState('');

  // Auth Loading Mocking State
  const [authLoading, setAuthLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');

  // Custom dialog modals
  const [modalState, setModalState] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null,
    confirmText: 'OK',
    cancelText: 'Cancel'
  });

  const showModalAlert = (title, message) => {
    setModalState({
      isOpen: true,
      title,
      message,
      onConfirm: null,
      confirmText: 'OK',
      cancelText: 'Cancel'
    });
  };

  const showModalConfirm = (title, message, onConfirm, confirmText = 'Yes, Proceed', cancelText = 'Cancel') => {
    setModalState({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        setModalState(prev => ({ ...prev, isOpen: false }));
        onConfirm();
      },
      confirmText,
      cancelText
    });
  };
  const [selectedExamSubmission, setSelectedExamSubmission] = useState(null);
  const [adminGradingCodingScore, setAdminGradingCodingScore] = useState(0);
  const [adminGradingFeedback, setAdminGradingFeedback] = useState('');
  const [codingEvaluationResults, setCodingEvaluationResults] = useState({});

  // Interactive Practice Playground States
  const [playgroundMode, setPlaygroundMode] = useState('cpp'); // 'cpp' or 'web'
  const [playgroundCppCode, setPlaygroundCppCode] = useState(
`#include <iostream>
using namespace std;

int main() {
    cout << "Welcome to BICS C++ Playground!" << endl;
    int x;
    if (cin >> x) {
        cout << "Your input multiplied by 2 is: " << (x * 2) << endl;
    } else {
        cout << "Please provide a number in the Stdin input box." << endl;
    }
    return 0;
}
`
  );
  const [terminalLines, setTerminalLines] = useState([
    'Welcome to BICS Terminal Console.',
    'Type your inputs at the prompt below and press Enter to buffer them.',
    'Click "Run C++ Code" to execute.'
  ]);
  const [terminalInput, setTerminalInput] = useState('');
  const [bufferedStdin, setBufferedStdin] = useState([]);
  const [previousOutputText, setPreviousOutputText] = useState('');
  const [initialOutputText, setInitialOutputText] = useState('');
  const [isTerminalWaiting, setIsTerminalWaiting] = useState(false);
  const [isPlayinggroundRunning, setIsPlaygroundRunning] = useState(false);
  const terminalEndRef = React.useRef(null);

  // Web Playground States
  const [playgroundWebTab, setPlaygroundWebTab] = useState('html'); // 'html', 'css', 'js'
  const [playgroundWebHtml, setPlaygroundWebHtml] = useState('<h1>Welcome to BICS Web Playground!</h1>\n<p>Edit HTML, CSS, or JS and see it update live below.</p>\n<button id="btn" class="pg-btn">Click Me!</button>');
  const [playgroundWebCss, setPlaygroundWebCss] = useState('body {\n  font-family: sans-serif;\n  padding: 20px;\n  text-align: center;\n  background: #f8fafc;\n}\nh1 {\n  color: #3b5998;\n}\n.pg-btn {\n  padding: 8px 16px;\n  background: #3b5998;\n  color: white;\n  border: none;\n  border-radius: 4px;\n  cursor: pointer;\n  transition: background 0.2s;\n}\n.pg-btn:hover {\n  background: #2d4373;\n}');
  const [playgroundWebJs, setPlaygroundWebJs] = useState('document.getElementById("btn").addEventListener("click", () => {\n  alert("Hello from JS!");\n});');

  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [terminalLines]);

  const getCleanInitialLines = (rawOutput) => {
    return rawOutput.split('\n').filter(l => {
      const lower = l.toLowerCase();
      return !lower.includes('stdin input box') && !lower.includes('provide a number') && l.trim() !== '';
    });
  };

  const getRemainingLines = (initialLines, newOutput) => {
    const currentLines = newOutput.split('\n').filter(l => l.trim() !== '');
    let matchIdx = 0;
    while (matchIdx < initialLines.length && matchIdx < currentLines.length) {
      if (initialLines[matchIdx].trim() === currentLines[matchIdx].trim()) {
        matchIdx++;
      } else {
        break;
      }
    }
    return currentLines.slice(matchIdx);
  };

  const truncateLinesIfNeeded = (lines, maxLines = 1000) => {
    if (lines.length <= maxLines) return lines;
    const truncated = lines.slice(0, maxLines);
    truncated.push(`[Console Output truncated... showing first ${maxLines} lines. Total lines generated: ${lines.length}]`);
    return truncated;
  };

  const handleTerminalSubmit = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const currentInput = terminalInput;
      
      const newStdinList = [...bufferedStdin, currentInput];
      setBufferedStdin(newStdinList);
      setTerminalInput('');
      setIsTerminalWaiting(false);

      const stdin = newStdinList.join('\n');

      try {
        const res = await fetch(`${API_BASE}/tests/run`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceCode: playgroundCppCode,
            testCases: [{
              input: stdin,
              output: '',
              isSample: true
            }]
          })
        });
        const data = await res.json();
        
        if (res.ok && data.results && data.results[0]) {
          const runRes = data.results[0];
          const newOutput = runRes.actualOutput || '';
          
          const initialLines = getCleanInitialLines(initialOutputText);
          const remaining = getRemainingLines(initialLines, newOutput);
          
          let reconstructed = ['$ ./main', ...initialLines];
          newStdinList.forEach((inputVal) => {
            reconstructed.push(`$ ${inputVal}`);
          });
          reconstructed.push(...remaining);

          const cinCount = (playgroundCppCode.match(/cin\s*>>/g) || []).length;
          const getlineCount = (playgroundCppCode.match(/getline\s*\(\s*cin/g) || []).length;
          const scanfCount = (playgroundCppCode.match(/scanf\s*\(/g) || []).length;
          const totalExpected = cinCount + getlineCount + scanfCount;

          if (newStdinList.length >= totalExpected || newOutput.trim() === previousOutputText.trim()) {
            reconstructed.push('', 'Program exited with status code 0.');
            setTerminalLines(truncateLinesIfNeeded(reconstructed));
            setIsPlaygroundRunning(false);
            setIsTerminalWaiting(false);
          } else {
            setPreviousOutputText(newOutput);
            setTerminalLines(truncateLinesIfNeeded(reconstructed));
            setIsTerminalWaiting(true);
          }
        } else {
          setTerminalLines(prev => [...prev, 'Error: Failed to process input stream.']);
          setIsPlaygroundRunning(false);
          setIsTerminalWaiting(false);
        }
      } catch (err) {
        console.error(err);
        setTerminalLines(prev => [...prev, 'Error: Failed to reach compilation server.']);
        setIsPlaygroundRunning(false);
        setIsTerminalWaiting(false);
      }
    }
  };

  const handleRunPlaygroundCpp = async () => {
    setIsPlaygroundRunning(true);
    setIsTerminalWaiting(false);
    setBufferedStdin([]);
    setPreviousOutputText('');
    setInitialOutputText('');
    
    setTerminalLines(['$ ./main', '[Compiling and executing...]']);

    try {
      const res = await fetch(`${API_BASE}/tests/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceCode: playgroundCppCode,
          testCases: [{
            input: '',
            output: '',
            isSample: true
          }]
        })
      });
      const data = await res.json();
      
      setTerminalLines(prev => {
        const history = prev.filter(l => l !== '[Compiling and executing...]');
        
        if (res.ok) {
          if (data.status === 'Compilation Error') {
            setIsPlaygroundRunning(false);
            return [
              ...history,
              `Compilation Error:`,
              ...(data.compileError || 'Compilation failed.').split('\n')
            ];
          } else if (data.results && data.results[0]) {
            const runRes = data.results[0];
            if (runRes.status === 'Runtime Error' || runRes.stderr) {
              setIsPlaygroundRunning(false);
              return [
                ...history,
                `Runtime Error:`,
                ...(runRes.stderr || 'Runtime error occurred.').split('\n')
              ];
            } else {
              const stdout = runRes.actualOutput || '';
              setPreviousOutputText(stdout);
              setInitialOutputText(stdout);
              
              const initialLines = getCleanInitialLines(stdout);
              
              const cinCount = (playgroundCppCode.match(/cin\s*>>/g) || []).length;
              const getlineCount = (playgroundCppCode.match(/getline\s*\(\s*cin/g) || []).length;
              const scanfCount = (playgroundCppCode.match(/scanf\s*\(/g) || []).length;
              const totalExpected = cinCount + getlineCount + scanfCount;

              if (totalExpected > 0) {
                setIsTerminalWaiting(true);
                return truncateLinesIfNeeded([
                  ...history,
                  ...initialLines
                ]);
              } else {
                setIsPlaygroundRunning(false);
                return truncateLinesIfNeeded([
                  ...history,
                  ...initialLines,
                  '',
                  'Program exited with status code 0.'
                ]);
              }
            }
          } else {
            setIsPlaygroundRunning(false);
            return [
              ...history,
              `Error: ${data.error || 'Execution returned empty response.'}`
            ];
          }
        } else {
          setIsPlaygroundRunning(false);
          return [
            ...history,
            `Error: ${data.error || 'Failed to run code.'}`
          ];
        }
      });
    } catch (err) {
      console.error(err);
      setIsPlaygroundRunning(false);
      setTerminalLines(prev => {
        const history = prev.filter(l => l !== '[Compiling and executing...]');
        return [
          ...history,
          'Error: Failed to connect to compilation server.'
        ];
      });
    }
  };

  const handlePlaygroundKeyDown = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const { selectionStart, selectionEnd, value } = e.target;
      const newValue = value.substring(0, selectionStart) + '  ' + value.substring(selectionEnd);
      
      if (playgroundMode === 'cpp') {
        setPlaygroundCppCode(newValue);
      } else {
        if (playgroundWebTab === 'html') setPlaygroundWebHtml(newValue);
        else if (playgroundWebTab === 'css') setPlaygroundWebCss(newValue);
        else if (playgroundWebTab === 'js') setPlaygroundWebJs(newValue);
      }
      
      setTimeout(() => {
        e.target.selectionStart = e.target.selectionEnd = selectionStart + 2;
      }, 0);
    }
  };

  const fetchVideoLectures = async () => {
    try {
      const res = await fetch(`${API_BASE}/video-lectures`);
      const data = await safeReadJson(res);
      if (res.ok && Array.isArray(data)) {
        setVideoLectures(data);
        if (data.length > 0 && !selectedLecture) {
          setSelectedLecture(data[0]);
        }
      }
    } catch (e) {
      console.error("Error fetching video lectures:", e);
    }
  };

  const fetchCourseMaterials = async () => {
    try {
      const res = await fetch(`${API_BASE}/course-materials`);
      const data = await safeReadJson(res);
      if (res.ok && Array.isArray(data)) {
        setCourseMaterials(data);
      }
    } catch (e) {
      console.error("Error fetching course materials:", e);
    }
  };

  const handleAddLecture = async (e) => {
    e.preventDefault();
    if (!newLecture.section || !newLecture.title || !newLecture.youtubeUrl) {
      setCourseworkError("All lecture fields are required.");
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/admin/video-lectures`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newLecture)
      });
      const data = await res.json();
      if (data.success) {
        setCourseworkSuccess("Video lecture added successfully!");
        setCourseworkError('');
        setNewLecture({ section: '', title: '', youtubeUrl: '' });
        fetchVideoLectures();
      } else {
        setCourseworkError(data.error || "Failed to add video lecture.");
      }
    } catch (err) {
      console.error(err);
      setCourseworkError("Connection error. Could not add video lecture.");
    }
  };

  const handleDeleteLecture = async (id) => {
    if (!window.confirm("Are you sure you want to delete this lecture?")) return;
    try {
      const res = await fetch(`${API_BASE}/admin/video-lectures/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        setCourseworkSuccess("Video lecture deleted successfully!");
        setCourseworkError('');
        fetchVideoLectures();
        setSelectedLecture(prev => prev && (prev.id === id || prev._id === id) ? null : prev);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddMaterial = async (e) => {
    e.preventDefault();
    if (!newMaterial.section || !newMaterial.title || !materialFile) {
      setCourseworkError("Section, Title, and Material Document File are required.");
      return;
    }

    const formData = new FormData();
    formData.append('section', newMaterial.section);
    formData.append('title', newMaterial.title);
    formData.append('materialFile', materialFile);

    try {
      const res = await fetch(`${API_BASE}/admin/course-materials`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        setCourseworkSuccess("Course material uploaded to Cloud successfully!");
        setCourseworkError('');
        setNewMaterial({ section: '', title: '', fileUrl: '' });
        setMaterialFile(null);
        e.target.reset();
        fetchCourseMaterials();
      } else {
        setCourseworkError(data.error || "Failed to add course material.");
      }
    } catch (err) {
      console.error(err);
      setCourseworkError("Connection error. Could not add course material.");
    }
  };

  const handleDeleteMaterial = async (id) => {
    if (!window.confirm("Are you sure you want to delete this course material?")) return;
    try {
      const res = await fetch(`${API_BASE}/admin/course-materials/${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data.success) {
        setCourseworkSuccess("Course material deleted successfully!");
        setCourseworkError('');
        fetchCourseMaterials();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const getYouTubeEmbedUrl = (url) => {
    if (!url) return '';
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    const videoId = (match && match[2].length === 11) ? match[2] : null;
    return videoId ? `https://www.youtube.com/embed/${videoId}` : '';
  };

  // ONLINE TEST MODULE HELPER FUNCTIONS
  const fetchStudentActiveTests = async () => {
    setActiveTestsLoading(true);
    setActiveTestsError('');
    try {
      const candId = user ? (user.id || user._id || '') : '';
      const res = await fetch(`${API_BASE}/tests/active?id=${encodeURIComponent(candId)}`);
      const data = await safeReadJson(res);
      if (!res.ok || !Array.isArray(data)) {
        setActiveTestsError(
          (data && data.error) || 'Unable to synchronize online examinations right now. Please try again.'
        );
        return;
      }
      setActiveStudentTests(data);
    } catch (e) {
      console.error("Error fetching active student tests:", e);
      setActiveTestsError('Connection to examination server timed out or failed. Please retry.');
    } finally {
      setActiveTestsLoading(false);
    }
  };

  const fetchAdminTests = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/tests`);
      const data = await safeReadJson(res);
      if (res.ok && Array.isArray(data)) {
        setAdminTests(data);
      }
    } catch (e) {
      console.error("Error fetching admin tests:", e);
    }
  };

  const fetchSubmittedTestsList = async (candidateId) => {
    const targetId = candidateId || user?.id || user?._id || '';
    if (!targetId) {
      setSubmittedTestsLoading(false);
      return;
    }
    setSubmittedTestsLoading(true);
    setSubmittedTestsError('');
    try {
      const res = await fetch(`${API_BASE}/tests/submitted?id=${encodeURIComponent(targetId)}`);
      const data = await safeReadJson(res);
      if (!res.ok || !Array.isArray(data)) {
        setSubmittedTestsError(
          (data && data.error) || 'Unable to retrieve submitted answer sheets right now. Please try again.'
        );
        return;
      }
      const list = [...data];
      const getTime = (st) => {
        const sub = st?.submission || {};
        const dateVal = sub.submittedAt || sub.createdAt || sub.startedAt || st?.startDate || st?.endDate;
        if (dateVal) {
          const t = new Date(dateVal).getTime();
          if (!isNaN(t) && t > 0) return t;
        }
        const idStr = String(sub.id || sub._id || st?.id || st?._id || '');
        if (idStr.length === 24) {
          const timestamp = parseInt(idStr.substring(0, 8), 16) * 1000;
          if (!isNaN(timestamp) && timestamp > 0) return timestamp;
        }
        return 0;
      };
      list.sort((a, b) => getTime(b) - getTime(a));
      setSubmittedTestsList(list);
      if (list.length > 0) {
        setSelectedVerificationTestId(list[0].id || list[0]._id);
      }
    } catch (e) {
      console.error("Failed to retrieve candidate submitted tests:", e);
      setSubmittedTestsError('Connection to verification server failed or timed out. Please retry.');
    } finally {
      setSubmittedTestsLoading(false);
    }
  };

  const handleReevalImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    setReevalUploading(true);
    const formData = new FormData();
    formData.append('imageFile', file);
    
    try {
      const res = await fetch(`${API_BASE}/tests/upload-proof`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.url) {
        setReevalProofUrls(prev => [...prev, data.url]);
      } else {
        alert(data.error || "Failed to upload proof image.");
      }
    } catch (err) {
      console.error(err);
      alert("Network Error uploading proof image.");
    } finally {
      setReevalUploading(false);
    }
  };

  const handleApplyReevalSubmit = async (submissionId) => {
    if (!reevalComplaintText.trim()) {
      alert("Please provide a detailed explanation of your complaint.");
      return;
    }
    
    setReevalSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/tests/reevaluation/${submissionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          complaintText: reevalComplaintText,
          complainedQuestions: reevalSelectedQuestions,
          proofImages: reevalProofUrls
        })
      });
      const data = await res.json();
      if (data.success) {
        setShowReevalForm(false);
        setReevalComplaintText('');
        setReevalSelectedQuestions([]);
        setReevalProofUrls([]);
        if (user) fetchSubmittedTestsList(user.id || user._id);
      } else {
        alert(data.error || "Failed to file re-evaluation claim.");
      }
    } catch (err) {
      console.error(err);
      alert("Network Error filing re-evaluation complaint.");
    } finally {
      setReevalSubmitting(false);
    }
  };

  const handleStartWebcam = async () => {
    try {
      if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      setCameraStream(stream);
      setTimeout(() => {
        const videoElement = document.getElementById('setup-webcam-preview');
        if (videoElement) {
          videoElement.srcObject = stream;
        }
      }, 100);
    } catch (err) {
      console.error("Webcam access denied:", err);
      showModalAlert("Camera Permissions Required", "Proctoring requires active Web camera permissions. Please check your browser privacy preferences and allow camera calibration.");
    }
  };

  const handleStartExam = async (testId) => {
    if (window.innerWidth < 1024) {
      showModalAlert(
        "Desktop View Required",
        "To ensure exam integrity, the Online Test Terminal can only be accessed on desktop screens (monitors or laptops). Mobile and tablet devices are not supported. Please switch to a desktop screen and maximize your window to enter the test."
      );
      return;
    }
    setEnteringTestId(testId);
    try {
      const res = await fetch(`${API_BASE}/tests/generate-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateId: user?.id || user?._id,
          testId: testId
        })
      });
      const data = await safeReadJson(res);
      if (!res.ok || !data?.success || !data?.token) {
        setEnteringTestId(null);
        showModalAlert("Access Denied", (data && data.error) || "Failed to generate exam access token.");
        return;
      }
 
      // Redirect to FrontendOT (using port 5174 in development, or /assessment subpath on Netlify)
      const otBaseUrl = window.location.origin.includes('localhost')
        ? 'http://localhost:5174/assessment'
        : `${window.location.origin}/assessment`;
      const userToken = getAuthToken() || '';
      const authParam = userToken ? `&authToken=${encodeURIComponent(userToken)}` : '';
      const examUrl = `${otBaseUrl}/test?token=${data.token}${authParam}`;
      
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
      }
      enterTestSafetyTimerRef.current = setTimeout(() => {
        setEnteringTestId(null);
      }, 10000);

      setTimeout(() => {
        window.location.href = examUrl;
      }, 1200);
    } catch (err) {
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
        enterTestSafetyTimerRef.current = null;
      }
      setEnteringTestId(null);
      console.error(err);
      showModalAlert("Connection Failed", "Unable to establish secure tunnel to Exam portal.");
    }
  };

  const updateQuestionAnswer = (value, fieldName) => {
    setExamAnswers(prev => {
      const updated = [...prev];
      const cur = { ...updated[selectedQuestionIndex] };
      if (fieldName === 'mcq') {
        cur.selectedOptionIndex = value;
      } else {
        cur.submittedCode = value;
      }
      updated[selectedQuestionIndex] = cur;
      return updated;
    });
  };

  const submitExamPayload = async (isAuto) => {
    // Automatically capture the current active question's draft selection/code if any
    let finalAnswers = [...examAnswers];
    if (selectedQuestionIndex >= 0 && selectedQuestionIndex < finalAnswers.length) {
      finalAnswers[selectedQuestionIndex] = {
        ...finalAnswers[selectedQuestionIndex],
        selectedOptionIndex: draftMCQ,
        submittedCode: draftCode
      };
    }

    try {
      await fetch(`${API_BASE}/tests/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: activeSubmission.id || activeSubmission._id,
          answers: finalAnswers,
          proctoringLog: {
            fullscreenExits: proctoringWarnings.fullscreenExits,
            tabSwitches: proctoringWarnings.tabSwitches,
            webcamStatus: cameraStream ? 'active' : 'failed'
          },
          status: isAuto ? 'auto-submitted' : 'submitted'
        })
      });
    } catch (e) {
      console.error(e);
    }

    if (cameraStream) {
      cameraStream.getTracks().forEach(track => track.stop());
      setCameraStream(null);
    }
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(err => console.warn(err));
    }

    setAllowedTestAccess(false);
    setActiveExam(null);
    setActiveSubmission(null);
    setExamAnswers([]);
    setExamConsentChecked(false);
    setView('announcements');

    showModalAlert(
      "Submission Complete",
      isAuto
        ? "Your session has closed or the proctoring warnings limit was reached. Your answers were automatically saved."
        : "Congratulations! Your exam was submitted successfully."
    );
  };

  const handleSubmitExam = async (isAuto = false) => {
    if (!activeSubmission) return;

    if (!isAuto) {
      showModalConfirm(
        "Finalize & Submit Exam",
        "Are you sure you want to finalize and submit your answers? Once submitted, you cannot modify this attempt.",
        () => submitExamPayload(false),
        "Yes, Submit Test",
        "Cancel"
      );
    } else {
      await submitExamPayload(true);
    }
  };

  const handleEditorTabKey = (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      const value = e.target.value;
      const newValue = value.substring(0, start) + "    " + value.substring(end);
      
      setDraftCode(newValue);
      
      setTimeout(() => {
        e.target.selectionStart = e.target.selectionEnd = start + 4;
      }, 0);
    }
  };

  const handleSaveAndNext = () => {
    setExamAnswers(prev => {
      const updated = [...prev];
      updated[selectedQuestionIndex] = {
        ...updated[selectedQuestionIndex],
        selectedOptionIndex: draftMCQ,
        submittedCode: draftCode
      };
      return updated;
    });

    if (selectedQuestionIndex < (activeExam.questions?.length || 1) - 1) {
      setSelectedQuestionIndex(selectedQuestionIndex + 1);
    }
  };

  const handleUploadQuestionImage = async (e, idx) => {
    const file = e.target.files[0];
    if (!file) return;

    setImageUploadingIdx(idx);
    const formData = new FormData();
    formData.append('imageFile', file);

    try {
      const res = await fetch(`${API_BASE}/admin/upload-image`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        const updated = [...newExamQuestions];
        updated[idx].imageUrl = data.url;
        setNewExamQuestions(updated);
        showModalAlert("Upload Successful", "Image uploaded successfully and linked to the question!");
      } else {
        showModalAlert("Upload Error", data.error || "Failed to upload image.");
      }
    } catch (err) {
      console.error(err);
      showModalAlert("Upload Failure", "Network error occurred while uploading image.");
    } finally {
      setImageUploadingIdx(-1);
    }
  };

  // ADMIN EXAM MANAGEMENT ROUTINES
  const handleCreateTest = async (e) => {
    e.preventDefault();
    if (!newExamTitle || !newExamStart || !newExamEnd || newExamQuestions.length === 0) {
      showModalAlert("Validation Error", "Please fill in Test Title, Access Dates, and configure at least 1 question before saving.");
      return;
    }

    const parseLocalDatetime = (dtStr) => {
      if (!dtStr) return new Date();
      const [datePart, timePart] = dtStr.split('T');
      if (!datePart || !timePart) return new Date(dtStr);
      const [year, month, day] = datePart.split('-').map(Number);
      const [hour, minute] = timePart.split(':').map(Number);
      return new Date(year, month - 1, day, hour, minute);
    };

    try {
      const res = await fetch(`${API_BASE}/admin/tests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          _id: editingTestConfigId,
          title: newExamTitle,
          course: newExamCourse,
          courseCode: newExamCourseCode,
          marks: Number(newExamMarks || 0),
          instructions: newExamInstructions,
          duration: Number(newExamDuration || 60),
          startDate: parseLocalDatetime(newExamStart).toISOString(),
          endDate: parseLocalDatetime(newExamEnd).toISOString(),
          questions: newExamQuestions,
          enableAiEvaluation: Boolean(newExamEnableAiEvaluation),
          enablePartialCredit: Boolean(newExamEnablePartialCredit)
        })
      });
      const data = await res.json();
      if (data.success) {
        showModalAlert("Test Configured", editingTestConfigId ? "Online practice test configuration has been updated successfully!" : "Online practice test has been configured and created successfully!");
        setNewExamTitle('');
        setNewExamCourse('');
        setNewExamCourseCode('');
        setNewExamMarks(100);
        setNewExamInstructions('');
        setNewExamDuration(60);
        setNewExamStart('');
        setNewExamEnd('');
        setNewExamQuestions([]);
        setNewExamEnableAiEvaluation(false);
        setNewExamEnablePartialCredit(false);
        setCreatorStep(1);
        setEditingQuestionIdx(null);
        setEditingTestConfigId(null);
        setShowTestCreator(false);
        fetchAdminTests();
      } else {
        showModalAlert("Configuration Error", data.error || "Failed to save test configuration.");
      }
    } catch (err) {
      console.error(err);
      showModalAlert("Connection Failure", "Error connecting to the server to save test configuration.");
    }
  };

  const handleEditTest = (test) => {
    setEditingTestConfigId(test._id || test.id);
    setNewExamTitle(test.title || '');
    setNewExamCourse(test.course || '');
    setNewExamCourseCode(test.courseCode || '');
    setNewExamMarks(test.marks || 100);
    setNewExamInstructions(test.instructions || '');
    setNewExamDuration(test.duration || 60);
    
    // Parse ISO dates to local format YYYY-MM-DDTHH:mm
    const formatToInputLocal = (isoStr) => {
      if (!isoStr) return '';
      const d = new Date(isoStr);
      if (isNaN(d.getTime())) return '';
      const pad = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    };
    
    setNewExamStart(formatToInputLocal(test.startDate));
    setNewExamEnd(formatToInputLocal(test.endDate));
    const normalizedQuestions = (test.questions || []).map(q => {
      const isMulti = q.type === 'mcc' || q.isMultiChoice === true || (Array.isArray(q.correctOptionIndices) && q.correctOptionIndices.length > 1);
      const qType = q.type === 'coding' ? 'coding' : (q.type === 'web' ? 'web' : (isMulti ? 'mcc' : 'scc'));
      const correctOptionIndices = Array.isArray(q.correctOptionIndices)
        ? q.correctOptionIndices.map(Number)
        : (q.correctOptionIndex !== undefined && q.correctOptionIndex !== null ? [Number(q.correctOptionIndex)] : [0]);
      const correctOptionIndex = q.correctOptionIndex !== undefined && q.correctOptionIndex !== null
        ? Number(q.correctOptionIndex)
        : (correctOptionIndices.length > 0 ? correctOptionIndices[0] : 0);
      return {
        ...q,
        type: qType,
        isMultiChoice: isMulti,
        category: (q.category && q.category !== 'Multiple Choice') ? q.category : (qType === 'coding' ? 'Programming' : (qType === 'web' ? 'Web Development' : (isMulti ? 'Multiple Choice' : 'Single Choice'))),
        correctOptionIndex,
        correctOptionIndices
      };
    });
    setNewExamQuestions(normalizedQuestions);
    setNewExamEnableAiEvaluation(Boolean(test.enableAiEvaluation));
    setNewExamEnablePartialCredit(Boolean(test.enablePartialCredit));
    setCreatorStep(1);
    setEditingQuestionIdx(null);
    setShowTestCreator(true);
    
    setTimeout(() => {
      document.getElementById('admin-test-creator-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 150);
  };

  const handleDeleteTest = async (id) => {
    showModalConfirm(
      "Move Test to Recycle Bin",
      "Are you sure you want to move this test configuration to the Recycle Bin? All linked candidate submissions will be safely protected and held in the Recycle Bin for 24 hours.",
      async () => {
        try {
          const res = await fetch(`${API_BASE}/admin/tests/${id}`, {
            method: 'DELETE'
          });
          const data = await res.json();
          if (data.success) {
            showModalAlert("Moved to Recycle Bin", "The test configuration and linked candidate submissions have been moved to the Recycle Bin (24 Hours Retention).");
            fetchAdminTests();
            if (typeof fetchRecycleBinItems === 'function') fetchRecycleBinItems();
            if (selectedExamSubmission && selectedExamSubmission.testId === id) {
              setSelectedExamSubmission(null);
            }
          }
        } catch (err) {
          console.error(err);
          showModalAlert("Deletion Failure", "Failed to move test configuration to Recycle Bin. Please check connection.");
        }
      },
      "Move to Recycle Bin",
      "Cancel"
    );
  };

  const fetchExamSubmissions = async (testId) => {
    const targetId = testId || 'all';
    setLoadingMessage("Fetching exam submission details...");
    try {
      const res = await fetch(`${API_BASE}/admin/tests/submissions/${targetId}`);
      if (!res.ok) {
        console.warn(`[Submissions Fetch] Response returned status ${res.status}`);
        setAdminExamSubmissions([]);
        return;
      }
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        console.warn('[Submissions Fetch] Response is not JSON format');
        setAdminExamSubmissions([]);
        return;
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setAdminExamSubmissions(data);
      } else if (data && Array.isArray(data.submissions)) {
        setAdminExamSubmissions(data.submissions);
      } else {
        setAdminExamSubmissions([]);
      }
    } catch (err) {
      console.error(err);
      setAdminExamSubmissions([]);
    } finally {
      setLoadingMessage('');
    }
  };

  const handleSaveEvaluation = async (e) => {
    e.preventDefault();
    if (!selectedExamSubmission) return;

    const testConfig = adminTests.find(t => (t.id || t._id) === selectedExamSubmission.testId);

    // Automatically calculate total coding score from individual fields
    const totalCodingScore = Object.entries(adminGradingAnswers).reduce((sum, [qId, score]) => {
      const ans = selectedExamSubmission.answers?.find(a => String(a.questionId) === String(qId));
      return (ans && (ans.type === 'coding' || ans.type === 'web')) ? sum + Number(score || 0) : sum;
    }, 0);

    const updatedAnswers = selectedExamSubmission.answers?.map(ans => {
      const questionConfig = testConfig?.questions?.find(q => String(q.id || q._id) === String(ans.questionId));
      const evalRes = codingEvaluationResults[ans.questionId];

      let updatedTestCaseResults = ans.testCaseResults;
      if (evalRes && evalRes.results && Array.isArray(evalRes.results) && evalRes.results.length > 0) {
        updatedTestCaseResults = evalRes.results.map((r, rIdx) => {
          const tc = questionConfig?.testCases?.[rIdx];
          const isAccepted = r.status === 'Accepted' || r.status === 'passed';
          const pts = tc ? Number(tc.points || 0) : Number(r.points || 0);
          return {
            testCaseIndex: rIdx,
            status: r.status || (isAccepted ? 'Accepted' : 'Wrong Answer'),
            points: pts,
            scoredPoints: isAccepted ? pts : 0,
            actualOutput: typeof r.actualOutput === 'string' ? r.actualOutput : (r.stdout !== undefined ? r.stdout : (r.userOutput || '')),
            expectedOutput: typeof r.expectedOutput === 'string' ? r.expectedOutput : (r.output || tc?.output || tc?.expectedOutput || ''),
            input: typeof r.input === 'string' ? r.input : (tc?.input || tc?.sampleInput || ''),
            isSample: Boolean(tc?.isSample || r.isSample),
            executionTimeMs: Number(r.executionTimeMs || r.time || 0),
            memoryUsedKb: Number(r.memoryUsedKb || r.memory || 0)
          };
        });
      }

      const wasManuallyEdited = Boolean(adminManuallyEditedScoresRef.current[String(ans.questionId)] || adminManuallyEditedScores[String(ans.questionId)]);
      return {
        ...ans,
        score: adminGradingAnswers[ans.questionId] !== undefined ? Number(adminGradingAnswers[ans.questionId]) : ans.score,
        isManuallyGraded: Boolean(ans.isManuallyGraded || wasManuallyEdited),
        testCaseResults: updatedTestCaseResults || ans.testCaseResults,
        rawResults: evalRes ? (evalRes.results || null) : ans.rawResults,
        compileError: evalRes ? (evalRes.compileError || null) : (ans.compileError || null),
        consoleTab: ans.consoleTab || 'result'
      };
    });

    try {
      const targetSubId = selectedExamSubmission.id || selectedExamSubmission._id;
      const res = await fetch(`${API_BASE}/admin/tests/evaluate/${targetSubId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codingScore: totalCodingScore,
          feedback: adminGradingFeedback,
          reevaluationStatus: selectedExamSubmission.reevaluation?.applied ? adminReevalStatus : undefined,
          resolutionFeedback: selectedExamSubmission.reevaluation?.applied ? adminReevalResolutionFeedback : undefined,
          answers: updatedAnswers
        })
      });
      const data = await res.json();
      if (data.success) {
        showModalAlert("Evaluation Saved", "Candidate sheet evaluation has been saved successfully! Status marked as evaluated.");
        fetchExamSubmissions(selectedExamSubmission.testId || 'all');
        if (fetchAdminTests) fetchAdminTests();
        setSelectedExamSubmission(null);
        setAdminGradingCodingScore(0);
        setAdminGradingFeedback('');
        setAdminManuallyEditedScores({});
        adminManuallyEditedScoresRef.current = {};
      } else {
        showModalAlert("Evaluation Error", data.error || "Failed to save candidate evaluation.");
      }
    } catch (err) {
      console.error(err);
      showModalAlert("Grading Error", "Error connecting to server to save evaluation.");
    }
  };

  const markQuestionManuallyEdited = (qId) => {
    const key = String(qId);
    adminManuallyEditedScoresRef.current = { ...adminManuallyEditedScoresRef.current, [key]: true };
    setAdminManuallyEditedScores(prev => ({ ...prev, [key]: true }));
  };

  const runAdminCodeVerification = async (questionId, sourceCode, testCases, options = {}) => {
    if (!sourceCode || !testCases || testCases.length === 0) return;
    const { autoUpdateScore = true } = options;
    
    setCodingEvaluationResults(prev => ({
      ...prev,
      [questionId]: { isRunning: true, results: null, compileError: null }
    }));
    
    try {
      const token = getAuthToken();
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE}/tests/run`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ sourceCode, testCases })
      });
      const data = await safeReadJson(res);
      
      if (res.ok && data) {
        const resultsList = data.results || [];
        setCodingEvaluationResults(prev => ({
          ...prev,
          [questionId]: {
            isRunning: false,
            results: resultsList,
            compileError: data.status === 'Compilation Error' ? data.compileError : null,
            success: data.success
          }
        }));

        // Calculate auto-evaluated score based on compiler testcase verdicts
        let autoPoints = 0;
        resultsList.forEach((r, rIdx) => {
          if (r.status === 'Accepted') {
            autoPoints += Number(testCases[rIdx]?.points || 0);
          }
        });

        // Update score only if admin has not manually overridden / resolved an objection
        if (autoUpdateScore && !adminManuallyEditedScoresRef.current[String(questionId)]) {
          setAdminGradingAnswers(prev => ({
            ...prev,
            [questionId]: autoPoints
          }));
        }
      } else {
        setCodingEvaluationResults(prev => ({
          ...prev,
          [questionId]: {
            isRunning: false,
            results: null,
            compileError: data.error || 'Failed to verify code compilation.',
            success: false
          }
        }));
      }
    } catch (e) {
      console.error(e);
      setCodingEvaluationResults(prev => ({
        ...prev,
        [questionId]: {
          isRunning: false,
          results: null,
          compileError: 'Network error occurred during compilation.',
          success: false
        }
      }));
    }
  };

  useEffect(() => {
    if (!selectedExamSubmission) {
      lastVerifiedSubmissionIdRef.current = null;
      setCodingEvaluationResults({});
      setAdminManuallyEditedScores({});
      adminManuallyEditedScoresRef.current = {};
      return;
    }

    const subKey = String(selectedExamSubmission.id || selectedExamSubmission._id || '');
    if (subKey && lastVerifiedSubmissionIdRef.current === subKey) {
      return;
    }

    const testConfig = adminTests.find(t => (t.id || t._id) === selectedExamSubmission.testId);
    if (!testConfig) return;

    lastVerifiedSubmissionIdRef.current = subKey;
    selectedExamSubmission.answers?.forEach(ans => {
      if (ans.type === 'coding') {
        const alreadyEvaluated = Boolean(
          ans.isManuallyGraded ||
          ans.isObjectionResolved ||
          (Array.isArray(ans.testCaseResults) && ans.testCaseResults.length > 0)
        );
        if (alreadyEvaluated) return;
        const questionConfig = testConfig.questions?.find(q => String(q.id || q._id) === String(ans.questionId));
        if (questionConfig && ans.submittedCode) {
          runAdminCodeVerification(ans.questionId, ans.submittedCode, questionConfig.testCases, { autoUpdateScore: true });
        }
      }
    });
  }, [selectedExamSubmission, adminTests]);

  useEffect(() => {
    fetchConfig();
    generateCaptcha();

    const token = getAuthToken();
    const expMs = parseJwtExp(token);
    if (!token || (expMs && Date.now() >= expMs)) {
      clearAuthToken();
      try {
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
      } catch (e) {}
      setUser(null);
      return;
    }

    let resolvedUser = null;
    const derivedFromToken = parseJwtUser(token);

    try {
      const stored = localStorage.getItem('bics_session');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.user && (!parsed.expiry || Date.now() < parsed.expiry)) {
          // Cross-validate: stored session role MUST match active cryptographically-signed JWT
          if (derivedFromToken && parsed.user.role !== derivedFromToken.role) {
            resolvedUser = derivedFromToken;
            localStorage.setItem('bics_session', JSON.stringify({ user: derivedFromToken, expiry: parsed.expiry }));
          } else {
            resolvedUser = parsed.user;
          }
        } else {
          localStorage.removeItem('bics_session');
          clearAuthToken();
        }
      }
    } catch (e) {
      try { localStorage.removeItem('bics_session'); } catch (_) {}
      clearAuthToken();
    }

    if (!resolvedUser) {
      try {
        const temp = sessionStorage.getItem('bics_session');
        if (temp) {
          const parsed = JSON.parse(temp);
          if (parsed?.user) {
            if (derivedFromToken && parsed.user.role !== derivedFromToken.role) {
              resolvedUser = derivedFromToken;
            } else {
              resolvedUser = parsed.user;
            }
          }
        }
      } catch (e) {}
    }

    if (!resolvedUser) {
      resolvedUser = derivedFromToken;
    }

    if (resolvedUser) {
      if (derivedFromToken && resolvedUser.role !== derivedFromToken.role) {
        resolvedUser = derivedFromToken;
      }
      setUser(resolvedUser);

      // Cleanse any stale admin redirect url from session storage when a non-admin is active
      const searchParams = new URLSearchParams(window.location.search || '');
      const rawRedirect = searchParams.get('redirect') || searchParams.get('returnUrl') || sessionStorage.getItem('bics_redirect_url');
      if (rawRedirect && (rawRedirect.includes('/admin') || rawRedirect.includes('admin_')) && resolvedUser.role !== 'admin') {
        try {
          sessionStorage.removeItem('bics_redirect_url');
          localStorage.removeItem('bics_redirect_url');
        } catch (_) {}
      }

      const pathname = window.location.pathname || '';
      const hasRedirectTarget = Boolean(
        searchParams.get('redirect') ||
        searchParams.get('returnUrl') ||
        sessionStorage.getItem('bics_redirect_url')
      );
      const isLoginOrRoot =
        pathname === '/' ||
        pathname === '/main' ||
        pathname === '/main/' ||
        pathname === '/login' ||
        pathname === '/main/login';
      if (isLoginOrRoot || hasRedirectTarget) {
        handlePostLoginRedirect(resolvedUser, token);
      }
    } else {
      setUser(null);
    }
  }, []);

  // Listen for session expiry event from API client interceptor
  useEffect(() => {
    const handleAuthExpired = () => {
      if (redirectSafetyTimerRef.current) {
        clearTimeout(redirectSafetyTimerRef.current);
        redirectSafetyTimerRef.current = null;
      }
      if (enterTestSafetyTimerRef.current) {
        clearTimeout(enterTestSafetyTimerRef.current);
        enterTestSafetyTimerRef.current = null;
      }
      isRedirectingRef.current = false;
      isLoggingOutRef.current = false;
      lastFetchedUserIdRef.current = null;
      setAuthLoading(false);
      setLoadingMessage('');
      setEnteringTestId(null);
      setUser(null);
      setStudentProfile(null);
      setActiveStudentTests([]);
      setSubmittedTestsList([]);
      setStudentSubmissions([]);
      setStudentObjectionsList([]);
      setStudentTickets([]);
      setLedgerQrData(null);
      setViewState('login');
      if (!window.location.pathname.includes('/verify-transcript/')) {
        navigate('/login', { replace: true });
      }
    };
    window.addEventListener('bics_auth_expired', handleAuthExpired);
    return () => window.removeEventListener('bics_auth_expired', handleAuthExpired);
  }, [navigate]);

  // Short-polling active student tests status when view === 'tests'
  useEffect(() => {
    if (view !== 'tests' || !user || !isStudentRole(user.role)) return;
    
    const interval = setInterval(() => {
      fetchStudentActiveTests();
    }, 5000);
    
    return () => clearInterval(interval);
  }, [view, user?.id, user?.role]);

  useEffect(() => {
    if (systemConfig) {
      setAdminTimetableNotice(systemConfig.timetableNotice || '');
      if (systemConfig.timetable && systemConfig.timetable.length > 0) {
        const normalizedSlots = systemConfig.timetable.map((slot) => {
          const codeStr = String(slot?.code || '').trim();
          const courseStr = String(slot?.course || slot?.name || '').trim();
          const isLab = /(?:L|P)$/i.test(codeStr) || /\blab\b/i.test(courseStr);
          return {
            ...slot,
            mode: (typeof slot?.mode === 'string' && slot.mode.trim()) ? slot.mode.trim() : (isLab ? 'Computer Lab' : 'Online Proctored'),
            reportTime: (typeof slot?.reportTime === 'string' && slot.reportTime.trim()) ? slot.reportTime.trim() : (isLab ? '01:30 PM' : '09:30 AM')
          };
        });
        setAdminTimetable(normalizedSlots);
      }
      if (systemConfig.classTests) {
        setAdminClassTests(systemConfig.classTests);
      }
      if (systemConfig.examType) {
        setAdminExamType(systemConfig.examType);
      }
    }
  }, [systemConfig]);

  // ONLINE TEST - TIMER & PROCTORING LISTENERS EFFECT
  useEffect(() => {
    if (view !== 'onlinetest' || !activeExam) return;

    const timerInterval = setInterval(() => {
      setTimerSeconds(prev => {
        if (prev <= 1) {
          clearInterval(timerInterval);
          handleSubmitExam(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setProctoringWarnings(prev => {
          const currentTotal = prev.fullscreenExits + prev.tabSwitches + 1;
          if (currentTotal >= 3) {
            clearInterval(timerInterval);
            handleSubmitExam(true);
          } else {
            setProctoringAlertMessage("Malpractice Warning: Fullscreen mode was exited. Fullscreen is mandatory during the exam session.");
            setShowProctoringWarningModal(true);
          }
          return { ...prev, fullscreenExits: prev.fullscreenExits + 1 };
        });
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        setProctoringWarnings(prev => {
          const currentTotal = prev.fullscreenExits + prev.tabSwitches + 1;
          if (currentTotal >= 3) {
            clearInterval(timerInterval);
            handleSubmitExam(true);
          } else {
            setProctoringAlertMessage("Malpractice Warning: Tab switch detected. You are strictly forbidden from switching tabs or leaving the examination view.");
            setShowProctoringWarningModal(true);
          }
          return { ...prev, tabSwitches: prev.tabSwitches + 1 };
        });
      }
    };

    const handleWindowBlur = () => {
      if (modalState && modalState.isOpen) return;
      setProctoringWarnings(prev => {
        const currentTotal = prev.fullscreenExits + prev.tabSwitches + 1;
        if (currentTotal >= 3) {
          clearInterval(timerInterval);
          handleSubmitExam(true);
        } else {
          setProctoringAlertMessage("Malpractice Warning: Browser lost focus. Ensure you do not switch active windows.");
          setShowProctoringWarningModal(true);
        }
        return { ...prev, tabSwitches: prev.tabSwitches + 1 };
      });
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      clearInterval(timerInterval);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [view, activeExam, examAnswers, proctoringWarnings, modalState]);

  // Sync draft states when selecting a different question
  useEffect(() => {
    if (activeExam && examAnswers && examAnswers[selectedQuestionIndex]) {
      const saved = examAnswers[selectedQuestionIndex];
      setDraftMCQ(saved.selectedOptionIndex !== undefined ? saved.selectedOptionIndex : -1);
      setDraftCode(saved.submittedCode || '');
    }
  }, [selectedQuestionIndex, activeExam, examAnswers]);

  const fetchDynamicCourses = async () => {
    try {
      const endpoint = getAuthToken() ? `${API_BASE}/courses/active` : `${API_BASE}/courses/catalog`;
      const res = await fetch(endpoint);
      const data = await safeReadJson(res);
      if (res.ok && data?.success && Array.isArray(data.courses)) {
        setDynamicCourses(data.courses);
        return data.courses;
      }
    } catch (e) {
      console.error('Error fetching dynamic course catalog:', e);
    }
    return null;
  };

  const dynamicCourseObjects = React.useMemo(() => {
    if (Array.isArray(dynamicCourses) && dynamicCourses.length > 0) {
      return dynamicCourses.map(c => {
        const code = String(c.courseCode || c.code || '').trim();
        const name = String(c.courseName || c.name || '').trim();
        const typeRaw = String(c.courseType || c.type || (/L$/i.test(code) ? 'lab' : 'theory')).toLowerCase();
        return {
          code,
          courseCode: code,
          name,
          courseName: name,
          type: typeRaw === 'lab' || typeRaw === 'practical' ? 'Practical Lab' : 'Theory',
          courseType: typeRaw === 'lab' || typeRaw === 'practical' ? 'lab' : 'theory',
          credits: c.credits !== undefined && c.credits !== null ? Number(c.credits).toFixed(1) : (typeRaw === 'lab' ? '2.0' : '4.0'),
          examMode: c.examMode || (typeRaw === 'lab' ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)'),
          semester: c.semesterTitle || c.semesterCode || 'Semester I',
          semesterCode: c.semesterCode || 'SEM-1',
          batch: c.batch || '2026 Regular',
          isRepeatAssignment: Boolean(c.isRepeatAssignment)
        };
      });
    }
    return COURSES_LIST.map(str => {
      const [code, ...rest] = str.split(' - ');
      const cCode = (code || '').trim();
      const isLab = /L$/i.test(cCode);
      return {
        code: cCode,
        courseCode: cCode,
        name: rest.join(' - ').trim(),
        courseName: rest.join(' - ').trim(),
        type: isLab ? 'Practical Lab' : 'Theory',
        courseType: isLab ? 'lab' : 'theory',
        credits: isLab ? '2.0' : '4.0',
        examMode: isLab ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)',
        semester: 'Semester I',
        semesterCode: 'SEM-1',
        batch: '2026 Regular'
      };
    });
  }, [dynamicCourses]);

  const dynamicCourseStrings = React.useMemo(
    () => dynamicCourseObjects.map(c => `${c.code} - ${c.name}`),
    [dynamicCourseObjects]
  );

  const openDiscrepancyTicket = ({ category = 'Result / Grade Discrepancy', subject = '', message = '' } = {}) => {
    setContactCategory(category);
    setContactSubject(subject);
    setContactMessage(message);
    setContactSuccess('');
    setContactError('');
    setContactSubView('form');
    setView('contact');
  };

  const fetchConfig = async () => {
    setConfigLoading(true);
    setConfigError('');
    try {
      const res = await fetch(`${API_BASE}/config`);
      const data = await safeReadJson(res);
      if (!res.ok || !data || data.error) {
        setConfigError(
          (data && data.error) || 'Unable to reach the BICS server. It may be waking up — please retry.'
        );
        return null;
      }
      setSystemConfig(prev => ({ ...(prev || {}), ...data }));
      fetchDynamicCourses();
      return data;
    } catch (e) {
      console.error('Error fetching system config:', e);
      setConfigError('Connection to BICS server failed or timed out. Please check your network and retry.');
      return null;
    } finally {
      setConfigLoading(false);
    }
  };

  const fetchCandidates = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/candidates`);
      const data = await safeReadJson(res);
      if (res.ok && Array.isArray(data)) {
        setCandidatesList(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchStudentProfile = async () => {
    if (!user || !isStudentRole(user.role)) return null;
    const targetUserId = user.id || user._id || user.username;
    if (!targetUserId) return null;
    setProfileLoading(true);
    setProfileError('');
    try {
      const res = await fetch(`${API_BASE}/candidate/profile/${encodeURIComponent(targetUserId)}`);
      const data = await safeReadJson(res);
      if (!res.ok || !data || data.error || (!data._id && !data.id && !data.studentId)) {
        setProfileError(
          (data && data.error) || 'Unable to load your candidate profile right now. Please retry.'
        );
        return null;
      }
      setStudentProfile(data);
      if (data.studentId) {
        fetchStudentSubmissions(data.studentId);
      }
      // Hydrate registration form ONLY if candidate hasn't started editing in this session AND server actually holds real registration/draft values
      const rd = data.registrationData || {};
      const hasMeaningfulServerReg = Boolean(
        rd.preferredName || rd.dob || rd.collegeEmail || rd.personalPhone || rd.permanentAddress || rd.academics?.classXII?.board
      );
      const serverDraftForm = (!data.registrationSubmitted && data.registrationDraft?.form) ? data.registrationDraft.form : null;

      if (!regDirtyRef.current && (hasMeaningfulServerReg || serverDraftForm)) {
        const defaults = createInitialRegForm();
        const serverRegMapped = hasMeaningfulServerReg ? {
          legalName: rd.legalName || data.name || '',
          preferredName: rd.preferredName || '',
          dob: rd.dob || '',
          gender: rd.gender || '',
          bloodGroup: rd.bloodGroup || '',
          nationality: rd.nationality || 'Indian',
          motherTongue: rd.motherTongue || '',
          abcApaarId: rd.abcApaarId || '',
          govtIdType: rd.govtIdType || '',
          govtIdLast4: rd.govtIdLast4 || '',
          permanentAddress: rd.permanentAddress || '',
          localAddress: rd.localAddress || '',
          billingAddress: rd.billingAddress || '',
          residenceType: rd.residenceType || 'Day Scholar (With Family)',
          hostelBlockOrPgDetails: rd.hostelBlockOrPgDetails || '',
          permStruct: rd.structuredAddresses?.permanent && Object.keys(rd.structuredAddresses.permanent).length > 0
            ? { ...defaults.permStruct, ...rd.structuredAddresses.permanent }
            : { ...defaults.permStruct, line1: rd.permanentAddress || '' },
          localStruct: rd.structuredAddresses?.local && Object.keys(rd.structuredAddresses.local).length > 0
            ? { ...defaults.localStruct, ...rd.structuredAddresses.local }
            : { ...defaults.localStruct, line1: rd.localAddress || '' },
          fatherName: rd.parents?.fatherName || '',
          fatherOccupation: rd.parents?.fatherOccupation || '',
          fatherPhone: rd.parents?.fatherPhone || '',
          motherName: rd.parents?.motherName || '',
          motherOccupation: rd.parents?.motherOccupation || '',
          motherPhone: rd.parents?.motherPhone || '',
          emergencyName: rd.emergencyContact?.name || '',
          emergencyRelation: rd.emergencyContact?.relationship || '',
          emergencyAddress: rd.emergencyContact?.address || '',
          emergencyPhone: rd.emergencyContact?.phone || '',
          emergencyEmail: rd.emergencyContact?.email || '',
          personalPhone: rd.personalPhone || '',
          alternatePhone: rd.alternatePhone || '',
          personalEmail: rd.personalEmail || '',
          collegeEmail: rd.collegeEmail || '',
          xBoard: rd.academics?.classX?.board || '',
          xSchool: rd.academics?.classX?.school || '',
          xYear: rd.academics?.classX?.passingYear || '',
          xScoreType: rd.academics?.classX?.scoreType || 'Percentage',
          xScoreValue: rd.academics?.classX?.scoreValue || '',
          xiiBoard: rd.academics?.classXII?.board || '',
          xiiStream: rd.academics?.classXII?.stream || '',
          xiiInstitution: rd.academics?.classXII?.institution || '',
          xiiYear: rd.academics?.classXII?.passingYear || '',
          xiiScoreType: rd.academics?.classXII?.scoreType || 'Percentage',
          xiiScoreValue: rd.academics?.classXII?.scoreValue || '',
          admissionMode: rd.academics?.admissionMode || 'Regular Merit / CAP',
          priorComputingSkills: Array.isArray(rd.academics?.priorComputingSkills) ? rd.academics.priorComputingSkills : [],
          accommodationRequired: Boolean(rd.accommodations?.required),
          accommodationDetails: rd.accommodations?.details || '',
          medicalNotes: rd.medicalNotes || '',
          hasPersonalLaptop: rd.technicalProfile?.hasPersonalLaptop || 'Yes',
          preferredOs: rd.technicalProfile?.preferredOs || 'Windows',
          githubHandle: rd.technicalProfile?.githubHandle || ''
        } : {};
        setRegForm({
          ...defaults,
          ...serverRegMapped,
          ...(serverDraftForm || {})
        });
      } else if (!regDirtyRef.current && data.name) {
        setRegForm(prev => prev.legalName ? prev : { ...prev, legalName: data.name });
      }
      return data;
    } catch (e) {
      console.error('Error fetching student profile:', e);
      setProfileError('Connection to candidate profile service failed or timed out. Please retry.');
      return null;
    } finally {
      setProfileLoading(false);
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    isLoggingOutRef.current = false;
    isRedirectingRef.current = false;
    lastFetchedUserIdRef.current = null;

    if (captchaInput !== captchaCode) {
      setLoginError("Incorrect CAPTCHA. Please try again.");
      generateCaptcha();
      return;
    }

    setAuthLoading(true);
    setLoadingMessage("Authenticating credentials & securing portal session...");

    try {
      const res = await fetch(`${API_BASE}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...loginCreds, rememberMe }),
        timeoutMs: 30000,
        retry: false
      });
      const data = await safeReadJson(res);
      
      setTimeout(() => {
        if (res.ok && data && data.success) {
          setLoginCreds({ username: '', password: '' });
          const resolvedRole = data.role || 'student';
          let userObj = null;
          if (resolvedRole === 'admin') {
            userObj = { id: 'admin', role: 'admin', name: data.name || 'Administrator' };
          } else {
            userObj = { id: data.id, role: resolvedRole, name: data.name || 'Student' };
          }

          // Store session: exact server JWT exp timestamp
          const jwtExp = parseJwtExp(data.token);
          const sessionExpiry = jwtExp || (Date.now() + (rememberMe ? (7 * 24 * 60 * 60 * 1000) : (24 * 60 * 60 * 1000)));
          const sessionData = {
            user: userObj,
            expiry: sessionExpiry
          };

          if (data.token) {
            setAuthToken(data.token, rememberMe);
            try {
              if (jwtExp) {
                localStorage.setItem('bics_token_expiry', String(jwtExp));
              }
            } catch (_) {}
          }

          try {
            localStorage.setItem('bics_session', JSON.stringify(sessionData));
            sessionStorage.setItem('bics_session', JSON.stringify(sessionData));
            // Cross-tab synchronization triggers
            localStorage.setItem('bics_login_signal', String(Date.now()));
            localStorage.removeItem('bics_login_signal');
            if (typeof BroadcastChannel !== 'undefined') {
              const ch = new BroadcastChannel('bics_auth_sync');
              ch.postMessage({ type: 'BICS_LOGIN', user: userObj, token: data.token });
              ch.close();
            }
          } catch (_) {}

          setUser(userObj);
          handlePostLoginRedirect(userObj, data.token);
        } else {
          setAuthLoading(false);
          setLoadingMessage('');
          setLoginError(
            (data && data.error) ||
            (res.status >= 502
              ? 'Server is waking up or temporarily unavailable. Please wait a moment and try again.'
              : 'Invalid credentials or login rejected.')
          );
          generateCaptcha();
        }
      }, 450);
    } catch (err) {
      setAuthLoading(false);
      setLoadingMessage('');
      setLoginError(err?.name === 'AbortError'
        ? 'Login request timed out while waking server. Please try again.'
        : 'Login connection failed. Please check your network and retry.');
      generateCaptcha();
    }
  };

  const handleLogout = () => {
    isLoggingOutRef.current = true;
    if (redirectSafetyTimerRef.current) {
      clearTimeout(redirectSafetyTimerRef.current);
      redirectSafetyTimerRef.current = null;
    }
    if (enterTestSafetyTimerRef.current) {
      clearTimeout(enterTestSafetyTimerRef.current);
      enterTestSafetyTimerRef.current = null;
    }
    setFeedbackAnswers({});
    setActiveCourseFeedbackIdx(0);
    setFeedbackSuccess('');
    setAuthLoading(true);
    setLoadingMessage("Signing out & clearing session cache...");
    
    const currentToken = getAuthToken() || '';

    // SYNCHRONOUSLY and IMMEDIATELY eradicate tokens and session from storage
    clearAuthToken();
    try {
      localStorage.removeItem('bics_session');
      sessionStorage.removeItem('bics_session');
      localStorage.removeItem('kata_handle');
      sessionStorage.removeItem('bics_redirect_url');
      localStorage.removeItem('bics_redirect_url');
      localStorage.removeItem('bics_token_expiry');
      // Trigger native storage event across all tabs
      localStorage.setItem('bics_logout_signal', String(Date.now()));
      localStorage.removeItem('bics_logout_signal');
    } catch (e) {}

    if (user || currentToken) {
      fetch(`${API_BASE}/logout`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': currentToken ? `Bearer ${currentToken}` : ''
        },
        body: JSON.stringify({ 
          username: user?.name || user?.id || '', 
          role: user?.role || '',
          token: currentToken
        })
      }).catch(err => console.error(err));
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('bics_auth_sync');
        channel.postMessage({ type: 'BICS_LOGOUT' });
        channel.close();
      }
    } catch (e) {}

    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    if (isLocal) {
      try {
        const wsIframe = document.createElement('iframe');
        wsIframe.style.display = 'none';
        wsIframe.src = 'http://localhost:5175/athenaeum/logout?clean=1';
        document.body.appendChild(wsIframe);
        setTimeout(() => {
          try { wsIframe.remove(); } catch (e) {}
        }, 3000);
      } catch (e) {}

      try {
        const otIframe = document.createElement('iframe');
        otIframe.style.display = 'none';
        otIframe.src = 'http://localhost:5174/assessment/logout?clean=1';
        document.body.appendChild(otIframe);
        setTimeout(() => {
          try { otIframe.remove(); } catch (e) {}
        }, 3000);
      } catch (e) {}
    }
    
    setTimeout(() => {
      isLoggingOutRef.current = false;
      isRedirectingRef.current = false;
      lastFetchedUserIdRef.current = null;
      setAuthLoading(false);
      setLoadingMessage('');
      setEnteringTestId(null);
      setUser(null);
      setStudentProfile(null);
      setProfileError('');
      setActiveStudentTests([]);
      setSubmittedTestsList([]);
      setStudentSubmissions([]);
      setStudentObjectionsList([]);
      setStudentTickets([]);
      setLedgerQrData(null);
      setFeedbackAnswers({});
      setActiveCourseFeedbackIdx(0);
      setFeedbackSuccess('');
      setAdminEmailPendingCount(0);
      setVerificationCooldown(0);
      setChangePasswordCooldown(0);
      setIsMobileSidebarOpen(false);
      regDirtyRef.current = false;
      setRegForm(createInitialRegForm());
      setPhotoFile(null);
      setSigFile(null);
      setUndertakingFile(null);
      setSupportingDocFile(null);
      clearAuthToken();
      try {
        localStorage.removeItem('bics_session');
        sessionStorage.removeItem('bics_session');
        localStorage.removeItem('kata_handle');
        sessionStorage.removeItem('bics_redirect_url');
        localStorage.removeItem('bics_redirect_url');
      } catch (e) {}
      setShowLogoutModal(false);
      setViewState('login');
      navigate('/login', { replace: true });
    }, 900);
  };
  handleLogoutRef.current = handleLogout;

  // Admin Config triggers
  const handleToggleSetting = async (field, value) => {
    try {
      const body = {};
      body[field] = value;
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleAddAnnouncement = async (e) => {
    e.preventDefault();
    if (!newAnnouncement.trim()) return;
    const list = [...(systemConfig.announcements || [])];
    list.unshift({
      id: Date.now(),
      date: new Date().toISOString().split('T')[0],
      text: newAnnouncement
    });
    try {
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announcements: list })
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
        setNewAnnouncement('');
        setAdminMessage("Announcement added successfully.");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleRegisterCandidateByAdmin = async (e) => {
    e.preventDefault();
    setAdminError('');
    setAdminMessage('');
    try {
      const res = await fetch(`${API_BASE}/admin/register-candidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newCandidate)
      });
      const data = await res.json();
      if (data.success) {
        setNewCandidate({ studentId: '', name: '', username: '', password: '', eligible: false });
        setAdminMessage("Candidate registered successfully!");
        fetchCandidates();
      } else {
        setAdminError(data.error);
      }
    } catch (e) {
      setAdminError("Connection to backend failed.");
    }
  };

  const handleToggleEligibility = async (candId, currentStatus) => {
    try {
      const res = await fetch(`${API_BASE}/admin/set-eligibility/${candId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eligible: !currentStatus })
      });
      const data = await res.json();
      if (data.success) {
        fetchCandidates();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleVerifyRegistration = async (candId, status, remarks = '') => {
    try {
      const res = await fetch(`${API_BASE}/admin/verify-registration/${candId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, remarks })
      });
      const data = await res.json();
      if (data.success) {
        setAdminMessage(`Registration status updated to ${status}`);
        setAdminRegRemarks('');
        fetchCandidates();
        setSelectedCandidate(null);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateExamType = async (newType) => {
    setAdminExamType(newType);
    try {
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examType: newType })
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
        setAdminMessage(`Active exam type switched to ${newType === 'midsem' ? 'Mid' : 'End'} Semester.`);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleUpdateTimetableNotice = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ examType: adminExamType, timetableNotice: adminTimetableNotice })
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
        setAdminMessage("Timetable general notice updated successfully.");
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveExamTimetable = async (e) => {
    if (e) e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          examType: adminExamType,
          timetable: adminTimetable
        })
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
        setAdminMessage("Examination schedule and type saved successfully.");
      }
    } catch (e) {
      console.error(e);
      setAdminMessage("Failed to save exam schedule.");
    }
  };

  const handleSaveClassTests = async (e) => {
    if (e) e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/admin/config`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          classTests: adminClassTests
        })
      });
      const data = await res.json();
      if (data.success) {
        setSystemConfig(data.config);
        setAdminMessage("Class tests schedule saved successfully.");
      }
    } catch (e) {
      console.error(e);
      setAdminMessage("Failed to save class tests.");
    }
  };

  const handleTimetableCellChange = (index, field, value) => {
    const list = [...adminTimetable];
    list[index] = { ...list[index], [field]: value };
    setAdminTimetable(list);
  };

  const handleAddTimetableRow = () => {
    setAdminTimetable([
      ...adminTimetable,
      { code: "CS-10X", course: "Custom Course Name", category: "theory", date: "", time: "", mode: "Online Proctored", reportTime: "09:30 AM", marks: 50 }
    ]);
  };

  const handleRemoveTimetableRow = (index) => {
    const list = adminTimetable.filter((_, idx) => idx !== index);
    setAdminTimetable(list);
  };

  const handleAddClassTestRow = () => {
    setAdminClassTests([
      ...adminClassTests,
      { id: "ct-" + Date.now(), courseName: "Introduction to Computer Science", date: "", time: "", topic: "Standard Topic Details", marks: 20 }
    ]);
  };

  const handleRemoveClassTestRow = (index) => {
    const list = adminClassTests.filter((_, idx) => idx !== index);
    setAdminClassTests(list);
  };

  const handleClassTestCellChange = (index, field, value) => {
    const list = [...adminClassTests];
    list[index][field] = value;
    setAdminClassTests(list);
  };

  const fetchAdminObjections = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/objections`);
      if (res.ok) {
        const data = await res.json();
        setAdminObjectionsList(Array.isArray(data) ? data : (data && Array.isArray(data.objections) ? data.objections : []));
      } else {
        setAdminObjectionsList([]);
      }
    } catch (err) {
      console.error("Failed to fetch admin objections:", err);
      setAdminObjectionsList([]);
    }
  };

  const handleResolveObjection = async (e) => {
    if (e) e.preventDefault();
    if (!adminObjectionModal.objection) return;
    setAdminObjectionModal(prev => ({ ...prev, submitting: true, error: '', success: '' }));
    try {
      const res = await fetch(`${API_BASE}/admin/tests/objection/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId: adminObjectionModal.objection.submissionId,
          questionId: adminObjectionModal.objection.questionId,
          questionIndex: adminObjectionModal.objection.questionIndex,
          status: adminObjectionModal.status,
          adminRemarks: adminObjectionModal.adminRemarks,
          revisedMarks: adminObjectionModal.status === 'resolved' ? Number(adminObjectionModal.revisedMarks || 0) : undefined
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAdminObjectionModal(prev => ({ ...prev, submitting: false, success: 'Objection status and marks updated successfully.' }));
        setTimeout(() => {
          setAdminObjectionModal(prev => ({ ...prev, isOpen: false }));
          fetchAdminObjections();
          if (adminObjectionModal.objection?.testId && fetchExamSubmissions) {
            fetchExamSubmissions(adminObjectionModal.objection.testId);
          }
          if (fetchStudentActiveTests) fetchStudentActiveTests();
        }, 1000);
      } else {
        setAdminObjectionModal(prev => ({ ...prev, submitting: false, error: data.error || 'Failed to resolve objection.' }));
      }
    } catch (err) {
      setAdminObjectionModal(prev => ({ ...prev, submitting: false, error: 'Network error communicating with backend.' }));
    }
  };

  const fetchAdminEmailSummary = async () => {
    try {
      const res = await fetch(`${API_BASE}/admin/emails?limit=1`);
      if (res.ok) {
        const data = await res.json();
        setAdminEmailPendingCount(Number(data?.summary?.needsAttention || 0));
      }
    } catch (err) {
      console.error("Failed to fetch admin email summary:", err);
    }
  };

  const fetchRecycleBinItems = async () => {
    setRecycleBinLoading(true);
    setRecycleBinError('');
    try {
      const res = await fetch(`${API_BASE}/admin/recycle-bin`);
      if (res.ok) {
        const data = await res.json();
        setRecycleBinItems(Array.isArray(data) ? data : []);
      } else {
        setRecycleBinItems([]);
      }
    } catch (err) {
      console.error("Failed to fetch recycle bin items:", err);
      setRecycleBinItems([]);
      setRecycleBinError('Could not connect to backend to fetch recycle bin items.');
    } finally {
      setRecycleBinLoading(false);
    }
  };

  wakeSyncRef.current = async (force = false) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    const hasMissingCoreData =
      !systemConfig ||
      !!configError ||
      (user && isStudentRole(user.role) && (!studentProfile || !!profileError));

    if (!force && !hasMissingCoreData && now - lastWakeSyncAtRef.current < 30000) {
      return;
    }
    lastWakeSyncAtRef.current = now;

    if (!systemConfig || configError || force) {
      fetchConfig();
    }

    const activeToken = getAuthToken();
    if (!user || !activeToken) return;

    if (force || now - lastSessionVerifyAtRef.current > 60000) {
      await verifySessionWithBackend();
    }

    const uid = user.id || user._id;
    if (isStudentRole(user.role)) {
      if (!studentProfile || profileError || force || view === 'hallticket' || view === 'register' || view === 'info') {
        fetchStudentProfile();
      }
      if (view === 'tests' || view === 'onlinetest') {
        fetchStudentActiveTests();
      } else if (view === 'verification' && uid) {
        fetchSubmittedTestsList(uid);
      } else if (view === 'submissions') {
        fetchStudentSubmissions(studentProfile?.studentId || user?.studentId || user?.username || uid);
      } else if (view === 'objections') {
        fetchStudentObjections(uid);
      } else if (view === 'contact' && uid) {
        fetchStudentTickets(uid);
      }
    } else if (user.role === 'admin') {
      if (view === 'admin') {
        fetchConfig();
      } else if (view === 'admin_candidates') {
        fetchCandidates();
      } else if (view === 'admin_tests') {
        fetchAdminTests();
      } else if (view === 'admin_emails') {
        fetchAdminEmailSummary();
      } else if (view === 'admin_submissions') {
        fetchAdminSubmissions();
      } else if (view === 'admin_objections') {
        fetchAdminObjections();
      }
    }
  };

  // Synchronize data fetching whenever active view or user identity/role changes
  useEffect(() => {
    if (!user) {
      lastFetchedUserIdRef.current = null;
      return;
    }
    const userId = user.id || user._id;
    const userKey = `${user.role || ''}:${userId || ''}`;
    const isInitialUserHydration = lastFetchedUserIdRef.current !== userKey;
    if (isInitialUserHydration) {
      lastFetchedUserIdRef.current = userKey;
    }

    if (!systemConfig && view !== 'announcements' && view !== 'admin') {
      fetchConfig();
    }

    if (isStudentRole(user.role)) {
      if (isInitialUserHydration) {
        fetchStudentProfile();
        fetchStudentObjections(userId);
        fetchDynamicCourses();
      } else if (!studentProfile && view !== 'register' && view !== 'info' && view !== 'hallticket') {
        fetchStudentProfile();
      }

      switch (view) {
        case 'announcements':
          fetchConfig();
          break;
        case 'register':
        case 'info':
        case 'hallticket':
        case 'midsem':
        case 'endsem':
        case 'exit':
          if (!isInitialUserHydration) fetchStudentProfile();
          break;
        case 'attendance':
        case 'schedule':
          fetchConfig();
          if (!isInitialUserHydration) fetchStudentProfile();
          break;
        case 'verification':
          if (userId) fetchSubmittedTestsList(userId);
          break;
        case 'tests':
        case 'onlinetest':
          fetchStudentActiveTests();
          break;
        case 'lectures':
          fetchVideoLectures();
          break;
        case 'materials':
          fetchCourseMaterials();
          break;
        case 'submissions':
          fetchStudentSubmissions(studentProfile?.studentId || user?.studentId || user?.username || userId);
          break;
        case 'objections':
          if (!isInitialUserHydration) fetchStudentObjections(userId);
          break;
        case 'contact':
          if (userId) fetchStudentTickets(userId);
          break;
        default:
          break;
      }
    } else if (user.role === 'admin') {
      if (isInitialUserHydration) {
        fetchConfig();
        fetchCandidates();
        fetchAdminTests();
        fetchAdminSubmissions();
        fetchAdminEmailSummary();
        fetchAdminObjections();
        fetchRecycleBinItems();
        fetchVideoLectures();
        fetchCourseMaterials();
      }

      switch (view) {
        case 'admin':
        case 'admin_counterfoil':
          if (!isInitialUserHydration) fetchConfig();
          break;
        case 'admin_candidates':
          if (!isInitialUserHydration) fetchCandidates();
          break;
        case 'admin_attendance':
          if (!isInitialUserHydration) {
            fetchCandidates();
            fetchAdminTests();
          }
          break;
        case 'admin_coursework':
          if (!isInitialUserHydration) {
            fetchVideoLectures();
            fetchCourseMaterials();
          }
          break;
        case 'admin_tests':
          if (!isInitialUserHydration) fetchAdminTests();
          break;
        case 'admin_logs':
          fetchSystemLogs();
          break;
        case 'admin_emails':
          if (!isInitialUserHydration) fetchAdminEmailSummary();
          break;
        case 'admin_proctoring':
          fetchLiveSubmissions();
          break;
        case 'admin_tickets':
          fetchAdminTickets();
          break;
        case 'admin_submissions':
          if (!isInitialUserHydration) fetchAdminSubmissions();
          break;
        case 'admin_objections':
          if (!isInitialUserHydration) fetchAdminObjections();
          break;
        case 'admin_recyclebin':
          if (!isInitialUserHydration) fetchRecycleBinItems();
          break;
        default:
          break;
      }
    }
  }, [view, user?.id, user?.role]);

  const handleRestoreRecycleItem = async (itemId) => {
    try {
      const res = await fetch(`${API_BASE}/admin/recycle-bin/restore/${itemId}`, { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        showModalAlert("Item Restored", "Item and all linked candidate submissions have been successfully restored to active status!");
        setRecycleBinSuccess('Item and all linked data restored successfully!');
        setTimeout(() => setRecycleBinSuccess(''), 3000);
        fetchRecycleBinItems();
        fetchAdminTests();
      } else {
        showModalAlert("Restore Error", data.error || 'Failed to restore item.');
      }
    } catch (err) {
      console.error("Error restoring recycle item:", err);
      showModalAlert("Network Error", "Network error occurred while attempting to restore item.");
    }
  };

  const handlePurgeRecycleItem = async (itemId) => {
    showModalConfirm(
      "Permanently Delete Item",
      "Are you sure you want to PERMANENTLY delete this item? This action CANNOT be undone.",
      async () => {
        try {
          const res = await fetch(`${API_BASE}/admin/recycle-bin/purge/${itemId}`, { method: 'DELETE' });
          const data = await res.json();
          if (res.ok && data.success) {
            showModalAlert("Item Purged", "Item permanently purged from database.");
            setRecycleBinSuccess('Item permanently purged from database.');
            setTimeout(() => setRecycleBinSuccess(''), 3000);
            fetchRecycleBinItems();
          } else {
            showModalAlert("Purge Error", data.error || 'Failed to purge item.');
          }
        } catch (err) {
          console.error("Error purging recycle item:", err);
          showModalAlert("Network Error", "Network error occurred while attempting to purge item.");
        }
      },
      "Yes, Purge Permanently",
      "Cancel"
    );
  };

  const handlePurgeAllRecycleItems = async () => {
    showModalConfirm(
      "Purge All Recycled Items",
      "Are you sure you want to PERMANENTLY delete ALL items in the Recycle Bin? All cascaded student submissions and logs will be permanently erased.",
      async () => {
        try {
          const res = await fetch(`${API_BASE}/admin/recycle-bin/purge-all`, { method: 'POST' });
          const data = await res.json();
          if (res.ok && data.success) {
            showModalAlert("Recycle Bin Cleared", "All recycled items permanently deleted.");
            setRecycleBinSuccess('Recycle bin cleared completely!');
            setTimeout(() => setRecycleBinSuccess(''), 3000);
            fetchRecycleBinItems();
          } else {
            showModalAlert("Clear Error", data.error || 'Failed to clear recycle bin.');
          }
        } catch (err) {
          console.error("Error clearing recycle bin:", err);
          showModalAlert("Network Error", "Network error occurred while attempting to clear recycle bin.");
        }
      },
      "Yes, Purge All",
      "Cancel"
    );
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwdError('');
    setPwdMessage('');

    if (user?.role === 'admin') {
      setPwdError("Admin credentials are configuration-authoritative and managed strictly via .env");
      return;
    }

    // Captcha validation
    if (changePasswordCaptchaInput !== changePasswordCaptchaCode) {
      setPwdError("Captcha incorrect. Please try again.");
      generateChangePasswordCaptcha();
      return;
    }

    // Email verification validation for student
    if (isStudentRole(user.role) && !changePasswordEmailCode.trim()) {
      setPwdError("Please request and enter your email verification code.");
      return;
    }

    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdError("Passwords do not match.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: user.role,
          id: user.role === 'admin' ? 'admin' : user.id,
          newPassword: pwdForm.newPassword,
          code: isStudentRole(user.role) ? changePasswordEmailCode : undefined
        })
      });
      const data = await res.json();
      if (res.ok) {
        setPwdMessage("Password updated successfully!");
        setPwdForm({ newPassword: '', confirmPassword: '' });
        setChangePasswordEmailCode('');
        setChangePasswordCodeSent(false);
        generateChangePasswordCaptcha();
      } else {
        setPwdError(data.error || "Password update failed.");
        generateChangePasswordCaptcha();
      }
    } catch (e) {
      setPwdError("Connection error to backend.");
      generateChangePasswordCaptcha();
    }
  };

  const handleSendVerificationCode = async () => {
    if (verificationCooldown > 0 || sendingVerificationCode) return;
    setSendingVerificationCode(true);
    setVerificationError('');
    setVerificationSuccess('');
    try {
      const res = await fetch(`${API_BASE}/candidate/send-verification-code/${studentProfile.id || studentProfile._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'Hall Ticket Verification' })
      });
      const data = await res.json();
      if (res.ok) {
        setVerificationCodeSent(true);
        setVerificationCooldown(typeof data.cooldownSec === 'number' ? data.cooldownSec : 60);
        setVerificationSuccess("Verification code sent successfully! Please check your registered email inbox/spam folder.");
      } else {
        if (typeof data.waitSec === 'number') {
          setVerificationCooldown(data.waitSec);
        }
        setVerificationError(data.error || "Failed to send verification code.");
      }
    } catch (err) {
      console.error(err);
      setVerificationError("Network error. Failed to reach verification server.");
    } finally {
      setSendingVerificationCode(false);
    }
  };

  const handleVerifyCode = async (e) => {
    e.preventDefault();
    if (!verificationEmailCode.trim()) {
      setVerificationError("Please enter the verification code.");
      return;
    }
    setVerifyingCode(true);
    setVerificationError('');
    try {
      const res = await fetch(`${API_BASE}/candidate/verify-code/${studentProfile.id || studentProfile._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          code: verificationEmailCode, 
          type: systemConfig.examType === 'midsem' ? 'mid' : 'end' 
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerificationSuccess("Email verified successfully! Unlocking your Hall Ticket...");
        setVerificationEmailCode('');
        setVerificationCodeSent(false);
        setVerificationCooldown(0);
        fetchStudentProfile();
      } else {
        setVerificationError(data.error || "Verification failed. Invalid or expired code.");
      }
    } catch (err) {
      console.error(err);
      setVerificationError("Network error verifying code.");
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleSendChangePasswordCode = async () => {
    if (changePasswordCooldown > 0) return;
    setSendingChangePasswordCode(true);
    setPwdError('');
    setPwdMessage('');
    try {
      const res = await fetch(`${API_BASE}/candidate/send-verification-code/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ purpose: 'Password Reset' })
      });
      const data = await res.json();
      if (res.ok) {
        setChangePasswordCodeSent(true);
        setChangePasswordCooldown(typeof data.cooldownSec === 'number' ? data.cooldownSec : 60);
        setPwdMessage("Verification code sent to your registered email address.");
      } else {
        if (typeof data.waitSec === 'number') {
          setChangePasswordCooldown(data.waitSec);
        }
        setPwdError(data.error || "Failed to send verification code.");
      }
    } catch (err) {
      console.error(err);
      setPwdError("Network error. Failed to reach verification server.");
    } finally {
      setSendingChangePasswordCode(false);
    }
  };

  // Student Actions
  const handleStudentRegistrationSubmit = (e, extras = {}) => {
    e.preventDefault();
    const canReuse = studentProfile?.registrationStatus === 'Rejected' || Boolean(studentProfile?.registrationSubmitted);
    const existingData = studentProfile?.registrationData || {};
    const hasPhoto = Boolean(photoFile || (canReuse && existingData.photoUrl));
    const hasSig = Boolean(sigFile || (canReuse && existingData.signatureUrl));
    const hasUndertaking = Boolean(undertakingFile || (canReuse && existingData.undertakingUrl));
    const hasSupport = !regForm.accommodationRequired || Boolean(supportingDocFile || (canReuse && existingData.supportingDocUrl));

    if (!hasPhoto || !hasSig || !hasUndertaking || !hasSupport) {
      setRegError("Please provide all required files (Photo, Signature, Signed Undertaking Letter, and Supporting Certificate if requested).");
      return;
    }

    regSubmissionExtrasRef.current = {
      termsAccepted: extras.termsAccepted !== false,
      acceptedTermsVersion: extras.acceptedTermsVersion || 'v2026.2',
      securityMetadata: extras.securityMetadata || {},
      undertakingRefId: extras.undertakingRefId || existingData.undertakingRefId || '',
      draftStorageKey: extras.draftStorageKey || ''
    };

    setRegError('');
    setRegSuccess('');
    setShowRegConfirmModal(true);
  };

  const startStudentRegistrationUpload = async () => {
    const extras = regSubmissionExtrasRef.current || {};
    const formData = new FormData();
    formData.append('legalName', regForm.legalName || studentProfile?.name || '');
    formData.append('preferredName', regForm.preferredName);
    formData.append('dob', regForm.dob);
    formData.append('gender', regForm.gender || '');
    formData.append('bloodGroup', regForm.bloodGroup || '');
    formData.append('nationality', regForm.nationality || 'Indian');
    formData.append('motherTongue', regForm.motherTongue || '');
    formData.append('abcApaarId', regForm.abcApaarId || '');
    formData.append('govtIdType', regForm.govtIdType || '');
    formData.append('govtIdLast4', regForm.govtIdLast4 || '');
    formData.append('permanentAddress', regForm.permanentAddress);
    formData.append('localAddress', regForm.localAddress);
    formData.append('billingAddress', regForm.billingAddress);
    formData.append('residenceType', regForm.residenceType || 'Day Scholar (With Family)');
    formData.append('hostelBlockOrPgDetails', regForm.hostelBlockOrPgDetails || '');
    formData.append('structuredAddresses', JSON.stringify({
      permanent: regForm.permStruct || {},
      local: regForm.localStruct || {},
      billing: { formatted: regForm.billingAddress || '' }
    }));
    formData.append('parents', JSON.stringify({
      fatherName: regForm.fatherName || '',
      fatherOccupation: regForm.fatherOccupation || '',
      fatherPhone: regForm.fatherPhone || '',
      motherName: regForm.motherName || '',
      motherOccupation: regForm.motherOccupation || '',
      motherPhone: regForm.motherPhone || ''
    }));
    formData.append('emergencyName', regForm.emergencyName);
    formData.append('emergencyRelation', regForm.emergencyRelation);
    formData.append('emergencyAddress', regForm.emergencyAddress);
    formData.append('emergencyPhone', regForm.emergencyPhone);
    formData.append('emergencyEmail', regForm.emergencyEmail || '');
    formData.append('personalPhone', regForm.personalPhone);
    formData.append('alternatePhone', regForm.alternatePhone || '');
    formData.append('personalEmail', regForm.personalEmail);
    formData.append('collegeEmail', regForm.collegeEmail);
    formData.append('academics', JSON.stringify({
      classX: {
        board: regForm.xBoard || '',
        school: regForm.xSchool || '',
        passingYear: regForm.xYear || '',
        scoreType: regForm.xScoreType || 'Percentage',
        scoreValue: regForm.xScoreValue || ''
      },
      classXII: {
        board: regForm.xiiBoard || '',
        stream: regForm.xiiStream || '',
        institution: regForm.xiiInstitution || '',
        passingYear: regForm.xiiYear || '',
        scoreType: regForm.xiiScoreType || 'Percentage',
        scoreValue: regForm.xiiScoreValue || ''
      },
      admissionMode: regForm.admissionMode || '',
      priorComputingSkills: Array.isArray(regForm.priorComputingSkills) ? regForm.priorComputingSkills : []
    }));
    formData.append('accommodations', JSON.stringify({
      required: Boolean(regForm.accommodationRequired),
      details: regForm.accommodationDetails || ''
    }));
    formData.append('medicalNotes', regForm.medicalNotes || '');
    formData.append('technicalProfile', JSON.stringify({
      hasPersonalLaptop: regForm.hasPersonalLaptop || 'Yes',
      preferredOs: regForm.preferredOs || 'Windows',
      githubHandle: regForm.githubHandle || ''
    }));
    formData.append('courses', JSON.stringify(dynamicCourseStrings)); // Active semester + assigned repeat courses
    formData.append('termsAccepted', String(extras.termsAccepted !== false));
    formData.append('acceptedTermsVersion', extras.acceptedTermsVersion || 'v2026.2');
    formData.append('securityMetadata', JSON.stringify(extras.securityMetadata || {}));
    if (extras.undertakingRefId) {
      formData.append('undertakingRefId', extras.undertakingRefId);
    }

    // Append memory-buffers only if newly selected (existing files reused server-side on rejection resubmission)
    if (photoFile) formData.append('photo', photoFile);
    if (sigFile) formData.append('signature', sigFile);
    if (undertakingFile) formData.append('undertaking', undertakingFile);
    if (supportingDocFile) formData.append('supportingDoc', supportingDocFile);

    try {
      setRegSuccess("Uploading documents and securing registration. Please wait...");
      const res = await fetch(`${API_BASE}/candidate/complete-registration/${user.id}`, {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        regDirtyRef.current = false;
        if (extras.draftStorageKey) {
          try { localStorage.removeItem(extras.draftStorageKey); } catch {}
        }
        setRegSuccess("Course Registration completed successfully! Your profile is now locked for Examination Cell verification.");
        setRegError('');
        fetchStudentProfile();
      } else {
        setRegSuccess('');
        setRegError(data.error || "Submission failed.");
      }
    } catch (err) {
      setRegSuccess('');
      setRegError("Server connection failed.");
      const queue = JSON.parse(localStorage.getItem('bics_pending_logs') || '[]');
      queue.push({
        actor: user?.name || user?.id || 'candidate',
        action: 'REGISTRATION_CONNECTION_FAILED',
        details: `Candidate encountered connection failure when sending registration: ${err.message || err}`,
        severity: 'error'
      });
      localStorage.setItem('bics_pending_logs', JSON.stringify(queue));
    }
  };

  const handleSignConsent = async () => {
    if (!consentChecked) return;
    try {
      const res = await fetch(`${API_BASE}/candidate/consent/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: systemConfig.examType === 'midsem' ? 'mid' : 'end' })
      });
      const data = await res.json();
      if (data.success) {
        setConsentSuccess("Consent registered. Hall Ticket unlocked.");
        fetchStudentProfile();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleFeedbackValueChange = (course, qIndex, val) => {
    setFeedbackAnswers({
      ...feedbackAnswers,
      [course]: {
        ...(feedbackAnswers[course] || {}),
        [qIndex]: val
      }
    });
  };

  const handleFeedbackSubmit = async (e, explicitType = null) => {
    if (e && e.preventDefault) e.preventDefault();
    setFeedbackSuccess('');

    // Reliably determine active feedback type ('mid' | 'end')
    const activeType = explicitType || (view === 'endsem' ? 'end' : (feedbackType === 'end' ? 'end' : 'mid'));
    const cId = studentProfile?._id || studentProfile?.id || user?.id;

    // Validation check across all courses (10 questions per course)
    let valid = true;
    let missingInfo = '';
    let firstMissingIdx = -1;

    for (let i = 0; i < dynamicCourseStrings.length; i++) {
      const course = dynamicCourseStrings[i];
      const a = feedbackAnswers[course] || {};
      
      // Check ratings Q1 to Q9 (indexes 0 to 8)
      for (let q = 0; q < 9; q++) {
        if (!a[q]) {
          valid = false;
          missingInfo = `Please provide ratings for all evaluation dimensions in "${course}".`;
          firstMissingIdx = i;
          break;
        }
      }
      if (!valid) break;

      // Check remarks Q10 (index 9)
      if (!a[9] || a[9].trim() === '') {
        valid = false;
        missingInfo = `Please provide written comments/suggestions for "${course}".`;
        firstMissingIdx = i;
        break;
      }
    }

    if (!valid) {
      if (firstMissingIdx !== -1) {
        setActiveCourseFeedbackIdx(firstMissingIdx);
      }
      return { success: false, error: missingInfo, firstMissingIdx };
    }

    // Format answers map (10 elements per course)
    const formatted = {};
    dynamicCourseStrings.forEach(course => {
      const a = feedbackAnswers[course] || {};
      formatted[course] = [
        String(a[0] || '3'),
        String(a[1] || '3'),
        String(a[2] || '3'),
        String(a[3] || '3'),
        String(a[4] || '3'),
        String(a[5] || '3'),
        String(a[6] || '3'),
        String(a[7] || '3'),
        String(a[8] || '3'),
        String(a[9] || '').trim()
      ];
    });

    try {
      const targetUserId = user?.id || cId;
      const res = await fetch(`${API_BASE}/candidate/feedback/${targetUserId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: activeType, feedback: formatted })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setFeedbackSuccess(`${activeType === 'mid' ? 'Mid Sem' : 'End Sem'} Feedback submitted successfully.`);
        // Purge all candidate-specific draft keys in localStorage upon successful submission
        try {
          if (cId) {
            localStorage.removeItem(`bics_fb_draft_v3_${cId}_${activeType}`);
            localStorage.removeItem(`bics_fb_draft_v2_${cId}_${activeType}`);
            localStorage.removeItem(`bics_fb_draft_${cId}_${activeType}`);
            localStorage.removeItem(`bics_feedback_draft_${cId}_${activeType}`);
          }
          if (user?.id) {
            localStorage.removeItem(`bics_fb_draft_v3_${user.id}_${activeType}`);
            localStorage.removeItem(`bics_fb_draft_v2_${user.id}_${activeType}`);
            localStorage.removeItem(`bics_fb_draft_${user.id}_${activeType}`);
            localStorage.removeItem(`bics_feedback_draft_${user.id}_${activeType}`);
          }
          localStorage.removeItem('bics_feedback_draft_candidate_mid');
          localStorage.removeItem('bics_feedback_draft_candidate_end');
        } catch (_) {}
        setFeedbackAnswers({});
        fetchStudentProfile();
        return { success: true };
      } else {
        return { success: false, error: data.error || "Failed to submit feedback." };
      }
    } catch (e) {
      console.error(e);
      return { success: false, error: "Failed to submit feedback due to network connection issues." };
    }
  };

  const handleExitSubmit = async (e) => {
    e.preventDefault();
    setExitSuccess('');
    try {
      const res = await fetch(`${API_BASE}/candidate/exit-form/${user.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: exitAnswers })
      });
      const data = await res.json();
      if (data.success) {
        setExitSuccess("Exit Form submitted successfully. Thank you for completing the course.");
        fetchStudentProfile();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const isViewAllowed = (targetView = view) => {
    if (targetView === 'login') return true;
    if (!user) return false;
    if (targetView === 'changepassword') return true;
    if ((targetView === 'onlinetest' || targetView === 'onlinetest_setup') && !allowedTestAccess) return false;
    
    if (user.role === 'admin') {
      return ['admin', 'admin_candidates', 'admin_attendance', 'admin_coursework', 'admin_courses', 'admin_tests', 'admin_logs', 'admin_database', 'admin_emails', 'admin_media', 'admin_system_health', 'admin_proctoring', 'admin_tickets', 'admin_submissions', 'admin_objections', 'admin_recyclebin', 'admin_counterfoil', 'admin_marks_ledger', 'admin_results', 'admin_transcripts', 'admin_backlogs', 'admin_kata'].includes(targetView);
    }
    
    if (isStudentRole(user.role)) {
      return ['announcements', 'register', 'info', 'conduct', 'attendance', 'schedule', 'hallticket', 'verification', 'counterfoil', 'objections', 'contact', 'midsem', 'endsem', 'exit', 'results', 'transcripts', 'backlogs', 'onlinetest', 'onlinetest_setup', 'lectures', 'materials', 'tests', 'submissions'].includes(targetView);
    }
    
    return false;
  };

  const ErrorPageView = () => (
    <div className="cf-card" style={{ maxWidth: '600px', margin: '40px auto', padding: '30px', border: '1px solid #ffccd5', backgroundColor: '#fff5f5' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '15px', color: '#b91c1c', marginBottom: '20px' }}>
        <ShieldAlert size={36} />
        <div>
          <h2 style={{ fontSize: '14pt', color: '#b91c1c', margin: 0 }}>CRITICAL EXCEPTION: ACCESS_DENIED (403/404)</h2>
          <span style={{ fontFamily: 'Fira Code, monospace', fontSize: '8.5pt' }}>Location: src/App.jsx • Thread: Main Render</span>
        </div>
      </div>
      <div style={{ fontFamily: 'Fira Code, monospace', fontSize: '9pt', backgroundColor: '#1e1e1e', color: '#85d585', padding: '15px', borderRadius: '4px', overflowX: 'auto', marginBottom: '20px' }}>
        <p style={{ color: '#ff6b6b', fontWeight: 'bold' }}>[status] compile failed: UNRESOLVED_DEPENDENCY</p>
        <p style={{ color: '#888' }}>------------------------------------------------</p>
        <p>&gt; Checking auth session state... [NULL]</p>
        <p>&gt; Validating permission tokens... [FAILED]</p>
        <p style={{ color: '#ffd700' }}>[warning] Unauthorized attempt to access view: "{view}"</p>
        <p>&gt; Terminating render sequence to prevent memory leaks...</p>
        <p style={{ color: '#ff6b6b' }}>[error] Access to specified namespace is forbidden.</p>
      </div>
      <p style={{ fontSize: '9.5pt', color: '#555', marginBottom: '20px' }}>
        You do not have the required student or administrator credentials to access this section of the BICS Portal, or your session has expired.
      </p>
      <button className="cf-btn-primary" onClick={handleLogout}>
        Return to Sign In Page
      </button>
    </div>
  );

  if (location.pathname.includes('/verify-transcript/')) {
    const segs = location.pathname.split('/verify-transcript/');
    const refId = decodeURIComponent((segs[1] || '').split('/')[0] || '');
    return <TranscriptVerifyView transcriptRefId={refId} onBackToLogin={() => navigate('/login')} />;
  }

  return (
    <div>
      {/* HEADER */}
      {!(view === 'onlinetest' || view === 'onlinetest_setup' || (view === 'login' && !user)) && (
        <header className="app-header">
          <div className="header-left" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {user && (
              <button className="sidebar-toggle" onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}>
                {isMobileSidebarOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            )}
            <img src="/bics_logo.png" alt="BICS Logo" style={{ height: '42px', width: '42px', objectFit: 'contain' }} />
            <span className="pixel-logo">BICS Portal</span>
          </div>
          <div className="header-right" style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
            {user && (
              <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#3b5998', fontFamily: 'verdana, arial, sans-serif', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <User size={14} style={{ color: '#3b5998' }} />
                <span>{user.role === 'admin' ? 'Administrator' : (studentProfile?.name || 'Student')}</span>
              </span>
            )}
            <img src="/logo.png" alt="Preliminary Examinations Logo" className="pe-logo" />
          </div>
        </header>
      )}

      {/* DASHBOARD CONTAINER */}
      <div className="app-container">
        {/* SIDEBAR */}
        <Sidebar
          user={user}
          view={view}
          setView={setView}
          isMobileSidebarOpen={isMobileSidebarOpen}
          setIsMobileSidebarOpen={setIsMobileSidebarOpen}
          dropdowns={dropdowns}
          setDropdowns={setDropdowns}
          studentProfile={studentProfile}
          systemConfig={systemConfig}
          adminObjectionsList={adminObjectionsList}
          studentObjectionsList={studentObjectionsList}
          recycleBinItems={recycleBinItems}
          adminEmailPendingCount={adminEmailPendingCount}
          fetchCandidates={fetchCandidates}
          fetchSystemLogs={fetchSystemLogs}
          fetchAdminEmailSummary={fetchAdminEmailSummary}
          fetchLiveSubmissions={fetchLiveSubmissions}
          fetchAdminTickets={fetchAdminTickets}
          fetchAdminSubmissions={fetchAdminSubmissions}
          fetchAdminObjections={fetchAdminObjections}
          fetchRecycleBinItems={fetchRecycleBinItems}
          fetchStudentSubmissions={fetchStudentSubmissions}
          fetchSubmittedTestsList={fetchSubmittedTestsList}
          fetchStudentObjections={fetchStudentObjections}
          fetchStudentTickets={fetchStudentTickets}
          setConsentSuccess={setConsentSuccess}
          setContactSuccess={setContactSuccess}
          setContactError={setContactError}
          setContactSubView={setContactSubView}
          setFeedbackType={setFeedbackType}
          setFeedbackSuccess={setFeedbackSuccess}
          setExitSuccess={setExitSuccess}
          setPwdError={setPwdError}
          setPwdMessage={setPwdMessage}
          setChangePasswordCodeSent={setChangePasswordCodeSent}
          setChangePasswordEmailCode={setChangePasswordEmailCode}
          generateChangePasswordCaptcha={generateChangePasswordCaptcha}
          setShowLogoutModal={setShowLogoutModal}
        />

        {/* CONTENT PANEL */}
        <main className="app-content" style={view === 'onlinetest' ? { padding: 0, margin: 0, minHeight: '100vh', width: '100%', maxWidth: '100%', border: 'none', backgroundColor: '#f8fafc' } : {}}>
          
          {/* AUTOMATIC REDIRECT FALLBACKS */}
          {!user && view !== 'login' ? (
            <Login
              loginError={loginError}
              loginCreds={loginCreds}
              setLoginCreds={setLoginCreds}
              captchaCode={captchaCode}
              captchaInput={captchaInput}
              setCaptchaInput={setCaptchaInput}
              generateCaptcha={generateCaptcha}
              rememberMe={rememberMe}
              setRememberMe={setRememberMe}
              handleLoginSubmit={handleLoginSubmit}
            />
          ) : user && (view === 'not_found' || !isViewAllowed()) ? (
            <HomeDashboard
              systemConfig={systemConfig}
              configLoading={configLoading}
              configError={configError}
              onRetryConfig={fetchConfig}
            />
          ) : (
            <div key={view} className="portal-view-transition">
              {view === 'login' && !user && (
                <Login
                  loginError={loginError}
                  loginCreds={loginCreds}
                  setLoginCreds={setLoginCreds}
                  captchaCode={captchaCode}
                  captchaInput={captchaInput}
                  setCaptchaInput={setCaptchaInput}
                  generateCaptcha={generateCaptcha}
                  rememberMe={rememberMe}
                  setRememberMe={setRememberMe}
                  handleLoginSubmit={handleLoginSubmit}
                />
              )}

              {view === 'announcements' && (
                <HomeDashboard
                  systemConfig={systemConfig}
                  configLoading={configLoading}
                  configError={configError}
                  onRetryConfig={fetchConfig}
                />
              )}

              {view === 'register' && (
                studentProfile && systemConfig ? (
                  <StudentRegistration
                    apiBase={API_BASE}
                    studentProfile={studentProfile}
                    systemConfig={systemConfig}
                    regError={regError}
                    regSuccess={regSuccess}
                    regForm={regForm}
                    setRegForm={setRegForm}
                    markRegDirty={markRegDirty}
                    photoFile={photoFile}
                    sigFile={sigFile}
                    undertakingFile={undertakingFile}
                    supportingDocFile={supportingDocFile}
                    handleStudentRegistrationSubmit={handleStudentRegistrationSubmit}
                    handlePhotoChange={handlePhotoChange}
                    handleSigChange={handleSigChange}
                    handleUndertakingChange={handleUndertakingChange}
                    handleSupportingDocChange={handleSupportingDocChange}
                    formatMediaUrl={formatMediaUrl}
                    coursesList={dynamicCourseStrings}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Course Registration"
                    loading={profileLoading || configLoading}
                    error={profileError || configError}
                    message="Loading course registration settings and candidate profile..."
                    onRetry={() => {
                      if (!systemConfig || configError) fetchConfig();
                      if (!studentProfile || profileError) fetchStudentProfile();
                    }}
                  />
                )
              )}

              {view === 'info' && (
                studentProfile ? (
                  <StudentInfo
                    studentProfile={studentProfile}
                    courses={dynamicCourseObjects}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Candidate Information"
                    loading={profileLoading}
                    error={profileError}
                    message="Loading candidate profile details..."
                    onRetry={fetchStudentProfile}
                  />
                )
              )}

              {(view === 'attendance' || view === 'schedule') && (
                <DigitalAttendanceView
                  candidate={studentProfile}
                  user={user}
                  timetable={systemConfig?.timetable || adminTimetable || []}
                  coursesList={dynamicCourseStrings}
                />
              )}

              {view === 'lectures' && (
                <LecturesView
                  user={user}
                  API_BASE={API_BASE}
                  videoLectures={videoLectures}
                  selectedLecture={selectedLecture}
                  setSelectedLecture={setSelectedLecture}
                  getYouTubeEmbedUrl={getYouTubeEmbedUrl}
                  location={location}
                  navigate={navigate}
                  playgroundMode={playgroundMode}
                  setPlaygroundMode={setPlaygroundMode}
                  playgroundCppCode={playgroundCppCode}
                  setPlaygroundCppCode={setPlaygroundCppCode}
                  terminalLines={terminalLines}
                  setTerminalLines={setTerminalLines}
                  bufferedStdin={bufferedStdin}
                  setBufferedStdin={setBufferedStdin}
                  terminalInput={terminalInput}
                  setTerminalInput={setTerminalInput}
                  isPlayinggroundRunning={isPlayinggroundRunning}
                  handleRunPlaygroundCpp={handleRunPlaygroundCpp}
                  terminalEndRef={terminalEndRef}
                  isTerminalWaiting={isTerminalWaiting}
                  handleTerminalSubmit={handleTerminalSubmit}
                  playgroundWebTab={playgroundWebTab}
                  setPlaygroundWebTab={setPlaygroundWebTab}
                  playgroundWebHtml={playgroundWebHtml}
                  setPlaygroundWebHtml={setPlaygroundWebHtml}
                  playgroundWebCss={playgroundWebCss}
                  setPlaygroundWebCss={setPlaygroundWebCss}
                  playgroundWebJs={playgroundWebJs}
                  setPlaygroundWebJs={setPlaygroundWebJs}
                />
              )}

              {view === 'materials' && (
                <MaterialsView
                  courseMaterials={courseMaterials}
                />
              )}

              {view === 'tests' && (
                <OnlineTestsView
                  systemConfig={systemConfig}
                  activeStudentTests={activeStudentTests}
                  currentTime={currentTime}
                  enteringTestId={enteringTestId}
                  handleStartExam={handleStartExam}
                  activeTestsLoading={activeTestsLoading}
                  activeTestsError={activeTestsError}
                  onRetryTests={fetchStudentActiveTests}
                />
              )}

              {view === 'submissions' && (
                <SubmissionsView
                  submissionsLoading={submissionsLoading}
                  ledgerQrData={ledgerQrData}
                  fetchStudentSubmissions={fetchStudentSubmissions}
                  studentProfile={studentProfile}
                  user={user}
                  activeSubmissionTab={activeSubmissionTab}
                  setActiveSubmissionTab={setActiveSubmissionTab}
                  studentSubmissions={studentSubmissions}
                  setContactSubject={setContactSubject}
                  setContactMessage={setContactMessage}
                  setContactSuccess={setContactSuccess}
                  setContactError={setContactError}
                  setContactSubView={setContactSubView}
                  setView={setView}
                />
              )}

              {view === 'hallticket' && (
                studentProfile && systemConfig ? (
                  <HallTicketView
                    studentProfile={studentProfile}
                    systemConfig={systemConfig}
                    consentSuccess={consentSuccess}
                    consentChecked={consentChecked}
                    setConsentChecked={setConsentChecked}
                    handleSignConsent={handleSignConsent}
                    setView={setView}
                    fetchStudentProfile={fetchStudentProfile}
                    user={user}
                    fetchStudentSubmissions={fetchStudentSubmissions}
                    verificationSuccess={verificationSuccess}
                    verificationError={verificationError}
                    verificationCodeSent={verificationCodeSent}
                    sendingVerificationCode={sendingVerificationCode}
                    verificationCooldown={verificationCooldown}
                    handleSendVerificationCode={handleSendVerificationCode}
                    handleVerifyCode={handleVerifyCode}
                    verificationEmailCode={verificationEmailCode}
                    setVerificationEmailCode={setVerificationEmailCode}
                    verifyingCode={verifyingCode}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Official Hall Ticket Dispatch"
                    loading={profileLoading || configLoading}
                    error={profileError || configError}
                    message="Loading candidate eligibility and portal examination configuration..."
                    onRetry={() => {
                      if (!systemConfig || configError) fetchConfig();
                      if (!studentProfile || profileError) fetchStudentProfile();
                    }}
                  />
                )
              )}

              {view === 'verification' && (
                <SubmissionsVerificationView
                  view={view}
                  submittedTestsList={submittedTestsList}
                  submittedTestsLoading={submittedTestsLoading}
                  submittedTestsError={submittedTestsError}
                  onRetrySubmittedTests={() => fetchSubmittedTestsList(user?.id || user?._id)}
                />
              )}

              {view === 'counterfoil' && (
                <CounterfoilView
                  user={user}
                  studentProfile={studentProfile}
                  systemConfig={systemConfig}
                  courses={dynamicCourseObjects}
                />
              )}

              {view === 'results' && (
                <StudentResultsView
                  studentProfile={studentProfile}
                  user={user}
                  onRaiseDiscrepancyTicket={openDiscrepancyTicket}
                />
              )}

              {view === 'transcripts' && (
                <StudentTranscriptsView
                  studentProfile={studentProfile}
                  user={user}
                  onRaiseDiscrepancyTicket={openDiscrepancyTicket}
                />
              )}

              {view === 'backlogs' && (
                <StudentBacklogsView
                  user={user}
                />
              )}

              {view === 'objections' && (
                <StudentObjectionsView
                  user={user}
                  studentObjectionsList={studentObjectionsList}
                  fetchStudentObjections={fetchStudentObjections}
                  setView={setView}
                />
              )}

              {view === 'contact' && (
                studentProfile ? (
                  <SupportTicketView
                    studentProfile={studentProfile}
                    user={user}
                    contactSubView={contactSubView}
                    setContactSubView={setContactSubView}
                    contactSuccess={contactSuccess}
                    setContactSuccess={setContactSuccess}
                    contactError={contactError}
                    setContactError={setContactError}
                    fetchStudentTickets={fetchStudentTickets}
                    studentTickets={studentTickets}
                    contactCategory={contactCategory}
                    setContactCategory={setContactCategory}
                    contactSubject={contactSubject}
                    setContactSubject={setContactSubject}
                    contactMessage={contactMessage}
                    setContactMessage={setContactMessage}
                    isSubmittingContact={isSubmittingContact}
                    setIsSubmittingContact={setIsSubmittingContact}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Support & Helpdesk"
                    loading={profileLoading}
                    error={profileError}
                    message="Loading candidate support desk..."
                    onRetry={fetchStudentProfile}
                  />
                )
              )}

              {(view === 'midsem' || view === 'endsem') && (
                studentProfile && systemConfig ? (
                  <CourseFeedbackView
                    key={`course_feedback_${studentProfile?._id || user?.id}_${view === 'endsem' ? 'end' : (feedbackType === 'end' ? 'end' : 'mid')}`}
                    feedbackType={view === 'endsem' ? 'end' : (feedbackType === 'end' ? 'end' : 'mid')}
                    studentProfile={studentProfile}
                    systemConfig={systemConfig}
                    setView={setView}
                    user={user}
                    COURSES_LIST={dynamicCourseStrings}
                    feedbackAnswers={feedbackAnswers}
                    setFeedbackAnswers={setFeedbackAnswers}
                    activeCourseFeedbackIdx={activeCourseFeedbackIdx}
                    setActiveCourseFeedbackIdx={setActiveCourseFeedbackIdx}
                    feedbackSuccess={feedbackSuccess}
                    handleFeedbackSubmit={handleFeedbackSubmit}
                    handleFeedbackValueChange={handleFeedbackValueChange}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Course Feedback"
                    loading={profileLoading || configLoading}
                    error={profileError || configError}
                    message="Loading course feedback configuration..."
                    onRetry={() => {
                      if (!systemConfig || configError) fetchConfig();
                      if (!studentProfile || profileError) fetchStudentProfile();
                    }}
                  />
                )
              )}

              {view === 'conduct' && (
                <StudentCoC />
              )}

              {view === 'exit' && (
                studentProfile && systemConfig ? (
                  <ExitFormView
                    systemConfig={systemConfig}
                    studentProfile={studentProfile}
                    exitSuccess={exitSuccess}
                    exitAnswers={exitAnswers}
                    setExitAnswers={setExitAnswers}
                    handleExitSubmit={handleExitSubmit}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Exit Feedback Form"
                    loading={profileLoading || configLoading}
                    error={profileError || configError}
                    message="Loading exit feedback form..."
                    onRetry={() => {
                      if (!systemConfig || configError) fetchConfig();
                      if (!studentProfile || profileError) fetchStudentProfile();
                    }}
                  />
                )
              )}

              {view === 'changepassword' && user?.role !== 'admin' && (
                <ChangePassword
                  pwdMessage={pwdMessage}
                  pwdError={pwdError}
                  handleChangePassword={handleChangePassword}
                  user={user}
                  studentProfile={studentProfile}
                  changePasswordCodeSent={changePasswordCodeSent}
                  sendingChangePasswordCode={sendingChangePasswordCode}
                  changePasswordCooldown={changePasswordCooldown}
                  handleSendChangePasswordCode={handleSendChangePasswordCode}
                  changePasswordEmailCode={changePasswordEmailCode}
                  setChangePasswordEmailCode={setChangePasswordEmailCode}
                  pwdForm={pwdForm}
                  setPwdForm={setPwdForm}
                  changePasswordCaptchaCode={changePasswordCaptchaCode}
                  generateChangePasswordCaptcha={generateChangePasswordCaptcha}
                  changePasswordCaptchaInput={changePasswordCaptchaInput}
                  setChangePasswordCaptchaInput={setChangePasswordCaptchaInput}
                />
              )}

              {view === 'admin' && (
                systemConfig ? (
                  <AdminDashboard
                    systemConfig={systemConfig}
                    adminMessage={adminMessage}
                    adminError={adminError}
                    handleToggleSetting={handleToggleSetting}
                    handleAddAnnouncement={handleAddAnnouncement}
                    newAnnouncement={newAnnouncement}
                    setNewAnnouncement={setNewAnnouncement}
                    adminExamType={adminExamType}
                    handleUpdateExamType={handleUpdateExamType}
                    handleUpdateTimetableNotice={handleUpdateTimetableNotice}
                    adminTimetableNotice={adminTimetableNotice}
                    setAdminTimetableNotice={setAdminTimetableNotice}
                    handleSaveExamTimetable={handleSaveExamTimetable}
                    handleAddTimetableRow={handleAddTimetableRow}
                    adminTimetable={adminTimetable}
                    handleTimetableCellChange={handleTimetableCellChange}
                    handleRemoveTimetableRow={handleRemoveTimetableRow}
                    handleAddClassTestRow={handleAddClassTestRow}
                    handleSaveClassTests={handleSaveClassTests}
                    adminClassTests={adminClassTests}
                    handleClassTestCellChange={handleClassTestCellChange}
                    handleRemoveClassTestRow={handleRemoveClassTestRow}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Administrator Control Panel"
                    loading={configLoading}
                    error={configError}
                    message="Synchronizing administrator dashboard settings..."
                    onRetry={fetchConfig}
                  />
                )
              )}

              {view === 'admin_candidates' && (
                systemConfig ? (
                  <AdminCandidates
                    systemConfig={systemConfig}
                    adminMessage={adminMessage}
                    adminError={adminError}
                    handleRegisterCandidateByAdmin={handleRegisterCandidateByAdmin}
                    newCandidate={newCandidate}
                    setNewCandidate={setNewCandidate}
                    candidatesList={candidatesList}
                    handleToggleEligibility={handleToggleEligibility}
                    setSelectedCandidate={setSelectedCandidate}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Candidate Registry"
                    loading={configLoading}
                    error={configError}
                    message="Loading portal configuration..."
                    onRetry={fetchConfig}
                  />
                )
              )}

              {view === 'admin_coursework' && (
                systemConfig ? (
                  <AdminCoursework
                    systemConfig={systemConfig}
                    adminMessage={adminMessage}
                    adminError={adminError}
                    courseworkSuccess={courseworkSuccess}
                    courseworkError={courseworkError}
                    handleAddLecture={handleAddLecture}
                    newLecture={newLecture}
                    setNewLecture={setNewLecture}
                    videoLectures={videoLectures}
                    handleDeleteLecture={handleDeleteLecture}
                    handleAddMaterial={handleAddMaterial}
                    newMaterial={newMaterial}
                    setNewMaterial={setNewMaterial}
                    setMaterialFile={setMaterialFile}
                    courseMaterials={courseMaterials}
                    handleDeleteMaterial={handleDeleteMaterial}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Coursework Management"
                    loading={configLoading}
                    error={configError}
                    message="Loading portal configuration..."
                    onRetry={fetchConfig}
                  />
                )
              )}

              {view === 'admin_tests' && (
                systemConfig ? (
                  <AdminTests
                    showModalAlert={showModalAlert}
                    showModalConfirm={showModalConfirm}
                    systemConfig={systemConfig}
                    handleToggleSetting={handleToggleSetting}
                    adminMessage={adminMessage}
                    adminError={adminError}
                    adminTests={adminTests}
                    fetchExamSubmissions={fetchExamSubmissions}
                    fetchAdminTests={fetchAdminTests}
                    fetchStudentActiveTests={fetchStudentActiveTests}
                    handleCreateTest={handleCreateTest}
                    handleEditTest={handleEditTest}
                    handleDeleteTest={handleDeleteTest}
                    showTestCreator={showTestCreator}
                    setShowTestCreator={setShowTestCreator}
                    creatorStep={creatorStep}
                    setCreatorStep={setCreatorStep}
                    editingQuestionIdx={editingQuestionIdx}
                    setEditingQuestionIdx={setEditingQuestionIdx}
                    editingTestConfigId={editingTestConfigId}
                    setEditingTestConfigId={setEditingTestConfigId}
                    newExamTitle={newExamTitle}
                    setNewExamTitle={setNewExamTitle}
                    newExamCourse={newExamCourse}
                    setNewExamCourse={setNewExamCourse}
                    newExamCourseCode={newExamCourseCode}
                    setNewExamCourseCode={setNewExamCourseCode}
                    newExamMarks={newExamMarks}
                    setNewExamMarks={setNewExamMarks}
                    newExamInstructions={newExamInstructions}
                    setNewExamInstructions={setNewExamInstructions}
                    newExamDuration={newExamDuration}
                    setNewExamDuration={setNewExamDuration}
                    newExamStart={newExamStart}
                    setNewExamStart={setNewExamStart}
                    newExamEnd={newExamEnd}
                    setNewExamEnd={setNewExamEnd}
                    newExamQuestions={newExamQuestions}
                    setNewExamQuestions={setNewExamQuestions}
                    newExamEnableAiEvaluation={newExamEnableAiEvaluation}
                    setNewExamEnableAiEvaluation={setNewExamEnableAiEvaluation}
                    newExamEnablePartialCredit={newExamEnablePartialCredit}
                    setNewExamEnablePartialCredit={setNewExamEnablePartialCredit}
                    imageUploadingIdx={imageUploadingIdx}
                    handleUploadQuestionImage={handleUploadQuestionImage}
                    adminExamSubmissions={adminExamSubmissions}
                    selectedExamSubmission={selectedExamSubmission}
                    setSelectedExamSubmission={setSelectedExamSubmission}
                    adminGradingCodingScore={adminGradingCodingScore}
                    setAdminGradingCodingScore={setAdminGradingCodingScore}
                    adminGradingFeedback={adminGradingFeedback}
                    setAdminGradingFeedback={setAdminGradingFeedback}
                    adminGradingAnswers={adminGradingAnswers}
                    setAdminGradingAnswers={setAdminGradingAnswers}
                    codingEvaluationResults={codingEvaluationResults}
                    setCodingEvaluationResults={setCodingEvaluationResults}
                    handleSaveEvaluation={handleSaveEvaluation}
                    setAdminReevalStatus={setAdminReevalStatus}
                    setAdminReevalResolutionFeedback={setAdminReevalResolutionFeedback}
                    adminReevalStatus={adminReevalStatus}
                    adminReevalResolutionFeedback={adminReevalResolutionFeedback}
                    adminActiveWebTabs={adminActiveWebTabs}
                    setAdminActiveWebTabs={setAdminActiveWebTabs}
                    runAdminCodeVerification={runAdminCodeVerification}
                    markQuestionManuallyEdited={markQuestionManuallyEdited}
                    resetManualEditedFlags={() => {
                      adminManuallyEditedScoresRef.current = {};
                      setAdminManuallyEditedScores({});
                    }}
                    view={view}
                    academicCourses={dynamicCourseObjects}
                  />
                ) : (
                  <PortalDataStateCard
                    title="Online Test Administration"
                    loading={configLoading}
                    error={configError}
                    message="Loading portal examination configuration..."
                    onRetry={fetchConfig}
                  />
                )
              )}

              {view === 'admin_system_health' && (
                <AdminSystemHealth />
              )}

              {view === 'admin_logs' && (
                <AdminLogs
                  fetchSystemLogs={fetchSystemLogs}
                  logFilterActor={logFilterActor}
                  setLogFilterActor={setLogFilterActor}
                  setLogPage={setLogPage}
                  logFilterAction={logFilterAction}
                  setLogFilterAction={setLogFilterAction}
                  logFilterSeverity={logFilterSeverity}
                  setLogFilterSeverity={setLogFilterSeverity}
                  systemLogs={systemLogs}
                  systemLogsMeta={systemLogsMeta}
                  systemLogLimit={systemLogLimit}
                  setSystemLogLimit={setSystemLogLimit}
                  logSearch={logSearch}
                  setLogSearch={setLogSearch}
                  logPage={logPage}
                />
              )}

              {view === 'admin_emails' && (
                <AdminEmails
                  API_BASE={API_BASE}
                  onEmailActionComplete={fetchAdminEmailSummary}
                />
              )}

              {view === 'admin_database' && (
                <AdminDatabaseViewer API_BASE={API_BASE} />
              )}

              {view === 'admin_proctoring' && (
                <AdminProctoring
                  view={view}
                  fetchLiveSubmissions={fetchLiveSubmissions}
                  selectedProctorTest={selectedProctorTest}
                  setSelectedProctorTest={setSelectedProctorTest}
                  adminTests={adminTests}
                  selectedProctorStudent={selectedProctorStudent}
                  setSelectedProctorStudent={setSelectedProctorStudent}
                  liveSubmissions={liveSubmissions}
                />
              )}

              {view === 'admin_tickets' && (
                <AdminTickets
                  fetchAdminTickets={fetchAdminTickets}
                  adminTicketFilterCategory={adminTicketFilterCategory}
                  setAdminTicketFilterCategory={setAdminTicketFilterCategory}
                  adminTicketFilterStatus={adminTicketFilterStatus}
                  setAdminTicketFilterStatus={setAdminTicketFilterStatus}
                  adminTickets={adminTickets}
                  selectedAdminTicket={selectedAdminTicket}
                  setSelectedAdminTicket={setSelectedAdminTicket}
                  adminTicketResolutionFeedback={adminTicketResolutionFeedback}
                  setAdminTicketResolutionFeedback={setAdminTicketResolutionFeedback}
                  adminTicketResolutionStatus={adminTicketResolutionStatus}
                  setAdminTicketResolutionStatus={setAdminTicketResolutionStatus}
                />
              )}

              {view === 'admin_submissions' && (
                <AdminSubmissions
                  webhookSimPayload={webhookSimPayload}
                  setWebhookSimPayload={setWebhookSimPayload}
                  candidatesList={candidatesList}
                  isSubmittingWebhook={isSubmittingWebhook}
                  setIsSubmittingWebhook={setIsSubmittingWebhook}
                  setLoadingMessage={setLoadingMessage}
                  setSubmissionError={setSubmissionError}
                  setSubmissionSuccess={setSubmissionSuccess}
                  fetchAdminSubmissions={fetchAdminSubmissions}
                  adminSubmissions={adminSubmissions}
                  setEditingSubmission={setEditingSubmission}
                  setShowSubmissionModal={setShowSubmissionModal}
                  submissionSuccess={submissionSuccess}
                  submissionError={submissionError}
                  toLocalISOString={toLocalISOString}
                  deleteAdminSubmission={deleteAdminSubmission}
                  showSubmissionModal={showSubmissionModal}
                  editingSubmission={editingSubmission}
                  saveAdminSubmission={saveAdminSubmission}
                />
              )}

              {view === 'admin_counterfoil' && (
                <AdminCounterfoilView
                  systemConfig={systemConfig}
                  setSystemConfig={setSystemConfig}
                  handleToggleSetting={handleToggleSetting}
                />
              )}

              {view === 'admin_marks_ledger' && (
                <AdminMarksLedger />
              )}

              {view === 'admin_courses' && (
                <AdminCoursesManager
                  onCatalogUpdated={fetchDynamicCourses}
                />
              )}

              {view === 'admin_results' && (
                <AdminResults
                  setView={setView}
                />
              )}

              {view === 'admin_transcripts' && (
                <AdminTranscripts />
              )}

              {view === 'admin_backlogs' && (
                <AdminBacklogsReEse />
              )}

              {view === 'admin_objections' && (
                <AdminObjections
                  fetchAdminObjections={fetchAdminObjections}
                  adminObjectionsList={adminObjectionsList}
                  adminObjectionsFilter={adminObjectionsFilter}
                  setAdminObjectionsFilter={setAdminObjectionsFilter}
                  adminObjectionModal={adminObjectionModal}
                  setAdminObjectionModal={setAdminObjectionModal}
                  handleResolveObjection={handleResolveObjection}
                />
              )}

              {view === 'admin_recyclebin' && (
                <AdminRecycleBin
                  fetchRecycleBinItems={fetchRecycleBinItems}
                  recycleBinItems={recycleBinItems}
                  handlePurgeAllRecycleItems={handlePurgeAllRecycleItems}
                  recycleBinSuccess={recycleBinSuccess}
                  recycleBinError={recycleBinError}
                  recycleBinLoading={recycleBinLoading}
                  handleRestoreRecycleItem={handleRestoreRecycleItem}
                  handlePurgeRecycleItem={handlePurgeRecycleItem}
                />
              )}

              {view === 'admin_attendance' && (
                <AdminAttendance
                  user={user}
                  attendanceCourseCode={attendanceCourseCode}
                  setAttendanceCourseCode={setAttendanceCourseCode}
                  adminExamType={adminExamType}
                  attendanceExamTypeOverride={attendanceExamTypeOverride}
                  setAttendanceExamTypeOverride={setAttendanceExamTypeOverride}
                  attendanceExamName={attendanceExamName}
                  setAttendanceExamName={setAttendanceExamName}
                  adminTimetable={adminTimetable}
                  COURSES_LIST={dynamicCourseStrings}
                  attendanceCustomDate={attendanceCustomDate}
                  setAttendanceCustomDate={setAttendanceCustomDate}
                  attendanceCustomTime={attendanceCustomTime}
                  setAttendanceCustomTime={setAttendanceCustomTime}
                  attendanceCustomMarks={attendanceCustomMarks}
                  setAttendanceCustomMarks={setAttendanceCustomMarks}
                  attendanceLabSheetType={attendanceLabSheetType}
                  setAttendanceLabSheetType={setAttendanceLabSheetType}
                  candidatesList={candidatesList}
                  attendanceEligibilityFilter={attendanceEligibilityFilter}
                  setAttendanceEligibilityFilter={setAttendanceEligibilityFilter}
                  attendanceStudentsPerPage={attendanceStudentsPerPage}
                  setAttendanceStudentsPerPage={setAttendanceStudentsPerPage}
                  attendanceRoomNo={attendanceRoomNo}
                  setAttendanceRoomNo={setAttendanceRoomNo}
                  attendanceBenchPosition={attendanceBenchPosition}
                  setAttendanceBenchPosition={setAttendanceBenchPosition}
                  attendanceDegree={attendanceDegree}
                  setAttendanceDegree={setAttendanceDegree}
                  attendanceProgram={attendanceProgram}
                  setAttendanceProgram={setAttendanceProgram}
                  attendanceMainHeader={attendanceMainHeader}
                  setAttendanceMainHeader={setAttendanceMainHeader}
                  attendanceSubHeader={attendanceSubHeader}
                  setAttendanceSubHeader={setAttendanceSubHeader}
                  attendanceSemester={attendanceSemester}
                  setAttendanceSemester={setAttendanceSemester}
                />
              )}

              {view === 'admin_kata' && (
                <AdminKataManager
                  API_BASE={API_BASE}
                  token={getAuthToken() || ''}
                />
              )}

              {view === 'admin_media' && (
                <AdminMediaDrive />
              )}
            </div>

          )}
        </main>
      </div>

      {/* FOOTER */}
      <footer className="app-footer">
        <span className="footer-line">Basic Introductory Computer Science Course (BICS) Portal</span>
        <span className="footer-line">Managed by Preliminary Examinations 2026</span>
        <span className="footer-line">© 2026 All rights reserved.</span>
      </footer>

      {/* SIGN OUT CONFIRMATION MODAL */}
      {user && showLogoutModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.4)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000
        }}>
          <div className="cf-card" style={{ width: '350px', padding: '20px', margin: 0, border: '1px solid #cbd5e1' }}>
            <div className="cf-card-title" style={{ marginTop: '-20px', marginLeft: '-20px', marginRight: '-20px', marginBottom: '20px', padding: '12px 20px' }}>
              Confirm Exit
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <img src="/logo.png" alt="BICS Logo" style={{ height: '70px', objectFit: 'contain', marginBottom: '20px' }} />
              <p style={{ fontSize: '10pt', marginBottom: '20px', color: '#475569', textAlign: 'center', lineHeight: '1.4' }}>
                Are you sure you want to sign out from the BICS Portal?
              </p>
              <div style={{ display: 'flex', width: '100%', gap: '10px' }}>
                <button className="cf-btn-secondary" style={{ flexGrow: 1 }} onClick={() => setShowLogoutModal(false)}>
                  Cancel
                </button>
                <button className="cf-btn-primary" style={{ flexGrow: 1, color: '#e11d48', borderColor: '#e11d48' }} onClick={handleLogout}>
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

        {/* CANDIDATE DETAIL & VERIFICATION MODAL */}
        {selectedCandidate && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.4)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 1000
          }}>
            <div className="cf-card" style={{ width: '80%', maxWidth: '800px', maxHeight: '90vh', overflowY: 'auto', padding: '20px', border: '1px solid #b9c9fe', boxShadow: 'none', backgroundColor: '#fff' }}>
              <div className="cf-card-title" style={{ marginTop: '-20px', marginLeft: '-20px', marginRight: '-20px', marginBottom: '20px', display: 'flex', alignItems: 'center' }}>
                <span style={{ marginRight: 'auto' }}>Candidate File: {selectedCandidate.name} ({selectedCandidate.studentId})</span>
                <button className="cf-btn-secondary" style={{ padding: '2px 8px', border: 'none' }} onClick={() => setSelectedCandidate(null)}></button>
              </div>

              <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', marginBottom: '25px' }}>
                <div style={{ flex: '1 1 300px' }}>
                  <div className="cf-form-section" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <User size={14} />
                    <span>Core Personal Information</span>
                  </div>
                  {(selectedCandidate.registrationSubmitted || selectedCandidate.registrationData?.collegeEmail) ? (
                    <div className="profile-info-grid" style={{ gridTemplateColumns: '135px 1fr' }}>
                      <span className="profile-info-label">Legal Name:</span>
                      <span className="profile-info-value">{selectedCandidate.registrationData?.legalName || selectedCandidate.name || '—'}</span>
                      <span className="profile-info-label">Preferred Name:</span>
                      <span className="profile-info-value">{selectedCandidate.registrationData?.preferredName || '—'}</span>
                      <span className="profile-info-label">DOB / Gender / Blood:</span>
                      <span className="profile-info-value">
                        {selectedCandidate.registrationData?.dob || '—'}
                        {selectedCandidate.registrationData?.gender ? ` • ${selectedCandidate.registrationData.gender}` : ''}
                        {selectedCandidate.registrationData?.bloodGroup ? ` • ${selectedCandidate.registrationData.bloodGroup}` : ''}
                      </span>
                      {(selectedCandidate.registrationData?.abcApaarId || selectedCandidate.registrationData?.govtIdType) && (
                        <>
                          <span className="profile-info-label">ABC / ID Ref:</span>
                          <span className="profile-info-value">
                            {selectedCandidate.registrationData?.abcApaarId || 'ABC: —'}
                            {selectedCandidate.registrationData?.govtIdType && ` • ${selectedCandidate.registrationData.govtIdType} (•••${selectedCandidate.registrationData.govtIdLast4 || ''})`}
                          </span>
                        </>
                      )}
                      <span className="profile-info-label">Permanent:</span>
                      <span className="profile-info-value">{selectedCandidate.registrationData?.permanentAddress || '—'}</span>
                      <span className="profile-info-label">Local ({selectedCandidate.registrationData?.residenceType || 'Local'}):</span>
                      <span className="profile-info-value">{selectedCandidate.registrationData?.localAddress || '—'}</span>
                      {(selectedCandidate.registrationData?.parents?.fatherName || selectedCandidate.registrationData?.parents?.motherName) && (
                        <>
                          <span className="profile-info-label">Parents:</span>
                          <span className="profile-info-value">
                            F: {selectedCandidate.registrationData?.parents?.fatherName || '—'} {selectedCandidate.registrationData?.parents?.fatherPhone ? `(${selectedCandidate.registrationData.parents.fatherPhone})` : ''}
                            {' | '}
                            M: {selectedCandidate.registrationData?.parents?.motherName || '—'} {selectedCandidate.registrationData?.parents?.motherPhone ? `(${selectedCandidate.registrationData.parents.motherPhone})` : ''}
                          </span>
                        </>
                      )}
                      <span className="profile-info-label">Personal / Alt Mobile:</span>
                      <span className="profile-info-value">
                        {selectedCandidate.registrationData?.personalPhone || '—'}
                        {selectedCandidate.registrationData?.alternatePhone ? ` / ${selectedCandidate.registrationData.alternatePhone}` : ''}
                      </span>
                      <span className="profile-info-label">College Email:</span>
                      <span className="profile-info-value">
                        {selectedCandidate.registrationData?.collegeEmail || '—'}
                        {selectedCandidate.registrationEmailVerified && (
                          <span style={{ marginLeft: '6px', padding: '1px 6px', fontSize: '7.2pt', borderRadius: '999px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', fontWeight: 600 }}>
                            OTP Verified
                          </span>
                        )}
                      </span>
                      {selectedCandidate.registrationData?.academics?.classXII?.board && (
                        <>
                          <span className="profile-info-label">Class X / XII:</span>
                          <span className="profile-info-value">
                            X: {selectedCandidate.registrationData?.academics?.classX?.board || '—'} ({selectedCandidate.registrationData?.academics?.classX?.scoreValue || '—'})
                            {' | '}
                            XII: {selectedCandidate.registrationData?.academics?.classXII?.board} {selectedCandidate.registrationData?.academics?.classXII?.stream || ''} ({selectedCandidate.registrationData?.academics?.classXII?.scoreValue || '—'})
                          </span>
                        </>
                      )}
                      <span className="profile-info-label">Term / Credits:</span>
                      <span className="profile-info-value">
                        {selectedCandidate.registrationData?.semesterName || selectedCandidate.registrationData?.semesterCode || 'Active Term'}
                        {typeof selectedCandidate.registrationData?.totalCredits === 'number' ? ` (${selectedCandidate.registrationData.totalCredits} Credits)` : ''}
                      </span>
                      {selectedCandidate.registrationData?.accommodations?.required && (
                        <>
                          <span className="profile-info-label" style={{ color: '#92400e' }}>Accommodation:</span>
                          <span className="profile-info-value" style={{ color: '#92400e', fontWeight: 600 }}>
                            Requested: {selectedCandidate.registrationData.accommodations.details || 'See supporting certificate'}
                          </span>
                        </>
                      )}
                    </div>
                  ) : (
                    <p style={{ fontStyle: 'italic', color: '#666' }}>Registration form not submitted yet.</p>
                  )}
                </div>

                {(selectedCandidate.registrationSubmitted || selectedCandidate.registrationData?.photoUrl) && (
                  <div style={{ flex: '1 1 250px' }}>
                    <div className="cf-form-section" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Image size={14} />
                      <span>Uploaded Attachments &amp; Attestation</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        <div>
                          <span className="cf-label" style={{ display: 'block', marginBottom: '2px' }}>Official Photo</span>
                          <img src={formatMediaUrl(selectedCandidate.registrationData?.photoUrl)} alt="Photo" style={{ width: '80px', height: '80px', objectFit: 'cover', border: '1px solid #cbd5e1', borderRadius: '4px' }} />
                        </div>
                        <div>
                          <span className="cf-label" style={{ display: 'block', marginBottom: '2px' }}>Signature</span>
                          <img src={formatMediaUrl(selectedCandidate.registrationData?.signatureUrl)} alt="Signature" style={{ width: '120px', height: '44px', objectFit: 'contain', border: '1px solid #cbd5e1', backgroundColor: '#fff', borderRadius: '4px' }} />
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <a href={formatMediaUrl(selectedCandidate.registrationData?.undertakingUrl)} target="_blank" rel="noreferrer" className="cf-btn-secondary" style={{ display: 'inline-block', padding: '4px 10px', fontSize: '8.5pt' }}>
                          <FileText size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> View Undertaking Letter
                        </a>
                        {selectedCandidate.registrationData?.supportingDocUrl && (
                          <a href={formatMediaUrl(selectedCandidate.registrationData.supportingDocUrl)} target="_blank" rel="noreferrer" className="cf-btn-secondary" style={{ display: 'inline-block', padding: '4px 10px', fontSize: '8.5pt' }}>
                            <FileText size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> View Supporting Certificate
                          </a>
                        )}
                      </div>
                      {(selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.capturedAt || selectedCandidate.registrationSecurityMetadata?.serverAttestation?.recordedAt) && (
                        <div style={{ backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '4px', padding: '8px 10px', fontSize: '7.8pt', color: '#334155', lineHeight: 1.45 }}>
                          <strong style={{ display: 'block', color: '#0f172a', marginBottom: '3px' }}>
                            Silent Security &amp; Device Telemetry ({selectedCandidate.registrationSecurityMetadata?.acceptedTermsVersion || 'Terms Accepted'})
                          </strong>
                          <div>
                            <strong>Client IP / Server IP:</strong>{' '}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.ip || '—'} /{' '}
                            {selectedCandidate.registrationSecurityMetadata?.serverAttestation?.requestIp || '—'}
                          </div>
                          <div>
                            <strong>OS &amp; Browser:</strong>{' '}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.operatingSystem || '—'} •{' '}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.browser || '—'}
                          </div>
                          <div>
                            <strong>Display / Timezone:</strong>{' '}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.screenResolution || '—'} •{' '}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.timezone || '—'}
                            {selectedCandidate.registrationSecurityMetadata?.clientTelemetry?.osDetails?.isVirtualMachineDetected && (
                              <span style={{ color: '#92400e', fontWeight: 700, marginLeft: '6px' }}>
                                (VM: {selectedCandidate.registrationSecurityMetadata.clientTelemetry.osDetails.vmIndicator})
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* FEEDBACK RESPONSES SECTION */}
              <div className="cf-form-section" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FileEdit size={14} />
                <span>Submitted Feedbacks &amp; Exit Forms</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginBottom: '25px' }}>
                
                {/* Mid Sem Feedback */}
                <div style={{ border: '1px solid #cbd5e1', padding: '10px', borderRadius: '4px', backgroundColor: '#f8fafc' }}>
                  <strong style={{ fontSize: '9.5pt', color: '#1e3a8a' }}>Mid-Semester Course Feedback</strong>
                  {selectedCandidate.midSemFeedback && Object.keys(selectedCandidate.midSemFeedback).length > 0 ? (
                    <div style={{ marginTop: '5px', fontSize: '8.5pt', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {Object.entries(selectedCandidate.midSemFeedback).map(([course, answers]) => {
                        const isTenDim = Array.isArray(answers) && answers.length >= 10;
                        let avgScore = null;
                        if (isTenDim) {
                          const numRatings = answers.slice(0, 9).map(v => parseFloat(v)).filter(v => !isNaN(v));
                          if (numRatings.length > 0) {
                            avgScore = (numRatings.reduce((a, b) => a + b, 0) / numRatings.length).toFixed(1);
                          }
                        }
                        return (
                          <div key={course} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '6px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                              <strong style={{ color: '#0f172a' }}>{course}</strong>
                              {isTenDim && avgScore && (
                                <span style={{ fontSize: '8pt', backgroundColor: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                                  Score: {avgScore} / 5.0
                                </span>
                              )}
                            </div>
                            {isTenDim ? (
                              <div style={{ fontSize: '8pt', color: '#64748b', marginBottom: '2px' }}>
                                Ratings (Q1–Q9): {answers.slice(0, 9).join(' • ')}
                              </div>
                            ) : (
                              <div style={{ fontSize: '8pt', color: '#64748b', marginBottom: '2px' }}>
                                Rating 1: {answers[0]} • Rating 2: {answers[1]} • Rating 3: {answers[2]} • Recommended: {answers[3]}
                              </div>
                            )}
                            <div style={{ color: '#334155', fontStyle: 'italic', fontSize: '8.5pt' }}>
                              Remarks: "{isTenDim ? (answers[9] || "No remarks") : (answers[4] || "No comments")}"
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p style={{ fontStyle: 'italic', color: '#666', fontSize: '8.5pt', margin: '3px 0 0 0' }}>Not submitted yet.</p>
                  )}
                </div>

                {/* End Sem Feedback */}
                <div style={{ border: '1px solid #cbd5e1', padding: '10px', borderRadius: '4px', backgroundColor: '#f8fafc' }}>
                  <strong style={{ fontSize: '9.5pt', color: '#1e3a8a' }}>End-Semester Course Feedback</strong>
                  {selectedCandidate.endSemFeedback && Object.keys(selectedCandidate.endSemFeedback).length > 0 ? (
                    <div style={{ marginTop: '5px', fontSize: '8.5pt', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {Object.entries(selectedCandidate.endSemFeedback).map(([course, answers]) => {
                        const isTenDim = Array.isArray(answers) && answers.length >= 10;
                        let avgScore = null;
                        if (isTenDim) {
                          const numRatings = answers.slice(0, 9).map(v => parseFloat(v)).filter(v => !isNaN(v));
                          if (numRatings.length > 0) {
                            avgScore = (numRatings.reduce((a, b) => a + b, 0) / numRatings.length).toFixed(1);
                          }
                        }
                        return (
                          <div key={course} style={{ borderBottom: '1px solid #e2e8f0', paddingBottom: '6px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px' }}>
                              <strong style={{ color: '#0f172a' }}>{course}</strong>
                              {isTenDim && avgScore && (
                                <span style={{ fontSize: '8pt', backgroundColor: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: '4px', fontWeight: 'bold' }}>
                                  Score: {avgScore} / 5.0
                                </span>
                              )}
                            </div>
                            {isTenDim ? (
                              <div style={{ fontSize: '8pt', color: '#64748b', marginBottom: '2px' }}>
                                Ratings (Q1–Q9): {answers.slice(0, 9).join(' • ')}
                              </div>
                            ) : (
                              <div style={{ fontSize: '8pt', color: '#64748b', marginBottom: '2px' }}>
                                Rating 1: {answers[0]} • Rating 2: {answers[1]} • Rating 3: {answers[2]} • Recommended: {answers[3]}
                              </div>
                            )}
                            <div style={{ color: '#334155', fontStyle: 'italic', fontSize: '8.5pt' }}>
                              Remarks: "{isTenDim ? (answers[9] || "No remarks") : (answers[4] || "No comments")}"
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p style={{ fontStyle: 'italic', color: '#666', fontSize: '8.5pt', margin: '3px 0 0 0' }}>Not submitted yet.</p>
                  )}
                </div>

                {/* Exit Form */}
                <div style={{ border: '1px solid #cbd5e1', padding: '10px', borderRadius: '4px', backgroundColor: '#f8fafc' }}>
                  <strong style={{ fontSize: '9.5pt', color: '#1e3a8a' }}>Exit Program Form</strong>
                  {selectedCandidate.exitFormSubmitted && selectedCandidate.exitAnswers ? (
                    <div style={{ marginTop: '5px', fontSize: '8.5pt' }}>
                      Rating BICS: <strong>{selectedCandidate.exitAnswers.rating} / 5</strong> <br />
                      Recommendation: <strong>{selectedCandidate.exitAnswers.recommendation}</strong> <br />
                      Reason for exit: <span style={{ color: '#555' }}>{selectedCandidate.exitAnswers.reason}</span>
                    </div>
                  ) : (
                    <p style={{ fontStyle: 'italic', color: '#666', fontSize: '8.5pt', margin: '3px 0 0 0' }}>Not submitted yet.</p>
                  )}
                </div>
              </div>

              {/* VERIFICATION ACTIONS */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '12px', borderTop: '1px solid #cbd5e1', paddingTop: '15px' }}>
                <div>
                  <span>Verification Status: </span>
                  <span className={`status-badge ${selectedCandidate.registrationStatus === 'Approved' ? 'status-eligible' : selectedCandidate.registrationStatus === 'Rejected' ? 'status-ineligible' : ''}`} style={{ padding: '3px 8px', fontSize: '9pt' }}>
                    {selectedCandidate.registrationStatus || 'Pending'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px', flex: '1 1 380px' }}>
                  {selectedCandidate.registrationSubmitted && (
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {[
                        'Unclear handwritten undertaking letter',
                        'Blurry / non-compliant official photo',
                        'Incomplete Class X/XII or address details'
                      ].map(preset => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAdminRegRemarks(preset)}
                          style={{ fontSize: '7.5pt', padding: '2px 8px', borderRadius: '999px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#475569', cursor: 'pointer' }}
                        >
                          + {preset}
                        </button>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {selectedCandidate.registrationSubmitted && (
                      <>
                        <input
                          type="text"
                          className="cf-input"
                          style={{ width: '250px', fontSize: '8.5pt' }}
                          placeholder="Review / rejection remarks..."
                          value={adminRegRemarks}
                          onChange={e => setAdminRegRemarks(e.target.value)}
                        />
                        <button
                          className="reg-btn-secondary-subtle"
                          style={{ backgroundColor: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}
                          onClick={() => handleVerifyRegistration(selectedCandidate.id || selectedCandidate._id, 'Rejected', adminRegRemarks)}
                        >
                          Reject File
                        </button>
                        <button
                          className="reg-btn-secondary-subtle"
                          style={{ backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534' }}
                          onClick={() => handleVerifyRegistration(selectedCandidate.id || selectedCandidate._id, 'Approved', adminRegRemarks)}
                        >
                          Approve File
                        </button>
                      </>
                    )}
                    <button className="cf-btn-secondary" onClick={() => { setAdminRegRemarks(''); setSelectedCandidate(null); }}>Close File</button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* REGISTRATION SUBMIT CONFIRMATION MODAL */}
        {showRegConfirmModal && (
          <div style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.4)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 1000
          }}>
            <div className="cf-card" style={{ width: '400px', padding: '18px', margin: 0, border: '1px solid #cbd5e1', borderRadius: '8px', backgroundColor: '#ffffff' }}>
              <div className="cf-card-title" style={{ marginTop: '-18px', marginLeft: '-18px', marginRight: '-18px', marginBottom: '16px' }}>
                Confirm Registration
              </div>
              <p style={{ fontSize: '9.3pt', marginBottom: '20px', color: '#334155', lineHeight: '1.6' }}>
                Are you sure you want to submit your BICS course registration dossier? Once submitted, your profile will be locked for Examination Cell verification.
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button type="button" className="reg-btn-secondary-subtle" style={{ flexGrow: 1 }} onClick={() => setShowRegConfirmModal(false)}>
                  Cancel
                </button>
                <button type="button" className="reg-btn-primary-subtle" style={{ flexGrow: 1 }} onClick={() => { setShowRegConfirmModal(false); startStudentRegistrationUpload(); }}>
                  Confirm Submit
                </button>
              </div>
            </div>
          </div>
        )}

      {/* AUTHENTICATION LOADING SCREEN */}
      {authLoading && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000000
        }}>
          <style>{`
            @keyframes spin {
              to { transform: rotate(360deg); }
            }
          `}</style>
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '15px'
          }}>
            <div style={{
              width: '42px',
              height: '42px',
              border: '3px solid #e2e8f0',
              borderTopColor: '#2563eb',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite'
            }}></div>
            <div style={{
              color: '#334155',
              fontSize: '13px',
              fontWeight: '500',
              letterSpacing: '0.3px',
              textAlign: 'center',
              fontFamily: 'Verdana, "Helvetica Neue", Helvetica, Arial, sans-serif'
            }}>
              {loadingMessage || 'Processing...'}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM DIALOG MODAL SYSTEM */}
      {modalState.isOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 100000
        }}>
          <div className="cf-card" style={{
            backgroundColor: '#ffffff',
            borderRadius: '8px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
            width: '90%',
            maxWidth: '500px',
            padding: '24px',
            margin: 0,
            border: '1px solid #e2e8f0',
          }}>
            <h3 style={{ margin: '0 0 12px 0', fontSize: '13pt', color: '#002147', fontWeight: 'bold', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
              {modalState.title}
            </h3>
            <p style={{ margin: '0 0 20px 0', fontSize: '10pt', color: '#475569', lineHeight: '1.6', whiteSpace: 'pre-line' }}>
              {modalState.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              {modalState.onConfirm && (
                <button
                  type="button"
                  className="cf-btn-secondary"
                  onClick={() => setModalState(prev => ({ ...prev, isOpen: false }))}
                  style={{ minWidth: '80px', padding: '6px 12px', fontSize: '9pt' }}
                >
                  {modalState.cancelText}
                </button>
              )}
              <button
                type="button"
                className="cf-btn-primary"
                onClick={() => {
                  if (modalState.onConfirm) {
                    modalState.onConfirm();
                  } else {
                    setModalState(prev => ({ ...prev, isOpen: false }));
                  }
                }}
                style={{ minWidth: '80px', padding: '6px 12px', fontSize: '9pt' }}
              >
                {modalState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <PortalErrorBoundary>
      <PortalApp />
    </PortalErrorBoundary>
  );
}

