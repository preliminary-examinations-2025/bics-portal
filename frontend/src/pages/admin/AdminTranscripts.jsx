import React, { useState, useEffect } from 'react';
import {
  Scroll, Download, ShieldCheck, AlertTriangle, RefreshCw, Eye, EyeOff, Lock, Unlock,
  CheckCircle, Mail, Send, XCircle, Clock, Inbox
} from 'lucide-react';
import { API_BASE, getAuthToken } from '../../api/client';

function getReqStatusBadge(status) {
  switch (status) {
    case 'approved_dispatched':
      return { label: 'Approved & Emailed', bg: '#f0fdf4', color: '#166534', border: '#bbf7d0', Icon: CheckCircle };
    case 'rejected':
      return { label: 'Rejected', bg: '#fef2f2', color: '#991b1b', border: '#fecaca', Icon: XCircle };
    case 'dispatch_failed':
      return { label: 'Email Failed', bg: '#fffbeb', color: '#92400e', border: '#fde68a', Icon: AlertTriangle };
    case 'pending':
    default:
      return { label: 'Pending Approval', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', Icon: Clock };
  }
}

export default function AdminTranscripts() {
  const [activeTab, setActiveTab] = useState('requests'); // 'requests' | 'vault'
  const [reqFilter, setReqFilter] = useState('ALL');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actionKey, setActionKey] = useState('');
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
      setNotice({ type: 'success', text: 'Transcript application & governance settings updated.' });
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
      setNotice({ type: 'success', text: `${nextHold ? 'Withheld' : 'Released'} transcript hold for ${tr.studentId}.` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const downloadPdf = async (permKey, studentId, semCode, requestRefId = '') => {
    try {
      const token = getAuthToken();
      const qs = new URLSearchParams({ semesterCode: semCode });
      if (requestRefId) qs.set('requestRefId', requestRefId);
      const res = await fetch(`${API_BASE}/admin/transcripts/${encodeURIComponent(permKey)}/pdf?${qs.toString()}`, {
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

  const handleApproveAndEmail = async (reqItem, forceResend = false) => {
    if (saving) return;
    const msg = forceResend
      ? `Re-send official ${reqItem.semesterCode} transcript PDF to ${reqItem.recipientEmail}?`
      : `Approve application ${reqItem.requestRefId} for ${reqItem.candidateName} (${reqItem.studentId}) and email PDF transcript to ${reqItem.recipientEmail}?`;
    if (!window.confirm(msg)) return;

    setSaving(true);
    setActionKey(reqItem.requestRefId);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/requests/${encodeURIComponent(reqItem.requestRefId)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ forceResend })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Approval & email dispatch failed.');
      setNotice({ type: 'success', text: json.message || 'Approved and emailed transcript PDF.' });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
      await loadOverview();
    } finally {
      setSaving(false);
      setActionKey('');
    }
  };

  const handleRejectRequest = async (reqItem) => {
    if (saving) return;
    const note = window.prompt(
      `Enter rejection remark for ${reqItem.candidateName} (${reqItem.requestRefId}) — shown on candidate portal:`,
      'Please clear pending academic formalities and re-apply.'
    );
    if (note === null) return;

    setSaving(true);
    setActionKey(reqItem.requestRefId);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/requests/${encodeURIComponent(reqItem.requestRefId)}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewNote: note })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to reject application.');
      setNotice({ type: 'success', text: json.message || `Rejected ${reqItem.requestRefId}.` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
      setActionKey('');
    }
  };

  const handleBulkApproveAll = async () => {
    const eligiblePending = requests.filter(r =>
      r.status === 'pending' &&
      !r.advisories?.transcriptWithheld &&
      !r.advisories?.missingEmail
    );
    if (eligiblePending.length === 0) {
      setNotice({ type: 'error', text: 'No clean pending transcript applications ready for bulk dispatch.' });
      return;
    }
    if (!window.confirm(`Approve and email PDF transcripts to all ${eligiblePending.length} eligible pending candidate(s)?`)) return;

    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/requests/bulk-approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestRefIds: eligiblePending.map(r => r.requestRefId) })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Bulk approval failed.');
      setNotice({
        type: json.failed > 0 ? 'error' : 'success',
        text: `Bulk dispatch completed: ${json.approvedDispatched} approved & emailed, ${json.failed} failed.`
      });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const handleDirectEmailCopy = async (tr, semCode) => {
    if (saving) return;
    if (!window.confirm(`Directly generate and email ${semCode} PDF transcript for ${tr.candidateName} (${tr.email || 'no email'})?`)) return;
    setSaving(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/transcripts/send-direct`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permanentStudentKey: tr.permanentStudentKey, semesterCode: semCode })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Direct email failed.');
      setNotice({ type: 'success', text: json.message });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const cfg = data?.config || {};
  const adv = data?.advisories || {};
  const requests = data?.requests || [];
  const pendingCount = requests.filter(r => r.status === 'pending').length;

  const q = search.trim().toLowerCase();
  const filteredRequests = requests.filter(r => {
    if (reqFilter !== 'ALL' && r.status !== reqFilter) return false;
    if (!q) return true;
    return String(r.studentId).toLowerCase().includes(q) ||
      String(r.candidateName).toLowerCase().includes(q) ||
      String(r.requestRefId).toLowerCase().includes(q) ||
      String(r.recipientEmail).toLowerCase().includes(q);
  });

  const transcripts = (data?.transcripts || []).filter(t => {
    if (!q) return true;
    return String(t.studentId).toLowerCase().includes(q) ||
      String(t.candidateName).toLowerCase().includes(q) ||
      String(t.transcriptRefId).toLowerCase().includes(q);
  });

  const hasAdvisories = (adv.openObjections || 0) > 0 || (adv.pendingReEseEvaluations || 0) > 0 || (adv.pendingComponentReviewsInReEse || 0) > 0;

  return (
    <div>
      <div className="cf-card">
        <div className="cf-card-title">
          <Scroll size={16} color="#002147" />
          <span>Transcripts Application Control, Approval Queue &amp; Archive Vault</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={loadOverview}
            disabled={loading}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} className={loading ? 'spin-smooth' : ''} /> Refresh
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
          borderRadius: '4px',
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
                <strong>Post-Exam Advisories Active:</strong> {adv.openObjections || 0} open objection(s), {adv.pendingReEseEvaluations || 0} pending Re-ESE evaluation(s), {adv.pendingComponentReviewsInReEse || 0} pending Re-ESE 40% review(s). You can inspect individual candidate advisories before approving email requests.
              </span>
            ) : (
              <span>
                <strong>All Post-Result Objections &amp; Re-ESE Evaluations Cleared:</strong> Transcript records are clean for opening the Application Window and emailing official PDFs.
              </span>
            )}
          </div>
        </div>

        {/* Governance Controls */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '12px',
          backgroundColor: '#f8fafc',
          padding: '14px',
          borderRadius: '4px',
          border: '1px solid #e2e8f0',
          marginBottom: '18px'
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>1. Transcript Application Window</div>
            <div style={{ fontSize: '7.8pt', color: '#64748b', lineHeight: '1.45' }}>
              Controls whether candidates can submit Transcript Applications. Approved PDFs are delivered strictly by Admin via email.
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={() => updateSettings({ transcriptsPortalActive: !cfg.transcriptsPortalActive })}
              className="cf-btn-secondary"
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                backgroundColor: cfg.transcriptsPortalActive ? '#f0fdf4' : '#f8fafc',
                color: cfg.transcriptsPortalActive ? '#166534' : '#334155',
                borderColor: cfg.transcriptsPortalActive ? '#86efac' : '#cbd5e1',
                padding: '6px 10px'
              }}
            >
              {cfg.transcriptsPortalActive ? <><Eye size={14} /> Applications OPEN (Click to Close)</> : <><EyeOff size={14} /> Applications CLOSED (Click to Open)</>}
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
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
              Mark Re-Exam Cleared courses in PDF
            </label>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', backgroundColor: '#fff', padding: '12px', borderRadius: '4px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#002147' }}>3. Eligible Semesters Scope</div>
            <div style={{ fontSize: '7.8pt', color: '#64748b' }}>Leave all unchecked to allow applications for all declared semesters, or restrict specifically:</div>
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

        {/* Sub-Tabs & Shared Search Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '10px', flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="cf-btn-secondary"
              onClick={() => setActiveTab('requests')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt', padding: '5px 12px',
                backgroundColor: activeTab === 'requests' ? '#eef4fc' : '#ffffff',
                borderColor: activeTab === 'requests' ? 'var(--oxford-blue)' : '#cbd5e1',
                color: activeTab === 'requests' ? '#002147' : '#475569'
              }}
            >
              <Inbox size={13} />
              <span>Application Queue</span>
              <span style={{
                padding: '1px 6px', borderRadius: '10px', fontSize: '7.5pt',
                backgroundColor: pendingCount > 0 ? '#eff6ff' : '#f1f5f9',
                color: pendingCount > 0 ? '#1d4ed8' : '#475569',
                border: '1px solid #cbd5e1'
              }}>
                {pendingCount} Pending
              </span>
            </button>
            <button
              type="button"
              className="cf-btn-secondary"
              onClick={() => setActiveTab('vault')}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt', padding: '5px 12px',
                backgroundColor: activeTab === 'vault' ? '#eef4fc' : '#ffffff',
                borderColor: activeTab === 'vault' ? 'var(--oxford-blue)' : '#cbd5e1',
                color: activeTab === 'vault' ? '#002147' : '#475569'
              }}
            >
              <ShieldCheck size={13} />
              <span>Persistent Archive &amp; Holds ({transcripts.length})</span>
            </button>
          </div>

          <input
            type="text"
            className="cf-input"
            placeholder="Search ID, Name, Email, or Ref..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ maxWidth: '300px', width: '100%', fontSize: '8.5pt' }}
          />
        </div>

        {/* TAB 1: APPLICATIONS APPROVAL & EMAIL DISPATCH QUEUE */}
        {activeTab === 'requests' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {[
                  { id: 'ALL', label: `All (${requests.length})` },
                  { id: 'pending', label: `Pending (${requests.filter(r => r.status === 'pending').length})` },
                  { id: 'approved_dispatched', label: `Emailed (${requests.filter(r => r.status === 'approved_dispatched').length})` },
                  { id: 'rejected', label: `Rejected (${requests.filter(r => r.status === 'rejected').length})` },
                  { id: 'dispatch_failed', label: `Failed (${requests.filter(r => r.status === 'dispatch_failed').length})` }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    className="cf-btn-secondary"
                    onClick={() => setReqFilter(f.id)}
                    style={{
                      fontSize: '7.8pt', padding: '3px 10px',
                      backgroundColor: reqFilter === f.id ? '#eef4fc' : '#ffffff',
                      borderColor: reqFilter === f.id ? 'var(--oxford-blue)' : '#cbd5e1',
                      color: reqFilter === f.id ? '#002147' : '#475569'
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {pendingCount > 0 && (
                <button
                  type="button"
                  className="cf-btn-primary"
                  disabled={saving}
                  onClick={handleBulkApproveAll}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.2pt', padding: '5px 12px' }}
                >
                  <Send size={13} /> Approve &amp; Email All Clean Pending
                </button>
              )}
            </div>

            <div className="cf-table-container" style={{ marginBottom: 0 }}>
              <table className="cf-table" style={{ width: '100%', fontSize: '8.4pt', margin: 0 }}>
                <thead>
                  <tr>
                    <th style={{ color: '#002147' }}>Application Ref &amp; Date</th>
                    <th style={{ color: '#002147' }}>Candidate &amp; Delivery Email</th>
                    <th style={{ color: '#002147' }}>Semester &amp; Purpose</th>
                    <th style={{ color: '#002147' }}>Safety Checks</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Status</th>
                    <th style={{ textAlign: 'center', color: '#002147' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRequests.map(reqItem => {
                    const badge = getReqStatusBadge(reqItem.status);
                    const BadgeIcon = badge.Icon;
                    const advFlags = reqItem.advisories || {};
                    const isBusyRow = saving && actionKey === reqItem.requestRefId;
                    return (
                      <tr key={reqItem.requestRefId}>
                        <td>
                          <div style={{ fontFamily: 'monospace', fontWeight: 'bold', color: '#2c4273' }}>{reqItem.requestRefId}</div>
                          <div style={{ fontSize: '7.4pt', color: '#64748b' }}>
                            {reqItem.requestedAt ? new Date(reqItem.requestedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 'bold', color: '#002147' }}>{reqItem.candidateName} ({reqItem.studentId})</div>
                          <div style={{ fontSize: '7.8pt', color: advFlags.missingEmail ? '#991b1b' : '#334155', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <Mail size={11} />
                            <span>{reqItem.recipientEmail || 'Missing Email!'}</span>
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: '600', color: '#002147' }}>
                            {reqItem.academicTerm || reqItem.semesterCode} {reqItem.sgpa !== null ? `(SGPA ${Number(reqItem.sgpa).toFixed(2)})` : ''}
                          </div>
                          <div style={{ fontSize: '7.8pt', color: '#334155' }}>{reqItem.purpose}</div>
                          {reqItem.recipientInstitution && <div style={{ fontSize: '7.3pt', color: '#64748b' }}>To: {reqItem.recipientInstitution}</div>}
                          {reqItem.remarks && <div style={{ fontSize: '7.3pt', color: '#64748b', fontStyle: 'italic' }}>"{reqItem.remarks}"</div>}
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', fontSize: '7.4pt' }}>
                            {advFlags.transcriptWithheld && <span style={{ color: '#991b1b', fontWeight: 'bold' }}>• Transcript Held</span>}
                            {advFlags.hasPendingObjections && <span style={{ color: '#b45309', fontWeight: 'bold' }}>• Open Objection(s)</span>}
                            {advFlags.hasPendingReEse && <span style={{ color: '#b45309', fontWeight: 'bold' }}>• Re-ESE In Progress</span>}
                            {advFlags.missingEmail && <span style={{ color: '#991b1b', fontWeight: 'bold' }}>• No Verified Email</span>}
                            {!advFlags.transcriptWithheld && !advFlags.hasPendingObjections && !advFlags.hasPendingReEse && !advFlags.missingEmail && (
                              <span style={{ color: '#166534', fontWeight: '600' }}>• Clear for Dispatch</span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{
                            display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '2px 8px',
                            borderRadius: '4px', fontSize: '7.4pt', fontWeight: 'bold',
                            backgroundColor: badge.bg, color: badge.color, border: `1px solid ${badge.border}`
                          }}>
                            <BadgeIcon size={11} />
                            <span>{badge.label}</span>
                          </span>
                          {reqItem.dispatchedAt && (
                            <div style={{ fontSize: '7pt', color: '#64748b', marginTop: '3px' }}>
                              Sent: {new Date(reqItem.dispatchedAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}
                            </div>
                          )}
                          {reqItem.reviewNote && reqItem.status !== 'pending' && (
                            <div style={{ fontSize: '7pt', color: reqItem.status === 'rejected' ? '#991b1b' : '#475569', marginTop: '2px', maxWidth: '160px', marginInline: 'auto' }}>
                              {reqItem.reviewNote}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', justifyContent: 'center' }}>
                            <button
                              type="button"
                              className="cf-btn-secondary"
                              onClick={() => downloadPdf(reqItem.permanentStudentKey, reqItem.studentId, reqItem.semesterCode, reqItem.requestRefId)}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.6pt', padding: '3px 8px' }}
                              title="Admin Preview PDF before sending"
                            >
                              <Download size={11} /> Preview
                            </button>

                            {(reqItem.status === 'pending' || reqItem.status === 'dispatch_failed') && (
                              <button
                                type="button"
                                className="cf-btn-primary"
                                disabled={saving || advFlags.transcriptWithheld || advFlags.missingEmail}
                                onClick={() => handleApproveAndEmail(reqItem, reqItem.status === 'dispatch_failed')}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.6pt', padding: '3px 9px' }}
                              >
                                <Send size={11} /> {isBusyRow ? 'Sending...' : (reqItem.status === 'dispatch_failed' ? 'Retry Email' : 'Approve & Email')}
                              </button>
                            )}

                            {reqItem.status === 'approved_dispatched' && (
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                disabled={saving || advFlags.transcriptWithheld || advFlags.missingEmail}
                                onClick={() => handleApproveAndEmail(reqItem, true)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.6pt', padding: '3px 8px' }}
                              >
                                <Mail size={11} /> Re-Send
                              </button>
                            )}

                            {reqItem.status === 'pending' && (
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                disabled={saving}
                                onClick={() => handleRejectRequest(reqItem)}
                                style={{
                                  display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.6pt', padding: '3px 8px',
                                  backgroundColor: '#fef2f2', color: '#991b1b', borderColor: '#fecaca'
                                }}
                              >
                                <XCircle size={11} /> Reject
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRequests.length === 0 && (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '24px' }}>
                        No transcript applications match this filter yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: PERSISTENT TRANSCRIPT VAULT & HOLDS */}
        {activeTab === 'vault' && (
          <div className="cf-table-container" style={{ marginBottom: 0 }}>
            <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
              <thead>
                <tr>
                  <th style={{ color: '#002147' }}>Candidate &amp; ID</th>
                  <th style={{ color: '#002147' }}>Transcript Ref &amp; Rev</th>
                  <th style={{ textAlign: 'center', color: '#002147' }}>Cumulative CGPA</th>
                  <th style={{ color: '#002147' }}>Declared Semesters (Admin Preview / Direct Email)</th>
                  <th style={{ textAlign: 'center', color: '#002147' }}>Clearance Hold</th>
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
                      {t.email && <div style={{ fontSize: '7.4pt', color: '#475569' }}>{t.email}</div>}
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
                          <div key={s.semesterCode} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <button
                              type="button"
                              onClick={() => downloadPdf(t.permanentStudentKey, t.studentId, s.semesterCode)}
                              className="cf-btn-secondary"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '7.8pt', padding: '4px 8px' }}
                              title={`Download ${s.semesterCode} Admin Preview PDF`}
                            >
                              <Download size={12} /> {s.semesterCode} ({Number(s.sgpa || 0).toFixed(2)} SGPA)
                            </button>
                            <button
                              type="button"
                              disabled={saving || t.transcriptWithheld}
                              onClick={() => handleDirectEmailCopy(t, s.semesterCode)}
                              className="cf-btn-secondary"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '7.5pt', padding: '4px 7px' }}
                              title="Direct Admin Email Dispatch (PDF)"
                            >
                              <Mail size={11} /> Email
                            </button>
                          </div>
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
        )}
      </div>
    </div>
  );
}
