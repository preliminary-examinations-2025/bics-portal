import React, { useState, useEffect } from 'react';
import {
  Award, Clock, Printer, LifeBuoy, AlertTriangle, CheckCircle, RefreshCw, ShieldCheck, Lock, User
} from 'lucide-react';
import { API_BASE } from '../config';
import { resolveMediaOrBackendUrl } from '../utils/media';

function formatCountdown(ms) {
  if (ms <= 0) return { d: '00', h: '00', m: '00', s: '00' };
  const totalSec = Math.floor(ms / 1000);
  const d = String(Math.floor(totalSec / 86400)).padStart(2, '0');
  const h = String(Math.floor((totalSec % 86400) / 3600)).padStart(2, '0');
  const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return { d, h, m, s };
}

export default function StudentResultsView({
  studentProfile,
  user,
  onRaiseDiscrepancyTicket
}) {
  const [resultData, setResultData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [photoFailed, setPhotoFailed] = useState(false);

  const fetchMyResult = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/results/my`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load grades record.');
      setResultData(data);
      setPhotoFailed(false);
      if (data.serverNow) {
        setServerOffsetMs(data.serverNow - Date.now());
      }
    } catch (e) {
      setError(e.message || 'Unable to connect to examination server.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyResult();
  }, [user?.id, studentProfile?._id]);

  // Authoritative server-aligned 1s ticker when countdown is running; auto-unlocks smoothly on reaching zero
  useEffect(() => {
    if (resultData?.state !== 'countdown' || !resultData?.resultsReleaseAt) return;
    const releaseMs = new Date(resultData.resultsReleaseAt).getTime();
    const timer = setInterval(() => {
      const currentServerNow = Date.now() + serverOffsetMs;
      setNowMs(Date.now());
      if (currentServerNow >= releaseMs) {
        clearInterval(timer);
        fetchMyResult();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [resultData?.state, resultData?.resultsReleaseAt, serverOffsetMs]);

  const handleRaiseTicket = () => {
    const sid = resultData?.candidateInfo?.studentId || studentProfile?.studentId || user?.studentId || '';
    const refId = resultData?.resultRefId || 'PENDING';
    if (typeof onRaiseDiscrepancyTicket === 'function') {
      onRaiseDiscrepancyTicket({
        category: 'Result / Grade Discrepancy',
        subject: `Grade Discrepancy Inquiry — ${sid} (${refId})`,
        message: `Candidate ID: ${sid}\nGrade Statement Ref ID: ${refId}\n\nPlease describe the discrepancy in marks, grade, or candidate particulars below:\n`
      });
    }
  };

  if (loading && !resultData) {
    return (
      <div className="cf-card" style={{ padding: '28px', color: '#475569', fontSize: '9.5pt' }}>
        Loading examination grades portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <Award size={16} style={{ color: '#3b5998' }} />
          <span>Grades</span>
        </div>
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: 0 }}>
          <span>{error}</span>
          <button type="button" className="cf-btn-secondary" onClick={fetchMyResult} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8.5pt' }}>
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      </div>
    );
  }

  // 1. Pre-Release Countdown State
  if (resultData && !resultData.available && resultData.state === 'countdown') {
    const releaseMs = new Date(resultData.resultsReleaseAt).getTime();
    const remainingMs = Math.max(0, releaseMs - (nowMs + serverOffsetMs));
    const cd = formatCountdown(remainingMs);
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <Clock size={16} style={{ color: '#3b5998' }} />
          <span>Grades Declaration Schedule</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={fetchMyResult}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} /> Refresh Status
          </button>
        </div>

        <div className="grade-statement-sheet" style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '4px',
          padding: '28px 22px',
          textAlign: 'center',
          maxWidth: '660px',
          margin: '12px auto'
        }}>
          <div className="gs-heading" style={{ fontSize: '8.5pt', fontWeight: '700', color: '#3b5998', textTransform: 'uppercase', letterSpacing: '0.7px' }}>
            {resultData.academicTerm || 'Semester I'} — Official Declaration Timer
          </div>
          <h3 style={{ fontSize: '13pt', color: '#002147', margin: '8px 0 6px 0' }}>
            Grades Will Be Declared On {new Date(releaseMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </h3>
          <p style={{ fontSize: '9pt', color: '#475569', margin: '0 0 20px 0' }}>
            Your statement of grades will unlock automatically once the scheduled declaration countdown reaches zero.
          </p>

          {resultData.countdownVisibleToStudents !== false && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '6px' }}>
              {[
                { label: 'Days', val: cd.d },
                { label: 'Hours', val: cd.h },
                { label: 'Minutes', val: cd.m },
                { label: 'Seconds', val: cd.s }
              ].map(box => (
                <div key={box.label} style={{
                  minWidth: '74px',
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--cf-border)',
                  borderRadius: '4px',
                  padding: '10px 12px'
                }}>
                  <div className="gs-mono gs-nums" style={{ fontSize: '16pt', fontWeight: 'bold', color: '#002147' }}>{box.val}</div>
                  <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase', marginTop: '2px' }}>{box.label}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. Withheld / Pending States
  if (resultData && !resultData.available) {
    const isWithheld = resultData.state === 'withheld_candidate' || resultData.state === 'withheld_global';
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <Award size={16} style={{ color: '#3b5998' }} />
          <span>Grades</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={fetchMyResult}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        <div className="grade-statement-sheet" style={{
          backgroundColor: isWithheld ? '#fef2f2' : '#f8fafc',
          border: `1px solid ${isWithheld ? '#fecaca' : '#e2e8f0'}`,
          borderRadius: '4px',
          padding: '28px 24px',
          textAlign: 'center',
          maxWidth: '640px',
          margin: '12px auto'
        }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px', color: isWithheld ? '#991b1b' : '#3b5998' }}>
            {isWithheld ? <Lock size={26} /> : <ShieldCheck size={26} />}
          </div>
          <h3 style={{ fontSize: '11.5pt', color: isWithheld ? '#991b1b' : '#002147', margin: '0 0 8px 0' }}>
            {isWithheld ? 'Grade Statement Temporarily Withheld' : 'Grades Under Final Administrative Verification'}
          </h3>
          <p style={{ fontSize: '9pt', color: '#475569', lineHeight: '1.6', margin: '0 0 16px 0' }}>
            {resultData.state === 'withheld_candidate'
              ? (resultData.withholdReason || 'Your statement of grades has been temporarily withheld. Please contact the Examination Cell Office or raise a support ticket immediately.')
              : resultData.state === 'withheld_global'
                ? 'Grade publication has been temporarily paused by the Examination Cell. Updated release timing will be notified shortly.'
                : 'Your semester grades will appear here once official administrative verification is completed and the declaration schedule is announced.'}
          </p>
          {isWithheld && (
            <button type="button" className="cf-btn-primary" onClick={handleRaiseTicket} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt', padding: '6px 14px' }}>
              <LifeBuoy size={14} /> Contact Examination Office / Raise Ticket
            </button>
          )}
        </div>
      </div>
    );
  }

  // 3. Official Declared Grade Sheet (Outer .cf-card untouched; narrower & lengthier portrait sheet inside)
  const candInfo = resultData?.candidateInfo || {};
  const courses = resultData?.courses || [];
  const summary = resultData?.semesterSummary || {};
  const rawPhotoUrl = candInfo.photoUrl || studentProfile?.registrationData?.photoUrl || '';
  const resolvedPhotoSrc = rawPhotoUrl ? resolveMediaOrBackendUrl(rawPhotoUrl, API_BASE) : '';
  const semesterLabel = summary.semester || candInfo.semester || 'Semester I';

  return (
    <div className="cf-card results-sheet-card" style={{ backgroundColor: '#ffffff' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page { size: A4 portrait; margin: 12mm; }
          .app-sidebar, .app-header, .app-footer, .print-hide, .results-outer-title { display: none !important; }
          .app-content { margin: 0 !important; padding: 0 !important; border: none !important; width: 100% !important; max-width: 100% !important; background: #ffffff !important; }
          .results-sheet-card { border: none !important; padding: 0 !important; margin: 0 !important; box-shadow: none !important; }
          .grade-statement-sheet { max-width: 100% !important; width: 100% !important; margin: 0 !important; box-shadow: none !important; border-color: #cbd5e1 !important; }
        }
      ` }} />

      {/* Outer Main Box Header — Untouched Left-Aligned .cf-card-title */}
      <div className="cf-card-title results-outer-title">
        <Award size={16} style={{ color: '#3b5998' }} />
        <span>Provisional Statement of Grades</span>
        <div className="print-hide" style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{
            fontSize: '7.5pt',
            fontFamily: 'monospace',
            color: '#475569',
            backgroundColor: '#ffffff',
            padding: '2px 8px',
            borderRadius: '4px',
            border: '1px solid #cbd5e1',
            fontWeight: 'normal'
          }}>
            Ref: {resultData.resultRefId}
          </span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={() => window.print()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <Printer size={12} /> Print Statement
          </button>
        </div>
      </div>

      {/* Centered Narrower & Lengthier Portrait Statement Sheet */}
      <div
        className="grade-statement-sheet"
        style={{
          maxWidth: '680px',
          width: '100%',
          margin: '10px auto 14px auto',
          padding: '32px 34px',
          backgroundColor: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '4px',
          boxShadow: '0 1px 4px rgba(15, 23, 42, 0.04)',
          display: 'flex',
          flexDirection: 'column',
          gap: '22px'
        }}
      >
        {/* BLOCK 1: BICS LOGO & INSTITUTIONAL HEADINGS */}
        <div>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '14px',
            flexWrap: 'wrap',
            paddingBottom: '16px',
            borderBottom: '1.5px solid #cbd5e1'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
              <img
                src="/bics_logo.png"
                alt="BICS Logo"
                style={{ width: '54px', height: '54px', objectFit: 'contain', flexShrink: 0 }}
                onError={(e) => { e.currentTarget.style.display = 'none'; }}
              />
              <div>
                <div className="gs-heading" style={{ fontSize: '15pt', fontWeight: '700', color: '#002147', lineHeight: 1.15, letterSpacing: '-0.2px' }}>
                  BICS
                </div>
                <div className="gs-heading" style={{ fontSize: '9.8pt', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                  Basic Introductory Computer Science Course
                </div>
                <div style={{ fontSize: '8pt', fontWeight: '500', color: '#64748b', marginTop: '2px' }}>
                  Department of Examination • Kalyan
                </div>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div className="gs-heading" style={{ fontSize: '7.6pt', fontWeight: '700', color: '#3b5998', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                Preliminary Examinations 2026
              </div>
              <div className="gs-mono" style={{ fontSize: '7.5pt', color: '#475569', marginTop: '4px' }}>
                {resultData.resultRefId}
              </div>
            </div>
          </div>

          <div style={{
            marginTop: '14px',
            backgroundColor: '#f0f4fa',
            border: '1px solid #b9c9fe',
            borderRadius: '4px',
            padding: '9px 14px',
            textAlign: 'center'
          }}>
            <div className="gs-heading" style={{ fontSize: '9.2pt', fontWeight: '700', color: '#002147', letterSpacing: '0.7px', textTransform: 'uppercase' }}>
              Provisional Statement of Grades — {semesterLabel}
            </div>
          </div>
        </div>

        {/* BLOCK 2: CANDIDATE INFORMATION (2-COLUMN STRUCTURED LAYOUT + PHOTO SLOT) */}
        <div>
          <div className="gs-heading" style={{
            fontSize: '8pt',
            fontWeight: '700',
            color: '#3b5998',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            marginBottom: '8px',
            paddingLeft: '8px',
            borderLeft: '3px solid #3b5998'
          }}>
            1. Candidate Particulars
          </div>

          <div style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: '4px',
            padding: '16px 18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '18px'
          }}>
            <div style={{ flex: '1 1 360px', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(140px, 1fr))', gap: '12px 22px' }}>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Candidate Name</div>
                <div className="gs-heading" style={{ fontSize: '10pt', fontWeight: '700', color: '#002147', marginTop: '2px' }}>{candInfo.name}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Student ID</div>
                <div className="gs-mono" style={{ fontSize: '9.5pt', fontWeight: '700', color: '#2c4273', marginTop: '2px' }}>{candInfo.studentId}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Roll Number</div>
                <div className="gs-mono" style={{ fontSize: '9.2pt', fontWeight: '600', color: '#1e293b', marginTop: '2px' }}>{candInfo.rollNo || candInfo.studentId}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Semester / Term</div>
                <div style={{ fontSize: '9pt', fontWeight: '600', color: '#1e293b', marginTop: '2px' }}>{semesterLabel}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Programme / Cohort</div>
                <div style={{ fontSize: '9pt', fontWeight: '600', color: '#334155', marginTop: '2px' }}>{candInfo.programme || 'BICS 2026 Regular'}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.2pt', color: '#64748b', textTransform: 'uppercase', fontWeight: '600', letterSpacing: '0.4px' }}>Declaration Date</div>
                <div style={{ fontSize: '8.5pt', color: '#334155', marginTop: '2px' }}>
                  {resultData.declarationDate ? new Date(resultData.declarationDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Declared'} IST
                </div>
              </div>
            </div>

            <div style={{ flexShrink: 0, textAlign: 'center' }}>
              {resolvedPhotoSrc && !photoFailed ? (
                <img
                  src={resolvedPhotoSrc}
                  alt="Candidate Photograph"
                  onError={() => setPhotoFailed(true)}
                  style={{ width: '78px', height: '94px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', display: 'block' }}
                />
              ) : (
                <div
                  style={{
                    width: '78px',
                    height: '94px',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '4px',
                    color: '#94a3b8'
                  }}
                >
                  <User size={24} />
                  <span style={{ fontSize: '6.8pt', textTransform: 'uppercase', letterSpacing: '0.4px', fontWeight: '600' }}>Photo</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* BLOCK 3: COURSE-WISE GRADES TABLE (STRICTLY NO /100 ANYWHERE) */}
        <div>
          <div className="gs-heading" style={{
            fontSize: '8pt',
            fontWeight: '700',
            color: '#3b5998',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            marginBottom: '8px',
            paddingLeft: '8px',
            borderLeft: '3px solid #3b5998'
          }}>
            2. Course-Wise Performance
          </div>

          <div className="cf-table-container" style={{ marginBottom: 0 }}>
            <table className="cf-table" style={{ margin: 0, fontSize: '8.8pt' }}>
              <thead>
                <tr>
                  <th style={{ width: '56px', textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Sr. No.</th>
                  <th style={{ width: '108px', color: '#002147', padding: '10px 10px' }}>Course Code</th>
                  <th style={{ color: '#002147', padding: '10px 10px' }}>Course Name</th>
                  <th style={{ width: '108px', textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Total Marks</th>
                  <th style={{ width: '80px', textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Grade</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c, idx) => {
                  const isFail = c.grade === 'FF';
                  return (
                    <tr key={c.courseCode} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafd' }}>
                      <td className="gs-nums" style={{ textAlign: 'center', color: '#475569', fontWeight: '600', padding: '10px 8px' }}>
                        {c.srNo || (idx + 1)}
                      </td>
                      <td className="gs-mono" style={{ fontWeight: '700', color: '#2c4273', padding: '10px 10px' }}>
                        {c.courseCode}
                      </td>
                      <td style={{ color: '#0f172a', fontWeight: '500', padding: '10px 10px' }}>
                        {c.courseName}
                      </td>
                      <td className="gs-heading gs-nums" style={{ textAlign: 'center', fontWeight: '700', color: '#002147', padding: '10px 8px' }}>
                        {Number(c.totalMarks || 0).toFixed(2)}
                      </td>
                      <td style={{ textAlign: 'center', padding: '10px 8px' }}>
                        <span className="gs-heading" style={{
                          display: 'inline-block',
                          minWidth: '36px',
                          padding: '2px 9px',
                          borderRadius: '4px',
                          fontSize: '8.3pt',
                          fontWeight: '700',
                          backgroundColor: isFail ? '#fef2f2' : '#f0fdf4',
                          color: isFail ? '#991b1b' : '#166534',
                          border: `1px solid ${isFail ? '#fecaca' : '#bbf7d0'}`
                        }}>
                          {c.grade}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* BLOCK 4: ACADEMIC STANDING (SGPA & CGPA) */}
        <div>
          <div className="gs-heading" style={{
            fontSize: '8pt',
            fontWeight: '700',
            color: '#3b5998',
            textTransform: 'uppercase',
            letterSpacing: '0.6px',
            marginBottom: '8px',
            paddingLeft: '8px',
            borderLeft: '3px solid #3b5998'
          }}>
            3. Semester &amp; Cumulative Academic Standing
          </div>

          <div className="cf-table-container" style={{ marginBottom: 0 }}>
            <table className="cf-table" style={{ margin: 0, fontSize: '8.8pt' }}>
              <thead>
                <tr>
                  <th style={{ color: '#002147', padding: '10px 10px' }}>Semester</th>
                  <th style={{ textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Credits Reg.</th>
                  <th style={{ textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Credits Earned</th>
                  <th style={{ textAlign: 'center', color: '#002147', padding: '10px 8px' }}>SGPA</th>
                  <th style={{ textAlign: 'center', color: '#002147', padding: '10px 8px' }}>CGPA</th>
                  <th style={{ textAlign: 'center', color: '#002147', padding: '10px 8px' }}>Result Status</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ backgroundColor: '#ffffff' }}>
                  <td style={{ fontWeight: '600', color: '#002147', padding: '11px 10px' }}>{semesterLabel}</td>
                  <td className="gs-nums" style={{ textAlign: 'center', color: '#334155', padding: '11px 8px' }}>
                    {Number(summary.creditsRegistered || 0).toFixed(1)}
                  </td>
                  <td className="gs-nums" style={{ textAlign: 'center', color: '#334155', padding: '11px 8px' }}>
                    {Number(summary.creditsEarned || 0).toFixed(1)}
                  </td>
                  <td className="gs-kpi gs-nums" style={{ textAlign: 'center', fontWeight: '700', fontSize: '10.2pt', color: '#3b5998', padding: '11px 8px' }}>
                    {Number(summary.sgpa || 0).toFixed(2)}
                  </td>
                  <td className="gs-kpi gs-nums" style={{ textAlign: 'center', fontWeight: '700', fontSize: '10.2pt', color: '#002147', padding: '11px 8px' }}>
                    {Number(summary.cgpa || 0).toFixed(2)}
                  </td>
                  <td style={{ textAlign: 'center', padding: '11px 8px' }}>
                    <span className="gs-heading" style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 10px',
                      borderRadius: '4px',
                      fontSize: '8.2pt',
                      fontWeight: '700',
                      backgroundColor: summary.overallStatus === 'PASS' ? '#f0fdf4' : '#fef2f2',
                      color: summary.overallStatus === 'PASS' ? '#166534' : '#991b1b',
                      border: `1px solid ${summary.overallStatus === 'PASS' ? '#bbf7d0' : '#fecaca'}`
                    }}>
                      {summary.overallStatus === 'PASS' ? <CheckCircle size={12} /> : <AlertTriangle size={12} />}
                      <span>{summary.overallStatus || 'PASS'}</span>
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* BLOCK 5: COMPUTER-GENERATED NOTICE & TICKET CTA */}
        <div style={{
          padding: '16px 18px',
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderTop: '2px solid #cbd5e1',
          borderRadius: '4px',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div style={{ fontSize: '8.3pt', color: '#475569', lineHeight: '1.6' }}>
            <strong style={{ color: '#002147' }}>Important Notice:</strong>{' '}
            {resultData.disclaimer || 'This is a computer-generated statement of grades and does not require a physical signature. For any discrepancies, please contact the Examination Office or raise a ticket immediately.'}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', paddingTop: '8px', borderTop: '1px solid #e2e8f0' }}>
            {resultData.verificationHash ? (
              <div className="gs-mono" style={{ fontSize: '7.4pt', color: '#64748b' }}>
                Seal: {resultData.resultRefId} • Checksum: {resultData.verificationHash}
              </div>
            ) : (
              <div className="gs-mono" style={{ fontSize: '7.4pt', color: '#64748b' }}>
                Ref: {resultData.resultRefId}
              </div>
            )}

            <button
              type="button"
              className="cf-btn-primary print-hide"
              onClick={handleRaiseTicket}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.3pt', padding: '5px 14px' }}
            >
              <LifeBuoy size={13} /> Raise a Ticket Immediately
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
