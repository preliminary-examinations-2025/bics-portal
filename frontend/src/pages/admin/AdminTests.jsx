import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ClipboardList, ShieldAlert, FileEdit, Plus, Loader2, Lock, Check, Upload, HelpCircle, GraduationCap, AlertTriangle, X, RefreshCw, UploadCloud } from 'lucide-react';
import RichText from '../../components/RichText';
import Editor from '@monaco-editor/react';
import { API_BASE } from '../../config';
import { calculateMccQuestionScore } from '../../utils/mccScoring';

export const DEFAULT_ACADEMIC_COURSES = [
  { code: "R526CS01T", name: "Introduction to Computer Science", type: "theory" },
  { code: "R526CS02T", name: "Programming Fundamentals with C++", type: "theory" },
  { code: "R526CS03T", name: "Basics of Web Development", type: "theory" },
  { code: "R526CS04T", name: "Mathematical Thinking", type: "theory" },
  { code: "R526CS02L", name: "Programming Fundamentals with C++ Lab", type: "lab" },
  { code: "R526CS03L", name: "Basics of Web Development Lab", type: "lab" }
];

export default function AdminTests({
  showModalAlert,
  showModalConfirm,
  systemConfig,
  handleToggleSetting,
  adminMessage,
  adminError,
  adminTests = [],
  fetchExamSubmissions,
  fetchAdminTests,
  fetchStudentActiveTests,
  handleCreateTest,
  handleEditTest,
  handleDeleteTest,
  showTestCreator,
  setShowTestCreator,
  creatorStep,
  setCreatorStep,
  editingQuestionIdx,
  setEditingQuestionIdx,
  editingTestConfigId,
  setEditingTestConfigId,
  newExamTitle,
  setNewExamTitle,
  newExamCourse,
  setNewExamCourse,
  newExamCourseCode,
  setNewExamCourseCode,
  newExamMarks,
  setNewExamMarks,
  newExamInstructions,
  setNewExamInstructions,
  newExamDuration,
  setNewExamDuration,
  newExamStart,
  setNewExamStart,
  newExamEnd,
  setNewExamEnd,
  newExamQuestions,
  setNewExamQuestions,
  newExamEnableAiEvaluation,
  setNewExamEnableAiEvaluation,
  newExamEnablePartialCredit,
  setNewExamEnablePartialCredit,
  imageUploadingIdx,
  handleUploadQuestionImage,
  adminExamSubmissions = [],
  selectedExamSubmission,
  setSelectedExamSubmission,
  adminGradingCodingScore,
  setAdminGradingCodingScore,
  adminGradingFeedback,
  setAdminGradingFeedback,
  adminGradingAnswers,
  setAdminGradingAnswers,
  codingEvaluationResults,
  setCodingEvaluationResults,
  handleSaveEvaluation,
  setAdminReevalStatus,
  setAdminReevalResolutionFeedback,
  adminReevalStatus,
  adminReevalResolutionFeedback,
  adminActiveWebTabs = {},
  setAdminActiveWebTabs,
  runAdminCodeVerification,
  markQuestionManuallyEdited,
  resetManualEditedFlags,
  view,
  academicCourses = []
}) {
  const availableCoursesList = (Array.isArray(academicCourses) && academicCourses.length > 0)
    ? academicCourses.map(c => ({ code: c.code || c.courseCode, name: c.name || c.courseName, type: c.type || c.courseType || 'theory' }))
    : DEFAULT_ACADEMIC_COURSES;
  const [isRefreshingSubmissions, setIsRefreshingSubmissions] = useState(false);

  const handleRefreshSubmissions = async (testId) => {
    if (isRefreshingSubmissions) return;
    setIsRefreshingSubmissions(true);
    const start = Date.now();
    try {
      if (fetchExamSubmissions && testId) {
        await fetchExamSubmissions(testId);
      }
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed < 600) await new Promise(r => setTimeout(r, 600 - elapsed));
      setIsRefreshingSubmissions(false);
    }
  };

  useEffect(() => {
    if (!selectedExamSubmission) return;
    const origOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSelectedExamSubmission(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = origOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedExamSubmission, setSelectedExamSubmission]);

  const triggerAlert = (title, msg) => {
    if (showModalAlert) showModalAlert(title, msg);
    else alert(`${title}: ${msg}`);
  };

  const triggerConfirm = (title, msg, onConfirm) => {
    if (showModalConfirm) showModalConfirm(title, msg, onConfirm);
    else if (window.confirm(msg)) onConfirm();
  };
  return (
    <div>
              <h2 style={{ fontSize: '18pt', color: '#002147', marginBottom: '20px' }}>Exam &amp; Tests Manager</h2>
              {adminMessage && <div className="cf-alert cf-alert-success">{adminMessage}</div>}
              {adminError && <div className="cf-alert cf-alert-error">{adminError}</div>}

              {/* ADMIN - ONLINE TEST CREATOR & BUILDER */}
              <div className="cf-card">
                <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginRight: 'auto' }}>
                    <ClipboardList size={18} style={{ color: '#3b82f6' }} />
                    <span>Online Test Configurations Manager</span>
                  </div>
                  {handleToggleSetting && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '9pt', fontWeight: 'bold' }}>
                      <span style={{ color: systemConfig?.devModeActive ? '#d97706' : '#64748b' }}>
                        Dev Mode (Skip 1m wait &amp; 3-strike kick):
                      </span>
                      <label className="switch" style={{ transform: 'scale(0.85)', margin: 0 }}>
                        <input
                          type="checkbox"
                          checked={!!systemConfig?.devModeActive}
                          onChange={e => handleToggleSetting('devModeActive', e.target.checked)}
                        />
                        <span className="slider"></span>
                      </label>
                      {systemConfig?.devModeActive && (
                        <span style={{ backgroundColor: '#fef3c7', color: '#b45309', border: '1px solid #fde68a', padding: '2px 6px', borderRadius: '4px', fontSize: '7.5pt' }}>
                          ACTIVE
                        </span>
                      )}
                    </div>
                  )}
                </div>
                
                {/* Active Test Configurations */}
                <h4 style={{ color: '#002147', fontWeight: 'bold', fontSize: '10.5pt', marginBottom: '10px' }}>Configured Examinations ({adminTests.length})</h4>
                {adminTests.length === 0 ? (
                  <div className="cf-alert cf-alert-info">No test configurations created yet.</div>
                ) : (
                  <div className="cf-table-container" style={{ marginBottom: '20px' }}>
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Exam Title</th>
                          <th>Duration</th>
                          <th>Access Window</th>
                          <th>Questions</th>
                          <th>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminTests.map((t, idx) => (
                          <tr key={idx}>
                            <td style={{ fontWeight: 'bold' }}>
                              <div>{t.title}</div>
                              {(t.courseCode || t.course) && (
                                <div style={{ marginTop: '4px' }}>
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    fontSize: '7.5pt',
                                    fontWeight: '600',
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    backgroundColor: '#e0f2fe',
                                    color: '#0369a1',
                                    border: '1px solid #bae6fd'
                                  }}>
                                    <GraduationCap size={11} />
                                    {t.courseCode ? `${t.courseCode}${t.course ? ` • ${t.course}` : ''}` : t.course}
                                  </span>
                                </div>
                              )}
                            </td>
                            <td>{t.duration} mins</td>
                            <td style={{ fontSize: '8.5pt', color: '#555' }}>
                              {new Date(t.startDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST - <br />{new Date(t.endDate).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                            </td>
                            <td>{t.questions?.length || 0} items</td>
                            <td>
                              <div style={{ display: 'flex', gap: '5px' }}>
                                <button
                                  className="cf-btn-primary"
                                  style={{ padding: '3px 8px', fontSize: '8pt' }}
                                  onClick={() => {
                                    fetchExamSubmissions(t.id || t._id);
                                    setTimeout(() => {
                                      document.getElementById('admin-submissions-section')?.scrollIntoView({ behavior: 'smooth' });
                                    }, 100);
                                  }}
                                >
                                  Grades ({t.submissionsCount || 'View'})
                                </button>
                                <select
                                  title="Answer Sheet Verification State"
                                  value={t.verificationStatus || (t.answersReleased ? 'released' : 'not_released')}
                                  onChange={async (e) => {
                                    const newStatus = e.target.value;
                                    try {
                                      const res = await fetch(`${API_BASE}/admin/tests/set-verification-status/${t.id || t._id}`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ status: newStatus })
                                      });
                                      const data = await res.json();
                                      if (data.success) {
                                        fetchAdminTests();
                                      } else {
                                        triggerAlert("Verification Status Error", data.error || "Failed to update verification status.");
                                      }
                                    } catch (err) {
                                      triggerAlert("Network Error", "Unable to contact API server.");
                                    }
                                  }}
                                  style={{
                                    padding: '3px 6px',
                                    fontSize: '8pt',
                                    fontWeight: 'bold',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    border: '1px solid',
                                    backgroundColor: (t.verificationStatus === 'released' || (!t.verificationStatus && t.answersReleased)) ? '#dcfce7' : (t.verificationStatus === 'closed' ? '#f1f5f9' : '#fef3c7'),
                                    color: (t.verificationStatus === 'released' || (!t.verificationStatus && t.answersReleased)) ? '#15803d' : (t.verificationStatus === 'closed' ? '#475569' : '#b45309'),
                                    borderColor: (t.verificationStatus === 'released' || (!t.verificationStatus && t.answersReleased)) ? '#86efac' : (t.verificationStatus === 'closed' ? '#cbd5e1' : '#fcd34d'),
                                    outline: 'none'
                                  }}
                                >
                                  <option value="not_released" style={{ background: '#ffffff', color: '#b45309' }}>Sheets: Not Released</option>
                                  <option value="released" style={{ background: '#ffffff', color: '#15803d' }}>Sheets: Released</option>
                                  <option value="closed" style={{ background: '#ffffff', color: '#475569' }}>Sheets: Closed</option>
                                </select>
                                <button
                                  className="cf-btn-primary"
                                  style={{ 
                                    padding: '3px 8px', 
                                    fontSize: '8pt', 
                                    background: t.isPublished ? '#10b981' : '#64748b', 
                                    borderColor: t.isPublished ? '#10b981' : '#64748b',
                                    color: '#ffffff',
                                    cursor: 'pointer'
                                  }}
                                  onClick={async () => {
                                    try {
                                      const res = await fetch(`${API_BASE}/admin/tests/toggle-publish/${t.id || t._id}`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' }
                                      });
                                      const data = await res.json();
                                      if (data.success) {
                                        fetchAdminTests();
                                        fetchStudentActiveTests();
                                      } else {
                                        triggerAlert("Display Error", data.error || "Failed to toggle display status.");
                                      }
                                    } catch (e) {
                                      triggerAlert("Network Error", "Unable to contact API server.");
                                    }
                                  }}
                                >
                                  {t.isPublished ? 'Displayed' : 'Display Test'}
                                </button>
                                <button
                                  className="cf-btn-secondary"
                                  style={{ padding: '3px 8px', fontSize: '8pt' }}
                                  onClick={() => handleEditTest(t)}
                                >
                                  Edit Config
                                </button>
                                <button
                                  type="button"
                                  className="cf-btn-secondary"
                                  style={{
                                    padding: '3px 8px',
                                    fontSize: '8pt',
                                    color: t.enablePartialCredit ? '#0369a1' : '#475569',
                                    borderColor: t.enablePartialCredit ? '#7dd3fc' : '#cbd5e1',
                                    backgroundColor: t.enablePartialCredit ? '#e0f2fe' : '#f8fafc',
                                    fontWeight: 'bold',
                                    cursor: 'pointer'
                                  }}
                                  title="Toggle Binary vs. Partial Credit scoring for Multiple Choice Correct (MCC) questions"
                                  onClick={async () => {
                                    const nextState = !Boolean(t.enablePartialCredit);
                                    try {
                                      const res = await fetch(`${API_BASE}/admin/tests/toggle-partial-credit/${t.id || t._id}`, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ enabled: nextState })
                                      });
                                      const data = await res.json();
                                      if (!data.success) {
                                        triggerAlert("Update Error", data.error || "Failed to toggle partial credit mode.");
                                        return;
                                      }
                                      fetchAdminTests();
                                      if (data.submissionsCount > 0) {
                                        triggerConfirm(
                                          "Partial Credit Mode Updated",
                                          `MCC Partial Credit is now ${data.enablePartialCredit ? 'ON' : 'OFF (Binary)'} for "${t.title}". This test has ${data.submissionsCount} submission(s). Re-evaluate all submissions now to apply the new marking rule?`,
                                          async () => {
                                            try {
                                              const reevalRes = await fetch(`${API_BASE}/admin/tests/reevaluate-all/${t.id || t._id}`, {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' }
                                              });
                                              const reevalData = await reevalRes.json();
                                              if (reevalData.success) {
                                                triggerAlert("Re-evaluation Complete", reevalData.message || `Re-evaluated ${reevalData.count} submissions.`);
                                                fetchAdminTests();
                                                if (fetchExamSubmissions) fetchExamSubmissions(t.id || t._id);
                                              } else {
                                                triggerAlert("Re-evaluation Failed", reevalData.error || "Failed to re-evaluate submissions.");
                                              }
                                            } catch (err) {
                                              triggerAlert("Network Error", "Failed to contact API server for re-evaluation.");
                                            }
                                          }
                                        );
                                      }
                                    } catch (e) {
                                      triggerAlert("Network Error", "Unable to contact API server.");
                                    }
                                  }}
                                >
                                  Partial Credit: {t.enablePartialCredit ? 'ON' : 'OFF'}
                                </button>
                                <button
                                  className="cf-btn-secondary"
                                  style={{ padding: '3px 8px', fontSize: '8pt', color: '#1d4ed8', borderColor: '#bfdbfe', backgroundColor: '#eff6ff', cursor: 'pointer' }}
                                  onClick={() => {
                                    triggerConfirm(
                                      "Bulk Re-evaluation",
                                      `Re-evaluate all candidate submissions for "${t.title}" based on current answer keys and bonus rules?`,
                                      async () => {
                                        try {
                                          const res = await fetch(`${API_BASE}/admin/tests/reevaluate-all/${t.id || t._id}`, {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' }
                                          });
                                          const data = await res.json();
                                          if (data.success) {
                                            triggerAlert("Re-evaluation Complete", data.message || `Bulk re-evaluated ${data.count} submissions successfully.`);
                                            fetchAdminTests();
                                            if (fetchExamSubmissions) fetchExamSubmissions(t.id || t._id);
                                          } else {
                                            triggerAlert("Re-evaluation Failed", data.error || "Failed to bulk re-evaluate submissions.");
                                          }
                                        } catch (e) {
                                          triggerAlert("Network Error", "Failed to connect to server.");
                                        }
                                      }
                                    );
                                  }}
                                >
                                  Re-evaluate All
                                </button>
                                {t.questions?.some(q => q.type === 'web') && (
                                  <button
                                    className="cf-btn-secondary"
                                    style={{ padding: '3px 8px', fontSize: '8pt', color: '#7c3aed', borderColor: '#ddd6fe', backgroundColor: '#f5f3ff', cursor: 'pointer' }}
                                    title="Run autonomous AI evaluation for web coding questions in this test"
                                    onClick={() => {
                                      triggerConfirm(
                                        "AI Web Evaluator",
                                        `Run autonomous AI evaluation on all pending Web Coding questions for "${t.title}"?`,
                                        async () => {
                                          try {
                                            const res = await fetch(`${API_BASE}/admin/tests/evaluate-web-ai/${t.id || t._id}`, {
                                              method: 'POST',
                                              headers: { 'Content-Type': 'application/json' }
                                            });
                                            const data = await res.json();
                                            if (data.success) {
                                              triggerAlert("AI Evaluation Complete", data.message || `Evaluated ${data.evaluatedCount} web coding submissions.`);
                                              fetchAdminTests();
                                              if (fetchExamSubmissions) fetchExamSubmissions(t.id || t._id);
                                            } else {
                                              triggerAlert("AI Evaluation Failed", data.error || "Failed to run AI evaluation.");
                                            }
                                          } catch (e) {
                                            triggerAlert("Network Error", "Failed to connect to server.");
                                          }
                                        }
                                      );
                                    }}
                                  >
                                    AI Web Grade
                                  </button>
                                )}
                                <button
                                  className="cf-btn-secondary"
                                  style={{ color: '#dc2626', borderColor: '#fca5a5', padding: '3px 8px', fontSize: '8pt', border: '1px solid #fca5a5' }}
                                  onClick={() => handleDeleteTest(t.id || t._id)}
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <button
                  type="button"
                  className="cf-btn-primary"
                  onClick={() => {
                    if (showTestCreator) {
                      setEditingTestConfigId(null);
                      setNewExamTitle('');
                      setNewExamCourse?.('');
                      setNewExamCourseCode?.('');
                      setNewExamMarks(100);
                      setNewExamInstructions('');
                      setNewExamDuration(60);
                      setNewExamStart('');
                      setNewExamEnd('');
                      setNewExamQuestions([]);
                      setCreatorStep(1);
                      setEditingQuestionIdx(null);
                    }
                    setShowTestCreator(!showTestCreator);
                  }}
                  style={{ marginBottom: '15px' }}
                >
                  {showTestCreator 
                    ? (editingTestConfigId ? 'Cancel Edit Mode' : 'Hide Exam Builder Form') 
                    : (editingTestConfigId ? 'Edit Configuration Form' : '+ Create New Online Test Configuration')
                  }
                </button>

                {showTestCreator && (
                  <div id="admin-test-creator-section" style={{ borderTop: '1px solid #cbd5e1', paddingTop: '20px', marginTop: '20px' }}>
                    {/* Stepper Header */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', backgroundColor: '#f1f5f9', padding: '12px 20px', borderRadius: '6px' }}>
                      <div style={{ display: 'flex', gap: '30px', alignItems: 'center', width: '100%', justifyContent: 'space-around' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: creatorStep === 1 ? '#3b82f6' : '#64748b', fontWeight: creatorStep === 1 ? 'bold' : 'normal' }}>
                          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: creatorStep === 1 ? '#3b82f6' : '#cbd5e1', color: '#fff', fontSize: '9pt' }}>1</span>
                          <span>Details &amp; Schedule</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: creatorStep === 2 ? '#3b82f6' : '#64748b', fontWeight: creatorStep === 2 ? 'bold' : 'normal' }}>
                          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: creatorStep === 2 ? '#3b82f6' : '#cbd5e1', color: '#fff', fontSize: '9pt' }}>2</span>
                          <span>Questions Config ({newExamQuestions.length})</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: creatorStep === 3 ? '#3b82f6' : '#64748b', fontWeight: creatorStep === 3 ? 'bold' : 'normal' }}>
                          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '24px', height: '24px', borderRadius: '50%', backgroundColor: creatorStep === 3 ? '#3b82f6' : '#cbd5e1', color: '#fff', fontSize: '9pt' }}>3</span>
                          <span>Review &amp; Publish</span>
                        </div>
                      </div>
                    </div>

                    {/* Step 1: Details & Schedule */}
                    {creatorStep === 1 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                        <div className="cf-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '15px' }}>
                          <div className="cf-input-group">
                            <label className="cf-label">Test Title</label>
                            <input
                              type="text"
                              className="cf-input"
                              value={newExamTitle}
                              onChange={e => setNewExamTitle(e.target.value)}
                              placeholder="e.g. BICS Mid Semester Coding Test"
                            />
                          </div>
                          <div className="cf-input-group">
                            <label className="cf-label" style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <GraduationCap size={14} style={{ color: '#3b82f6' }} />
                              <span>Academic Course (Curriculum Mapping)</span>
                            </label>
                            <select
                              className="cf-input"
                              value={newExamCourseCode || ''}
                              onChange={e => {
                                const val = e.target.value;
                                if (setNewExamCourseCode) setNewExamCourseCode(val);
                                const matched = availableCoursesList.find(c => c.code === val);
                                if (setNewExamCourse) setNewExamCourse(matched ? matched.name : '');
                              }}
                            >
                              <option value="">-- No Specific Course / General Test --</option>
                              {availableCoursesList.map(c => (
                                <option key={c.code} value={c.code}>
                                  {c.code} - {c.name} ({c.type.toUpperCase()})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="cf-input-group">
                            <label className="cf-label">Time Duration (Minutes)</label>
                            <input
                              type="number"
                              className="cf-input"
                              value={newExamDuration}
                              onChange={e => setNewExamDuration(Number(e.target.value))}
                            />
                          </div>
                          <div className="cf-input-group">
                            <label className="cf-label">Total Marks</label>
                            <input
                              type="number"
                              className="cf-input"
                              value={newExamMarks}
                              onChange={e => setNewExamMarks(Number(e.target.value))}
                            />
                          </div>
                        </div>

                        <div className="cf-form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '15px' }}>
                          <div className="cf-input-group">
                            <label className="cf-label">Starting Access Time</label>
                            <input
                              type="datetime-local"
                              className="cf-input"
                              value={newExamStart}
                              onChange={e => setNewExamStart(e.target.value)}
                            />
                          </div>
                          <div className="cf-input-group">
                            <label className="cf-label">Ending Access Time</label>
                            <input
                              type="datetime-local"
                              className="cf-input"
                              value={newExamEnd}
                              onChange={e => setNewExamEnd(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="cf-input-group">
                          <label className="cf-label">Initial Candidate Instructions (Markdown Supported)</label>
                          <textarea
                            className="cf-input"
                            rows="4"
                            value={newExamInstructions}
                            onChange={e => setNewExamInstructions(e.target.value)}
                            placeholder="Write pre-test guidelines and code rules here..."
                          />
                        </div>

                        <div style={{ marginTop: '10px', padding: '10px 14px', backgroundColor: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <input
                            type="checkbox"
                            id="enableAiEvaluationToggle"
                            checked={Boolean(newExamEnableAiEvaluation)}
                            onChange={e => setNewExamEnableAiEvaluation && setNewExamEnableAiEvaluation(e.target.checked)}
                            style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#7c3aed' }}
                          />
                          <label htmlFor="enableAiEvaluationToggle" style={{ fontSize: '9pt', color: '#4c1d95', cursor: 'pointer', margin: 0 }}>
                            <strong>Enable Autonomous AI Evaluation for Web Coding Questions</strong>
                            <div style={{ fontSize: '8pt', color: '#6d28d9', marginTop: '2px' }}>
                              When enabled, finalized submissions containing web coding questions (HTML/CSS/JS) are autonomously evaluated by KataAi using strict Zero-PII sanitization and comprehensive marking feedback.
                            </div>
                          </label>
                        </div>

                        <div style={{ marginTop: '10px', padding: '10px 14px', backgroundColor: newExamEnablePartialCredit ? '#eff6ff' : '#f8fafc', border: `1px solid ${newExamEnablePartialCredit ? '#93c5fd' : '#cbd5e1'}`, borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                          <div>
                            <div style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>
                              MCC Partial Credit Scoring System
                            </div>
                            <div style={{ fontSize: '8pt', color: '#475569', marginTop: '2px' }}>
                              Applies to Multiple Choice Correct (MCC) questions only: +25% per correct pick and 100% when all correct options are chosen (0 if any incorrect option is selected). Leave OFF for binary all-or-nothing marking.
                            </div>
                          </div>
                          <button
                            type="button"
                            id="enablePartialCreditToggle"
                            onClick={() => setNewExamEnablePartialCredit && setNewExamEnablePartialCredit(!Boolean(newExamEnablePartialCredit))}
                            style={{
                              padding: '6px 14px',
                              borderRadius: '6px',
                              fontSize: '8.5pt',
                              fontWeight: 'bold',
                              cursor: 'pointer',
                              flexShrink: 0,
                              border: `1px solid ${newExamEnablePartialCredit ? '#0284c7' : '#94a3b8'}`,
                              backgroundColor: newExamEnablePartialCredit ? '#0284c7' : '#ffffff',
                              color: newExamEnablePartialCredit ? '#ffffff' : '#334155'
                            }}
                          >
                            {newExamEnablePartialCredit ? 'ON (Partial Credit)' : 'OFF (Binary)'}
                          </button>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '15px' }}>
                          <button type="button" className="cf-btn-secondary" onClick={() => setShowTestCreator(false)}>Cancel</button>
                          <button
                            type="button"
                            className="cf-btn-primary"
                            onClick={() => {
                              if (!newExamTitle || !newExamStart || !newExamEnd) {
                                alert("Please configure Test Title and Access Window dates before continuing.");
                                return;
                              }
                              setCreatorStep(2);
                            }}
                          >
                            Next: Configure Questions
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Step 2: Questions Editor */}
                    {creatorStep === 2 && (
                      <div>
                        {editingQuestionIdx !== null ? (
                          /* Question Editor Sub-Workspace */
                          <div style={{ border: '1px solid #cbd5e1', padding: '20px', borderRadius: '6px', backgroundColor: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', borderBottom: '1px solid #e2e8f0', paddingBottom: '10px' }}>
                              <h4 style={{ margin: 0, color: '#002147', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <FileEdit size={16} /> Edit Question Details (Q{editingQuestionIdx + 1})
                              </h4>
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                style={{ margin: 0, padding: '4px 10px', fontSize: '8pt' }}
                                onClick={() => setEditingQuestionIdx(null)}
                              >
                                Back to Question Pool
                              </button>
                            </div>

                             <div className="cf-form-grid" style={{ gridTemplateColumns: '2fr 1.5fr 1.5fr 1fr', gap: '15px', marginBottom: '15px' }}>
                              <div className="cf-input-group">
                                <label className="cf-label">Question Title</label>
                                <input
                                  type="text"
                                  className="cf-input"
                                  value={newExamQuestions[editingQuestionIdx]?.title || ''}
                                  onChange={e => {
                                    const updated = [...newExamQuestions];
                                    updated[editingQuestionIdx].title = e.target.value;
                                    setNewExamQuestions(updated);
                                  }}
                                  placeholder="Enter question task short summary"
                                />
                              </div>
                              <div className="cf-input-group">
                                <label className="cf-label">Section Name (Customizable)</label>
                                <input
                                  type="text"
                                  className="cf-input"
                                  value={newExamQuestions[editingQuestionIdx]?.section || ''}
                                  onChange={e => {
                                    const updated = [...newExamQuestions];
                                    updated[editingQuestionIdx].section = e.target.value;
                                    setNewExamQuestions(updated);
                                  }}
                                  placeholder="e.g. Section A: Theory"
                                />
                              </div>
                              <div className="cf-input-group">
                                <label className="cf-label">Question Type</label>
                                <div style={{ display: 'flex', gap: '6px', marginTop: '4px' }}>
                                  {[
                                    { value: 'scc', label: 'Single Choice (SCC)' },
                                    { value: 'mcc', label: 'Multi Choice (MCC)' },
                                    { value: 'coding', label: 'C++ Coding' },
                                    { value: 'web', label: 'Web Coding' }
                                  ].map((opt) => {
                                    const currentQ = newExamQuestions[editingQuestionIdx];
                                    const activeQType = (currentQ?.type === 'mcc' || (currentQ?.type === 'mcq' && (currentQ?.isMultiChoice || (Array.isArray(currentQ?.correctOptionIndices) && currentQ?.correctOptionIndices.length > 1))))
                                      ? 'mcc'
                                      : ((currentQ?.type === 'scc' || currentQ?.type === 'mcq') ? 'scc' : currentQ?.type);
                                    const isSelected = activeQType === opt.value;
                                    return (
                                    <button
                                      key={opt.value}
                                      type="button"
                                      onClick={() => {
                                        const updated = [...newExamQuestions];
                                        const nextType = opt.value;
                                        updated[editingQuestionIdx].type = nextType;
                                        if (nextType === 'scc') {
                                          updated[editingQuestionIdx].isMultiChoice = false;
                                          updated[editingQuestionIdx].category = 'Single Choice';
                                          if (!updated[editingQuestionIdx].options || updated[editingQuestionIdx].options.length === 0) {
                                            updated[editingQuestionIdx].options = ['Option A', 'Option B', 'Option C', 'Option D'];
                                          }
                                          const sccIdx = Number(updated[editingQuestionIdx].correctOptionIndex ?? (Array.isArray(updated[editingQuestionIdx].correctOptionIndices) ? updated[editingQuestionIdx].correctOptionIndices[0] : 0));
                                          updated[editingQuestionIdx].correctOptionIndex = sccIdx;
                                          updated[editingQuestionIdx].correctOptionIndices = [sccIdx];
                                        } else if (nextType === 'mcc') {
                                          updated[editingQuestionIdx].isMultiChoice = true;
                                          updated[editingQuestionIdx].category = 'Multiple Choice';
                                          if (!updated[editingQuestionIdx].options || updated[editingQuestionIdx].options.length === 0) {
                                            updated[editingQuestionIdx].options = ['Option A', 'Option B', 'Option C', 'Option D'];
                                          }
                                          let mccIndices = Array.isArray(updated[editingQuestionIdx].correctOptionIndices) && updated[editingQuestionIdx].correctOptionIndices.length > 0
                                            ? updated[editingQuestionIdx].correctOptionIndices.map(Number)
                                            : [Number(updated[editingQuestionIdx].correctOptionIndex ?? 0)];
                                          updated[editingQuestionIdx].correctOptionIndices = mccIndices;
                                          updated[editingQuestionIdx].correctOptionIndex = mccIndices[0];
                                        } else if (nextType === 'coding') {
                                          updated[editingQuestionIdx].category = 'Programming';
                                          if (!updated[editingQuestionIdx].initialTemplate) {
                                            updated[editingQuestionIdx].initialTemplate = '#include <iostream>\nusing namespace std;\n\nint main() {\n    return 0;\n}';
                                          }
                                          updated[editingQuestionIdx].language = 'cpp';
                                          if (!updated[editingQuestionIdx].timeLimitMs) {
                                            updated[editingQuestionIdx].timeLimitMs = 2000;
                                          }
                                          if (!updated[editingQuestionIdx].memoryLimitMb) {
                                            updated[editingQuestionIdx].memoryLimitMb = 128;
                                          }
                                          if (!updated[editingQuestionIdx].testCases || updated[editingQuestionIdx].testCases.length === 0) {
                                            updated[editingQuestionIdx].testCases = [{ input: '', output: '', isSample: true, points: 10 }];
                                          }
                                        } else if (nextType === 'web') {
                                          updated[editingQuestionIdx].category = 'Web Development';
                                          if (!updated[editingQuestionIdx].initialHtml) {
                                            updated[editingQuestionIdx].initialHtml = '<h1>Hello World</h1>';
                                            updated[editingQuestionIdx].initialCss = 'h1 {\n  color: red;\n}';
                                            updated[editingQuestionIdx].initialJs = '// Write script here';
                                          }
                                        }
                                        if (!updated[editingQuestionIdx].description) {
                                          updated[editingQuestionIdx].description = (nextType === 'scc' || nextType === 'mcc')
                                            ? (nextType === 'scc' ? 'Choose the correct single option from below.' : 'Select all correct options from below.')
                                            : (nextType === 'coding' ? 'Write a C++ program to solve the problem.' : 'Create a web page meeting the requirements.');
                                          updated[editingQuestionIdx].questionText = updated[editingQuestionIdx].description;
                                        }
                                        setNewExamQuestions(updated);
                                      }}
                                      style={{
                                        flex: 1,
                                        padding: '7px 10px',
                                        fontSize: '8.5pt',
                                        fontWeight: 'bold',
                                        borderRadius: '4px',
                                        border: '1px solid',
                                        borderColor: isSelected ? '#3b5998' : '#cbd5e1',
                                        backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                                        color: isSelected ? '#3b5998' : '#64748b',
                                        cursor: 'pointer',
                                        transition: 'all 0.15s ease',
                                        textAlign: 'center'
                                      }}
                                    >
                                      {opt.label}
                                    </button>
                                  );
                                })}
                                </div>
                              </div>
                              <div className="cf-input-group">
                                <label className="cf-label">Question Category</label>
                                <select
                                  className="cf-input"
                                  value={newExamQuestions[editingQuestionIdx]?.category || (newExamQuestions[editingQuestionIdx]?.type === 'coding' ? 'Programming' : (newExamQuestions[editingQuestionIdx]?.type === 'web' ? 'Web Development' : (newExamQuestions[editingQuestionIdx]?.type === 'scc' ? 'Single Choice' : 'Multiple Choice')))}
                                  onChange={e => {
                                    const updated = [...newExamQuestions];
                                    updated[editingQuestionIdx].category = e.target.value;
                                    setNewExamQuestions(updated);
                                  }}
                                >
                                  <option value="Single Choice">Single Choice</option>
                                  <option value="Multiple Choice">Multiple Choice</option>
                                  <option value="Programming">Programming</option>
                                  <option value="Web Development">Web Development</option>
                                </select>
                              </div>
                              <div className="cf-input-group">
                                <label className="cf-label">Points Allocation</label>
                                <input
                                  type="number"
                                  className="cf-input"
                                  value={newExamQuestions[editingQuestionIdx]?.points || 0}
                                  onChange={e => {
                                    const updated = [...newExamQuestions];
                                    updated[editingQuestionIdx].points = Number(e.target.value);
                                    setNewExamQuestions(updated);
                                  }}
                                />
                              </div>
                              <div className="cf-input-group" style={{ display: 'flex', alignItems: 'center', paddingTop: '18px' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '8.5pt', fontWeight: 'bold', color: '#1d4ed8', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', padding: '6px 10px', borderRadius: '4px', width: '100%' }}>
                                  <input
                                    type="checkbox"
                                    checked={!!newExamQuestions[editingQuestionIdx]?.grantBonusToAll}
                                    onChange={e => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].grantBonusToAll = e.target.checked;
                                      updated[editingQuestionIdx].isBonus = e.target.checked;
                                      setNewExamQuestions(updated);
                                    }}
                                    style={{ width: '15px', height: '15px', cursor: 'pointer' }}
                                  />
                                  <span>Bonus Marks (Give Full Points to All)</span>
                                </label>
                              </div>
                            </div>

                            {/* Unified Question Description for all question types */}
                            <div className="cf-input-group" style={{ marginBottom: '15px' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                                <label className="cf-label" style={{ fontWeight: 'bold', margin: 0 }}>
                                  Question Description / Problem Statement (Markdown &amp; LaTeX Supported)
                                </label>
                                <span style={{ fontSize: '7.5pt', color: '#64748b' }}>
                                  Markdown, code blocks (`...`), and LaTeX math formulas ($...$) supported
                                </span>
                              </div>
                              <textarea
                                className="cf-input"
                                rows="4"
                                value={newExamQuestions[editingQuestionIdx]?.description || ''}
                                onChange={e => {
                                  const updated = [...newExamQuestions];
                                  updated[editingQuestionIdx].description = e.target.value;
                                  updated[editingQuestionIdx].questionText = e.target.value;
                                  setNewExamQuestions(updated);
                                }}
                                placeholder={
                                  newExamQuestions[editingQuestionIdx]?.type === 'mcq'
                                    ? "Enter the full multiple-choice question prompt or problem description..."
                                    : newExamQuestions[editingQuestionIdx]?.type === 'coding'
                                    ? "Explain C++ problem requirements, constraints, input/output specifications..."
                                    : "Explain web layout requirements, styling rules, DOM structure, and interactive expectations..."
                                }
                              />
                              {newExamQuestions[editingQuestionIdx]?.description && (
                                <div style={{ marginTop: '8px', padding: '10px 14px', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '4px' }}>
                                  <div style={{ fontSize: '7.5pt', fontWeight: 'bold', color: '#64748b', textTransform: 'uppercase', marginBottom: '4px' }}>
                                    Rendered Preview:
                                  </div>
                                  <RichText text={newExamQuestions[editingQuestionIdx].description} style={{ fontSize: '9pt', color: '#1e293b' }} />
                                </div>
                              )}
                            </div>

                            {/* Image Uploader */}
                            <div className="cf-input-group" style={{ marginBottom: '15px' }}>
                              <label className="cf-label">Reference Image (Optional)</label>
                              <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                                <input
                                  type="file"
                                  accept="image/*"
                                  style={{ display: 'none' }}
                                  id={`q-img-upload-wizard`}
                                  onChange={e => handleUploadQuestionImage(e, editingQuestionIdx)}
                                />
                                <label
                                  htmlFor={`q-img-upload-wizard`}
                                  className="cf-btn-secondary"
                                  style={{
                                    margin: 0,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    padding: '6px 14px',
                                    fontSize: '8.5pt',
                                    fontWeight: 'bold',
                                    color: '#3b5998',
                                    border: '1px dashed #3b5998',
                                    backgroundColor: '#f0f4ff',
                                    borderRadius: '4px',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease'
                                  }}
                                  onMouseOver={e => {
                                    e.currentTarget.style.backgroundColor = '#e0e9ff';
                                  }}
                                  onMouseOut={e => {
                                    e.currentTarget.style.backgroundColor = '#f0f4ff';
                                  }}
                                >
                                  <Upload size={14} /> {imageUploadingIdx === editingQuestionIdx ? 'Uploading...' : 'Upload Image'}
                                </label>
                                <input
                                  type="text"
                                  className="cf-input"
                                  placeholder="Or paste direct image URL here"
                                  value={newExamQuestions[editingQuestionIdx]?.imageUrl || ''}
                                  onChange={e => {
                                    const updated = [...newExamQuestions];
                                    updated[editingQuestionIdx].imageUrl = e.target.value;
                                    setNewExamQuestions(updated);
                                  }}
                                />
                              </div>
                              {newExamQuestions[editingQuestionIdx]?.imageUrl && (
                                <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                  <img
                                    src={newExamQuestions[editingQuestionIdx].imageUrl}
                                    alt="Wizard Preview"
                                    style={{ maxWidth: '100px', maxHeight: '60px', objectFit: 'contain', border: '1px solid #cbd5e1', borderRadius: '4px' }}
                                  />
                                  <button
                                    type="button"
                                    className="cf-btn-secondary"
                                    style={{ padding: '2px 8px', fontSize: '8pt', color: '#ef4444', borderColor: '#ef4444' }}
                                    onClick={() => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].imageUrl = '';
                                      setNewExamQuestions(updated);
                                    }}
                                  >
                                    Remove Image
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* MCQ / SCC / MCC Sub-Form */}
                            {(newExamQuestions[editingQuestionIdx]?.type === 'mcq' || newExamQuestions[editingQuestionIdx]?.type === 'scc' || newExamQuestions[editingQuestionIdx]?.type === 'mcc') && (() => {
                              const curQ = newExamQuestions[editingQuestionIdx];
                              const isMcc = curQ?.type === 'mcc' || (curQ?.type === 'mcq' && (curQ?.isMultiChoice || (Array.isArray(curQ?.correctOptionIndices) && curQ?.correctOptionIndices.length > 1)));
                              const curIndices = Array.isArray(curQ?.correctOptionIndices) && curQ.correctOptionIndices.length > 0
                                ? curQ.correctOptionIndices.map(Number)
                                : [Number(curQ?.correctOptionIndex ?? 0)];

                              return (
                                <div style={{ marginTop: '15px', padding: '15px', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#f8fafc' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
                                    <label className="cf-label" style={{ fontWeight: 'bold', margin: 0 }}>
                                      {isMcc ? 'Multiple Choice (MCC) Options & Answer Keys:' : 'Single Choice (SCC) Options & Correct Key:'}
                                    </label>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '3px 10px', fontSize: '8pt', margin: 0, borderColor: isMcc ? '#86efac' : '#93c5fd', backgroundColor: isMcc ? '#f0fdf4' : '#eff6ff', color: isMcc ? '#166534' : '#1d4ed8', cursor: 'pointer', fontWeight: 'bold' }}
                                        onClick={() => {
                                          const updated = [...newExamQuestions];
                                          const nextIsMcc = !isMcc;
                                          updated[editingQuestionIdx].type = nextIsMcc ? 'mcc' : 'scc';
                                          updated[editingQuestionIdx].isMultiChoice = nextIsMcc;
                                          updated[editingQuestionIdx].category = nextIsMcc ? 'Multiple Choice' : 'Single Choice';
                                          if (nextIsMcc) {
                                            let mccIndices = Array.isArray(updated[editingQuestionIdx].correctOptionIndices) && updated[editingQuestionIdx].correctOptionIndices.length > 0
                                              ? updated[editingQuestionIdx].correctOptionIndices.map(Number)
                                              : [Number(updated[editingQuestionIdx].correctOptionIndex ?? 0)];
                                            updated[editingQuestionIdx].correctOptionIndices = mccIndices;
                                            updated[editingQuestionIdx].correctOptionIndex = mccIndices[0];
                                          } else {
                                            const sccIdx = Number(updated[editingQuestionIdx].correctOptionIndex ?? (Array.isArray(updated[editingQuestionIdx].correctOptionIndices) ? updated[editingQuestionIdx].correctOptionIndices[0] : 0));
                                            updated[editingQuestionIdx].correctOptionIndex = sccIdx;
                                            updated[editingQuestionIdx].correctOptionIndices = [sccIdx];
                                          }
                                          setNewExamQuestions(updated);
                                        }}
                                      >
                                        {isMcc ? '⇄ Switch to Single Choice (SCC)' : '⇄ Convert to Multi Choice (MCC)'}
                                      </button>
                                      <span style={{ fontSize: '8pt', padding: '2px 8px', borderRadius: '12px', fontWeight: 'bold', backgroundColor: isMcc ? '#dcfce7' : '#e0f2fe', color: isMcc ? '#15803d' : '#0369a1' }}>
                                        {isMcc ? 'Multi-Select (Choose 1 or more correct options)' : 'Single-Select (Choose 1 correct option)'}
                                      </span>
                                    </div>
                                  </div>

                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginTop: '10px' }}>
                                    {curQ?.options?.map((opt, oIdx) => (
                                      <div key={oIdx} className="cf-input-group">
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                                          <label className="cf-label" style={{ margin: 0 }}>Option {oIdx + 1}</label>
                                          <label style={{ fontSize: '7.5pt', color: '#0284c7', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 'bold' }}>
                                            <UploadCloud size={11} />
                                            <span>Upload Image</span>
                                            <input
                                              type="file"
                                              accept="image/*"
                                              style={{ display: 'none' }}
                                              onChange={async (e) => {
                                                const file = e.target.files?.[0];
                                                if (!file) return;
                                                const formData = new FormData();
                                                formData.append('files', file);
                                                try {
                                                  const res = await fetch(`${API_BASE}/admin/media/upload`, { method: 'POST', body: formData });
                                                  const data = await res.json();
                                                  if (res.ok && data?.assets?.[0]?.markdownImage) {
                                                    const mdTag = data.assets[0].markdownImage;
                                                    const updated = [...newExamQuestions];
                                                    const currentVal = updated[editingQuestionIdx].options[oIdx] || '';
                                                    updated[editingQuestionIdx].options[oIdx] = currentVal ? `${currentVal} ${mdTag}` : mdTag;
                                                    setNewExamQuestions(updated);
                                                  }
                                                } catch (_) {}
                                                e.target.value = '';
                                              }}
                                            />
                                          </label>
                                        </div>
                                        <input
                                          type="text"
                                          className="cf-input"
                                          value={opt}
                                          onChange={e => {
                                            const updated = [...newExamQuestions];
                                            updated[editingQuestionIdx].options[oIdx] = e.target.value;
                                            setNewExamQuestions(updated);
                                          }}
                                        />
                                      </div>
                                    ))}
                                  </div>

                                  <div className="cf-input-group" style={{ marginTop: '15px' }}>
                                    <label className="cf-label" style={{ fontWeight: 'bold' }}>
                                      {isMcc ? 'Select All Correct Option Keys (Click to toggle multiple):' : 'Select Single Correct Answer Key:'}
                                    </label>
                                    <div style={{ display: 'flex', gap: '8px', marginTop: '4px', maxWidth: '440px' }}>
                                      {[0, 1, 2, 3].map((num) => {
                                        const isSelectedKey = isMcc ? curIndices.includes(num) : Number(curQ?.correctOptionIndex) === num;
                                        return (
                                          <button
                                            key={num}
                                            type="button"
                                            onClick={() => {
                                              const updated = [...newExamQuestions];
                                              if (isMcc) {
                                                const newKeys = [...curIndices];
                                                const kIdx = newKeys.indexOf(num);
                                                if (kIdx > -1) {
                                                  if (newKeys.length > 1) newKeys.splice(kIdx, 1);
                                                } else {
                                                  newKeys.push(num);
                                                  newKeys.sort((a, b) => a - b);
                                                }
                                                updated[editingQuestionIdx].correctOptionIndices = newKeys;
                                                updated[editingQuestionIdx].correctOptionIndex = newKeys[0];
                                              } else {
                                                updated[editingQuestionIdx].correctOptionIndex = num;
                                                updated[editingQuestionIdx].correctOptionIndices = [num];
                                              }
                                              setNewExamQuestions(updated);
                                            }}
                                            style={{
                                              flex: 1,
                                              padding: '8px 12px',
                                              fontSize: '8.5pt',
                                              fontWeight: 'bold',
                                              borderRadius: '4px',
                                              border: '2px solid',
                                              borderColor: isSelectedKey ? '#10b981' : '#cbd5e1',
                                              backgroundColor: isSelectedKey ? '#ecfdf5' : '#ffffff',
                                              color: isSelectedKey ? '#047857' : '#64748b',
                                              cursor: 'pointer',
                                              transition: 'all 0.15s ease',
                                              textAlign: 'center',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'center',
                                              gap: '4px'
                                            }}
                                          >
                                            {isSelectedKey && <span>✓</span>}
                                            <span>Option {num + 1}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {/* C++ Coding Sub-Form */}
                            {newExamQuestions[editingQuestionIdx]?.type === 'coding' && (
                              <div style={{ marginTop: '15px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                                {/* Execution Sandbox Limits */}
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', backgroundColor: '#f8fafc', padding: '12px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                  <div className="cf-input-group">
                                    <label className="cf-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontWeight: '600' }}>CPU Time Limit (ms)</span>
                                      <span style={{ color: '#64748b', fontSize: '7.5pt' }}>200 - 10000ms</span>
                                    </label>
                                    <input
                                      type="number"
                                      step="0.25"
                                      className="cf-input"
                                      min="200"
                                      max="10000"
                                      step="100"
                                      placeholder="2000"
                                      value={newExamQuestions[editingQuestionIdx]?.timeLimitMs ?? 2000}
                                      onChange={e => {
                                        const updated = [...newExamQuestions];
                                        updated[editingQuestionIdx].timeLimitMs = Number(e.target.value) || 2000;
                                        setNewExamQuestions(updated);
                                      }}
                                    />
                                    <span style={{ fontSize: '7.5pt', color: '#64748b', marginTop: '2px' }}>Default: 2000ms. Time limit per individual test case run.</span>
                                  </div>
                                  <div className="cf-input-group">
                                    <label className="cf-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <span style={{ fontWeight: '600' }}>Memory Limit (MB)</span>
                                      <span style={{ color: '#64748b', fontSize: '7.5pt' }}>16 - 512MB</span>
                                    </label>
                                    <input
                                      type="number"
                                      step="0.25"
                                      className="cf-input"
                                      min="16"
                                      max="512"
                                      step="16"
                                      placeholder="128"
                                      value={newExamQuestions[editingQuestionIdx]?.memoryLimitMb ?? 128}
                                      onChange={e => {
                                        const updated = [...newExamQuestions];
                                        updated[editingQuestionIdx].memoryLimitMb = Number(e.target.value) || 128;
                                        setNewExamQuestions(updated);
                                      }}
                                    />
                                    <span style={{ fontSize: '7.5pt', color: '#64748b', marginTop: '2px' }}>Default: 128MB. RAM allocation limit per sandbox container.</span>
                                  </div>
                                </div>

                                <div className="cf-input-group">
                                  <label className="cf-label">Preloaded Code Editor Template</label>
                                  <textarea
                                    className="cf-input"
                                    rows="5"
                                    style={{ fontFamily: 'monospace', fontSize: '9pt' }}
                                    value={newExamQuestions[editingQuestionIdx]?.initialTemplate || ''}
                                    onChange={e => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].initialTemplate = e.target.value;
                                      setNewExamQuestions(updated);
                                    }}
                                  />
                                </div>

                                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '15px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                    <label className="cf-label" style={{ fontWeight: 'bold', margin: 0 }}>C++ Test Cases Configurations:</label>
                                    <button
                                      type="button"
                                      className="cf-btn-secondary"
                                      style={{ fontSize: '8pt', padding: '4px 10px', margin: 0 }}
                                      onClick={() => {
                                        const updated = [...newExamQuestions];
                                        updated[editingQuestionIdx].testCases = updated[editingQuestionIdx].testCases || [];
                                        updated[editingQuestionIdx].testCases.push({ input: '', output: '', isSample: true, points: 10 });
                                        setNewExamQuestions(updated);
                                      }}
                                    >
                                      + Add Test Case
                                    </button>
                                  </div>

                                  {(!newExamQuestions[editingQuestionIdx]?.testCases || newExamQuestions[editingQuestionIdx]?.testCases.length === 0) ? (
                                    <div style={{ fontSize: '8.5pt', color: '#64748b', fontStyle: 'italic', padding: '15px', border: '1px dashed #cbd5e1', borderRadius: '4px', textAlign: 'center' }}>
                                      No test cases configured. At least one test case is required to compile and grade code.
                                    </div>
                                  ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                      {newExamQuestions[editingQuestionIdx]?.testCases.map((tc, tcIdx) => (
                                        <div key={tcIdx} style={{ border: '1px solid #e2e8f0', borderRadius: '4px', padding: '12px', backgroundColor: '#f8fafc' }}>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                            <span style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#1e293b' }}>
                                              Test Case 2026{String((editingQuestionIdx !== null && editingQuestionIdx !== undefined ? editingQuestionIdx : 0) + 1).padStart(2, '0')}{String(tcIdx + 1).padStart(2, '0')} {!tc.isSample && <span style={{ marginLeft: '6px', fontSize: '7.5pt', color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '2px' }}><Lock size={10} /> Hidden</span>}
                                            </span>
                                            <button
                                              type="button"
                                              className="cf-btn-secondary"
                                              style={{ fontSize: '8pt', padding: '2px 8px', color: '#dc2626', borderColor: '#fca5a5', margin: 0 }}
                                              onClick={() => {
                                                const updated = [...newExamQuestions];
                                                updated[editingQuestionIdx].testCases.splice(tcIdx, 1);
                                                setNewExamQuestions(updated);
                                              }}
                                            >
                                              Delete Case
                                            </button>
                                          </div>
                                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '8px' }}>
                                            <div className="cf-input-group">
                                              <label className="cf-label" style={{ fontSize: '7.5pt' }}>Input (stdin)</label>
                                              <textarea
                                                className="cf-input"
                                                rows="2"
                                                style={{ fontFamily: 'monospace', fontSize: '8.5pt' }}
                                                value={tc.input || ''}
                                                onChange={e => {
                                                  const updated = [...newExamQuestions];
                                                  updated[editingQuestionIdx].testCases[tcIdx].input = e.target.value;
                                                  setNewExamQuestions(updated);
                                                }}
                                              />
                                            </div>
                                            <div className="cf-input-group">
                                              <label className="cf-label" style={{ fontSize: '7.5pt' }}>Expected Output (stdout)</label>
                                              <textarea
                                                className="cf-input"
                                                rows="2"
                                                style={{ fontFamily: 'monospace', fontSize: '8.5pt' }}
                                                value={tc.output || ''}
                                                onChange={e => {
                                                  const updated = [...newExamQuestions];
                                                  updated[editingQuestionIdx].testCases[tcIdx].output = e.target.value;
                                                  setNewExamQuestions(updated);
                                                }}
                                              />
                                            </div>
                                          </div>
                                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '8pt', color: '#475569', cursor: 'pointer' }}>
                                              <input
                                                type="checkbox"
                                                checked={!!tc.isSample}
                                                onChange={e => {
                                                  const updated = [...newExamQuestions];
                                                  updated[editingQuestionIdx].testCases[tcIdx].isSample = e.target.checked;
                                                  setNewExamQuestions(updated);
                                                }}
                                              />
                                              Is Sample Case? (Visible to student running code)
                                            </label>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                              <label className="cf-label" style={{ fontSize: '8pt', margin: 0 }}>Points:</label>
                                              <input
                                                type="number"
                                                className="cf-input"
                                                style={{ width: '60px', padding: '4px', fontSize: '8.5pt', height: '24px' }}
                                                value={tc.points || 10}
                                                onChange={e => {
                                                  const updated = [...newExamQuestions];
                                                  updated[editingQuestionIdx].testCases[tcIdx].points = Number(e.target.value);
                                                  setNewExamQuestions(updated);
                                                }}
                                              />
                                            </div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* HTML/CSS/JS Web Coding Sub-Form */}
                            {newExamQuestions[editingQuestionIdx]?.type === 'web' && (
                              <div style={{ marginTop: '15px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                                <div className="cf-input-group">
                                  <label className="cf-label">Initial HTML Template Code</label>
                                  <textarea
                                    className="cf-input"
                                    rows="4"
                                    style={{ fontFamily: 'monospace', fontSize: '9pt' }}
                                    value={newExamQuestions[editingQuestionIdx]?.initialHtml || ''}
                                    onChange={e => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].initialHtml = e.target.value;
                                      setNewExamQuestions(updated);
                                    }}
                                  />
                                </div>
                                <div className="cf-input-group">
                                  <label className="cf-label">Initial CSS Template Code</label>
                                  <textarea
                                    className="cf-input"
                                    rows="4"
                                    style={{ fontFamily: 'monospace', fontSize: '9pt' }}
                                    value={newExamQuestions[editingQuestionIdx]?.initialCss || ''}
                                    onChange={e => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].initialCss = e.target.value;
                                      setNewExamQuestions(updated);
                                    }}
                                  />
                                </div>
                                <div className="cf-input-group">
                                  <label className="cf-label">Initial JavaScript Template Code</label>
                                  <textarea
                                    className="cf-input"
                                    rows="4"
                                    style={{ fontFamily: 'monospace', fontSize: '9pt' }}
                                    value={newExamQuestions[editingQuestionIdx]?.initialJs || ''}
                                    onChange={e => {
                                      const updated = [...newExamQuestions];
                                      updated[editingQuestionIdx].initialJs = e.target.value;
                                      setNewExamQuestions(updated);
                                    }}
                                  />
                                </div>
                              </div>
                            )}

                            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', borderTop: '1px solid #e2e8f0', paddingTop: '15px' }}>
                              <button
                                type="button"
                                className="cf-btn-primary"
                                onClick={() => setEditingQuestionIdx(null)}
                              >
                                Save &amp; Return to List
                              </button>
                            </div>
                          </div>
                        ) : (
                          /* Questions List View (Step 2 Main Panel) */
                          <div style={{ border: '1px solid #cbd5e1', padding: '18px', borderRadius: '6px', backgroundColor: '#f8fafc' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                              <h4 style={{ margin: 0, color: '#002147', fontWeight: 'bold' }}>Questions Pool Configurator</h4>
                              <div style={{ fontSize: '9pt', color: '#475569', fontWeight: 'bold' }}>
                                Total Points: {newExamQuestions.reduce((acc, curr) => acc + (curr.points || 0), 0)} / {newExamMarks}
                              </div>
                            </div>

                            {newExamQuestions.length === 0 ? (
                              <div style={{ border: '1px dashed #cbd5e1', padding: '30px 15px', borderRadius: '6px', textAlign: 'center', backgroundColor: '#fff', marginBottom: '20px' }}>
                                <HelpCircle size={32} style={{ color: '#94a3b8', margin: '0 auto 10px auto' }} />
                                <p style={{ fontSize: '9.5pt', color: '#64748b', margin: 0 }}>No questions added to this test configuration yet.</p>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                                {newExamQuestions.map((q, idx) => (
                                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '12px 15px', backgroundColor: '#ffffff' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        {(() => {
                                          const qType = q.type === 'mcc' || (q.type === 'mcq' && (q.isMultiChoice || (Array.isArray(q.correctOptionIndices) && q.correctOptionIndices.length > 1)))
                                            ? 'MCC'
                                            : (q.type === 'scc' || q.type === 'mcq' ? 'SCC' : q.type?.toUpperCase());
                                          const badgeBg = qType === 'SCC' ? '#e0f2fe' : (qType === 'MCC' ? '#ecfdf5' : '#ede9fe');
                                          const badgeColor = qType === 'SCC' ? '#0369a1' : (qType === 'MCC' ? '#047857' : '#6d28d9');
                                          return (
                                            <span style={{ fontSize: '8pt', backgroundColor: badgeBg, color: badgeColor, fontWeight: 'bold', padding: '2px 6px', borderRadius: '4px' }}>
                                              {qType}
                                            </span>
                                          );
                                        })()}
                                        <strong style={{ fontSize: '9.5pt', color: '#1e293b' }}>Q{idx + 1}: {q.title}</strong>
                                      </div>
                                      <span style={{ fontSize: '8.5pt', color: '#64748b' }}>
                                        Value: {q.points} points
                                        {q.type === 'coding' && ` | ${q.testCases?.length || 0} C++ testcases`}
                                        {q.type === 'web' && ` | HTML/CSS/JS (Manual Grade)`}
                                      </span>
                                    </div>
                                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                      {(q.type === 'scc' || q.type === 'mcc' || q.type === 'mcq') && (() => {
                                        const isMccNow = q.type === 'mcc' || q.isMultiChoice === true || (Array.isArray(q.correctOptionIndices) && q.correctOptionIndices.length > 1);
                                        return (
                                          <button
                                            type="button"
                                            className="cf-btn-secondary"
                                            style={{ padding: '4px 8px', fontSize: '8pt', margin: 0, borderColor: isMccNow ? '#86efac' : '#93c5fd', backgroundColor: isMccNow ? '#f0fdf4' : '#eff6ff', color: isMccNow ? '#166534' : '#1d4ed8', fontWeight: 'bold' }}
                                            title={isMccNow ? 'Convert to Single Choice (SCC)' : 'Convert to Multiple Choice (MCC)'}
                                            onClick={() => {
                                              setNewExamQuestions(prev => {
                                                const next = [...prev];
                                                const cur = next[idx];
                                                if (isMccNow) {
                                                  const sccIdx = Number(cur.correctOptionIndex ?? (Array.isArray(cur.correctOptionIndices) ? cur.correctOptionIndices[0] : 0));
                                                  next[idx] = {
                                                    ...cur,
                                                    type: 'scc',
                                                    isMultiChoice: false,
                                                    category: 'Single Choice',
                                                    correctOptionIndex: sccIdx,
                                                    correctOptionIndices: [sccIdx]
                                                  };
                                                } else {
                                                  const mccIndices = Array.isArray(cur.correctOptionIndices) && cur.correctOptionIndices.length > 0
                                                    ? cur.correctOptionIndices.map(Number)
                                                    : [Number(cur.correctOptionIndex ?? 0)];
                                                  next[idx] = {
                                                    ...cur,
                                                    type: 'mcc',
                                                    isMultiChoice: true,
                                                    category: 'Multiple Choice',
                                                    correctOptionIndices: mccIndices,
                                                    correctOptionIndex: mccIndices[0]
                                                  };
                                                }
                                                return next;
                                              });
                                            }}
                                          >
                                            {isMccNow ? '⇄ Make SCC' : '⇄ Make MCC'}
                                          </button>
                                        );
                                      })()}
                                      <button
                                        type="button"
                                        className="cf-btn-primary"
                                        style={{ padding: '4px 10px', fontSize: '8pt', margin: 0 }}
                                        onClick={() => setEditingQuestionIdx(idx)}
                                      >
                                        Configure
                                      </button>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '4px 10px', fontSize: '8pt', color: '#dc2626', borderColor: '#fca5a5', margin: 0 }}
                                        onClick={() => {
                                          setNewExamQuestions(prev => prev.filter((_, qIdx) => qIdx !== idx));
                                        }}
                                      >
                                        Delete
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}

                            {/* Question Creator Triggers */}
                            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', borderTop: '1px solid #cbd5e1', paddingTop: '15px' }}>
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                                onClick={() => {
                                  const newQ = {
                                    id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                                    type: 'scc',
                                    isMultiChoice: false,
                                    category: 'Single Choice',
                                    title: 'Question ' + (newExamQuestions.length + 1) + ' - Single Choice',
                                    description: 'Choose the correct single option from below.',
                                    questionText: 'Choose the correct single option from below.',
                                    points: 10,
                                    options: ['Option A', 'Option B', 'Option C', 'Option D'],
                                    correctOptionIndex: 0,
                                    correctOptionIndices: [0]
                                  };
                                  setNewExamQuestions([...newExamQuestions, newQ]);
                                  setEditingQuestionIdx(newExamQuestions.length);
                                }}
                              >
                                <Plus size={14} /> Single Choice (SCC)
                              </button>
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                                onClick={() => {
                                  const newQ = {
                                    id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                                    type: 'mcc',
                                    isMultiChoice: true,
                                    category: 'Multiple Choice',
                                    title: 'Question ' + (newExamQuestions.length + 1) + ' - Multi Choice',
                                    description: 'Select all correct options from below.',
                                    questionText: 'Select all correct options from below.',
                                    points: 10,
                                    options: ['Option A', 'Option B', 'Option C', 'Option D'],
                                    correctOptionIndex: 0,
                                    correctOptionIndices: [0, 1]
                                  };
                                  setNewExamQuestions([...newExamQuestions, newQ]);
                                  setEditingQuestionIdx(newExamQuestions.length);
                                }}
                              >
                                <Plus size={14} /> Multi Choice (MCC)
                              </button>
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                                onClick={() => {
                                  const newQ = {
                                    id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                                    type: 'coding',
                                    category: 'Programming',
                                    title: 'Question ' + (newExamQuestions.length + 1) + ' - C++ Coding Problem',
                                    description: 'Write a C++ program to solve...',
                                    questionText: 'Write a C++ program to solve...',
                                    points: 20,
                                    timeLimitMs: 2000,
                                    memoryLimitMb: 128,
                                    initialTemplate: '#include <iostream>\nusing namespace std;\n\nint main() {\n    // Code here\n    return 0;\n}',
                                    language: 'cpp',
                                    testCases: [{ input: '', output: '', isSample: true, points: 10 }]
                                  };
                                  setNewExamQuestions([...newExamQuestions, newQ]);
                                  setEditingQuestionIdx(newExamQuestions.length);
                                }}
                              >
                                <Plus size={14} /> C++ Coding Question
                              </button>
                              <button
                                type="button"
                                className="cf-btn-secondary"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', margin: 0 }}
                                onClick={() => {
                                  const newQ = {
                                    id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
                                    type: 'web',
                                    category: 'Web Development',
                                    title: 'Question ' + (newExamQuestions.length + 1) + ' - Web Design Problem',
                                    description: 'Build a responsive card component with HTML and CSS.',
                                    questionText: 'Build a responsive card component with HTML and CSS.',
                                    points: 20,
                                    initialHtml: '<div class="card">\n  <h2>Title</h2>\n</div>',
                                    initialCss: '.card {\n  padding: 20px;\n  background: #f1f5f9;\n}',
                                    initialJs: 'console.log("Web card loaded");'
                                  };
                                  setNewExamQuestions([...newExamQuestions, newQ]);
                                  setEditingQuestionIdx(newExamQuestions.length);
                                }}
                              >
                                <Plus size={14} /> HTML/CSS/JS Question
                              </button>
                            </div>

                            {/* Step navigation */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '25px', borderTop: '1px solid #cbd5e1', paddingTop: '15px' }}>
                              <button type="button" className="cf-btn-secondary" onClick={() => setCreatorStep(1)}>Back: Details</button>
                              <button
                                type="button"
                                className="cf-btn-primary"
                                onClick={() => {
                                  if (newExamQuestions.length === 0) {
                                    alert("Please configure at least 1 question for the practice test.");
                                    return;
                                  }
                                  setCreatorStep(3);
                                }}
                              >
                                Next: Review Configuration
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Step 3: Review & Publish */}
                    {creatorStep === 3 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                        <div style={{ border: '1px solid #cbd5e1', padding: '18px', borderRadius: '6px', backgroundColor: '#f8fafc' }}>
                          <h4 style={{ color: '#002147', fontWeight: 'bold', margin: '0 0 15px 0' }}>Review Test Configuration</h4>
                          
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', fontSize: '9.5pt', marginBottom: '20px' }}>
                            <div>
                              <span style={{ color: '#64748b' }}>Test Title:</span> <strong style={{ color: '#002147' }}>{newExamTitle}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#64748b' }}>Scheduled Duration:</span> <strong>{newExamDuration} mins</strong>
                            </div>
                            <div>
                              <span style={{ color: '#64748b' }}>Configured Marks cap:</span> <strong>{newExamMarks} Marks</strong>
                            </div>
                            <div>
                              <span style={{ color: '#64748b' }}>Access Window:</span> <span style={{ fontSize: '8.5pt' }}>{new Date(newExamStart).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST - {new Date(newExamEnd).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</span>
                            </div>
                          </div>

                          <h5 style={{ fontSize: '9pt', fontWeight: 'bold', color: '#1e293b', marginBottom: '8px' }}>Questions List ({newExamQuestions.length} items):</h5>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '15px' }}>
                            {newExamQuestions.map((q, idx) => (
                              <div key={idx} style={{ fontSize: '9pt', padding: '8px 12px', border: '1px solid #e2e8f0', borderRadius: '4px', backgroundColor: '#fff', display: 'flex', justifyContent: 'space-between' }}>
                                <span>
                                  Q{idx + 1}: <strong>{q.title}</strong> ({q.type.toUpperCase()})
                                </span>
                                <strong>{q.points} points</strong>
                              </div>
                            ))}
                          </div>
                        </div>

                        <form onSubmit={handleCreateTest} style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #cbd5e1', paddingTop: '15px' }}>
                          <button type="button" className="cf-btn-secondary" onClick={() => setCreatorStep(2)}>Back: Configure Questions</button>
                          <button type="submit" className="cf-btn-primary">Save &amp; Publish Test</button>
                        </form>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ADMIN - CANDIDATE SUBMISSIONS EVALUATION CONSOLE */}
              <div className="cf-card" id="admin-submissions-section">
                <div className="cf-card-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <GraduationCap size={18} style={{ color: '#10b981' }} />
                  <span>Exam Submissions Evaluation Console</span>
                  {(Array.isArray(adminExamSubmissions) && adminExamSubmissions.length > 0) && (
                    <button
                      type="button"
                      className="cf-btn-secondary"
                      disabled={isRefreshingSubmissions}
                      style={{ marginLeft: 'auto', padding: '4px 10px', fontSize: '8pt', background: '#ffffff', color: '#002147', borderColor: '#cbd5e1', cursor: isRefreshingSubmissions ? 'default' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      onClick={() => {
                        const firstSub = (adminExamSubmissions || [])[0];
                        const testId = firstSub?.testId;
                        if (testId) {
                          handleRefreshSubmissions(testId);
                        }
                      }}
                    >
                      <RefreshCw size={12} className={isRefreshingSubmissions ? 'spin-smooth' : ''} />
                      <span>{isRefreshingSubmissions ? 'Refreshing...' : 'Refresh Submissions'}</span>
                    </button>
                  )}
                </div>
                
                {(!Array.isArray(adminExamSubmissions) || adminExamSubmissions.length === 0) ? (
                  <div className="cf-alert cf-alert-info">
                    Select an exam from the configured list above to view candidate answers and sheets.
                  </div>
                ) : (
                  <div className="cf-table-container">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Student ID</th>
                          <th>Candidate Name</th>
                          <th>Started</th>
                          <th>Submitted</th>
                          <th>Malpractice Warnings</th>
                          <th>Status</th>
                          <th>Marks</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(Array.isArray(adminExamSubmissions) ? adminExamSubmissions : []).map((s, idx) => (
                          <tr key={idx}>
                            <td>{s.studentId}</td>
                            <td style={{ fontWeight: 'bold' }}>{s.candidateName}</td>
                            <td style={{ fontSize: '8pt', color: '#555' }}>
                              {new Date(s.startedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                            </td>
                            <td style={{ fontSize: '8pt', color: '#555' }}>
                              <div>
                                {s.submittedAt ? `${new Date(s.submittedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST` : (s.status === 'evaluated' ? 'Graded' : (s.status === 'submitted' ? 'Submitted' : 'In Progress'))}
                              </div>
                              {s.receivedAt && s.submittedAt && Math.abs(new Date(s.receivedAt).getTime() - new Date(s.submittedAt).getTime()) >= 1000 && (
                                <div style={{ fontSize: '7pt', color: '#64748b' }} title="Authoritative server wire arrival timestamp">
                                  Recv: {new Date(s.receivedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST (+{Math.round((new Date(s.receivedAt).getTime() - new Date(s.submittedAt).getTime()) / 1000)}s)
                                </div>
                              )}
                            </td>
                            <td>
                              <span style={{
                                color: (Number(s.proctoringLog?.fullscreenExits || 0) + Number(s.proctoringLog?.tabSwitches || 0)) > 1 ? '#be123c' : '#475569',
                                fontWeight: 'bold'
                              }}>
                                Exits: {s.proctoringLog?.fullscreenExits || 0} • Tabs: {s.proctoringLog?.tabSwitches || 0}
                              </span>
                            </td>
                            <td>
                              <span className={`status-badge ${
                                s.status === 'evaluated' ? 'status-eligible' :
                                s.status === 'submitted' ? 'status-pending' :
                                s.status === 'auto-submitted' ? 'status-pending' : 'status-ineligible'
                              }`} style={{ fontSize: '7.5pt', padding: '1px 5px' }}>
                                {s.status?.toUpperCase() || 'STARTED'}
                              </span>
                            </td>
                            <td style={{ fontWeight: 'bold' }}>
                              {(() => {
                                if (s.verificationStatus === 'annulled' || s.eirfStatus === 'rejected') {
                                  return 0;
                                }
                                const resolvedObjections = (s.objections || []).filter(o =>
                                  (o.status === 'resolved' || o.status === 'resolved_accepted') &&
                                  o.resolvedMarks !== undefined && o.resolvedMarks !== null
                                );
                                if (resolvedObjections.length > 0 && Array.isArray(s.answers) && s.answers.length > 0) {
                                  const matchedIndices = new Set();
                                  let total = s.answers.reduce((sum, a, idx) => {
                                    const resObjIdx = resolvedObjections.findIndex(o =>
                                      o.questionIndex === idx || (o.questionId && String(o.questionId) === String(a.questionId))
                                    );
                                    if (resObjIdx !== -1) matchedIndices.add(resObjIdx);
                                    const resObj = resObjIdx !== -1 ? resolvedObjections[resObjIdx] : null;
                                    const qScore = resObj
                                      ? Number(resObj.resolvedMarks)
                                      : (a.isManuallyGraded
                                          ? Number(a.score || 0)
                                          : ((a.aiEvaluation?.isEvaluated === true || a.aiEvaluation?.status === 'completed') && a.aiEvaluation?.score !== undefined
                                              ? Number(a.aiEvaluation.score)
                                              : Number(a.score || 0)));
                                    return sum + qScore;
                                  }, 0);
                                  resolvedObjections.forEach((ro, rIdx) => {
                                    if (!matchedIndices.has(rIdx)) {
                                      total += Number(ro.resolvedMarks || 0);
                                    }
                                  });
                                  return total;
                                }
                                if (s.evaluation?.totalScore !== undefined && s.evaluation?.totalScore !== null) {
                                  return Number(s.evaluation.totalScore);
                                }
                                if (s.totalScore !== undefined && s.totalScore !== null) {
                                  return Number(s.totalScore);
                                }
                                if (s.score !== undefined && s.score !== null) {
                                  return Number(s.score);
                                }
                                if (s.answers && Array.isArray(s.answers) && s.answers.length > 0) {
                                  return s.answers.reduce((sum, a) => {
                                    const pts = ((a.aiEvaluation?.isEvaluated === true || a.aiEvaluation?.status === 'completed') && a.aiEvaluation?.score !== undefined)
                                      ? Number(a.aiEvaluation.score)
                                      : Number(a.score || 0);
                                    return sum + pts;
                                  }, 0);
                                }
                                return s.status === 'evaluated' ? (Number(s.evaluation?.mcqScore || 0) + Number(s.evaluation?.codingScore || 0) + Number(s.evaluation?.webScore || 0)) : `${s.evaluation?.mcqScore || 0} (MCQ)`;
                              })()}
                            </td>
                            <td>
                              <button
                                className="cf-btn-primary"
                                style={{ padding: '3px 8px', fontSize: '8pt' }}
                                onClick={() => {
                                  if (resetManualEditedFlags) resetManualEditedFlags();
                                  setSelectedExamSubmission(s);
                                  const relatedTest = adminTests.find(t => (t.id || t._id) === s.testId);
                                  const initialScores = {};
                                  const subObjections = Array.isArray(s.objections) ? s.objections : [];
                                  s.answers?.forEach((ans, aIdx) => {
                                    const q = relatedTest?.questions?.find(quest => String(quest.id || quest._id) === String(ans.questionId));
                                    const resObj = subObjections.find(o =>
                                      (o.status === 'resolved' || o.status === 'resolved_accepted') &&
                                      (o.questionIndex === aIdx || (o.questionId && String(o.questionId) === String(ans.questionId)))
                                    );
                                    if (resObj && resObj.resolvedMarks !== undefined && resObj.resolvedMarks !== null) {
                                      initialScores[ans.questionId] = Number(resObj.resolvedMarks);
                                    } else if ((ans.isManuallyGraded || ans.isObjectionResolved) && ans.score !== undefined && ans.score !== null) {
                                      initialScores[ans.questionId] = Number(ans.score);
                                    } else if (q) {
                                      if (q.grantBonusToAll || q.isBonus || ans.isBonusAwarded) {
                                        initialScores[ans.questionId] = Number(q.points || 0);
                                      } else if (ans.type === 'mcq' || ans.type === 'scc' || ans.type === 'mcc' || q.type === 'mcq' || q.type === 'scc' || q.type === 'mcc') {
                                        const isMulti = q.type === 'mcc' || q.isMultiChoice === true || (Array.isArray(q.correctOptionIndices) && q.correctOptionIndices.length > 1);
                                        if (isMulti) {
                                          const correctArr = Array.isArray(q.correctOptionIndices) && q.correctOptionIndices.length > 0
                                            ? q.correctOptionIndices
                                            : (q.correctOptionIndex !== undefined && q.correctOptionIndex !== null ? [q.correctOptionIndex] : []);
                                          const selArr = Array.isArray(ans.selectedOptionIndices) && ans.selectedOptionIndices.length > 0
                                            ? ans.selectedOptionIndices
                                            : (ans.selectedOptionIndex !== undefined && ans.selectedOptionIndex !== null ? [ans.selectedOptionIndex] : []);
                                          initialScores[ans.questionId] = calculateMccQuestionScore(
                                            Number(q.points || 0),
                                            correctArr,
                                            selArr,
                                            Boolean(relatedTest?.enablePartialCredit)
                                          ).score;
                                        } else {
                                          const expected = Number(q.correctOptionIndex ?? (Array.isArray(q.correctOptionIndices) ? q.correctOptionIndices[0] : 0));
                                          const candSelected = Number(ans.selectedOptionIndex ?? (Array.isArray(ans.selectedOptionIndices) ? ans.selectedOptionIndices[0] : -1));
                                          initialScores[ans.questionId] = expected === candSelected ? Number(q.points || 0) : 0;
                                        }
                                      } else if (ans.type === 'web' && (ans.aiEvaluation?.isEvaluated === true || ans.aiEvaluation?.status === 'completed') && ans.aiEvaluation?.score !== undefined) {
                                        initialScores[ans.questionId] = Number(ans.aiEvaluation.score);
                                      } else if (ans.score !== undefined && ans.score !== null && ans.score > 0) {
                                        initialScores[ans.questionId] = Number(ans.score);
                                      } else {
                                        initialScores[ans.questionId] = 0;
                                      }
                                    } else {
                                      initialScores[ans.questionId] = Number(ans.score || 0);
                                    }
                                  });
                                  setAdminGradingAnswers(initialScores);
                                  setAdminGradingCodingScore(s.evaluation?.codingScore || 0);
                                  setAdminGradingFeedback(s.evaluation?.feedback || '');
                                  setAdminReevalStatus(s.reevaluation?.status || 'pending');
                                  setAdminReevalResolutionFeedback(s.reevaluation?.resolutionFeedback || '');
                                }}
                              >
                                {s.status === 'evaluated' ? 'Re-Grade' : 'Evaluate'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* DETAILED CANDIDATE EVALUATION MODAL */}
              {selectedExamSubmission && (() => {
                const testConfig = adminTests.find(t => (t.id || t._id) === selectedExamSubmission.testId);
                const rawTotalScore = Object.values(adminGradingAnswers).reduce((sum, v) => sum + (Number(v) || 0), 0);
                const maxTestMarks = testConfig?.marks || selectedExamSubmission.totalScore || selectedExamSubmission.evaluation?.totalScore || 100;
                const currentTotalScore = Math.min(rawTotalScore, maxTestMarks);

                const modalContent = (
                  <div
                    style={{
                      position: 'fixed',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      backgroundColor: 'rgba(15, 23, 42, 0.75)',
                      backdropFilter: 'blur(3px)',
                      WebkitBackdropFilter: 'blur(3px)',
                      display: 'flex',
                      justifyContent: 'center',
                      alignItems: 'center',
                      zIndex: 999999,
                      padding: '20px 16px',
                      boxSizing: 'border-box'
                    }}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) setSelectedExamSubmission(null);
                    }}
                  >
                    <div
                      className="cf-card"
                      style={{
                        width: '100%',
                        maxWidth: '960px',
                        maxHeight: '92vh',
                        display: 'flex',
                        flexDirection: 'column',
                        backgroundColor: '#ffffff',
                        borderRadius: '8px',
                        border: '1px solid #b9c9fe',
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(0, 0, 0, 0.08)',
                        overflow: 'hidden',
                        margin: 'auto 0',
                        padding: 0,
                        boxSizing: 'border-box'
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {/* Modal Header */}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          borderBottom: '2px solid #e2e8f0',
                          padding: '16px 24px',
                          backgroundColor: '#f8fafc',
                          flexShrink: 0
                        }}
                      >
                        <div>
                          <h3 style={{ fontSize: '13pt', color: '#002147', margin: 0, fontWeight: 'bold' }}>
                            Candidate Evaluation &amp; Grade Sheet
                          </h3>
                          <div style={{ fontSize: '9.5pt', color: '#475569', marginTop: '3px' }}>
                            Student: <strong>{selectedExamSubmission.candidateName}</strong> ({selectedExamSubmission.studentId})
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                            <span style={{ backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1d4ed8', padding: '6px 14px', borderRadius: '20px', fontWeight: 'bold', fontSize: '10pt' }}>
                              Total: {currentTotalScore} / {maxTestMarks} pts
                            </span>
                            {rawTotalScore > maxTestMarks && (
                              <span style={{ fontSize: '7.5pt', color: '#b45309', backgroundColor: '#fffbeb', border: '1px solid #fcd34d', padding: '2px 8px', borderRadius: '4px', marginTop: '4px' }}>
                                Notice: Sum of questions ({rawTotalScore} pts) exceeds max test marks ({maxTestMarks} pts). Final score will be capped at {maxTestMarks} pts.
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="cf-btn-secondary"
                            style={{ padding: '6px 14px', fontSize: '9pt', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}
                            onClick={() => setSelectedExamSubmission(null)}
                          >
                            <X size={15} /> Close
                          </button>
                        </div>
                      </div>

                      {/* Modal Scrollable Body */}
                      <div style={{ overflowY: 'auto', padding: '24px', flex: 1 }}>

                      {/* Proctoring & Test Info Banner */}
                      <div className="cf-alert cf-alert-info" style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '15px', alignItems: 'center', backgroundColor: '#f8fafc', borderColor: '#cbd5e1' }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <strong>Test Title:</strong> {selectedExamSubmission.testTitle || testConfig?.title}
                        </span>
                        <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <AlertTriangle size={15} style={{ color: (Number(selectedExamSubmission.proctoringLog?.fullscreenExits || 0) + Number(selectedExamSubmission.proctoringLog?.tabSwitches || 0)) > 1 ? '#be123c' : '#d97706' }} />
                          <span>Fullscreen Exits: <strong>{selectedExamSubmission.proctoringLog?.fullscreenExits || 0}</strong> • Tab Switches: <strong>{selectedExamSubmission.proctoringLog?.tabSwitches || 0}</strong></span>
                        </span>
                      </div>

                      {/* Answer Sheets List */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginBottom: '25px' }}>
                        <h4 style={{ color: '#002147', fontWeight: 'bold', fontSize: '11pt', borderBottom: '2px solid #3b5998', paddingBottom: '6px', margin: 0 }}>
                          Itemized Question Evaluation ({selectedExamSubmission.answers?.length || 0} Questions)
                        </h4>

                        {selectedExamSubmission.answers?.map((ans, idx) => {
                          const questionConfig = testConfig?.questions?.[idx] || testConfig?.questions?.find(q => String(q.id || q._id) === String(ans.questionId));
                          const maxPts = Number(questionConfig?.points || 0);
                          const isBonusQuestion = Boolean(questionConfig?.grantBonusToAll || questionConfig?.isBonus);

                          let calculatedAutoScore = 0;
                          if (isBonusQuestion) {
                            calculatedAutoScore = maxPts;
                          } else if ((ans.type === 'mcq' || ans.type === 'scc' || ans.type === 'mcc' || questionConfig?.type === 'mcq' || questionConfig?.type === 'scc' || questionConfig?.type === 'mcc') && questionConfig) {
                            const isMulti = questionConfig.type === 'mcc' || questionConfig.isMultiChoice === true || (Array.isArray(questionConfig.correctOptionIndices) && questionConfig.correctOptionIndices.length > 1);
                            if (isMulti) {
                              const correctArr = Array.isArray(questionConfig.correctOptionIndices) && questionConfig.correctOptionIndices.length > 0
                                ? questionConfig.correctOptionIndices
                                : (questionConfig.correctOptionIndex !== undefined && questionConfig.correctOptionIndex !== null ? [questionConfig.correctOptionIndex] : []);
                              const selArr = Array.isArray(ans.selectedOptionIndices) && ans.selectedOptionIndices.length > 0
                                ? ans.selectedOptionIndices
                                : (ans.selectedOptionIndex !== undefined && ans.selectedOptionIndex !== null ? [ans.selectedOptionIndex] : []);
                              calculatedAutoScore = calculateMccQuestionScore(
                                maxPts,
                                correctArr,
                                selArr,
                                Boolean(testConfig?.enablePartialCredit)
                              ).score;
                            } else {
                              const expected = Number(questionConfig.correctOptionIndex ?? (Array.isArray(questionConfig.correctOptionIndices) ? questionConfig.correctOptionIndices[0] : 0));
                              const candSelected = Number(ans.selectedOptionIndex ?? (Array.isArray(ans.selectedOptionIndices) ? ans.selectedOptionIndices[0] : -1));
                              calculatedAutoScore = expected === candSelected ? maxPts : 0;
                            }
                          } else if (ans.type === 'coding' && questionConfig) {
                            if (ans.testCaseResults && ans.testCaseResults.length > 0) {
                              calculatedAutoScore = ans.testCaseResults.reduce((sum, tc) => {
                                const pts = Number(tc.scoredPoints !== undefined ? tc.scoredPoints : (tc.status === 'Accepted' ? (tc.points || 0) : 0));
                                return sum + pts;
                              }, 0);
                            } else {
                              calculatedAutoScore = Number(ans.score || 0);
                            }
                          } else if (ans.type === 'web' && (ans.aiEvaluation?.isEvaluated === true || ans.aiEvaluation?.status === 'completed') && ans.aiEvaluation?.score !== undefined) {
                            calculatedAutoScore = Number(ans.aiEvaluation.score || 0);
                          } else {
                            calculatedAutoScore = Number(ans.score || 0);
                          }
                          calculatedAutoScore = Math.max(0, Math.min(calculatedAutoScore, maxPts));

                          return (
                            <div key={idx} style={{ padding: '16px', border: '1px solid #cbd5e1', borderRadius: '6px', backgroundColor: '#f8fafc' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', borderBottom: '1px solid #e2e8f0', paddingBottom: '8px' }}>
                                <h5 style={{ fontSize: '10pt', fontWeight: 'bold', color: '#002147', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span>Question {idx + 1}: {(questionConfig?.type === 'mcc' || (questionConfig?.type === 'mcq' && (questionConfig?.isMultiChoice || (Array.isArray(questionConfig?.correctOptionIndices) && questionConfig?.correctOptionIndices.length > 1)))) ? 'MCC' : ((questionConfig?.type === 'scc' || questionConfig?.type === 'mcq') ? 'SCC' : (questionConfig?.type || ans.type)?.toUpperCase())}</span>
                                  {isBonusQuestion && (
                                    <span style={{ fontSize: '7.5pt', backgroundColor: '#fef3c7', color: '#b45309', padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                                      BONUS QUESTION (+{maxPts} pts)
                                    </span>
                                  )}
                                </h5>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                  <span style={{ fontSize: '8pt', backgroundColor: calculatedAutoScore > 0 ? '#dcfce7' : '#f1f5f9', color: calculatedAutoScore > 0 ? '#15803d' : '#475569', border: `1px solid ${calculatedAutoScore > 0 ? '#86efac' : '#cbd5e1'}`, padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                                    Auto Grade: {calculatedAutoScore} / {maxPts} pts
                                  </span>
                                  <span style={{ fontSize: '8.5pt', backgroundColor: '#e2e8f0', color: '#475569', padding: '2px 10px', borderRadius: '4px', fontWeight: 'bold' }}>
                                    Max Points: {maxPts}
                                  </span>
                                </div>
                              </div>

                              {/* Question Title & Description */}
                              <RichText
                                text={questionConfig?.title || "No question title available"}
                                style={{ fontSize: '9.5pt', color: '#333', fontWeight: 'bold', marginBottom: '8px' }}
                              />

                              {questionConfig?.description && (
                                <RichText
                                  text={questionConfig.description}
                                  style={{ fontSize: '9pt', color: '#475569', backgroundColor: '#f1f5f9', padding: '10px', borderRadius: '4px', marginBottom: '10px', fontFamily: 'sans-serif', lineHeight: '1.5' }}
                                />
                              )}

                              {/* Question Image */}
                              {questionConfig?.imageUrl && (
                                <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', padding: '6px', backgroundColor: '#fff', textAlign: 'center', marginBottom: '10px' }}>
                                  <img
                                    src={questionConfig.imageUrl}
                                    alt="Question Diagram"
                                    style={{ maxWidth: '100%', maxHeight: '200px', objectFit: 'contain' }}
                                  />
                                </div>
                              )}

                              {/* MCQ / SCC / MCC Answers Display */}
                              {(ans.type === 'mcq' || ans.type === 'scc' || ans.type === 'mcc' || questionConfig?.type === 'mcq' || questionConfig?.type === 'scc' || questionConfig?.type === 'mcc') && questionConfig && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
                                  {questionConfig.options?.map((opt, optIdx) => {
                                    const isMulti = questionConfig.type === 'mcc' || questionConfig.isMultiChoice === true || (Array.isArray(questionConfig.correctOptionIndices) && questionConfig.correctOptionIndices.length > 1);
                                    const correctArr = Array.isArray(questionConfig.correctOptionIndices) && questionConfig.correctOptionIndices.length > 0
                                      ? questionConfig.correctOptionIndices.map(Number)
                                      : (questionConfig.correctOptionIndex !== null && questionConfig.correctOptionIndex !== undefined ? [Number(questionConfig.correctOptionIndex)] : []);
                                    const selectedArr = Array.isArray(ans.selectedOptionIndices) && ans.selectedOptionIndices.length > 0
                                      ? ans.selectedOptionIndices.map(Number)
                                      : (ans.selectedOptionIndex !== null && ans.selectedOptionIndex !== undefined ? [Number(ans.selectedOptionIndex)] : []);

                                    const isCandidateSelect = selectedArr.includes(optIdx);
                                    const isCorrectKey = correctArr.includes(optIdx);
                                    
                                    let borderStyle = '1px solid #cbd5e1';
                                    let bgStyle = '#fff';
                                    let badgeText = '';

                                    if (isCorrectKey && isCandidateSelect) {
                                      borderStyle = '2px solid #10b981';
                                      bgStyle = '#ecfdf5';
                                      badgeText = 'Candidate Choice (Correct)';
                                    } else if (isCorrectKey && !isCandidateSelect) {
                                      borderStyle = '2px solid #10b981';
                                      bgStyle = '#ecfdf5';
                                      badgeText = isMulti ? 'Correct Key (Missed by Candidate)' : 'Correct Answer Key';
                                    } else if (isCandidateSelect && !isCorrectKey) {
                                      borderStyle = '2px solid #ef4444';
                                      bgStyle = '#fef2f2';
                                      badgeText = 'Candidate Choice (Incorrect)';
                                    }

                                    return (
                                      <div
                                        key={optIdx}
                                        style={{
                                          padding: '10px 12px',
                                          borderRadius: '4px',
                                          border: borderStyle,
                                          backgroundColor: bgStyle,
                                          fontSize: '9pt',
                                          display: 'flex',
                                          justifyContent: 'space-between',
                                          alignItems: 'center'
                                        }}
                                      >
                                        <span>Option {optIdx + 1}: {opt}</span>
                                        {badgeText && (
                                          <span style={{ fontSize: '7.5pt', fontWeight: 'bold', color: isCorrectKey ? '#047857' : '#b91c1c' }}>
                                            {badgeText}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {/* Itemized Score Input for MCQ */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', backgroundColor: '#ffffff', padding: '8px 12px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                    <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>Award Question Score:</span>
                                    <input
                                      type="number"
                                      step="0.25"
                                      className="cf-input"
                                      style={{ width: '80px', padding: '4px 8px', fontWeight: 'bold', color: '#002147' }}
                                      min={0}
                                      max={maxPts}
                                      value={adminGradingAnswers[ans.questionId] ?? 0}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.min(Number(e.target.value || 0), maxPts));
                                        if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                        setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: val }));
                                      }}
                                    />
                                    <span style={{ fontSize: '8pt', color: '#64748b' }}>/ {maxPts} points</span>
                                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0 }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: calculatedAutoScore }));
                                        }}
                                      >
                                        Reset Auto ({calculatedAutoScore} pts)
                                      </button>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0, color: '#b45309', backgroundColor: '#fffbeb', borderColor: '#fcd34d' }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: maxPts }));
                                        }}
                                      >
                                        Full Points ({maxPts} pts)
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Coding Answers Display */}
                              {ans.type === 'coding' && (
                                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                  <span className="cf-label" style={{ display: 'block', fontWeight: 'bold', fontSize: '9pt' }}>
                                    Candidate Submitted Source Code:
                                  </span>
                                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', overflow: 'hidden' }}>
                                    <Editor
                                      height="240px"
                                      language={ans.selectedLanguage || 'cpp'}
                                      theme="vs-light"
                                      value={ans.submittedCode || '// No code submitted'}
                                      options={{
                                        readOnly: true,
                                        minimap: { enabled: false },
                                        fontSize: 12,
                                        lineNumbers: 'on',
                                        automaticLayout: true
                                      }}
                                    />
                                  </div>

                                  {/* Autograder Verification Status */}
                                  <div style={{ marginTop: '10px', padding: '12px', border: '1px solid #cbd5e1', borderRadius: '4px', backgroundColor: '#f1f5f9' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                      <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>Autograder Verification Status:</span>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '8pt', margin: 0, display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
                                        onClick={() => runAdminCodeVerification(ans.questionId, ans.submittedCode, questionConfig?.testCases, { autoUpdateScore: !(ans.isManuallyGraded || ans.isObjectionResolved) })}
                                        disabled={codingEvaluationResults[ans.questionId]?.isRunning}
                                      >
                                        {codingEvaluationResults[ans.questionId]?.isRunning ? (
                                          <>
                                            <Loader2 className="spinner" size={10} style={{ width: '10px', height: '10px' }} /> Re-running...
                                          </>
                                        ) : (
                                          'Run Compiler Test Cases'
                                        )}
                                      </button>
                                    </div>

                                    {(() => {
                                      const evalData = codingEvaluationResults[ans.questionId];
                                      const isRunning = Boolean(evalData?.isRunning);
                                      const compErr = evalData ? evalData.compileError : ans.compileError;
                                      const tcResults = evalData?.results || (ans.testCaseResults && ans.testCaseResults.length > 0 ? ans.testCaseResults : null);

                                      if (isRunning) {
                                        return (
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '8.5pt', color: '#64748b', padding: '5px 0' }}>
                                            <Loader2 className="spinner" size={14} style={{ color: '#3b5998', width: '14px', height: '14px' }} />
                                            <span>Compiling source code and executing test cases on host server...</span>
                                          </div>
                                        );
                                      }

                                      if (compErr) {
                                        return (
                                          <div style={{ borderLeft: '4px solid #ef4444', backgroundColor: '#fef2f2', padding: '10px', borderRadius: '2px', fontSize: '8.5pt', fontFamily: 'monospace', color: '#b91c1c', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                                            <strong>Compilation Error:</strong><br />
                                            {compErr}
                                          </div>
                                        );
                                      }

                                      if (tcResults && tcResults.length > 0) {
                                        return (
                                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                            {tcResults.map((res, rIdx) => {
                                              const authorTc = questionConfig?.testCases?.[rIdx] ||
                                                questionConfig?.testCases?.find(tc => String(tc.id || tc._id) === String(res.testCaseId || res.id || res.testCaseIndex)) ||
                                                {};
                                              const tcId = authorTc._id || authorTc.id || res._id || res.id || (20260101 + rIdx);
                                              const statusLower = String(res.status || '').toLowerCase();
                                              const isPassed = res.passed === true || statusLower === 'accepted' || statusLower === 'passed' || statusLower.includes('accept');

                                              // Authoritative benchmark input for admin (never hidden)
                                              let rawInp = (authorTc.input !== undefined && authorTc.input !== null && String(authorTc.input).trim() !== '')
                                                ? authorTc.input
                                                : (authorTc.sampleInput ?? (res.input && !String(res.input).includes('[Hidden') ? res.input : ''));

                                              // Authoritative benchmark expected output for admin (never hidden)
                                              let rawExp = (authorTc.output !== undefined && authorTc.output !== null && String(authorTc.output).trim() !== '')
                                                ? authorTc.output
                                                : (authorTc.expectedOutput ?? (authorTc.sampleOutput ?? (res.expectedOutput && !String(res.expectedOutput).includes('[Hidden') ? res.expectedOutput : '')));

                                              // Authoritative candidate actual output for admin (never hidden)
                                              let rawAct = '';
                                              if (res.actualOutput !== undefined && res.actualOutput !== null && !String(res.actualOutput).includes('[Hidden')) {
                                                rawAct = res.actualOutput;
                                              } else if (res.stdout !== undefined && res.stdout !== null && !String(res.stdout).includes('[Hidden')) {
                                                rawAct = res.stdout;
                                              } else if (res.userOutput !== undefined && res.userOutput !== null && !String(res.userOutput).includes('[Hidden')) {
                                                rawAct = res.userOutput;
                                              } else if (isPassed) {
                                                rawAct = rawExp || '(matched expected)';
                                              } else {
                                                rawAct = res.status || '(failed)';
                                              }

                                              const fmt = (v) => {
                                                if (v === undefined || v === null || String(v).trim() === '') return '(empty)';
                                                const str = String(v).replace(/\r\n/g, ' ↵ ').replace(/\n/g, ' ↵ ').trim();
                                                return str.length > 90 ? str.substring(0, 90) + '...' : str;
                                              };

                                              const isSample = Boolean(authorTc.isSample || res.isSample);

                                              return (
                                                <div key={rIdx} style={{ fontSize: '8.5pt', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
                                                  <div style={{
                                                    padding: '6px 10px',
                                                    backgroundColor: isPassed ? '#f0fdf4' : '#fef2f2',
                                                    borderBottom: '1px solid #cbd5e1',
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    fontWeight: 'bold'
                                                  }}>
                                                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px', color: isPassed ? '#166534' : '#991b1b' }}>
                                                      {isPassed ? <Check size={14} /> : <X size={14} />}
                                                      <span>Testcase #{tcId} ({isSample ? 'Sample' : 'Hidden Benchmark'}): {res.status || (isPassed ? 'Accepted' : 'Failed')}</span>
                                                    </span>
                                                    <span style={{ fontSize: '8pt', color: '#64748b' }}>
                                                      Points: {res.points !== undefined ? res.points : (authorTc.points || 0)}
                                                      {res.executionTimeMs ? (" • " + res.executionTimeMs + "ms") : ''}
                                                    </span>
                                                  </div>
                                                  <div style={{ padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '8pt', color: '#475569', fontFamily: 'monospace' }}>
                                                    <div><strong>Input:</strong> <code title={String(rawInp || '(empty)')}>{fmt(rawInp)}</code></div>
                                                    <div><strong>Expected Output:</strong> <code title={String(rawExp || '(empty)')}>{fmt(rawExp)}</code></div>
                                                    <div><strong>Candidate Output:</strong> <code title={String(rawAct || '(empty)')} style={{ color: isPassed ? '#166534' : '#991b1b' }}>{fmt(rawAct)}</code></div>
                                                    {res.stderr && <div style={{ color: '#b91c1c' }}><strong>Stderr:</strong> <code title={String(res.stderr)}>{fmt(res.stderr)}</code></div>}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        );
                                      }

                                      return (
                                        <span style={{ fontSize: '8.5pt', color: '#64748b', fontStyle: 'italic' }}>Autograder is ready. Click 'Run Compiler Test Cases' or wait for background verification.</span>
                                      );
                                    })()}
                                  </div>

                                  {/* Itemized Score Input for Coding */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '8px', backgroundColor: '#ffffff', padding: '8px 12px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                    <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>Award Question Score:</span>
                                    <input
                                      type="number"
                                      step="0.25"
                                      className="cf-input"
                                      style={{ width: '80px', padding: '4px 8px', fontWeight: 'bold', color: '#002147' }}
                                      min={0}
                                      max={maxPts}
                                      value={adminGradingAnswers[ans.questionId] ?? 0}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.min(Number(e.target.value || 0), maxPts));
                                        if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                        setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: val }));
                                      }}
                                    />
                                    <span style={{ fontSize: '8pt', color: '#64748b' }}>/ {maxPts} points</span>
                                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0 }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: calculatedAutoScore }));
                                        }}
                                      >
                                        Reset Auto ({calculatedAutoScore} pts)
                                      </button>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0, color: '#b45309', backgroundColor: '#fffbeb', borderColor: '#fcd34d' }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: maxPts }));
                                        }}
                                      >
                                        Full Points ({maxPts} pts)
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {/* Web Workspace Submitted Answers */}
                              {ans.type === 'web' && (
                                <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                  <span className="cf-label" style={{ display: 'block', fontWeight: 'bold', fontSize: '9pt' }}>
                                    Candidate Submitted Web Page (HTML/CSS/JS):
                                  </span>
                                  
                                  {/* Tab Switchers */}
                                  <div style={{ display: 'flex', gap: '5px', marginBottom: '5px' }}>
                                    {['html', 'css', 'js', 'preview'].map(tab => (
                                      <button
                                        key={tab}
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{
                                          padding: '3px 10px',
                                          fontSize: '8pt',
                                          margin: 0,
                                          backgroundColor: (adminActiveWebTabs[ans.questionId] || 'preview') === tab ? '#e2e8f0' : '#ffffff',
                                          fontWeight: (adminActiveWebTabs[ans.questionId] || 'preview') === tab ? 'bold' : 'normal'
                                        }}
                                        onClick={() => setAdminActiveWebTabs(prev => ({ ...prev, [ans.questionId]: tab }))}
                                      >
                                        {tab.toUpperCase()}
                                      </button>
                                    ))}
                                  </div>

                                  {/* Tab Contents */}
                                  {(adminActiveWebTabs[ans.questionId] || 'preview') === 'html' && (
                                    <pre style={{ backgroundColor: '#1e1e1e', color: '#d4d4d4', fontFamily: 'Consolas, monospace', fontSize: '8.5pt', padding: '12px', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                                      {ans.submittedHtml || '<!-- No HTML submitted -->'}
                                    </pre>
                                  )}
                                  {(adminActiveWebTabs[ans.questionId] || 'preview') === 'css' && (
                                    <pre style={{ backgroundColor: '#1e1e1e', color: '#d4d4d4', fontFamily: 'Consolas, monospace', fontSize: '8.5pt', padding: '12px', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                                      {ans.submittedCss || '/* No CSS submitted */'}
                                    </pre>
                                  )}
                                  {(adminActiveWebTabs[ans.questionId] || 'preview') === 'js' && (
                                    <pre style={{ backgroundColor: '#1e1e1e', color: '#d4d4d4', fontFamily: 'Consolas, monospace', fontSize: '8.5pt', padding: '12px', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto', margin: 0, whiteSpace: 'pre-wrap' }}>
                                      {ans.submittedJs || '// No JS submitted'}
                                    </pre>
                                  )}
                                  {(adminActiveWebTabs[ans.questionId] || 'preview') === 'preview' && (
                                    <div style={{ border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
                                      <iframe
                                        title="Web Sandbox Grading Preview"
                                        srcDoc={`
                                          <!DOCTYPE html>
                                          <html>
                                            <head>
                                              <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
                                              <base href="https://invalid-sandbox-origin.invalid/">
                                              <style>
                                                html, body {
                                                  margin: 0;
                                                  padding: 10px;
                                                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                                                  word-wrap: break-word;
                                                  word-break: break-word;
                                                  overflow-x: hidden;
                                                  box-sizing: border-box;
                                                }
                                                *, *:before, *:after {
                                                  box-sizing: inherit;
                                                }
                                                img, video, iframe, canvas {
                                                  max-width: 100%;
                                                  height: auto;
                                                  display: block;
                                                }
                                                pre, code {
                                                  white-space: pre-wrap;
                                                  word-break: break-all;
                                                }
                                              </style>
                                              <style>${ans.submittedCss || ''}</style>
                                            </head>
                                            <body>
                                              ${ans.submittedHtml || ''}
                                              <script>${ans.submittedJs || ''}</script>
                                            </body>
                                          </html>
                                        `}
                                        sandbox="allow-scripts"
                                        style={{ width: '100%', height: '310px', border: 'none', backgroundColor: '#ffffff' }}
                                      />
                                    </div>
                                  )}

                                  {/* AI Evaluation Breakdown Card */}
                                  {ans.aiEvaluation && (ans.aiEvaluation.isEvaluated || ans.aiEvaluation.status === 'completed') ? (
                                    <div style={{ backgroundColor: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: '6px', padding: '12px 14px', marginTop: '4px' }}>
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                          <span style={{ fontSize: '8.5pt', fontWeight: 'bold', color: '#6d28d9', backgroundColor: '#ede9fe', padding: '3px 8px', borderRadius: '4px', border: '1px solid #c4b5fd' }}>
                                            AI Evaluated: {ans.aiEvaluation.score} / {maxPts} pts ({ans.aiEvaluation.percentage}%)
                                          </span>
                                          {ans.aiEvaluation.modelUsed && (
                                            <span style={{ fontSize: '7.5pt', color: '#7c3aed', backgroundColor: '#ffffff', padding: '2px 6px', borderRadius: '3px', border: '1px solid #ddd6fe' }}>
                                              {ans.aiEvaluation.modelUsed}
                                            </span>
                                          )}
                                        </div>
                                        {ans.aiEvaluation.evaluatedAt && (
                                          <span style={{ fontSize: '7.5pt', color: '#6b7280' }}>
                                            {new Date(ans.aiEvaluation.evaluatedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                                          </span>
                                        )}
                                      </div>
                                      {ans.aiEvaluation.feedback && (
                                        <div style={{ fontSize: '8.5pt', color: '#334155', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '4px', padding: '10px', lineHeight: '1.5', whiteSpace: 'pre-wrap' }}>
                                          <strong style={{ color: '#4c1d95', display: 'block', marginBottom: '4px', fontSize: '8pt', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                            Marking Breakdown &amp; Feedback Rationale:
                                          </strong>
                                          {ans.aiEvaluation.feedback}
                                        </div>
                                      )}
                                    </div>
                                  ) : ans.aiEvaluation?.status === 'pending' ? (
                                    <div style={{ fontSize: '8pt', color: '#6d28d9', backgroundColor: '#f5f3ff', padding: '6px 10px', borderRadius: '4px', border: '1px solid #ddd6fe', fontStyle: 'italic' }}>
                                      AI evaluation is queued and will process automatically.
                                    </div>
                                  ) : null}

                                  {/* Itemized Score Input for Web */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '5px', backgroundColor: '#ffffff', padding: '8px 12px', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                                    <span style={{ fontSize: '9pt', fontWeight: 'bold', color: '#002147' }}>Award Question Score:</span>
                                    <input
                                      type="number"
                                      step="0.25"
                                      className="cf-input"
                                      style={{ width: '80px', padding: '4px 8px', fontWeight: 'bold', color: '#002147' }}
                                      min={0}
                                      max={maxPts}
                                      value={adminGradingAnswers[ans.questionId] ?? 0}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.min(Number(e.target.value || 0), maxPts));
                                        if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                        setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: val }));
                                      }}
                                    />
                                    <span style={{ fontSize: '8pt', color: '#64748b' }}>/ {maxPts} points</span>
                                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '6px' }}>
                                      {ans.aiEvaluation?.score !== undefined && (ans.aiEvaluation?.isEvaluated === true || ans.aiEvaluation?.status === 'completed') && (
                                        <button
                                          type="button"
                                          className="cf-btn-secondary"
                                          style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0, color: '#7c3aed', backgroundColor: '#f5f3ff', borderColor: '#ddd6fe' }}
                                          onClick={() => {
                                            if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                            setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: Number(ans.aiEvaluation.score) }));
                                          }}
                                        >
                                          Apply AI Score ({ans.aiEvaluation.score} pts)
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0, color: '#b45309', backgroundColor: '#fffbeb', borderColor: '#fcd34d' }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: maxPts }));
                                        }}
                                      >
                                        Full Points ({maxPts} pts)
                                      </button>
                                      <button
                                        type="button"
                                        className="cf-btn-secondary"
                                        style={{ padding: '2px 8px', fontSize: '7.5pt', margin: 0 }}
                                        onClick={() => {
                                          if (markQuestionManuallyEdited) markQuestionManuallyEdited(ans.questionId);
                                          setAdminGradingAnswers(prev => ({ ...prev, [ans.questionId]: 0 }));
                                        }}
                                      >
                                        Zero (0 pts)
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                    {/* Grading Form */}
                    <form onSubmit={handleSaveEvaluation} style={{ borderTop: '2px solid #cbd5e1', paddingTop: '18px' }}>
                      
                      {/* Contested Re-evaluation Info */}
                      {selectedExamSubmission.reevaluation?.applied && (
                        <div style={{ backgroundColor: '#fffbeb', border: '1px solid #fef3c7', padding: '15px', borderRadius: '6px', marginBottom: '20px', fontSize: '9pt', display: 'flex', flexDirection: 'column', gap: '10px', lineHeight: '1.5' }}>
                          <h5 style={{ fontWeight: 'bold', color: '#b45309', fontSize: '9.5pt', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <ShieldAlert size={16} />
                            <span>ACTIVE RE-EVALUATION CLAIM FILED</span>
                          </h5>
                          
                          {selectedExamSubmission.reevaluation.complainedQuestions?.length > 0 && (
                            <div>
                              <span style={{ fontWeight: 'bold', color: '#78350f' }}>Contested Questions: </span>
                              <span style={{ fontSize: '8pt', backgroundColor: '#fef3c7', border: '1px solid #f59e0b', padding: '2px 8px', borderRadius: '4px', fontWeight: 'bold' }}>
                                {selectedExamSubmission.reevaluation.complainedQuestions.map(qId => {
                                  const foundQIdx = testConfig?.questions?.findIndex(q => q.id === qId);
                                  return foundQIdx !== -1 ? `Q${foundQIdx + 1}` : qId;
                                }).join(', ')}
                              </span>
                            </div>
                          )}

                          <div>
                            <div style={{ fontWeight: 'bold', color: '#78350f' }}>Candidate Complaint Text:</div>
                            <div style={{ backgroundColor: '#ffffff', padding: '10px', borderRadius: '4px', border: '1px solid #fef3c7', whiteSpace: 'pre-wrap', color: '#333' }}>
                              {selectedExamSubmission.reevaluation.complaintText}
                            </div>
                          </div>

                          {selectedExamSubmission.reevaluation.proofImages?.length > 0 && (
                            <div>
                              <div style={{ fontWeight: 'bold', color: '#78350f', marginBottom: '6px' }}>Candidate Screen Proofs:</div>
                              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                {selectedExamSubmission.reevaluation.proofImages.map((imgUrl, imgIdx) => (
                                  <a key={imgIdx} href={imgUrl} target="_blank" rel="noreferrer" style={{ display: 'block', width: '80px', height: '80px', border: '1px solid #cbd5e1', borderRadius: '4px', overflow: 'hidden' }}>
                                    <img src={imgUrl} alt={`Proof screenshot ${imgIdx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '15px', borderTop: '1px solid #fef3c7', paddingTop: '15px' }}>
                            <div className="cf-input-group">
                              <label className="cf-label" style={{ color: '#78350f', fontWeight: 'bold' }}>Re-evaluation Status:</label>
                              <select
                                className="cf-input"
                                value={adminReevalStatus}
                                onChange={e => setAdminReevalStatus(e.target.value)}
                                style={{ padding: '8px 12px', fontSize: '9pt' }}
                              >
                                <option value="pending">Pending Review</option>
                                <option value="resolved">Resolve Claim</option>
                                <option value="rejected">Reject Claim</option>
                              </select>
                            </div>
                            <div className="cf-input-group">
                              <label className="cf-label" style={{ color: '#78350f', fontWeight: 'bold' }}>Resolution Response Remarks:</label>
                              <textarea
                                className="cf-input"
                                rows="2"
                                value={adminReevalResolutionFeedback}
                                onChange={e => setAdminReevalResolutionFeedback(e.target.value)}
                                placeholder="Explain your resolution decision to the candidate..."
                                style={{ padding: '8px 12px', fontSize: '9pt' }}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      <h4 style={{ color: '#002147', fontWeight: 'bold', fontSize: '11pt', marginBottom: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <FileEdit size={16} />
                        <span>Score Sheet Finalization</span>
                      </h4>
                      
                      <div className="cf-form-grid" style={{ gridTemplateColumns: '1fr 2fr', gap: '15px', marginBottom: '15px' }}>
                        <div className="cf-input-group">
                          <label className="cf-label">Total Evaluated Score</label>
                          <div style={{ fontSize: '14pt', fontWeight: 'bold', color: '#10b981', padding: '6px 0' }}>
                            {currentTotalScore} / {maxTestMarks} pts
                          </div>
                          <span style={{ fontSize: '7.5pt', color: '#64748b' }}>
                            Auto-calculated live total across all itemized questions
                          </span>
                        </div>
                        <div className="cf-input-group">
                          <label className="cf-label">Evaluator Comments &amp; Feedback</label>
                          <textarea
                            className="cf-input"
                            rows="2"
                            required
                            value={adminGradingFeedback}
                            onChange={e => setAdminGradingFeedback(e.target.value)}
                            placeholder="Provide feedback remarks for candidate..."
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                        <button type="button" className="cf-btn-secondary" onClick={() => setSelectedExamSubmission(null)}>
                          Cancel
                        </button>
                        <button type="submit" className="cf-btn-primary">
                          Save &amp; Finalize Evaluation
                        </button>
                      </div>
                    </form>
                      </div>
                    </div>
                  </div>
                );

                return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
              })()}

            </div>
  );
}
