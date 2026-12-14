import React, { useState, useEffect } from 'react';
import {
  Scroll, Mail, ShieldCheck, AlertTriangle, Lock, RefreshCw, LifeBuoy, CheckCircle, Clock, XCircle, Send
} from 'lucide-react';
import { API_BASE } from '../config';

const PURPOSE_OPTIONS = [
  'Higher Studies / University Admission',
  'Internship / Placement Verification',
  'Scholarship / Financial Aid',
  'Official Personal Record',
  'Other'
];

function getStatusBadge(status) {
  switch (status) {
    case 'approved_dispatched':
      return {
        label: 'Approved & Emailed (PDF)',
        bg: '#f0fdf4',
        color: '#166534',
        border: '#bbf7d0',
        Icon: CheckCircle
      };
    case 'rejected':
      return {
        label: 'Rejected',
        bg: '#fef2f2',
        color: '#991b1b',
        border: '#fecaca',
        Icon: XCircle
      };
    case 'dispatch_failed':
      return {
        label: 'Approved (Email Retry Pending)',
        bg: '#fffbeb',
        color: '#92400e',
        border: '#fde68a',
        Icon: AlertTriangle
      };
    case 'pending':
    default:
      return {
        label: 'Pending Admin Approval',
        bg: '#eff6ff',
        color: '#1d4ed8',
        border: '#bfdbfe',
        Icon: Clock
      };
  }
}

export default function StudentTranscriptsView({
  studentProfile,
  user,
  onRaiseDiscrepancyTicket
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Transcript Application Form State
  const [selectedSemCode, setSelectedSemCode] = useState('');
  const [purpose, setPurpose] = useState('Official Personal Record');
  const [purposeDetails, setPurposeDetails] = useState('');
  const [recipientInstitution, setRecipientInstitution] = useState('');
  const [remarks, setRemarks] = useState('');
  const [declarationAccepted, setDeclarationAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const loadTranscriptPortal = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${API_BASE}/transcripts/my`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load transcripts portal.');
      setData(json);

      const sems = Array.isArray(json.eligibleSemesters) ? json.eligibleSemesters : [];
      if (sems.length > 0) {
        const preferred = sems.find(s => s.canApply) || sems[sems.length - 1];
        setSelectedSemCode(prev =>
          sems.some(s => s.semesterCode === prev) ? prev : preferred.semesterCode
        );
      }
    } catch (e) {
      setError(e.message || 'Network error while loading transcript portal.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTranscriptPortal();
  }, [user?.id, user?.studentId]);

  const handleSubmitApplication = async (e) => {
    e.preventDefault();
    if (!selectedSemCode || !declarationAccepted || submitting) return;
    setSubmitting(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/transcripts/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          semesterCode: selectedSemCode,
          purpose,
          purposeDetails: purpose === 'Other' ? purposeDetails : '',
          recipientInstitution,
          remarks,
          declarationAccepted: true
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit transcript application.');

      setNotice({
        type: 'success',
        text: json.message || `Application ${json.request?.requestRefId} submitted cleanly.`
      });
      setPurposeDetails('');
      setRecipientInstitution('');
      setRemarks('');
      setDeclarationAccepted(false);
      await loadTranscriptPortal();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRaiseTicket = (customSubject) => {
    const sid = data?.candidateInfo?.studentId || studentProfile?.studentId || user?.studentId || '';
    const refId = data?.transcriptRefId || 'PENDING';
    if (typeof onRaiseDiscrepancyTicket === 'function') {
      onRaiseDiscrepancyTicket({
        category: 'Transcript / Document Request',
        subject: customSubject || `Transcript Inquiry — ${sid} (${refId})`,
        message: `Candidate ID: ${sid}\nTranscript Reference ID: ${refId}\nSemester: ${selectedSemCode || 'N/A'}\n\nPlease describe your request or discrepancy below:\n`
      });
    }
  };

  if (loading && !data) {
    return (
      <div className="cf-card" style={{ padding: '28px', color: '#475569', fontSize: '9.5pt' }}>
        Loading academic transcripts application portal...
      </div>
    );
  }

  if (error) {
    return (
      <div className="cf-card">
        <div className="cf-card-title">
          <Scroll size={16} style={{ color: '#3b5998' }} />
          <span>Academic Transcripts</span>
        </div>
        <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: 0 }}>
          <span>{error}</span>
          <button type="button" className="cf-btn-secondary" onClick={loadTranscriptPortal} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8.5pt' }}>
            <RefreshCw size={12} /> Retry
          </button>
        </div>
      </div>
    );
  }

  const candInfo = data?.candidateInfo || {};
  const verifiedEmail = data?.verifiedEmail || candInfo.verifiedEmail || '';
  const eligibleSemesters = Array.isArray(data?.eligibleSemesters) ? data.eligibleSemesters : [];
  const requests = Array.isArray(data?.requests) ? data.requests : [];
  const activeSemMeta = eligibleSemesters.find(s => s.semesterCode === selectedSemCode) || eligibleSemesters[0] || null;
  const isWithheld = data?.state === 'withheld';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* CARD 1: TRANSCRIPT APPLICATION STATUS OR OFFICIAL FORM */}
      <div className="cf-card" style={{ marginBottom: 0 }}>
        <div className="cf-card-title">
          <Scroll size={16} style={{ color: '#3b5998' }} />
          <span>Official Semester Transcript Application</span>
          <button
            type="button"
            className="cf-btn-secondary"
            onClick={loadTranscriptPortal}
            disabled={loading}
            style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt', padding: '3px 10px' }}
          >
            <RefreshCw size={12} className={loading ? 'spin-smooth' : ''} /> Refresh Status
          </button>
        </div>

        {notice.text && (
          <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginBottom: '14px' }}>
            {notice.text}
          </div>
        )}

        {/* State 1: Application Window Closed or No Records */}
        {!data?.applicationOpen && (
          <div style={{
            padding: '28px 22px',
            textAlign: 'center',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '4px'
          }}>
            <div style={{ display: 'inline-flex', padding: '10px', borderRadius: '50%', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', marginBottom: '10px' }}>
              <Scroll size={22} color="#3b5998" />
            </div>
            <h3 style={{ margin: '0 0 6px 0', color: '#002147', fontSize: '11.5pt' }}>
              Transcript Applications Currently Closed
            </h3>
            <p style={{ margin: '0 auto', maxWidth: '560px', color: '#475569', fontSize: '9pt', lineHeight: '1.6' }}>
              {data?.message || 'Transcript applications will open once enabled by the Department of Examination. Approved PDFs are delivered directly to your registered email.'}
            </p>
          </div>
        )}

        {/* State 2: Applications Open, Withheld */}
        {data?.applicationOpen && isWithheld && (
          <div style={{
            padding: '26px 22px',
            textAlign: 'center',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '4px'
          }}>
            <div style={{ display: 'inline-flex', padding: '10px', borderRadius: '50%', backgroundColor: '#ffffff', border: '1px solid #fecaca', marginBottom: '10px' }}>
              <Lock size={22} color="#991b1b" />
            </div>
            <h3 style={{ margin: '0 0 6px 0', color: '#991b1b', fontSize: '11.5pt' }}>
              Transcript Application Temporarily Withheld
            </h3>
            <p style={{ margin: '0 auto 14px auto', maxWidth: '540px', color: '#475569', fontSize: '9pt', lineHeight: '1.6' }}>
              {data?.withholdReason}
            </p>
            <button
              type="button"
              className="cf-btn-primary"
              onClick={() => handleRaiseTicket()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8.5pt', padding: '6px 14px' }}
            >
              <LifeBuoy size={13} /> Contact Examination Office / Raise Ticket
            </button>
          </div>
        )}

        {/* State 3: Applications Open, No Declared Records Yet */}
        {data?.applicationOpen && !isWithheld && !data?.available && (
          <div style={{
            padding: '26px 22px',
            textAlign: 'center',
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '4px'
          }}>
            <div style={{ display: 'inline-flex', padding: '10px', borderRadius: '50%', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', marginBottom: '10px' }}>
              <Clock size={22} color="#3b5998" />
            </div>
            <h3 style={{ margin: '0 0 6px 0', color: '#002147', fontSize: '11pt' }}>
              No Declared Semester Records Eligible Yet
            </h3>
            <p style={{ margin: '0 auto', maxWidth: '540px', color: '#475569', fontSize: '9pt', lineHeight: '1.6' }}>
              {data?.message}
            </p>
          </div>
        )}

        {/* State 4: Eligible to Apply — Official Application Form */}
        {data?.applicationOpen && data?.available && (
          <div>
            {/* Email Delivery Information Banner */}
            <div style={{
              backgroundColor: '#f8fafc',
              border: '1px solid var(--cf-border)',
              borderRadius: '4px',
              padding: '12px 16px',
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              fontSize: '8.8pt',
              color: '#334155',
              lineHeight: '1.5'
            }}>
              <Mail size={18} style={{ color: '#3b5998', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: '#002147' }}>Email-Dispatched Verification Mode:</strong>{' '}
                Transcripts are not directly downloaded from the portal. Submit this application for review by the Controller of Examinations; upon approval, your digitally signed PDF transcript will be emailed directly to{' '}
                <strong style={{ color: '#2c4273' }}>{verifiedEmail || 'your registered email'}</strong>.
              </div>
            </div>

            {!verifiedEmail && (
              <div className="cf-alert cf-alert-error" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '16px' }}>
                <span>No verified email address was found on your candidate profile. Please raise a ticket with Administration before applying.</span>
                <button
                  type="button"
                  className="cf-btn-secondary"
                  onClick={() => handleRaiseTicket(`Missing Email for Transcript Application — ${candInfo.studentId}`)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt' }}
                >
                  <LifeBuoy size={12} /> Raise Ticket
                </button>
              </div>
            )}

            {/* Candidate Particulars Read-Only Summary */}
            <div style={{
              backgroundColor: '#f8fafd',
              border: '1px solid #e2e8f0',
              borderRadius: '4px',
              padding: '12px 16px',
              marginBottom: '16px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '10px 18px'
            }}>
              <div>
                <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Candidate Name</div>
                <div style={{ fontSize: '9.5pt', fontWeight: 'bold', color: '#002147' }}>{candInfo.name}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Student ID</div>
                <div style={{ fontSize: '9.5pt', fontWeight: 'bold', color: '#2c4273', fontFamily: 'monospace' }}>{candInfo.studentId}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Programme</div>
                <div style={{ fontSize: '9pt', fontWeight: '600', color: '#334155' }}>{candInfo.programme || 'BICS 2026 Regular'}</div>
              </div>
              <div>
                <div style={{ fontSize: '7.5pt', color: '#64748b', textTransform: 'uppercase' }}>Delivery Email Address</div>
                <div style={{ fontSize: '9pt', fontWeight: '600', color: '#0f172a' }}>{verifiedEmail || 'Not on file'}</div>
              </div>
            </div>

            {/* Transcript Request Form */}
            <form onSubmit={handleSubmitApplication} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="cf-form-grid">
                <div className="cf-input-group">
                  <label className="cf-label">Select Declared Semester *</label>
                  <select
                    className="cf-input"
                    value={selectedSemCode}
                    onChange={e => setSelectedSemCode(e.target.value)}
                    required
                  >
                    {eligibleSemesters.map(s => (
                      <option key={s.semesterCode} value={s.semesterCode}>
                        {s.academicTerm || s.semesterCode} ({s.semesterCode}) — REV-{s.latestRevision}
                        {s.hasPendingRequest ? ' [Pending Approval]' : (s.lastDispatchedRevision ? ` [Issued REV-${s.lastDispatchedRevision}]` : '')}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="cf-input-group">
                  <label className="cf-label">Purpose of Transcript *</label>
                  <select
                    className="cf-input"
                    value={purpose}
                    onChange={e => setPurpose(e.target.value)}
                    required
                  >
                    {PURPOSE_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                <div className="cf-input-group">
                  <label className="cf-label">Recipient Institution / Organization (Optional)</label>
                  <input
                    type="text"
                    className="cf-input"
                    placeholder="e.g., University Admissions / Employer Name"
                    value={recipientInstitution}
                    onChange={e => setRecipientInstitution(e.target.value)}
                    maxLength={160}
                  />
                </div>
              </div>

              {purpose === 'Other' && (
                <div className="cf-input-group">
                  <label className="cf-label">Specify Purpose Details *</label>
                  <input
                    type="text"
                    className="cf-input"
                    placeholder="Briefly describe the purpose of your transcript request"
                    value={purposeDetails}
                    onChange={e => setPurposeDetails(e.target.value)}
                    required
                    maxLength={300}
                  />
                </div>
              )}

              <div className="cf-input-group">
                <label className="cf-label">Additional Remarks for Examination Cell (Optional)</label>
                <textarea
                  className="cf-input"
                  rows={2}
                  placeholder="Any special note or clarification regarding this transcript application..."
                  value={remarks}
                  onChange={e => setRemarks(e.target.value)}
                  maxLength={400}
                  style={{ resize: 'vertical' }}
                />
              </div>

              {activeSemMeta?.hasPendingRequest && (
                <div className="cf-alert cf-alert-info" style={{ marginBottom: 0 }}>
                  An application (<strong>{activeSemMeta.pendingRequestRefId}</strong>) for <strong>{activeSemMeta.semesterCode}</strong> is already pending Admin approval. You will receive an email with your PDF once approved.
                </div>
              )}

              {!activeSemMeta?.hasPendingRequest && activeSemMeta?.lastDispatchedRevision && (
                <div style={{
                  padding: '9px 12px',
                  borderRadius: '4px',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  fontSize: '8.3pt',
                  color: '#475569'
                }}>
                  Note: Revision <strong>REV-{activeSemMeta.lastDispatchedRevision}</strong> for <strong>{activeSemMeta.semesterCode}</strong> was previously dispatched to your email. Submit below only if you require a fresh issue{activeSemMeta.latestRevision > activeSemMeta.lastDispatchedRevision ? ` for updated Revision REV-${activeSemMeta.latestRevision}` : ''}.
                </div>
              )}

              <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '8.5pt', color: '#1e293b', cursor: 'pointer', lineHeight: '1.5' }}>
                  <input
                    type="checkbox"
                    checked={declarationAccepted}
                    onChange={e => setDeclarationAccepted(e.target.checked)}
                    style={{ marginTop: '3px' }}
                    disabled={Boolean(activeSemMeta?.hasPendingRequest) || !verifiedEmail}
                  />
                  <span>
                    <strong>Candidate Declaration:</strong> I confirm that my particulars above are accurate and request the Department of Examination to issue my {data.issueMode === 'official' ? 'Official' : 'Provisional'} Semester Transcript PDF via email to <strong>{verifiedEmail || 'my registered email'}</strong> upon administrative approval.
                  </span>
                </label>

                <div style={{ marginTop: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="submit"
                    className="cf-btn-primary"
                    disabled={!declarationAccepted || submitting || Boolean(activeSemMeta?.hasPendingRequest) || !verifiedEmail}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 16px', fontSize: '8.8pt' }}
                  >
                    <Send size={13} /> {submitting ? 'Submitting Application...' : 'Submit Transcript Application'}
                  </button>
                  <button
                    type="button"
                    className="cf-btn-secondary"
                    onClick={() => handleRaiseTicket()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', padding: '6px 12px', fontSize: '8.5pt' }}
                  >
                    <LifeBuoy size={13} /> Report Discrepancy
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* CARD 2: MY TRANSCRIPT APPLICATIONS TRACKER */}
      {requests.length > 0 && (
        <div className="cf-card" style={{ marginBottom: 0 }}>
          <div className="cf-card-title">
            <ShieldCheck size={16} style={{ color: '#3b5998' }} />
            <span>My Transcript Applications &amp; Email Dispatch History</span>
          </div>

          <div className="cf-table-container" style={{ marginBottom: 0 }}>
            <table className="cf-table" style={{ width: '100%', fontSize: '8.5pt', margin: 0 }}>
              <thead>
                <tr>
                  <th style={{ color: '#002147' }}>Application ID</th>
                  <th style={{ color: '#002147' }}>Semester</th>
                  <th style={{ color: '#002147' }}>Purpose</th>
                  <th style={{ color: '#002147' }}>Delivery Email</th>
                  <th style={{ color: '#002147' }}>Submitted</th>
                  <th style={{ textAlign: 'center', color: '#002147' }}>Status</th>
                  <th style={{ color: '#002147' }}>Dispatch / Examination Remarks</th>
                </tr>
              </thead>
              <tbody>
                {requests.map(r => {
                  const badge = getStatusBadge(r.status);
                  const BadgeIcon = badge.Icon;
                  return (
                    <tr key={r.requestRefId}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 'bold', color: '#2c4273' }}>{r.requestRefId}</td>
                      <td style={{ fontWeight: '600', color: '#002147' }}>{r.academicTerm || r.semesterCode}</td>
                      <td>
                        <div style={{ color: '#0f172a', fontWeight: '500' }}>{r.purpose}</div>
                        {r.recipientInstitution && (
                          <div style={{ fontSize: '7.5pt', color: '#64748b' }}>{r.recipientInstitution}</div>
                        )}
                      </td>
                      <td style={{ color: '#334155', fontSize: '8.2pt' }}>{r.recipientEmail || '—'}</td>
                      <td style={{ color: '#475569', fontSize: '8pt' }}>
                        {r.requestedAt ? new Date(r.requestedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          fontSize: '7.6pt',
                          fontWeight: 'bold',
                          backgroundColor: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`
                        }}>
                          <BadgeIcon size={11} />
                          <span>{badge.label}</span>
                        </span>
                      </td>
                      <td style={{ fontSize: '8pt', color: '#475569' }}>
                        {r.status === 'approved_dispatched' ? (
                          <div>
                            <div style={{ color: '#166534', fontWeight: '600' }}>
                              Emailed PDF {r.transcriptRevisionAtDispatch ? `(REV-${r.transcriptRevisionAtDispatch})` : ''}
                            </div>
                            {r.dispatchedAt && (
                              <div style={{ fontSize: '7.3pt', color: '#64748b' }}>
                                {new Date(r.dispatchedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                              </div>
                            )}
                            {r.reviewNote && <div style={{ fontSize: '7.5pt', color: '#475569' }}>{r.reviewNote}</div>}
                          </div>
                        ) : r.status === 'rejected' ? (
                          <span style={{ color: '#991b1b' }}>{r.reviewNote || 'Declined by Examination Office.'}</span>
                        ) : r.status === 'dispatch_failed' ? (
                          <span style={{ color: '#92400e' }}>Approved; awaiting Admin email retry.</span>
                        ) : (
                          <span>Awaiting review by Department of Examination.</span>
                        )}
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
