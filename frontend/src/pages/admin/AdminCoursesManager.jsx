import React, { useState, useEffect } from 'react';
import {
  BookOpen, Plus, Save, CheckCircle, AlertTriangle, RefreshCw,
  Layers, Link2, RotateCcw, Calendar, Archive, Trash2, Users
} from 'lucide-react';
import { API_BASE } from '../../config';

export default function AdminCoursesManager({ onCatalogUpdated }) {
  const [activeTab, setActiveTab] = useState('courses'); // 'courses' | 'repeats' | 'linking'
  const [semesters, setSemesters] = useState([]);
  const [activeSemesterCode, setActiveSemesterCode] = useState('SEM-1');
  const [selectedSemesterCode, setSelectedSemesterCode] = useState('SEM-1');
  const [courses, setCourses] = useState([]);
  const [repeatData, setRepeatData] = useState({ assignments: [], historicalFailures: [] });
  const [linkData, setLinkData] = useState({ candidates: [], archiveTranscripts: [] });
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Semester form
  const [semForm, setSemForm] = useState({
    semesterCode: '',
    title: '',
    semesterNumber: 2,
    academicYear: '2026',
    isActive: false
  });

  // Course form
  const [courseForm, setCourseForm] = useState({
    courseCode: '',
    courseName: '',
    courseType: 'theory',
    credits: 4,
    taMaxWeight: 20,
    mstMaxWeight: 30,
    eseMaxWeight: 50,
    passingScore: 60,
    componentMinPercent: 40,
    kataTrack: 'none',
    examMode: 'Written Counterfoil (WF)',
    order: 1,
    isActive: true
  });

  // Manual Repeat form
  const [repeatForm, setRepeatForm] = useState({
    permanentStudentKey: '',
    candidateName: '',
    courseCode: '',
    originSemesterCode: 'SEM-1',
    targetSemesterCode: 'SEM-2',
    obligationType: 'REPEAT_COURSE',
    reason: ''
  });

  // Archive Link Selection State per candidate
  const [selectedArchiveKeyByCand, setSelectedArchiveKeyByCand] = useState({});

  const loadAll = async (semCodeOverride = null) => {
    setLoading(true);
    try {
      const semRes = await fetch(`${API_BASE}/courses/semesters`);
      const semJson = await semRes.json();
      const sems = semJson.semesters || [];
      const activeCode = semJson.activeSemesterCode || 'SEM-1';
      setSemesters(sems);
      setActiveSemesterCode(activeCode);

      const targetSem = semCodeOverride || selectedSemesterCode || activeCode;
      if (!semCodeOverride && !selectedSemesterCode) setSelectedSemesterCode(targetSem);

      const [cRes, repRes, lnkRes] = await Promise.all([
        fetch(`${API_BASE}/courses/catalog?semesterCode=${encodeURIComponent(targetSem)}&includeInactive=true`),
        fetch(`${API_BASE}/admin/courses/repeat-obligations?targetSemesterCode=${encodeURIComponent(targetSem)}`),
        fetch(`${API_BASE}/admin/courses/archive-links`)
      ]);

      const [cJson, repJson, lnkJson] = await Promise.all([cRes.json(), repRes.json(), lnkRes.json()]);
      if (cJson?.courses) setCourses(cJson.courses);
      if (repJson?.success) setRepeatData({ assignments: repJson.assignments || [], historicalFailures: repJson.historicalFailures || [] });
      if (lnkJson?.success) {
        setLinkData({ candidates: lnkJson.candidates || [], archiveTranscripts: lnkJson.archiveTranscripts || [] });
        const initSel = {};
        (lnkJson.candidates || []).forEach(c => {
          initSel[c.candidateId] = c.archiveStudentKey || '';
        });
        setSelectedArchiveKeyByCand(initSel);
      }
    } catch (e) {
      setNotice({ type: 'error', text: `Failed to load catalog data: ${e.message}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (selectedSemesterCode) loadAll(selectedSemesterCode);
  }, [selectedSemesterCode]);

  const handleSaveSemester = async (e) => {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/courses/semesters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(semForm)
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save semester');
      setNotice({ type: 'success', text: `Semester ${data.semester.semesterCode} saved.` });
      setSemForm({ semesterCode: '', title: '', semesterNumber: (semesters.length + 1), academicYear: '2026', isActive: false });
      await loadAll(data.semester.semesterCode);
      setSelectedSemesterCode(data.semester.semesterCode);
      if (onCatalogUpdated) onCatalogUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleActivateSemester = async (code) => {
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/courses/semesters/activate/${encodeURIComponent(code)}`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Activation failed');
      setNotice({ type: 'success', text: `Active portal semester switched to ${code}.` });
      await loadAll(code);
      if (onCatalogUpdated) onCatalogUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleSaveCourse = async (e) => {
    e.preventDefault();
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/courses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...courseForm, semesterCode: selectedSemesterCode })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save course');
      setNotice({ type: 'success', text: `Course ${data.course.courseCode} saved in ${selectedSemesterCode}.` });
      setCourseForm({
        courseCode: '',
        courseName: '',
        courseType: 'theory',
        credits: 4,
        taMaxWeight: 20,
        mstMaxWeight: 30,
        eseMaxWeight: 50,
        passingScore: 60,
        componentMinPercent: 40,
        kataTrack: 'none',
        examMode: 'Written Counterfoil (WF)',
        order: courses.length + 1,
        isActive: true
      });
      await loadAll(selectedSemesterCode);
      if (onCatalogUpdated) onCatalogUpdated();
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleAssignRepeat = async (payload) => {
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/courses/repeat-assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          targetSemesterCode: payload.targetSemesterCode || selectedSemesterCode,
          status: 'assigned'
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to assign repeat course');
      setNotice({ type: 'success', text: `Repeat assignment saved for ${data.assignment.studentId} (${data.assignment.courseCode}).` });
      await loadAll(selectedSemesterCode);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleRemoveRepeat = async (id) => {
    try {
      const res = await fetch(`${API_BASE}/admin/courses/repeat-assignments/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to remove repeat assignment');
      await loadAll(selectedSemesterCode);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  const handleLinkCandidate = async (candidateId, permanentStudentKey) => {
    if (!permanentStudentKey) return;
    setNotice({ type: '', text: '' });
    try {
      const res = await fetch(`${API_BASE}/admin/courses/archive-links/link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ candidateId, permanentStudentKey })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to link candidate');
      setNotice({ type: 'success', text: `Linked candidate to persistent transcript key ${permanentStudentKey}.` });
      await loadAll(selectedSemesterCode);
    } catch (err) {
      setNotice({ type: 'error', text: err.message });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontSize: '14pt', color: '#002147', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={18} style={{ color: '#3b5998' }} />
              <span>Dynamic Courses, Semesters &amp; Persistent Identity Manager</span>
            </h2>
            <p style={{ fontSize: '8.5pt', color: '#475569', margin: '4px 0 0 0' }}>
              Stored in persistent archive DB (<code>bics_transcripts_archive</code>) so semesters, courses, student transcript links &amp; repeat obligations survive <code>/test → /sem2</code> transitions.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#334155' }}>Working Semester:</label>
            <select
              className="cf-input"
              style={{ width: 'auto', minWidth: '180px', margin: 0, fontWeight: 'bold' }}
              value={selectedSemesterCode}
              onChange={(e) => setSelectedSemesterCode(e.target.value)}
            >
              {semesters.map(s => (
                <option key={s.semesterCode} value={s.semesterCode}>
                  {s.title} ({s.semesterCode}){s.semesterCode === activeSemesterCode ? ' ★ Active' : ''}{s.isArchived ? ' [Archived]' : ''}
                </option>
              ))}
            </select>
            <button type="button" className="cf-btn-secondary" onClick={() => loadAll(selectedSemesterCode)} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '8.5pt' }}>
              <RefreshCw size={13} className={loading ? 'spin-smooth' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {notice.text && (
          <div className={`cf-alert ${notice.type === 'error' ? 'cf-alert-error' : 'cf-alert-success'}`} style={{ marginTop: '12px', fontSize: '8.5pt' }}>
            {notice.text}
          </div>
        )}

        <div style={{ display: 'flex', gap: '8px', marginTop: '14px', flexWrap: 'wrap' }}>
          {[
            { id: 'courses', label: `Semesters & Courses (${courses.length})`, icon: Layers },
            { id: 'repeats', label: `Repeat Courses & Failures (${repeatData.assignments.length})`, icon: RotateCcw },
            { id: 'linking', label: `Candidate Transcript Linking (${linkData.candidates.length})`, icon: Link2 }
          ].map(t => {
            const Icon = t.icon;
            const isAct = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                style={{
                  padding: '6px 14px',
                  fontSize: '8.5pt',
                  fontWeight: isAct ? 'bold' : 'normal',
                  borderRadius: '5px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: isAct ? '#eff6ff' : '#ffffff',
                  color: isAct ? '#1d4ed8' : '#475569',
                  border: `1px solid ${isAct ? '#93c5fd' : '#cbd5e1'}`,
                  cursor: 'pointer'
                }}
              >
                <Icon size={14} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: SEMESTERS & COURSE CATALOG */}
      {activeTab === 'courses' && (
        <>
          <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
            <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Calendar size={16} style={{ color: '#3b5998' }} />
              <span>Semesters Configuration</span>
            </div>
            <div className="cf-table-container" style={{ marginBottom: '14px' }}>
              <table className="cf-table" style={{ fontSize: '8.5pt' }}>
                <thead>
                  <tr>
                    <th>Semester Code</th>
                    <th>Title</th>
                    <th>Number</th>
                    <th>Year</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {semesters.map(s => (
                    <tr key={s.semesterCode}>
                      <td style={{ fontWeight: 'bold', fontFamily: 'monospace' }}>{s.semesterCode}</td>
                      <td>{s.title}</td>
                      <td>{s.semesterNumber}</td>
                      <td>{s.academicYear}</td>
                      <td>
                        {s.semesterCode === activeSemesterCode ? (
                          <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '4px', fontSize: '7.5pt', fontWeight: 'bold' }}>ACTIVE PORTAL TERM</span>
                        ) : (
                          <span style={{ backgroundColor: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '4px', fontSize: '7.5pt' }}>
                            {s.isArchived ? 'ARCHIVED' : 'INACTIVE'}
                          </span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button type="button" className="cf-btn-secondary" style={{ fontSize: '7.5pt', padding: '2px 8px' }} onClick={() => setSelectedSemesterCode(s.semesterCode)}>
                            Inspect
                          </button>
                          {s.semesterCode !== activeSemesterCode && (
                            <button type="button" className="cf-btn-primary" style={{ fontSize: '7.5pt', padding: '2px 8px' }} onClick={() => handleActivateSemester(s.semesterCode)}>
                              Set Active
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleSaveSemester} style={{ backgroundColor: '#f8fafc', padding: '12px', borderRadius: '6px', border: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', alignItems: 'end' }}>
              <div>
                <label className="cf-label">Semester Code</label>
                <input className="cf-input" placeholder="e.g. SEM-2" value={semForm.semesterCode} onChange={e => setSemForm({ ...semForm, semesterCode: e.target.value.toUpperCase() })} required />
              </div>
              <div>
                <label className="cf-label">Display Title</label>
                <input className="cf-input" placeholder="e.g. Semester II" value={semForm.title} onChange={e => setSemForm({ ...semForm, title: e.target.value })} required />
              </div>
              <div>
                <label className="cf-label">Order #</label>
                <input type="number" className="cf-input" value={semForm.semesterNumber} onChange={e => setSemForm({ ...semForm, semesterNumber: Number(e.target.value) })} />
              </div>
              <div>
                <label className="cf-label">Academic Year</label>
                <input className="cf-input" value={semForm.academicYear} onChange={e => setSemForm({ ...semForm, academicYear: e.target.value })} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', paddingBottom: '8px' }}>
                <input type="checkbox" id="semActiveChk" checked={semForm.isActive} onChange={e => setSemForm({ ...semForm, isActive: e.target.checked })} />
                <label htmlFor="semActiveChk" style={{ fontSize: '8.5pt', fontWeight: 'bold' }}>Activate Immediately</label>
              </div>
              <button type="submit" className="cf-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', justifyContent: 'center' }}>
                <Plus size={14} /> Add / Update Semester
              </button>
            </form>
          </div>

          <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
            <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BookOpen size={16} style={{ color: '#3b5998' }} />
              <span>Courses for {selectedSemesterCode}</span>
            </div>

            <div className="cf-table-container" style={{ marginBottom: '16px' }}>
              <table className="cf-table" style={{ fontSize: '8.5pt' }}>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Course Code</th>
                    <th>Course Name</th>
                    <th>Type</th>
                    <th>Credits</th>
                    <th>Weights (TA/MST/ESE)</th>
                    <th>Pass / Min %</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.map(c => (
                    <tr key={c.courseCode} style={{ opacity: c.isActive === false ? 0.55 : 1 }}>
                      <td>{c.order}</td>
                      <td style={{ fontWeight: 'bold', fontFamily: 'monospace' }}>{c.courseCode}</td>
                      <td>{c.courseName}</td>
                      <td style={{ textTransform: 'uppercase', fontSize: '7.5pt', fontWeight: 'bold' }}>{c.courseType}</td>
                      <td style={{ fontWeight: 'bold' }}>{c.credits}</td>
                      <td>{c.taMaxWeight} / {c.mstMaxWeight} / {c.eseMaxWeight}</td>
                      <td>&ge; {c.passingScore} | {c.componentMinPercent}% min</td>
                      <td>
                        <button
                          type="button"
                          className="cf-btn-secondary"
                          style={{ fontSize: '7.5pt', padding: '2px 8px' }}
                          onClick={() => setCourseForm({
                            courseCode: c.courseCode,
                            courseName: c.courseName,
                            courseType: c.courseType,
                            credits: c.credits,
                            taMaxWeight: c.taMaxWeight,
                            mstMaxWeight: c.mstMaxWeight,
                            eseMaxWeight: c.eseMaxWeight,
                            passingScore: c.passingScore,
                            componentMinPercent: c.componentMinPercent,
                            kataTrack: c.kataTrack || 'none',
                            examMode: c.examMode || '',
                            order: c.order || 1,
                            isActive: c.isActive !== false
                          })}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                  {courses.length === 0 && (
                    <tr><td colSpan={8} style={{ textAlign: 'center', color: '#64748b', padding: '16px' }}>No courses added for {selectedSemesterCode} yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <form onSubmit={handleSaveCourse} style={{ backgroundColor: '#f8fafc', padding: '14px', borderRadius: '6px', border: '1px solid #cbd5e1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', alignItems: 'end' }}>
              <div>
                <label className="cf-label">Course Code</label>
                <input className="cf-input" placeholder="e.g. R526CS05T" value={courseForm.courseCode} onChange={e => setCourseForm({ ...courseForm, courseCode: e.target.value.toUpperCase() })} required />
              </div>
              <div style={{ gridColumn: 'span 2' }}>
                <label className="cf-label">Course Name</label>
                <input className="cf-input" placeholder="e.g. Data Structures" value={courseForm.courseName} onChange={e => setCourseForm({ ...courseForm, courseName: e.target.value })} required />
              </div>
              <div>
                <label className="cf-label">Course Type</label>
                <select
                  className="cf-input"
                  value={courseForm.courseType}
                  onChange={e => {
                    const tp = e.target.value;
                    setCourseForm({
                      ...courseForm,
                      courseType: tp,
                      credits: tp === 'lab' ? 2 : 4,
                      taMaxWeight: tp === 'lab' ? 40 : 20,
                      mstMaxWeight: tp === 'lab' ? 20 : 30,
                      eseMaxWeight: tp === 'lab' ? 40 : 50,
                      examMode: tp === 'lab' ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)'
                    });
                  }}
                >
                  <option value="theory">Theory (4 Cr Default)</option>
                  <option value="lab">Lab (2 Cr Default)</option>
                </select>
              </div>
              <div>
                <label className="cf-label">Credits</label>
                <input type="number" step="0.5" className="cf-input" value={courseForm.credits} onChange={e => setCourseForm({ ...courseForm, credits: Number(e.target.value) })} required />
              </div>
              <div>
                <label className="cf-label">TA Max Weight</label>
                <input type="number" className="cf-input" value={courseForm.taMaxWeight} onChange={e => setCourseForm({ ...courseForm, taMaxWeight: Number(e.target.value) })} />
              </div>
              <div>
                <label className="cf-label">MST Max Weight</label>
                <input type="number" className="cf-input" value={courseForm.mstMaxWeight} onChange={e => setCourseForm({ ...courseForm, mstMaxWeight: Number(e.target.value) })} />
              </div>
              <div>
                <label className="cf-label">ESE Max Weight</label>
                <input type="number" className="cf-input" value={courseForm.eseMaxWeight} onChange={e => setCourseForm({ ...courseForm, eseMaxWeight: Number(e.target.value) })} />
              </div>
              <div>
                <label className="cf-label">Display Order</label>
                <input type="number" className="cf-input" value={courseForm.order} onChange={e => setCourseForm({ ...courseForm, order: Number(e.target.value) })} />
              </div>
              <div>
                <label className="cf-label">Kata Track</label>
                <select className="cf-input" value={courseForm.kataTrack} onChange={e => setCourseForm({ ...courseForm, kataTrack: e.target.value })}>
                  <option value="none">None</option>
                  <option value="shin">Shin (C++)</option>
                  <option value="forma">Forma (Web)</option>
                </select>
              </div>
              <button type="submit" className="cf-btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', justifyContent: 'center' }}>
                <Save size={14} /> Save Course
              </button>
            </form>
          </div>
        </>
      )}

      {/* TAB 2: REPEAT COURSES & HISTORICAL FAILURES */}
      {activeTab === 'repeats' && (
        <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
          <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <RotateCcw size={16} style={{ color: '#3b5998' }} />
            <span>Persistent Repeat Courses &amp; Re-Exam Obligations</span>
          </div>

          <h4 style={{ fontSize: '9.5pt', color: '#002147', margin: '0 0 8px 0' }}>
            Declared Repeat Enrollments ({repeatData.assignments.length})
          </h4>
          <div className="cf-table-container" style={{ marginBottom: '18px' }}>
            <table className="cf-table" style={{ fontSize: '8.5pt' }}>
              <thead>
                <tr>
                  <th>Student Key / ID</th>
                  <th>Candidate Name</th>
                  <th>Course</th>
                  <th>Origin → Target Sem</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {repeatData.assignments.map(r => (
                  <tr key={r._id || `${r.permanentStudentKey}-${r.courseCode}`}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{r.permanentStudentKey}</td>
                    <td>{r.candidateName}</td>
                    <td><strong>{r.courseCode}</strong> — {r.courseName} ({r.credits} Cr)</td>
                    <td>{r.originSemesterCode} → <strong>{r.targetSemesterCode || 'Unassigned'}</strong></td>
                    <td><span style={{ fontSize: '7.5pt', fontWeight: 'bold', color: r.obligationType === 'ELIGIBLE_REPEAT_ESE' ? '#0369a1' : '#991b1b' }}>{r.obligationType}</span></td>
                    <td><span style={{ fontSize: '7.5pt', fontWeight: 'bold', padding: '2px 6px', borderRadius: '4px', backgroundColor: '#f1f5f9' }}>{r.status}</span></td>
                    <td>
                      <div style={{ display: 'flex', gap: '5px' }}>
                        {r.status === 'pending' && (
                          <button type="button" className="cf-btn-primary" style={{ fontSize: '7.5pt', padding: '2px 8px' }} onClick={() => handleAssignRepeat({ ...r, targetSemesterCode: selectedSemesterCode })}>
                            Enroll in {selectedSemesterCode}
                          </button>
                        )}
                        <button type="button" className="cf-btn-secondary" style={{ fontSize: '7.5pt', padding: '2px 8px', color: '#dc2626' }} onClick={() => handleRemoveRepeat(r._id)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {repeatData.assignments.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: '14px' }}>No repeat assignments recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>

          <h4 style={{ fontSize: '9.5pt', color: '#002147', margin: '0 0 8px 0' }}>Declare Manual Repeat Course Assignment</h4>
          <div style={{ backgroundColor: '#f8fafc', padding: '12px', borderRadius: '6px', border: '1px solid #cbd5e1', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', alignItems: 'end' }}>
            <div>
              <label className="cf-label">Permanent Student ID / Key</label>
              <input className="cf-input" placeholder="e.g. 2026001" value={repeatForm.permanentStudentKey} onChange={e => setRepeatForm({ ...repeatForm, permanentStudentKey: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <label className="cf-label">Candidate Name</label>
              <input className="cf-input" placeholder="Candidate Name" value={repeatForm.candidateName} onChange={e => setRepeatForm({ ...repeatForm, candidateName: e.target.value })} />
            </div>
            <div>
              <label className="cf-label">Course Code</label>
              <input className="cf-input" placeholder="e.g. R526CS02L" value={repeatForm.courseCode} onChange={e => setRepeatForm({ ...repeatForm, courseCode: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <label className="cf-label">Origin Semester</label>
              <input className="cf-input" value={repeatForm.originSemesterCode} onChange={e => setRepeatForm({ ...repeatForm, originSemesterCode: e.target.value.toUpperCase() })} />
            </div>
            <div>
              <label className="cf-label">Target Semester</label>
              <input className="cf-input" value={repeatForm.targetSemesterCode} onChange={e => setRepeatForm({ ...repeatForm, targetSemesterCode: e.target.value.toUpperCase() })} />
            </div>
            <button type="button" className="cf-btn-primary" onClick={() => handleAssignRepeat(repeatForm)}>
              Declare Repeat Enrollment
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: PERSISTENT CANDIDATE TRANSCRIPT LINKING */}
      {activeTab === 'linking' && (
        <div className="cf-card" style={{ borderColor: '#cbd5e1' }}>
          <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link2 size={16} style={{ color: '#3b5998' }} />
            <span>Link Operational Candidates to Persistent Transcript Archive</span>
          </div>
          <p style={{ fontSize: '8.5pt', color: '#475569', marginTop: 0 }}>
            Links newly registered candidates or changed usernames in the current semester DB to their permanent record in <code>bics_transcripts_archive</code> so historical results, CGPA, and repeat records never get orphaned.
          </p>
          <div className="cf-table-container">
            <table className="cf-table" style={{ fontSize: '8.5pt' }}>
              <thead>
                <tr>
                  <th>Student ID / Username</th>
                  <th>Candidate Name</th>
                  <th>Email</th>
                  <th>Archive Link Status</th>
                  <th>Target Persistent Record</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {linkData.candidates.map(c => (
                  <tr key={c.candidateId}>
                    <td>
                      <strong style={{ fontFamily: 'monospace' }}>{c.studentId || '—'}</strong>
                      <div style={{ fontSize: '7.5pt', color: '#64748b' }}>@{c.username}</div>
                    </td>
                    <td>{c.name}</td>
                    <td style={{ fontSize: '8pt', color: '#475569' }}>{c.email || '—'}</td>
                    <td>
                      {c.archiveStudentKey ? (
                        <span style={{ backgroundColor: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '4px', fontSize: '7.5pt', fontWeight: 'bold' }}>
                          LINKED ({c.archiveStudentKey} • {c.semestersCount} sem)
                        </span>
                      ) : (
                        <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '4px', fontSize: '7.5pt', fontWeight: 'bold' }}>
                          UNLINKED {c.suggestedMatches?.length > 0 ? `(Match: ${c.suggestedMatches[0].permanentStudentKey})` : ''}
                        </span>
                      )}
                    </td>
                    <td>
                      <select
                        className="cf-input"
                        style={{ margin: 0, fontSize: '8pt', padding: '4px 6px' }}
                        value={selectedArchiveKeyByCand[c.candidateId] || ''}
                        onChange={e => setSelectedArchiveKeyByCand(prev => ({ ...prev, [c.candidateId]: e.target.value }))}
                      >
                        <option value="">-- Select Persistent Record (or use own ID) --</option>
                        {c.studentId && <option value={String(c.studentId).toUpperCase()}>Create / Sync Key: {String(c.studentId).toUpperCase()}</option>}
                        {linkData.archiveTranscripts.map(t => (
                          <option key={t.permanentStudentKey} value={t.permanentStudentKey}>
                            {t.permanentStudentKey} — {t.candidateName} ({t.semestersCount} sem, CGPA {Number(t.cumulativeCgpa || 0).toFixed(2)})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="cf-btn-primary"
                        style={{ fontSize: '7.5pt', padding: '4px 10px' }}
                        disabled={!selectedArchiveKeyByCand[c.candidateId]}
                        onClick={() => handleLinkCandidate(c.candidateId, selectedArchiveKeyByCand[c.candidateId])}
                      >
                        Link Record
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
