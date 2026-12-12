import React, { useState, useEffect } from 'react';
import {
  Award, Clock, Printer, LifeBuoy, AlertTriangle, CheckCircle, RefreshCw, ShieldCheck, Lock
} from 'lucide-react';
import { API_BASE } from '../config';
import { formatMediaUrl } from '../utils/media';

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

  const fetchMyResult = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/results/my`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load examination results.');
      setResultData(data);
      if (data.serverNow) {
        setServerOffsetMs(data.serverNow - Date.now());
      }
    } catch (e) {
      setError(e.message || 'Unable to connect to result server.');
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
        subject: `Result Discrepancy Inquiry — ${sid} (${refId})`,
        message: `Candidate ID: ${sid}\nResult Reference ID: ${refId}\n\nPlease describe the discrepancy in marks, grade, or candidate particulars below:\n`
      });
    }
  };

  if (loading && !resultData) {
    return (
      <div className="cf-card" style={{ padding: '32px', textAlign: 'center', color: '#475569' }}>
        Loading examination results portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="cf-card">
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span>{error}</span>
          <button type="button" className="cf-btn-primary" onClick={fetchMyResult} style={{ fontSize: '8.5pt' }}>
            Retry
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
      <div className="cf-card" style={{ borderColor: '#cbd5e1', backgroundColor: '#ffffff' }}>
        <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={16} style={{ color: '#3b5998' }} />
          <span>Examination Results Declaration Schedule</span>
        </div>

        <div style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '8px',
          padding: '28px 20px',
          textAlign: 'center',
          maxWidth: '680px',
          margin: '16px auto'
        }}>
          <div style={{ fontSize: '9pt', fontWeight: 'bold', color: '#3b5998', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
            {resultData.academicTerm || 'Semester I'} — Official Declaration Timer
          </div>
          <h3 style={{ fontSize: '13.5pt', color: '#002147', margin: '8px 0 6px 0' }}>
            Results Will Be Declared On {new Date(releaseMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </h3>
          <p style={{ fontSize: '9pt', color: '#475569', margin: '0 0 20px 0' }}>
            Your statement of marks will unlock automatically once the scheduled declaration countdown reaches zero.
          </p>

          {resultData.countdownVisibleToStudents !== false && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '18px' }}>
              {[
                { label: 'Days', val: cd.d },
                { label: 'Hours', val: cd.h },
                { label: 'Minutes', val: cd.m },
                { label: 'Seconds', val: cd.s }
              ].map(box => (
                <div key={box.label} style={{
                  minWidth: '72px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '10px 12px',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                }}>
                  <div style={{ fontSize: '16pt', fontWeight: 'bold', color: '#002147', fontFamily: 'monospace' }}>{box.val}</div>
                  <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase', marginTop: '2px' }}>{box.label}</div>
                </div>
              ))}
            </div>
          )}

          <button type="button" className="cf-btn-secondary" onClick={fetchMyResult} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt' }}>
            <RefreshCw size={13} /> Refresh Status
          </button>
        </div>
      </div>
    );
  }

  // 2. Withheld / Pending States
  if (resultData && !resultData.available) {
    const isWithheld = resultData.state === 'withheld_candidate' || resultData.state === 'withheld_global';
    return (
      <div className="cf-card" style={{ borderColor: '#cbd5e1', backgroundColor: '#ffffff' }}>
        <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Award size={16} style={{ color: '#3b5998' }} />
          <span>Examination Results</span>
        </div>

        <div style={{
          backgroundColor: isWithheld ? '#fef2f2' : '#f8fafc',
          border: `1px solid ${isWithheld ? '#fecaca' : '#e2e8f0'}`,
          borderRadius: '8px',
          padding: '28px 24px',
          textAlign: 'center',
          maxWidth: '640px',
          margin: '16px auto'
        }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px', color: isWithheld ? '#b91c1c' : '#3b5998' }}>
            {isWithheld ? <Lock size={28} /> : <ShieldCheck size={28} />}
          </div>
          <h3 style={{ fontSize: '12pt', color: isWithheld ? '#991b1b' : '#002147', margin: '0 0 8px 0' }}>
            {isWithheld ? 'Result Temporarily Withheld' : 'Results Under Final Administrative Verification'}
          </h3>
          <p style={{ fontSize: '9pt', color: '#475569', lineHeight: '1.6', margin: '0 0 16px 0' }}>
            {resultData.state === 'withheld_candidate'
              ? (resultData.withholdReason || 'Your result has been temporarily withheld. Please contact the Examination Cell Office or raise a support ticket immediately.')
              : resultData.state === 'withheld_global'
                ? 'Result publication has been temporarily paused by the Examination Cell. Updated release timing will be notified shortly.'
                : 'Examination results will appear here once official administrative verification is completed and the declaration schedule is announced.'}
          </p>
          {isWithheld && (
            <button type="button" className="cf-btn-primary" onClick={handleRaiseTicket} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt' }}>
              <LifeBuoy size={14} /> Contact Examination Office / Raise Ticket
            </button>
          )}
        </div>
      </div>
    );
  }

  // 3. Official Declared Result Sheet (Light & Subtle Theme)
  const candInfo = resultData?.candidateInfo || {};
  const courses = resultData?.courses || [];
  const summary = resultData?.semesterSummary || {};
  const photoSrc = candInfo.photoUrl ? formatMediaUrl(candInfo.photoUrl) : '';

  return (
    <div className="cf-card results-sheet-card" style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1' }}>
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          .app-sidebar, .app-header, .app-footer, .print-hide { display: none !important; }
          .app-content { margin: 0 !important; padding: 0 !important; border: none !important; width: 100% !important; max-width: 100% !important; }
          .results-sheet-card { border: none !important; box-shadow: none !important; }
        }
      ` }} />

      {/* Header Row */}
      <div className="cf-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Award size={17} style={{ color: '#3b5998' }} />
          <span>Provisional Statement of Marks &amp; Examination Result</span>
        </div>
        <div className="print-hide" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '7.5pt', fontFamily: 'monospace', color: '#475569', backgroundColor: '#f1f5f9', padding: '3px 8px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
            Ref: {resultData.resultRefId}
          </span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={() => window.print()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '4px 10px' }}
          >
            <Printer size={13} /> Print Result
          </button>
        </div>
      </div>

      {/* Institutional Banner */}
      <div style={{
        backgroundColor: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '6px',
        padding: '16px 20px',
        marginTop: '14px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div style={{ flex: '1 1 420px' }}>
          <div style={{ fontSize: '8pt', fontWeight: 'bold', color: '#3b5998', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '8px' }}>
            Preliminary Examinations 2026 • {summary.semester || candInfo.semester || 'Semester I'}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px 18px' }}>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Candidate Name</div>
              <div style={{ fontSize: '10pt', fontWeight: 'bold', color: '#002147' }}>{candInfo.name}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Student ID</div>
              <div style={{ fontSize: '9.5pt', fontWeight: 'bold', color: '#2c4273', fontFamily: 'monospace' }}>{candInfo.studentId}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Roll Number</div>
              <div style={{ fontSize: '9.5pt', fontWeight: '600', color: '#1e293b', fontFamily: 'monospace' }}>{candInfo.rollNo || candInfo.studentId}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Programme / Batch</div>
              <div style={{ fontSize: '9pt', fontWeight: '600', color: '#334155' }}>{candInfo.programme || 'BICS 2026 Regular'}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Semester</div>
              <div style={{ fontSize: '9pt', fontWeight: '600', color: '#334155' }}>{candInfo.semester || 'Semester I'}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Declaration Date</div>
              <div style={{ fontSize: '8.5pt', color: '#334155' }}>
                {resultData.declarationDate ? new Date(resultData.declarationDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Declared'} IST
              </div>
            </div>
          </div>
        </div>

        {photoSrc && (
          <div style={{ flexShrink: 0, textAlign: 'center' }}>
            <img
              src={photoSrc}
              alt="Candidate"
              style={{ width: '78px', height: '92px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}
            />
          </div>
        )}
      </div>

      {/* Main Results Table (Strictly 5 Clean Columns, Light & Subtle Palette) */}
      <div className="cf-table-container" style={{ marginTop: '18px', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' }}>
        <table className="cf-table" style={{ margin: 0, fontSize: '9pt' }}>
          <thead>
            <tr style={{ backgroundColor: '#eff6ff', borderBottom: '1px solid #cbd5e1' }}>
              <th style={{ width: '70px', textAlign: 'center', color: '#002147' }}>Sr. No.</th>
              <th style={{ width: '130px', color: '#002147' }}>Course Code</th>
              <th style={{ color: '#002147' }}>Course Name</th>
              <th style={{ width: '170px', textAlign: 'center', color: '#002147' }}>Total Marks (Out of 100)</th>
              <th style={{ width: '100px', textAlign: 'center', color: '#002147' }}>Grade</th>
            </tr>
          </thead>
          <tbody>
            {courses.map((c, idx) => {
              const isFail = c.grade === 'FF';
              return (
                <tr key={c.courseCode} style={{ backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc' }}>
                  <td style={{ textAlign: 'center', color: '#475569', fontWeight: '600' }}>{c.srNo || (idx + 1)}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 'bold', color: '#2c4273' }}>{c.courseCode}</td>
                  <td style={{ color: '#0f172a', fontWeight: '500' }}>{c.courseName}</td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#002147' }}>
                    {Number(c.totalMarks || 0).toFixed(2)} / 100
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-block',
                      minWidth: '38px',
                      padding: '2px 10px',
                      borderRadius: '4px',
                      fontSize: '8.5pt',
                      fontWeight: 'bold',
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

      {/* SGPA & CGPA Summary Table Directly Below Main Table */}
      <div className="cf-table-container" style={{ marginTop: '16px', border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' }}>
        <table className="cf-table" style={{ margin: 0, fontSize: '9pt' }}>
          <thead>
            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
              <th style={{ color: '#002147' }}>Semester</th>
              <th style={{ textAlign: 'center', color: '#002147' }}>Credits Registered</th>
              <th style={{ textAlign: 'center', color: '#002147' }}>Credits Earned</th>
              <th style={{ textAlign: 'center', color: '#002147' }}>SGPA</th>
              <th style={{ textAlign: 'center', color: '#002147' }}>CGPA</th>
              <th style={{ textAlign: 'center', color: '#002147' }}>Result Status</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ backgroundColor: '#ffffff' }}>
              <td style={{ fontWeight: '600', color: '#002147' }}>{summary.semester || candInfo.semester || 'Semester I'}</td>
              <td style={{ textAlign: 'center', color: '#334155' }}>{Number(summary.creditsRegistered || 0).toFixed(1)}</td>
              <td style={{ textAlign: 'center', color: '#334155' }}>{Number(summary.creditsEarned || 0).toFixed(1)}</td>
              <td style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '10pt', color: '#3b5998' }}>
                {Number(summary.sgpa || 0).toFixed(2)}
              </td>
              <td style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '10pt', color: '#002147' }}>
                {Number(summary.cgpa || 0).toFixed(2)}
              </td>
              <td style={{ textAlign: 'center' }}>
                <span style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 12px',
                  borderRadius: '4px',
                  fontSize: '8.5pt',
                  fontWeight: 'bold',
                  backgroundColor: summary.overallStatus === 'PASS' ? '#f0fdf4' : '#fef2f2',
                  color: summary.overallStatus === 'PASS' ? '#166534' : '#991b1b',
                  border: `1px solid ${summary.overallStatus === 'PASS' ? '#bbf7d0' : '#fecaca'}`
                }}>
                  {summary.overallStatus === 'PASS' ? <CheckCircle size={13} /> : <AlertTriangle size={13} />}
                  <span>{summary.overallStatus || 'PASS'}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Computer-Generated Disclaimer & Ticket CTA Directly Below SGPA / CGPA Table */}
      <div style={{
        marginTop: '16px',
        padding: '14px 18px',
        backgroundColor: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '6px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '12px'
      }}>
        <div style={{ fontSize: '8.5pt', color: '#475569', lineHeight: '1.5', flex: '1 1 380px' }}>
          <strong style={{ color: '#002147' }}>Disclaimer:</strong> {resultData.disclaimer || 'This is a computer-generated result and does not require a physical signature. For any discrepancies, please contact the Examination Office or raise a ticket immediately.'}
          {resultData.verificationHash && (
            <div style={{ fontSize: '7.5pt', color: '#64748b', fontFamily: 'monospace', marginTop: '4px' }}>
              Verification Seal: {resultData.resultRefId} • Checksum: {resultData.verificationHash}
            </div>
          )}
        </div>
        <button
          type="button"
          className="cf-btn-primary print-hide"
          onClick={handleRaiseTicket}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt', flexShrink: 0 }}
        >
          <LifeBuoy size={14} /> Raise a Ticket Immediately
        </button>
      </div>
    </div>
  );
}
