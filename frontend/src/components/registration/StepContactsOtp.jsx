import React from 'react';
import { Mail, Phone, Home, Users, ShieldCheck, CheckCircle2, Copy } from 'lucide-react';

const RELATIONSHIP_OPTIONS = ['Parent (Mother / Father)', 'Legal Guardian', 'Sibling', 'Spouse', 'Other'];
const RESIDENCE_TYPES = ['Day Scholar (With Family)', 'Campus Hostel', 'Private PG / Rented Accommodation'];

function formatAddressString(addr = {}) {
  return [
    addr.line1,
    addr.line2,
    addr.city,
    addr.district,
    addr.state,
    addr.pincode,
    addr.country
  ].map(s => String(s || '').trim()).filter(Boolean).join(', ');
}

export default function StepContactsOtp({
  regForm,
  setRegForm,
  updateField,
  errors = {},
  isCollegeEmailVerified,
  otpCode,
  setOtpCode,
  otpSentTo,
  otpCooldownSec,
  sendingOtp,
  verifyingOtp,
  otpError,
  otpSuccess,
  onSendCollegeOtp,
  onVerifyCollegeOtp
}) {
  const permStruct = regForm.permStruct || {};
  const localStruct = regForm.localStruct || {};
  const isCustomRelation = regForm.emergencyRelation && !RELATIONSHIP_OPTIONS.includes(regForm.emergencyRelation);

  const updateStructuredPerm = (partKey, val) => {
    setRegForm(prev => {
      const nextStruct = { ...(prev.permStruct || {}), [partKey]: val };
      return {
        ...prev,
        permStruct: nextStruct,
        permanentAddress: formatAddressString(nextStruct)
      };
    });
  };

  const updateStructuredLocal = (partKey, val) => {
    setRegForm(prev => {
      const nextStruct = { ...(prev.localStruct || {}), [partKey]: val };
      return {
        ...prev,
        localStruct: nextStruct,
        localAddress: formatAddressString(nextStruct)
      };
    });
  };

  const copyPermToLocal = () => {
    setRegForm(prev => ({
      ...prev,
      localStruct: { ...(prev.permStruct || {}) },
      localAddress: prev.permanentAddress || formatAddressString(prev.permStruct || {})
    }));
  };

  const copyAddressToBilling = (sourceKey) => {
    setRegForm(prev => ({
      ...prev,
      billingAddress: sourceKey === 'local' ? (prev.localAddress || '') : (prev.permanentAddress || '')
    }));
  };

  const autofillGuardianFromParent = (which) => {
    setRegForm(prev => {
      const name = which === 'father' ? prev.fatherName : prev.motherName;
      const phone = which === 'father' ? prev.fatherPhone : prev.motherPhone;
      return {
        ...prev,
        emergencyName: name || prev.emergencyName,
        emergencyRelation: 'Parent (Mother / Father)',
        emergencyPhone: phone || prev.emergencyPhone,
        emergencyAddress: prev.permanentAddress || prev.emergencyAddress
      };
    });
  };

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Mail size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">2. Contacts, Family Directory &amp; Structured Addresses</h3>
        </div>
        {isCollegeEmailVerified ? (
          <span className="reg-pill-success">
            <CheckCircle2 size={12} /> College Email Verified
          </span>
        ) : (
          <span className="reg-pill-warn">College Email OTP Required</span>
        )}
      </div>

      {/* Candidate Communication + College Email OTP Gate */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <Mail size={14} style={{ color: '#1e3a8a' }} />
          <span>Communication Channels &amp; Institutional Email OTP</span>
        </div>

        <div className="reg-structured-grid">
          <div className="cf-input-group">
            <label className="cf-label">Personal Mobile Number <span className="reg-req">*</span></label>
            <input
              type="tel"
              className={`cf-input ${errors.personalPhone ? 'reg-input-error' : ''}`}
              value={regForm.personalPhone}
              onChange={e => updateField('personalPhone', e.target.value)}
              placeholder="10-digit primary mobile"
            />
            {errors.personalPhone && <span className="reg-field-err">{errors.personalPhone}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Alternate / WhatsApp Contact</label>
            <input
              type="tel"
              className="cf-input"
              value={regForm.alternatePhone}
              onChange={e => updateField('alternatePhone', e.target.value)}
              placeholder="Optional secondary mobile"
            />
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Personal Primary Email <span className="reg-req">*</span></label>
            <input
              type="email"
              className={`cf-input ${errors.personalEmail ? 'reg-input-error' : ''}`}
              value={regForm.personalEmail}
              onChange={e => updateField('personalEmail', e.target.value)}
              placeholder="personal.name@example.com"
            />
            {errors.personalEmail && <span className="reg-field-err">{errors.personalEmail}</span>}
          </div>
        </div>

        <div className={`reg-otp-panel ${isCollegeEmailVerified && !otpSentTo ? 'is-verified' : ''}`}>
          <div className="reg-otp-row">
            <div className="cf-input-group" style={{ flex: '1 1 260px' }}>
              <label className="cf-label" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span>Official College Email <span className="reg-req">*</span></span>
                {isCollegeEmailVerified && !otpSentTo && (
                  <span style={{ color: '#166534', fontSize: '8pt', fontWeight: 600 }}>
                    ✓ Verified via One-Time Code
                  </span>
                )}
              </label>
              <input
                type="email"
                className={`cf-input ${errors.collegeEmail ? 'reg-input-error' : ''}`}
                value={regForm.collegeEmail}
                onChange={e => updateField('collegeEmail', e.target.value)}
                placeholder="Any valid email (e.g. name@gmail.com or @college.edu)"
              />
              {errors.collegeEmail && <span className="reg-field-err">{errors.collegeEmail}</span>}
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '8px', paddingBottom: errors.collegeEmail ? '18px' : '0' }}>
              {isCollegeEmailVerified && !otpSentTo ? (
                <button
                  type="button"
                  className="reg-btn-secondary-subtle"
                  disabled={sendingOtp || otpCooldownSec > 0}
                  onClick={onSendCollegeOtp}
                >
                  {otpCooldownSec > 0 ? `Wait ${otpCooldownSec}s` : 'Re-Verify Email'}
                </button>
              ) : (
                <button
                  type="button"
                  className="reg-btn-primary-subtle"
                  disabled={sendingOtp || otpCooldownSec > 0 || !regForm.collegeEmail?.trim()}
                  onClick={onSendCollegeOtp}
                >
                  {sendingOtp ? 'Sending OTP...' : otpCooldownSec > 0 ? `Resend in ${otpCooldownSec}s` : (otpSentTo ? 'Resend OTP' : 'Send Verification OTP')}
                </button>
              )}
            </div>
          </div>

          {(!isCollegeEmailVerified || Boolean(otpSentTo)) && (
            <div className="reg-otp-verify-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#475569', fontSize: '8.4pt' }}>
                <ShieldCheck size={14} style={{ color: '#1e3a8a', flexShrink: 0 }} />
                <span>
                  {otpSentTo
                    ? `Enter the 6-digit code sent to ${otpSentTo} (expires in 10 mins).`
                    : 'Verify your official College Email with a One-Time Code before proceeding to Step 3.'}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="cf-input"
                  style={{ width: '130px', letterSpacing: '3px', fontWeight: 700, textAlign: 'center' }}
                  placeholder="6-digit OTP"
                  value={otpCode}
                  onChange={e => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                />
                <button
                  type="button"
                  className="reg-btn-secondary-subtle"
                  disabled={verifyingOtp || otpCode.trim().length !== 6}
                  onClick={onVerifyCollegeOtp}
                >
                  {verifyingOtp ? 'Verifying...' : 'Verify OTP'}
                </button>
              </div>
            </div>
          )}

          {otpError && <div className="reg-inline-alert is-error">{otpError}</div>}
        </div>
      </div>

      {/* Permanent & Local Structured Addresses */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <Home size={14} style={{ color: '#1e3a8a' }} />
          <span>Permanent Domicile Address <span className="reg-req">*</span></span>
        </div>

        <div className="reg-structured-grid">
          <div className="cf-input-group" style={{ gridColumn: 'span 2' }}>
            <label className="cf-label">House / Flat / Street Line 1 <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.permanentAddress ? 'reg-input-error' : ''}`}
              value={permStruct.line1 || ''}
              onChange={e => updateStructuredPerm('line1', e.target.value)}
              placeholder="House/Flat No., Building, Road"
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">Locality / Area Line 2</label>
            <input
              type="text"
              className="cf-input"
              value={permStruct.line2 || ''}
              onChange={e => updateStructuredPerm('line2', e.target.value)}
              placeholder="Sector / Landmark"
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">City / Town <span className="reg-req">*</span></label>
            <input
              type="text"
              className="cf-input"
              value={permStruct.city || ''}
              onChange={e => updateStructuredPerm('city', e.target.value)}
              placeholder="e.g. Kalyan"
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">State <span className="reg-req">*</span></label>
            <input
              type="text"
              className="cf-input"
              value={permStruct.state || ''}
              onChange={e => updateStructuredPerm('state', e.target.value)}
              placeholder="e.g. Maharashtra"
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">PIN Code <span className="reg-req">*</span></label>
            <input
              type="text"
              maxLength={6}
              className="cf-input"
              value={permStruct.pincode || ''}
              onChange={e => updateStructuredPerm('pincode', e.target.value.replace(/\D/g, ''))}
              placeholder="6-digit PIN"
            />
          </div>
        </div>
        {errors.permanentAddress && <span className="reg-field-err" style={{ display: 'block', marginTop: '6px' }}>{errors.permanentAddress}</span>}

        {/* Local Residence */}
        <div style={{ borderTop: '1px dashed #cbd5e1', marginTop: '16px', paddingTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
            <strong style={{ fontSize: '9pt', color: '#0f172a' }}>Current Local / Semester Residence <span className="reg-req">*</span></strong>
            <button type="button" className="reg-link-shortcut" onClick={copyPermToLocal}>
              <Copy size={11} /> Same as Permanent Address
            </button>
          </div>

          <div className="cf-form-grid" style={{ marginBottom: '10px' }}>
            <div className="cf-input-group">
              <label className="cf-label">Residence Category</label>
              <select
                className="cf-input"
                value={regForm.residenceType}
                onChange={e => updateField('residenceType', e.target.value)}
              >
                {RESIDENCE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div className="cf-input-group">
              <label className="cf-label">Hostel Block / PG Name (If Applicable)</label>
              <input
                type="text"
                className="cf-input"
                value={regForm.hostelBlockOrPgDetails}
                onChange={e => updateField('hostelBlockOrPgDetails', e.target.value)}
                placeholder="Room / Warden / PG contact (optional)"
              />
            </div>
          </div>

          <div className="reg-structured-grid">
            <div className="cf-input-group" style={{ gridColumn: 'span 2' }}>
              <label className="cf-label">Local Street / Hostel / Building <span className="reg-req">*</span></label>
              <input
                type="text"
                className={`cf-input ${errors.localAddress ? 'reg-input-error' : ''}`}
                value={localStruct.line1 || ''}
                onChange={e => updateStructuredLocal('line1', e.target.value)}
              />
            </div>
            <div className="cf-input-group">
              <label className="cf-label">City <span className="reg-req">*</span></label>
              <input
                type="text"
                className="cf-input"
                value={localStruct.city || ''}
                onChange={e => updateStructuredLocal('city', e.target.value)}
              />
            </div>
            <div className="cf-input-group">
              <label className="cf-label">State</label>
              <input
                type="text"
                className="cf-input"
                value={localStruct.state || ''}
                onChange={e => updateStructuredLocal('state', e.target.value)}
              />
            </div>
            <div className="cf-input-group">
              <label className="cf-label">PIN Code</label>
              <input
                type="text"
                maxLength={6}
                className="cf-input"
                value={localStruct.pincode || ''}
                onChange={e => updateStructuredLocal('pincode', e.target.value.replace(/\D/g, ''))}
              />
            </div>
          </div>
          {errors.localAddress && <span className="reg-field-err" style={{ display: 'block', marginTop: '6px' }}>{errors.localAddress}</span>}
        </div>

        {/* Billing Address */}
        <div style={{ borderTop: '1px dashed #cbd5e1', marginTop: '16px', paddingTop: '14px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
            <label className="cf-label">Fee / Official Correspondence Billing Address <span className="reg-req">*</span></label>
            <div style={{ display: 'flex', gap: '12px' }}>
              <button type="button" className="reg-link-shortcut" onClick={() => copyAddressToBilling('permanent')}>
                <Copy size={11} /> Copy Permanent
              </button>
              <button type="button" className="reg-link-shortcut" onClick={() => copyAddressToBilling('local')}>
                <Copy size={11} /> Copy Local
              </button>
            </div>
          </div>
          <input
            type="text"
            className={`cf-input ${errors.billingAddress ? 'reg-input-error' : ''}`}
            style={{ width: '100%', boxSizing: 'border-box' }}
            value={regForm.billingAddress}
            onChange={e => updateField('billingAddress', e.target.value)}
            placeholder="Full billing / postal address for institutional receipts"
          />
          {errors.billingAddress && <span className="reg-field-err">{errors.billingAddress}</span>}
        </div>
      </div>

      {/* Parents & Family Information */}
      <div className="reg-subcard">
        <div className="reg-subcard-title">
          <Users size={14} style={{ color: '#1e3a8a' }} />
          <span>Parents / Family Particulars</span>
        </div>
        <div className="reg-structured-grid">
          <div className="cf-input-group">
            <label className="cf-label">Father&apos;s / Parent 1 Name <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.fatherName ? 'reg-input-error' : ''}`}
              value={regForm.fatherName}
              onChange={e => updateField('fatherName', e.target.value)}
            />
            {errors.fatherName && <span className="reg-field-err">{errors.fatherName}</span>}
          </div>
          <div className="cf-input-group">
            <label className="cf-label">Occupation</label>
            <input
              type="text"
              className="cf-input"
              value={regForm.fatherOccupation}
              onChange={e => updateField('fatherOccupation', e.target.value)}
              placeholder="e.g. Service / Business"
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">Parent 1 Mobile</label>
            <input
              type="tel"
              className="cf-input"
              value={regForm.fatherPhone}
              onChange={e => updateField('fatherPhone', e.target.value)}
            />
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Mother&apos;s / Parent 2 Name <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.motherName ? 'reg-input-error' : ''}`}
              value={regForm.motherName}
              onChange={e => updateField('motherName', e.target.value)}
            />
            {errors.motherName && <span className="reg-field-err">{errors.motherName}</span>}
          </div>
          <div className="cf-input-group">
            <label className="cf-label">Occupation</label>
            <input
              type="text"
              className="cf-input"
              value={regForm.motherOccupation}
              onChange={e => updateField('motherOccupation', e.target.value)}
            />
          </div>
          <div className="cf-input-group">
            <label className="cf-label">Parent 2 Mobile</label>
            <input
              type="tel"
              className="cf-input"
              value={regForm.motherPhone}
              onChange={e => updateField('motherPhone', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Designated Emergency Contact */}
      <div className="reg-subcard" style={{ marginBottom: 0 }}>
        <div className="reg-subcard-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Phone size={14} style={{ color: '#1e3a8a' }} />
            Designated Emergency Guardian Contact
          </span>
          <div style={{ display: 'flex', gap: '12px' }}>
            {regForm.fatherName && (
              <button type="button" className="reg-link-shortcut" onClick={() => autofillGuardianFromParent('father')}>
                Use Father&apos;s Details
              </button>
            )}
            {regForm.motherName && (
              <button type="button" className="reg-link-shortcut" onClick={() => autofillGuardianFromParent('mother')}>
                Use Mother&apos;s Details
              </button>
            )}
          </div>
        </div>

        <div className="cf-form-grid">
          <div className="cf-input-group">
            <label className="cf-label">Emergency Contact Name <span className="reg-req">*</span></label>
            <input
              type="text"
              className={`cf-input ${errors.emergencyName ? 'reg-input-error' : ''}`}
              value={regForm.emergencyName}
              onChange={e => updateField('emergencyName', e.target.value)}
            />
            {errors.emergencyName && <span className="reg-field-err">{errors.emergencyName}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Relationship <span className="reg-req">*</span></label>
            <select
              className={`cf-input ${errors.emergencyRelation ? 'reg-input-error' : ''}`}
              value={isCustomRelation ? 'Other' : (regForm.emergencyRelation || '')}
              onChange={e => updateField('emergencyRelation', e.target.value === 'Other' ? '' : e.target.value)}
            >
              <option value="">Select Relationship...</option>
              {RELATIONSHIP_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
            {(isCustomRelation || regForm.emergencyRelation === '') && (
              <input
                type="text"
                className="cf-input"
                style={{ marginTop: '6px' }}
                value={regForm.emergencyRelation}
                onChange={e => updateField('emergencyRelation', e.target.value)}
                placeholder="Specify relationship if Other"
              />
            )}
            {errors.emergencyRelation && <span className="reg-field-err">{errors.emergencyRelation}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Emergency Phone <span className="reg-req">*</span></label>
            <input
              type="tel"
              className={`cf-input ${errors.emergencyPhone ? 'reg-input-error' : ''}`}
              value={regForm.emergencyPhone}
              onChange={e => updateField('emergencyPhone', e.target.value)}
            />
            {errors.emergencyPhone && <span className="reg-field-err">{errors.emergencyPhone}</span>}
          </div>

          <div className="cf-input-group">
            <label className="cf-label">Emergency Email (Optional)</label>
            <input
              type="email"
              className="cf-input"
              value={regForm.emergencyEmail}
              onChange={e => updateField('emergencyEmail', e.target.value)}
              placeholder="guardian@example.com"
            />
          </div>

          <div className="cf-input-group" style={{ gridColumn: '1 / -1' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="cf-label">Emergency Guardian Address <span className="reg-req">*</span></label>
              <button
                type="button"
                className="reg-link-shortcut"
                onClick={() => updateField('emergencyAddress', regForm.permanentAddress || '')}
              >
                <Copy size={11} /> Copy Permanent
              </button>
            </div>
            <input
              type="text"
              className={`cf-input ${errors.emergencyAddress ? 'reg-input-error' : ''}`}
              value={regForm.emergencyAddress}
              onChange={e => updateField('emergencyAddress', e.target.value)}
            />
            {errors.emergencyAddress && <span className="reg-field-err">{errors.emergencyAddress}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
