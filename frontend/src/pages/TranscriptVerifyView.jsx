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
        const data = await res.json();
        if (!res.ok || !data.valid) {
          throw new Error(data.error || 'Transcript reference could not be verified.');
        }
        setResult(data);
      } catch (e) {
        setError(e.message || 'Verification failed.');
      } finally {
        setLoading(false);
      }
    };
    if (transcriptRefId) verify();
  }, [transcriptRefId]);

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f1f5f9', padding: '32px 16px', display: 'flex', justifyContent: 'center', alignItems: 'flex-start' }}>
      <div className="cf-card" style={{ maxWidth: '640px', width: '100%', padding: '26px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid #e2e8f0', paddingBottom: '14px', marginBottom: '18px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <img src="/bics_logo.png" alt="BICS" style={{ width: '42px', height: '42px', objectFit: 'contain' }} />
            <div>
              <div style={{ fontSize: '13pt', fontWeight: 'bold', color: '#002147' }}>BICS Transcript Verification</div>
              <div style={{ fontSize: '8pt', color: '#64748b' }}>Basic Introductory Computer Science Course • Dept. of Examination</div>
            </div>
          </div>
          {typeof onBackToLogin === 'function' && (
            <button type="button" className="cf-btn-secondary" onClick={onBackToLogin} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt' }}>
              <ArrowLeft size={12} /> Portal
            </button>
          )}
        </div>

        {loading && <p style={{ textAlign: 'center', color: '#475569', padding: '20px 0' }}>Verifying cryptographic seal in BICS persistent archive...</p>}

        {!loading && error && (
          <div className="cf-alert cf-alert-error" style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '16px' }}>
            <XCircle size={22} color="#dc2626" />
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
              borderRadius: '6px',
              backgroundColor: result.isLatestRevision ? '#f0fdf4' : '#fffbeb',
              border: `1px solid ${result.isLatestRevision ? '#bbf7d0' : '#fde68a'}`,
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '16px'
            }}>
              {result.isLatestRevision
                ? <ShieldCheck size={24} color="#16a34a" />
                : <AlertTriangle size={24} color="#d97706" />}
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

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 16px', backgroundColor: '#f8fafc', padding: '14px', borderRadius: '6px', border: '1px solid #e2e8f0', fontSize: '9pt' }}>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block' }}>CANDIDATE NAME</span><strong>{result.candidateName}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block' }}>STUDENT ID / ROLL NO.</span><strong>{result.studentId}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block' }}>CUMULATIVE CGPA</span><strong style={{ color: '#002147' }}>{Number(result.cumulativeCgpa || 0).toFixed(2)}</strong></div>
              <div><span style={{ color: '#64748b', fontSize: '7.5pt', display: 'block' }}>CREDITS EARNED</span><strong>{Number(result.totalCreditsEarned || 0).toFixed(1)}</strong></div>
            </div>

            {Array.isArray(result.semesters) && result.semesters.length > 0 && (
              <div className="cf-table-wrap" style={{ marginTop: '14px' }}>
                <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#eef2f7' }}>
                      <th>Semester</th>
                      <th style={{ textAlign: 'center' }}>SGPA</th>
                      <th style={{ textAlign: 'center' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.semesters.map((s, idx) => (
                      <tr key={idx}>
                        <td>{s.academicTerm || s.semesterCode}</td>
                        <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{Number(s.sgpa || 0).toFixed(2)}</td>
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
