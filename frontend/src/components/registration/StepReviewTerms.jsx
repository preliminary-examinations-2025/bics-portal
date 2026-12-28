import React, { useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2, FileCheck2, Lock, Pencil } from 'lucide-react';

const PORTAL_TERMS_AND_PRIVACY = [
  {
    title: 'Automated Device, Browser & Security Telemetry Collection',
    body: 'Behind the scenes upon registration submission and during examination sessions, the BICS Portal records device and network security metadata—including IP address, GeoIP/ISP/proxy indicators, operating system build, browser capabilities, display configuration, CPU/memory hints, timezone, and authoritative server timestamps—strictly for anti-impersonation auditing and academic integrity.'
  },
  {
    title: 'Official Photograph & Server-Side Biometric Matching',
    body: 'Your uploaded Official Photograph becomes your authoritative institutional biometric reference (referencePhotoUrl). It appears on Hall Tickets, Grade Statements, and Official Transcripts, and is evaluated server-side during online tests to confirm candidate identity.'
  },
  {
    title: 'OTP-Verified Institutional College Email Binding',
    body: 'Your OTP-verified College Email acts as your official institutional contact channel for security verification codes, assessment alerts, Re-ESE / Backlog schedules, and official academic notices.'
  },
  {
    title: 'Handwritten Academic Undertaking Addressed to Course Instructor',
    body: 'You certify that the downloaded Undertaking Letter was printed, transcribed in your own handwriting inside the declaration lines, signed in wet ink without digital falsification or proxy assistance, and scanned clearly for permanent record retention.'
  },
  {
    title: 'Qualifying Academics, Course Load & Repeat/Backlog Accountability',
    body: 'You declare that Class X/XII scores, residential/guardian records, assigned current-semester theory and laboratory courses, total credit weights, and any carried-forward Repeat Backlog courses are accurate under BICS Academic Regulations.'
  },
  {
    title: 'Examination Integrity & BICS Terminal Compliance',
    body: 'Registered candidates consent to BICS Online Terminal proctoring safeguards—including fullscreen enforcement, focus/window monitoring, webcam/audio verification, and cryptographic submission logs—across all scheduled examinations and lab evaluations.'
  },
  {
    title: 'Verification Lock, Administrative Remarks & Resubmission Policy',
    body: 'Once submitted, your dossier locks pending Examination Cell review. If returned as Rejected with administrative remarks, previously verified data and valid documents remain preserved so you need only rectify flagged sections before resubmitting.'
  },
  {
    title: 'Persistent Academic Archive & Restricted Data Access',
    body: 'Enrolled semester course histories, credits, grades, and transcripts are stored persistently across semester transitions in the BICS Academic Archive database, whereas device/network security telemetry remains restricted exclusively to Examination Cell administrators and invigilators.'
  },
  {
    title: 'Zero-Tolerance Misrepresentation & Disciplinary Sanctions',
    body: 'Submitting falsified academic credentials, placeholder photographs, unverified contacts, forged undertaking letters, or tampering with portal integrity checks renders semester registration invalid and subject to disciplinary review by the Controller of Examinations.'
  }
];

function cleanVal(v, fallback = '—') {
  if (v === null || v === undefined) return fallback;
  const s = String(v).trim();
  return s.length > 0 ? s : fallback;
}

export default function StepReviewTerms({
  regForm,
  studentProfile,
  activeSemester,
  currentCourses = [],
  creditSummary = {},
  isCollegeEmailVerified,
  photoFile,
  sigFile,
  undertakingFile,
  supportingDocFile,
  formatMediaUrl,
  termsAccepted,
  setTermsAccepted,
  onJumpToStep,
  errors = {}
}) {
  const existing = studentProfile?.registrationData || {};
  const canReuse = studentProfile?.registrationStatus === 'Rejected' || Boolean(studentProfile?.registrationSubmitted);
  const totalCredits = creditSummary?.totalCredits ?? currentCourses.reduce((a, c) => a + (Number(c.credits) || 0), 0);

  const [photoPreview, setPhotoPreview] = useState('');
  const [sigPreview, setSigPreview] = useState('');

  useEffect(() => {
    if (photoFile) {
      const url = URL.createObjectURL(photoFile);
      setPhotoPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setPhotoPreview(canReuse && existing.photoUrl ? (formatMediaUrl ? formatMediaUrl(existing.photoUrl) : existing.photoUrl) : '');
    return undefined;
  }, [photoFile, canReuse, existing.photoUrl, formatMediaUrl]);

  useEffect(() => {
    if (sigFile) {
      const url = URL.createObjectURL(sigFile);
      setSigPreview(url);
      return () => URL.revokeObjectURL(url);
    }
    setSigPreview(canReuse && existing.signatureUrl ? (formatMediaUrl ? formatMediaUrl(existing.signatureUrl) : existing.signatureUrl) : '');
    return undefined;
  }, [sigFile, canReuse, existing.signatureUrl, formatMediaUrl]);

  const docRows = [
    {
      label: 'Official Candidate Photograph',
      file: photoFile,
      existingUrl: existing.photoUrl,
      required: true
    },
    {
      label: 'Candidate Specimen Signature',
      file: sigFile,
      existingUrl: existing.signatureUrl,
      required: true
    },
    {
      label: 'Signed Handwritten Undertaking Letter',
      file: undertakingFile,
      existingUrl: existing.undertakingUrl,
      required: true
    }
  ];

  if (supportingDocFile || (canReuse && existing.supportingDocUrl) || regForm.accommodationRequired) {
    docRows.push({
      label: regForm.accommodationRequired ? 'Accommodation / Medical Certificate' : 'Supporting Qualifying Document',
      file: supportingDocFile,
      existingUrl: existing.supportingDocUrl,
      required: Boolean(regForm.accommodationRequired)
    });
  }

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileCheck2 size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">6. Complete Dossier Review, Terms &amp; Final Submission</h3>
        </div>
        <span className="reg-pill-success">
          <CheckCircle2 size={11} /> Ready for Submission
        </span>
      </div>

      <p className="reg-section-desc">
        Verify all information below before submitting your dossier. Use any section&apos;s <strong>Edit</strong> button to revise details without losing progress.
      </p>

      <div className="reg-dossier-stack">
        {/* 1. PERSONAL IDENTITY & CREDENTIAL MEDIA */}
        <div className="reg-dossier-panel">
          <div className="reg-dossier-panel-head">
            <h4 className="reg-dossier-panel-title">1. Personal Identity &amp; Academic Identifiers</h4>
            <button type="button" className="reg-edit-jump" onClick={() => onJumpToStep(1)}>
              <Pencil size={10} /> Edit Step 1
            </button>
          </div>
          <div className="reg-dossier-body">
            <div className="reg-dossier-identity-wrap">
              <div className="reg-dossier-media-col">
                <div className="reg-dossier-photo-box">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Candidate portrait" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '3px' }} />
                  ) : (
                    <span style={{ fontSize: '7.5pt', color: '#94a3b8' }}>No Photo</span>
                  )}
                </div>
                <div className="reg-dossier-sig-box">
                  {sigPreview ? (
                    <img src={sigPreview} alt="Candidate signature" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  ) : (
                    <span style={{ fontSize: '7.2pt', color: '#94a3b8' }}>No Signature</span>
                  )}
                </div>
              </div>

              <table className="reg-kv-table">
                <tbody>
                  <tr>
                    <th>Full Legal Name</th>
                    <td><strong>{cleanVal(regForm.legalName)}</strong></td>
                    <th>Student ID / Roll No.</th>
                    <td><span style={{ fontFamily: 'Consolas, monospace', fontWeight: 700 }}>{cleanVal(studentProfile?.studentId)}</span></td>
                  </tr>
                  <tr>
                    <th>Preferred Display Name</th>
                    <td>{cleanVal(regForm.preferredName)}</td>
                    <th>Date of Birth</th>
                    <td>{cleanVal(regForm.dob)}</td>
                  </tr>
                  <tr>
                    <th>Gender</th>
                    <td>{cleanVal(regForm.gender)}</td>
                    <th>Blood Group</th>
                    <td>{cleanVal(regForm.bloodGroup, 'Not Specified')}</td>
                  </tr>
                  <tr>
                    <th>Nationality</th>
                    <td>{cleanVal(regForm.nationality)}</td>
                    <th>Mother Tongue</th>
                    <td>{cleanVal(regForm.motherTongue, 'Not Specified')}</td>
                  </tr>
                  <tr>
                    <th>ABC / APAAR ID</th>
                    <td>{cleanVal(regForm.abcApaarId, 'Not Linked')}</td>
                    <th>Photo ID Reference</th>
                    <td>
                      {regForm.govtIdType
                        ? `${regForm.govtIdType}${regForm.govtIdLast4 ? ` (Ending •••${regForm.govtIdLast4})` : ''}`
                        : 'Not Provided'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* 2. CONTACTS, FAMILY & STRUCTURED ADDRESSES */}
        <div className="reg-dossier-panel">
          <div className="reg-dossier-panel-head">
            <h4 className="reg-dossier-panel-title">2. Contacts, Family &amp; Residential Addresses</h4>
            <button type="button" className="reg-edit-jump" onClick={() => onJumpToStep(2)}>
              <Pencil size={10} /> Edit Step 2
            </button>
          </div>
          <div className="reg-dossier-body" style={{ padding: '6px 14px' }}>
            <table className="reg-kv-table">
              <tbody>
                <tr>
                  <th>Personal Mobile</th>
                  <td>{cleanVal(regForm.personalPhone)}</td>
                  <th>Alternate / WhatsApp</th>
                  <td>{cleanVal(regForm.alternatePhone, 'Not Provided')}</td>
                </tr>
                <tr>
                  <th>Personal Email</th>
                  <td>{cleanVal(regForm.personalEmail)}</td>
                  <th>College Email (OTP)</th>
                  <td>
                    <span>{cleanVal(regForm.collegeEmail)}</span>{' '}
                    {isCollegeEmailVerified && (
                      <span className="reg-pill-success" style={{ marginLeft: '4px', padding: '1px 7px', fontSize: '7.2pt' }}>
                        ✓ Verified
                      </span>
                    )}
                  </td>
                </tr>
                <tr>
                  <th>Father&apos;s / Parent 1</th>
                  <td>
                    {cleanVal(regForm.fatherName)}
                    {regForm.fatherOccupation ? ` • ${regForm.fatherOccupation}` : ''}
                    {regForm.fatherPhone ? ` (${regForm.fatherPhone})` : ''}
                  </td>
                  <th>Mother&apos;s / Parent 2</th>
                  <td>
                    {cleanVal(regForm.motherName)}
                    {regForm.motherOccupation ? ` • ${regForm.motherOccupation}` : ''}
                    {regForm.motherPhone ? ` (${regForm.motherPhone})` : ''}
                  </td>
                </tr>
                <tr>
                  <th>Emergency Contact</th>
                  <td>
                    {cleanVal(regForm.emergencyName)}
                    {regForm.emergencyRelation ? ` — ${regForm.emergencyRelation}` : ''}
                  </td>
                  <th>Emergency Phone / Email</th>
                  <td>
                    {cleanVal(regForm.emergencyPhone)}
                    {regForm.emergencyEmail ? ` • ${regForm.emergencyEmail}` : ''}
                  </td>
                </tr>
                <tr>
                  <th>Permanent Address</th>
                  <td colSpan={3}>{cleanVal(regForm.permanentAddress)}</td>
                </tr>
                <tr>
                  <th>Local Residence</th>
                  <td colSpan={3}>
                    <span className="reg-pill-neutral" style={{ marginRight: '6px', padding: '1px 7px', fontSize: '7.3pt' }}>
                      {cleanVal(regForm.residenceType, 'Day Scholar')}
                    </span>
                    {cleanVal(regForm.localAddress)}
                    {regForm.hostelBlockOrPgDetails ? ` (${regForm.hostelBlockOrPgDetails})` : ''}
                  </td>
                </tr>
                <tr>
                  <th>Billing Address</th>
                  <td colSpan={3}>{cleanVal(regForm.billingAddress)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 3. PRIOR ACADEMICS & ACCOMMODATIONS */}
        <div className="reg-dossier-panel">
          <div className="reg-dossier-panel-head">
            <h4 className="reg-dossier-panel-title">3. Qualifying Education, Technical Readiness &amp; Support</h4>
            <button type="button" className="reg-edit-jump" onClick={() => onJumpToStep(3)}>
              <Pencil size={10} /> Edit Step 3
            </button>
          </div>
          <div className="reg-dossier-body" style={{ padding: '6px 14px' }}>
            <table className="reg-kv-table">
              <tbody>
                <tr>
                  <th>Class X (SSC)</th>
                  <td colSpan={3}>
                    {cleanVal(regForm.xBoard)} — {cleanVal(regForm.xSchool)} • Passing Year: {cleanVal(regForm.xYear)} • Score: <strong>{cleanVal(regForm.xScoreValue)}</strong> ({cleanVal(regForm.xScoreType, 'Percentage')})
                  </td>
                </tr>
                <tr>
                  <th>Class XII / Diploma</th>
                  <td colSpan={3}>
                    {cleanVal(regForm.xiiBoard)} ({cleanVal(regForm.xiiStream)}) — {cleanVal(regForm.xiiInstitution)} • Passing Year: {cleanVal(regForm.xiiYear)} • Score: <strong>{cleanVal(regForm.xiiScoreValue)}</strong> ({cleanVal(regForm.xiiScoreType, 'Percentage')})
                  </td>
                </tr>
                <tr>
                  <th>Admission Category</th>
                  <td>{cleanVal(regForm.admissionMode)}</td>
                  <th>Laptop &amp; Primary OS</th>
                  <td>{cleanVal(regForm.hasPersonalLaptop)} • {cleanVal(regForm.preferredOs)}</td>
                </tr>
                <tr>
                  <th>Computing Exposure</th>
                  <td>
                    {(regForm.priorComputingSkills || []).length > 0 ? (
                      <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
                        {regForm.priorComputingSkills.map(sk => (
                          <span key={sk} className="reg-pill-subtle" style={{ padding: '1px 7px', fontSize: '7.4pt' }}>{sk}</span>
                        ))}
                      </div>
                    ) : 'None specified'}
                  </td>
                  <th>Exam Accommodation</th>
                  <td>
                    {regForm.accommodationRequired
                      ? <span className="reg-pill-warn">Requested: {cleanVal(regForm.accommodationDetails, 'See certificate')}</span>
                      : 'None Required'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 4. REGISTERED SEMESTER COURSES TABLE */}
        <div className="reg-dossier-panel">
          <div className="reg-dossier-panel-head">
            <h4 className="reg-dossier-panel-title">
              4. Enrolled Courses — {activeSemester?.title || activeSemester?.semesterCode || 'Active Semester'} ({totalCredits} Credits)
            </h4>
            <button type="button" className="reg-edit-jump" onClick={() => onJumpToStep(4)}>
              <Pencil size={10} /> Edit Step 4
            </button>
          </div>
          <div className="reg-dossier-body" style={{ padding: 0 }}>
            <table className="reg-table">
              <thead>
                <tr>
                  <th style={{ width: '44px', textAlign: 'center' }}>Sr.</th>
                  <th style={{ width: '115px' }}>Code</th>
                  <th>Course Title</th>
                  <th style={{ width: '80px', textAlign: 'center' }}>Type</th>
                  <th style={{ width: '75px', textAlign: 'center' }}>Credits</th>
                  <th style={{ width: '130px', textAlign: 'center' }}>Category</th>
                </tr>
              </thead>
              <tbody>
                {currentCourses.map((c, idx) => (
                  <tr key={c.courseCode || idx}>
                    <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                    <td style={{ fontWeight: 700 }}>{c.courseCode}</td>
                    <td>{c.courseName}</td>
                    <td style={{ textAlign: 'center', textTransform: 'capitalize' }}>{c.courseType || 'theory'}</td>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>{c.credits}</td>
                    <td style={{ textAlign: 'center' }}>
                      {c.isRepeatCourse ? (
                        <span className="reg-pill-warn">Repeat ({c.originSemesterCode || 'Backlog'})</span>
                      ) : (
                        <span className="reg-pill-subtle">Regular</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 5. UPLOADED DOCUMENTS VERIFICATION TABLE */}
        <div className="reg-dossier-panel">
          <div className="reg-dossier-panel-head">
            <h4 className="reg-dossier-panel-title">5. Uploaded Verification Documents</h4>
            <button type="button" className="reg-edit-jump" onClick={() => onJumpToStep(5)}>
              <Pencil size={10} /> Edit Step 5
            </button>
          </div>
          <div className="reg-dossier-body" style={{ padding: 0 }}>
            <table className="reg-table">
              <thead>
                <tr>
                  <th style={{ width: '44px', textAlign: 'center' }}>Sr.</th>
                  <th>Document Type</th>
                  <th>Attached File Reference</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {docRows.map((docRow, idx) => {
                  const hasExisting = Boolean(canReuse && docRow.existingUrl);
                  return (
                    <tr key={docRow.label}>
                      <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                      <td style={{ fontWeight: 600 }}>{docRow.label}</td>
                      <td>
                        {docRow.file ? (
                          <span className="reg-filename-truncate" title={docRow.file.name}>
                            {docRow.file.name} ({Math.round(docRow.file.size / 1024)} KB)
                          </span>
                        ) : hasExisting ? (
                          <span style={{ fontSize: '8pt', color: '#475569' }}>Existing verified file retained</span>
                        ) : (
                          <span style={{ fontSize: '8pt', color: '#94a3b8' }}>Not selected</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        {docRow.file || hasExisting ? (
                          <span className="reg-pill-success">
                            <CheckCircle2 size={11} /> {docRow.file ? 'Ready' : 'Retained'}
                          </span>
                        ) : (
                          <span className="reg-pill-warn">Missing</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Executive Plus Jakarta Sans Terms, Conditions & Privacy Policy */}
      <div className="reg-terms-card">
        <div className="reg-terms-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldCheck size={17} style={{ color: '#1e3a8a' }} />
            <div>
              <div className="reg-terms-heading">Terms, Conditions &amp; Institutional Privacy Policy</div>
              <div style={{ fontSize: '7.8pt', color: '#64748b' }}>
                Basic Introductory Computer Science Course • Student Enrollment &amp; Assessment Agreement
              </div>
            </div>
          </div>
          <span className="reg-pill-neutral" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Lock size={10} /> BICS-REG-POL-2026.2
          </span>
        </div>

        <div className="reg-terms-scroll-pjs">
          {PORTAL_TERMS_AND_PRIVACY.map((clause, idx) => (
            <div key={idx} className="reg-terms-clause-pjs">
              <span className="reg-terms-num">{String(idx + 1).padStart(2, '0')}</span>
              <div>
                <div className="reg-terms-clause-pjs-title">{clause.title}</div>
                <p className="reg-terms-clause-pjs-body">{clause.body}</p>
              </div>
            </div>
          ))}
        </div>

        <label className={`reg-checkbox-banner ${errors.termsAccepted ? 'has-error' : ''}`} style={{ marginTop: '14px', marginBottom: 0 }}>
          <input
            type="checkbox"
            checked={Boolean(termsAccepted)}
            onChange={e => setTermsAccepted(e.target.checked)}
          />
          <span>
            I have carefully read and accept all <strong>9 Terms, Academic Integrity Rules, and Security &amp; Privacy Disclosures</strong> above, and confirm my dossier is complete and accurate.
          </span>
        </label>
        {errors.termsAccepted && <span className="reg-field-err">{errors.termsAccepted}</span>}
      </div>
    </div>
  );
}
