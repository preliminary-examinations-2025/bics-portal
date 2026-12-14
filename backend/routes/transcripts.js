const express = require('express');
const router = express.Router();
const { dbState, getJSONData, saveJSONData } = require('../config/db');
const {
    CandidateModel,
    ConfigModel,
    TestSubmissionModel
} = require('../models');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { logSystemAction } = require('../utils/logger');
const {
    resolvePermanentStudentKey,
    listTranscriptsArchive,
    getTranscriptByKey,
    upsertTranscriptRecord,
    listSemesters,
    listReEseRegistrations,
    listRepeatAssignments,
    findOperationalCandidateForUser,
    generateTranscriptRequestRefId,
    listTranscriptRequests,
    getTranscriptRequestByRef,
    createTranscriptRequest,
    updateTranscriptRequest
} = require('../services/academicArchiveService');
const {
    extractValidCandidateEmail,
    isValidEmailAddress,
    sendTranscriptEmail
} = require('../services/gmailEmailService');
const { generateSemesterTranscriptPdfBuffer } = require('../services/pdf/transcriptPdf');

async function getTranscriptPortalConfig() {
    let conf = null;
    if (dbState.useMongo) {
        conf = await ConfigModel.findOne().lean();
    } else {
        conf = getJSONData()?.config || {};
    }
    return {
        transcriptsPortalActive: Boolean(conf?.transcriptsPortalActive),
        transcriptReleasedSemesters: Array.isArray(conf?.transcriptReleasedSemesters) ? conf.transcriptReleasedSemesters : [],
        transcriptIssueMode: conf?.transcriptIssueMode === 'official' ? 'official' : 'provisional',
        transcriptShowReExamBadge: conf?.transcriptShowReExamBadge !== false,
        activeSemesterCode: conf?.activeSemesterCode || 'SEM-1'
    };
}

async function updateTranscriptPortalConfig(fields) {
    if (dbState.useMongo) {
        let conf = await ConfigModel.findOne();
        if (!conf) conf = new ConfigModel({});
        Object.entries(fields).forEach(([k, v]) => {
            if (v !== undefined) {
                conf[k] = v;
                if (Array.isArray(v)) conf.markModified(k);
            }
        });
        await conf.save();
        return conf.toObject();
    }
    const db = getJSONData();
    db.config = { ...(db.config || {}), ...fields };
    saveJSONData(db);
    return db.config;
}

function sanitizeRequestForStudent(reqDoc) {
    return {
        requestRefId: reqDoc.requestRefId,
        semesterCode: reqDoc.semesterCode,
        academicTerm: reqDoc.academicTerm || reqDoc.semesterCode,
        purpose: reqDoc.purpose,
        purposeDetails: reqDoc.purposeDetails || '',
        recipientInstitution: reqDoc.recipientInstitution || '',
        remarks: reqDoc.remarks || '',
        recipientEmail: reqDoc.recipientEmail || '',
        status: reqDoc.status || 'pending',
        requestedAt: reqDoc.requestedAt || reqDoc.createdAt || null,
        reviewedAt: reqDoc.reviewedAt || null,
        dispatchedAt: reqDoc.dispatchedAt || null,
        reviewNote: reqDoc.reviewNote || '',
        transcriptRefId: reqDoc.transcriptRefId || '',
        transcriptRevisionAtDispatch: reqDoc.transcriptRevisionAtDispatch || null
    };
}

async function findOperationalCandidateForTranscript(transcript = {}, reqUser = null) {
    if (reqUser) {
        const direct = await findOperationalCandidateForUser(reqUser);
        if (direct) return direct;
    }
    const sid = String(transcript?.studentId || '').trim();
    const key = String(transcript?.permanentStudentKey || '').trim();
    const aliasCids = Array.isArray(transcript?.aliases?.operationalCandidateIds) ? transcript.aliases.operationalCandidateIds : [];

    if (dbState.useMongo) {
        const mongoose = require('mongoose');
        const ors = [];
        if (sid) ors.push({ studentId: sid });
        if (key && key !== sid) ors.push({ studentId: key });
        aliasCids.forEach(cid => {
            if (mongoose.Types.ObjectId.isValid(String(cid))) ors.push({ _id: cid });
        });
        if (ors.length > 0) {
            return await CandidateModel.findOne({ $or: ors }).lean();
        }
        return null;
    }

    const db = getJSONData();
    return (db.candidates || []).find(c =>
        (sid && String(c.studentId || '').trim() === sid) ||
        (key && String(c.studentId || '').trim().toUpperCase() === key.toUpperCase()) ||
        aliasCids.includes(String(c._id || c.id))
    ) || null;
}

// =========================================================================
// CANDIDATE TRANSCRIPTS APPLICATION ENDPOINTS (mounted at /api/transcripts)
// =========================================================================

router.get('/my', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getTranscriptPortalConfig();
        const cand = await findOperationalCandidateForUser(req.user);
        const permKey = cand ? await resolvePermanentStudentKey(cand) : String(req.user?.studentId || '').trim().toUpperCase();
        const [transcript, rawRequests] = await Promise.all([
            permKey ? getTranscriptByKey(permKey) : null,
            permKey ? listTranscriptRequests({ permanentStudentKey: permKey }) : []
        ]);

        const candEmail = cand ? extractValidCandidateEmail(cand) : null;
        const aliasEmail = Array.isArray(transcript?.aliases?.emails)
            ? transcript.aliases.emails.find(e => isValidEmailAddress(String(e || '').trim()))
            : null;
        const verifiedEmail = candEmail || (aliasEmail ? String(aliasEmail).trim() : '');

        const candidateInfo = {
            name: cand?.name || cand?.registrationData?.preferredName || transcript?.candidateName || req.user?.name || 'Candidate',
            studentId: cand?.studentId || transcript?.studentId || req.user?.studentId || '',
            rollNo: cand?.rollNo || transcript?.rollNo || cand?.studentId || transcript?.studentId || '',
            programme: transcript?.programme || cand?.program || 'BICS 2026 Regular',
            verifiedEmail
        };

        const requests = (rawRequests || []).map(sanitizeRequestForStudent);

        if (!portalCfg.transcriptsPortalActive) {
            return res.json({
                available: false,
                applicationOpen: false,
                deliveryMethod: 'email_only',
                state: 'not_released',
                message: 'Transcript applications are currently closed by the Department of Examination. When opened, you can submit an application here to receive your approved official transcript PDF via email.',
                verifiedEmail,
                candidateInfo,
                requests
            });
        }

        if (!transcript || !Array.isArray(transcript.semesters) || transcript.semesters.length === 0) {
            return res.json({
                available: false,
                applicationOpen: true,
                deliveryMethod: 'email_only',
                state: 'no_records',
                message: 'No declared semester transcript records found for your profile yet.',
                verifiedEmail,
                candidateInfo,
                requests
            });
        }

        if (transcript.transcriptWithheld) {
            return res.json({
                available: false,
                applicationOpen: true,
                deliveryMethod: 'email_only',
                state: 'withheld',
                withholdReason: transcript.transcriptWithholdReason || 'Transcript requests withheld pending administrative clearance.',
                verifiedEmail,
                candidateInfo,
                requests
            });
        }

        const allowedSemFilter = portalCfg.transcriptReleasedSemesters;
        const visibleSemesters = transcript.semesters.filter(s => {
            if (s.isWithheld) return false;
            if (allowedSemFilter.length > 0 && !allowedSemFilter.includes(s.semesterCode)) return false;
            return true;
        });

        if (visibleSemesters.length === 0) {
            return res.json({
                available: false,
                applicationOpen: true,
                deliveryMethod: 'email_only',
                state: 'semester_withheld_or_pending',
                message: 'No eligible semester transcripts are currently unlocked for application.',
                verifiedEmail,
                candidateInfo,
                requests
            });
        }

        const currentRev = Number(transcript.transcriptRevision || 1);
        const transcriptRefId = transcript.transcriptRefId || `TRN-2026-${transcript.studentId}`;

        // Strictly expose semester eligibility metadata (no self-service download or raw grade sheet)
        const eligibleSemesters = visibleSemesters
            .slice()
            .sort((a, b) => Number(a.semesterNumber || 1) - Number(b.semesterNumber || 1))
            .map(sem => {
                const semCode = String(sem.semesterCode || '').toUpperCase();
                const semReqs = requests.filter(r => String(r.semesterCode).toUpperCase() === semCode);
                const pendingReq = semReqs.find(r => r.status === 'pending') || null;
                const lastDispatched = semReqs.find(r => r.status === 'approved_dispatched') || null;
                return {
                    semesterCode: sem.semesterCode,
                    semesterNumber: Number(sem.semesterNumber || 1),
                    academicTerm: sem.academicTerm || sem.semesterCode,
                    declaredAt: sem.declaredAt || null,
                    latestRevision: currentRev,
                    transcriptRefId,
                    hasPendingRequest: Boolean(pendingReq),
                    pendingRequestRefId: pendingReq?.requestRefId || '',
                    lastDispatchedAt: lastDispatched?.dispatchedAt || null,
                    lastDispatchedRevision: lastDispatched?.transcriptRevisionAtDispatch || null,
                    canApply: !pendingReq && Boolean(verifiedEmail)
                };
            });

        return res.json({
            available: true,
            applicationOpen: true,
            deliveryMethod: 'email_only',
            state: 'eligible',
            issueMode: portalCfg.transcriptIssueMode,
            transcriptRefId,
            transcriptRevision: currentRev,
            verifiedEmail,
            candidateInfo,
            eligibleSemesters,
            requests
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/request', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getTranscriptPortalConfig();
        if (!portalCfg.transcriptsPortalActive) {
            return res.status(403).json({ error: 'Transcript applications are currently closed by the Administrator.' });
        }

        const cand = await findOperationalCandidateForUser(req.user);
        const permKey = cand ? await resolvePermanentStudentKey(cand) : String(req.user?.studentId || '').trim().toUpperCase();
        const transcript = permKey ? await getTranscriptByKey(permKey) : null;

        if (!transcript || !Array.isArray(transcript.semesters) || transcript.semesters.length === 0) {
            return res.status(404).json({ error: 'No declared semester transcript records found for your profile.' });
        }

        if (transcript.transcriptWithheld) {
            return res.status(403).json({ error: transcript.transcriptWithholdReason || 'Transcript applications are withheld pending administrative clearance.' });
        }

        const requestedSemCode = String(req.body?.semesterCode || '').trim().toUpperCase();
        if (!requestedSemCode) {
            return res.status(400).json({ error: 'Please select a declared semester to apply for.' });
        }

        const allowedSemFilter = portalCfg.transcriptReleasedSemesters;
        const targetSem = transcript.semesters.find(s =>
            String(s.semesterCode || '').toUpperCase() === requestedSemCode &&
            !s.isWithheld &&
            (allowedSemFilter.length === 0 || allowedSemFilter.includes(s.semesterCode))
        );
        if (!targetSem) {
            return res.status(404).json({ error: `Requested semester (${requestedSemCode}) is not eligible or not yet released for transcript application.` });
        }

        const declarationAccepted = Boolean(req.body?.declarationAccepted);
        if (!declarationAccepted) {
            return res.status(400).json({ error: 'Please accept the academic particulars confirmation checkbox before submitting.' });
        }

        const purpose = String(req.body?.purpose || '').trim();
        if (!purpose) {
            return res.status(400).json({ error: 'Please specify the purpose for your transcript application.' });
        }

        const candEmail = cand ? extractValidCandidateEmail(cand) : null;
        const aliasEmail = Array.isArray(transcript?.aliases?.emails)
            ? transcript.aliases.emails.find(e => isValidEmailAddress(String(e || '').trim()))
            : null;
        const verifiedEmail = candEmail || (aliasEmail ? String(aliasEmail).trim() : '');

        if (!verifiedEmail || !isValidEmailAddress(verifiedEmail)) {
            return res.status(400).json({
                error: 'No valid registered email address found on your candidate profile. Please raise a ticket with Administration to update your email before applying.'
            });
        }

        const existingForSem = await listTranscriptRequests({ permanentStudentKey: permKey, semesterCode: requestedSemCode });
        const existingPending = existingForSem.find(r => r.status === 'pending');
        if (existingPending) {
            return res.status(409).json({
                error: `A transcript application (${existingPending.requestRefId}) for ${requestedSemCode} is already pending Admin approval.`,
                request: sanitizeRequestForStudent(existingPending)
            });
        }

        const studentId = cand?.studentId || transcript.studentId;
        const requestRefId = generateTranscriptRequestRefId(studentId);
        const created = await createTranscriptRequest({
            requestRefId,
            permanentStudentKey: permKey,
            studentId,
            rollNo: cand?.rollNo || transcript.rollNo || studentId,
            candidateName: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
            recipientEmail: verifiedEmail,
            semesterCode: targetSem.semesterCode,
            academicTerm: targetSem.academicTerm || targetSem.semesterCode,
            purpose: purpose.slice(0, 120),
            purposeDetails: String(req.body?.purposeDetails || '').trim().slice(0, 300),
            recipientInstitution: String(req.body?.recipientInstitution || '').trim().slice(0, 160),
            remarks: String(req.body?.remarks || '').trim().slice(0, 400),
            declarationAccepted: true,
            status: 'pending',
            requestedAt: new Date(),
            transcriptRefId: transcript.transcriptRefId || targetSem.resultRefId || ''
        });

        await logSystemAction(
            studentId || req.user?.username || 'candidate',
            'TRANSCRIPT_REQUEST_SUBMITTED',
            `Submitted transcript application ${requestRefId} for ${targetSem.semesterCode} (${purpose}) -> ${verifiedEmail}`,
            'info'
        );

        return res.json({
            success: true,
            message: `Transcript application ${requestRefId} submitted. Once approved by Administration, your official PDF will be emailed to ${verifiedEmail}.`,
            request: sanitizeRequestForStudent(created)
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// Self-service download strictly disabled — email delivery upon Admin approval only
router.get('/my/pdf', requireAuth, async (_req, res) => {
    return res.status(403).json({
        error: 'Direct self-service transcript downloads are disabled. Please submit a Transcript Application; once approved by the Department of Examination, your signed PDF will be dispatched to your registered email.'
    });
});

// Public QR Verification Endpoint
router.get('/verify/:transcriptRefId', async (req, res) => {
    try {
        const ref = String(req.params.transcriptRefId || '').trim().toUpperCase();
        if (!ref) return res.status(400).json({ valid: false, error: 'transcriptRefId is required' });

        const reqSem = req.query.sem ? String(req.query.sem).trim().toUpperCase() : null;
        const reqRev = req.query.rev ? Number(req.query.rev) : null;

        const transcripts = await listTranscriptsArchive();
        const found = transcripts.find(t =>
            String(t.transcriptRefId || '').toUpperCase() === ref ||
            (t.semesters || []).some(s => String(s.resultRefId || '').toUpperCase() === ref)
        );

        if (!found) {
            return res.status(404).json({ valid: false, error: 'Transcript reference ID could not be verified in the persistent BICS archive.' });
        }

        const currentRev = Number(found.transcriptRevision || 1);
        const isLatestRevision = !reqRev || reqRev === currentRev;

        return res.json({
            valid: true,
            isLatestRevision,
            transcriptRefId: found.transcriptRefId || ref,
            currentRevision: currentRev,
            scannedRevision: reqRev || currentRev,
            verificationHash: found.transcriptVerificationHash || '',
            candidateName: found.candidateName,
            studentId: found.studentId,
            rollNo: found.rollNo || found.studentId,
            programme: found.programme || 'BICS 2026 Regular',
            cumulativeCgpa: Number(found.cumulativeCgpa || 0),
            totalCreditsEarned: Number(found.totalCreditsEarned || 0),
            requestedSemester: reqSem,
            semesters: (found.semesters || []).map(s => ({
                semesterCode: s.semesterCode,
                academicTerm: s.academicTerm,
                sgpa: Number(s.sgpa || 0),
                overallStatus: s.overallStatus,
                declaredAt: s.declaredAt
            }))
        });
    } catch (e) {
        return res.status(500).json({ valid: false, error: e.message });
    }
});

// =========================================================================
// ADMIN TRANSCRIPT VAULT, APPLICATION QUEUE & DISPATCH (mounted at /api/admin/transcripts)
// =========================================================================

router.get('/overview', requireAdmin, async (_req, res) => {
    try {
        const [portalCfg, semesters, transcripts, regs, repeats, rawRequests] = await Promise.all([
            getTranscriptPortalConfig(),
            listSemesters(),
            listTranscriptsArchive(),
            listReEseRegistrations(),
            listRepeatAssignments(),
            listTranscriptRequests()
        ]);

        const pendingReEseEvaluations = regs.reduce((acc, r) => {
            const open = (r.courses || []).filter(c => !['evaluated_pass', 'evaluated_fail', 'absent'].includes(c.registrationStatus)).length;
            return acc + open;
        }, 0);
        const pendingComponentReviewsInReEse = regs.reduce((acc, r) => {
            const p = (r.courses || []).filter(c => c.componentReviewStatus === 'pending_review').length;
            return acc + p;
        }, 0);

        let openObjections = 0;
        const openObjStudents = new Set();
        let candidates = [];
        if (dbState.useMongo) {
            const [subs, cands] = await Promise.all([
                TestSubmissionModel.find({ isDeleted: { $ne: true }, 'objections.status': 'pending' }).select('studentId objections').lean(),
                CandidateModel.find().select('_id studentId email personalEmail registrationData.personalEmail registrationData.collegeEmail registrationData.photoUrl').lean()
            ]);
            subs.forEach(s => {
                const pendingCount = (s.objections || []).filter(o => o.status === 'pending').length;
                if (pendingCount > 0) {
                    openObjections += pendingCount;
                    if (s.studentId) openObjStudents.add(String(s.studentId).trim().toUpperCase());
                }
            });
            candidates = cands;
        } else {
            const db = getJSONData();
            (db.testSubmissions || []).filter(s => !s.isDeleted).forEach(s => {
                const pendingCount = (s.objections || []).filter(o => o.status === 'pending').length;
                if (pendingCount > 0) {
                    openObjections += pendingCount;
                    if (s.studentId) openObjStudents.add(String(s.studentId).trim().toUpperCase());
                }
            });
            candidates = db.candidates || [];
        }

        const candByStudentId = new Map();
        candidates.forEach(c => {
            if (c.studentId) candByStudentId.set(String(c.studentId).trim().toUpperCase(), c);
        });

        const transcriptByKey = new Map();
        transcripts.forEach(t => {
            transcriptByKey.set(String(t.permanentStudentKey || '').toUpperCase(), t);
        });

        const pendingReEseKeys = new Set();
        regs.forEach(r => {
            const hasOpen = (r.courses || []).some(c => !['evaluated_pass', 'evaluated_fail', 'absent'].includes(c.registrationStatus));
            if (hasOpen && r.permanentStudentKey) pendingReEseKeys.add(String(r.permanentStudentKey).toUpperCase());
        });

        const pendingEligibleReEse = repeats.filter(r => r.obligationType === 'ELIGIBLE_REPEAT_ESE' && r.status === 'pending').length;

        const enrichedRequests = (rawRequests || []).map(r => {
            const key = String(r.permanentStudentKey || '').toUpperCase();
            const sid = String(r.studentId || '').toUpperCase();
            const tDoc = transcriptByKey.get(key);
            const candDoc = candByStudentId.get(sid);
            const liveEmail = candDoc ? extractValidCandidateEmail(candDoc) : null;
            const targetEmail = liveEmail || (isValidEmailAddress(r.recipientEmail) ? r.recipientEmail : '');
            const semObj = (tDoc?.semesters || []).find(s => String(s.semesterCode).toUpperCase() === String(r.semesterCode).toUpperCase());

            return {
                requestRefId: r.requestRefId,
                permanentStudentKey: key,
                studentId: r.studentId,
                rollNo: r.rollNo || r.studentId,
                candidateName: r.candidateName,
                recipientEmail: targetEmail,
                semesterCode: r.semesterCode,
                academicTerm: r.academicTerm || semObj?.academicTerm || r.semesterCode,
                purpose: r.purpose,
                purposeDetails: r.purposeDetails || '',
                recipientInstitution: r.recipientInstitution || '',
                remarks: r.remarks || '',
                status: r.status || 'pending',
                requestedAt: r.requestedAt || r.createdAt || null,
                reviewedBy: r.reviewedBy || '',
                reviewedAt: r.reviewedAt || null,
                reviewNote: r.reviewNote || '',
                dispatchedAt: r.dispatchedAt || null,
                emailLogId: r.emailLogId || '',
                transcriptRefId: r.transcriptRefId || tDoc?.transcriptRefId || '',
                transcriptRevisionAtDispatch: r.transcriptRevisionAtDispatch || null,
                currentRevision: Number(tDoc?.transcriptRevision || 1),
                sgpa: semObj ? Number(semObj.sgpa || 0) : null,
                overallStatus: semObj?.overallStatus || '',
                advisories: {
                    transcriptWithheld: Boolean(tDoc?.transcriptWithheld || semObj?.isWithheld),
                    withholdReason: tDoc?.transcriptWithholdReason || '',
                    hasPendingObjections: openObjStudents.has(sid) || openObjStudents.has(key),
                    hasPendingReEse: pendingReEseKeys.has(key),
                    missingEmail: !isValidEmailAddress(targetEmail)
                }
            };
        });

        return res.json({
            success: true,
            config: portalCfg,
            semesters,
            advisories: {
                openObjections,
                pendingReEseEvaluations,
                pendingComponentReviewsInReEse,
                pendingEligibleReEse
            },
            requests: enrichedRequests,
            pendingRequestsCount: enrichedRequests.filter(r => r.status === 'pending').length,
            transcripts: transcripts.map(t => {
                const candDoc = candByStudentId.get(String(t.studentId || '').toUpperCase());
                const liveEmail = candDoc ? extractValidCandidateEmail(candDoc) : (t.aliases?.emails?.[0] || '');
                return {
                    permanentStudentKey: t.permanentStudentKey,
                    transcriptRefId: t.transcriptRefId || `TRN-2026-${t.studentId}`,
                    transcriptRevision: Number(t.transcriptRevision || 1),
                    transcriptVerificationHash: t.transcriptVerificationHash || '',
                    studentId: t.studentId,
                    rollNo: t.rollNo || t.studentId,
                    candidateName: t.candidateName,
                    programme: t.programme || 'BICS 2026 Regular',
                    email: liveEmail || '',
                    cumulativeCgpa: Number(t.cumulativeCgpa || 0),
                    totalCreditsRegistered: Number(t.totalCreditsRegistered || 0),
                    totalCreditsEarned: Number(t.totalCreditsEarned || 0),
                    transcriptWithheld: Boolean(t.transcriptWithheld),
                    transcriptWithholdReason: t.transcriptWithholdReason || '',
                    semesters: (t.semesters || []).map(s => ({
                        semesterCode: s.semesterCode,
                        academicTerm: s.academicTerm,
                        sgpa: Number(s.sgpa || 0),
                        overallStatus: s.overallStatus,
                        isWithheld: Boolean(s.isWithheld),
                        coursesCount: (s.courses || []).length
                    })),
                    reExamRecords: t.reExamRecords || []
                };
            })
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/settings', requireAdmin, async (req, res) => {
    try {
        const {
            transcriptsPortalActive,
            transcriptReleasedSemesters,
            transcriptIssueMode,
            transcriptShowReExamBadge
        } = req.body;

        const updates = {};
        if (transcriptsPortalActive !== undefined) updates.transcriptsPortalActive = Boolean(transcriptsPortalActive);
        if (Array.isArray(transcriptReleasedSemesters)) {
            updates.transcriptReleasedSemesters = transcriptReleasedSemesters.map(s => String(s).trim().toUpperCase()).filter(Boolean);
        }
        if (transcriptIssueMode !== undefined && ['provisional', 'official'].includes(transcriptIssueMode)) {
            updates.transcriptIssueMode = transcriptIssueMode;
        }
        if (transcriptShowReExamBadge !== undefined) updates.transcriptShowReExamBadge = Boolean(transcriptShowReExamBadge);

        const saved = await updateTranscriptPortalConfig(updates);
        await logSystemAction(req.user?.username || 'admin', 'TRANSCRIPTS_PORTAL_SETTINGS', `Updated Transcript application settings: open=${saved.transcriptsPortalActive}, mode=${saved.transcriptIssueMode}`, 'info');
        return res.json({ success: true, config: saved });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/hold', requireAdmin, async (req, res) => {
    try {
        const { permanentStudentKey, studentId, transcriptWithheld, transcriptWithholdReason } = req.body;
        const targetKey = String(permanentStudentKey || studentId || '').trim().toUpperCase();
        if (!targetKey) return res.status(400).json({ error: 'permanentStudentKey or studentId is required' });

        const existing = await getTranscriptByKey(targetKey);
        if (!existing) return res.status(404).json({ error: 'Persistent transcript record not found' });

        const updated = await upsertTranscriptRecord({
            ...existing,
            transcriptWithheld: Boolean(transcriptWithheld),
            transcriptWithholdReason: Boolean(transcriptWithheld) ? (String(transcriptWithholdReason || 'Transcript withheld pending clearance.').trim()) : ''
        });

        await logSystemAction(req.user?.username || 'admin', 'TRANSCRIPT_HOLD_UPDATED', `${transcriptWithheld ? 'Withheld' : 'Released'} transcript for ${targetKey}`, 'info');
        return res.json({ success: true, transcript: updated });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

async function approveAndDispatchRequest(requestRefId, { reviewer = 'admin', reviewNote = '', forceResend = false, portalCfg = null } = {}) {
    const reqDoc = await getTranscriptRequestByRef(requestRefId);
    if (!reqDoc) {
        const err = new Error('Transcript application not found.');
        err.statusCode = 404;
        throw err;
    }

    if (reqDoc.status === 'approved_dispatched' && !forceResend) {
        return { skipped: true, request: reqDoc, message: 'Transcript already approved and emailed.' };
    }

    const transcript = await getTranscriptByKey(reqDoc.permanentStudentKey);
    if (!transcript) {
        const err = new Error('Persistent transcript record not found for candidate.');
        err.statusCode = 404;
        throw err;
    }

    if (transcript.transcriptWithheld) {
        const err = new Error(`Candidate transcript is currently withheld (${transcript.transcriptWithholdReason || 'Clearance hold'}). Release hold before approving.`);
        err.statusCode = 409;
        throw err;
    }

    const semCode = String(reqDoc.semesterCode || '').toUpperCase();
    const targetSem = (transcript.semesters || []).find(s => String(s.semesterCode || '').toUpperCase() === semCode);
    if (!targetSem || targetSem.isWithheld) {
        const err = new Error(`Requested semester (${semCode}) is unavailable or withheld.`);
        err.statusCode = 409;
        throw err;
    }

    const cfg = portalCfg || await getTranscriptPortalConfig();
    const cand = await findOperationalCandidateForTranscript(transcript);
    const liveEmail = cand ? extractValidCandidateEmail(cand) : null;
    const recipientEmail = liveEmail || (isValidEmailAddress(reqDoc.recipientEmail) ? reqDoc.recipientEmail : '');

    if (!recipientEmail || !isValidEmailAddress(recipientEmail)) {
        const err = new Error('Candidate email missing or invalid. Update candidate profile email before approving.');
        err.statusCode = 400;
        throw err;
    }

    const mergedTranscript = {
        ...transcript,
        candidateName: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
        photoUrl: cand?.registrationData?.photoUrl || transcript.photoUrl || ''
    };

    const emailRes = await sendTranscriptEmail({
        requestDoc: reqDoc,
        transcript: mergedTranscript,
        semester: targetSem,
        issueMode: cfg.transcriptIssueMode,
        showReExamBadge: cfg.transcriptShowReExamBadge,
        recipientEmail,
        triggerSource: 'admin_transcript_approval'
    });

    const now = new Date();
    if (!emailRes.success) {
        const failedDoc = await updateTranscriptRequest(reqDoc.requestRefId, {
            status: 'dispatch_failed',
            recipientEmail,
            reviewedBy: reviewer,
            reviewedAt: now,
            reviewNote: emailRes.error || emailRes.reason || 'Email delivery failed.',
            emailLogId: emailRes.logId || ''
        });
        const err = new Error(emailRes.error || emailRes.reason || 'Failed to email transcript PDF.');
        err.statusCode = 502;
        err.request = failedDoc;
        throw err;
    }

    const updatedDoc = await updateTranscriptRequest(reqDoc.requestRefId, {
        status: 'approved_dispatched',
        recipientEmail,
        reviewedBy: reviewer,
        reviewedAt: now,
        dispatchedAt: now,
        reviewNote: String(reviewNote || '').trim(),
        emailLogId: emailRes.logId || '',
        transcriptRefId: emailRes.transcriptRefId || mergedTranscript.transcriptRefId || '',
        transcriptRevisionAtDispatch: Number(emailRes.transcriptRevision || mergedTranscript.transcriptRevision || 1)
    });

    await logSystemAction(
        reviewer,
        'TRANSCRIPT_REQUEST_APPROVED_DISPATCHED',
        `Approved transcript application ${reqDoc.requestRefId} (${reqDoc.studentId}, ${semCode}) and emailed ${emailRes.attachmentName} to ${recipientEmail}`,
        'info'
    );

    return {
        skipped: false,
        request: updatedDoc,
        emailResult: emailRes
    };
}

router.post('/requests/:requestRefId/approve', requireAdmin, async (req, res) => {
    try {
        const out = await approveAndDispatchRequest(req.params.requestRefId, {
            reviewer: req.user?.username || 'admin',
            reviewNote: req.body?.reviewNote || '',
            forceResend: Boolean(req.body?.forceResend)
        });
        return res.json({
            success: true,
            skipped: out.skipped,
            message: out.skipped
                ? out.message
                : `Approved & emailed PDF transcript to ${out.request.recipientEmail} (${out.request.requestRefId}).`,
            request: out.request,
            emailResult: out.emailResult || null
        });
    } catch (e) {
        return res.status(e.statusCode || 500).json({ error: e.message, request: e.request || null });
    }
});

router.post('/requests/bulk-approve', requireAdmin, async (req, res) => {
    try {
        const portalCfg = await getTranscriptPortalConfig();
        const requestedIds = Array.isArray(req.body?.requestRefIds) ? req.body.requestRefIds.map(x => String(x).toUpperCase()) : null;
        const allReqs = await listTranscriptRequests();
        const targets = allReqs.filter(r =>
            r.status === 'pending' &&
            (!requestedIds || requestedIds.includes(String(r.requestRefId).toUpperCase()))
        );

        let approvedDispatched = 0;
        let failed = 0;
        const errors = [];

        for (const t of targets) {
            try {
                const out = await approveAndDispatchRequest(t.requestRefId, {
                    reviewer: req.user?.username || 'admin',
                    reviewNote: req.body?.reviewNote || 'Bulk approved & dispatched',
                    portalCfg
                });
                if (!out.skipped) approvedDispatched++;
            } catch (err) {
                failed++;
                errors.push({ requestRefId: t.requestRefId, studentId: t.studentId, error: err.message });
            }
        }

        return res.json({
            success: true,
            totalProcessed: targets.length,
            approvedDispatched,
            failed,
            errors
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/requests/:requestRefId/reject', requireAdmin, async (req, res) => {
    try {
        const ref = String(req.params.requestRefId || '').trim().toUpperCase();
        const existing = await getTranscriptRequestByRef(ref);
        if (!existing) return res.status(404).json({ error: 'Transcript application not found.' });

        const note = String(req.body?.reviewNote || 'Transcript application declined by the Examination Office.').trim();
        const updated = await updateTranscriptRequest(ref, {
            status: 'rejected',
            reviewedBy: req.user?.username || 'admin',
            reviewedAt: new Date(),
            reviewNote: note
        });

        await logSystemAction(
            req.user?.username || 'admin',
            'TRANSCRIPT_REQUEST_REJECTED',
            `Rejected transcript application ${ref} (${existing.studentId}, ${existing.semesterCode}): ${note}`,
            'warning'
        );

        return res.json({
            success: true,
            message: `Rejected transcript application ${ref}. Status is now visible on the candidate portal.`,
            request: updated
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/send-direct', requireAdmin, async (req, res) => {
    try {
        const key = String(req.body?.permanentStudentKey || req.body?.studentId || '').trim().toUpperCase();
        const semCode = String(req.body?.semesterCode || '').trim().toUpperCase();
        if (!key || !semCode) {
            return res.status(400).json({ error: 'permanentStudentKey and semesterCode are required' });
        }

        const transcript = await getTranscriptByKey(key);
        if (!transcript) return res.status(404).json({ error: 'Transcript record not found' });
        if (transcript.transcriptWithheld) {
            return res.status(409).json({ error: `Transcript is currently held (${transcript.transcriptWithholdReason || 'Clearance hold'}). Release hold first.` });
        }

        const targetSem = (transcript.semesters || []).find(s => String(s.semesterCode).toUpperCase() === semCode);
        if (!targetSem) return res.status(404).json({ error: 'Requested semester record not found' });

        const cand = await findOperationalCandidateForTranscript(transcript);
        const liveEmail = cand ? extractValidCandidateEmail(cand) : null;
        const recipientEmail = liveEmail || (transcript.aliases?.emails?.find(e => isValidEmailAddress(e)) || '');
        if (!recipientEmail || !isValidEmailAddress(recipientEmail)) {
            return res.status(400).json({ error: 'Candidate email missing or invalid.' });
        }

        const requestRefId = generateTranscriptRequestRefId(transcript.studentId || key);
        const portalCfg = await getTranscriptPortalConfig();
        const created = await createTranscriptRequest({
            requestRefId,
            permanentStudentKey: key,
            studentId: transcript.studentId,
            rollNo: cand?.rollNo || transcript.rollNo || transcript.studentId,
            candidateName: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
            recipientEmail,
            semesterCode: targetSem.semesterCode,
            academicTerm: targetSem.academicTerm || targetSem.semesterCode,
            purpose: 'Administrative Official Dispatch',
            remarks: String(req.body?.remarks || 'Dispatched directly by Controller of Examinations').trim(),
            declarationAccepted: true,
            status: 'pending',
            requestedAt: new Date(),
            transcriptRefId: transcript.transcriptRefId || ''
        });

        const out = await approveAndDispatchRequest(created.requestRefId, {
            reviewer: req.user?.username || 'admin',
            reviewNote: 'Admin direct dispatch',
            portalCfg
        });

        return res.json({
            success: true,
            message: `Emailed official ${semCode} transcript PDF directly to ${recipientEmail}.`,
            request: out.request
        });
    } catch (e) {
        return res.status(e.statusCode || 500).json({ error: e.message });
    }
});

router.get('/:permanentStudentKey/pdf', requireAdmin, async (req, res) => {
    try {
        const key = String(req.params.permanentStudentKey || '').trim().toUpperCase();
        const transcript = await getTranscriptByKey(key);
        if (!transcript) return res.status(404).json({ error: 'Transcript record not found' });

        const cand = await findOperationalCandidateForTranscript(transcript);
        const portalCfg = await getTranscriptPortalConfig();
        const semCode = req.query.semesterCode ? String(req.query.semesterCode).trim().toUpperCase() : null;
        const sems = transcript.semesters || [];
        const targetSem = semCode
            ? sems.find(s => String(s.semesterCode).toUpperCase() === semCode)
            : sems[sems.length - 1];
        if (!targetSem) return res.status(404).json({ error: 'Semester record not found in transcript' });

        const pdfBuffer = await generateSemesterTranscriptPdfBuffer({
            transcript: {
                ...transcript,
                candidateName: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
                photoUrl: cand?.registrationData?.photoUrl || transcript.photoUrl || ''
            },
            semester: targetSem,
            issueMode: portalCfg.transcriptIssueMode,
            showReExamBadge: portalCfg.transcriptShowReExamBadge,
            requestRefId: req.query.requestRefId ? String(req.query.requestRefId).trim().toUpperCase() : ''
        });

        const disposition = req.query.inline === 'true' ? 'inline' : 'attachment';
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `${disposition}; filename="BICS_Transcript_${transcript.studentId}_${targetSem.semesterCode}.pdf"`);
        return res.send(pdfBuffer);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
