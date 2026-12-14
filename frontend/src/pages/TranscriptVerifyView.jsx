import React, { useState, useEffect } from 'react';
import { ShieldCheck, AlertTriangle, XCircle, ArrowLeft } from 'lucide-react';
import { API_BASE } from '../config';

export default function TranscriptVerifyView({ transcriptRefId, onBackToLogin }) {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const verify = async () => {
      setLoading(true);
      setError('');
      try {
        const search = window.location.search || '';
        const res = await fetch(`${API_BASE}/transcripts/verify/${encodeURIComponent(transcriptRefId || '')}${search}`);
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.valid) {
          throw new Error(data.error || `Transcript reference could not be verified (HTTP ${res.status}).`);
        }
        setResult(data);
      } catch (e) {
        setError(e.message || 'Verification failed.');
      } finally {
        setLoading(false);
      }
    };
    if (transcriptRefId) {
      verify();
    } else {
      setLoading(false);
      setError('Missing transcript reference ID in verification URL.');
    }
  }, [transcriptRefId]);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f7f9fa', padding: '32px 16px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div className="cf-card grade-statement-sheet" style={{ maxWidth: '680px', width: '100%', backgroundColor: '#ffffff' }}>
        <div className="cf-card-title">
          <ShieldCheck size={16} style={{ color: '#3b5998' }} />
          <span>Official Transcript Verification</span>
          {typeof onBackToLogin === 'function' && (
            <button
              type="button"
              className="cf-btn-secondary"
              onClick={onBackToLogin}
              style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
            >
              <ArrowLeft size={12} /> Portal
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingBottom: '14px', marginBottom: '16px', borderBottom: '1px solid #e2e8f0' }}>
          <img src="/bics_logo.png" alt="BICS" style={{ width: '44px', height: '44px', objectFit: 'contain' }} />
          <div>
            <h2 style={{ fontSize: '12pt', fontWeight: 'bold', color: '#002147', margin: 0 }}>
              Basic Introductory Computer Science Course (BICS)
            </h2>
            <div style={{ fontSize: '8.5pt', color: '#64748b', marginTop: '2px' }}>
              Department of Examination • Cryptographic Archive Registry
            </div>
          </div>
        </div>

        {loading && (
          <p style={{ textAlign: 'center', color: '#475569', padding: '20px 0', fontSize: '9.5pt' }}>
            Verifying cryptographic seal in BICS persistent archive...
          </p>
        )}

        {!loading && error && (
          <div className="cf-alert cf-alert-error" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '14px 16px', marginBottom: 0 }}>
            <XCircle size={20} color="#991b1b" />
            <div>
              <div style={{ fontWeight: 'bold' }}>Verification Failed</div>
              <div style={{ fontSize: '8.5pt', marginTop: '2px' }}>{error}</div>
            </div>
          </div>
        )}

        {!loading && result && (
          <div>
            <div style={{
              padding: '14px 16px',
              borderRadius: '4px',
              backgroundColor: result.isLatestRevision ? '#f0fdf4' : '#fffbeb',
              border: `1px solid ${result.isLatestRevision ? '#bbf7d0' : '#fde68a'}`,
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '16px'
            }}>
              {result.isLatestRevision
                ? <ShieldCheck size={22} color="#166534" />
                : <AlertTriangle size={22} color="#b45309" />}
              <div>
                <div style={{ fontWeight: 'bold', fontSize: '10pt', color: result.isLatestRevision ? '#166534' : '#92400e' }}>
                  {result.isLatestRevision
                    ? 'Authentic BICS Academic Transcript Verified'
                    : `Superseded Revision Scanned (Scanned REV-${result.scannedRevision}, Latest is REV-${result.currentRevision})`}
                </div>
                <div style={{ fontSize: '8pt', color: '#475569', marginTop: '2px' }}>
                  Reference ID: <strong>{result.transcriptRefId}</strong> • Checksum: <code>{result.verificationHash}</code>
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px 16px', backgroundColor: '#f8fafc', padding: '14px 16px', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '9pt' }}>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block', textTransform: 'uppercase' }}>Candidate Name</span><strong style={{ color: '#002147' }}>{result.candidateName}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block', textTransform: 'uppercase' }}>Student ID / Roll No.</span><strong style={{ color: '#2c4273', fontFamily: 'monospace' }}>{result.studentId}{result.rollNo && result.rollNo !== result.studentId ? ` / ${result.rollNo}` : ''}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block', textTransform: 'uppercase' }}>Programme</span><strong style={{ color: '#0f172a' }}>{result.programme || 'BICS 2026 Regular'}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block', textTransform: 'uppercase' }}>Cumulative CGPA</span><strong style={{ color: '#002147' }}>{Number(result.cumulativeCgpa || 0).toFixed(2)}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block', textTransform: 'uppercase' }}>Credits Earned</span><strong style={{ color: '#0f172a' }}>{Number(result.totalCreditsEarned || 0).toFixed(1)}</strong></div>
            </div>

            {Array.isArray(result.semesters) && result.semesters.length > 0 && (
              <div className="cf-table-container" style={{ marginTop: '14px', marginBottom: 0 }}>
                <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ color: '#002147' }}>Semester</th>
                      <th style={{ textAlign: 'center', color: '#002147' }}>SGPA</th>
                      <th style={{ textAlign: 'center', color: '#002147' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.semesters.map((s, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: '600', color: '#002147' }}>{s.academicTerm || s.semesterCode}</td>
                        <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#3b5998' }}>{Number(s.sgpa || 0).toFixed(2)}</td>
                        <td style={{ textAlign: 'center', fontWeight: 'bold', color: s.overallStatus === 'PASS' ? '#166534' : '#991b1b' }}>{s.overallStatus}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
