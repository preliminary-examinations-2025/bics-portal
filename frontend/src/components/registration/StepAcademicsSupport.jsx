import React from 'react';
import { GraduationCap, HeartPulse, Laptop, Code2 } from 'lucide-react';

const BOARD_OPTIONS = ['CBSE', 'ICSE / ISC', 'Maharashtra State Board (MSBSHSE)', 'IB / Cambridge', 'NIOS', 'Diploma / Technical Board', 'Other State Board'];
const STREAM_OPTIONS = ['Science (PCM / CS)', 'Science (PCB)', 'Commerce', 'Arts / Humanities', 'Engineering Diploma', 'Vocational / IT'];
const ADMISSION_MODES = ['Regular Merit / CAP', 'Institutional Quota', 'Scholarship / EWS', 'Lateral Entry', 'Transfer'];
const PRIOR_SKILLS = ['None (Beginner)', 'C / C++', 'Python', 'HTML / CSS / JS', 'SQL / Databases', 'Git / Linux'];

export default function StepAcademicsSupport({
  regForm,
  setRegForm,
  updateField,
  errors = {}
}) {
  const selectedSkills = Array.isArray(regForm.priorComputingSkills) ? regForm.priorComputingSkills : [];

  const toggleSkill = (skill) => {
    setRegForm(prev => {
      const current = Array.isArray(prev.priorComputingSkills) ? prev.priorComputingSkills : [];
      if (skill === 'None (Beginner)') {
        return { ...prev, priorComputingSkills: current.includes(skill) ? [] : ['None (Beginner)'] };
      }
      const withoutNone = current.filter(s => s !== 'None (Beginner)');
      const exists = withoutNone.includes(skill);
      return {
        ...prev,
        priorComputingSkills: exists ? withoutNone.filter(s => s !== skill) : [...withoutNone, skill]
      };
    });
  };

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <GraduationCap size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">3. Prior Academic Background, Accommodations &amp; Lab Readiness</h3>
        </div>
        <span className="reg-pill-subtle">Qualifying Education</span>
      </div>

      {/* Class X & Class XII Qualifying Records */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <GraduationCap size={14} style={{ color: '#1e3a8a' }} />
          <span>Secondary &amp; Higher Secondary Qualifications</span>
        </div>

        <div style={{ fontSize: '8.6pt', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
          Class X (SSC / Matriculation) <span className="reg-req">*</span>
        </div>
        <div className="reg-structured-grid" style={{ marginBottom: '14px' }}>
          <div className="cf-input-group">
            <label className="cf-label">Examination Board <span className="reg-req">*</span></label>
            <select
              className={`cf-input ${errors.xBoard ? 'reg-input-error' : ''}`}
              value={regForm.xBoard}
              onChange={e => updateField('xBoard', e.target.value)}
            >
              <option value="">Select Board...</option>
              {BOARD_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            {errors.xBoard && <span className="reg-field-err">{errors.xBoard}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">School Name <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.xSchool ? 'reg-input-error' : ''}`}
              value={regForm.xSchool}
              onChange={e => updateField('xSchool', e.target.value)}
              placeholder="School / Institution name"
            />
            {errors.xSchool && <span className="reg-field-err">{errors.xSchool}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Passing Year <span className="reg-req">*</span></label>
            <input
              type="text"
              maxLength={4}
              className={`cf-input ${errors.xYear ? 'reg-input-error' : ''}`}
              value={regForm.xYear}
              onChange={e => updateField('xYear', e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2024"
            />
            {errors.xYear && <span className="reg-field-err">{errors.xYear}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Grading Scale</label>
            <select
              className="cf-input"
              value={regForm.xScoreType}
              onChange={e => updateField('xScoreType', e.target.value)}
            >
              <option value="Percentage">Percentage (%)</option>
              <option value="CGPA">CGPA (Out of 10)</option>
            </select>
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Score Obtained <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.xScoreValue ? 'reg-input-error' : ''}`}
              value={regForm.xScoreValue}
              onChange={e => updateField('xScoreValue', e.target.value)}
              placeholder={regForm.xScoreType === 'CGPA' ? 'e.g. 9.2' : 'e.g. 91.4'}
            />
            {errors.xScoreValue && <span className="reg-field-err">{errors.xScoreValue}</span>}
          </div>
        </div>

        <div style={{ borderTop: '1px dashed #cbd5e1', paddingTop: '12px', fontSize: '8.6pt', fontWeight: 700, color: '#334155', marginBottom: '8px' }}>
          Class XII / Diploma (HSC / Qualifying Exam) <span className="reg-req">*</span>
        </div>
        <div className="reg-structured-grid">
          <div className="cf-input-group">
            <label className="cf-label">Board / University <span className="reg-req">*</span></label>
            <select
              className={`cf-input ${errors.xiiBoard ? 'reg-input-error' : ''}`}
              value={regForm.xiiBoard}
              onChange={e => updateField('xiiBoard', e.target.value)}
            >
              <option value="">Select Board / University...</option>
              {BOARD_OPTIONS.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            {errors.xiiBoard && <span className="reg-field-err">{errors.xiiBoard}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Stream / Branch <span className="reg-req">*</span></label>
            <select
              className={`cf-input ${errors.xiiStream ? 'reg-input-error' : ''}`}
              value={regForm.xiiStream}
              onChange={e => updateField('xiiStream', e.target.value)}
            >
              <option value="">Select Stream...</option>
              {STREAM_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            {errors.xiiStream && <span className="reg-field-err">{errors.xiiStream}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Junior College / Polytechnic <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.xiiInstitution ? 'reg-input-error' : ''}`}
              value={regForm.xiiInstitution}
              onChange={e => updateField('xiiInstitution', e.target.value)}
              placeholder="Institution name"
            />
            {errors.xiiInstitution && <span className="reg-field-err">{errors.xiiInstitution}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Passing Year <span className="reg-req">*</span></label>
            <input
              type="text"
              maxLength={4}
              className={`cf-input ${errors.xiiYear ? 'reg-input-error' : ''}`}
              value={regForm.xiiYear}
              onChange={e => updateField('xiiYear', e.target.value.replace(/\D/g, ''))}
              placeholder="e.g. 2026"
            />
            {errors.xiiYear && <span className="reg-field-err">{errors.xiiYear}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Grading Scale</label>
            <select
              className="cf-input"
              value={regForm.xiiScoreType}
              onChange={e => updateField('xiiScoreType', e.target.value)}
            >
              <option value="Percentage">Percentage (%)</option>
              <option value="CGPA">CGPA / Grade Point</option>
            </select>
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Aggregate Score <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.xiiScoreValue ? 'reg-input-error' : ''}`}
              value={regForm.xiiScoreValue}
              onChange={e => updateField('xiiScoreValue', e.target.value)}
              placeholder={regForm.xiiScoreType === 'CGPA' ? 'e.g. 8.9' : 'e.g. 88.5'}
            />
            {errors.xiiScoreValue && <span className="reg-field-err">{errors.xiiScoreValue}</span>}
          </div>
        </div>

        <div className="cf-form-grid" style={{ marginTop: '12px' }}>
          <div className="cf-input-group">
            <label className="cf-label">Admission Entry Category</label>
            <select
              className="cf-input"
              value={regForm.admissionMode}
              onChange={e => updateField('admissionMode', e.target.value)}
            >
              {ADMISSION_MODES.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* Computing Skills & Technical Readiness */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <Code2 size={14} style={{ color: '#1e3a8a' }} />
          <span>Prior Computing Familiarity &amp; Terminal Readiness</span>
        </div>

        <div className="cf-input-group" style={{ marginBottom: '12px' }}>
          <label className="cf-label">Prior Programming / Technical Exposure (Select all applicable)</label>
          <div className="reg-chip-group">
            {PRIOR_SKILLS.map(skill => {
              const active = selectedSkills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => toggleSkill(skill)}
                  className={`reg-chip-btn ${active ? 'is-selected' : ''}`}
                >
                  {skill}
                </button>
              );
            })}
          </div>
        </div>

        <div className="reg-structured-grid">
          <div className="cf-input-group">
            <label className="cf-label" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <Laptop size={12} /> Personal Laptop Access
            </label>
            <select
              className="cf-input"
              value={regForm.hasPersonalLaptop}
              onChange={e => updateField('hasPersonalLaptop', e.target.value)}
            >
              <option value="Yes">Yes — Own Laptop / Desktop</option>
              <option value="Campus Lab Required">No — Require Campus Lab Terminal</option>
            </select>
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Primary Operating System</label>
            <select
              className="cf-input"
              value={regForm.preferredOs}
              onChange={e => updateField('preferredOs', e.target.value)}
            >
              <option value="Windows">Windows</option>
              <option value="Linux">Linux / Ubuntu</option>
              <option value="macOS">macOS</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div className="cf-input-group">
            <label className="cf-label">GitHub / Coding Handle (Optional)</label>
            <input
              type="text"
              className="cf-input"
              value={regForm.githubHandle}
              onChange={e => updateField('githubHandle', e.target.value)}
              placeholder="e.g. github.com/username"
            />
          </div>
        </div>
      </div>

      {/* Special Exam Accommodations & Medical Notice */}
      <div className="reg-subcard" style={{ marginBottom: 0 }}>
        <div className="reg-subcard-title">
          <HeartPulse size={14} style={{ color: '#1e3a8a' }} />
          <span>Examination Accommodations &amp; Campus Health Notice</span>
        </div>

        <div className="cf-form-grid">
          <div className="cf-input-group">
            <label className="cf-label">PwD / Scribe / Special Exam Accommodation</label>
            <select
              className="cf-input"
              value={regForm.accommodationRequired ? 'yes' : 'no'}
              onChange={e => updateField('accommodationRequired', e.target.value === 'yes')}
            >
              <option value="no">No Special Accommodation Needed</option>
              <option value="yes">Yes — Request Examination Accommodation</option>
            </select>
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Known Medical Conditions / Allergies (Optional)</label>
            <input
              type="text"
              className="cf-input"
              value={regForm.medicalNotes}
              onChange={e => updateField('medicalNotes', e.target.value)}
              placeholder="Strictly for exam-hall medical safety"
            />
          </div>
        </div>

        {regForm.accommodationRequired && (
          <div className="cf-input-group" style={{ marginTop: '10px' }}>
            <label className="cf-label">
              Specify Accommodation Details (Supporting Certificate required in Step 5) <span className="reg-req">*</span>
            </label>
            <input
              type="text"
              className={`cf-input ${errors.accommodationDetails ? 'reg-input-error' : ''}`}
              value={regForm.accommodationDetails}
              onChange={e => updateField('accommodationDetails', e.target.value)}
              placeholder="e.g. Extra compensatory time / Scribe assistance / Ground-floor seating"
            />
            {errors.accommodationDetails && <span className="reg-field-err">{errors.accommodationDetails}</span>}
          </div>
        )}
      </div>
    </div>
  );
}
