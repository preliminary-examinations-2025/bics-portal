const PDFDocument = require('pdfkit');
const crypto = require('crypto');

/**
 * Generates deterministic plain reference number for the Undertaking Letter.
 */
function buildUndertakingRefId(studentId, semesterCode) {
    const cleanSid = String(studentId || 'CAND').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'CAND';
    const cleanSem = String(semesterCode || 'SEM1').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'SEM1';
    const entropy = crypto
        .createHash('sha256')
        .update(`${cleanSid}:${cleanSem}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`)
        .digest('hex')
        .slice(0, 6)
        .toUpperCase();
    return `UND-${cleanSem}-${cleanSid}-${entropy}`;
}

function cleanText(val, fallback = 'Not Provided') {
    if (val === null || val === undefined) return fallback;
    const str = String(val).trim();
    return str.length > 0 ? str : fallback;
}

function formatDateIST(dateObj = new Date()) {
    try {
        return new Date(dateObj).toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'long',
            year: 'numeric'
        });
    } catch {
        return new Date().toISOString().slice(0, 10);
    }
}

/**
 * Generates a plain Arial-style (PDF Helvetica) Formal Letter of Undertaking
 * addressed strictly to the Course Instructor — intentionally distinct from
 * boxed institutional Hall Tickets, Admit Cards, Transcripts, and OTRF reports.
 */
async function generateUndertakingPdfBuffer({
    candidate = {},
    draft = {},
    semester = {},
    courses = []
} = {}) {
    const existing = candidate.registrationData || {};
    const studentId = cleanText(candidate.studentId || candidate.rollNo, 'N/A');
    const legalName = cleanText(draft.legalName || existing.legalName || candidate.name, 'Candidate');
    const preferredName = cleanText(draft.preferredName || existing.preferredName || legalName, legalName);
    const dob = cleanText(draft.dob || existing.dob);
    const collegeEmail = cleanText(
        draft.collegeEmail || candidate.registrationVerifiedCollegeEmail || existing.collegeEmail,
        'Pending Verification'
    );
    const personalPhone = cleanText(draft.personalPhone || existing.personalPhone);
    const permanentAddress = cleanText(draft.permanentAddress || existing.permanentAddress);
    const guardianName = cleanText(
        draft.fatherName || draft.emergencyName || existing.parents?.fatherName || existing.emergencyContact?.name,
        ''
    );
    const residenceType = cleanText(draft.residenceType || existing.residenceType, 'Day Scholar');

    const semCode = cleanText(semester.semesterCode || candidate.semesterCode || 'SEM-1', 'SEM-1').toUpperCase();
    const semTitle = cleanText(semester.title || semester.name || semCode, semCode);
    const totalCredits = (courses || []).reduce((sum, c) => sum + (Number(c.credits) || 0), 0);
    const refId = cleanText(draft.undertakingRefId || buildUndertakingRefId(studentId, semCode));
    const dateLine = formatDateIST(new Date());

    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: 'A4',
                margins: { top: 50, bottom: 48, left: 54, right: 54 },
                autoFirstPage: true
            });

            const buffers = [];
            doc.on('data', chunk => buffers.push(chunk));
            doc.on('end', () => resolve({ buffer: Buffer.concat(buffers), refId }));

            const leftX = 54;
            const contentW = 487;
            const rightEdge = leftX + contentW;

            const ensureSpace = (needed = 90) => {
                if (doc.y + needed > 785) {
                    doc.addPage();
                }
            };

            // 1. PLAIN HEADING
            doc.fillColor('#000000').font('Helvetica-Bold').fontSize(14)
                .text('LETTER OF ACADEMIC UNDERTAKING', leftX, 46, { width: contentW, align: 'center' });
            doc.font('Helvetica').fontSize(9.5)
                .text(`${semTitle} • Course Registration & Integrity Declaration`, leftX, doc.y + 3, { width: contentW, align: 'center' });

            const ruleY = doc.y + 8;
            doc.moveTo(leftX, ruleY).lineTo(rightEdge, ruleY).strokeColor('#000000').lineWidth(0.75).stroke();
            doc.y = ruleY + 14;

            // 2. DATE & REFERENCE LINE
            const metaY = doc.y;
            doc.font('Helvetica').fontSize(9.5).text(`Ref: ${refId}`, leftX, metaY, { width: contentW * 0.55 });
            doc.font('Helvetica').fontSize(9.5).text(`Date: ${dateLine}`, leftX + contentW * 0.55, metaY, { width: contentW * 0.45, align: 'right' });
            doc.y = Math.max(doc.y, metaY + 14) + 10;

            // 3. RECIPIENT ("TO")
            doc.font('Helvetica-Bold').fontSize(10).text('To,', leftX, doc.y);
            doc.font('Helvetica-Bold').fontSize(10).text('The Course Instructor,', leftX, doc.y + 2);
            doc.font('Helvetica').fontSize(10)
                .text('Basic Introductory Computer Science Course (BICS),', leftX, doc.y + 1)
                .text('Department of Examination & Academic Affairs.', leftX, doc.y + 1);
            doc.moveDown(0.9);

            // 4. SENDER ("FROM")
            doc.font('Helvetica-Bold').fontSize(10).text('From,', leftX, doc.y);
            doc.font('Helvetica').fontSize(9.5)
                .text(`${legalName} (Preferred Name: ${preferredName})`, leftX, doc.y + 2)
                .text(`Student ID / Roll No.: ${studentId}  |  DOB: ${dob}  |  Residence: ${residenceType}`, leftX, doc.y + 1)
                .text(`Verified College Email: ${collegeEmail}  |  Mobile: ${personalPhone}`, leftX, doc.y + 1)
                .text(`Permanent Address: ${permanentAddress}`, leftX, doc.y + 1, { width: contentW });
            doc.moveDown(0.9);

            // 5. SUBJECT LINE
            doc.font('Helvetica-Bold').fontSize(10).text(
                `Subject: Letter of Academic Undertaking and Course Enrollment Confirmation for ${semTitle} (${totalCredits} Credits).`,
                leftX, doc.y, { width: contentW, lineGap: 2 }
            );
            doc.moveDown(0.8);

            // 6. SALUTATION & LETTER BODY
            doc.font('Helvetica').fontSize(10).text('Respected Sir / Madam,', leftX, doc.y);
            doc.moveDown(0.5);

            doc.font('Helvetica').fontSize(10).text(
                `I, ${legalName}, bearing Student ID ${studentId}, respectfully submit this undertaking in confirmation of my ${semTitle} course registration under your instruction. I certify that all personal, parent/guardian, residential, and prior qualifying academic particulars furnished by me in the BICS Registration Portal are complete, genuine, and factually accurate.`,
                leftX, doc.y, { width: contentW, align: 'justify', lineGap: 2.5 }
            );
            doc.moveDown(0.6);

            doc.font('Helvetica').fontSize(10).text(
                `I confirm my enrollment for the current semester in the following ${courses.length || 0} course(s) accounting for ${totalCredits} credits:`,
                leftX, doc.y, { width: contentW, lineGap: 2 }
            );
            doc.moveDown(0.35);

            if (courses && courses.length > 0) {
                courses.forEach((c, idx) => {
                    ensureSpace(22);
                    const cType = String(c.courseType || 'theory').toUpperCase();
                    const tag = c.isRepeatCourse ? `Repeat (${c.originSemesterCode || 'Backlog'})` : 'Regular';
                    doc.font('Helvetica').fontSize(9.5).text(
                        `${idx + 1}.  ${cleanText(c.courseCode, '—')} — ${cleanText(c.courseName, '—')} (${cType}, ${c.credits ?? 0} Credits, ${tag})`,
                        leftX + 14, doc.y, { width: contentW - 14, lineGap: 1.5 }
                    );
                });
            } else {
                doc.font('Helvetica-Oblique').fontSize(9.5).text(
                    '1.  Active semester catalog courses as allotted by the Department.',
                    leftX + 14, doc.y, { width: contentW - 14 }
                );
            }
            doc.moveDown(0.6);

            ensureSpace(95);
            doc.font('Helvetica').fontSize(10).text(
                `I solemnly undertake to attend coursework, adhere strictly to BICS Online Terminal proctoring and examination rules, refrain from any form of unfair means or document tampering, and abide by institutional evaluation standards. I understand that any discrepancy or falsification discovered at any stage shall render my registration and examination candidature liable to cancellation.`,
                leftX, doc.y, { width: contentW, align: 'justify', lineGap: 2.5 }
            );
            doc.moveDown(0.8);

            // 7. HANDWRITTEN TRANSCRIPTION SECTION
            ensureSpace(175);
            doc.font('Helvetica-Bold').fontSize(10).text(
                'Handwritten Affirmation (To be written below in the candidate\'s own handwriting after printing):',
                leftX, doc.y, { width: contentW }
            );
            doc.font('Helvetica-Oblique').fontSize(9).text(
                `Write neatly in blue/black ink: "I solemnly affirm that all details and documents submitted for ${semTitle} are true, and I shall uphold complete academic integrity throughout the course."`,
                leftX, doc.y + 3, { width: contentW, lineGap: 2 }
            );
            doc.moveDown(0.5);

            // 4 plain subtle ruled lines for handwriting (no shaded boxes)
            for (let i = 0; i < 4; i++) {
                const lineY = doc.y + 18;
                doc.moveTo(leftX, lineY).lineTo(rightEdge, lineY).strokeColor('#555555').lineWidth(0.5).stroke();
                doc.y = lineY + 4;
            }
            doc.moveDown(1.1);

            // 8. SIGN-OFF BLOCK
            ensureSpace(110);
            doc.font('Helvetica').fontSize(10).text('Yours faithfully,', leftX, doc.y);
            doc.moveDown(1.8);

            const sigLineY = doc.y;
            doc.moveTo(leftX, sigLineY).lineTo(leftX + 205, sigLineY).strokeColor('#000000').lineWidth(0.6).stroke();
            doc.moveTo(leftX + 255, sigLineY).lineTo(rightEdge, sigLineY).strokeColor('#000000').lineWidth(0.6).stroke();

            doc.font('Helvetica-Bold').fontSize(9.5).text(`Signature of Candidate (${legalName})`, leftX, sigLineY + 4, { width: 205 });
            doc.font('Helvetica').fontSize(9.5).text(`Student ID: ${studentId}`, leftX, sigLineY + 17, { width: 205 });

            doc.font('Helvetica-Bold').fontSize(9.5).text(
                guardianName ? `Parent / Guardian Counter-Sign (${guardianName})` : 'Parent / Guardian Counter-Sign',
                leftX + 255, sigLineY + 4, { width: contentW - 255 }
            );
            doc.font('Helvetica').fontSize(9.5).text('Date & Place (Handwritten): ________________________', leftX + 255, sigLineY + 17, { width: contentW - 255 });

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}

module.exports = {
    generateUndertakingPdfBuffer,
    buildUndertakingRefId
};
