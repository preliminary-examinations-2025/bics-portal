const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const {
    registerPdfFonts,
    resolvePortalBaseUrl,
    safeText,
    formatISTDate,
    generateQrBuffer,
    fetchImageBuffer
} = require('./pdfCommon');

/**
 * Generates a Single-Page University-Grade Academic Transcript PDF Buffer.
 * Designed with a distinct institutional credential identity (differentiated from OTRF & Hall Ticket):
 * - Double-ruled formal certificate perimeter frame with subtle corner accents
 * - Centered BICS crest masthead & formal Document Title Ribbon
 * - Open-card Candidate Particulars folio with inset portrait
 * - Horizontal-rule Course Grade Ledger (Plus Jakarta Sans headers + Inter rows, ZERO /100)
 * - Highlighted Academic Standing KPI strip (Credits, SGPA, Cumulative CGPA, Result)
 * - Dual-authentication bottom strip: Verification QR + HMAC Checksum + BICS Institute Seal
 */
async function generateSemesterTranscriptPdfBuffer({
    transcript = {},
    semester = {},
    issueMode = 'provisional',
    showReExamBadge = true,
    requestRefId = '',
    portalBaseUrl = ''
}) {
    const semCode = String(semester?.semesterCode || 'SEM-1').trim().toUpperCase();
    const semTitle = semester?.academicTerm || semCode;
    const studentId = safeText(transcript?.studentId || transcript?.permanentStudentKey, 'STD');
    const rollNo = safeText(transcript?.rollNo || studentId, studentId);
    const candidateName = safeText(transcript?.candidateName, 'Candidate');
    const programme = safeText(transcript?.programme, 'BICS 2026 Regular');
    const refId = safeText(transcript?.transcriptRefId || semester?.resultRefId, `TRN-2026-${studentId}`);
    const revision = Number(transcript?.transcriptRevision || semester?.revision || 1);
    const verifyHash = safeText(transcript?.transcriptVerificationHash || semester?.verificationHash, 'VERIFIED');
    const isOfficial = String(issueMode).toLowerCase() === 'official';

    const verifyUrl = `${resolvePortalBaseUrl(portalBaseUrl)}/verify-transcript/${encodeURIComponent(refId)}?sem=${encodeURIComponent(semCode)}&rev=${revision}`;
    const qrBuffer = generateQrBuffer(verifyUrl);
    const photoBuffer = transcript?.photoUrl ? await fetchImageBuffer(transcript.photoUrl) : null;

    const issueDateStr = semester?.declaredAt
        ? new Date(semester.declaredAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
        : formatISTDate(new Date()).split(',')[0];

    return new Promise((resolve, reject) => {
        try {
            const A4_W = 595.28;
            const A4_H = 841.89;
            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 24, bottom: 20, left: 42, right: 42 },
                bufferPages: true,
                autoFirstPage: true
            });

            const fonts = registerPdfFonts(doc);
            const buffers = [];
            doc.on('data', chunk => buffers.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const startX = 42;
            const pageWidth = A4_W - 84; // 511.28pt usable width inside certificate frame
            const bicsLogoPath = path.join(__dirname, '..', '..', 'public', 'bics_logo.png');
            const sealPath = path.join(__dirname, '..', '..', 'public', 'institute_seal.png');

            // =====================================================================
            // 1. DOUBLE-RULED CERTIFICATE PERIMETER & SUBTLE PROVISIONAL WATERMARK
            // =====================================================================
            doc.rect(20, 18, A4_W - 40, A4_H - 36).strokeColor('#1e3a5f').lineWidth(1.1).stroke();
            doc.rect(24.5, 22.5, A4_W - 49, A4_H - 45).strokeColor('#cbd5e1').lineWidth(0.6).stroke();

            // Subtle corner L-accents on inner border
            const cLen = 10;
            const corners = [
                [24.5, 22.5, 1, 1],
                [A4_W - 24.5, 22.5, -1, 1],
                [24.5, A4_H - 22.5, 1, -1],
                [A4_W - 24.5, A4_H - 22.5, -1, -1]
            ];
            corners.forEach(([cx, cy, sx, sy]) => {
                doc.moveTo(cx, cy + sy * cLen).lineTo(cx, cy).lineTo(cx + sx * cLen, cy)
                    .strokeColor('#002147').lineWidth(1.2).stroke();
            });

            if (!isOfficial) {
                doc.save();
                doc.rotate(-34, { origin: [297, 430] });
                doc.font(fonts.titleBold).fontSize(48).fillColor('#f1f5f9')
                    .text('PROVISIONAL', 80, 405, { width: 435, align: 'center' });
                doc.restore();
            }

            // =====================================================================
            // 2. CENTERED FORMAL INSTITUTIONAL MASTHEAD & TITLE RIBBON
            // =====================================================================
            let curY = 34;
            if (fs.existsSync(bicsLogoPath)) {
                try {
                    const logoW = 44;
                    doc.image(bicsLogoPath, (A4_W - logoW) / 2, curY, { width: logoW, height: logoW });
                } catch (_) {}
            }

            curY = 82;
            doc.fillColor('#002147').font(fonts.titleBold).fontSize(11.8)
                .text('BICS — BASIC INTRODUCTORY COMPUTER SCIENCE COURSE', startX, curY, { width: pageWidth, align: 'center' });

            curY = 98;
            doc.fillColor('#475569').font(fonts.bodyMedium).fontSize(7.8)
                .text('Department of Examination   •   Kalyan   •   Academic Year 2026–27', startX, curY, { width: pageWidth, align: 'center' });

            // Formal Horizontal Document Title Ribbon
            curY = 113;
            const ribbonH = 30;
            doc.rect(startX, curY, pageWidth, ribbonH).fillColor('#f0f4fa').fill();
            doc.moveTo(startX, curY).lineTo(startX + pageWidth, curY).strokeColor('#002147').lineWidth(1.0).stroke();
            doc.moveTo(startX, curY + ribbonH).lineTo(startX + pageWidth, curY + ribbonH).strokeColor('#002147').lineWidth(0.75).stroke();

            const ribbonHeading = isOfficial ? 'OFFICIAL ACADEMIC TRANSCRIPT' : 'PROVISIONAL ACADEMIC TRANSCRIPT';
            doc.fillColor('#002147').font(fonts.titleBold).fontSize(10.2)
                .text(ribbonHeading, startX, curY + 4.5, { width: pageWidth, align: 'center' });
            doc.fillColor('#334155').font(fonts.titleSemiBold).fontSize(7.6)
                .text(`STATEMENT OF GRADES   —   ${semTitle.toUpperCase()}`, startX, curY + 17.5, { width: pageWidth, align: 'center' });

            curY += ribbonH + 7;
            const metaItems = [
                `Transcript Ref: ${refId}`,
                `Revision: REV-${revision}`,
                `Issued: ${issueDateStr}`
            ];
            if (requestRefId) metaItems.push(`Application ID: ${requestRefId}`);
            doc.fillColor('#334155').font(fonts.bodySemiBold).fontSize(7.3)
                .text(metaItems.join('    •    '), startX, curY, { width: pageWidth, align: 'center' });

            curY += 17;

            // =====================================================================
            // 3. CANDIDATE & ENROLLMENT FOLIO CARD (NO NUMBERED FORM BANDS)
            // =====================================================================
            doc.fillColor('#3b5998').font(fonts.titleBold).fontSize(7.6)
                .text('CANDIDATE & ENROLLMENT RECORD', startX, curY);
            curY += 11;

            const folioH = 84;
            doc.rect(startX, curY, pageWidth, folioH).fillAndStroke('#f8fafc', '#cbd5e1');

            const hasPhoto = Boolean(photoBuffer);
            const photoSlotW = hasPhoto ? 74 : 0;
            const infoAreaW = pageWidth - photoSlotW;
            const halfW = infoAreaW / 2;

            // Subtle vertical divider inside candidate folio
            doc.moveTo(startX + halfW, curY + 8).lineTo(startX + halfW, curY + folioH - 8)
                .strokeColor('#e2e8f0').lineWidth(0.6).stroke();

            const drawFolioField = (fx, fy, fw, label, val, isMono = false) => {
                doc.fillColor('#64748b').font(fonts.bodySemiBold).fontSize(6.6)
                    .text(label, fx, fy, { width: fw });
                doc.fillColor('#0f172a').font(isMono ? fonts.bodySemiBold : fonts.titleBold).fontSize(8.7)
                    .text(String(val || '—'), fx, fy + 9.5, { width: fw, ellipsis: true });
            };

            const c1X = startX + 12;
            const c2X = startX + halfW + 12;
            const colFieldW = halfW - 22;

            drawFolioField(c1X, curY + 9, colFieldW, 'CANDIDATE NAME', candidateName);
            drawFolioField(c2X, curY + 9, colFieldW, 'STUDENT ID', studentId, true);

            drawFolioField(c1X, curY + 34, colFieldW, 'ROLL NUMBER', rollNo, true);
            drawFolioField(c2X, curY + 34, colFieldW, 'ACADEMIC TERM', semTitle);

            drawFolioField(c1X, curY + 59, colFieldW, 'PROGRAMME / COHORT', programme);
            drawFolioField(c2X, curY + 59, colFieldW, 'CREDENTIAL TYPE', isOfficial ? 'Official Final Record' : 'Provisional Record');

            if (hasPhoto) {
                const slotX = startX + infoAreaW;
                doc.moveTo(slotX, curY).lineTo(slotX, curY + folioH).strokeColor('#cbd5e1').lineWidth(0.7).stroke();
                doc.rect(slotX + 0.5, curY + 0.5, photoSlotW - 1, folioH - 1).fillColor('#ffffff').fill();
                const pw = 54;
                const ph = 66;
                const px = slotX + (photoSlotW - pw) / 2;
                const py = curY + (folioH - ph) / 2;
                try {
                    doc.save();
                    doc.rect(px, py, pw, ph).clip();
                    doc.image(photoBuffer, px, py, { cover: [pw, ph], align: 'center', valign: 'center' });
                    doc.restore();
                } catch (_) {}
                doc.rect(px, py, pw, ph).strokeColor('#cbd5e1').lineWidth(0.7).stroke();
            }

            curY += folioH + 15;

            // =====================================================================
            // 4. HORIZONTAL-RULE COURSE GRADE LEDGER (ZERO /100 ANYWHERE)
            // =====================================================================
            doc.fillColor('#3b5998').font(fonts.titleBold).fontSize(7.6)
                .text('COURSE-WISE GRADE RECORD', startX, curY);
            curY += 11;

            const courses = Array.isArray(semester?.courses) ? semester.courses : [];
            const compactMode = courses.length > 8;
            const rowH = compactMode ? 19 : 23.5;
            const headH = 22;

            const cols = [
                { label: 'SR.', width: 38, align: 'center' },
                { label: 'COURSE CODE', width: 88, align: 'left' },
                { label: 'COURSE TITLE', width: pageWidth - 38 - 88 - 82 - 64, align: 'left' },
                { label: 'TOTAL MARKS', width: 82, align: 'center' },
                { label: 'GRADE', width: 64, align: 'center' }
            ];

            // Header band with crisp top/bottom horizontal rules (no vertical grid cages)
            doc.rect(startX, curY, pageWidth, headH).fillColor('#f0f4fa').fill();
            doc.moveTo(startX, curY).lineTo(startX + pageWidth, curY).strokeColor('#002147').lineWidth(1.1).stroke();
            doc.moveTo(startX, curY + headH).lineTo(startX + pageWidth, curY + headH).strokeColor('#94a3b8').lineWidth(0.8).stroke();

            let hx = startX;
            cols.forEach(c => {
                doc.fillColor('#002147').font(fonts.titleBold).fontSize(7.5)
                    .text(c.label, hx + 6, curY + 7, { width: c.width - 12, align: c.align });
                hx += c.width;
            });
            curY += headH;

            let hasRepeatCleared = false;
            if (courses.length === 0) {
                doc.rect(startX, curY, pageWidth, 24).fillColor('#ffffff').fill();
                doc.fillColor('#64748b').font(fonts.bodyRegular).fontSize(8.2)
                    .text('No declared course records available for this semester.', startX + 8, curY + 7, { width: pageWidth - 16, align: 'center' });
                curY += 24;
            } else {
                courses.forEach((course, idx) => {
                    const bg = idx % 2 === 1 ? '#fafbfd' : '#ffffff';
                    doc.rect(startX, curY, pageWidth, rowH).fillColor(bg).fill();

                    const isReExamRow = Boolean(showReExamBadge && course.isRepeatAttempt);
                    if (isReExamRow) hasRepeatCleared = true;

                    const titleStr = isReExamRow ? `${course.courseName || ''} *` : (course.courseName || '');
                    const marksStr = Number(course.finalScore ?? course.totalMarks ?? 0).toFixed(2);
                    const gradeStr = String(course.grade || 'FF');
                    const isFail = gradeStr === 'FF';

                    const textY = curY + (rowH - 9.5) / 2;
                    let vx = startX;

                    // Sr. No.
                    doc.fillColor('#475569').font(fonts.bodyMedium).fontSize(8.2)
                        .text(String(course.srNo || (idx + 1)), vx + 4, textY, { width: cols[0].width - 8, align: 'center' });
                    vx += cols[0].width;

                    // Course Code
                    doc.fillColor('#2c4273').font(fonts.bodySemiBold).fontSize(8.3)
                        .text(String(course.courseCode || ''), vx + 6, textY, { width: cols[1].width - 12, align: 'left', ellipsis: true });
                    vx += cols[1].width;

                    // Course Title
                    doc.fillColor('#0f172a').font(fonts.bodyRegular).fontSize(8.3)
                        .text(titleStr, vx + 6, textY, { width: cols[2].width - 12, align: 'left', ellipsis: true });
                    vx += cols[2].width;

                    // Total Marks (strictly no /100)
                    doc.fillColor('#002147').font(fonts.titleBold).fontSize(8.5)
                        .text(marksStr, vx + 4, textY, { width: cols[3].width - 8, align: 'center' });
                    vx += cols[3].width;

                    // Subtle Grade Pill
                    const pillW = 34;
                    const pillH = compactMode ? 14 : 15.5;
                    const pillX = vx + (cols[4].width - pillW) / 2;
                    const pillY = curY + (rowH - pillH) / 2;
                    doc.roundedRect(pillX, pillY, pillW, pillH, 3)
                        .fillAndStroke(isFail ? '#fef2f2' : '#f0fdf4', isFail ? '#fecaca' : '#bbf7d0');
                    doc.fillColor(isFail ? '#991b1b' : '#166534').font(fonts.titleBold).fontSize(7.8)
                        .text(gradeStr, pillX, pillY + (pillH - 8) / 2 - 0.5, { width: pillW, align: 'center' });

                    curY += rowH;
                    if (idx < courses.length - 1) {
                        doc.moveTo(startX, curY).lineTo(startX + pageWidth, curY)
                            .strokeColor('#e2e8f0').lineWidth(0.55).stroke();
                    }
                });
            }

            // Crisp closing horizontal border
            doc.moveTo(startX, curY).lineTo(startX + pageWidth, curY)
                .strokeColor('#002147').lineWidth(1.0).stroke();

            if (hasRepeatCleared) {
                doc.fillColor('#475569').font(fonts.bodyMedium).fontSize(7.2)
                    .text('* Course cleared or updated via Supplementary Re-ESE / Repeat Course Assessment.', startX, curY + 5, { width: pageWidth });
                curY += 18;
            } else {
                curY += 14;
            }

            // =====================================================================
            // 5. ACADEMIC STANDING SUMMARY STRIP (SGPA & CUMULATIVE CGPA)
            // =====================================================================
            doc.fillColor('#3b5998').font(fonts.titleBold).fontSize(7.6)
                .text('ACADEMIC STANDING SUMMARY', startX, curY);
            curY += 11;

            const standingH = 44;
            doc.rect(startX, curY, pageWidth, standingH).fillAndStroke('#f8fafc', '#cbd5e1');
            doc.moveTo(startX, curY).lineTo(startX + pageWidth, curY).strokeColor('#002147').lineWidth(1.0).stroke();

            const kpis = [
                { label: 'SEMESTER', value: semTitle, w: 138, align: 'left', color: '#002147', big: false },
                { label: 'CREDITS (EARNED / REG.)', value: `${Number(semester?.creditsEarned || 0).toFixed(1)}  /  ${Number(semester?.creditsRegistered || 0).toFixed(1)}`, w: 122, align: 'center', color: '#0f172a', big: false },
                { label: 'SGPA', value: Number(semester?.sgpa || 0).toFixed(2), w: 78, align: 'center', color: '#3b5998', big: true },
                { label: 'CUMULATIVE CGPA', value: Number(transcript?.cumulativeCgpa ?? semester?.sgpa ?? 0).toFixed(2), w: 94, align: 'center', color: '#002147', big: true },
                { label: 'RESULT STANDING', value: String(semester?.overallStatus || 'FAIL').toUpperCase(), w: pageWidth - 138 - 122 - 78 - 94, align: 'center', isBadge: true }
            ];

            let kx = startX;
            kpis.forEach((k, idx) => {
                if (idx > 0) {
                    doc.moveTo(kx, curY + 7).lineTo(kx, curY + standingH - 7)
                        .strokeColor('#e2e8f0').lineWidth(0.6).stroke();
                }
                doc.fillColor('#64748b').font(fonts.bodySemiBold).fontSize(6.5)
                    .text(k.label, kx + 6, curY + 7, { width: k.w - 12, align: k.align });

                if (k.isBadge) {
                    const pass = k.value === 'PASS';
                    const bW = 50;
                    const bH = 16;
                    const bX = kx + (k.w - bW) / 2;
                    const bY = curY + 20;
                    doc.roundedRect(bX, bY, bW, bH, 3)
                        .fillAndStroke(pass ? '#f0fdf4' : '#fef2f2', pass ? '#bbf7d0' : '#fecaca');
                    doc.fillColor(pass ? '#166534' : '#991b1b').font(fonts.titleBold).fontSize(7.8)
                        .text(k.value, bX, bY + 3.8, { width: bW, align: 'center' });
                } else {
                    doc.fillColor(k.color)
                        .font(k.big ? fonts.titleBold : fonts.titleSemiBold)
                        .fontSize(k.big ? 11.4 : 8.6)
                        .text(k.value, kx + 6, k.big ? curY + 19 : curY + 21, { width: k.w - 12, align: k.align, ellipsis: true });
                }
                kx += k.w;
            });

            // =====================================================================
            // 6. BOTTOM DUAL-AUTHENTICATION BAR (QR CODE + CHECKSUM + INSTITUTE SEAL)
            // =====================================================================
            const authTopY = Math.max(curY + standingH + 16, 658);
            doc.moveTo(startX, authTopY).lineTo(startX + pageWidth, authTopY)
                .strokeColor('#94a3b8').lineWidth(0.8).stroke();

            const blockY = authTopY + 11;

            // Left: Verification QR Code Box
            const qrFrameW = 68;
            const qrSize = 56;
            doc.rect(startX, blockY, qrFrameW, 76).fillAndStroke('#ffffff', '#cbd5e1');
            if (qrBuffer) {
                try {
                    doc.image(qrBuffer, startX + (qrFrameW - qrSize) / 2, blockY + 4, { width: qrSize, height: qrSize });
                } catch (_) {}
            }
            doc.fillColor('#002147').font(fonts.titleBold).fontSize(5.7)
                .text('SCAN TO VERIFY', startX + 2, blockY + 64, { width: qrFrameW - 4, align: 'center' });

            // Center: Cryptographic Verification Details (dynamic doc.y flow, clean line separation)
            const midX = startX + qrFrameW + 14;
            const midW = 294;
            doc.fillColor('#002147').font(fonts.titleBold).fontSize(7.9)
                .text('DIGITAL VERIFICATION & CRYPTOGRAPHIC SEAL', midX, blockY, { width: midW });
            doc.fillColor('#475569').font(fonts.bodyRegular).fontSize(7.0)
                .text(
                    'This is a computer-generated academic transcript issued by the Department of Examination, BICS (Kalyan). Scan the QR code or verify the reference checksum online.',
                    midX,
                    doc.y + 2,
                    { width: midW, lineGap: 1.5 }
                );
            doc.fillColor('#0f172a').font(fonts.bodySemiBold).fontSize(6.8)
                .text(`Transcript Ref: ${refId} (REV-${revision})`, midX, doc.y + 4, { width: midW });
            if (requestRefId) {
                doc.fillColor('#1e293b').font(fonts.bodySemiBold).fontSize(6.6)
                    .text(`Application Ref: ${requestRefId}`, midX, doc.y + 1.5, { width: midW });
            }
            doc.fillColor('#334155').font(fonts.bodyMedium).fontSize(6.6)
                .text(`HMAC-SHA256 Checksum: ${verifyHash}`, midX, doc.y + 1.5, { width: midW });
            doc.fillColor('#64748b').font(fonts.bodyRegular).fontSize(6.0)
                .text(`Verify Online: ${verifyUrl}`, midX, doc.y + 1.5, { width: midW, lineGap: 1.2 });

            // Right: Circular Official Institute Seal + Controller Title
            const sealColW = 122;
            const sealColX = startX + pageWidth - sealColW;
            if (fs.existsSync(sealPath)) {
                try {
                    const sealSize = 76;
                    doc.image(sealPath, sealColX + (sealColW - sealSize) / 2, blockY - 5, { width: sealSize, height: sealSize });
                } catch (_) {}
            }
            doc.fillColor('#002147').font(fonts.titleBold).fontSize(6.8)
                .text('Controller of Examinations', sealColX, blockY + 71, { width: sealColW, align: 'center' });
            doc.fillColor('#475569').font(fonts.bodySemiBold).fontSize(6.5)
                .text('Dept. of Examination • BICS', sealColX, blockY + 80, { width: sealColW, align: 'center' });

            // =====================================================================
            // 7. CREDENTIAL FOOTER INSIDE CERTIFICATE PERIMETER
            // =====================================================================
            const footY = 795;
            doc.moveTo(startX, footY - 4).lineTo(startX + pageWidth, footY - 4)
                .strokeColor('#e2e8f0').lineWidth(0.6).stroke();
            doc.fillColor('#64748b').font(fonts.bodyRegular).fontSize(6.8)
                .text(`BICS Department of Examination   •   ${semTitle}   •   Ref: ${refId}`, startX, footY, { width: 400 });
            doc.fillColor('#1e293b').font(fonts.bodySemiBold).fontSize(6.8)
                .text('Page 1 of 1', startX + pageWidth - 70, footY, { width: 70, align: 'right' });

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateSemesterTranscriptPdfBuffer
};
