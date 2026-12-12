import React, { useState, useEffect } from 'react';
import {
  Award, CheckCircle, AlertTriangle, Clock, ShieldCheck, Lock,
  RefreshCw, EyeOff, Eye, Archive, PlayCircle, PauseCircle, Send
} from 'lucide-react';
import { API_BASE } from '../../config';

function formatCountdownMs(ms) {
  if (ms <= 0) return '00d : 00h : 00m : 00s';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const p = n => String(n).padStart(2, '0');
  return `${p(d)}d : ${p(h)}h : ${p(m)}m : ${p(s)}s`;
}

export default function AdminResults({ setView }) {
  const [semesters, setSemesters] = useState([]);
  const [selectedSem, setSelectedSem] = useState('SEM-1');
  const [statusData, setStatusData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Timer form controls
  const [releaseLocalInput, setReleaseLocalInput] = useState('');
  const [countdownVisible, setCountdownVisible] = useState(true);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const loadStatus = async (semCode = selectedSem) => {
    setLoading(true);
    try {
      const semRes = await fetch(`${API_BASE}/courses/semesters`);
      const semJson = await semRes.json();
      const activeSem = semJson.activeSemesterCode || 'SEM-1';
      if (semJson.semesters) setSemesters(semJson.semesters);
      const target = semCode || activeSem;
      if (!semCode) setSelectedSem(target);

      const res = await fetch(`${API_BASE}/admin/results/status?semesterCode=${encodeURIComponent(target)}`);
      const data = await res.json();
      if (data?.success) {
        setStatusData(data);
        if (data.serverNow) setServerOffsetMs(data.serverNow - Date.now());
        if (data.batch?.resultsReleaseAt) {
          const d = new Date(data.batch.resultsReleaseAt);
          if (!isNaN(d.getTime())) {
            const p = n => String(n).padStart(2, '0');
            setReleaseLocalInput(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`);
          }
        }
        if (data.batch?.countdownVisibleToStudents !== undefined) {
          setCountdownVisible(Boolean(data.batch.countdownVisibleToStudents));
        }
      }
    } catch (e) {
      setNotice({ type: 'error', text: `Failed to fetch results governance state: ${e.message}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const runAction = async (endpoint, body = {}) => {
    setActionBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/results/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ semesterCode: selectedSem, ...body })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        const blockerText = Array.isArray(data.blockers) && data.blockers.length > 0
          ? ` — ${data.blockers.slice(0, 3).map(b => b.message).join(' | ')}`
          : '';
        throw new Error((data.error || 'Action failed') + blockerText);
      }
      setNotice({ type: 'success', text: data.message || `Action '${endpoint}' completed successfully.` });
      await loadStatus(selectedSem);
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setActionBusy(false);
    }
  };

  const audit = statusData?.audit;
  const batch = statusData?.batch;
  const isVerifiedApproved = batch && ['verified_approved', 'scheduled', 'published'].includes(batch.status) && audit?.ready;
  const scheduledMs = batch?.resultsReleaseAt ? new Date(batch.resultsReleaseAt).getTime() : 0;
  const remainingMs = scheduledMs > 0 ? Math.max(0, scheduledMs - (nowMs + serverOffsetMs)) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* HEADER */}
      <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '14pt', color: '#002147', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Award size={19} style={{ color: '#3b5998' }} />
              <span>Examination Results Verification &amp; Release Control</span>
            </h2>
            <p style={{ fontSize: '8.5pt', color: '#475569', margin: '4px 0 0 0' }}>
              Strict governance workflow: <strong>All ledgers locked &amp; verified → Admin Component Reviews resolved → Freeze Snapshot → Start Results Timer</strong>.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <select
              className="cf-input"
              style={{ width: 'auto', margin: 0, fontWeight: 'bold' }}
              value={selectedSem}
              onChange={e => { setSelectedSem(e.target.value); loadStatus(e.target.value); }}
            >
              {semesters.map(s => (
                <option key={s.semesterCode} value={s.semesterCode}>{s.title} ({s.semesterCode})</option>
              ))}
            </select>
            <button type="button" className="cf-btn-secondary" onClick={() => loadStatus(selectedSem)} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8.5pt' }}>
              <RefreshCw size={13} className={loading ? 'spin-smooth' : ''} />
              <span>Re-Run Readiness Audit</span>
            </button>
          </div>
        </div>

        {notice.text && (
          <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginTop: '12px', fontSize: '8.5pt' }}>
            {notice.text}
          </div>
        )}
      </div>

      {/* SECTION 1: READINESS GATE MATRIX */}
      <div className="cf-card" style={{ borderColor: audit?.ready ? '#86efac' : '#fcd34d' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ fontSize: '10.5pt', fontWeight: 'bold', color: '#002147', display: 'flex', alignItems: 'center', gap: '8px' }}>
            {audit?.ready ? <CheckCircle size={17} style={{ color: '#16a34a' }} /> : <AlertTriangle size={17} style={{ color: '#d97706' }} />}
            <span>Step 1: Course Verification &amp; Linking Readiness Gate</span>
          </div>
          <span style={{
            padding: '4px 12px',
            borderRadius: '14px',
            fontSize: '8pt',
            fontWeight: 'bold',
            backgroundColor: audit?.ready ? '#dcfce7' : '#fef3c7',
            color: audit?.ready ? '#166534' : '#92400e',
            border: `1px solid ${audit?.ready ? '#86efac' : '#fcd34d'}`
          }}>
            {audit?.ready ? 'ALL PREREQUISITES VERIFIED' : `BLOCKED (${audit?.blockers?.length || 0} ISSUE(S))`}
          </span>
        </div>

        {audit?.blockers?.length > 0 && (
          <div style={{ backgroundColor: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', padding: '10px 14px', marginBottom: '14px', fontSize: '8.5pt', color: '#92400e' }}>
            <strong style={{ display: 'block', marginBottom: '4px' }}>Release Timer Locked Until Resolved:</strong>
            <ul style={{ margin: 0, paddingLeft: '18px' }}>
              {audit.blockers.map((b, i) => (
                <li key={i}><strong>{b.courseCode}:</strong> {b.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="cf-table-container">
          <table className="cf-table" style={{ fontSize: '8.5pt' }}>
            <thead>
              <tr>
                <th>Course</th>
                <th>Credits</th>
                <th>Ledger Lock</th>
                <th>Online Links</th>
                <th>Pending Counterfoils</th>
                <th>&lt; 40% Reviews</th>
                <th>Missing Students</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(audit?.courseAudits || []).map(ca => (
                <tr key={ca.courseCode}>
                  <td><strong>{ca.courseCode}</strong> — {ca.courseName}</td>
                  <td>{ca.credits}</td>
                  <td>{ca.isLocked ? <span style={{ color: '#166534', fontWeight: 'bold' }}>Locked</span> : <span style={{ color: '#dc2626', fontWeight: 'bold' }}>Unlocked</span>}</td>
                  <td>{ca.linkedTestsCount} linked</td>
                  <td style={{ color: ca.pendingCounterfoils > 0 ? '#dc2626' : '#166534', fontWeight: 'bold' }}>{ca.pendingCounterfoils}</td>
                  <td style={{ color: ca.pendingComponentReviews > 0 ? '#d97706' : '#166534', fontWeight: 'bold' }}>{ca.pendingComponentReviews}</td>
                  <td style={{ color: ca.missingCandidatesCount > 0 ? '#dc2626' : '#166534', fontWeight: 'bold' }}>{ca.missingCandidatesCount}</td>
                  <td>
                    <span style={{
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '7.5pt',
                      fontWeight: 'bold',
                      backgroundColor: ca.isReady ? '#dcfce7' : '#fee2e2',
                      color: ca.isReady ? '#166534' : '#991b1b'
                    }}>
                      {ca.isReady ? 'READY' : 'BLOCKED'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
          {setView && (
            <>
              <button type="button" className="cf-btn-secondary" style={{ fontSize: '8pt' }} onClick={() => setView('admin_marks_ledger')}>
                Open Marks Ledger
              </button>
              <button type="button" className="cf-btn-secondary" style={{ fontSize: '8pt' }} onClick={() => setView('admin_counterfoil')}>
                Open Counterfoils
              </button>
              <button type="button" className="cf-btn-secondary" style={{ fontSize: '8pt' }} onClick={() => setView('admin_objections')}>
                Open Objections
              </button>
            </>
          )}
        </div>
      </div>

      {/* SECTION 2: 40% COMPONENT MINIMUM ADMIN REVIEW QUEUE (INTERNAL ONLY) */}
      {(audit?.componentReviewQueue?.length > 0) && (
        <div className="cf-card" style={{ borderColor: '#f59e0b', backgroundColor: '#fffbeb' }}>
          <div className="cf-card-title" style={{ color: '#92400e', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={16} />
            <span>Step 2: 40% Component Minimum Exception Queue (Admin Review Required — Hidden from Students)</span>
          </div>
          <p style={{ fontSize: '8.5pt', color: '#78350f', marginTop: 0 }}>
            These candidates achieved overall &ge; 60.00 / 100, but scored below 40% in one or more individual components (TA / MST / ESE). Decide whether to condone and award their grade or enforce fail:
          </p>
          <div className="cf-table-container">
            <table className="cf-table" style={{ fontSize: '8.5pt', backgroundColor: '#ffffff' }}>
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Candidate Name</th>
                  <th>Course</th>
                  <th>TA / MST / ESE</th>
                  <th>Total (/ 100)</th>
                  <th>Component Shortfalls (&lt; 40%)</th>
                  <th>Admin Decision</th>
                </tr>
              </thead>
              <tbody>
                {audit.componentReviewQueue.map(row => (
                  <tr key={`${row.courseCode}-${row.studentId}`}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{row.studentId}</td>
                    <td>{row.studentName}</td>
                    <td><strong>{row.courseCode}</strong></td>
                    <td>{row.totalTa} / {row.scaledMst} / {row.scaledEse}</td>
                    <td style={{ fontWeight: 'bold' }}>{Number(row.finalScore).toFixed(2)}</td>
                    <td style={{ color: '#b45309', fontSize: '8pt' }}>{row.componentShortfalls.join(', ')}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button
                          type="button"
                          className="cf-btn-primary"
                          disabled={actionBusy}
                          style={{ fontSize: '7.5pt', padding: '3px 8px', backgroundColor: '#16a34a', borderColor: '#16a34a' }}
                          onClick={() => runAction('resolve-component-review', { courseCode: row.courseCode, studentId: row.studentId, decision: 'condoned_pass' })}
                        >
                          Approve Pass
                        </button>
                        <button
                          type="button"
                          className="cf-btn-secondary"
                          disabled={actionBusy}
                          style={{ fontSize: '7.5pt', padding: '3px 8px', color: '#dc2626', borderColor: '#fca5a5' }}
                          onClick={() => runAction('resolve-component-review', { courseCode: row.courseCode, studentId: row.studentId, decision: 'failed_enforced' })}
                        >
                          Enforce Fail (FF)
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 3: APPROVE & FREEZE RESULT SNAPSHOT */}
      <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
        <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Lock size={16} style={{ color: '#3b5998' }} />
          <span>Step 3: Verify, Freeze Result Snapshot &amp; Unlock Timer</span>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 280px' }}>
            <label className="cf-label">Admin Approval Notes (Audit Trail)</label>
            <input
              className="cf-input"
              placeholder="e.g. All Semester I theory/lab ledgers audited and approved for declaration"
              value={approvalNotes}
              onChange={e => setApprovalNotes(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="cf-btn-primary"
            disabled={!audit?.ready || actionBusy}
            onClick={() => runAction('approve-and-snapshot', { approvalNotes })}
            style={{ opacity: (!audit?.ready || actionBusy) ? 0.55 : 1, cursor: (!audit?.ready || actionBusy) ? 'not-allowed' : 'pointer', padding: '8px 18px' }}
          >
            Approve &amp; Freeze Result Snapshot {batch?.revision ? `(Next Rev: v${batch.revision + 1})` : ''}
          </button>
        </div>

        {batch && (
          <div style={{ marginTop: '12px', padding: '10px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '8.5pt', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <span>
              Current Snapshot Status: <strong style={{ color: '#002147', textTransform: 'uppercase' }}>{batch.status}</strong> (Revision <strong>v{batch.revision || 1}</strong> • {batch.studentResults?.length || 0} candidates)
            </span>
            {batch.approvedBy && (
              <span style={{ color: '#475569' }}>
                Verified by <strong>{batch.approvedBy}</strong> {batch.approvedAt ? `at ${new Date(batch.approvedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''}
              </span>
            )}
          </div>
        )}
      </div>

      {/* SECTION 4: RESULTS RELEASE TIMER & EMERGENCY CONTROLS */}
      <div className="cf-card" style={{ borderColor: isVerifiedApproved ? '#93c5fd' : '#e2e8f0', opacity: isVerifiedApproved ? 1 : 0.75 }}>
        <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={16} style={{ color: '#2563eb' }} />
          <span>Step 4: Results Release Date &amp; Countdown Timer</span>
          {!isVerifiedApproved && (
            <span style={{ marginLeft: 'auto', fontSize: '7.5pt', color: '#dc2626', fontWeight: 'bold' }}>
              LOCKED UNTIL STEP 3 APPROVAL
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', alignItems: 'end' }}>
          <div>
            <label className="cf-label">Result Declaration Date &amp; Time (IST)</label>
            <input
              type="datetime-local"
              className="cf-input"
              disabled={!isVerifiedApproved || actionBusy}
              value={releaseLocalInput}
              onChange={e => setReleaseLocalInput(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '10px' }}>
            <input
              type="checkbox"
              id="cdVis"
              disabled={!isVerifiedApproved || actionBusy}
              checked={countdownVisible}
              onChange={e => setCountdownVisible(e.target.checked)}
            />
            <label htmlFor="cdVis" style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#334155', margin: 0 }}>
              Show Live Countdown to Students Before Release
            </label>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cf-btn-primary"
              disabled={!isVerifiedApproved || !releaseLocalInput || actionBusy}
              onClick={() => runAction('schedule-timer', {
                resultsReleaseAt: new Date(releaseLocalInput).toISOString(),
                countdownVisibleToStudents: countdownVisible
              })}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <Clock size={14} /> Start / Update Timer
            </button>
            <button
              type="button"
              className="cf-btn-primary"
              disabled={!isVerifiedApproved || actionBusy}
              onClick={() => runAction('publish-now')}
              style={{ backgroundColor: '#059669', borderColor: '#059669', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <PlayCircle size={14} /> Publish Immediately
            </button>
            <button
              type="button"
              className="cf-btn-secondary"
              disabled={!batch || actionBusy}
              onClick={() => runAction('withhold-global')}
              style={{ color: '#dc2626', borderColor: '#fca5a5', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
            >
              <PauseCircle size={14} /> Withhold All
            </button>
          </div>
        </div>

        {batch?.status === 'scheduled' && scheduledMs > 0 && (
          <div style={{ marginTop: '14px', padding: '12px 16px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '9pt', color: '#1e3a8a' }}>
              <strong>Countdown Active:</strong> Scheduled declaration on {new Date(scheduledMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: '12pt', fontWeight: 'bold', color: '#1d4ed8', backgroundColor: '#ffffff', padding: '4px 12px', borderRadius: '5px', border: '1px solid #93c5fd' }}>
              {formatCountdownMs(remainingMs)}
            </div>
          </div>
        )}

        {batch?.status === 'published' && (
          <div style={{ marginTop: '14px', padding: '12px 16px', backgroundColor: '#f0fdf4', border: '1px solid #86efac', borderRadius: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '9pt', color: '#166534' }}>
              <strong>RESULTS LIVE:</strong> Declared {batch.publishedAt ? `on ${new Date(batch.publishedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : ''} &amp; synced to <code>bics_transcripts_archive</code>.
            </div>
            <button
              type="button"
              className="cf-btn-secondary"
              disabled={actionBusy}
              onClick={() => runAction('archive-semester-transition')}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', borderColor: '#86efac', color: '#166534' }}
            >
              <Archive size={13} /> Verify Archive Seal for Sem Transition
            </button>
          </div>
        )}
      </div>

      {/* SECTION 5: CANDIDATE RESULT PREVIEW & INDIVIDUAL WITHHOLD OVERRIDES */}
      {batch?.studentResults?.length > 0 && (
        <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
          <div className="cf-card-title">
            Frozen Snapshot Preview, Internal Fail Status &amp; Individual Hold Controls ({batch.studentResults.length})
          </div>
          <div className="cf-table-container">
            <table className="cf-table" style={{ fontSize: '8.5pt' }}>
              <thead>
                <tr>
                  <th>Student ID</th>
                  <th>Candidate Name</th>
                  <th>Credits (Earned/Reg)</th>
                  <th>SGPA</th>
                  <th>CGPA</th>
                  <th>Result</th>
                  <th>Internal Fail Classification</th>
                  <th>Candidate Access</th>
                </tr>
              </thead>
              <tbody>
                {batch.studentResults.map(sr => {
                  const failTags = (sr.courses || [])
                    .filter(c => c.status === 'FAIL')
                    .map(c => `${c.courseCode}: ${c.failResolutionType}`);
                  return (
                    <tr key={sr.permanentStudentKey || sr.studentId}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{sr.studentId}</td>
                      <td>{sr.candidateName}</td>
                      <td>{sr.semesterSummary?.creditsEarned} / {sr.semesterSummary?.creditsRegistered}</td>
                      <td style={{ fontWeight: 'bold' }}>{Number(sr.semesterSummary?.sgpa || 0).toFixed(2)}</td>
                      <td style={{ fontWeight: 'bold', color: '#3b5998' }}>{Number(sr.semesterSummary?.cgpa || 0).toFixed(2)}</td>
                      <td>
                        <span style={{
                          padding: '2px 7px',
                          borderRadius: '4px',
                          fontSize: '7.5pt',
                          fontWeight: 'bold',
                          backgroundColor: sr.semesterSummary?.overallStatus === 'PASS' ? '#dcfce7' : '#fee2e2',
                          color: sr.semesterSummary?.overallStatus === 'PASS' ? '#166534' : '#991b1b'
                        }}>
                          {sr.semesterSummary?.overallStatus}
                        </span>
                      </td>
                      <td style={{ fontSize: '7.5pt', color: '#475569' }}>
                        {failTags.length > 0 ? failTags.join(' | ') : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cf-btn-secondary"
                          disabled={actionBusy}
                          style={{
                            fontSize: '7.5pt',
                            padding: '3px 8px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            color: sr.isWithheld ? '#b91c1c' : '#166534',
                            borderColor: sr.isWithheld ? '#fca5a5' : '#86efac',
                            backgroundColor: sr.isWithheld ? '#fef2f2' : '#f0fdf4'
                          }}
                          onClick={() => runAction('candidate-hold', {
                            permanentStudentKey: sr.permanentStudentKey,
                            studentId: sr.studentId,
                            isWithheld: !sr.isWithheld,
                            withholdReason: !sr.isWithheld ? 'Withheld by Examination Cell — contact office immediately.' : ''
                          })}
                        >
                          {sr.isWithheld ? <><EyeOff size={12} /> Withheld (Click to Release)</> : <><Eye size={12} /> Visible (Hold)</>}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
