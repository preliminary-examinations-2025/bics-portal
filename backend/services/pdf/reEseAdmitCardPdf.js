const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const {
    registerPdfFonts,
    resolvePortalBaseUrl,
    safeText,
    formatISTDate,
    generateQrBuffer,
    fetchImageBuffer,
    drawBwSectionBand,
    drawBwSplitRow,
    drawBwTable,
    drawBwFooter
} = require('./pdfCommon');

/**
 * Generates a Supplementary Re-ESE Admission Pass (Admit Card) PDF Buffer.
 * Styled to match BICS OTRF & Hall Ticket Executive Standards:
 * - Plus Jakarta Sans (Headers, Section Banners, Table Columns) + Inter (Body & Particulars)
 * - Top-Left BICS Logo, Institutional Hierarchy, Framed Top-Right QR Verification Box
 * - Section 1: Candidate Particulars & Registration Photo
 * - Section 2: Registered Supplementary Re-ESE Courses Table with Invigilator's Sign Column
 * - Section 3: Supplementary Examination Instructions
 * - Section 4: Candidate Specimen Signature & Controller / Institute Seal Endorsement
 */
async function generateReEseAdmitCardPdfBuffer({
    registration = {},
    candidate = {},
    schedule = [],
    scheduleNote = '',
    portalBaseUrl = ''
}) {
    const refId = safeText(registration?.registrationRefId, 'REESE-2026-PENDING');
    const studentId = safeText(registration?.studentId || candidate?.studentId, 'N/A');
    const rollNo = safeText(registration?.rollNo || studentId, studentId);
    const candidateName = safeText(registration?.candidateName || candidate?.name, 'Candidate');
    const semTitle = safeText(registration?.academicTerm || registration?.originSemesterCode, 'Semester I');
    const candidateEmail = safeText(
        candidate?.registrationData?.personalEmail || candidate?.personalEmail || candidate?.email || candidate?.registrationData?.collegeEmail,
        'Details not available'
    );
    const programme = safeText(candidate?.program || candidate?.registrationData?.program, 'BICS 2026 Regular');
    const regAtIST = formatISTDate(registration?.submittedAt || Date.now());

    const qrPayload = `${resolvePortalBaseUrl(portalBaseUrl)}/verify/re-ese?ref=${encodeURIComponent(refId)}&sid=${encodeURIComponent(studentId)}`;
    const qrBuffer = generateQrBuffer(qrPayload);

    const photoUrl = candidate?.registrationData?.photoUrl || candidate?.photoUrl || '';
    const photoBuffer = photoUrl ? await fetchImageBuffer(photoUrl) : null;

    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 24, bottom: 18, left: 30, right: 30 },
                bufferPages: true,
                autoFirstPage: true
            });

            const fonts = registerPdfFonts(doc);
            const buffers = [];
            doc.on('data', chunk => buffers.push(chunk));
            doc.on('end', () => resolve(Buffer.concat(buffers)));

            const startX = 30;
            const pageWidth = 535;
            const bicsLogoPath = path.join(__dirname, '..', '..', 'public', 'bics_logo.png');
            const sealPath = path.join(__dirname, '..', '..', 'public', 'institute_seal.png');

            const drawContinuationHeader = (subLabel) => {
                let logoEndX = startX;
                if (fs.existsSync(bicsLogoPath)) {
                    try {
                        doc.image(bicsLogoPath, startX, 24, { width: 28 });
                        logoEndX = startX + 38;
                    } catch (_) {}
                }
                const availW = pageWidth - (logoEndX - startX);
                doc.fillColor('#0f172a').font(fonts.titleBold).fontSize(10)
                    .text('BICS DEPARTMENT OF EXAMINATION — SUPPLEMENTARY RE-ESE ADMIT CARD', logoEndX, 25, { width: availW });
                const titleBottom = doc.y;
                doc.fillColor('#475569').font(fonts.bodyMedium).fontSize(7.6)
                    .text(`${semTitle}   |   Reg Ref: ${refId}   |   Student ID: ${studentId}   |   ${subLabel}`, logoEndX, Math.max(titleBottom + 2, 39), { width: availW });
                const lineY = Math.max(doc.y, 52) + 7;
                doc.moveTo(startX, lineY).lineTo(startX + pageWidth, lineY).strokeColor('#334155').lineWidth(0.75).stroke();
                return lineY + 12;
            };

            // =====================================================================
            // 1. OTRF-GRADE TOP INSTITUTIONAL HEADER & TOP-RIGHT FRAMED QR
            // =====================================================================
            const topY = 24;
            const qrFrameW = 68;
            const qrSize = 56;
            const qrFrameX = startX + pageWidth - qrFrameW;

            let textStartX = startX;
            if (fs.existsSync(bicsLogoPath)) {
                try {
                    doc.image(bicsLogoPath, startX, topY + 2, { width: 48 });
                    textStartX = startX + 58;
                } catch (_) {}
            }

            const headerTextWidth = qrFrameX - textStartX - 14;
            let ty = topY;

            doc.fillColor('#0f172a').font(fonts.titleBold).fontSize(11.6)
                .text('BICS — BASIC INTRODUCTORY COMPUTER SCIENCE COURSE', textStartX, ty, { width: headerTextWidth, lineGap: 1.4 });
            ty = doc.y + 2;

            doc.fillColor('#334155').font(fonts.bodyMedium).fontSize(8.0)
                .text(`Department of Examination, Kalyan   •   Academic Year 2026–27   •   ${semTitle}`, textStartX, ty, { width: headerTextWidth, lineGap: 1.4 });
            ty = doc.y + 3;

            doc.fillColor('#000000').font(fonts.titleBold).fontSize(9.8)
                .text('SUPPLEMENTARY RE-ESE EXAMINATION — ADMISSION PASS (ADMIT CARD)', textStartX, ty, { width: headerTextWidth, lineGap: 1.4 });
            ty = doc.y + 3;

            doc.fillColor('#1e293b').font(fonts.bodySemiBold).fontSize(7.6)
                .text(`Registration Ref ID: ${refId}   •   Academic Consent: CONFIRMED`, textStartX, ty, { width: headerTextWidth, lineGap: 1.4 });
            const textBottomY = doc.y;

            let qrBottomY = topY + 68;
            if (qrBuffer) {
                try {
                    const qrImgX = qrFrameX + (qrFrameW - qrSize) / 2;
                    doc.rect(qrFrameX, topY - 1, qrFrameW, qrSize + 15).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
                    doc.image(qrBuffer, qrImgX, topY + 1, { width: qrSize, height: qrSize });
                    doc.fillColor('#334155').font(fonts.bodySemiBold).fontSize(5.8)
                        .text('Scan to Verify', qrFrameX, topY + qrSize + 3.5, { width: qrFrameW, align: 'center' });
                    qrBottomY = Math.max(doc.y, topY + qrSize + 14);
                } catch (_) {}
            }

            const dividerY = Math.max(textBottomY, qrBottomY, topY + 70) + 8;
            doc.moveTo(startX, dividerY).lineTo(startX + pageWidth, dividerY)
                .strokeColor('#0f172a').lineWidth(1.0).stroke();

            let curY = dividerY + 11;

            // =====================================================================
            // 2. SECTION 1: CANDIDATE PARTICULARS & REGISTRATION RECORD
            // =====================================================================
            curY = drawBwSectionBand(doc, startX, curY, pageWidth, 20, '1. CANDIDATE PARTICULARS & REGISTRATION RECORD', fonts);

            const hasPhoto = Boolean(photoBuffer);
            const photoColW = hasPhoto ? 74 : 0;
            const infoWidth = pageWidth - photoColW;
            const infoStartY = curY;

            curY = drawBwSplitRow(doc, {
                x: startX, y: curY, width: infoWidth, fonts, minHeight: 22, padY: 5,
                colRatios: [0.22, 0.30, 0.22, 0.26],
                pairs: [
                    { label: 'Candidate Name:', value: candidateName },
                    { label: 'Student ID:', value: studentId }
                ]
            });
            curY = drawBwSplitRow(doc, {
                x: startX, y: curY, width: infoWidth, fonts, minHeight: 22, padY: 5,
                colRatios: [0.22, 0.30, 0.22, 0.26],
                pairs: [
                    { label: 'Roll Number:', value: rollNo },
                    { label: 'Origin Semester:', value: semTitle }
                ]
            });
            curY = drawBwSplitRow(doc, {
                x: startX, y: curY, width: infoWidth, fonts, minHeight: 22, padY: 5,
                colRatios: [0.22, 0.30, 0.22, 0.26],
                pairs: [
                    { label: 'Programme:', value: programme },
                    { label: 'Registered At:', value: regAtIST }
                ]
            });
            curY = drawBwSplitRow(doc, {
                x: startX, y: curY, width: infoWidth, fonts, minHeight: 22, padY: 5,
                colRatios: [0.22, 0.78],
                pairs: [
                    { label: 'Registered Email:', value: candidateEmail }
                ]
            });

            if (hasPhoto) {
                const infoTotalH = curY - infoStartY;
                const photoBoxX = startX + infoWidth;
                doc.rect(photoBoxX, infoStartY, photoColW, infoTotalH).fillColor('#ffffff').fill();
                doc.rect(photoBoxX, infoStartY, photoColW, infoTotalH).strokeColor('#334155').lineWidth(0.7).stroke();

                const imgW = 54;
                const imgH = Math.min(64, infoTotalH - 18);
                const imgX = photoBoxX + (photoColW - imgW) / 2;
                const imgY = infoStartY + 6;
                try {
                    doc.save();
                    doc.rect(imgX, imgY, imgW, imgH).clip();
                    doc.image(photoBuffer, imgX, imgY, { cover: [imgW, imgH], align: 'center', valign: 'center' });
                    doc.restore();
                } catch (_) {}
                doc.rect(imgX, imgY, imgW, imgH).strokeColor('#cbd5e1').lineWidth(0.6).stroke();
                doc.fillColor('#0f172a').font(fonts.bodySemiBold).fontSize(5.8)
                    .text('PHOTOGRAPH', photoBoxX + 2, imgY + imgH + 4, { width: photoColW - 4, align: 'center' });
            }

            curY += 12;

            // =====================================================================
            // 3. SECTION 2: REGISTERED RE-ESE COURSES & INVIGILATOR SIGN-OFF TABLE
            // =====================================================================
            curY = drawBwSectionBand(doc, startX, curY, pageWidth, 20, '2. REGISTERED SUPPLEMENTARY RE-ESE SCHEDULE & INVIGILATION', fonts);

            const courses = Array.isArray(registration?.courses) ? registration.courses : [];
            const schedMap = new Map(
                (Array.isArray(schedule) ? schedule : []).map(s => [String(s.courseCode || s.code || '').toUpperCase(), s])
            );

            const schedHeaders = [
                { label: 'SR.', align: 'center' },
                { label: 'COURSE CODE', align: 'left' },
                { label: 'COURSE TITLE', align: 'left' },
                { label: 'CR.', align: 'center' },
                { label: 'DATE & SESSION', align: 'center' },
                { label: "INVIGILATOR'S SIGN", align: 'center', allowEmpty: true }
            ];
            const schedColWidths = [28, 76, 172, 34, 125, 100];

            const schedRows = courses.length > 0
                ? courses.map((c, idx) => {
                    const sc = schedMap.get(String(c.courseCode || '').toUpperCase());
                    const schedStr = sc?.date
                        ? `${sc.date}${sc.time ? `\n${sc.time}` : ''}`
                        : 'As Notified by Exam Cell';
                    return {
                        cells: [
                            String(idx + 1),
                            String(c.courseCode || ''),
                            String(c.courseName || ''),
                            Number(c.credits || 4).toFixed(1),
                            schedStr,
                            '' // Dedicated blank invigilator signature box
                        ],
                        bold: false
                    };
                })
                : [{ cells: ['-', '-', 'No supplementary Re-ESE courses registered.', '-', '-', ''] }];

            curY = drawBwTable(doc, {
                startX,
                startY: curY,
                width: pageWidth,
                headers: schedHeaders,
                rows: schedRows,
                colWidths: schedColWidths,
                headerHeight: 22,
                rowHeight: 26,
                lineGap: 2.0,
                padX: 5,
                padY: 5.5,
                fonts,
                onNewPage: () => drawContinuationHeader('Re-ESE Courses (Cont.)')
            });

            curY += 12;

            // =====================================================================
            // 4. SECTION 3: IMPORTANT EXAMINATION INSTRUCTIONS
            // =====================================================================
            const instructionsText = scheduleNote ||
                '1. Report to the examination hall at least 30 minutes prior to scheduled commencement with this Admit Card and a valid College Photo ID.\n' +
                '2. Supplementary Re-ESE evaluates the End-Semester Examination (ESE) component; previously earned internal assessment (TA & MST) marks remain frozen.\n' +
                '3. Invigilator Verification Mandatory: Present this Admit Card at each session so the room invigilator can record their signature in the designated column above.\n' +
                '4. Electronic gadgets, smartwatches, or unauthorized printed material are strictly prohibited inside the examination room.';

            doc.font(fonts.bodyRegular).fontSize(7.4);
            const instH = doc.heightOfString(instructionsText, { width: pageWidth - 18, lineGap: 2.4 });
            const instBoxH = Math.ceil(instH + 16);

            if (curY + 20 + instBoxH > 775) {
                doc.addPage();
                curY = drawContinuationHeader('Instructions & Endorsement');
            }

            curY = drawBwSectionBand(doc, startX, curY, pageWidth, 20, '3. SUPPLEMENTARY EXAMINATION INSTRUCTIONS', fonts);
            doc.rect(startX, curY, pageWidth, instBoxH).strokeColor('#334155').lineWidth(0.7).stroke();
            doc.fillColor('#0f172a').font(fonts.bodyRegular).fontSize(7.4)
                .text(instructionsText, startX + 9, curY + 8, { width: pageWidth - 18, lineGap: 2.4 });

            curY += instBoxH + 12;

            // =====================================================================
            // 5. SECTION 4: CANDIDATE SPECIMEN SIGN & CONTROLLER ENDORSEMENT
            // =====================================================================
            const endorseH = 92;
            if (curY + 20 + endorseH > 785) {
                doc.addPage();
                curY = drawContinuationHeader('Undertaking & Endorsement');
            }

            const endorseTopY = Math.max(curY, 650);
            const bandY = drawBwSectionBand(doc, startX, endorseTopY, pageWidth, 20, '4. CANDIDATE UNDERTAKING & EXAMINATION ENDORSEMENT', fonts);

            doc.rect(startX, bandY, pageWidth, endorseH).strokeColor('#334155').lineWidth(0.7).stroke();
            const splitX = startX + 375;
            doc.moveTo(splitX, bandY).lineTo(splitX, bandY + endorseH).strokeColor('#64748b').lineWidth(0.65).stroke();

            doc.fillColor('#0f172a').font(fonts.bodyRegular).fontSize(7.2)
                .text(
                    'Academic Consent Declaration Verified: I agree to abide by all BICS Supplementary Examination regulations and carry this admission pass alongside valid identification during each sitting.',
                    startX + 10,
                    bandY + 9,
                    { width: 355, lineGap: 2.0 }
                );
            doc.fillColor('#0f172a').font(fonts.bodySemiBold).fontSize(7.6)
                .text('Candidate Specimen Signature: ___________________________', startX + 10, bandY + endorseH - 22, { width: 355 });

            const rightW = pageWidth - 375;
            if (fs.existsSync(sealPath)) {
                try {
                    const sealSize = 62;
                    doc.image(sealPath, splitX + (rightW - sealSize) / 2, bandY + 4, { width: sealSize, height: sealSize });
                } catch (_) {}
            }
            doc.fillColor('#0f172a').font(fonts.titleBold).fontSize(6.8)
                .text('Controller of Examinations\nDept. of Examination • BICS', splitX + 6, bandY + 69, { width: rightW - 12, align: 'center', lineGap: 1.5 });

            // Footers across all pages
            const totalPages = doc.bufferedPageRange().count;
            for (let i = 0; i < totalPages; i++) {
                doc.switchToPage(i);
                drawBwFooter(doc, i + 1, totalPages, 'Supplementary Re-ESE Admit Card', refId, fonts);
            }

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateReEseAdmitCardPdfBuffer
};
