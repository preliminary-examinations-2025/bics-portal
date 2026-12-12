import React, { useState, useEffect } from 'react';
import {
  RotateCcw, Settings, Users, Edit3, FastForward, RefreshCw, CheckCircle, AlertTriangle, Save, Send
} from 'lucide-react';
import { API_BASE } from '../../config';

function toLocalInput(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}

export default function AdminBacklogsReEse() {
  const [activeTab, setActiveTab] = useState('marks'); // 'settings' | 'roster' | 'marks' | 'carryforward'
  const [semesters, setSemesters] = useState([]);
  const [selectedSem, setSelectedSem] = useState('SEM-1');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Settings form state
  const [deadlineInput, setDeadlineInput] = useState('');
  const [scheduleNote, setScheduleNote] = useState('');

  // Local editable ESE marks state keyed by `${registrationRefId}|${courseCode}`
  const [marksDraft, setMarksDraft] = useState({});
  const [targetCarrySem, setTargetCarrySem] = useState('SEM-2');

  const loadOverview = async (semCode = selectedSem) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/overview?semesterCode=${encodeURIComponent(semCode)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load Re-ESE overview.');
      setData(json);
      if (json.semesters) setSemesters(json.semesters);
      setDeadlineInput(toLocalInput(json.config?.reEseRegistrationDeadline));
      setScheduleNote(json.config?.reEseScheduleNote || '');

      const nextDraft = {};
      (json.registrations || []).forEach(reg => {
        (reg.courses || []).forEach(c => {
          const k = `${reg.registrationRefId}|${c.courseCode}`;
          nextDraft[k] = {
            newEseRaw: c.newEseRaw !== null && c.newEseRaw !== undefined ? String(c.newEseRaw) : '',
            counterfoilCode: c.counterfoilCode || '',
            absent: c.registrationStatus === 'absent'
          };
        });
      });
      setMarksDraft(nextDraft);
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview(selectedSem);
  }, [selectedSem]);

  const updateSettings = async (patch) => {
    setBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update Re-ESE settings');
      setNotice({ type: 'success', text: 'Re-ESE & Backlogs window configuration saved.' });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const enrollMissedStudent = async (permKey) => {
    setBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/admin-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permanentStudentKey: permKey, originSemesterCode: selectedSem })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Admin enrollment failed');
      setNotice({ type: 'success', text: `Manually enrolled ${permKey} (${json.registration?.registrationRefId}).` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const saveStudentMarks = async (reg) => {
    setBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const entries = (reg.courses || []).map(c => {
        const k = `${reg.registrationRefId}|${c.courseCode}`;
        const d = marksDraft[k] || {};
        return {
          courseCode: c.courseCode,
          newEseRaw: d.absent ? 0 : (d.newEseRaw === '' ? 0 : Number(d.newEseRaw)),
          counterfoilCode: d.counterfoilCode || '',
          absent: Boolean(d.absent)
        };
      });
      const res = await fetch(`${API_BASE}/admin/re-ese/enter-marks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationRefId: reg.registrationRefId, entries })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed saving Re-ESE marks');
      setNotice({ type: 'success', text: `Saved evaluated Re-ESE marks for ${reg.studentId} (${reg.registrationRefId}).` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const resolveReview = async (regRefId, courseCode, decision) => {
    setBusy(true);
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/resolve-component-review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          registrationRefId: regRefId,
          courseCode,
          decision,
          note: `Admin ${decision} during Re-ESE evaluation`
        })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to resolve review');
      setNotice({ type: 'success', text: `Applied ${decision} on ${courseCode} (${regRefId}).` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const finalizeAndSync = async () => {
    if (!window.confirm(`Finalize all Re-ESE marks for ${selectedSem} and sync transcripts (REV +1), Results portal, and Repeat queues?`)) return;
    setBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/finalize-and-sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ semesterCode: selectedSem })
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json.blockers ? `${json.error} Blockers: ${json.blockers.join('; ')}` : json.error;
        throw new Error(msg || 'Finalization failed');
      }
      setNotice({
        type: 'success',
        text: `Finalized ${json.finalizedCount} Re-ESE registration(s): ${json.passedCount} passed (transcripts & CGPA updated), ${json.failedCount} transitioned to Course Repeat.`
      });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const carryForwardRepeats = async () => {
    if (!targetCarrySem) return;
    setBusy(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/re-ese/promote-repeats-to-semester`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ originSemesterCode: selectedSem, targetSemesterCode: targetCarrySem })
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Carry-forward failed');
      setNotice({ type: 'success', text: `Promoted ${json.promotedCount} pending backlog obligation(s) from ${selectedSem} to ${json.targetSemesterCode}.` });
      await loadOverview();
    } catch (e) {
      setNotice({ type: 'error', text: e.message });
    } finally {
      setBusy(false);
    }
  };

  const cfg = data?.config || {};
  const regs = data?.registrations || [];
  const elig = data?.eligibleObligations || [];
  const reps = data?.repeatObligations || [];

  return (
    <div className="cf-card">
      <div className="cf-card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
          <RotateCcw size={16} color="#002147" /> Backlogs &amp; Supplementary Re-ESE Control
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <select
            className="cf-input"
            value={selectedSem}
            onChange={e => setSelectedSem(e.target.value)}
            style={{ width: 'auto', fontSize: '8.5pt', padding: '4px 10px' }}
          >
            {(semesters.length > 0 ? semesters : [{ semesterCode: 'SEM-1', title: 'Semester I' }]).map(s => (
              <option key={s.semesterCode} value={s.semesterCode}>{s.title || s.semesterCode}</option>
            ))}
          </select>
          <button type="button" className="cf-btn-secondary" onClick={() => loadOverview(selectedSem)} disabled={loading} style={{ fontSize: '8pt' }}>
            <RefreshCw size={12} /> Refresh
          </button>
        </div>
      </div>

      {notice.text && (
        <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginBottom: '14px' }}>
          {notice.text}
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '16px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
        <button type="button" className={activeTab === 'marks' ? 'cf-btn-primary' : 'cf-btn-secondary'} onClick={() => setActiveTab('marks')} style={{ fontSize: '8.2pt', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <Edit3 size={13} /> Re-ESE Marks &amp; Finalize ({regs.length})
        </button>
        <button type="button" className={activeTab === 'roster' ? 'cf-btn-primary' : 'cf-btn-secondary'} onClick={() => setActiveTab('roster')} style={{ fontSize: '8.2pt', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <Users size={13} /> Eligible &amp; Repeat Roster ({elig.length} / {reps.length})
        </button>
        <button type="button" className={activeTab === 'settings' ? 'cf-btn-primary' : 'cf-btn-secondary'} onClick={() => setActiveTab('settings')} style={{ fontSize: '8.2pt', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <Settings size={13} /> Registration Window Settings
        </button>
        <button type="button" className={activeTab === 'carryforward' ? 'cf-btn-primary' : 'cf-btn-secondary'} onClick={() => setActiveTab('carryforward')} style={{ fontSize: '8.2pt', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          <FastForward size={13} /> Next-Semester Repeat Carry-Forward
        </button>
      </div>

      {/* TAB 1: SETTINGS */}
      {activeTab === 'settings' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '14px', backgroundColor: '#f8fafc', padding: '16px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
          <div style={{ backgroundColor: '#fff', padding: '14px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontWeight: 'bold', fontSize: '9pt', color: '#002147', marginBottom: '8px' }}>1. Student Portal Visibility</div>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '8.5pt', marginBottom: '10px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.reEsePortalActive)}
                disabled={busy}
                onChange={e => updateSettings({ reEsePortalActive: e.target.checked })}
              />
              Enable <strong>Backlogs</strong> tab for candidates
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '8.5pt', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={Boolean(cfg.reEseRegistrationOpen)}
                disabled={busy}
                onChange={e => updateSettings({ reEseRegistrationOpen: e.target.checked })}
              />
              Allow new Re-ESE Registrations (Open Window)
            </label>
          </div>

          <div style={{ backgroundColor: '#fff', padding: '14px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
            <div style={{ fontWeight: 'bold', fontSize: '9pt', color: '#002147', marginBottom: '8px' }}>2. Registration Cutoff &amp; Admit Note</div>
            <label style={{ fontSize: '8pt', color: '#475569', display: 'block', marginBottom: '4px' }}>Registration Deadline (Server Enforced)</label>
            <input type="datetime-local" className="cf-input" value={deadlineInput} onChange={e => setDeadlineInput(e.target.value)} style={{ fontSize: '8.5pt', marginBottom: '8px' }} />
            <label style={{ fontSize: '8pt', color: '#475569', display: 'block', marginBottom: '4px' }}>Admit Card Instructions Override (optional)</label>
            <textarea className="cf-input" rows={2} value={scheduleNote} onChange={e => setScheduleNote(e.target.value)} style={{ fontSize: '8pt', marginBottom: '8px' }} />
            <button
              type="button"
              className="cf-btn-primary"
              disabled={busy}
              onClick={() => updateSettings({
                reEseRegistrationDeadline: deadlineInput ? new Date(deadlineInput).toISOString() : null,
                reEseScheduleNote: scheduleNote
              })}
              style={{ fontSize: '8.2pt' }}
            >
              Save Deadline &amp; Notes
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: ROSTER */}
      {activeTab === 'roster' && (
        <div>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '9.5pt', color: '#002147' }}>Eligible for Supplementary Re-ESE ({elig.length})</h4>
          <div className="cf-table-wrap" style={{ marginBottom: '18px' }}>
            <table className="cf-table" style={{ width: '100%', fontSize: '8.3pt' }}>
              <thead>
                <tr style={{ backgroundColor: '#eef2f7' }}>
                  <th>Candidate</th>
                  <th>Course</th>
                  <th style={{ textAlign: 'center' }}>Frozen TA + MST</th>
                  <th style={{ textAlign: 'center' }}>Orig Score</th>
                  <th style={{ textAlign: 'center' }}>Min Raw ESE Needed (/100)</th>
                  <th style={{ textAlign: 'center' }}>Status / Action</th>
                </tr>
              </thead>
              <tbody>
                {elig.map(o => (
                  <tr key={`${o.permanentStudentKey}-${o.courseCode}`}>
                    <td>
                      <strong>{o.candidateName}</strong>
                      <div style={{ fontSize: '7.5pt', color: '#64748b', fontFamily: 'monospace' }}>{o.studentId}</div>
                    </td>
                    <td><strong>{o.courseCode}</strong> — {o.courseName}</td>
                    <td style={{ textAlign: 'center', fontFamily: 'monospace' }}>
                      {Number(o.frozenTa || 0).toFixed(2)} + {Number(o.frozenMst || 0).toFixed(2)} = <strong>{(Number(o.frozenTa || 0) + Number(o.frozenMst || 0)).toFixed(2)}</strong>
                    </td>
                    <td style={{ textAlign: 'center' }}>{Number(o.originalFinalScore || 0).toFixed(2)}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold', color: '#1d4ed8' }}>{Number(o.minRawEseNeeded || 40).toFixed(2)} / 100</td>
                    <td style={{ textAlign: 'center' }}>
                      {o.isRegistered ? (
                        <span style={{ color: '#166534', fontWeight: 'bold', fontSize: '7.8pt' }}>Registered ({o.registrationRefId})</span>
                      ) : (
                        <button type="button" className="cf-btn-secondary" disabled={busy} onClick={() => enrollMissedStudent(o.permanentStudentKey)} style={{ fontSize: '7.5pt', padding: '3px 8px' }}>
                          Enroll Student
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {elig.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: '16px' }}>No Re-ESE eligible theory failures recorded in {selectedSem}.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <h4 style={{ margin: '0 0 8px 0', fontSize: '9.5pt', color: '#92400e' }}>Direct Course Repeat Obligations ({reps.length})</h4>
          <div className="cf-table-wrap">
            <table className="cf-table" style={{ width: '100%', fontSize: '8.3pt' }}>
              <thead>
                <tr style={{ backgroundColor: '#fef3c7' }}>
                  <th>Candidate</th>
                  <th>Course</th>
                  <th style={{ textAlign: 'center' }}>Type</th>
                  <th style={{ textAlign: 'center' }}>Reason</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {reps.map(r => (
                  <tr key={`${r.permanentStudentKey}-${r.courseCode}-rep`}>
                    <td><strong>{r.candidateName}</strong> ({r.studentId})</td>
                    <td><strong>{r.courseCode}</strong> — {r.courseName}</td>
                    <td style={{ textAlign: 'center', textTransform: 'capitalize' }}>{r.courseType}</td>
                    <td>{r.reason}</td>
                    <td style={{ textAlign: 'center', fontWeight: 'bold' }}>{r.status} {r.targetSemesterCode ? `(${r.targetSemesterCode})` : ''}</td>
                  </tr>
                ))}
                {reps.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: '16px' }}>Zero course repeat obligations in {selectedSem}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: MARKS ENTRY & FINALIZE */}
      {activeTab === 'marks' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
            <div style={{ fontSize: '8.5pt', color: '#475569' }}>
              Enter new <strong>ESE Raw Marks (/100)</strong> for registered candidates. TA &amp; MST remain frozen from declared results; regular <code>ceil</code> grading applies.
            </div>
            <button
              type="button"
              className="cf-btn-primary"
              disabled={busy || regs.length === 0}
              onClick={finalizeAndSync}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', backgroundColor: '#059669', borderColor: '#047857' }}
            >
              <Send size={13} /> Finalize &amp; Sync Transcripts + Results
            </button>
          </div>

          {regs.map(reg => (
            <div key={reg.registrationRefId} style={{ marginBottom: '16px', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '14px', backgroundColor: '#f8fafc' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <strong style={{ color: '#002147', fontSize: '9.5pt' }}>{reg.candidateName} ({reg.studentId})</strong>
                  <span style={{ marginLeft: '10px', fontSize: '8pt', fontFamily: 'monospace', color: '#2c4273' }}>{reg.registrationRefId}</span>
                  {reg.finalizedAt && (
                    <span style={{ marginLeft: '8px', fontSize: '7.5pt', padding: '2px 7px', borderRadius: '8px', backgroundColor: '#dcfce7', color: '#166534', fontWeight: 'bold' }}>Finalized</span>
                  )}
                </div>
                <button type="button" className="cf-btn-primary" disabled={busy} onClick={() => saveStudentMarks(reg)} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8pt' }}>
                  <Save size={12} /> Save Candidate Marks
                </button>
              </div>

              <div className="cf-table-wrap">
                <table className="cf-table" style={{ width: '100%', fontSize: '8.3pt', backgroundColor: '#ffffff' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#eef2f7' }}>
                      <th>Course</th>
                      <th style={{ textAlign: 'center' }}>Frozen TA + MST</th>
                      <th style={{ textAlign: 'center', width: '120px' }}>New ESE (/100)</th>
                      <th style={{ textAlign: 'center', width: '70px' }}>Absent</th>
                      <th style={{ textAlign: 'center', width: '125px' }}>Counterfoil Ref</th>
                      <th style={{ textAlign: 'center' }}>Revised Score &amp; Grade</th>
                      <th style={{ textAlign: 'center' }}>40% Review / Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(reg.courses || []).map(c => {
                      const k = `${reg.registrationRefId}|${c.courseCode}`;
                      const d = marksDraft[k] || { newEseRaw: '', counterfoilCode: '', absent: false };
                      return (
                        <tr key={c.courseCode}>
                          <td><strong>{c.courseCode}</strong><div style={{ fontSize: '7.5pt', color: '#64748b' }}>{c.courseName}</div></td>
                          <td style={{ textAlign: 'center', fontFamily: 'monospace' }}>
                            {Number(c.frozenTa).toFixed(2)} + {Number(c.frozenMst).toFixed(2)}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              className="cf-input"
                              disabled={d.absent}
                              value={d.newEseRaw}
                              onChange={e => setMarksDraft(prev => ({ ...prev, [k]: { ...d, newEseRaw: e.target.value } }))}
                              style={{ textAlign: 'center', padding: '4px 6px', fontSize: '8.5pt' }}
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={Boolean(d.absent)}
                              onChange={e => setMarksDraft(prev => ({ ...prev, [k]: { ...d, absent: e.target.checked } }))}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="cf-input"
                              placeholder="CF-..."
                              value={d.counterfoilCode}
                              onChange={e => setMarksDraft(prev => ({ ...prev, [k]: { ...d, counterfoilCode: e.target.value } }))}
                              style={{ padding: '4px 6px', fontSize: '8pt' }}
                            />
                          </td>
                          <td style={{ textAlign: 'center', fontWeight: 'bold' }}>
                            {c.revisedFinalScore !== null && c.revisedFinalScore !== undefined
                              ? `${Number(c.revisedFinalScore).toFixed(2)} (${c.revisedGrade})`
                              : '—'}
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            {c.componentReviewStatus === 'pending_review' ? (
                              <div style={{ display: 'inline-flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'center' }}>
                                <button type="button" className="cf-btn-secondary" disabled={busy} onClick={() => resolveReview(reg.registrationRefId, c.courseCode, 'condoned_pass')} style={{ fontSize: '7.2pt', padding: '2px 6px', color: '#166534' }}>
                                  Condone Pass
                                </button>
                                <button type="button" className="cf-btn-secondary" disabled={busy} onClick={() => resolveReview(reg.registrationRefId, c.courseCode, 'failed_enforced')} style={{ fontSize: '7.2pt', padding: '2px 6px', color: '#991b1b' }}>
                                  Enforce Fail
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: '7.8pt', fontWeight: 'bold', color: c.revisedStatus === 'PASS' ? '#166534' : '#475569' }}>
                                {c.registrationStatus}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}

          {regs.length === 0 && (
            <div style={{ padding: '24px', textAlign: 'center', color: '#64748b', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              No Re-ESE candidate registrations submitted for {selectedSem} yet.
            </div>
          )}
        </div>
      )}

      {/* TAB 4: CARRY FORWARD */}
      {activeTab === 'carryforward' && (
        <div style={{ backgroundColor: '#f8fafc', padding: '18px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
          <h4 style={{ margin: '0 0 6px 0', color: '#002147' }}>Next-Semester Backlog Carry-Forward Wizard</h4>
          <p style={{ margin: '0 0 14px 0', fontSize: '8.5pt', color: '#475569', lineHeight: '1.5' }}>
            Promotes all pending <strong>REPEAT_COURSE</strong> items (Lab fails, ineligible Theory fails, failed Re-ESE attempts, and unregistered eligible students) from <strong>{selectedSem}</strong> into a target semester&apos;s repeat course roster so they auto-enroll when you switch databases.
          </p>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '8.5pt', fontWeight: 'bold' }}>Target Semester:</label>
            <input type="text" className="cf-input" value={targetCarrySem} onChange={e => setTargetCarrySem(e.target.value.toUpperCase())} style={{ width: '140px' }} />
            <button type="button" className="cf-btn-primary" disabled={busy || !targetCarrySem} onClick={carryForwardRepeats} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <FastForward size={14} /> Promote Pending Backlogs to {targetCarrySem}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
