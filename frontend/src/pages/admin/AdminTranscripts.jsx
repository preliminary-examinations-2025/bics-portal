import React, { useState, useEffect } from 'react';
import {
  Scroll, Download, ShieldCheck, AlertTriangle, RefreshCw, Eye, EyeOff, Lock, Unlock, CheckCircle
} from 'lucide-react';
import { API_BASE, getAuthToken } from '../../api/client';

export default function AdminTranscripts() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState({ type: '', text: '' });

  const loadOverview = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/overview`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load transcript vault.');
      setData(json);
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const updateSettings = async (patch) => {
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to save transcript settings');
      setNotice({ type: 'success', text: 'Transcript portal governance settings updated.' });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const toggleHold = async (tr) => {
    const nextHold = !tr.transcriptWithheld;
    let reason = '';
    if (nextHold) {
      reason = window.prompt(`Enter reason for withholding ${tr.studentId}'s transcript:`, tr.transcriptWithholdReason || 'Pending administrative / backlog clearance') || 'Pending clearance';
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/hold`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          permanentStudentKey: tr.permanentStudentKey,
          transcriptWithheld: nextHold,
          transcriptWithholdReason: reason
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to toggle transcript hold');
      setNotice({ type: 'success', text: `${nextHold ? 'Withheld' : 'Released'} transcript for ${tr.studentId}.` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = async (permKey, studentId, semCode) => {
    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/admin/transcripts/${encodeURIComponent(permKey)}/pdf?semesterCode=${encodeURIComponent(semCode)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Failed to generate PDF');
      }
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BICS_Transcript_${studentId}_${semCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      alert(e.message);
    }
  };

  const cfg = data?.config || {};
  const adv = data?.advisories || {};
  const transcripts = (data?.transcripts || []).filter(t => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return String(t.studentId).toLowerCase().includes(q) ||
      String(t.candidateName).toLowerCase().includes(q) ||
      String(t.transcriptRefId).toLowerCase().includes(q);
  });

  const hasAdvisories = (adv.openObjections || 0) > 0 || (adv.pendingReEseEvaluations || 0) > 0 || (adv.pendingComponentReviewsInReEse || 0) > 0;

  return (
    <div>
      <div className="cf-card">
        <div className="cf-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <Scroll size={16} color="#002147" /> Official Transcripts Release &amp; Archive Vault
          </span>
          <button type="button" className="cf-btn-secondary" onClick={loadOverview} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt' }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>

        {notice.text && (
          <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginBottom: '14px' }}>
            {notice.text}
          </div>
        )}

        {/* Pre-Release Advisories Banner */}
        <div style={{
          padding: '12px 16px',
          borderRadius: '6px',
          backgroundColor: hasAdvisories ? '#fffbeb' : '#f0fdf4',
          border: `1px solid ${hasAdvisories ? '#fde68a' : '#bbf7d0'}`,
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '8.5pt',
          color: hasAdvisories ? '#92400e' : '#166534'
        }}>
          {hasAdvisories ? <AlertTriangle size={18} /> : <CheckCircle size={18} />}
          <div>
            {hasAdvisories ? (
              <span>
                <strong>Post-Exam Advisories Active:</strong> {adv.openObjections || 0} open objection(s), {adv.pendingReEseEvaluations || 0} pending Re-ESE mark evaluation(s), {adv.pendingComponentReviewsInReEse || 0} pending Re-ESE 40% review(s). You may keep Student Transcripts toggled OFF until finalized.
              </span>
            ) : (
              <span>
                <strong>All Post-Result Objections &amp; Re-ESE Evaluations Cleared:</strong> Transcripts are clean and safe to toggle ON for students.
              </span>
            )}
          </div>
        </div>

        {/* Release Controls */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '12px',
          backgroundColor: '#f8fafc',
          padding: '16px',
          borderRadius: '6px',
          border: '1px solid #e2e8f0',
          marginBottom: '18px'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>1. Student Transcript Visibility Gate</div>
            <div style={{ fontSize: '7.8pt', color: '#64748b' }}>
              Students can only view &amp; download single-page transcripts when toggled ON.
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => updateSettings({ transcriptsPortalActive: !cfg.transcriptsPortalActive })}
              className={cfg.transcriptsPortalActive ? 'cf-btn-primary' : 'cf-btn-secondary'}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                backgroundColor: cfg.transcriptsPortalActive ? '#16a34a' : undefined,
                borderColor: cfg.transcriptsPortalActive ? '#15803d' : undefined
              }}
            >
              {cfg.transcriptsPortalActive ? <><Eye size={14} /> Transcripts RELEASED (Click to Hide)</> : <><EyeOff size={14} /> Transcripts LOCKED (Click to Release)</>}
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>2. Official Seal / Watermark Mode</div>
            <select
              className="cf-input"
              value={cfg.transcriptIssueMode || 'provisional'}
              disabled={saving}
              onChange={e => updateSettings({ transcriptIssueMode: e.target.value })}
              style={{ fontSize: '8.5pt' }}
            >
              <option value="provisional">Provisional Transcript (Watermarked)</option>
              <option value="official">Official Final Transcript (Clean Seal)</option>
            </select>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '8pt', color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={cfg.transcriptShowReExamBadge !== false}
                disabled={saving}
                onChange={e => updateSettings({ transcriptShowReExamBadge: e.target.checked })}
              />
              Show Re-Exam Cleared badge on updated courses
            </label>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>3. Released Semesters Scope</div>
            <div style={{ fontSize: '7.8pt', color: '#64748b' }}>Leave all unchecked to show all declared semesters, or select specific semesters:</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {(data?.semesters || []).map(sem => {
                const checked = (cfg.transcriptReleasedSemesters || []).includes(sem.semesterCode);
                return (
                  <label key={sem.semesterCode} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '8pt', padding: '2px 8px', borderRadius: '4px', backgroundColor: checked ? '#eff6ff' : '#f1f5f9', border: '1px solid #cbd5e1', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={saving}
                      onChange={() => {
                        const prev = cfg.transcriptReleasedSemesters || [];
                        const next = checked ? prev.filter(s => s !== sem.semesterCode) : [...prev, sem.semesterCode];
                        updateSettings({ transcriptReleasedSemesters: next });
                      }}
                    />
                    {sem.semesterCode}
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Search Persistent Vault */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="cf-input"
            placeholder="Search by Student ID, Name, or Transcript Ref ID..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ maxWidth: '360px', fontSize: '8.5pt' }}
          />
          <span style={{ fontSize: '8pt', color: '#64748b' }}>
            Showing <strong>{transcripts.length}</strong> persistent archive record(s)
          </span>
        </div>

        <div className="cf-table-wrap">
          <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt' }}>
            <thead>
              <tr style={{ backgroundColor: '#eef2f7' }}>
                <th>Candidate &amp; ID</th>
                <th>Transcript Ref &amp; Rev</th>
                <th style={{ textAlign: 'center' }}>Cumulative CGPA</th>
                <th>Declared Semesters (Click to Download Single-Page PDF)</th>
                <th style={{ textAlign: 'center' }}>Clearance Hold</th>
              </tr>
            </thead>
            <tbody>
              {transcripts.map(t => (
                <tr key={t.permanentStudentKey}>
                  <td>
                    <div style={{ fontWeight: 'bold', color: '#002147' }}>{t.candidateName}</div>
                    <div style={{ fontSize: '7.8pt', color: '#64748b', fontFamily: 'monospace' }}>
                      {t.studentId} • Key: {t.permanentStudentKey}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontFamily: 'monospace', fontWeight: 'bold', color: '#2c4273' }}>{t.transcriptRefId}</div>
                    <div style={{ fontSize: '7.5pt', color: '#64748b' }}>
                      REV-{t.transcriptRevision} {t.reExamRecords?.length > 0 ? `• ${t.reExamRecords.length} Re-ESE update(s)` : ''}
                    </div>
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: 'bold', fontSize: '9.5pt', color: '#002147' }}>
                    {Number(t.cumulativeCgpa || 0).toFixed(2)}
                    <div style={{ fontSize: '7pt', fontWeight: 'normal', color: '#64748b' }}>{t.totalCreditsEarned}/{t.totalCreditsRegistered} cr</div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {(t.semesters || []).map(s => (
                        <button
                          key={s.semesterCode}
                          type="button"
                          onClick={() => downloadPdf(t.permanentStudentKey, t.studentId, s.semesterCode)}
                          className="cf-btn-secondary"
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '7.8pt', padding: '4px 8px' }}
                          title={`Download ${s.semesterCode} Single-Page PDF`}
                        >
                          <Download size={12} /> {s.semesterCode} ({Number(s.sgpa || 0).toFixed(2)} SGPA)
                        </button>
                      ))}
                    </div>
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => toggleHold(t)}
                      className="cf-btn-secondary"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.8pt',
                        backgroundColor: t.transcriptWithheld ? '#fef2f2' : '#f0fdf4',
                        color: t.transcriptWithheld ? '#991b1b' : '#166534',
                        borderColor: t.transcriptWithheld ? '#fecaca' : '#bbf7d0'
                      }}
                    >
                      {t.transcriptWithheld ? <><Lock size={12} /> Held</> : <><Unlock size={12} /> Clear</>}
                    </button>
                  </td>
                </tr>
              ))}
              {transcripts.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: '20px' }}>
                    No persistent transcripts declared yet. Publish semester results first to populate the transcript vault.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
