import React, { useState } from 'react';
import { BookOpen, Layers, ChevronDown, ChevronRight, Lock, CheckSquare } from 'lucide-react';

export default function StepCoursesHistory({
  activeSemester,
  currentCourses = [],
  creditSummary = {},
  previousSemesters = [],
  cumulativeCgpa = null,
  coursesConfirmed,
  setCoursesConfirmed,
  contextLoading,
  errors = {}
}) {
  const [expandedSem, setExpandedSem] = useState(
    previousSemesters?.[0]?.semesterCode || null
  );

  const semTitle = activeSemester?.title || activeSemester?.semesterCode || 'Current Semester';
  const totalCredits = creditSummary?.totalCredits ?? currentCourses.reduce((a, c) => a + (Number(c.credits) || 0), 0);
  const regularCredits = creditSummary?.regularCredits ?? 0;
  const repeatCredits = creditSummary?.repeatCredits ?? 0;

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <BookOpen size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">4. Current Semester Courses &amp; Persistent Academic History</h3>
        </div>
        <span className="reg-pill-subtle">
          {semTitle} • {totalCredits} Total Credits
        </span>
      </div>

      {/* KPI Strip */}
      <div className="reg-kpi-grid">
        <div className="reg-kpi-tile">
          <span className="reg-kpi-label">ACTIVE TERM</span>
          <strong className="reg-kpi-value">{semTitle}</strong>
        </div>
        <div className="reg-kpi-tile">
          <span className="reg-kpi-label">COURSES ENROLLED</span>
          <strong className="reg-kpi-value">
            {currentCourses.length} ({creditSummary.theoryCount || 0} Theory, {creditSummary.labCount || 0} Lab)
          </strong>
        </div>
        <div className="reg-kpi-tile">
          <span className="reg-kpi-label">CREDIT BREAKDOWN</span>
          <strong className="reg-kpi-value">
            {totalCredits} Cr {repeatCredits > 0 ? `(${regularCredits} Reg + ${repeatCredits} Repeat)` : '(Regular)'}
          </strong>
        </div>
        <div className="reg-kpi-tile">
          <span className="reg-kpi-label">ARCHIVE CUMULATIVE CGPA</span>
          <strong className="reg-kpi-value">
            {typeof cumulativeCgpa === 'number' ? cumulativeCgpa.toFixed(2) : '—'}
          </strong>
        </div>
      </div>

      {/* Current Semester Assigned Courses */}
      <div className="reg-subcard">
        <div className="reg-subcard-title" style={{ justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BookOpen size={14} style={{ color: '#1e3a8a' }} />
            Active Semester Course Load ({activeSemester?.semesterCode || 'CURRENT'})
          </span>
          {contextLoading && <span style={{ fontSize: '8pt', color: '#64748b' }}>Syncing catalog...</span>}
        </div>

        <div className="reg-table-wrap">
          <table className="reg-table">
            <thead>
              <tr>
                <th style={{ width: '48px', textAlign: 'center' }}>Sr.</th>
                <th style={{ width: '115px' }}>Course Code</th>
                <th>Course Title</th>
                <th style={{ width: '80px', textAlign: 'center' }}>Type</th>
                <th style={{ width: '75px', textAlign: 'center' }}>Credits</th>
                <th style={{ width: '165px' }}>Assessment Mode</th>
                <th style={{ width: '135px', textAlign: 'center' }}>Category</th>
              </tr>
            </thead>
            <tbody>
              {currentCourses.length > 0 ? currentCourses.map((c, idx) => (
                <tr key={c.courseCode || idx}>
                  <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                  <td style={{ fontWeight: 700, color: '#0f172a' }}>{c.courseCode}</td>
                  <td>{c.courseName}</td>
                  <td style={{ textAlign: 'center', textTransform: 'capitalize' }}>
                    <span className="reg-pill-neutral">{c.courseType || 'theory'}</span>
                  </td>
                  <td style={{ textAlign: 'center', fontWeight: 600 }}>{c.credits}</td>
                  <td style={{ fontSize: '8.5pt', color: '#475569' }}>{c.examMode || 'Written Counterfoil (WF)'}</td>
                  <td style={{ textAlign: 'center' }}>
                    {c.isRepeatCourse ? (
                      <span className="reg-pill-warn">
                        Repeat ({c.originSemesterCode || 'Backlog'})
                      </span>
                    ) : (
                      <span className="reg-pill-subtle">Regular</span>
                    )}
                  </td>
                </tr>
              )) : (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: '14px' }}>
                    No courses assigned yet for the active semester.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Previous Semesters Persistent Archive History */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <Layers size={14} style={{ color: '#1e3a8a' }} />
          <span>Previous Semesters Academic Record (Persistent Archive)</span>
        </div>

        {previousSemesters.length === 0 ? (
          <div style={{ padding: '12px', fontSize: '8.8pt', color: '#64748b', background: '#f8fafc', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
            No prior completed semester records found in the persistent archive. Your current term will initialize your cumulative academic record.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {previousSemesters.map((sem) => {
              const isOpen = expandedSem === sem.semesterCode;
              return (
                <div key={sem.semesterCode} className="reg-archive-sem-box">
                  <button
                    type="button"
                    className="reg-archive-sem-trigger"
                    onClick={() => setExpandedSem(isOpen ? null : sem.semesterCode)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      <strong style={{ color: '#0f172a', fontSize: '9.5pt' }}>
                        {sem.academicTerm || sem.semesterCode}
                      </strong>
                      <span className="reg-pill-neutral">{sem.semesterCode}</span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '8.5pt', color: '#475569' }}>
                        Credits: <strong>{sem.creditsEarned !== null ? `${sem.creditsEarned} / ${sem.creditsRegistered}` : `${sem.creditsRegistered} Registered`}</strong>
                      </span>
                      <span style={{ fontSize: '8.5pt', color: '#475569' }}>
                        SGPA: <strong>{sem.released && sem.sgpa !== null ? Number(sem.sgpa).toFixed(2) : 'Pending'}</strong>
                      </span>
                      {sem.released ? (
                        <span className={sem.statusLabel === 'PASS' ? 'reg-pill-success' : 'reg-pill-warn'}>
                          {sem.statusLabel}
                        </span>
                      ) : (
                        <span className="reg-pill-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Lock size={11} /> {sem.statusLabel}
                        </span>
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="reg-table-wrap" style={{ borderTop: '1px solid #e2e8f0' }}>
                      <table className="reg-table">
                        <thead>
                          <tr>
                            <th style={{ width: '115px' }}>Code</th>
                            <th>Course Title</th>
                            <th style={{ width: '80px', textAlign: 'center' }}>Type</th>
                            <th style={{ width: '75px', textAlign: 'center' }}>Credits</th>
                            <th style={{ width: '95px', textAlign: 'center' }}>Grade</th>
                            <th style={{ width: '130px', textAlign: 'center' }}>Result Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(sem.courses || []).map((course, cIdx) => (
                            <tr key={course.courseCode || cIdx}>
                              <td style={{ fontWeight: 600 }}>{course.courseCode}</td>
                              <td>{course.courseName}</td>
                              <td style={{ textAlign: 'center', textTransform: 'capitalize' }}>{course.courseType}</td>
                              <td style={{ textAlign: 'center' }}>{course.credits}</td>
                              <td style={{ textAlign: 'center', fontWeight: 600 }}>
                                {sem.released ? course.grade : 'Pending'}
                              </td>
                              <td style={{ textAlign: 'center' }}>
                                {sem.released ? (
                                  <span className={course.status === 'PASS' ? 'reg-pill-success' : 'reg-pill-warn'}>
                                    {course.status}
                                  </span>
                                ) : (
                                  <span className="reg-pill-neutral">Pending Declaration</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Mandatory Course Confirmation */}
      <label className={`reg-checkbox-banner ${errors.coursesConfirmed ? 'has-error' : ''}`}>
        <input
          type="checkbox"
          checked={Boolean(coursesConfirmed)}
          onChange={e => setCoursesConfirmed(e.target.checked)}
        />
        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <CheckSquare size={14} style={{ color: '#1e3a8a', flexShrink: 0 }} />
          I have verified my active semester courses, total credit load ({totalCredits} credits), and persistent archive records above.
        </span>
      </label>
      {errors.coursesConfirmed && <span className="reg-field-err">{errors.coursesConfirmed}</span>}
    </div>
  );
}
