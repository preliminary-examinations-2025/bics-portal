import React from 'react';
import { 
  Settings, Users, FileText, BookOpen, Activity, Video, Ticket, 
  Layers, ClipboardList, Flag, Trash2, Bell, Upload, User, ShieldAlert,
  ChevronDown, ChevronRight, CheckCircle, Calendar, Mail, MessageSquare,
  GraduationCap, Key, LogOut, Wrench, Scale, Database, Code, Sparkles,
  Award, Scroll, RotateCcw, FolderArchive, QrCode, Server
} from 'lucide-react';

export default function Sidebar({
  user,
  view,
  setView,
  isMobileSidebarOpen,
  setIsMobileSidebarOpen,
  dropdowns,
  setDropdowns,
  studentProfile,
  systemConfig,
  adminObjectionsList = [],
  studentObjectionsList = [],
  recycleBinItems = [],
  adminEmailPendingCount = 0,
  fetchCandidates,
  fetchSystemLogs,
  fetchAdminEmailSummary,
  fetchLiveSubmissions,
  fetchAdminTickets,
  fetchAdminSubmissions,
  fetchAdminObjections,
  fetchRecycleBinItems,
  fetchStudentSubmissions,
  fetchSubmittedTestsList,
  fetchStudentObjections,
  fetchStudentTickets,
  setConsentSuccess,
  setContactSuccess,
  setContactError,
  setContactSubView,
  setFeedbackType,
  setFeedbackSuccess,
  setExitSuccess,
  setPwdError,
  setPwdMessage,
  setChangePasswordCodeSent,
  setChangePasswordEmailCode,
  generateChangePasswordCaptcha,
  setShowLogoutModal
}) {
  if (!user || view === 'onlinetest' || view === 'onlinetest_setup' || view === 'login') {
    return null;
  }

  return (
    <aside className={`app-sidebar ${isMobileSidebarOpen ? 'mobile-open' : ''}`}>
      <nav className="sidebar-menu">
        {user.role === 'admin' ? (
          <>
            {/* 1. CONFIGURATION */}
            <div className="sidebar-category" style={{ paddingTop: '4px' }}>Configuration</div>
            <button className={`sidebar-item ${view === 'admin' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin'); setIsMobileSidebarOpen(false); }}>
              <Settings size={16} /> Portal Settings
            </button>
            <button className={`sidebar-item ${view === 'admin_coursework' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_coursework'); setIsMobileSidebarOpen(false); }}>
              <BookOpen size={16} /> Coursework
            </button>
            <button className={`sidebar-item ${view === 'admin_courses' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_courses'); setIsMobileSidebarOpen(false); }}>
              <Layers size={16} style={{ color: '#2563eb' }} /> Courses &amp; Semesters
            </button>

            {/* 2. STUDENT RELATED */}
            <div className="sidebar-category" style={{ borderTop: '1px solid #e2e8f0', marginTop: '6px', paddingTop: '10px' }}>Student Related</div>
            <button className={`sidebar-item ${view === 'admin_candidates' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_candidates'); setIsMobileSidebarOpen(false); }}>
              <Users size={16} /> Candidates
            </button>
            <button className={`sidebar-item ${view === 'admin_submissions' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_submissions'); setIsMobileSidebarOpen(false); fetchAdminSubmissions && fetchAdminSubmissions(); }}>
              <Layers size={16} /> Submissions Tracker
            </button>
            <button className={`sidebar-item ${view === 'admin_marks_ledger' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_marks_ledger'); setIsMobileSidebarOpen(false); }}>
              <GraduationCap size={16} style={{ color: '#10b981' }} /> Academic Marks Ledger
            </button>
            <button className={`sidebar-item ${view === 'admin_tickets' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_tickets'); setIsMobileSidebarOpen(false); fetchAdminTickets && fetchAdminTickets(); }}>
              <Ticket size={16} /> Tickets
            </button>

            {/* 3. EXAMINATION */}
            <div className="sidebar-category" style={{ borderTop: '1px solid #e2e8f0', marginTop: '6px', paddingTop: '10px' }}>Examination</div>
            <button className={`sidebar-item ${view === 'admin_tests' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_tests'); setIsMobileSidebarOpen(false); }}>
              <ClipboardList size={16} /> Tests Manager
            </button>
            <button className={`sidebar-item ${view === 'admin_proctoring' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_proctoring'); setIsMobileSidebarOpen(false); fetchLiveSubmissions && fetchLiveSubmissions(); }}>
              <Video size={16} /> Live Proctoring
            </button>
            <button className={`sidebar-item ${view === 'admin_attendance' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_attendance'); setIsMobileSidebarOpen(false); fetchCandidates && fetchCandidates(); }}>
              <FileText size={16} /> Examination Attendance
            </button>
            <button className={`sidebar-item ${view === 'admin_kata' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_kata'); setIsMobileSidebarOpen(false); }}>
              <svg 
                viewBox="0 0 240 140" 
                width="22" 
                height="13" 
                style={{ verticalAlign: 'middle', display: 'inline-block', flexShrink: 0 }}
              >
                <path d="M 60 35 L 30 70 L 60 105" fill="none" stroke="#0c2340" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
                <line x1="90" y1="105" x2="90" y2="70" stroke="#faba2b" strokeWidth="20" strokeLinecap="round" />
                <line x1="125" y1="105" x2="125" y2="48" stroke="#2c7be5" strokeWidth="20" strokeLinecap="round" />
                <line x1="160" y1="105" x2="160" y2="25" stroke="#fa4b4b" strokeWidth="20" strokeLinecap="round" />
                <path d="M 190 35 L 220 70 L 190 105" fill="none" stroke="#0c2340" strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" />
              </svg> Kata Contests & Question Bank
            </button>


            {/* 4. VERIFICATION */}
            <div className="sidebar-category" style={{ borderTop: '1px solid #e2e8f0', marginTop: '6px', paddingTop: '10px' }}>Verification</div>
            <button className={`sidebar-item ${view === 'admin_objections' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_objections'); setIsMobileSidebarOpen(false); fetchAdminObjections && fetchAdminObjections(); }}>
              <Flag size={16} style={{ color: '#b45309' }} /> Examination Objections
              {adminObjectionsList.filter(o => o.status === 'pending').length > 0 && (
                <span style={{ marginLeft: 'auto', backgroundColor: '#ef4444', color: '#fff', fontSize: '7.5pt', padding: '1px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
                  {adminObjectionsList.filter(o => o.status === 'pending').length}
                </span>
              )}
            </button>
            <button className={`sidebar-item ${view === 'admin_counterfoil' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_counterfoil'); setIsMobileSidebarOpen(false); }}>
              <CheckCircle size={16} style={{ color: '#0284c7' }} /> Counterfoil Approvals
            </button>
            <button className={`sidebar-item ${view === 'admin_results' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_results'); setIsMobileSidebarOpen(false); }}>
              <Award size={16} style={{ color: '#059669' }} /> Results Control
            </button>
            <button className={`sidebar-item ${view === 'admin_transcripts' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_transcripts'); setIsMobileSidebarOpen(false); }}>
              <Scroll size={16} style={{ color: '#0284c7' }} /> Transcripts Vault
            </button>
            <button className={`sidebar-item ${view === 'admin_backlogs' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_backlogs'); setIsMobileSidebarOpen(false); }}>
              <RotateCcw size={16} style={{ color: '#b45309' }} /> Backlogs &amp; Re-ESE
            </button>

            {/* 5. SYSTEM */}
            <div className="sidebar-category" style={{ borderTop: '1px solid #e2e8f0', marginTop: '6px', paddingTop: '10px' }}>System</div>
            <button className={`sidebar-item ${view === 'admin_media' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_media'); setIsMobileSidebarOpen(false); }}>
              <FolderArchive size={16} style={{ color: '#0284c7' }} /> Media Drive
            </button>
            <button className={`sidebar-item ${view === 'admin_emails' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_emails'); setIsMobileSidebarOpen(false); fetchAdminEmailSummary && fetchAdminEmailSummary(); }}>
              <Mail size={16} style={{ color: '#2563eb' }} /> Email Center
              {adminEmailPendingCount > 0 && (
                <span style={{ marginLeft: 'auto', backgroundColor: '#ef4444', color: '#fff', fontSize: '7.5pt', padding: '1px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
                  {adminEmailPendingCount}
                </span>
              )}
            </button>
            <button className={`sidebar-item ${view === 'admin_system_health' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_system_health'); setIsMobileSidebarOpen(false); }}>
              <Server size={16} style={{ color: '#16a34a' }} /> Infrastructure &amp; Outages
            </button>
            <button className={`sidebar-item ${view === 'admin_logs' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_logs'); setIsMobileSidebarOpen(false); fetchSystemLogs && fetchSystemLogs(); }}>
              <Activity size={16} /> System Logs
            </button>
            <button className={`sidebar-item ${view === 'admin_database' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_database'); setIsMobileSidebarOpen(false); }}>
              <Database size={16} style={{ color: '#00684a' }} /> Database Explorer
            </button>
            <button className={`sidebar-item ${view === 'admin_recyclebin' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('admin_recyclebin'); setIsMobileSidebarOpen(false); fetchRecycleBinItems && fetchRecycleBinItems(); }}>
              <Trash2 size={16} style={{ color: '#ef4444' }} /> Recycle Bin (24h)
              {recycleBinItems.length > 0 && (
                <span style={{ marginLeft: 'auto', backgroundColor: '#64748b', color: '#fff', fontSize: '7.5pt', padding: '1px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
                  {recycleBinItems.length}
                </span>
              )}
            </button>
          </>
        ) : (
          <>
            {/* Candidate Side Navigation Menu items */}
            <button className={`sidebar-item ${view === 'announcements' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('announcements'); setIsMobileSidebarOpen(false); }}>
              <Bell size={16} /> Announcements
            </button>

            <div className="sidebar-category">Student Related</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, student: !dropdowns.student})}>
              Menu Links {dropdowns.student ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.student && (
              <div className="dropdown-container">
                <button className={`dropdown-item ${view === 'register' ? 'active' : ''}`} onClick={() => { setView('register'); setIsMobileSidebarOpen(false); }}>
                  <Upload size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Course Registration
                </button>
                <button className={`dropdown-item ${view === 'info' ? 'active' : ''}`} onClick={() => { setView('info'); setIsMobileSidebarOpen(false); }}>
                  <User size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Student Information
                </button>
                <button className={`dropdown-item ${view === 'conduct' ? 'active' : ''}`} onClick={() => { setView('conduct'); setIsMobileSidebarOpen(false); }}>
                  <ShieldAlert size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Code of Conduct
                </button>
              </div>
            )}

            <div className="sidebar-category">CourseWork</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, coursework: !dropdowns.coursework})}>
              Menu Links {dropdowns.coursework ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.coursework && (
              <div className="dropdown-container">
                <button className={`dropdown-item ${view === 'lectures' ? 'active' : ''}`} onClick={() => { setView('lectures'); setIsMobileSidebarOpen(false); }}>
                  <Video size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Lectures
                </button>
                <button className={`dropdown-item ${view === 'materials' ? 'active' : ''}`} onClick={() => { setView('materials'); setIsMobileSidebarOpen(false); }}>
                  <FileText size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Materials
                </button>
                <button className={`dropdown-item ${view === 'tests' ? 'active' : ''}`} onClick={() => { setView('tests'); setIsMobileSidebarOpen(false); }}>
                  <ClipboardList size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Online Tests
                </button>
              </div>
            )}

             <div className="sidebar-category">Submissions</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, submissions: !dropdowns.submissions})}>
              Menu Links {dropdowns.submissions ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
             {dropdowns.submissions && (
              <div className="dropdown-container">
                <button className={`dropdown-item ${view === 'submissions' ? 'active' : ''}`} onClick={() => { setView('submissions'); setIsMobileSidebarOpen(false); fetchStudentSubmissions && fetchStudentSubmissions(); }}>
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '6px', verticalAlign: 'middle', display: 'inline-block' }}>
                    <rect x="2" y="3" width="20" height="18" rx="2" />
                    <rect x="4" y="5" width="16" height="14" rx="1" />
                    <circle cx="12" cy="10" r="2" />
                    <path d="M9.5 16.5a2.5 2.5 0 0 1 5 0" />
                    <circle cx="8" cy="11.5" r="1.5" />
                    <path d="M6 16.5a2 2 0 0 1 3-1.5" />
                    <circle cx="16" cy="11.5" r="1.5" />
                    <path d="M15 15a2 2 0 0 1 3 1.5" />
                    <rect x="14.5" y="16.5" width="3" height="1" rx="0.5" />
                  </svg> Classroom
                </button>
                <button className={`dropdown-item ${view === 'verification' ? 'active' : ''}`} onClick={() => { setView('verification'); setIsMobileSidebarOpen(false); if (user && fetchSubmittedTestsList) fetchSubmittedTestsList(user.id || user._id); }}>
                  <CheckCircle size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Verification
                </button>
                <button className={`dropdown-item ${view === 'objections' ? 'active' : ''}`} onClick={() => { setView('objections'); setIsMobileSidebarOpen(false); if (user && fetchStudentObjections) fetchStudentObjections(user.id || user._id); }}>
                  <Scale size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Objections
                  {studentObjectionsList.filter(o => o.status === 'pending').length > 0 && (
                    <span style={{ marginLeft: 'auto', backgroundColor: '#f59e0b', color: '#fff', fontSize: '7.5pt', padding: '1px 6px', borderRadius: '10px', fontWeight: 'bold' }}>
                      {studentObjectionsList.filter(o => o.status === 'pending').length}
                    </span>
                  )}
                </button>
              </div>
            )}

            <div className="sidebar-category">Athenaeum</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, workspace: !dropdowns.workspace})}>
              Menu Links {dropdowns.workspace ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.workspace && (
              <div className="dropdown-container">
                <button 
                  className="dropdown-item" 
                  disabled 
                  title="coming soon"
                  style={{ opacity: 0.5, cursor: 'not-allowed' }}
                >
                  <Sparkles size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Cortex
                </button>
                <button 
                  className="dropdown-item" 
                  onClick={() => {
                    const token = localStorage.getItem('bics_auth_token') || 
                                  sessionStorage.getItem('bics_auth_token') || 
                                  localStorage.getItem('token') || 
                                  sessionStorage.getItem('token') || '';
                    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
                    const baseTarget = isLocal ? 'http://localhost:5175/athenaeum/kata' : '/athenaeum/kata';
                    const fullTarget = token ? `${baseTarget}?authToken=${encodeURIComponent(token)}` : baseTarget;
                    window.location.href = fullTarget;
                  }}
                >
                  <svg 
                    viewBox="0 0 240 140" 
                    width="26" 
                    height="16" 
                    style={{ marginRight: '6px', verticalAlign: 'middle', display: 'inline-block', flexShrink: 0 }}
                  >
                    {/* Left Angle Bracket (<) */}
                    <path 
                      d="M 60 35 L 30 70 L 60 105" 
                      fill="none" 
                      stroke="#0c2340" 
                      strokeWidth="16" 
                      strokeLinecap="round" 
                      strokeLinejoin="round" 
                    />

                    {/* First Bar: Yellow / Short */}
                    <line 
                      x1="90" y1="105" x2="90" y2="70" 
                      stroke="#faba2b" 
                      strokeWidth="20" 
                      strokeLinecap="round" 
                    />

                    {/* Second Bar: Blue / Medium */}
                    <line 
                      x1="125" y1="105" x2="125" y2="48" 
                      stroke="#2c7be5" 
                      strokeWidth="20" 
                      strokeLinecap="round" 
                    />

                    {/* Third Bar: Red / Tall */}
                    <line 
                      x1="160" y1="105" x2="160" y2="25" 
                      stroke="#fa4b4b" 
                      strokeWidth="20" 
                      strokeLinecap="round" 
                    />

                    {/* Right Angle Bracket (>) */}
                    <path 
                      d="M 190 35 L 220 70 L 190 105" 
                      fill="none" 
                      stroke="#0c2340" 
                      strokeWidth="16" 
                      strokeLinecap="round" 
                      strokeLinejoin="round" 
                    />
                  </svg> Kata Contest
                </button>
                <button 
                  className="dropdown-item" 
                  disabled 
                  title="coming soon"
                  style={{ opacity: 0.5, cursor: 'not-allowed' }}
                >
                  <MessageSquare size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Forum
                </button>
              </div>
            )}

            <div className="sidebar-category">Examination</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, exam: !dropdowns.exam})}>
              Menu Links {dropdowns.exam ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.exam && (
              <div className="dropdown-container">
                <button className={`dropdown-item ${view === 'attendance' || view === 'schedule' ? 'active' : ''}`} onClick={() => { setView('attendance'); setIsMobileSidebarOpen(false); }}>
                  <QrCode size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Digital Attendance
                </button>
                <button className={`dropdown-item ${view === 'hallticket' ? 'active' : ''}`} onClick={() => { setView('hallticket'); setIsMobileSidebarOpen(false); setConsentSuccess && setConsentSuccess(''); }}>
                  <FileText size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Hall ticket
                </button>
                <button className={`dropdown-item ${view === 'counterfoil' ? 'active' : ''}`} onClick={() => { setView('counterfoil'); setIsMobileSidebarOpen(false); }}>
                  <ClipboardList size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} /> Counterfoil
                </button>
              </div>
            )}

            <div className="sidebar-category">Feedback</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, feedback: !dropdowns.feedback})}>
              Menu Links {dropdowns.feedback ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.feedback && (
              <div className="dropdown-container">
                <button className={`dropdown-item ${view === 'contact' ? 'active' : ''}`} onClick={() => { setView('contact'); setContactSuccess && setContactSuccess(''); setContactError && setContactError(''); setContactSubView && setContactSubView('form'); setIsMobileSidebarOpen(false); if (user && fetchStudentTickets) fetchStudentTickets(user.id || user._id); }}>
                  <Mail size={14} style={{ marginRight: '6px', flexShrink: 0 }} />
                  <span>Support Helpdesk</span>
                </button>
                <button className={`dropdown-item ${view === 'midsem' ? 'active' : ''}`} onClick={() => { setView('midsem'); setFeedbackType && setFeedbackType('mid'); setFeedbackSuccess && setFeedbackSuccess(''); setIsMobileSidebarOpen(false); }}>
                  <MessageSquare size={14} style={{ marginRight: '6px', flexShrink: 0 }} />
                  <span>Mid Sem Feedback {systemConfig && !systemConfig.midSemFeedbackActive && <sub style={{ fontSize: '7.5pt', color: '#e11d48', verticalAlign: 'sub', marginLeft: '4px' }}>(Closed)</sub>}</span>
                </button>
                <button className={`dropdown-item ${view === 'endsem' ? 'active' : ''}`} onClick={() => { setView('endsem'); setFeedbackType && setFeedbackType('end'); setFeedbackSuccess && setFeedbackSuccess(''); setIsMobileSidebarOpen(false); }}>
                  <MessageSquare size={14} style={{ marginRight: '6px', flexShrink: 0 }} />
                  <span>End Sem Feedback {systemConfig && !systemConfig.endSemFeedbackActive && <sub style={{ fontSize: '7.5pt', color: '#e11d48', verticalAlign: 'sub', marginLeft: '4px' }}>(Closed)</sub>}</span>
                </button>
              </div>
            )}

            <div className="sidebar-category">Academic Records</div>
            <button className="sidebar-item" onClick={() => setDropdowns({...dropdowns, academic: !dropdowns.academic})}>
              Menu Links {dropdowns.academic ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>
            {dropdowns.academic && (
              <div className="dropdown-container">
                <button 
                  className={`dropdown-item ${view === 'results' ? 'active' : ''}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => { setView('results'); setIsMobileSidebarOpen(false); }}
                >
                  <Award size={14} style={{ flexShrink: 0, color: '#3b5998' }} />
                  <span>Grades</span>
                  {systemConfig?.resultsStatus === 'published' && (
                    <span style={{ marginLeft: 'auto', fontSize: '6.5pt', padding: '1px 6px', borderRadius: '8px', backgroundColor: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>Live</span>
                  )}
                  {systemConfig?.resultsStatus === 'scheduled' && (
                    <span style={{ marginLeft: 'auto', fontSize: '6.5pt', padding: '1px 6px', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', fontWeight: 'bold' }}>Soon</span>
                  )}
                </button>
                <button 
                  className={`dropdown-item ${view === 'transcripts' ? 'active' : ''}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => { setView('transcripts'); setIsMobileSidebarOpen(false); }}
                >
                  <Scroll size={14} style={{ flexShrink: 0, color: '#3b5998' }} />
                  <span>Transcripts</span>
                  {systemConfig?.transcriptsPortalActive && (
                    <span style={{ marginLeft: 'auto', fontSize: '6.5pt', padding: '1px 6px', borderRadius: '8px', backgroundColor: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0', fontWeight: 'bold' }}>Apply</span>
                  )}
                </button>
                <button 
                  className={`dropdown-item ${view === 'backlogs' ? 'active' : ''}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => { setView('backlogs'); setIsMobileSidebarOpen(false); }}
                >
                  <RotateCcw size={14} style={{ flexShrink: 0, color: '#b45309' }} />
                  <span>Backlogs</span>
                  {systemConfig?.reEseRegistrationOpen && (
                    <span style={{ marginLeft: 'auto', fontSize: '6.5pt', padding: '1px 5px', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 'bold' }}>Open</span>
                  )}
                </button>
              </div>
            )}

            <div className="sidebar-category">Exit Program</div>
            <button className={`sidebar-item ${view === 'exit' ? 'active' : ''}`} style={{ justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('exit'); setExitSuccess && setExitSuccess(''); setIsMobileSidebarOpen(false); }}>
              <GraduationCap size={16} /> Exit Form
            </button>

            <button className={`sidebar-item ${view === 'changepassword' ? 'active' : ''}`} style={{ marginTop: '20px', borderTop: '1px solid #cbd5e1', justifyContent: 'flex-start', gap: '8px' }} onClick={() => { setView('changepassword'); setIsMobileSidebarOpen(false); setPwdError && setPwdError(''); setPwdMessage && setPwdMessage(''); setChangePasswordCodeSent && setChangePasswordCodeSent(false); setChangePasswordEmailCode && setChangePasswordEmailCode(''); generateChangePasswordCaptcha && generateChangePasswordCaptcha(); }}>
              <Key size={16} /> Change Password
            </button>
          </>
        )}

        <button className="sidebar-item" style={{ color: '#e11d48', justifyContent: 'flex-start', gap: '8px', marginTop: user?.role === 'admin' ? '20px' : '0', borderTop: user?.role === 'admin' ? '1px solid #cbd5e1' : 'none' }} onClick={() => setShowLogoutModal && setShowLogoutModal(true)}>
          <LogOut size={16} /> Sign Out
        </button>

      </nav>
    </aside>
  );
}
