import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Lock,
  FileText,
  ArrowLeft,
  ArrowRight,
  Send,
  Save
} from 'lucide-react';
import RegistrationStepper from '../components/registration/RegistrationStepper';
import StepPersonal from '../components/registration/StepPersonal';
import StepContactsOtp from '../components/registration/StepContactsOtp';
import StepAcademicsSupport from '../components/registration/StepAcademicsSupport';
import StepCoursesHistory from '../components/registration/StepCoursesHistory';
import StepDocumentsUndertaking from '../components/registration/StepDocumentsUndertaking';
import StepReviewTerms from '../components/registration/StepReviewTerms';
import { extractComprehensiveClientSecurity } from '../utils/clientSecurity';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function StudentRegistration({
  apiBase = '/api',
  studentProfile,
  systemConfig,
  regError,
  regSuccess,
  regForm,
  setRegForm,
  markRegDirty,
  photoFile,
  sigFile,
  undertakingFile,
  supportingDocFile,
  handleStudentRegistrationSubmit,
  handlePhotoChange,
  handleSigChange,
  handleUndertakingChange,
  handleSupportingDocChange,
  formatMediaUrl,
  coursesList = []
}) {
  const [currentStep, setCurrentStep] = useState(1);
  const [maxReachedStep, setMaxReachedStep] = useState(1);
  const [stepErrors, setStepErrors] = useState({});
  const [coursesConfirmed, setCoursesConfirmed] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);

  // Guard preventing auto-save from clobbering stored draft before initial restore commits
  const hasHydratedDraftRef = useRef(false);

  // Dynamic semester + persistent previous archive context
  const [contextLoading, setContextLoading] = useState(false);
  const [regContext, setRegContext] = useState(null);

  // College Email OTP state
  const [verifiedEmail, setVerifiedEmail] = useState(
    () => (studentProfile?.registrationEmailVerified ? String(studentProfile?.registrationVerifiedCollegeEmail || '').trim().toLowerCase() : '')
  );
  const [otpCode, setOtpCode] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpCooldownSec, setOtpCooldownSec] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpSuccess, setOtpSuccess] = useState('');

  // Cross-device server draft save state
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftStatusMsg, setDraftStatusMsg] = useState('');

  // Undertaking PDF download state
  const [downloadingUndertaking, setDownloadingUndertaking] = useState(false);
  const [undertakingRefId, setUndertakingRefId] = useState(
    () => studentProfile?.registrationData?.undertakingRefId || studentProfile?.registrationDraft?.undertakingRefId || ''
  );

  // Silent behind-the-scenes device & network security metadata
  const silentTelemetryRef = useRef(null);

  const candidateId = studentProfile?.id || studentProfile?._id || studentProfile?.studentId;
  // Stable key tied to candidateId so async context loading never splits the draft key mid-session
  const draftStorageKey = candidateId ? `bics_reg_draft_v2_${candidateId}` : null;

  const updateField = useCallback((key, val) => {
    markRegDirty?.();
    setRegForm(prev => ({ ...prev, [key]: val }));
  }, [setRegForm, markRegDirty]);

  const setRegFormWithDirty = useCallback((updater) => {
    markRegDirty?.();
    setRegForm(updater);
  }, [setRegForm, markRegDirty]);

  // Cooldown timer for College Email OTP
  useEffect(() => {
    if (otpCooldownSec <= 0) return undefined;
    const t = setTimeout(() => setOtpCooldownSec(s => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpCooldownSec]);

  // Collect silent security metadata quietly in the background
  useEffect(() => {
    let active = true;
    extractComprehensiveClientSecurity()
      .then(meta => {
        if (active) silentTelemetryRef.current = meta;
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Load Registration Context (current courses, credits, persistent previous semesters, OTP state)
  const loadRegistrationContext = useCallback(async () => {
    if (!candidateId) return;
    setContextLoading(true);
    try {
      const res = await fetch(`${apiBase}/candidate/registration-context/${encodeURIComponent(candidateId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.success) {
        setRegContext(data);
        const srvCand = data.candidate;
        if (srvCand?.registrationEmailVerified && srvCand?.registrationVerifiedCollegeEmail) {
          setVerifiedEmail(String(srvCand.registrationVerifiedCollegeEmail).trim().toLowerCase());
        }
      }
    } catch {
    } finally {
      setContextLoading(false);
    }
  }, [apiBase, candidateId]);

  useEffect(() => {
    loadRegistrationContext();
  }, [loadRegistrationContext]);

  // Restore local draft / server draft ONCE before auto-save ever runs
  useEffect(() => {
    if (!draftStorageKey || studentProfile?.registrationSubmitted || hasHydratedDraftRef.current) return;
    hasHydratedDraftRef.current = true;
    try {
      const raw = localStorage.getItem(draftStorageKey);
      const localParsed = raw ? JSON.parse(raw) : null;
      const serverDraft = studentProfile?.registrationDraft || null;

      const localTs = Number(localParsed?.savedAt || 0);
      const serverTs = serverDraft?.updatedAt ? new Date(serverDraft.updatedAt).getTime() : 0;
      const chosen = (serverDraft && serverTs > localTs) ? serverDraft : localParsed;

      if (chosen && typeof chosen.form === 'object') {
        setRegForm(prev => {
          const merged = { ...prev };
          for (const [k, v] of Object.entries(chosen.form)) {
            const curVal = merged[k];
            const isEmpty = curVal === '' || curVal === undefined || curVal === null ||
              (Array.isArray(curVal) && curVal.length === 0) ||
              (typeof curVal === 'object' && !Array.isArray(curVal) && Object.values(curVal).every(x => !x));
            if (isEmpty && v !== undefined && v !== null && v !== '') {
              merged[k] = v;
            }
          }
          if (!merged.legalName && studentProfile?.name) merged.legalName = studentProfile.name;
          return merged;
        });
        if (chosen.currentStep >= 1 && chosen.currentStep <= 6) setCurrentStep(chosen.currentStep);
        if (chosen.maxReachedStep >= 1 && chosen.maxReachedStep <= 6) setMaxReachedStep(chosen.maxReachedStep);
        if (typeof chosen.coursesConfirmed === 'boolean') setCoursesConfirmed(chosen.coursesConfirmed);
        if (chosen.undertakingRefId) setUndertakingRefId(chosen.undertakingRefId);
      }
    } catch {}
  }, [draftStorageKey, studentProfile?.registrationSubmitted, studentProfile?.registrationDraft, studentProfile?.name, setRegForm]);

  // Auto-save form + step state safely ONLY after initial hydration ran
  useEffect(() => {
    if (!draftStorageKey || studentProfile?.registrationSubmitted || !hasHydratedDraftRef.current) return;
    try {
      localStorage.setItem(draftStorageKey, JSON.stringify({
        form: regForm,
        currentStep,
        maxReachedStep,
        coursesConfirmed,
        undertakingRefId,
        savedAt: Date.now()
      }));
    } catch {}
  }, [draftStorageKey, regForm, currentStep, maxReachedStep, coursesConfirmed, undertakingRefId, studentProfile?.registrationSubmitted]);

  // Ensure legalName defaults cleanly to candidate name if blank
  useEffect(() => {
    if (studentProfile?.name && !regForm.legalName) {
      setRegForm(prev => prev.legalName ? prev : { ...prev, legalName: studentProfile.name });
    }
  }, [studentProfile?.name, regForm.legalName, setRegForm]);

  if (!studentProfile || !systemConfig) return null;

  const isRegistrationOpen =
    Boolean(systemConfig.courseRegistrationActive) ||
    studentProfile.registrationStatus === 'Rejected' ||
    Boolean(regContext?.courseRegistrationActive);

  const normalizedCollegeEmail = String(regForm.collegeEmail || '').trim().toLowerCase();
  const isCollegeEmailVerified = Boolean(
    normalizedCollegeEmail &&
    verifiedEmail &&
    verifiedEmail === normalizedCollegeEmail
  );

  // Normalized courses fallback when context is still loading
  const resolvedCurrentCourses = Array.isArray(regContext?.currentCourses) && regContext.currentCourses.length > 0
    ? regContext.currentCourses
    : (coursesList || []).map((line) => {
        const parts = String(line).split(' - ');
        const code = parts[0]?.trim() || line;
        const name = parts.slice(1).join(' - ').trim() || line;
        const isLab = code.toUpperCase().endsWith('L');
        return {
          courseCode: code,
          courseName: name,
          courseType: isLab ? 'lab' : 'theory',
          credits: isLab ? 2 : 4,
          examMode: isLab ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)',
          isRepeatCourse: false
        };
      });

  const handleSaveServerDraft = async (silent = false) => {
    if (!candidateId || studentProfile?.registrationSubmitted) return;
    if (!silent) {
      setSavingDraft(true);
      setDraftStatusMsg('');
    }
    try {
      const res = await fetch(`${apiBase}/candidate/registration-draft/${encodeURIComponent(candidateId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form: regForm,
          currentStep,
          maxReachedStep,
          coursesConfirmed,
          undertakingRefId
        })
      });
      if (!silent && res.ok) {
        setDraftStatusMsg('Draft synced to server cleanly.');
        setTimeout(() => setDraftStatusMsg(''), 3500);
      }
    } catch {
      if (!silent) setDraftStatusMsg('Saved locally (server offline).');
    } finally {
      if (!silent) setSavingDraft(false);
    }
  };

  const handleSendCollegeOtp = async () => {
    setOtpError('');
    setOtpSuccess('');
    if (!EMAIL_RE.test(normalizedCollegeEmail)) {
      setOtpError('Please enter any valid email address for College Email first.');
      return;
    }
    setSendingOtp(true);
    try {
      const res = await fetch(`${apiBase}/candidate/send-verification-code/${encodeURIComponent(candidateId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: 'registration_college_email',
          type: 'registration',
          email: normalizedCollegeEmail
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerifiedEmail('');
        setOtpCode('');
        setOtpSentTo(normalizedCollegeEmail);
        setOtpCooldownSec(data.cooldownSec || 60);
        setOtpSuccess(data.message || `6-digit verification code sent to ${normalizedCollegeEmail}.`);
      } else {
        if (typeof data.waitSec === 'number' && data.waitSec > 0) setOtpCooldownSec(data.waitSec);
        setOtpError(data.error || 'Could not send OTP to this college email.');
      }
    } catch {
      setOtpError('Network error while contacting OTP verification service.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyCollegeOtp = async () => {
    setOtpError('');
    setOtpSuccess('');
    if (otpCode.trim().length !== 6) {
      setOtpError('Please enter the 6-digit verification code sent to your college email.');
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await fetch(`${apiBase}/candidate/verify-code/${encodeURIComponent(candidateId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: otpCode.trim(),
          type: 'registration',
          email: normalizedCollegeEmail
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setVerifiedEmail(String(data.verifiedEmail || normalizedCollegeEmail).trim().toLowerCase());
        setOtpSentTo('');
        setOtpCode('');
        setOtpSuccess('College Email verified successfully via OTP.');
      } else {
        setOtpError(data.error || 'Invalid OTP code.');
      }
    } catch {
      setOtpError('Network error during OTP verification.');
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleDownloadUndertakingPdf = async () => {
    setStepErrors(prev => ({ ...prev, undertaking: '' }));
    setDownloadingUndertaking(true);
    try {
      const res = await fetch(`${apiBase}/candidate/undertaking-template/${encodeURIComponent(candidateId)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draft: {
            legalName: regForm.legalName,
            preferredName: regForm.preferredName,
            dob: regForm.dob,
            collegeEmail: regForm.collegeEmail,
            personalPhone: regForm.personalPhone,
            permanentAddress: regForm.permanentAddress,
            residenceType: regForm.residenceType,
            fatherName: regForm.fatherName,
            emergencyName: regForm.emergencyName,
            undertakingRefId
          }
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setStepErrors(prev => ({ ...prev, undertaking: errData.error || 'Failed to generate undertaking letter PDF.' }));
        return;
      }
      const refHeader = res.headers.get('X-Undertaking-Ref');
      if (refHeader) setUndertakingRefId(refHeader);

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `BICS_Undertaking_${studentProfile.studentId || 'Candidate'}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setStepErrors(prev => ({ ...prev, undertaking: 'Network error generating undertaking PDF.' }));
    } finally {
      setDownloadingUndertaking(false);
    }
  };

  const validateStep = (stepId) => {
    const errs = {};
    if (stepId === 1) {
      if (!String(regForm.legalName || '').trim()) errs.legalName = 'Full Legal Name is required.';
      if (!String(regForm.preferredName || '').trim()) errs.preferredName = 'Preferred Name is required.';
      if (!String(regForm.dob || '').trim()) errs.dob = 'Date of Birth is required.';
      if (!String(regForm.gender || '').trim()) errs.gender = 'Please select gender.';
      if (!String(regForm.nationality || '').trim()) errs.nationality = 'Nationality is required.';
      if (regForm.abcApaarId && regForm.abcApaarId.replace(/\D/g, '').length !== 12) {
        errs.abcApaarId = 'ABC / APAAR ID should be 12 digits if provided.';
      }
    } else if (stepId === 2) {
      if (!String(regForm.personalPhone || '').trim()) errs.personalPhone = 'Personal mobile is required.';
      if (!EMAIL_RE.test(String(regForm.personalEmail || '').trim())) errs.personalEmail = 'Valid personal email is required.';
      if (!EMAIL_RE.test(normalizedCollegeEmail)) {
        errs.collegeEmail = 'Please enter a valid email address.';
      } else if (!isCollegeEmailVerified) {
        errs.collegeEmail = 'Verify your College Email with the 6-digit OTP before proceeding.';
      }
      if (!String(regForm.permanentAddress || '').trim() || !String(regForm.permStruct?.city || '').trim()) {
        errs.permanentAddress = 'Please enter full Permanent Domicile address (Street, City, State & PIN).';
      }
      if (!String(regForm.localAddress || '').trim()) {
        errs.localAddress = 'Current local residence address is required.';
      }
      if (!String(regForm.billingAddress || '').trim()) errs.billingAddress = 'Billing address is required.';
      if (!String(regForm.fatherName || '').trim()) errs.fatherName = 'Father / Parent 1 Name is required.';
      if (!String(regForm.motherName || '').trim()) errs.motherName = 'Mother / Parent 2 Name is required.';
      if (!String(regForm.emergencyName || '').trim()) errs.emergencyName = 'Emergency guardian name is required.';
      if (!String(regForm.emergencyRelation || '').trim()) errs.emergencyRelation = 'Guardian relationship is required.';
      if (!String(regForm.emergencyPhone || '').trim()) errs.emergencyPhone = 'Guardian phone is required.';
      if (!String(regForm.emergencyAddress || '').trim()) errs.emergencyAddress = 'Guardian address is required.';
    } else if (stepId === 3) {
      if (!String(regForm.xBoard || '').trim()) errs.xBoard = 'Select Class X board.';
      if (!String(regForm.xSchool || '').trim()) errs.xSchool = 'Class X school name is required.';
      if (!String(regForm.xYear || '').trim() || regForm.xYear.length < 4) errs.xYear = 'Valid 4-digit year required.';
      if (!String(regForm.xScoreValue || '').trim()) errs.xScoreValue = 'Class X score is required.';
      if (!String(regForm.xiiBoard || '').trim()) errs.xiiBoard = 'Select Class XII / Diploma board.';
      if (!String(regForm.xiiStream || '').trim()) errs.xiiStream = 'Select stream / branch.';
      if (!String(regForm.xiiInstitution || '').trim()) errs.xiiInstitution = 'Class XII institution name is required.';
      if (!String(regForm.xiiYear || '').trim() || regForm.xiiYear.length < 4) errs.xiiYear = 'Valid 4-digit year required.';
      if (!String(regForm.xiiScoreValue || '').trim()) errs.xiiScoreValue = 'Class XII score is required.';
      if (regForm.accommodationRequired && !String(regForm.accommodationDetails || '').trim()) {
        errs.accommodationDetails = 'Please specify the requested accommodation details.';
      }
    } else if (stepId === 4) {
      if (!coursesConfirmed) errs.coursesConfirmed = 'Please confirm your semester course load & academic history to proceed.';
    } else if (stepId === 5) {
      const canReuse = studentProfile.registrationStatus === 'Rejected' || Boolean(studentProfile.registrationSubmitted);
      const existing = studentProfile.registrationData || {};
      if (!photoFile && !(canReuse && existing.photoUrl)) errs.photo = 'Official photograph upload is required.';
      if (!sigFile && !(canReuse && existing.signatureUrl)) errs.signature = 'Specimen signature upload is required.';
      if (!undertakingFile && !(canReuse && existing.undertakingUrl)) errs.undertaking = 'Signed handwritten undertaking letter scan is required.';
      if (regForm.accommodationRequired && !supportingDocFile && !(canReuse && existing.supportingDocUrl)) {
        errs.supportingDoc = 'Supporting certificate/document upload is required for Examination Accommodation requests.';
      }
    } else if (stepId === 6) {
      if (!termsAccepted) errs.termsAccepted = 'You must accept all Terms, Integrity & Privacy conditions.';
    }
    setStepErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleNextStep = () => {
    if (!validateStep(currentStep)) return;
    const next = Math.min(6, currentStep + 1);
    setCurrentStep(next);
    setMaxReachedStep(m => Math.max(m, next));
    handleSaveServerDraft(true);
  };

  const handlePrevStep = () => {
    setStepErrors({});
    setCurrentStep(s => Math.max(1, s - 1));
  };

  const handleWizardSubmit = async (e) => {
    e.preventDefault();
    if (!validateStep(6)) return;
    let clientMeta = silentTelemetryRef.current;
    if (!clientMeta) {
      clientMeta = await extractComprehensiveClientSecurity().catch(() => ({}));
      silentTelemetryRef.current = clientMeta;
    }
    handleStudentRegistrationSubmit(e, {
      termsAccepted: true,
      acceptedTermsVersion: 'v2026.2',
      securityMetadata: clientMeta || {},
      undertakingRefId,
      draftStorageKey
    });
  };

  const semTitle = regContext?.activeSemester?.title || regContext?.activeSemester?.semesterCode || 'Active Semester';

  return (
    <div className="reg-wizard-shell">
      {studentProfile.registrationSubmitted ? (
        <div className="cf-card">
          <div className="cf-card-title">
            <CheckCircle size={16} style={{ color: '#1e3a8a' }} />
            <span>Registration Status</span>
          </div>
          {studentProfile.registrationStatus === 'Approved' ? (
            <div className="reg-inline-alert is-success" style={{ marginTop: 0, padding: '12px 14px', fontSize: '9.2pt' }}>
              Your course registration has been verified and <strong>APPROVED</strong> by the administrator. Your profile and Hall Ticket records are active.
            </div>
          ) : (
            <div style={{ padding: '12px 14px', backgroundColor: '#f0f4fa', border: '1px solid #bfdbfe', borderRadius: '5px', color: '#1e3a8a', fontSize: '9.2pt' }}>
              Your course registration has been submitted and locked successfully. It is currently <strong>PENDING</strong> verification by the Department of Examination.
            </div>
          )}
        </div>
      ) : !isRegistrationOpen ? (
        <div className="cf-card">
          <div className="cf-card-title">
            <Lock size={16} style={{ color: '#1e3a8a' }} />
            <span>Registration Status</span>
          </div>
          <div style={{ padding: '12px 14px', backgroundColor: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '5px', color: '#334155', fontSize: '9.2pt' }}>
            Course Registration is currently closed by the administrator.
          </div>
        </div>
      ) : (
        <div className="cf-card">
          <div className="cf-card-title">
            <FileText size={16} style={{ color: '#3b5998' }} />
            <span>Course Registration Form</span>
          </div>

          <div className="reg-hero-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <FileText size={20} style={{ color: '#1e3a8a' }} />
              <div>
                <h2 className="reg-hero-title">Semester Course Registration &amp; Official Student Dossier</h2>
                <p className="reg-hero-sub">
                  {semTitle} • Student ID: <strong>{studentProfile.studentId}</strong> • All progress is automatically preserved across steps.
                </p>
              </div>
            </div>
            <span className="reg-pill-subtle">Step {currentStep} of 6</span>
          </div>

          {studentProfile.registrationStatus === 'Rejected' && (
            <div className="reg-inline-alert is-error" style={{ marginTop: 0, marginBottom: '16px', padding: '12px 14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={16} style={{ color: '#991b1b' }} />
                <strong>Registration Rejected — Action Required</strong>
              </div>
              <div style={{ marginTop: '4px', lineHeight: 1.5 }}>
                Your previous submission was returned by the Examination Cell. Your previously filled data and valid files have been retained—update only the flagged items and re-submit.
                {studentProfile.registrationReview?.remarks && (
                  <div style={{ marginTop: '6px', padding: '6px 10px', backgroundColor: '#ffffff', border: '1px solid #fecaca', borderRadius: '4px', color: '#7f1d1d' }}>
                    <strong>Admin Remarks:</strong> {studentProfile.registrationReview.remarks}
                  </div>
                )}
              </div>
            </div>
          )}

          {regError && <div className="cf-alert cf-alert-error" style={{ marginBottom: '14px' }}>{regError}</div>}
          {regSuccess && <div className="cf-alert cf-alert-success" style={{ marginBottom: '14px' }}>{regSuccess}</div>}

          <RegistrationStepper
            currentStep={currentStep}
            maxReachedStep={maxReachedStep}
            onStepSelect={(stepId) => {
              setStepErrors({});
              setCurrentStep(stepId);
            }}
          />

          <form onSubmit={handleWizardSubmit}>
            {currentStep === 1 && (
              <StepPersonal
                regForm={regForm}
                updateField={updateField}
                studentProfile={studentProfile}
                activeSemester={regContext?.activeSemester}
                errors={stepErrors}
              />
            )}

            {currentStep === 2 && (
              <StepContactsOtp
                regForm={regForm}
                setRegForm={setRegFormWithDirty}
                updateField={updateField}
                errors={stepErrors}
                isCollegeEmailVerified={isCollegeEmailVerified}
                otpCode={otpCode}
                setOtpCode={setOtpCode}
                otpSentTo={otpSentTo}
                otpCooldownSec={otpCooldownSec}
                sendingOtp={sendingOtp}
                verifyingOtp={verifyingOtp}
                otpError={otpError}
                otpSuccess={otpSuccess}
                onSendCollegeOtp={handleSendCollegeOtp}
                onVerifyCollegeOtp={handleVerifyCollegeOtp}
              />
            )}

            {currentStep === 3 && (
              <StepAcademicsSupport
                regForm={regForm}
                setRegForm={setRegFormWithDirty}
                updateField={updateField}
                errors={stepErrors}
              />
            )}

            {currentStep === 4 && (
              <StepCoursesHistory
                activeSemester={regContext?.activeSemester}
                currentCourses={resolvedCurrentCourses}
                creditSummary={regContext?.creditSummary}
                previousSemesters={regContext?.previousSemesters || []}
                cumulativeCgpa={regContext?.cumulativeCgpa}
                coursesConfirmed={coursesConfirmed}
                setCoursesConfirmed={setCoursesConfirmed}
                contextLoading={contextLoading}
                errors={stepErrors}
              />
            )}

            {currentStep === 5 && (
              <StepDocumentsUndertaking
                studentProfile={studentProfile}
                photoFile={photoFile}
                sigFile={sigFile}
                undertakingFile={undertakingFile}
                supportingDocFile={supportingDocFile}
                accommodationRequired={Boolean(regForm.accommodationRequired)}
                handlePhotoChange={handlePhotoChange}
                handleSigChange={handleSigChange}
                handleUndertakingChange={handleUndertakingChange}
                handleSupportingDocChange={handleSupportingDocChange}
                downloadingUndertaking={downloadingUndertaking}
                undertakingRefId={undertakingRefId}
                onDownloadUndertakingPdf={handleDownloadUndertakingPdf}
                formatMediaUrl={formatMediaUrl}
                errors={stepErrors}
              />
            )}

            {currentStep === 6 && (
              <StepReviewTerms
                regForm={regForm}
                studentProfile={studentProfile}
                activeSemester={regContext?.activeSemester}
                currentCourses={resolvedCurrentCourses}
                creditSummary={regContext?.creditSummary}
                isCollegeEmailVerified={isCollegeEmailVerified}
                photoFile={photoFile}
                sigFile={sigFile}
                undertakingFile={undertakingFile}
                supportingDocFile={supportingDocFile}
                formatMediaUrl={formatMediaUrl}
                termsAccepted={termsAccepted}
                setTermsAccepted={setTermsAccepted}
                onJumpToStep={(targetStep) => {
                  setStepErrors({});
                  setCurrentStep(targetStep);
                }}
                errors={stepErrors}
              />
            )}

            <div className="reg-nav-footer">
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                {currentStep > 1 && (
                  <button
                    type="button"
                    className="reg-btn-secondary-subtle"
                    onClick={handlePrevStep}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <ArrowLeft size={14} /> Previous Step
                  </button>
                )}
                <button
                  type="button"
                  className="reg-btn-secondary-subtle"
                  disabled={savingDraft}
                  onClick={() => handleSaveServerDraft(false)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Save size={13} /> {savingDraft ? 'Saving Draft...' : 'Save Draft'}
                </button>
                {draftStatusMsg && (
                  <span style={{ fontSize: '8pt', color: '#166534', fontWeight: 600 }}>{draftStatusMsg}</span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontSize: '8.2pt', color: '#64748b' }}>
                  Step {currentStep} of 6
                </span>
                {currentStep < 6 ? (
                  <button
                    type="button"
                    className="reg-btn-primary-subtle"
                    onClick={handleNextStep}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    Next Step <ArrowRight size={14} />
                  </button>
                ) : (
                  <button
                    type="submit"
                    className="reg-btn-primary-subtle"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
                  >
                    <Send size={14} /> Submit Registration Dossier
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
