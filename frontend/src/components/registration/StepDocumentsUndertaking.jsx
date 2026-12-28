import React, { useEffect, useState } from 'react';
import { Upload, Download, FileText, Printer, CheckCircle2, Image as ImageIcon, PenTool, FilePlus2 } from 'lucide-react';

export default function StepDocumentsUndertaking({
  studentProfile,
  photoFile,
  sigFile,
  undertakingFile,
  supportingDocFile,
  accommodationRequired,
  handlePhotoChange,
  handleSigChange,
  handleUndertakingChange,
  handleSupportingDocChange,
  downloadingUndertaking,
  undertakingRefId,
  onDownloadUndertakingPdf,
  formatMediaUrl,
  errors = {}
}) {
  const existing = studentProfile?.registrationData || {};
  const canReuseExisting = studentProfile?.registrationStatus === 'Rejected' || Boolean(studentProfile?.registrationSubmitted);

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState('');
  const [photoDimWarning, setPhotoDimWarning] = useState('');
  const [sigPreviewUrl, setSigPreviewUrl] = useState('');

  useEffect(() => {
    if (photoFile) {
      const objUrl = URL.createObjectURL(photoFile);
      setPhotoPreviewUrl(objUrl);
      const img = new Image();
      img.onload = () => {
        if (img.naturalWidth < 180 || img.naturalHeight < 180) {
          setPhotoDimWarning(`Low resolution (${img.naturalWidth}x${img.naturalHeight}px). Use a clearer portrait (>= 200x200px).`);
        } else {
          setPhotoDimWarning('');
        }
      };
      img.src = objUrl;
      return () => URL.revokeObjectURL(objUrl);
    }
    setPhotoDimWarning('');
    if (canReuseExisting && existing.photoUrl) {
      setPhotoPreviewUrl(formatMediaUrl ? formatMediaUrl(existing.photoUrl) : existing.photoUrl);
    } else {
      setPhotoPreviewUrl('');
    }
    return undefined;
  }, [photoFile, canReuseExisting, existing.photoUrl, formatMediaUrl]);

  useEffect(() => {
    if (sigFile) {
      const objUrl = URL.createObjectURL(sigFile);
      setSigPreviewUrl(objUrl);
      return () => URL.revokeObjectURL(objUrl);
    }
    if (canReuseExisting && existing.signatureUrl) {
      setSigPreviewUrl(formatMediaUrl ? formatMediaUrl(existing.signatureUrl) : existing.signatureUrl);
    } else {
      setSigPreviewUrl('');
    }
    return undefined;
  }, [sigFile, canReuseExisting, existing.signatureUrl, formatMediaUrl]);

  const hasUndertaking = Boolean(undertakingFile || (canReuseExisting && existing.undertakingUrl));
  const hasSupporting = Boolean(supportingDocFile || (canReuseExisting && existing.supportingDocUrl));

  const renderStatusPill = (fileObj, hasExisting, requiredFlag, attachedLabel = 'Uploaded') => {
    if (fileObj) {
      return (
        <span className="reg-pill-success">
          <CheckCircle2 size={11} /> {attachedLabel}
        </span>
      );
    }
    if (hasExisting) {
      return (
        <span className="reg-pill-success">
          <CheckCircle2 size={11} /> On File (Reuse)
        </span>
      );
    }
    return requiredFlag ? (
      <span className="reg-pill-warn">Required</span>
    ) : (
      <span className="reg-pill-neutral">Optional</span>
    );
  };

  return (
    <div className="reg-step-section">
      <div className="reg-section-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Upload size={16} style={{ color: '#1e3a8a' }} />
          <h3 className="reg-section-title">5. Official Documents &amp; Formal Letter Undertaking</h3>
        </div>
        <span className="reg-pill-subtle">Document Upload Register</span>
      </div>

      <p className="reg-section-desc">
        Upload each required artifact cleanly in the table below. For the Academic Undertaking, first download the formal letter PDF addressed to the Course Instructor, print it, handwrite the short affirmation in ink, sign, and upload the clear scan.
      </p>

      <div className="reg-table-wrap">
        <table className="reg-table">
          <thead>
            <tr>
              <th style={{ width: '44px', textAlign: 'center' }}>Sr.</th>
              <th style={{ minWidth: '250px' }}>Document &amp; Instructions</th>
              <th style={{ width: '125px', textAlign: 'center' }}>Preview</th>
              <th style={{ minWidth: '230px' }}>Select File</th>
              <th style={{ width: '130px', textAlign: 'center' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {/* Row 1: Official Photograph */}
            <tr>
              <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>1</td>
              <td>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#0f172a' }}>
                  <ImageIcon size={14} style={{ color: '#1e3a8a' }} />
                  <span>Official Photograph <span className="reg-req">*</span></span>
                </div>
                <div style={{ fontSize: '8pt', color: '#64748b', marginTop: '3px', lineHeight: 1.45 }}>
                  Front-facing passport portrait (JPEG / PNG, max 2 MB). Used on Hall Tickets, Transcripts &amp; server-side exam verification.
                </div>
              </td>
              <td style={{ textAlign: 'center' }}>
                <div className="reg-doc-preview-frame" style={{ width: '78px', height: '86px', margin: '0 auto', background: '#ffffff' }}>
                  {photoPreviewUrl ? (
                    <img src={photoPreviewUrl} alt="Portrait preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: '3px' }} />
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '7.4pt' }}>No image</span>
                  )}
                </div>
              </td>
              <td>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="reg-file-input"
                  onChange={handlePhotoChange}
                />
                {photoFile && <div className="reg-file-meta" style={{ marginTop: '4px' }}>{photoFile.name} ({Math.round(photoFile.size / 1024)} KB)</div>}
                {!photoFile && canReuseExisting && existing.photoUrl && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>Retaining existing photograph unless replaced.</div>
                )}
                {photoDimWarning && (
                  <div className="reg-inline-alert" style={{ marginTop: '5px', backgroundColor: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', fontSize: '7.6pt' }}>
                    {photoDimWarning}
                  </div>
                )}
                {errors.photo && <span className="reg-field-err" style={{ display: 'block', marginTop: '4px' }}>{errors.photo}</span>}
              </td>
              <td style={{ textAlign: 'center' }}>
                {renderStatusPill(photoFile, canReuseExisting && existing.photoUrl, true, 'Selected')}
              </td>
            </tr>

            {/* Row 2: Specimen Signature */}
            <tr>
              <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>2</td>
              <td>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#0f172a' }}>
                  <PenTool size={14} style={{ color: '#1e3a8a' }} />
                  <span>Specimen Signature <span className="reg-req">*</span></span>
                </div>
                <div style={{ fontSize: '8pt', color: '#64748b', marginTop: '3px', lineHeight: 1.45 }}>
                  Sign in blue or black ink on plain white paper, crop cleanly, and upload (JPEG / PNG, max 2 MB).
                </div>
              </td>
              <td style={{ textAlign: 'center' }}>
                <div className="reg-doc-preview-frame" style={{ width: '106px', height: '48px', margin: '0 auto', background: '#ffffff' }}>
                  {sigPreviewUrl ? (
                    <img src={sigPreviewUrl} alt="Signature preview" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                  ) : (
                    <span style={{ color: '#94a3b8', fontSize: '7.4pt' }}>No sig</span>
                  )}
                </div>
              </td>
              <td>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="reg-file-input"
                  onChange={handleSigChange}
                />
                {sigFile && <div className="reg-file-meta" style={{ marginTop: '4px' }}>{sigFile.name} ({Math.round(sigFile.size / 1024)} KB)</div>}
                {!sigFile && canReuseExisting && existing.signatureUrl && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>Retaining existing signature unless replaced.</div>
                )}
                {errors.signature && <span className="reg-field-err" style={{ display: 'block', marginTop: '4px' }}>{errors.signature}</span>}
              </td>
              <td style={{ textAlign: 'center' }}>
                {renderStatusPill(sigFile, canReuseExisting && existing.signatureUrl, true, 'Selected')}
              </td>
            </tr>

            {/* Row 3: Signed Handwritten Letter Undertaking */}
            <tr>
              <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>3</td>
              <td>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#0f172a' }}>
                  <FileText size={14} style={{ color: '#1e3a8a' }} />
                  <span>Handwritten Letter Undertaking <span className="reg-req">*</span></span>
                </div>
                <div style={{ fontSize: '8pt', color: '#475569', marginTop: '3px', lineHeight: 1.45 }}>
                  1. Download formal letter PDF addressed to the Course Instructor.<br />
                  2. <Printer size={11} style={{ verticalAlign: 'middle', color: '#1e3a8a' }} /> Print on A4, handwrite the affirmation lines in ink, sign &amp; scan (PDF / JPG / PNG, max 4 MB).
                </div>
                <div style={{ marginTop: '7px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="reg-btn-primary-subtle"
                    style={{ padding: '4px 10px', fontSize: '8pt', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                    disabled={downloadingUndertaking}
                    onClick={onDownloadUndertakingPdf}
                  >
                    <Download size={12} />
                    {downloadingUndertaking ? 'Generating Letter...' : 'Download Undertaking Letter PDF'}
                  </button>
                  {undertakingRefId && (
                    <span className="reg-pill-success" style={{ fontSize: '7.4pt' }}>
                      Ref: {undertakingRefId}
                    </span>
                  )}
                </div>
              </td>
              <td style={{ textAlign: 'center' }}>
                <div className="reg-doc-preview-frame" style={{ width: '78px', height: '54px', margin: '0 auto', background: '#f8fafc' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', color: hasUndertaking ? '#166534' : '#94a3b8' }}>
                    <FileText size={18} />
                    <span style={{ fontSize: '7pt', fontWeight: 600 }}>
                      {hasUndertaking ? 'Attached' : 'PDF/Scan'}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  className="reg-file-input"
                  onChange={handleUndertakingChange}
                />
                {undertakingFile && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>
                    {undertakingFile.name} ({Math.round(undertakingFile.size / 1024)} KB)
                  </div>
                )}
                {!undertakingFile && canReuseExisting && existing.undertakingUrl && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>Retaining existing signed undertaking unless replaced.</div>
                )}
                {errors.undertaking && <span className="reg-field-err" style={{ display: 'block', marginTop: '4px' }}>{errors.undertaking}</span>}
              </td>
              <td style={{ textAlign: 'center' }}>
                {renderStatusPill(undertakingFile, canReuseExisting && existing.undertakingUrl, true, 'Attached')}
              </td>
            </tr>

            {/* Row 4: Supporting Certificate / Marksheet / Photo ID */}
            <tr>
              <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>4</td>
              <td>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#0f172a' }}>
                  <FilePlus2 size={14} style={{ color: '#1e3a8a' }} />
                  <span>
                    {accommodationRequired ? (
                      <>Accommodation / Medical Certificate <span className="reg-req">*</span></>
                    ) : (
                      'Qualifying Marksheet / Govt Photo ID'
                    )}
                  </span>
                </div>
                <div style={{ fontSize: '8pt', color: '#64748b', marginTop: '3px', lineHeight: 1.45 }}>
                  {accommodationRequired
                    ? 'Required: Upload your supporting PwD / medical / exam accommodation certificate (PDF / JPG / PNG, max 4 MB).'
                    : 'Optional: Upload your Class XII marksheet or Government Photo ID scan (PDF / JPG / PNG, max 4 MB).'}
                </div>
              </td>
              <td style={{ textAlign: 'center' }}>
                <div className="reg-doc-preview-frame" style={{ width: '78px', height: '54px', margin: '0 auto', background: '#f8fafc' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', color: hasSupporting ? '#166534' : '#94a3b8' }}>
                    <FilePlus2 size={18} />
                    <span style={{ fontSize: '7pt', fontWeight: 600 }}>
                      {hasSupporting ? 'Attached' : (accommodationRequired ? 'Required' : 'Optional')}
                    </span>
                  </div>
                </div>
              </td>
              <td>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  className="reg-file-input"
                  onChange={handleSupportingDocChange}
                />
                {supportingDocFile && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>
                    {supportingDocFile.name} ({Math.round(supportingDocFile.size / 1024)} KB)
                  </div>
                )}
                {!supportingDocFile && canReuseExisting && existing.supportingDocUrl && (
                  <div className="reg-file-meta" style={{ marginTop: '4px' }}>Retaining existing supporting document unless replaced.</div>
                )}
                {errors.supportingDoc && <span className="reg-field-err" style={{ display: 'block', marginTop: '4px' }}>{errors.supportingDoc}</span>}
              </td>
              <td style={{ textAlign: 'center' }}>
                {renderStatusPill(supportingDocFile, canReuseExisting && existing.supportingDocUrl, accommodationRequired, 'Attached')}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
