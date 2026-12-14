import React, { useState, useEffect } from 'react';
import {
  RotateCcw, CheckCircle, AlertTriangle, Download, Clock, ShieldCheck, RefreshCw, BookOpen
} from 'lucide-react';
import { API_BASE, getAuthToken } from '../api/client';

function formatCountdown(ms) {
  if (ms <= 0) return 'Deadline Closed';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${d}d ${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export default function StudentBacklogsView({ user }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingAdmit, setDownloadingAdmit] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });
  const [nowMs, setNowMs] = useState(Date.now());
  const [serverOffsetMs, setServerOffsetMs] = useState(0);

  const loadEligibility = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/re-ese/eligibility`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load Backlogs & Re-ESE details.');
      setData(json);
      if (json.serverNow) setServerOffsetMs(json.serverNow - Date.now());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEligibility();
  }, [user?.id, user?.studentId]);

  useEffect(() => {
    if (!data?.reEseRegistrationDeadline) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [data?.reEseRegistrationDeadline]);

  const handleRegisterAll = async (e) => {
    e.preventDefault();
    if (!consentAccepted || submitting) return;
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/re-ese/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateDeclarationAccepted: true,
          originSemesterCode: data.originSemesterCode,
          courseCodes: (data.eligibleReEseCourses || []).map(c => c.courseCode)
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Registration failed.');
      setNotice({ type: 'success', text: `Supplementary Re-ESE registration confirmed (${json.registration?.registrationRefId}).` });
      await loadEligibility();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadAdmit = async () => {
    if (downloadingAdmit) return;
    setDownloadingAdmit(true);
    try {
      const token = getAuthToken();
      const sem = data?.registration?.originSemesterCode || data?.originSemesterCode || '';
      const res = await fetch(`${API_BASE}/re-ese/admit-card/pdf?semesterCode=${encodeURIComponent(sem)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to generate Admit Card PDF.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BICS_ReESE_Admit_${data?.candidateInfo?.studentId || 'STD'}_${sem}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message);
    } finally {
      setDownloadingAdmit(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="cf-card" style={{ padding: '28px', color: '#475569', fontSize: '9.5pt' }}>
        Loading Backlogs &amp; Supplementary Re-ESE portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <RotateCcw size={16} style={{ color: '#3b5998' }} />
          <span>Backlogs &amp; Supplementary Re-ESE</span>
        </div>
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 0 }}>
          <span>{error}</span>
          <button type="button" className="cf-btn-secondary" onClick={loadEligibility} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8.5pt' }}>
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      </div>
    );
  }

  if (!data?.reEsePortalActive) {
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <RotateCcw size={16} style={{ color: '#3b5998' }} />
          <span>Backlogs &amp; Supplementary Re-ESE</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={loadEligibility}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
        <div style={{ padding: '28px 20px', textAlign: 'center', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
          <Clock size={24} color="#3b5998" style={{ marginBottom: '8px' }} />
          <h3 style={{ margin: '0 0 6px 0', color: '#002147', fontSize: '11pt' }}>Backlogs &amp; Re-ESE Portal Not Currently Active</h3>
          <p style={{ margin: '0 auto', maxWidth: '520px', fontSize: '9pt', color: '#475569', lineHeight: '1.6' }}>
            Supplementary Re-ESE registration and backlog repeat schedules are opened after semester grades are published.
          </p>
        </div>
      </div>
    );
  }

  const eligibleCourses = data.eligibleReEseCourses || [];
  const repeatCourses = data.repeatRequiredCourses || [];
  const clearedBacklogs = data.clearedBacklogs || [];
  const reg = data.registration;
  const deadlineMs = data.reEseRegistrationDeadline ? new Date(data.reEseRegistrationDeadline).getTime() : null;
  const remainingMs = deadlineMs ? Math.max(0, deadlineMs - (nowMs + serverOffsetMs)) : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="cf-card" style={{ marginBottom: 0 }}>
        <div className="cf-card-title">
          <RotateCcw size={16} style={{ color: '#3b5998' }} />
          <span>Backlogs &amp; Supplementary Re-ESE Registration</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={loadEligibility}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {notice.text && (
          <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginBottom: '14px' }}>
            {notice.text}
          </div>
        )}

        {/* Deadline / Window Info */}
        {deadlineMs && (
          <div style={{
            padding: '10px 14px',
            marginBottom: '16px',
            borderRadius: '4px',
            backgroundColor: remainingMs > 0 ? '#f8fafc' : '#fef2f2',
            border: `1px solid ${remainingMs > 0 ? 'var(--cf-border)' : '#fecaca'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
            fontSize: '8.5pt',
            color: remainingMs > 0 ? '#1e293b' : '#991b1b'
          }}>
            <span>
              <strong style={{ color: remainingMs > 0 ? '#002147' : '#991b1b' }}>Registration Deadline:</strong>{' '}
              {new Date(deadlineMs).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
            </span>
            <span style={{ fontFamily: 'monospace', fontWeight: 'bold', color: remainingMs > 0 ? '#3b5998' : '#991b1b' }}>
              {remainingMs > 0 ? `Time Remaining: ${formatCountdown(remainingMs)}` : 'Registration Closed'}
            </span>
          </div>
        )}

        {/* REGISTERED STATE */}
        {reg && (
          <div style={{ marginBottom: '18px', border: '1px solid #bbf7d0', backgroundColor: '#f8fafc', borderRadius: '4px', padding: '16px 18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#166534', fontWeight: 'bold', fontSize: '10pt' }}>
                <CheckCircle size={17} /> Supplementary Re-ESE Registration Confirmed ({reg.registrationRefId})
              </div>
              <button
                type="button"
                className="cf-btn-primary"
                onClick={handleDownloadAdmit}
                disabled={downloadingAdmit}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.3pt', padding: '5px 12px' }}
              >
                <Download size={13} /> {downloadingAdmit ? 'Generating...' : 'Download Re-ESE Admit Card (PDF)'}
              </button>
            </div>

            <div className="cf-table-container" style={{ marginBottom: 0 }}>
              <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ color: '#002147' }}>Course Code</th>
                    <th style={{ color: '#002147' }}>Course Name</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Credits</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Status</th>
                    {reg.finalizedAt && <th style={{ textAlign: 'center', color: '#002147' }}>Revised Score / Grade</th>}
                  </tr>
                </thead>
                <tbody>
                  {(reg.courses || []).map(c => (
                    <tr key={c.courseCode}>
                      <td style={{ fontWeight: 'bold', fontFamily: 'monospace', color: '#2c4273' }}>{c.courseCode}</td>
                      <td style={{ color: '#0f172a', fontWeight: '500' }}>{c.courseName}</td>
                      <td style={{ textAlign: 'center' }}>{Number(c.credits || 4).toFixed(1)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          padding: '2px 8px', borderRadius: '4px', fontSize: '7.6pt', fontWeight: 'bold',
                          backgroundColor: c.registrationStatus === 'evaluated_pass' ? '#f0fdf4' : (c.registrationStatus === 'evaluated_fail' || c.registrationStatus === 'absent' ? '#fef2f2' : '#eff6ff'),
                          color: c.registrationStatus === 'evaluated_pass' ? '#166534' : (c.registrationStatus === 'evaluated_fail' || c.registrationStatus === 'absent' ? '#991b1b' : '#1d4ed8'),
                          border: `1px solid ${c.registrationStatus === 'evaluated_pass' ? '#bbf7d0' : (c.registrationStatus === 'evaluated_fail' || c.registrationStatus === 'absent' ? '#fecaca' : '#bfdbfe')}`
                        }}>
                          {c.registrationStatus === 'evaluated_pass' ? 'PASSED (Updated)' :
                           c.registrationStatus === 'evaluated_fail' ? 'REPEAT REQUIRED NEXT SEM' :
                           c.registrationStatus === 'absent' ? 'ABSENT' : 'REGISTERED'}
                        </span>
                      </td>
                      {reg.finalizedAt && (
                        <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#002147' }}>
                          {Number(c.revisedFinalScore || 0).toFixed(2)} ({c.revisedGrade})
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* UNREGISTERED ELIGIBLE RE-ESE COURSES (REGISTER ALL AT ONCE + ACADEMIC CONSENT) */}
        {!reg && eligibleCourses.length > 0 && (
          <form onSubmit={handleRegisterAll} style={{ marginBottom: '18px', border: '1px solid var(--cf-border)', borderRadius: '4px', padding: '16px 18px', backgroundColor: '#f8fafc' }}>
            <h3 style={{ margin: '0 0 6px 0', fontSize: '10.5pt', color: '#002147' }}>
              Eligible Courses for Supplementary Re-ESE
            </h3>
            <p style={{ margin: '0 0 12px 0', fontSize: '8.5pt', color: '#475569', lineHeight: '1.5' }}>
              The following courses qualify for the Supplementary End-Semester Examination (Re-ESE). All eligible courses must be registered together.
            </p>

            <div className="cf-table-container" style={{ marginBottom: 0 }}>
              <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ width: '50px', textAlign: 'center', color: '#002147' }}>Sr.</th>
                    <th style={{ width: '120px', color: '#002147' }}>Course Code</th>
                    <th style={{ color: '#002147' }}>Course Name</th>
                    <th style={{ width: '90px', textAlign: 'center', color: '#002147' }}>Credits</th>
                    <th style={{ width: '110px', textAlign: 'center', color: '#002147' }}>Current Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {eligibleCourses.map((c, idx) => (
                    <tr key={c.courseCode}>
                      <td style={{ textAlign: 'center', color: '#475569' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 'bold', fontFamily: 'monospace', color: '#2c4273' }}>{c.courseCode}</td>
                      <td style={{ fontWeight: '500', color: '#0f172a' }}>{c.courseName}</td>
                      <td style={{ textAlign: 'center' }}>{Number(c.credits || 4).toFixed(1)}</td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', fontWeight: 'bold', fontSize: '8pt' }}>
                          {c.currentGrade}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {data.reEseRegistrationOpen ? (
              <div style={{ marginTop: '14px', padding: '12px 14px', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '8.5pt', color: '#1e293b', cursor: 'pointer', lineHeight: '1.5' }}>
                  <input
                    type="checkbox"
                    checked={consentAccepted}
                    onChange={e => setConsentAccepted(e.target.checked)}
                    style={{ marginTop: '3px' }}
                  />
                  <span>
                    <strong style={{ color: '#002147' }}>Academic Consent Declaration:</strong> I hereby confirm my registration to appear for the Supplementary Re-ESE across all <strong>{eligibleCourses.length}</strong> eligible course(s) listed above and agree to abide by the BICS Examination Code of Conduct.
                  </span>
                </label>

                <div style={{ marginTop: '12px' }}>
                  <button
                    type="submit"
                    className="cf-btn-primary"
                    disabled={!consentAccepted || submitting}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 14px', fontSize: '8.8pt' }}
                  >
                    <ShieldCheck size={14} /> {submitting ? 'Submitting Registration...' : `Confirm & Register All (${eligibleCourses.length} Course${eligibleCourses.length > 1 ? 's' : ''})`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="cf-alert cf-alert-error" style={{ marginTop: '12px', marginBottom: 0 }}>
                Re-ESE registration submissions are currently closed by the Examination Cell.
              </div>
            )}
          </form>
        )}

        {/* COURSES REQUIRING FULL COURSE REPEAT IN NEXT SEMESTER */}
        {repeatCourses.length > 0 && (
          <div style={{ marginBottom: clearedBacklogs.length > 0 ? '16px' : 0, border: '1px solid #fde68a', borderRadius: '4px', padding: '16px 18px', backgroundColor: '#fffbeb' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#92400e', fontWeight: 'bold', fontSize: '9.8pt', marginBottom: '6px' }}>
              <AlertTriangle size={16} /> Courses Requiring Full Repeat Next Semester (Not Eligible for Re-ESE)
            </div>
            <p style={{ margin: '0 0 10px 0', fontSize: '8.4pt', color: '#78350f', lineHeight: '1.5' }}>
              The following course(s) require full re-enrollment and attendance in the next academic semester rather than Supplementary Re-ESE:
            </p>
            <div className="cf-table-container" style={{ marginBottom: 0 }}>
              <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ color: '#002147' }}>Course Code</th>
                    <th style={{ color: '#002147' }}>Course Name</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Type</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Origin Semester</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Repeat Status</th>
                  </tr>
                </thead>
                <tbody>
                  {repeatCourses.map(rc => (
                    <tr key={`${rc.originSemesterCode}-${rc.courseCode}`}>
                      <td style={{ fontWeight: 'bold', fontFamily: 'monospace', color: '#2c4273' }}>{rc.courseCode}</td>
                      <td style={{ color: '#0f172a', fontWeight: '500' }}>{rc.courseName}</td>
                      <td style={{ textAlign: 'center', textTransform: 'capitalize' }}>{rc.courseType}</td>
                      <td style={{ textAlign: 'center' }}>{rc.originSemesterCode}</td>
                      <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#92400e' }}>
                        {rc.targetSemesterCode ? `Assigned to ${rc.targetSemesterCode}` : 'Queued for Next Semester'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* NO BACKLOGS STATE */}
        {!reg && eligibleCourses.length === 0 && repeatCourses.length === 0 && (
          <div style={{ padding: '24px', textAlign: 'center', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '4px', color: '#166534' }}>
            <CheckCircle size={22} style={{ marginBottom: '6px' }} />
            <div style={{ fontWeight: 'bold', fontSize: '10pt' }}>All Clear — Zero Active Backlogs</div>
            <div style={{ fontSize: '8.5pt', marginTop: '4px' }}>
              You have no pending Supplementary Re-ESE or Course Repeat requirements in your academic record.
            </div>
          </div>
        )}

        {/* CLEARED BACKLOGS HISTORY */}
        {clearedBacklogs.length > 0 && (
          <div style={{ marginTop: '14px', padding: '14px', borderRadius: '4px', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
            <div style={{ fontWeight: 'bold', fontSize: '9pt', color: '#002147', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <BookOpen size={14} color="#3b5998" /> Cleared Backlog History
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {clearedBacklogs.map(cb => (
                <div key={`${cb.originSemesterCode}-${cb.courseCode}`} style={{ padding: '5px 12px', borderRadius: '4px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', fontSize: '8.2pt', color: '#166534' }}>
                  <strong>{cb.courseCode}</strong> ({cb.originSemesterCode}) — Cleared Grade: <strong>{cb.grade}</strong> ({Number(cb.finalScore).toFixed(2)})
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
