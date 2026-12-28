const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Jimp } = require('jimp');
const { CandidateModel, ConfigModel, ClassroomSubmissionModel } = require('../models');
const { dbState, getJSONData, saveJSONData } = require('../config/db');
const { upload } = require('../middleware/upload');
const { formatCloudinaryMediaUrl, uploadToCloudinary } = require('../config/cloudinary');
const { logSystemAction } = require('../utils/logger');
const { sendVerificationCodeEmail, extractValidCandidateEmail } = require('../services/gmailEmailService');
const { resolveToObjectId } = require('../utils/bicsId');
const { hashPassword } = require('../utils/password');
const { requireAuth, requireAdmin, requireOwnerOrAdmin } = require('../middleware/auth');
const { streamHallTicketPdf } = require('../services/pdf/hallTicketPdf');
const { generateUndertakingPdfBuffer } = require('../services/pdf/undertakingPdf');
const { isPlaceholderPhoto } = require('../utils/biometricMatcher');
const {
    getActiveSemesterCode,
    listSemesters,
    listCourses,
    getCoursesForCandidate,
    resolvePermanentStudentKey,
    getTranscriptByKey
} = require('../services/academicArchiveService');

const EMAIL_FORMAT_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const inFlightOtpSends = new Set();

async function validatePortraitImageBuffer(buffer) {
    if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 256) {
        return { valid: false, error: "Uploaded portrait image is empty or corrupted." };
    }
    try {
        const img = await Jimp.read(buffer);
        const w = img?.bitmap?.width || 0;
        const h = img?.bitmap?.height || 0;
        if (w < 60 || h < 60) {
            return { valid: false, error: "Official photograph resolution is too low (minimum 60x60 pixels required)." };
        }
        return { valid: true, width: w, height: h };
    } catch (e) {
        return { valid: false, error: "Uploaded Official Photograph is not a valid image file (JPG/PNG)." };
    }
}

function getSystemConfigSync(reqConfig = null) {
    if (reqConfig) return reqConfig;
    const db = getJSONData();
    return db.systemConfig || {};
}

async function findCandidateRecordByParam(rawId) {
    const raw = String(rawId || '').trim();
    if (!raw) return null;
    const resolved = String(resolveToObjectId(raw) || raw);
    if (dbState.useMongo) {
        if (mongoose.Types.ObjectId.isValid(resolved)) {
            const byId = await CandidateModel.findById(resolved);
            if (byId) return byId;
        }
        return await CandidateModel.findOne({ $or: [{ studentId: raw }, { username: raw }] });
    }
    const db = getJSONData();
    return (db.candidates || []).find(c =>
        String(c._id) === resolved ||
        String(c.id) === resolved ||
        String(c._id) === raw ||
        String(c.id) === raw ||
        String(c.studentId) === raw ||
        String(c.username) === raw
    ) || null;
}

function timingSafeCodeMatch(stored, provided) {
    if (typeof stored !== 'string' || typeof provided !== 'string') return false;
    const a = Buffer.from(stored.trim(), 'utf8');
    const b = Buffer.from(provided.trim(), 'utf8');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

async function persistCandidateRecordJson(student) {
    const db = getJSONData();
    const targetId = String(student._id || student.id || '');
    const candIdx = (db.candidates || []).findIndex(c =>
        String(c._id) === targetId ||
        String(c.id) === targetId ||
        (student.studentId && String(c.studentId) === String(student.studentId))
    );
    if (candIdx !== -1) {
        db.candidates[candIdx] = student;
        saveJSONData(db);
    }
}

const sanitizeCandidate = (c, options = {}) => {
    if (!c) return c;
    const includeSecurityTelemetry = Boolean(options?.includeSecurityTelemetry);
    let obj = typeof c.toJSON === 'function'
        ? c.toJSON()
        : (typeof c.toObject === 'function' ? c.toObject({ flattenMaps: true }) : JSON.parse(JSON.stringify(c)));
    
    // Explicitly delete sensitive credentials
    delete obj.password;
    delete obj.verificationCode;
    delete obj.pendingVerificationEmail;
    delete obj.taNormalizedContestMarks; // strictly internal for TA evaluation

    if (!includeSecurityTelemetry) {
        if (obj.registrationSecurityMetadata) {
            obj.registrationSecurityMetadata = {
                recorded: Boolean(obj.registrationSecurityMetadata?.serverAttestation?.recordedAt || obj.registrationSecurityMetadata?.clientTelemetry?.capturedAt),
                acceptedTermsVersion: obj.registrationSecurityMetadata?.acceptedTermsVersion || '',
                acceptedTermsAt: obj.registrationSecurityMetadata?.acceptedTermsAt || null
            };
        }
    }

    if (obj.midSemFeedback instanceof Map) {
        obj.midSemFeedback = Object.fromEntries(obj.midSemFeedback);
    }
    if (obj.endSemFeedback instanceof Map) {
        obj.endSemFeedback = Object.fromEntries(obj.endSemFeedback);
    }

    if (obj.registrationData) {
        if (obj.registrationData.photoUrl) obj.registrationData.photoUrl = formatCloudinaryMediaUrl(obj.registrationData.photoUrl);
        if (obj.registrationData.signatureUrl) obj.registrationData.signatureUrl = formatCloudinaryMediaUrl(obj.registrationData.signatureUrl);
        if (obj.registrationData.undertakingUrl) obj.registrationData.undertakingUrl = formatCloudinaryMediaUrl(obj.registrationData.undertakingUrl);
        if (obj.registrationData.supportingDocUrl) obj.registrationData.supportingDocUrl = formatCloudinaryMediaUrl(obj.registrationData.supportingDocUrl);
    }
    if (obj.referencePhotoUrl) obj.referencePhotoUrl = formatCloudinaryMediaUrl(obj.referencePhotoUrl);
    if (obj.midSemLedgerUrl) obj.midSemLedgerUrl = formatCloudinaryMediaUrl(obj.midSemLedgerUrl);
    if (obj.endSemLedgerUrl) obj.endSemLedgerUrl = formatCloudinaryMediaUrl(obj.endSemLedgerUrl);
    return obj;
};

// Register Candidate Shell (Admin Only)
router.post('/admin/register-candidate', requireAdmin, async (req, res) => {
    const { studentId, name, username, password, eligible } = req.body;

    if (!studentId || !name || !username || !password) {
        return res.status(400).json({ error: "All student fields are required" });
    }

    const hashedPassword = await hashPassword(password);

    if (dbState.useMongo) {
        try {
            const exists = await CandidateModel.findOne({ $or: [{ username }, { studentId }] });
            if (exists) return res.status(400).json({ error: "Candidate Username or Student ID already exists" });

            const cand = new CandidateModel({
                studentId, name, username, password: hashedPassword,
                eligible: !!eligible,
                registeredCourses: []
            });
            await cand.save();
            return res.json({ success: true, candidate: sanitizeCandidate(cand) });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const exists = (db.candidates || []).some(c => c.username === username || c.studentId === studentId);
        if (exists) return res.status(400).json({ error: "Candidate Username or Student ID already exists" });

        const newCandId = new mongoose.Types.ObjectId().toString();
        const newCand = {
            _id: newCandId,
            id: newCandId,
            studentId, name, username, password: hashedPassword,
            eligible: !!eligible,
            signedConsent: false,
            registrationSubmitted: false,
            registrationStatus: 'Pending',
            registeredCourses: [],
            registrationData: {},
            midSemFeedback: {},
            endSemFeedback: {},
            exitFormSubmitted: false,
            exitAnswers: {}
        };
        db.candidates = db.candidates || [];
        db.candidates.push(newCand);
        saveJSONData(db);
        return res.json({ success: true, candidate: sanitizeCandidate(newCand) });
    }
});

// Get List of Candidates (Admin Only)
router.get('/admin/candidates', requireAdmin, async (req, res) => {
    if (dbState.useMongo) {
        try {
            const list = await CandidateModel.find({}).select('-password -__v').lean();
            return res.json(list.map(c => sanitizeCandidate(c, { includeSecurityTelemetry: true })));
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const safeList = (db.candidates || []).map(({ password, ...c }) => c);
        return res.json(safeList.map(c => sanitizeCandidate(c, { includeSecurityTelemetry: true })));
    }
});

// Toggle Candidate Exam Eligibility (Admin Only)
router.post('/admin/set-eligibility/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { eligible } = req.body;

    if (dbState.useMongo) {
        try {
            const cand = await CandidateModel.findById(id);
            if (!cand) return res.status(404).json({ error: "Candidate not found" });
            cand.eligible = !!eligible;
            await cand.save();
            return res.json({ success: true, eligible: cand.eligible });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const cand = (db.candidates || []).find(c => String(c.id || c._id || '') === String(id));
        if (!cand) return res.status(404).json({ error: "Candidate not found" });
        cand.eligible = !!eligible;
        saveJSONData(db);
        return res.json({ success: true, eligible: cand.eligible });
    }
});

async function persistUploadedDocument(file, folder, prefix, req) {
    const useCloudinary = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
    if (useCloudinary) {
        return await uploadToCloudinary(file.buffer, folder);
    }
    if (process.env.VERCEL || process.env.RENDER) {
        return 'https://res.cloudinary.com/demo/image/upload/v1312461204/sample.jpg';
    }
    const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
    if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
    }
    const safeName = String(file.originalname || 'file.bin').replace(/[^a-zA-Z0-9._-]/g, '_');
    const fileName = `${prefix}-${Date.now()}-${safeName}`;
    fs.writeFileSync(path.join(uploadsDir, fileName), file.buffer);
    const host = `${req.protocol}://${req.get('host')}`;
    return `${host}/public/uploads/${fileName}`;
}

async function resolveCourseRegistrationActiveFlag() {
    if (dbState.useMongo) {
        const cfg = await ConfigModel.findOne().lean();
        return cfg ? cfg.courseRegistrationActive !== false : true;
    }
    const db = getJSONData();
    return db?.systemConfig ? db.systemConfig.courseRegistrationActive !== false : true;
}

// Get Candidate Profile details
router.get('/candidate/profile/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const isAdmin = req.user?.role === 'admin';

    try {
        const cand = await findCandidateRecordByParam(id);
        if (!cand) return res.status(404).json({ error: "Profile not found" });
        return res.json(sanitizeCandidate(cand, { includeSecurityTelemetry: isAdmin }));
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// Registration Context: Active Semester Courses, Credits, Repeat Flags & Persistent Previous Semester History
router.get('/candidate/registration-context/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    try {
        const cand = await findCandidateRecordByParam(req.params.id);
        if (!cand) return res.status(404).json({ error: "Candidate profile not found." });

        const [courseRegistrationActive, activeSemCode, allSemesters, currentCourses] = await Promise.all([
            resolveCourseRegistrationActiveFlag(),
            getActiveSemesterCode(),
            listSemesters(),
            getCoursesForCandidate(cand, null)
        ]);

        const activeSemObj = (allSemesters || []).find(s => String(s.semesterCode || '').toUpperCase() === String(activeSemCode || '').toUpperCase())
            || { semesterCode: activeSemCode || 'SEM-1', title: 'Current Semester', semesterNumber: 1, academicYear: '2026' };

        const currentSummary = (currentCourses || []).reduce((acc, c) => {
            const cr = Number(c.credits) || 0;
            const isRep = Boolean(c.isRepeatCourse);
            acc.totalCourses += 1;
            acc.totalCredits += cr;
            if (isRep) {
                acc.repeatCredits += cr;
                acc.repeatCount += 1;
            } else {
                acc.regularCredits += cr;
            }
            if (String(c.courseType || '').toLowerCase() === 'lab') acc.labCount += 1;
            else acc.theoryCount += 1;
            return acc;
        }, { totalCourses: 0, totalCredits: 0, regularCredits: 0, repeatCredits: 0, repeatCount: 0, theoryCount: 0, labCount: 0 });

        // Resolve Previous Semester Academic Records from Persistent Archive
        const permKey = await resolvePermanentStudentKey(cand);
        const transcript = permKey ? await getTranscriptByKey(permKey) : null;
        const archivedSemesters = Array.isArray(transcript?.semesters) ? transcript.semesters : [];
        const activeSemNum = Number(activeSemObj.semesterNumber || 1);

        const prevSemMap = new Map();
        for (const semRec of archivedSemesters) {
            const sCode = String(semRec.semesterCode || '').toUpperCase();
            if (!sCode || sCode === String(activeSemCode || '').toUpperCase()) continue;
            const isWithheld = Boolean(semRec.isWithheld);
            prevSemMap.set(sCode, {
                semesterCode: sCode,
                academicTerm: semRec.academicTerm || sCode,
                semesterNumber: Number(semRec.semesterNumber || 0),
                released: !isWithheld,
                statusLabel: isWithheld ? 'Withheld / Under Review' : (semRec.overallStatus || 'DECLARED'),
                creditsRegistered: Number(semRec.creditsRegistered || 0),
                creditsEarned: isWithheld ? null : Number(semRec.creditsEarned || 0),
                sgpa: isWithheld ? null : (typeof semRec.sgpa === 'number' ? semRec.sgpa : null),
                courses: (semRec.courses || []).map(c => ({
                    courseCode: c.courseCode,
                    courseName: c.courseName,
                    courseType: c.courseType || 'theory',
                    credits: Number(c.credits || 0),
                    grade: isWithheld ? 'Pending' : (c.grade || '—'),
                    status: isWithheld ? 'WITHHELD' : (c.status || '—'),
                    isRepeatAttempt: Boolean(c.isRepeatAttempt)
                }))
            });
        }

        // Include earlier defined catalog semesters not yet archived cleanly as Pending Declaration
        for (const defSem of (allSemesters || [])) {
            const sCode = String(defSem.semesterCode || '').toUpperCase();
            if (!sCode || sCode === String(activeSemCode || '').toUpperCase()) continue;
            if (Number(defSem.semesterNumber || 0) >= activeSemNum && !defSem.isArchived) continue;
            if (!prevSemMap.has(sCode)) {
                const catalogCourses = await listCourses({ semesterCode: sCode });
                const regCredits = (catalogCourses || []).reduce((s, c) => s + (Number(c.credits) || 0), 0);
                prevSemMap.set(sCode, {
                    semesterCode: sCode,
                    academicTerm: defSem.title || sCode,
                    semesterNumber: Number(defSem.semesterNumber || 0),
                    released: false,
                    statusLabel: 'Marks Pending Declaration',
                    creditsRegistered: regCredits,
                    creditsEarned: null,
                    sgpa: null,
                    courses: (catalogCourses || []).map(c => ({
                        courseCode: c.courseCode,
                        courseName: c.courseName,
                        courseType: c.courseType || 'theory',
                        credits: Number(c.credits || 0),
                        grade: 'Pending',
                        status: 'ENROLLED',
                        isRepeatAttempt: false
                    }))
                });
            }
        }

        const previousSemesters = Array.from(prevSemMap.values()).sort((a, b) => (b.semesterNumber || 0) - (a.semesterNumber || 0));

        return res.json({
            success: true,
            courseRegistrationActive,
            activeSemester: activeSemObj,
            currentCourses,
            creditSummary: currentSummary,
            previousSemesters,
            cumulativeCgpa: transcript && !transcript.transcriptWithheld ? (transcript.cumulativeCgpa ?? null) : null,
            candidate: sanitizeCandidate(cand, { includeSecurityTelemetry: req.user?.role === 'admin' })
        });
    } catch (e) {
        console.error('[REG_CONTEXT_ERROR]:', e);
        return res.status(500).json({ error: 'Unable to load registration academic context.' });
    }
});

// Generate Personalized Pre-Filled Handwritten Undertaking PDF Template
router.post('/candidate/undertaking-template/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    try {
        const cand = await findCandidateRecordByParam(req.params.id);
        if (!cand) return res.status(404).json({ error: "Candidate profile not found." });

        const [activeSemCode, allSemesters, currentCourses] = await Promise.all([
            getActiveSemesterCode(),
            listSemesters(),
            getCoursesForCandidate(cand, null)
        ]);
        const activeSemObj = (allSemesters || []).find(s => String(s.semesterCode || '').toUpperCase() === String(activeSemCode || '').toUpperCase())
            || { semesterCode: activeSemCode || 'SEM-1', title: 'Semester I' };

        const draft = (req.body && typeof req.body === 'object') ? (req.body.draft || req.body) : {};
        const portalBaseUrl = `${req.protocol}://${req.get('host')}`;
        const { buffer, refId } = await generateUndertakingPdfBuffer({
            candidate: cand,
            draft,
            semester: activeSemObj,
            courses: currentCourses,
            portalBaseUrl
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('X-Undertaking-Ref', refId);
        res.setHeader('Content-Disposition', `attachment; filename="BICS_Undertaking_${cand.studentId || 'Candidate'}.pdf"`);
        return res.send(buffer);
    } catch (e) {
        console.error('[UNDERTAKING_PDF_ERROR]:', e);
        return res.status(500).json({ error: 'Failed to generate pre-filled undertaking PDF.' });
    }
});

// Save / Sync Cross-Device Registration Draft
router.post('/candidate/registration-draft/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    try {
        const cand = await findCandidateRecordByParam(req.params.id);
        if (!cand) return res.status(404).json({ error: "Candidate profile not found." });

        if (cand.registrationSubmitted && cand.registrationStatus !== 'Rejected') {
            return res.status(400).json({ error: "Registration is already submitted and locked." });
        }

        const payload = req.body && typeof req.body === 'object' ? req.body : {};
        cand.registrationDraft = {
            form: (payload.form && typeof payload.form === 'object') ? payload.form : {},
            currentStep: Math.max(1, Math.min(6, Number(payload.currentStep) || 1)),
            maxReachedStep: Math.max(1, Math.min(6, Number(payload.maxReachedStep) || 1)),
            coursesConfirmed: Boolean(payload.coursesConfirmed),
            undertakingRefId: String(payload.undertakingRefId || '').trim(),
            updatedAt: new Date()
        };

        if (dbState.useMongo) {
            await cand.save();
        } else {
            await persistCandidateRecordJson(cand);
        }

        return res.json({ success: true, registrationDraft: cand.registrationDraft });
    } catch (e) {
        console.error('[REG_DRAFT_SAVE_ERROR]:', e);
        return res.status(500).json({ error: "Failed to save registration draft." });
    }
});

// Submit Candidate Course Registration with files & server-verified OTP + telemetry
router.post('/candidate/complete-registration/:id', requireAuth, requireOwnerOrAdmin('id'), upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'signature', maxCount: 1 },
    { name: 'undertaking', maxCount: 1 },
    { name: 'supportingDoc', maxCount: 1 }
]), async (req, res) => {
    const { id } = req.params;
    const {
        legalName,
        preferredName,
        dob,
        gender,
        bloodGroup,
        nationality,
        motherTongue,
        abcApaarId,
        govtIdType,
        govtIdLast4,
        permanentAddress,
        localAddress,
        billingAddress,
        residenceType,
        hostelBlockOrPgDetails,
        structuredAddresses,
        parents,
        emergencyName,
        emergencyRelation,
        emergencyAddress,
        emergencyPhone,
        emergencyEmail,
        personalPhone,
        alternatePhone,
        personalEmail,
        collegeEmail,
        academics,
        accommodations,
        medicalNotes,
        technicalProfile,
        courses,
        termsAccepted,
        acceptedTermsVersion,
        securityMetadata,
        undertakingRefId
    } = req.body;

    const files = req.files || {};
    const resolvedLegalName = String(legalName || '').trim();
    const resolvedPreferredName = String(preferredName || '').trim();

    if (!resolvedLegalName || !resolvedPreferredName || !dob || !permanentAddress || !localAddress || !billingAddress ||
        !emergencyName || !emergencyRelation || !emergencyAddress || !emergencyPhone ||
        !personalPhone || !personalEmail || !collegeEmail) {
        return res.status(400).json({ error: "All personal, address, emergency, and contact details are required." });
    }

    if (!(termsAccepted === true || termsAccepted === 'true' || termsAccepted === '1')) {
        return res.status(400).json({ error: "You must review and accept the Terms, Academic Integrity Rules, and Privacy Disclosures." });
    }

    const parseJsonField = (val, fallback = {}) => {
        if (!val) return fallback;
        if (typeof val === 'object') return val;
        try { return JSON.parse(val); } catch { return fallback; }
    };

    const parsedStructuredAddresses = parseJsonField(structuredAddresses, {});
    const parsedParents = parseJsonField(parents, {});
    const parsedAcademics = parseJsonField(academics, {});
    const parsedAccommodations = parseJsonField(accommodations, { required: false, details: '' });
    const parsedTechnical = parseJsonField(technicalProfile, {});

    try {
        const cand = await findCandidateRecordByParam(id);
        if (!cand) return res.status(404).json({ error: "Candidate profile not found." });

        const regActive = await resolveCourseRegistrationActiveFlag();
        if (!regActive && cand.registrationStatus !== 'Rejected' && req.user?.role !== 'admin') {
            return res.status(403).json({ error: "Course registration window is currently closed by the Department of Examination." });
        }

        // Enforce verified College Email OTP check server-side
        const normCollegeEmail = String(collegeEmail).trim().toLowerCase();
        const verifiedCollegeEmail = String(cand.registrationVerifiedCollegeEmail || '').trim().toLowerCase();
        if (req.user?.role !== 'admin') {
            if (!cand.registrationEmailVerified || !verifiedCollegeEmail || verifiedCollegeEmail !== normCollegeEmail) {
                return res.status(400).json({ error: "Your College Email must be verified with the One-Time Code (OTP) before completing registration." });
            }
        }

        const existingData = cand.registrationData || {};
        const allowExistingReuse = cand.registrationStatus === 'Rejected' || Boolean(cand.registrationSubmitted);

        if (!files.photo?.[0] && !(allowExistingReuse && existingData.photoUrl)) {
            return res.status(400).json({ error: "Official Candidate Photograph is required." });
        }
        if (!files.signature?.[0] && !(allowExistingReuse && existingData.signatureUrl)) {
            return res.status(400).json({ error: "Candidate Specimen Signature is required." });
        }
        if (!files.undertaking?.[0] && !(allowExistingReuse && existingData.undertakingUrl)) {
            return res.status(400).json({ error: "Signed Handwritten Undertaking scan is required." });
        }
        if (Boolean(parsedAccommodations?.required) && !files.supportingDoc?.[0] && !(allowExistingReuse && existingData.supportingDocUrl)) {
            return res.status(400).json({ error: "Supporting certificate/document upload is required when requesting Examination Accommodations." });
        }

        // Validate newly uploaded photograph server-side
        if (files.photo?.[0]) {
            const photoCheck = await validatePortraitImageBuffer(files.photo[0].buffer);
            if (!photoCheck.valid) {
                return res.status(400).json({ error: photoCheck.error });
            }
        }

        const candKey = String(cand.studentId || cand._id || cand.id || id);
        const photoUrl = files.photo?.[0]
            ? await persistUploadedDocument(files.photo[0], 'BICS_2026/photos', `photo-${candKey}`, req)
            : existingData.photoUrl;
        const signatureUrl = files.signature?.[0]
            ? await persistUploadedDocument(files.signature[0], 'BICS_2026/signatures', `sig-${candKey}`, req)
            : existingData.signatureUrl;
        const undertakingUrl = files.undertaking?.[0]
            ? await persistUploadedDocument(files.undertaking[0], 'BICS_2026/undertakings', `und-${candKey}`, req)
            : existingData.undertakingUrl;
        const supportingDocUrl = files.supportingDoc?.[0]
            ? await persistUploadedDocument(files.supportingDoc[0], 'BICS_2026/supporting', `support-${candKey}`, req)
            : (allowExistingReuse ? (existingData.supportingDocUrl || '') : '');

        if (isPlaceholderPhoto(photoUrl) && (process.env.VERCEL || process.env.RENDER) && files.photo?.[0]) {
            // Retain demo fallback only when Cloudinary intentionally unconfigured in preview
        }

        const [activeSemCode, allSemesters, authoritativeCourses] = await Promise.all([
            getActiveSemesterCode(),
            listSemesters(),
            getCoursesForCandidate(cand, null)
        ]);
        const activeSemObj = (allSemesters || []).find(s => String(s.semesterCode || '').toUpperCase() === String(activeSemCode || '').toUpperCase());

        let parsedClientCourses = [];
        try {
            if (typeof courses === 'string' && courses.trim()) parsedClientCourses = JSON.parse(courses);
            else if (Array.isArray(courses)) parsedClientCourses = courses;
        } catch (_) {}

        const authoritativeNames = (authoritativeCourses || []).map(c => `${c.courseCode} - ${c.courseName}`);
        const finalCourseNames = authoritativeNames.length > 0 ? authoritativeNames : parsedClientCourses;
        const courseSnapshot = (authoritativeCourses || []).map(c => ({
            courseCode: c.courseCode,
            courseName: c.courseName,
            courseType: c.courseType || 'theory',
            credits: Number(c.credits || 0),
            examMode: c.examMode || 'Written Counterfoil (WF)',
            isRepeatCourse: Boolean(c.isRepeatCourse),
            originSemesterCode: c.originSemesterCode || ''
        }));
        const totalCredits = courseSnapshot.reduce((sum, c) => sum + (Number(c.credits) || 0), 0);

        const parsedClientTelemetry = parseJsonField(securityMetadata, {});

        const nowDate = new Date();
        const registrationData = {
            legalName: resolvedLegalName,
            preferredName: resolvedPreferredName,
            dob: String(dob).trim(),
            gender: String(gender || '').trim(),
            bloodGroup: String(bloodGroup || '').trim(),
            nationality: String(nationality || 'Indian').trim(),
            motherTongue: String(motherTongue || '').trim(),
            abcApaarId: String(abcApaarId || '').trim(),
            govtIdType: String(govtIdType || '').trim(),
            govtIdLast4: String(govtIdLast4 || '').trim(),
            permanentAddress: String(permanentAddress).trim(),
            localAddress: String(localAddress).trim(),
            billingAddress: String(billingAddress).trim(),
            residenceType: String(residenceType || 'Day Scholar').trim(),
            hostelBlockOrPgDetails: String(hostelBlockOrPgDetails || '').trim(),
            structuredAddresses: parsedStructuredAddresses,
            parents: {
                fatherName: String(parsedParents.fatherName || '').trim(),
                fatherOccupation: String(parsedParents.fatherOccupation || '').trim(),
                fatherPhone: String(parsedParents.fatherPhone || '').trim(),
                motherName: String(parsedParents.motherName || '').trim(),
                motherOccupation: String(parsedParents.motherOccupation || '').trim(),
                motherPhone: String(parsedParents.motherPhone || '').trim()
            },
            emergencyContact: {
                name: String(emergencyName).trim(),
                relationship: String(emergencyRelation).trim(),
                address: String(emergencyAddress).trim(),
                phone: String(emergencyPhone).trim(),
                email: String(emergencyEmail || '').trim()
            },
            personalPhone: String(personalPhone).trim(),
            alternatePhone: String(alternatePhone || '').trim(),
            personalEmail: String(personalEmail).trim(),
            collegeEmail: String(collegeEmail).trim(),
            academics: {
                classX: parsedAcademics.classX || {},
                classXII: parsedAcademics.classXII || {},
                admissionMode: String(parsedAcademics.admissionMode || '').trim(),
                priorComputingSkills: Array.isArray(parsedAcademics.priorComputingSkills) ? parsedAcademics.priorComputingSkills : []
            },
            accommodations: {
                required: Boolean(parsedAccommodations?.required),
                details: String(parsedAccommodations?.details || '').trim()
            },
            medicalNotes: String(medicalNotes || '').trim(),
            technicalProfile: {
                hasPersonalLaptop: String(parsedTechnical.hasPersonalLaptop || '').trim(),
                preferredOs: String(parsedTechnical.preferredOs || '').trim(),
                githubHandle: String(parsedTechnical.githubHandle || '').trim()
            },
            photoUrl,
            signatureUrl,
            undertakingUrl,
            supportingDocUrl,
            semesterCode: activeSemCode || cand.semesterCode || 'SEM-1',
            semesterName: activeSemObj?.title || activeSemCode || 'Semester I',
            totalCredits,
            undertakingRefId: String(undertakingRefId || existingData.undertakingRefId || '').trim(),
            courseSnapshot
        };

        const registrationSecurityMetadata = {
            clientTelemetry: parsedClientTelemetry,
            serverAttestation: {
                requestIp: req.ip || '',
                forwardedFor: String(req.headers['x-forwarded-for'] || ''),
                serverUserAgent: String(req.headers['user-agent'] || ''),
                acceptLanguage: String(req.headers['accept-language'] || ''),
                recordedAt: nowDate
            },
            acceptedTermsVersion: String(acceptedTermsVersion || 'v2026.2'),
            acceptedTermsAt: nowDate
        };

        cand.registrationData = registrationData;
        cand.registrationDraft = null;
        cand.registeredCourses = finalCourseNames;
        cand.referencePhotoUrl = photoUrl;
        cand.registrationSecurityMetadata = registrationSecurityMetadata;
        cand.registrationSubmitted = true;
        cand.registrationStatus = 'Pending';
        cand.registrationReview = {
            reviewedAt: null,
            reviewedBy: '',
            remarks: ''
        };
        if (!cand.name) cand.name = resolvedLegalName;

        if (dbState.useMongo) {
            await cand.save();
        } else {
            await persistCandidateRecordJson(cand);
        }

        await logSystemAction(
            cand.name || cand.studentId || id,
            "REGISTRATION_COMPLETE",
            `Completed BICS semester registration (${registrationData.semesterCode}, ${totalCredits} credits, OTP verified ${normCollegeEmail})`,
            "info"
        );
        return res.json({ success: true, profile: sanitizeCandidate(cand) });
    } catch (e) {
        console.error('[COMPLETE_REGISTRATION_ERROR]:', e);
        await logSystemAction(id, "REGISTRATION_FAILED", `Failed student registration attempt: ${e.message || e}`, "error");
        return res.status(500).json({ error: e.message || "Registration submission failed. Please verify uploads and retry." });
    }
});

// Sign Malpractice Consent
router.post('/candidate/consent/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const { type } = req.body;

    try {
        let activeType = type;
        if (!activeType) {
            if (dbState.useMongo) {
                const config = await ConfigModel.findOne();
                activeType = config?.examType === 'midsem' ? 'mid' : 'end';
            } else {
                const db = getJSONData();
                activeType = db.config?.examType === 'midsem' ? 'mid' : 'end';
            }
        }

        if (dbState.useMongo) {
            const cand = await CandidateModel.findById(id);
            if (!cand) return res.status(404).json({ error: "Candidate not found." });
            
            cand.signedConsent = true;
            if (activeType === 'mid') {
                cand.midSemConsentSigned = true;
            } else {
                cand.endSemConsentSigned = true;
            }
            await cand.save();
            await logSystemAction(cand.name || id, 'CONSENT_SIGNED', `Candidate signed malpractice & proctoring consent for ${activeType} sem, unlocking Hall Ticket`, 'info');
            return res.json({ success: true, signedConsent: true, student: cand });
        } else {
            const db = getJSONData();
            const cand = (db.candidates || []).find(c => c.id === id || c._id === id);
            if (!cand) return res.status(404).json({ error: "Candidate not found." });

            cand.signedConsent = true;
            if (activeType === 'mid') {
                cand.midSemConsentSigned = true;
            } else {
                cand.endSemConsentSigned = true;
            }
            saveJSONData(db);
            await logSystemAction(cand.name || id, 'CONSENT_SIGNED', `Candidate signed malpractice & proctoring consent for ${activeType} sem, unlocking Hall Ticket`, 'info');
            return res.json({ success: true, signedConsent: true, student: cand });
        }
    } catch (e) {
        console.error(e);
        await logSystemAction('system', 'TECHNICAL_ERROR', `Failed to sign malpractice consent for candidate ID ${id}: ${e.message || e}`, 'error');
        return res.status(500).json({ error: e.message });
    }
});

// Submit Feedback
router.post('/candidate/feedback/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const { type, feedback } = req.body;

    if (dbState.useMongo) {
        try {
            const cand = await CandidateModel.findById(id);
            if (!cand) return res.status(404).json({ error: "Candidate not found." });

            if (type === 'mid') {
                if (cand.midSemFeedback && cand.midSemFeedback.size > 0) {
                    return res.status(400).json({ error: "Mid Semester Feedback has already been submitted." });
                }
                cand.midSemFeedback = feedback;
            } else {
                if (cand.endSemFeedback && cand.endSemFeedback.size > 0) {
                    return res.status(400).json({ error: "End Semester Feedback has already been submitted." });
                }
                cand.endSemFeedback = feedback;
            }
            await cand.save();
            return res.json({ success: true });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const cand = (db.candidates || []).find(c => c.id === id);
        if (!cand) return res.status(404).json({ error: "Candidate not found." });

        if (type === 'mid') {
            if (cand.midSemFeedback && Object.keys(cand.midSemFeedback).length > 0) {
                return res.status(400).json({ error: "Mid Semester Feedback has already been submitted." });
            }
            cand.midSemFeedback = feedback;
        } else {
            if (cand.endSemFeedback && Object.keys(cand.endSemFeedback).length > 0) {
                return res.status(400).json({ error: "End Semester Feedback has already been submitted." });
            }
            cand.endSemFeedback = feedback;
        }
        saveJSONData(db);
        return res.json({ success: true });
    }
});

function scanJimpBitmapWithJsQr(jsQR, image) {
    if (!image?.bitmap?.data) return null;
    const w = image.bitmap.width;
    const h = image.bitmap.height;
    return jsQR(new Uint8ClampedArray(image.bitmap.data), w, h, { inversionAttempts: 'attemptBoth' });
}

function decodeQrFromJimpImage(jsQR, image) {
    if (!image?.bitmap) return null;
    const w = image.bitmap.width;
    const h = image.bitmap.height;

    // 1. Direct full-frame scan
    let code = scanJimpBitmapWithJsQr(jsQR, image);
    if (code?.data) return code;

    // 2. Top header band & top-right quadrant (where printed coursework ledger QR sits)
    const headerH = Math.max(120, Math.floor(h * 0.35));
    const rightW = Math.max(120, Math.floor(w * 0.65));
    const rois = [
        { x: 0, y: 0, w, h: Math.min(h, headerH) },
        { x: Math.max(0, w - rightW), y: 0, w: Math.min(w, rightW), h: Math.min(h, headerH) }
    ];
    for (const box of rois) {
        if (box.w < 40 || box.h < 40) continue;
        const crop = image.clone().crop(box);
        code = scanJimpBitmapWithJsQr(jsQR, crop);
        if (code?.data) return code;

        const enhancedCrop = crop.clone().greyscale().contrast(0.5);
        code = scanJimpBitmapWithJsQr(jsQR, enhancedCrop);
        if (code?.data) return code;
    }

    // 3. Downscaled scan for high-resolution phone scans / 3x A4 rasterizations
    if (Math.max(w, h) > 1300) {
        const resized = image.clone().scaleToFit({ w: 1200, h: 1200 });
        code = scanJimpBitmapWithJsQr(jsQR, resized);
        if (code?.data) return code;

        const enhancedResized = resized.clone().greyscale().contrast(0.5);
        code = scanJimpBitmapWithJsQr(jsQR, enhancedResized);
        if (code?.data) return code;
    }

    return null;
}

async function extractQrPayloadFromUploadedLedger(file) {
    const jsQR = require('jsqr');
    const { Jimp } = require('jimp');

    const mime = String(file?.mimetype || '').toLowerCase();
    const name = String(file?.originalname || '').toLowerCase();
    const isPdf = mime === 'application/pdf' || name.endsWith('.pdf');
    const isWebp = mime === 'image/webp' || name.endsWith('.webp');

    if (isWebp) {
        return { unsupportedFormat: 'WEBP images are not supported for QR verification. Please upload PNG, JPG/JPEG, or PDF.' };
    }

    if (isPdf) {
        const { pdf } = await import('pdf-to-img');
        const document = await pdf(file.buffer, { scale: 3.0 });
        let pageIdx = 0;
        for await (const pageImg of document) {
            pageIdx++;
            const image = await Jimp.fromBuffer(pageImg);
            const code = decodeQrFromJimpImage(jsQR, image);
            if (code?.data) return { rawData: code.data };
            if (pageIdx >= 5) break;
        }
        return { rawData: null };
    }

    if (mime.startsWith('image/') || /\.(png|jpe?g|bmp|tiff?|gif)$/i.test(name)) {
        const image = await Jimp.fromBuffer(file.buffer);
        const code = decodeQrFromJimpImage(jsQR, image);
        return { rawData: code?.data || null };
    }

    return { unsupportedFormat: 'Unsupported file format. Please upload PNG, JPG/JPEG, or PDF.' };
}

function runLedgerMulterSingle(req, res, next) {
    upload.single('ledgerFile')(req, res, (err) => {
        if (!err) return next();
        const msg = err.code === 'LIMIT_FILE_SIZE'
            ? 'File size exceeds the 5MB limit.'
            : (err.message || 'Invalid upload file.');
        return res.status(400).json({ error: msg });
    });
}

// Generate Ledger QR Verification Data
router.get('/candidate/ledger-qr-data/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const { type } = req.query;
    
    if (type !== 'mid' && type !== 'end') {
        return res.status(400).json({ error: "Invalid type. Must be 'mid' or 'end'." });
    }
    
    try {
        const student = await findCandidateRecordByParam(id);
        
        if (!student) {
            return res.json({
                success: false,
                studentId: id,
                verificationStatus: 'not_found',
                message: "Candidate ledger verification data pending."
            });
        }
        
        const studentId = student.studentId;
        
        let gradesCount = 0;
        if (dbState.useMongo) {
            gradesCount = await ClassroomSubmissionModel.countDocuments({ studentId: studentId });
        } else {
            const db = getJSONData();
            gradesCount = (db.classroomSubmissions || []).filter(s => s.studentId && s.studentId.trim().toUpperCase() === studentId.trim().toUpperCase()).length;
        }
        
        const SECRET_KEY = process.env.SECRET_KEY || 'bics_portal_secure_secret_key_2026';
        const payloadText = studentId + '_' + type + '_' + gradesCount;
        const hash = crypto.createHmac('sha256', SECRET_KEY).update(payloadText).digest('hex').substring(0, 16);
        const qrPayload = {
            studentId,
            studentName: student.name,
            examType: type,
            gradesCount,
            signature: hash,
            verifiedAt: new Date().toISOString()
        };
        const qrDataUri = `data:image/png;base64,${qrImage.imageSync(JSON.stringify(qrPayload), { type: 'png', size: 6, margin: 2 }).toString('base64')}`;
        
        return res.json({
            success: true,
            ...qrPayload,
            qrDataUri
        });
    } catch (e) {
        console.error("Error in ledger-qr-data:", e);
        return res.json({
            success: false,
            studentId: id,
            verificationStatus: 'error',
            message: e.message
        });
    }
});

// Upload Signed Ledger
router.post('/candidate/upload-ledger/:id', requireAuth, requireOwnerOrAdmin('id'), runLedgerMulterSingle, async (req, res) => {
    const { id } = req.params;
    const { type } = req.body;
    
    try {
        const file = req.file;
        if (!file) return res.status(400).json({ error: "Ledger file is required." });
        if (type !== 'mid' && type !== 'end') return res.status(400).json({ error: "Invalid feedback/ledger type specified." });

        const student = await findCandidateRecordByParam(id);
        if (!student) return res.status(404).json({ error: "Candidate profile not found." });

        let qrValid = false;
        let qrScanError = "No security QR code detected. Please ensure you print the official ledger from the portal, scan/photograph it clearly without blur, and re-upload.";
        
        try {
            const scanResult = await extractQrPayloadFromUploadedLedger(file);
            if (scanResult.unsupportedFormat) {
                return res.status(400).json({ error: scanResult.unsupportedFormat });
            }
            if (scanResult.rawData) {
                try {
                    const qrData = JSON.parse(scanResult.rawData);
                    const qrStudentId = String(qrData.studentId || '').trim();
                    const candStudentId = String(student.studentId || '').trim();
                    const qrExamType = String(qrData.examType || qrData.type || '').trim().toLowerCase();
                    const qrSignature = String(qrData.signature || qrData.hash || '').trim();

                    const SECRET_KEY = process.env.SECRET_KEY || 'bics_portal_secure_secret_key_2026';
                    const payloadText = `${qrStudentId}_${qrExamType}_${qrData.gradesCount}`;
                    const expectedHash = crypto.createHmac('sha256', SECRET_KEY).update(payloadText).digest('hex').substring(0, 16);

                    if (
                        qrStudentId &&
                        candStudentId &&
                        qrStudentId.toUpperCase() === candStudentId.toUpperCase() &&
                        qrExamType === type &&
                        timingSafeCodeMatch(expectedHash, qrSignature)
                    ) {
                        qrValid = true;
                    } else {
                        qrScanError = "Tamper Detection Alert: Coursework Ledger QR signature mismatch. Please print the unmodified document.";
                    }
                } catch (parseErr) {
                    qrScanError = "Decryption Error: QR code does not contain a valid BICS security payload.";
                }
            }
        } catch (qrErr) {
            console.error("[QR_VALIDATION_SYSTEM_ERROR]:", qrErr);
            qrScanError = "Verification Error: Failed to process document. Error: " + qrErr.message;
        }
        
        if (!qrValid) {
            return res.status(400).json({ error: qrScanError });
        }

        let fileUrl = '';
        const useCloudinary = !!(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

        if (useCloudinary) {
            fileUrl = await uploadToCloudinary(file.buffer, `BICS_2026/ledgers_${type}`);
        } else {
            if (process.env.VERCEL || process.env.RENDER) {
                fileUrl = 'https://res.cloudinary.com/demo/image/upload/v1312461204/sample.jpg';
            } else {
                const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
                if (!fs.existsSync(uploadsDir)) {
                    fs.mkdirSync(uploadsDir, { recursive: true });
                }
                const targetId = student._id || student.id || id;
                const fileName = `ledger-${type}-${targetId}-${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`;
                const filePath = path.join(uploadsDir, fileName);
                fs.writeFileSync(filePath, file.buffer);
                const host = `${req.protocol}://${req.get('host')}`;
                fileUrl = `${host}/public/uploads/${fileName}`;
            }
        }

        if (dbState.useMongo) {
            const updateField = type === 'mid' ? { midSemLedgerUrl: fileUrl } : { endSemLedgerUrl: fileUrl };
            const updatedStudent = await CandidateModel.findByIdAndUpdate(student._id, updateField, { new: true });
            if (!updatedStudent) return res.status(404).json({ error: "Candidate not found." });
            await logSystemAction(updatedStudent.name || 'candidate', 'LEDGER_UPLOADED', `Uploaded signed ${type} semester ledger`, 'info');
            return res.json({ success: true, student: sanitizeCandidate(updatedStudent) });
        } else {
            if (type === 'mid') {
                student.midSemLedgerUrl = fileUrl;
            } else {
                student.endSemLedgerUrl = fileUrl;
            }
            await persistCandidateRecordJson(student);
            await logSystemAction(student.name || 'candidate', 'LEDGER_UPLOADED', `Uploaded signed ${type} semester ledger`, 'info');
            return res.json({ success: true, student: sanitizeCandidate(student) });
        }
    } catch (err) {
        console.error("Ledger upload failed:", err);
        return res.status(500).json({ error: "Ledger upload failed." });
    }
});

// Send Email Verification Code (Authenticated owner or admin)
router.post('/candidate/send-verification-code/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const rawPurpose = typeof req.body?.purpose === 'string' ? req.body.purpose.trim() : '';
    const isRegCollegeEmailOtp = rawPurpose === 'registration_college_email' || req.body?.type === 'registration';
    const purpose = isRegCollegeEmailOtp
        ? 'Course Registration College Email Verification'
        : (rawPurpose ? rawPurpose.slice(0, 64) : 'Identity Verification');
    const requestedEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    let lockKey = '';

    try {
        const student = await findCandidateRecordByParam(id);
        if (!student) return res.status(404).json({ error: "Candidate not found." });

        let studentEmail = '';
        if (isRegCollegeEmailOtp) {
            if (!EMAIL_FORMAT_REGEX.test(requestedEmail)) {
                return res.status(400).json({ error: "Please enter a valid email address before requesting an OTP." });
            }
            studentEmail = requestedEmail;
        } else {
            studentEmail = extractValidCandidateEmail(student);
            if (!studentEmail) {
                return res.status(400).json({ error: "No valid email registered for this candidate. Please contact support." });
            }
        }

        lockKey = String(student._id || student.id || id);
        if (inFlightOtpSends.has(lockKey)) {
            return res.status(429).json({
                error: "A verification code request is already in progress. Please wait a moment.",
                waitSec: 5
            });
        }
        inFlightOtpSends.add(lockKey);

        // 60-Second Cooldown Check
        const now = Date.now();
        const lastSent = student.lastVerificationCodeSentAt ? new Date(student.lastVerificationCodeSentAt).getTime() : 0;
        const elapsed = now - lastSent;
        const COOLDOWN_MS = 60 * 1000;
        if (elapsed < COOLDOWN_MS) {
            const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
            return res.status(429).json({
                error: `Please wait ${waitSec} seconds before requesting another verification code.`,
                waitSec
            });
        }

        // Snapshot previous OTP state for atomic rollback on email dispatch failure
        const prevState = {
            verificationCode: student.verificationCode || '',
            verificationCodeExpires: student.verificationCodeExpires || null,
            verificationAttempts: student.verificationAttempts || 0,
            lastVerificationCodeSentAt: student.lastVerificationCodeSentAt || null,
            pendingVerificationEmail: student.pendingVerificationEmail || '',
            registrationEmailVerified: Boolean(student.registrationEmailVerified),
            registrationVerifiedCollegeEmail: student.registrationVerifiedCollegeEmail || ''
        };

        // Cryptographically secure 6-digit code
        const code = crypto.randomInt(100000, 1000000).toString();
        const expires = new Date(now + 10 * 60 * 1000);

        student.verificationCode = code;
        student.verificationCodeExpires = expires;
        student.verificationAttempts = 0;
        student.lastVerificationCodeSentAt = new Date(now);
        if (isRegCollegeEmailOtp) {
            student.pendingVerificationEmail = studentEmail;
            student.registrationEmailVerified = false;
            student.registrationVerifiedCollegeEmail = '';
        }
        if (dbState.useMongo) {
            await student.save();
        } else {
            await persistCandidateRecordJson(student);
        }

        const mailRes = await sendVerificationCodeEmail({
            candidateId: lockKey,
            studentId: student.studentId || '',
            to: studentEmail,
            fullName: student.name || student.registrationData?.preferredName || 'Candidate',
            code,
            purpose,
            expiresMinutes: 10,
            requestedAt: new Date(now),
            expiresAt: expires,
            triggerSource: 'candidate_request'
        });

        if (!mailRes || !mailRes.success) {
            // Rollback OTP & 60s cooldown so candidate is never locked out when email fails
            student.verificationCode = prevState.verificationCode;
            student.verificationCodeExpires = prevState.verificationCodeExpires;
            student.verificationAttempts = prevState.verificationAttempts;
            student.lastVerificationCodeSentAt = prevState.lastVerificationCodeSentAt;
            student.pendingVerificationEmail = prevState.pendingVerificationEmail;
            student.registrationEmailVerified = prevState.registrationEmailVerified;
            student.registrationVerifiedCollegeEmail = prevState.registrationVerifiedCollegeEmail;
            if (dbState.useMongo) {
                await student.save();
            } else {
                await persistCandidateRecordJson(student);
            }
            return res.status(502).json({
                success: false,
                waitSec: 0,
                cooldownSec: 0,
                error: mailRes?.error || mailRes?.reason || "Failed to send verification code email. Please try again."
            });
        }

        return res.json({
            success: true,
            cooldownSec: 60,
            sentTo: studentEmail,
            message: `Verification code sent to ${studentEmail}.`
        });
    } catch (err) {
        console.error("Failed to send verification code:", err);
        return res.status(500).json({ error: "Failed to send verification code. Please try again." });
    } finally {
        if (lockKey) inFlightOtpSends.delete(lockKey);
    }
});

// Verify Code (Authenticated owner or admin)
router.post('/candidate/verify-code/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const { code, type, email } = req.body || {};

    if (typeof code !== 'string' || !code.trim()) {
        return res.status(400).json({ error: "Verification code is required." });
    }

    try {
        const student = await findCandidateRecordByParam(id);
        if (!student) return res.status(404).json({ error: "Candidate not found." });

        if (!student.verificationCode) {
            return res.status(400).json({ error: "No active verification code found. Please request a new code." });
        }

        if (student.verificationCodeExpires && new Date() > new Date(student.verificationCodeExpires)) {
            student.verificationCode = '';
            student.verificationCodeExpires = null;
            student.verificationAttempts = 0;
            student.pendingVerificationEmail = '';
            if (dbState.useMongo) {
                await student.save();
            } else {
                await persistCandidateRecordJson(student);
            }
            return res.status(400).json({ error: "Verification code has expired. Please request a new one." });
        }

        if (type === 'registration' && typeof email === 'string' && email.trim() && student.pendingVerificationEmail) {
            if (email.trim().toLowerCase() !== String(student.pendingVerificationEmail).trim().toLowerCase()) {
                return res.status(400).json({ error: "Entered college email changed after OTP dispatch. Please request a new verification code for this email." });
            }
        }

        student.verificationAttempts = (student.verificationAttempts || 0) + 1;

        if (!timingSafeCodeMatch(student.verificationCode, code)) {
            if (student.verificationAttempts >= 5) {
                student.verificationCode = '';
                student.verificationCodeExpires = null;
                student.verificationAttempts = 0;
                student.pendingVerificationEmail = '';
                if (dbState.useMongo) await student.save();
                else await persistCandidateRecordJson(student);
                return res.status(429).json({
                    error: "Maximum verification attempts (5) exceeded. Your code has been invalidated. Please request a new code."
                });
            }

            if (dbState.useMongo) await student.save();
            else await persistCandidateRecordJson(student);

            const remainingAttempts = 5 - student.verificationAttempts;
            return res.status(400).json({
                error: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
            });
        }

        const verifiedEmail = String(student.pendingVerificationEmail || email || '').trim().toLowerCase();
        student.verificationCode = '';
        student.verificationCodeExpires = null;
        student.verificationAttempts = 0;
        student.pendingVerificationEmail = '';
        if (type === 'mid') {
            student.midSemEmailVerified = true;
        } else if (type === 'end') {
            student.endSemEmailVerified = true;
        } else if (type === 'registration') {
            student.registrationEmailVerified = true;
            if (verifiedEmail) {
                student.registrationVerifiedCollegeEmail = verifiedEmail;
            }
            student.registrationEmailVerifiedAt = new Date();
        }
        if (dbState.useMongo) {
            await student.save();
        } else {
            await persistCandidateRecordJson(student);
        }

        await logSystemAction(student.name || 'candidate', 'EMAIL_VERIFIED', `Candidate verified email successfully for ${type || 'action'}${verifiedEmail ? ` (${verifiedEmail})` : ''}`, 'info');
        return res.json({
            success: true,
            message: "Verification successful.",
            verifiedEmail: student.registrationVerifiedCollegeEmail || verifiedEmail,
            student: sanitizeCandidate(student)
        });
    } catch (err) {
        console.error("Code verification failed:", err);
        return res.status(500).json({ error: "Verification failed. Please try again." });
    }
});

// Centralized PDF Hall Ticket Generator
router.get('/candidate/generate-hallticket/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const type = req.query?.type || req.body?.type;
    const t = req.query?.t || req.body?.t || Date.now();
    const hallTicketNumber = String(t);

    if (type !== 'mid' && type !== 'end') {
        return res.status(400).send("<h3>Error</h3><p>Invalid exam type specified. Must be 'mid' or 'end'.</p>");
    }

    try {
        let student;
        let systemConfig;

        if (dbState.useMongo) {
            student = await CandidateModel.findById(id);
            systemConfig = await ConfigModel.findOne();
        } else {
            const db = getJSONData();
            student = (db.candidates || []).find(c => c.id === id || c._id === id);
            systemConfig = db.config;
        }

        if (!student) {
            return res.status(404).send("<h3>Error</h3><p>Candidate profile not found.</p>");
        }

        if (!student.eligible) {
            return res.status(403).send("<h3>Error</h3><p>You are not eligible to take this examination.</p>");
        }

        const isMid = type === 'mid';
        const consentSigned = isMid ? student.midSemConsentSigned : student.endSemConsentSigned;
        const feedback = isMid ? student.midSemFeedback : student.endSemFeedback;
        const ledgerUrl = isMid ? student.midSemLedgerUrl : student.endSemLedgerUrl;
        const emailVerified = isMid ? student.midSemEmailVerified : student.endSemEmailVerified;

        if (!consentSigned) {
            return res.status(403).send("<h3>Error</h3><p>Malpractice Undertaking Consent has not been signed for this semester.</p>");
        }
        if (!feedback || (feedback.size !== undefined ? feedback.size === 0 : Object.keys(feedback).length === 0)) {
            return res.status(403).send("<h3>Error</h3><p>Course Feedback Survey has not been submitted for this semester.</p>");
        }
        if (!ledgerUrl) {
            return res.status(403).send("<h3>Error</h3><p>Signed Coursework Ledger has not been uploaded for this semester.</p>");
        }
        if (!emailVerified) {
            return res.status(403).send("<h3>Error</h3><p>Email verification is pending for this semester.</p>");
        }

        return await streamHallTicketPdf(res, {
            candidate: student,
            examType: type,
            ticketNumber: hallTicketNumber,
            systemConfig,
            inline: req.query?.inline === '1' || req.query?.inline === 'true'
        });

    } catch (err) {
        console.error("Failed to generate PDF Hall Ticket:", err);
        return res.status(500).send(`<h3>Technical Error</h3><p>Failed to generate PDF document: ${err.message}</p>`);
    }
});

// Submit Exit Form
router.post('/candidate/exit-form/:id', requireAuth, requireOwnerOrAdmin('id'), async (req, res) => {
    const { id } = req.params;
    const { answers } = req.body;

    if (dbState.useMongo) {
        try {
            const cand = await CandidateModel.findById(id);
            cand.exitAnswers = answers;
            cand.exitFormSubmitted = true;
            await cand.save();
            return res.json({ success: true });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const cand = (db.candidates || []).find(c => c.id === id);
        cand.exitAnswers = answers;
        cand.exitFormSubmitted = true;
        saveJSONData(db);
        return res.json({ success: true });
    }
});

// Verify Candidate Registration (Admin Only)
router.post('/admin/verify-registration/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { status, remarks } = req.body || {};

    if (!['Approved', 'Rejected', 'Pending'].includes(status)) {
        return res.status(400).json({ error: "Invalid verification status. Expected Approved, Rejected, or Pending." });
    }

    try {
        const cand = await findCandidateRecordByParam(id);
        if (!cand) return res.status(404).json({ error: "Candidate not found" });

        cand.registrationStatus = status;
        cand.registrationReview = {
            reviewedAt: new Date(),
            reviewedBy: req.user?.username || 'admin',
            remarks: String(remarks || '').trim()
        };
        if (status === 'Rejected') {
            cand.registrationSubmitted = false;
        }

        if (dbState.useMongo) {
            await cand.save();
        } else {
            await persistCandidateRecordJson(cand);
        }

        await logSystemAction(
            req.user?.username || 'admin',
            'REGISTRATION_REVIEW',
            `Marked registration for ${cand.name || cand.studentId || id} as ${status}${cand.registrationReview.remarks ? `: ${cand.registrationReview.remarks}` : ''}`,
            status === 'Rejected' ? 'warning' : 'info'
        );

        return res.json({
            success: true,
            registrationStatus: cand.registrationStatus,
            registrationSubmitted: cand.registrationSubmitted,
            registrationReview: cand.registrationReview
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
