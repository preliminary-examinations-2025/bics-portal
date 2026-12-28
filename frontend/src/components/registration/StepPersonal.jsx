import React, { useMemo } from 'react';
import { User, Calendar, BadgeCheck, CreditCard } from 'lucide-react';

const GENDER_OPTIONS = ['Male', 'Female', 'Non-Binary', 'Prefer Not to Say'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'];
const GOVT_ID_TYPES = ['Aadhaar Card', 'Passport', 'PAN Card', 'Driving License', 'Voter ID'];

export default function StepPersonal({
  regForm,
  updateField,
  studentProfile,
  activeSemester,
  errors = {}
}) {
  const semTitle = activeSemester?.title || activeSemester?.semesterCode || 'Semester I';

  const computedAge = useMemo(() => {
    if (!regForm.dob) return '';
    const birth = new Date(regForm.dob);
    if (Number.isNaN(birth.getTime())) return '';
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
    return age >= 0 && age <= 100 ? `${age} yrs` : '';
  }, [regForm.dob]);

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <User size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">1. Candidate Identity, Demographics &amp; Academic IDs</h3>
        </div>
        <span className="reg-pill-subtle">
          {semTitle} • {activeSemester?.academicYear || '2026'}
        </span>
      </div>

      <p className="reg-section-desc">
        Enter your official particulars as printed on Class X/XII marksheets and government identity records. Your Student ID and academic cohort are pre-assigned by the Examination Cell.
      </p>

      <div className="reg-two-col-layout">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Core Identity & Demographics */}
          <div className="reg-form-panel">
            <div className="reg-subcard-title">
              <User size={14} style={{ color: '#1e3a8a' }} />
              <span>Biographical Details</span>
            </div>
            <div className="cf-form-grid">
              <div className="cf-input-group">
                <label className="cf-label">
                  Full Legal Name <span className="reg-req">*</span>
                </label>
                <input
                  type="text"
                  className={`cf-input ${errors.legalName ? 'reg-input-error' : ''}`}
                  value={regForm.legalName}
                  onChange={e => updateField('legalName', e.target.value)}
                  placeholder="As printed on Government ID / Marksheet"
                />
                {errors.legalName && <span className="reg-field-err">{errors.legalName}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label">
                  Preferred Display Name <span className="reg-req">*</span>
                </label>
                <input
                  type="text"
                  className={`cf-input ${errors.preferredName ? 'reg-input-error' : ''}`}
                  value={regForm.preferredName}
                  onChange={e => updateField('preferredName', e.target.value)}
                  placeholder="Shown on portal headers & rosters"
                />
                {errors.preferredName && <span className="reg-field-err">{errors.preferredName}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                    <Calendar size={13} /> Date of Birth <span className="reg-req">*</span>
                  </span>
                  {computedAge && <span style={{ fontSize: '7.6pt', color: '#64748b' }}>Age: {computedAge}</span>}
                </label>
                <input
                  type="date"
                  className={`cf-input ${errors.dob ? 'reg-input-error' : ''}`}
                  value={regForm.dob}
                  onChange={e => updateField('dob', e.target.value)}
                />
                {errors.dob && <span className="reg-field-err">{errors.dob}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Gender <span className="reg-req">*</span></label>
                <select
                  className={`cf-input ${errors.gender ? 'reg-input-error' : ''}`}
                  value={regForm.gender}
                  onChange={e => updateField('gender', e.target.value)}
                >
                  <option value="">Select Gender...</option>
                  {GENDER_OPTIONS.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
                {errors.gender && <span className="reg-field-err">{errors.gender}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Blood Group</label>
                <select
                  className="cf-input"
                  value={regForm.bloodGroup}
                  onChange={e => updateField('bloodGroup', e.target.value)}
                >
                  <option value="">Select Blood Group (Optional)...</option>
                  {BLOOD_GROUPS.map(bg => <option key={bg} value={bg}>{bg}</option>)}
                </select>
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Nationality <span className="reg-req">*</span></label>
                <input
                  type="text"
                  className={`cf-input ${errors.nationality ? 'reg-input-error' : ''}`}
                  value={regForm.nationality}
                  onChange={e => updateField('nationality', e.target.value)}
                  placeholder="e.g. Indian"
                />
                {errors.nationality && <span className="reg-field-err">{errors.nationality}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Primary / Mother Tongue</label>
                <input
                  type="text"
                  className="cf-input"
                  value={regForm.motherTongue}
                  onChange={e => updateField('motherTongue', e.target.value)}
                  placeholder="e.g. Marathi, Hindi, English (Optional)"
                />
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Student ID / Roll Number</label>
                <input
                  type="text"
                  className="cf-input reg-input-locked"
                  disabled
                  value={studentProfile?.studentId || ''}
                />
              </div>
            </div>
          </div>

          {/* Portable Academic & Government IDs */}
          <div className="reg-form-panel">
            <div className="reg-subcard-title">
              <CreditCard size={14} style={{ color: '#1e3a8a' }} />
              <span>National Academic &amp; Identity Reference (Optional)</span>
            </div>
            <div className="cf-form-grid">
              <div className="cf-input-group">
                <label className="cf-label">ABC / APAAR Academic ID</label>
                <input
                  type="text"
                  maxLength={14}
                  className={`cf-input ${errors.abcApaarId ? 'reg-input-error' : ''}`}
                  value={regForm.abcApaarId}
                  onChange={e => updateField('abcApaarId', e.target.value.replace(/[^0-9-]/g, ''))}
                  placeholder="12-digit Academic Bank ID (if issued)"
                />
                {errors.abcApaarId && <span className="reg-field-err">{errors.abcApaarId}</span>}
              </div>

              <div className="cf-input-group">
                <label className="cf-label">Photo ID Document Type</label>
                <select
                  className="cf-input"
                  value={regForm.govtIdType}
                  onChange={e => updateField('govtIdType', e.target.value)}
                >
                  <option value="">Select ID Type (Optional)...</option>
                  {GOVT_ID_TYPES.map(id => <option key={id} value={id}>{id}</option>)}
                </select>
              </div>

              <div className="cf-input-group">
                <label className="cf-label">ID Last 4 Digits / Ref Suffix</label>
                <input
                  type="text"
                  maxLength={6}
                  className="cf-input"
                  value={regForm.govtIdLast4}
                  onChange={e => updateField('govtIdLast4', e.target.value.toUpperCase())}
                  placeholder="e.g. 4821 (Masked verification only)"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Live Credential Preview Card */}
        <div className="reg-preview-card">
          <div className="reg-preview-top">
            <BadgeCheck size={15} style={{ color: '#1e3a8a' }} />
            <span>Official Credential Preview</span>
          </div>
          <div className="reg-preview-body">
            <div className="reg-preview-row">
              <span className="reg-preview-lbl">LEGAL NAME (TRANSCRIPTS / LETTER / HALL TICKET)</span>
              <strong className="reg-preview-val">{regForm.legalName?.trim() || studentProfile?.name || '—'}</strong>
            </div>
            <div className="reg-preview-row">
              <span className="reg-preview-lbl">PORTAL DISPLAY NAME</span>
              <span className="reg-preview-val">{regForm.preferredName?.trim() || '—'}</span>
            </div>
            <div className="reg-preview-row">
              <span className="reg-preview-lbl">STUDENT ID &amp; TERM</span>
              <span className="reg-preview-val">
                {studentProfile?.studentId || '—'} • {activeSemester?.semesterCode || 'SEM-1'}
              </span>
            </div>
            <div className="reg-preview-row">
              <span className="reg-preview-lbl">DOB / GENDER / BLOOD GROUP</span>
              <span className="reg-preview-val">
                {regForm.dob || '—'} {computedAge ? `(${computedAge})` : ''} • {regForm.gender || '—'} {regForm.bloodGroup ? `• ${regForm.bloodGroup}` : ''}
              </span>
            </div>
            <div className="reg-preview-row">
              <span className="reg-preview-lbl">ABC / GOVT ID REF</span>
              <span className="reg-preview-val">
                {regForm.abcApaarId || 'ABC: Not Linked'}
                {regForm.govtIdType && regForm.govtIdLast4 ? ` • ${regForm.govtIdType} (•••${regForm.govtIdLast4})` : ''}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
