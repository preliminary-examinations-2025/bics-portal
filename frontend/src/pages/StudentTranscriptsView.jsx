import React, { useState, useEffect } from 'react';
import {
  Scroll, Download, Printer, ShieldCheck, AlertTriangle, Lock, RefreshCw, LifeBuoy
} from 'lucide-react';
import { API_BASE, getAuthToken } from '../api/client';
import { formatMediaUrl } from '../utils/media';

export default function StudentTranscriptsView({
  studentProfile,
  user,
  onRaiseDiscrepancyTicket
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSemCode, setSelectedSemCode] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const loadTranscript = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/transcripts/my`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load transcript portal.');
      setData(json);
      if (json.available && Array.isArray(json.semesters) && json.semesters.length > 0) {
        const latest = json.semesters[json.semesters.length - 1];
        setSelectedSemCode(prev =>
          json.semesters.some(s => s.semesterCode === prev) ? prev : latest.semesterCode
        );
      }
    } catch (e) {
      setError(e.message || 'Network error while fetching transcript.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTranscript();
  }, [user?.id, user?.studentId]);

  const handleDownloadPdf = async () => {
    if (!selectedSemCode || downloadingPdf) return;
    setDownloadingPdf(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/transcripts/my/pdf?semesterCode=${encodeURIComponent(selectedSemCode)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Unable to generate PDF transcript.');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BICS_Transcript_${data?.candidateInfo?.studentId || 'STD'}_${selectedSemCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message || 'Failed to download Transcript PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleRaiseTicket = () => {
    const sid = data?.candidateInfo?.studentId || studentProfile?.studentId || user?.studentId || '';
    const refId = data?.transcriptRefId || 'PENDING';
    if (typeof onRaiseDiscrepancyTicket === 'function') {
      onRaiseDiscrepancyTicket({
        category: 'Result / Grade Discrepancy',
        subject: `Transcript Discrepancy Inquiry — ${sid} (${refId})`,
        message: `Candidate ID: ${sid}\nTranscript Reference ID: ${refId}\nSemester: ${selectedSemCode}\n\nPlease describe any discrepancy in particulars, marks, or grades below:\n`
      });
    }
  };

  if (loading && !data) {
    return (
      <div className="cf-card" style={{ padding: '32px', textAlign: 'center', color: '#475569' }}>
        Loading official transcripts portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="cf-card">
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>{error}</span>
          <button type="button" className="cf-btn-secondary" onClick={loadTranscript}>Retry</button>
        </div>
      </div>
    );
  }

  if (!data?.available) {
    const isWithheld = data?.state === 'withheld';
    return (
      <div className="cf-card" style={{ border: '1px solid #cbd5e1', backgroundColor: '#ffffff' }}>
        <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Scroll size={16} color={isWithheld ? '#dc2626' : '#3b5998'} />
          <span>Semester Grade Transcripts</span>
        </div>
        <div style={{
          padding: '28px 20px',
          textAlign: 'center',
          backgroundColor: isWithheld ? '#fef2f2' : '#f8fafc',
          border: `1px solid ${isWithheld ? '#fecaca' : '#e2e8f0'}`,
          borderRadius: '6px'
        }}>
          <div style={{ display: 'inline-flex', padding: '12px', borderRadius: '50%', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', marginBottom: '12px' }}>
            {isWithheld ? <Lock size={24} color="#dc2626" /> : <Scroll size={24} color="#3b5998" />}
          </div>
          <h3 style={{ margin: '0 0 8px 0', color: isWithheld ? '#991b1b' : '#002147', fontSize: '11.5pt' }}>
            {isWithheld ? 'Transcript Withheld' : 'Transcripts Not Yet Released'}
          </h3>
          <p style={{ margin: '0 auto 16px auto', maxWidth: '540px', color: '#475569', fontSize: '9pt', lineHeight: '1.6' }}>
            {data?.withholdReason || data?.message || 'Semester transcripts are released only after post-result checks and Re-ESE resolution are completed by the Administration.'}
          </p>
          <div style={{ display: 'inline-flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="cf-btn-secondary" onClick={loadTranscript} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <RefreshCw size={13} /> Refresh Status
            </button>
            {isWithheld && (
              <button type="button" className="cf-btn-primary" onClick={handleRaiseTicket} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <LifeBuoy size={13} /> Raise a Ticket
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const semesters = Array.isArray(data.semesters) ? data.semesters : [];
  const activeSem = semesters.find(s => s.semesterCode === selectedSemCode) || semesters[semesters.length - 1] || {};
  const candInfo = data.candidateInfo || {};
  const courses = Array.isArray(activeSem.courses) ? activeSem.courses : [];
  const summary = activeSem.summary || {};
  const verifyUrl = `${window.location.origin}/main/verify-transcript/${encodeURIComponent(data.transcriptRefId)}?sem=${encodeURIComponent(activeSem.semesterCode || '')}&rev=${data.transcriptRevision || 1}`;
  const qrImgSrc = `https://api.qrserver.com/v1/create-qr-code/?size=96x96&data=${encodeURIComponent(verifyUrl)}`;

  return (
    <div style={{ maxWidth: '940px', margin: '0 auto' }}>
      {/* Semester Switcher & Download Action Bar */}
      <div className="cf-card print-hide" style={{ padding: '12px 18px', marginBottom: '14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>Select Semester Transcript:</span>
          <select
            className="cf-input"
            value={activeSem.semesterCode || ''}
            onChange={e => setSelectedSemCode(e.target.value)}
            style={{ width: 'auto', minWidth: '180px', padding: '5px 10px', fontSize: '8.5pt' }}
          >
            {semesters.map(s => (
              <option key={s.semesterCode} value={s.semesterCode}>
                {s.academicTerm || s.semesterCode} ({s.semesterCode})
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="cf-btn-primary"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt' }}
          >
            <Download size={13} /> {downloadingPdf ? 'Generating PDF...' : 'Download Transcript PDF'}
          </button>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={() => window.print()}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt' }}
          >
            <Printer size={13} /> Print
          </button>
        </div>
      </div>

      {/* SINGLE-PAGE SEMESTER TRANSCRIPT SHEET */}
      <div className="cf-card" style={{
        backgroundColor: '#ffffff',
        border: '1px solid #cbd5e1',
        padding: '26px 28px',
        position: 'relative',
        overflow: 'hidden'
      }}>
        {/* Top Header: BICS Logo + BICS + Full Form */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '16px',
          borderBottom: '2px solid #002147',
          paddingBottom: '14px',
          flexWrap: 'wrap'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <img src="/bics_logo.png" alt="BICS Logo" style={{ width: '54px', height: '54px', objectFit: 'contain' }} />
            <div>
              <div style={{ fontSize: '16pt', fontWeight: 'bold', color: '#002147', lineHeight: 1.1 }}>
                BICS
              </div>
              <div style={{ fontSize: '10pt', fontWeight: '700', color: '#1e293b', marginTop: '2px' }}>
                Basic Introductory Computer Science Course
              </div>
              <div style={{ fontSize: '8pt', color: '#64748b', marginTop: '2px' }}>
                Department of Examination • Preliminary Examinations 2026
              </div>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{
              display: 'inline-block',
              padding: '4px 12px',
              borderRadius: '4px',
              backgroundColor: data.issueMode === 'official' ? '#002147' : '#eff6ff',
              color: data.issueMode === 'official' ? '#ffffff' : '#1d4ed8',
              border: `1px solid ${data.issueMode === 'official' ? '#002147' : '#bfdbfe'}`,
              fontSize: '8pt',
              fontWeight: 'bold',
              letterSpacing: '0.4px'
            }}>
              {data.issueMode === 'official' ? 'OFFICIAL SEMESTER TRANSCRIPT' : 'PROVISIONAL SEMESTER TRANSCRIPT'}
            </span>
            <div style={{ fontSize: '7.8pt', color: '#475569', fontFamily: 'monospace', marginTop: '6px' }}>
              {data.transcriptRefId} • REV-{data.transcriptRevision || 1}
            </div>
          </div>
        </div>

        {/* Candidate Information Section */}
        <div style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: '6px',
          padding: '14px 18px',
          marginTop: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          flexWrap: 'wrap'
        }}>
          <div style={{ flex: '1 1 420px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '10px 18px' }}>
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
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Programme</div>
              <div style={{ fontSize: '9pt', fontWeight: '600', color: '#1e293b' }}>{candInfo.programme || 'BICS 2026 Regular'}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Semester / Term</div>
              <div style={{ fontSize: '9pt', fontWeight: '600', color: '#1e293b' }}>{activeSem.academicTerm || activeSem.semesterCode}</div>
            </div>
            <div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Date of Issue</div>
              <div style={{ fontSize: '9pt', fontWeight: '600', color: '#1e293b' }}>
                {activeSem.declaredAt ? new Date(activeSem.declaredAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
              </div>
            </div>
          </div>
          {candInfo.photoUrl && (
            <img
              src={formatMediaUrl(candInfo.photoUrl)}
              alt="Candidate"
              style={{ width: '70px', height: '84px', objectFit: 'cover', borderRadius: '4px', border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
            />
          )}
        </div>

        {/* Course-Wise Marks & Grade Table (Same Structure as Results Page) */}
        <div className="cf-table-wrap" style={{ marginTop: '16px' }}>
          <table className="cf-table" style={{ width: '100%', fontSize: '9pt' }}>
            <thead>
              <tr style={{ backgroundColor: '#eef2f7' }}>
                <th style={{ width: '65px', textAlign: 'center', color: '#002147' }}>Sr. No.</th>
                <th style={{ width: '120px', color: '#002147' }}>Course Code</th>
                <th style={{ color: '#002147' }}>Course Name</th>
                <th style={{ width: '160px', textAlign: 'center', color: '#002147' }}>Total Marks (Out of 100)</th>
                <th style={{ width: '90px', textAlign: 'center', color: '#002147' }}>Grade</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((row, idx) => (
                <tr key={row.courseCode || idx} style={{ backgroundColor: idx % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                  <td style={{ textAlign: 'center', color: '#475569' }}>{row.srNo || idx + 1}</td>
                  <td style={{ fontWeight: 'bold', color: '#2c4273', fontFamily: 'monospace' }}>{row.courseCode}</td>
                  <td style={{ color: '#0f172a', fontWeight: '500' }}>
                    {row.courseName}
                    {row.isRepeatAttempt && (
                      <span style={{
                        marginLeft: '8px',
                        fontSize: '7pt',
                        padding: '1px 6px',
                        borderRadius: '8px',
                        backgroundColor: '#f0fdf4',
                        color: '#166534',
                        border: '1px solid #bbf7d0',
                        fontWeight: 'bold'
                      }}>
                        Re-Exam Cleared
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#0f172a' }}>
                    {Number(row.totalMarks ?? 0).toFixed(2)}
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-block',
                      padding: '2px 10px',
                      borderRadius: '4px',
                      fontWeight: 'bold',
                      fontSize: '8.5pt',
                      backgroundColor: row.grade === 'FF' ? '#fef2f2' : '#f1f5f9',
                      color: row.grade === 'FF' ? '#b91c1c' : '#002147',
                      border: `1px solid ${row.grade === 'FF' ? '#fecaca' : '#cbd5e1'}`
                    }}>
                      {row.grade}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* SGPA & CGPA Summary Table Directly Below */}
        <div className="cf-table-wrap" style={{ marginTop: '14px' }}>
          <table className="cf-table" style={{ width: '100%', fontSize: '9pt' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f5f9' }}>
                <th style={{ color: '#002147' }}>Semester</th>
                <th style={{ textAlign: 'center', color: '#002147' }}>Credits Registered</th>
                <th style={{ textAlign: 'center', color: '#002147' }}>Credits Earned</th>
                <th style={{ textAlign: 'center', color: '#002147' }}>SGPA</th>
                <th style={{ textAlign: 'center', color: '#002147' }}>Cumulative CGPA</th>
                <th style={{ textAlign: 'center', color: '#002147' }}>Result Status</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ backgroundColor: '#ffffff' }}>
                <td style={{ fontWeight: '600', color: '#002147' }}>{summary.semester || activeSem.academicTerm}</td>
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
                    padding: '3px 12px',
                    borderRadius: '4px',
                    fontSize: '8.5pt',
                    fontWeight: 'bold',
                    backgroundColor: summary.overallStatus === 'PASS' ? '#f0fdf4' : '#fef2f2',
                    color: summary.overallStatus === 'PASS' ? '#166534' : '#991b1b',
                    border: `1px solid ${summary.overallStatus === 'PASS' ? '#bbf7d0' : '#fecaca'}`
                  }}>
                    {summary.overallStatus || 'FAIL'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Footer Authentication Bar: Disclaimer + QR Verification + Official Institute Seal */}
        <div style={{
          marginTop: '20px',
          paddingTop: '16px',
          borderTop: '1px solid #cbd5e1',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px'
        }}>
          <div style={{ flex: '1 1 280px', fontSize: '8pt', color: '#475569', lineHeight: '1.55' }}>
            <div style={{ fontWeight: 'bold', color: '#002147', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '5px' }}>
              <ShieldCheck size={14} color="#059669" /> VERIFIED COMPUTER-GENERATED TRANSCRIPT
            </div>
            <div>{data.disclaimer}</div>
            {data.transcriptVerificationHash && (
              <div style={{ fontSize: '7.5pt', fontFamily: 'monospace', color: '#64748b', marginTop: '6px' }}>
                Ref ID: {data.transcriptRefId} (REV-{data.transcriptRevision || 1}) • Hash: {data.transcriptVerificationHash}
              </div>
            )}
            <button
              type="button"
              className="cf-btn-secondary print-hide"
              onClick={handleRaiseTicket}
              style={{ marginTop: '10px', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '4px 10px' }}
            >
              <LifeBuoy size={12} /> Report Discrepancy
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '24px' }}>
            <div style={{ textAlign: 'center', padding: '6px', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#ffffff' }}>
              <img src={qrImgSrc} alt="Transcript Verification QR" style={{ width: '76px', height: '76px', display: 'block' }} />
              <div style={{ fontSize: '6.8pt', fontWeight: 'bold', color: '#002147', marginTop: '3px' }}>SCAN TO VERIFY</div>
            </div>

            <div style={{ textAlign: 'center' }}>
              <img
                src="/institute_seal.png"
                alt="BICS Dept. of Examination Institute Seal"
                style={{ width: '88px', height: '88px', objectFit: 'contain', display: 'block', margin: '0 auto' }}
              />
              <div style={{ fontSize: '7.2pt', fontWeight: 'bold', color: '#002147', marginTop: '2px' }}>
                Dept. of Examination • BICS
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
