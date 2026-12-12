const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { generateQrBuffer, fetchImageBuffer } = require('./pdfCommon');

/**
 * Generates a Single-Page Semester-Wise Official / Provisional Transcript PDF Buffer.
 * Matches Results Portal layout strictly:
 * 1. Top Header: BICS logo + BICS (Basic Introductory Computer Science Course)
 * 2. Candidate Info panel (Name, Student ID, Roll No., Programme, Semester, Ref ID, Photo)
 * 3. Course-wise table (Sr. No. | Course Code | Course Name | Total Marks (100) | Grade)
 * 4. SGPA & CGPA Summary table
 * 5. Bottom Authentication bar: Verification QR Code + Official Institute Seal
 */
async function generateSemesterTranscriptPdfBuffer({
    transcript = {},
    semester = {},
    issueMode = 'provisional',
    showReExamBadge = true
}) {
    return new Promise(async (resolve, reject) => {
        try {
            const semCode = String(semester?.semesterCode || 'SEM-1').trim().toUpperCase();
            const semTitle = semester?.academicTerm || semCode;
            const studentId = transcript?.studentId || transcript?.permanentStudentKey || 'N/A';
            const rollNo = transcript?.rollNo || studentId;
            const candidateName = transcript?.candidateName || 'Candidate';
            const programme = transcript?.programme || 'BICS 2026 Regular';
            const refId = transcript?.transcriptRefId || semester?.resultRefId || `TRN-2026-${studentId}`;
            const revision = Number(transcript?.transcriptRevision || semester?.revision || 1);
            const verifyHash = transcript?.transcriptVerificationHash || semester?.verificationHash || 'VERIFIED';

            const verifyUrl = `https://bicsportal.netlify.app/verify-transcript/${encodeURIComponent(refId)}?sem=${encodeURIComponent(semCode)}&rev=${revision}`;
            const qrBuffer = generateQrBuffer(verifyUrl);

            const photoBuffer = transcript?.photoUrl ? await fetchImageBuffer(transcript.photoUrl) : null;

            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 28, bottom: 24, left: 36, right: 36 },
                autoFirstPage: true
            });

            const buffers = [];
            doc.on('data', chunk => buffers.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const startX = 36;
            const pageW = 595.28 - 72; // 523.28pt usable width
            const bicsLogoPath = path.join(__dirname, '..', '..', 'public', 'bics_logo.png');
            const sealPath = path.join(__dirname, '..', '..', 'public', 'institute_seal.png');

            // Subtle outer frame border
            doc.rect(24, 20, 595.28 - 48, 841.89 - 40).lineWidth(0.75).stroke('#cbd5e1');

            // Subtle provisional watermark if issueMode === 'provisional'
            if (String(issueMode).toLowerCase() === 'provisional') {
                doc.save();
                doc.rotate(-35, { origin: [297, 420] });
                doc.font('Helvetica-Bold').fontSize(44).fillColor('#f1f5f9')
                    .text('PROVISIONAL', 90, 400, { width: 420, align: 'center' });
                doc.restore();
            }

            // 1. TOP INSTITUTIONAL HEADER (BICS Logo + BICS Full Form)
            let curY = 34;
            if (fs.existsSync(bicsLogoPath)) {
                try {
                    doc.image(bicsLogoPath, startX, curY, { width: 46, height: 46 });
                } catch (_) {}
            }

            const titleX = startX + 56;
            const titleW = pageW - 56;
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(17)
                .text('BICS', titleX, curY + 1, { width: titleW });
            doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(10.5)
                .text('Basic Introductory Computer Science Course', titleX, curY + 21, { width: titleW });
            doc.fillColor('#475569').font('Helvetica').fontSize(8.5)
                .text('Department of Examination • Preliminary Examinations 2026', titleX, curY + 35, { width: titleW });

            curY += 56;

            // Banner strip
            const bannerTitle = String(issueMode).toLowerCase() === 'official'
                ? 'OFFICIAL SEMESTER GRADE TRANSCRIPT'
                : 'PROVISIONAL SEMESTER GRADE TRANSCRIPT';
            doc.rect(startX, curY, pageW, 22).fillAndStroke('#002147', '#002147');
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9.5)
                .text(`${bannerTitle}  —  ${semTitle.toUpperCase()}`, startX + 10, curY + 6, { width: pageW - 20, align: 'center' });
            curY += 30;

            // 2. CANDIDATE INFORMATION BLOCK
            const infoBoxH = 78;
            doc.rect(startX, curY, pageW, infoBoxH).fillAndStroke('#f8fafc', '#cbd5e1');

            const hasPhoto = Boolean(photoBuffer);
            const infoTextW = hasPhoto ? pageW - 88 : pageW - 20;
            const col1X = startX + 12;
            const col2X = startX + 12 + Math.floor(infoTextW * 0.52);

            const drawField = (x, y, label, val) => {
                doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(label, x, y);
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9).text(String(val || '—'), x, y + 9, { width: Math.floor(infoTextW * 0.46) });
            };

            drawField(col1X, curY + 10, 'CANDIDATE NAME', candidateName);
            drawField(col2X, curY + 10, 'STUDENT ID / ROLL NO.', `${studentId}${rollNo && rollNo !== studentId ? ` / ${rollNo}` : ''}`);
            drawField(col1X, curY + 34, 'PROGRAMME', programme);
            drawField(col2X, curY + 34, 'TRANSCRIPT REF ID', `${refId}  (REV-${revision})`);
            drawField(col1X, curY + 56, 'SEMESTER / TERM', semTitle);
            drawField(col2X, curY + 56, 'DATE OF ISSUE', new Date(semester?.declaredAt || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }));

            if (hasPhoto) {
                const px = startX + pageW - 68;
                const py = curY + 7;
                doc.rect(px, py, 56, 64).stroke('#cbd5e1');
                try {
                    doc.image(photoBuffer, px + 1, py + 1, { fit: [54, 62], align: 'center', valign: 'center' });
                } catch (_) {}
            }

            curY += infoBoxH + 14;

            // 3. COURSE-WISE TABLE (Identical Columns to Student Results Page)
            const cols = [
                { label: 'Sr. No.', width: 42, align: 'center' },
                { label: 'Course Code', width: 88, align: 'left' },
                { label: 'Course Name', width: pageW - 42 - 88 - 102 - 58, align: 'left' },
                { label: 'Total Marks (100)', width: 102, align: 'center' },
                { label: 'Grade', width: 58, align: 'center' }
            ];

            const tableHeaderH = 22;
            doc.rect(startX, curY, pageW, tableHeaderH).fillAndStroke('#e2e8f0', '#94a3b8');
            let cx = startX;
            cols.forEach(c => {
                doc.fillColor('#002147').font('Helvetica-Bold').fontSize(8.2)
                    .text(c.label, cx + 4, curY + 6.5, { width: c.width - 8, align: c.align });
                cx += c.width;
            });
            curY += tableHeaderH;

            const courses = Array.isArray(semester?.courses) ? semester.courses : [];
            const rowH = courses.length > 8 ? 20 : 24;
            let hasRepeatCleared = false;

            courses.forEach((course, idx) => {
                const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
                doc.rect(startX, curY, pageW, rowH).fillAndStroke(bg, '#cbd5e1');

                const isReExamRow = Boolean(showReExamBadge && course.isRepeatAttempt);
                if (isReExamRow) hasRepeatCleared = true;

                const titleStr = isReExamRow ? `${course.courseName || ''} *` : (course.courseName || '');
                const marksStr = Number(course.finalScore ?? course.totalMarks ?? 0).toFixed(2);
                const vals = [
                    String(course.srNo || (idx + 1)),
                    String(course.courseCode || ''),
                    titleStr,
                    `${marksStr} / 100`,
                    String(course.grade || 'FF')
                ];

                let vx = startX;
                cols.forEach((c, ci) => {
                    const isGradeFail = ci === 4 && vals[ci] === 'FF';
                    doc.fillColor(isGradeFail ? '#b91c1c' : '#0f172a')
                        .font(ci === 1 || ci === 4 ? 'Helvetica-Bold' : 'Helvetica')
                        .fontSize(8.4)
                        .text(vals[ci], vx + 5, curY + (rowH - 9) / 2, {
                            width: c.width - 10,
                            align: c.align,
                            ellipsis: true
                        });
                    vx += c.width;
                });

                // Vertical cell dividers
                let dx = startX;
                for (let ci = 0; ci < cols.length - 1; ci++) {
                    dx += cols[ci].width;
                    doc.moveTo(dx, curY).lineTo(dx, curY + rowH).lineWidth(0.5).stroke('#cbd5e1');
                }
                curY += rowH;
            });

            if (courses.length === 0) {
                doc.rect(startX, curY, pageW, 26).fillAndStroke('#ffffff', '#cbd5e1');
                doc.fillColor('#64748b').font('Helvetica').fontSize(8.5)
                    .text('No declared course records for this semester.', startX + 8, curY + 8, { width: pageW - 16, align: 'center' });
                curY += 26;
            }

            if (hasRepeatCleared) {
                doc.fillColor('#475569').font('Helvetica-Oblique').fontSize(7.5)
                    .text('* Course cleared/updated via Supplementary Re-ESE or Repeat Course Assessment.', startX, curY + 5);
                curY += 16;
            } else {
                curY += 12;
            }

            // 4. SGPA & CGPA SUMMARY TABLE
            const sumCols = [
                { label: 'Semester', width: 118, align: 'left' },
                { label: 'Credits Reg.', width: 82, align: 'center' },
                { label: 'Credits Earned', width: 86, align: 'center' },
                { label: 'SGPA', width: 76, align: 'center' },
                { label: 'Cumulative CGPA', width: 92, align: 'center' },
                { label: 'Result', width: pageW - 118 - 82 - 86 - 76 - 92, align: 'center' }
            ];
            doc.rect(startX, curY, pageW, 20).fillAndStroke('#e2e8f0', '#94a3b8');
            let sx = startX;
            sumCols.forEach(c => {
                doc.fillColor('#002147').font('Helvetica-Bold').fontSize(7.8)
                    .text(c.label, sx + 3, curY + 6, { width: c.width - 6, align: c.align });
                sx += c.width;
            });
            curY += 20;

            const statusStr = String(semester?.overallStatus || 'FAIL').toUpperCase();
            const sumVals = [
                semTitle,
                Number(semester?.creditsRegistered || 0).toFixed(1),
                Number(semester?.creditsEarned || 0).toFixed(1),
                Number(semester?.sgpa || 0).toFixed(2),
                Number(transcript?.cumulativeCgpa ?? semester?.sgpa ?? 0).toFixed(2),
                statusStr
            ];
            doc.rect(startX, curY, pageW, 24).fillAndStroke('#ffffff', '#cbd5e1');
            let svx = startX;
            sumCols.forEach((c, ci) => {
                const colColor = ci === 5 ? (statusStr === 'PASS' ? '#166534' : '#b91c1c') : '#002147';
                doc.fillColor(colColor).font(ci >= 3 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.8)
                    .text(sumVals[ci], svx + 4, curY + 7, { width: c.width - 8, align: c.align });
                svx += c.width;
            });
            let sdx = startX;
            for (let ci = 0; ci < sumCols.length - 1; ci++) {
                sdx += sumCols[ci].width;
                doc.moveTo(sdx, curY).lineTo(sdx, curY + 24).lineWidth(0.5).stroke('#cbd5e1');
            }

            // 5. BOTTOM AUTHENTICATION BAR (Disclaimer + QR Verification + Institute Seal)
            const footerY = 678;
            doc.moveTo(startX, footerY - 10).lineTo(startX + pageW, footerY - 10).lineWidth(0.75).stroke('#cbd5e1');

            // Left: Disclaimer & Cryptographic Seal Info
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(8.2)
                .text('COMPUTER-GENERATED ACADEMIC TRANSCRIPT', startX, footerY);
            doc.fillColor('#475569').font('Helvetica').fontSize(7.5)
                .text(
                    'This is a computer-generated academic transcript issued by the Department of Examination, BICS (Kalyan). Verify authenticity by scanning the QR code or validating the Reference ID and checksum below.',
                    startX,
                    footerY + 13,
                    { width: 265, lineGap: 2 }
                );
            doc.fillColor('#334155').font('Helvetica-Bold').fontSize(7.5)
                .text(`Ref ID: ${refId} (REV-${revision})`, startX, footerY + 58);
            doc.fillColor('#64748b').font('Helvetica').fontSize(7)
                .text(`HMAC Checksum: ${verifyHash}`, startX, footerY + 70);

            // Middle: Verification QR Code
            const qrX = startX + 292;
            doc.rect(qrX - 4, footerY - 2, 82, 92).fillAndStroke('#ffffff', '#cbd5e1');
            if (qrBuffer) {
                try {
                    doc.image(qrBuffer, qrX + 2, footerY + 2, { width: 70, height: 70 });
                } catch (_) {}
            }
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(6.6)
                .text('SCAN TO VERIFY', qrX - 2, footerY + 76, { width: 78, align: 'center' });

            // Right: Institute Circular Seal + Controller Label
            const sealX = startX + 412;
            if (fs.existsSync(sealPath)) {
                try {
                    doc.image(sealPath, sealX + 8, footerY - 4, { width: 82, height: 82 });
                } catch (_) {}
            }
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(7)
                .text('Dept. of Examination • BICS', sealX - 4, footerY + 80, { width: 108, align: 'center' });

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateSemesterTranscriptPdfBuffer
};
