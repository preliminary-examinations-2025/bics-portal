const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const { generateQrBuffer, fetchImageBuffer } = require('./pdfCommon');

/**
 * Generates a Single-Page Supplementary Re-ESE Admit Card & Registration Slip PDF.
 */
async function generateReEseAdmitCardPdfBuffer({
    registration = {},
    candidate = {},
    schedule = [],
    scheduleNote = ''
}) {
    return new Promise(async (resolve, reject) => {
        try {
            const refId = registration?.registrationRefId || 'REESE-2026-PENDING';
            const studentId = registration?.studentId || candidate?.studentId || 'N/A';
            const rollNo = registration?.rollNo || studentId;
            const candidateName = registration?.candidateName || candidate?.name || 'Candidate';
            const semTitle = registration?.academicTerm || registration?.originSemesterCode || 'Semester I';

            const qrPayload = `https://bicsportal.netlify.app/verify/re-ese?ref=${encodeURIComponent(refId)}&sid=${encodeURIComponent(studentId)}`;
            const qrBuffer = generateQrBuffer(qrPayload);

            const photoUrl = candidate?.registrationData?.photoUrl || '';
            const photoBuffer = photoUrl ? await fetchImageBuffer(photoUrl) : null;

            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 28, bottom: 24, left: 36, right: 36 },
                autoFirstPage: true
            });

            const buffers = [];
            doc.on('data', chunk => buffers.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const startX = 36;
            const pageW = 595.28 - 72;
            const bicsLogoPath = path.join(__dirname, '..', '..', 'public', 'bics_logo.png');
            const sealPath = path.join(__dirname, '..', '..', 'public', 'institute_seal.png');

            doc.rect(24, 20, 595.28 - 48, 841.89 - 40).lineWidth(0.75).stroke('#cbd5e1');

            let curY = 34;
            if (fs.existsSync(bicsLogoPath)) {
                try {
                    doc.image(bicsLogoPath, startX, curY, { width: 44, height: 44 });
                } catch (_) {}
            }
            const titleX = startX + 54;
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(16)
                .text('BICS', titleX, curY + 1);
            doc.fillColor('#1e293b').font('Helvetica-Bold').fontSize(10)
                .text('Basic Introductory Computer Science Course', titleX, curY + 20);
            doc.fillColor('#475569').font('Helvetica').fontSize(8.5)
                .text('Department of Examination • Supplementary Re-ESE Registration & Admit Card', titleX, curY + 34);

            curY += 54;
            doc.rect(startX, curY, pageW, 22).fillAndStroke('#002147', '#002147');
            doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9)
                .text(`SUPPLEMENTARY RE-ESE EXAMINATION ADMIT CARD — ${semTitle.toUpperCase()}`, startX + 8, curY + 6, { width: pageW - 16, align: 'center' });
            curY += 30;

            const boxH = 68;
            doc.rect(startX, curY, pageW, boxH).fillAndStroke('#f8fafc', '#cbd5e1');
            const textW = photoBuffer ? pageW - 82 : pageW - 20;
            const c1 = startX + 12;
            const c2 = startX + 12 + Math.floor(textW * 0.52);

            const drawF = (x, y, lbl, val) => {
                doc.fillColor('#64748b').font('Helvetica-Bold').fontSize(7.5).text(lbl, x, y);
                doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8.8).text(String(val || '—'), x, y + 9, { width: Math.floor(textW * 0.46) });
            };

            drawF(c1, curY + 8, 'CANDIDATE NAME', candidateName);
            drawF(c2, curY + 8, 'STUDENT ID / ROLL NO.', `${studentId}${rollNo !== studentId ? ` / ${rollNo}` : ''}`);
            drawF(c1, curY + 34, 'REGISTRATION REF ID', refId);
            drawF(c2, curY + 34, 'REGISTERED AT', new Date(registration?.submittedAt || Date.now()).toLocaleString('en-IN'));

            if (photoBuffer) {
                const px = startX + pageW - 64;
                doc.rect(px, curY + 5, 52, 58).stroke('#cbd5e1');
                try {
                    doc.image(photoBuffer, px + 1, curY + 6, { fit: [50, 56], align: 'center', valign: 'center' });
                } catch (_) {}
            }

            curY += boxH + 14;

            // Registered Re-ESE Courses Table
            const cols = [
                { label: 'Sr.', width: 32, align: 'center' },
                { label: 'Course Code', width: 84, align: 'left' },
                { label: 'Course Title', width: pageW - 32 - 84 - 58 - 115, align: 'left' },
                { label: 'Credits', width: 58, align: 'center' },
                { label: 'Exam Schedule', width: 115, align: 'center' }
            ];
            doc.rect(startX, curY, pageW, 22).fillAndStroke('#e2e8f0', '#94a3b8');
            let cx = startX;
            cols.forEach(col => {
                doc.fillColor('#002147').font('Helvetica-Bold').fontSize(8)
                    .text(col.label, cx + 4, curY + 6.5, { width: col.width - 8, align: col.align });
                cx += col.width;
            });
            curY += 22;

            const courses = Array.isArray(registration?.courses) ? registration.courses : [];
            const schedMap = new Map((Array.isArray(schedule) ? schedule : []).map(s => [String(s.courseCode || s.code || '').toUpperCase(), s]));

            courses.forEach((c, idx) => {
                const rowH = 24;
                const bg = idx % 2 === 1 ? '#f8fafc' : '#ffffff';
                doc.rect(startX, curY, pageW, rowH).fillAndStroke(bg, '#cbd5e1');
                const sc = schedMap.get(String(c.courseCode || '').toUpperCase());
                const schedStr = sc?.date ? `${sc.date}${sc.time ? ` (${sc.time})` : ''}` : 'As Notified';
                const vals = [String(idx + 1), String(c.courseCode || ''), String(c.courseName || ''), Number(c.credits || 4).toFixed(1), schedStr];

                let vx = startX;
                cols.forEach((col, ci) => {
                    doc.fillColor('#0f172a').font(ci === 1 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.2)
                        .text(vals[ci], vx + 4, curY + 7, { width: col.width - 8, align: col.align, ellipsis: true });
                    vx += col.width;
                });
                let dx = startX;
                for (let ci = 0; ci < cols.length - 1; ci++) {
                    dx += cols[ci].width;
                    doc.moveTo(dx, curY).lineTo(dx, curY + rowH).lineWidth(0.5).stroke('#cbd5e1');
                }
                curY += rowH;
            });

            curY += 16;
            doc.rect(startX, curY, pageW, 74).fillAndStroke('#f8fafc', '#cbd5e1');
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(8.5).text('IMPORTANT EXAMINATION INSTRUCTIONS', startX + 10, curY + 8);
            doc.fillColor('#334155').font('Helvetica').fontSize(7.8).text(
                scheduleNote || '1. Report to the examination hall at least 30 minutes prior to commencement with a valid College Photo ID.\n2. Supplementary Re-ESE evaluates the End-Semester Examination (ESE) component; prior internal assessment (TA & MST) marks remain preserved.\n3. Candidates must carry this admit card and sign the attendance counterfoil.',
                startX + 10,
                curY + 21,
                { width: pageW - 20, lineGap: 2.5 }
            );

            // Footer with QR & Official Seal
            const footerY = 690;
            doc.moveTo(startX, footerY - 10).lineTo(startX + pageW, footerY - 10).lineWidth(0.75).stroke('#cbd5e1');
            doc.fillColor('#475569').font('Helvetica').fontSize(7.5)
                .text('Computer-generated Supplementary Re-ESE Admit Card.\nAcademic Consent Verified.', startX, footerY + 12, { width: 250 });

            const qrX = startX + 295;
            if (qrBuffer) {
                try { doc.image(qrBuffer, qrX, footerY - 2, { width: 68, height: 68 }); } catch (_) {}
            }
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(6.5)
                .text('VERIFY ADMIT', qrX - 4, footerY + 70, { width: 76, align: 'center' });

            const sealX = startX + 414;
            if (fs.existsSync(sealPath)) {
                try { doc.image(sealPath, sealX + 8, footerY - 6, { width: 80, height: 80 }); } catch (_) {}
            }
            doc.fillColor('#002147').font('Helvetica-Bold').fontSize(7)
                .text('Dept. of Examination • BICS', sealX - 4, footerY + 76, { width: 104, align: 'center' });

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateReEseAdmitCardPdfBuffer
};
