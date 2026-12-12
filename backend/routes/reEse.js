const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const {
    dbState,
    getJSONData,
    saveJSONData,
    getArchiveJSONData,
    saveArchiveJSONData
} = require('../config/db');
const {
    CandidateModel,
    ConfigModel,
    AcademicMarksLedgerModel,
    ArchiveResultBatchModel,
    ArchiveCourseRepeatAssignmentModel
} = require('../models');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { logSystemAction } = require('../utils/logger');
const {
    calculateReEseCourseOutcome,
    calculateSemesterAndCumulativeGpa
} = require('../utils/scoreCalculator');
const {
    useArchiveMongoDb,
    ensureCatalogSeeded,
    getActiveSemesterCode,
    listCourses,
    listSemesters,
    resolvePermanentStudentKey,
    listTranscriptsArchive,
    getTranscriptByKey,
    upsertTranscriptRecord,
    listRepeatAssignments,
    listReEseRegistrations,
    upsertReEseRegistration,
    updateRepeatAssignmentRecord
} = require('../services/academicArchiveService');
const { generateReEseAdmitCardPdfBuffer } = require('../services/pdf/reEseAdmitCardPdf');

async function getReEsePortalConfig() {
    let conf = null;
    if (dbState.useMongo) {
        conf = await ConfigModel.findOne().lean();
    } else {
        conf = getJSONData()?.config || {};
    }
    return {
        reEsePortalActive: Boolean(conf?.reEsePortalActive),
        reEseRegistrationOpen: Boolean(conf?.reEseRegistrationOpen),
        reEseRegistrationDeadline: conf?.reEseRegistrationDeadline || null,
        reEseScheduleNote: conf?.reEseScheduleNote || '',
        reEseSchedule: Array.isArray(conf?.reEseSchedule) ? conf.reEseSchedule : [],
        activeSemesterCode: conf?.activeSemesterCode || 'SEM-1'
    };
}

async function updateReEsePortalConfig(fields) {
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

async function getBatchDoc(batchKey) {
    const key = String(batchKey || '').trim().toUpperCase();
    if (!key) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveResultBatchModel.findOne({ batchKey: key }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.resultBatches || []).find(b => String(b.batchKey).toUpperCase() === key) || null;
}

async function saveBatchDoc(doc) {
    const key = String(doc.batchKey || doc.semesterCode || '').trim().toUpperCase();
    if (!key) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveResultBatchModel.findOneAndUpdate(
            { batchKey: key },
            { $set: { ...doc, batchKey: key } },
            { upsert: true, new: true }
        ).lean();
    }
    const arch = getArchiveJSONData();
    arch.resultBatches = arch.resultBatches || [];
    const idx = arch.resultBatches.findIndex(b => String(b.batchKey).toUpperCase() === key);
    const saved = { ...doc, batchKey: key, updatedAt: new Date().toISOString() };
    if (idx !== -1) arch.resultBatches[idx] = saved;
    else arch.resultBatches.push(saved);
    saveArchiveJSONData(arch);
    return saved;
}

async function findCandidateFromReq(req) {
    if (req.user?.role !== 'candidate') return null;
    if (dbState.useMongo) {
        return (await CandidateModel.findById(req.user.id).lean()) ||
            (await CandidateModel.findOne({ studentId: req.user.studentId }).lean());
    }
    const db = getJSONData();
    return (db.candidates || []).find(c =>
        String(c._id || c.id) === String(req.user.id) ||
        String(c.studentId) === String(req.user.studentId)
    ) || null;
}

function generateRegistrationRefId(semCode = 'SEM-1') {
    const clean = String(semCode || 'SEM1').replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `REESE-${clean}-${rand}`;
}

/**
 * Resolves a student's eligible Re-ESE courses & Repeat-Required courses from declared archive transcript
 * (only declared & non-withheld semesters are surfaced).
 */
async function resolveStudentBacklogProfile(cand, requestedSem = null) {
    const permKey = cand ? await resolvePermanentStudentKey(cand) : null;
    if (!permKey) return null;

    const [transcript, repeatObligations, allCourses] = await Promise.all([
        getTranscriptByKey(permKey),
        listRepeatAssignments({ permanentStudentKey: permKey }),
        listCourses({ semesterCode: 'ALL', includeInactive: true })
    ]);

    const courseMap = new Map(allCourses.map(c => [`${String(c.courseCode).toUpperCase()}|${String(c.semesterCode).toUpperCase()}`, c]));
    const courseByCode = new Map(allCourses.map(c => [String(c.courseCode).toUpperCase(), c]));

    const semesters = Array.isArray(transcript?.semesters) ? transcript.semesters : [];
    const targetSem = requestedSem ? String(requestedSem).trim().toUpperCase() : null;

    // Gather declared non-withheld semesters matching targetSem (or latest with failures / all declared)
    const eligibleReEseCourses = [];
    const repeatRequiredCourses = [];
    const clearedBacklogs = [];

    const visibleSems = semesters.filter(s => !s.isWithheld && (!targetSem || String(s.semesterCode).toUpperCase() === targetSem));

    for (const sem of visibleSems) {
        for (const c of (sem.courses || [])) {
            const cCode = String(c.courseCode || '').toUpperCase();
            const semCode = String(sem.semesterCode || 'SEM-1').toUpperCase();
            const cDef = courseMap.get(`${cCode}|${semCode}`) || courseByCode.get(cCode) || {};

            if (c.status === 'PASS' && c.isRepeatAttempt) {
                clearedBacklogs.push({
                    courseCode: c.courseCode,
                    courseName: c.courseName,
                    credits: Number(c.credits ?? cDef.credits ?? 4),
                    originSemesterCode: sem.semesterCode,
                    academicTerm: sem.academicTerm || sem.semesterCode,
                    finalScore: Number(c.finalScore || 0),
                    grade: c.grade
                });
                continue;
            }

            if (c.status === 'FAIL' || c.grade === 'FF') {
                // Check if Repeat Assignment table overrides obligation (e.g., already failed Re-ESE -> converted to REPEAT_COURSE)
                const oblig = repeatObligations.find(r =>
                    String(r.courseCode).toUpperCase() === cCode &&
                    String(r.originSemesterCode).toUpperCase() === semCode
                );
                const effectiveType = oblig?.obligationType || c.failResolutionType || 'REPEAT_COURSE';

                if (effectiveType === 'ELIGIBLE_REPEAT_ESE' && c.courseType === 'theory') {
                    eligibleReEseCourses.push({
                        courseCode: c.courseCode,
                        courseName: c.courseName,
                        courseType: c.courseType,
                        credits: Number(c.credits ?? cDef.credits ?? 4),
                        taMaxWeight: Number(cDef.taMaxWeight ?? 20),
                        mstMaxWeight: Number(cDef.mstMaxWeight ?? 30),
                        eseMaxWeight: Number(cDef.eseMaxWeight ?? 50),
                        passingScore: Number(cDef.passingScore ?? 60),
                        componentMinPercent: Number(cDef.componentMinPercent ?? 40),
                        originSemesterCode: sem.semesterCode,
                        academicTerm: sem.academicTerm || sem.semesterCode,
                        currentGrade: c.grade,
                        // Internal fields stripped before student JSON response; kept here for server-side registration snapshot
                        _frozenTa: Number(c.internalTa || 0),
                        _frozenMst: Number(c.internalMst || 0),
                        _originalEse: Number(c.internalEse || 0),
                        _originalFinalScore: Number(c.finalScore || 0)
                    });
                } else {
                    repeatRequiredCourses.push({
                        courseCode: c.courseCode,
                        courseName: c.courseName,
                        courseType: c.courseType,
                        credits: Number(c.credits ?? cDef.credits ?? (c.courseType === 'lab' ? 2 : 4)),
                        originSemesterCode: sem.semesterCode,
                        academicTerm: sem.academicTerm || sem.semesterCode,
                        targetSemesterCode: oblig?.targetSemesterCode || '',
                        assignmentStatus: oblig?.status || 'pending',
                        currentGrade: c.grade
                    });
                }
            }
        }
    }

    return {
        permKey,
        transcript,
        eligibleReEseCourses,
        repeatRequiredCourses,
        clearedBacklogs
    };
}

// =========================================================================
// CANDIDATE BACKLOGS & RE-ESE ENDPOINTS (mounted at /api/re-ese)
// =========================================================================

router.get('/eligibility', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getReEsePortalConfig();
        const cand = await findCandidateFromReq(req);
        if (!cand) {
            return res.status(404).json({ error: 'Candidate profile not found' });
        }

        const profile = await resolveStudentBacklogProfile(cand, req.query.semesterCode);
        const existingRegs = await listReEseRegistrations({ permanentStudentKey: profile.permKey });
        const targetOriginSem = String(
            req.query.semesterCode ||
            profile.eligibleReEseCourses[0]?.originSemesterCode ||
            portalCfg.activeSemesterCode ||
            'SEM-1'
        ).trim().toUpperCase();

        const registration = existingRegs.find(r => String(r.originSemesterCode).toUpperCase() === targetOriginSem) || existingRegs[0] || null;
        const nowMs = Date.now();
        const deadlineMs = portalCfg.reEseRegistrationDeadline ? new Date(portalCfg.reEseRegistrationDeadline).getTime() : null;
        const isWithinDeadline = !deadlineMs || nowMs <= deadlineMs;

        // Strictly strip internal component scores from student eligibility payload
        const studentSafeEligible = profile.eligibleReEseCourses.map(({
            _frozenTa,
            _frozenMst,
            _originalEse,
            _originalFinalScore,
            taMaxWeight,
            mstMaxWeight,
            eseMaxWeight,
            passingScore,
            componentMinPercent,
            ...safeFields
        }) => safeFields);

        const safeRegistration = registration ? {
            registrationRefId: registration.registrationRefId,
            originSemesterCode: registration.originSemesterCode,
            academicTerm: registration.academicTerm,
            submittedAt: registration.submittedAt,
            finalizedAt: registration.finalizedAt || null,
            courses: (registration.courses || []).map(c => ({
                courseCode: c.courseCode,
                courseName: c.courseName,
                credits: c.credits,
                registrationStatus: c.registrationStatus,
                revisedFinalScore: registration.finalizedAt ? c.revisedFinalScore : null,
                revisedGrade: registration.finalizedAt ? c.revisedGrade : null
            }))
        } : null;

        return res.json({
            success: true,
            serverNow: nowMs,
            reEsePortalActive: portalCfg.reEsePortalActive,
            reEseRegistrationOpen: portalCfg.reEseRegistrationOpen && isWithinDeadline,
            reEseRegistrationDeadline: portalCfg.reEseRegistrationDeadline,
            reEseScheduleNote: portalCfg.reEseScheduleNote,
            reEseSchedule: portalCfg.reEseSchedule,
            originSemesterCode: targetOriginSem,
            candidateInfo: {
                name: cand.name || cand.registrationData?.preferredName || 'Candidate',
                studentId: cand.studentId,
                rollNo: cand.rollNo || cand.studentId
            },
            eligibleReEseCourses: portalCfg.reEsePortalActive ? studentSafeEligible : [],
            repeatRequiredCourses: portalCfg.reEsePortalActive ? profile.repeatRequiredCourses : [],
            clearedBacklogs: portalCfg.reEsePortalActive ? profile.clearedBacklogs : [],
            registration: safeRegistration
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/register', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getReEsePortalConfig();
        if (!portalCfg.reEsePortalActive || !portalCfg.reEseRegistrationOpen) {
            return res.status(403).json({ error: 'Supplementary Re-ESE registration is currently closed by the Examination Cell.' });
        }
        if (portalCfg.reEseRegistrationDeadline && Date.now() > new Date(portalCfg.reEseRegistrationDeadline).getTime()) {
            return res.status(403).json({ error: 'The Re-ESE registration deadline has expired.' });
        }

        const { candidateDeclarationAccepted, originSemesterCode, courseCodes } = req.body;
        if (candidateDeclarationAccepted !== true) {
            return res.status(400).json({ error: 'You must accept the academic consent declaration to submit Re-ESE registration.' });
        }

        const cand = await findCandidateFromReq(req);
        if (!cand) return res.status(404).json({ error: 'Candidate profile not found' });

        const profile = await resolveStudentBacklogProfile(cand, originSemesterCode);
        if (!profile.eligibleReEseCourses || profile.eligibleReEseCourses.length === 0) {
            return res.status(400).json({ error: 'You have no courses eligible for Supplementary Re-ESE.' });
        }

        const targetSem = String(originSemesterCode || profile.eligibleReEseCourses[0].originSemesterCode).trim().toUpperCase();
        const eligibleForSem = profile.eligibleReEseCourses.filter(c => String(c.originSemesterCode).toUpperCase() === targetSem);
        if (eligibleForSem.length === 0) {
            return res.status(400).json({ error: `No eligible Re-ESE courses found for ${targetSem}.` });
        }

        // Security & policy validation: if courseCodes is provided, reject ineligible courses (403) and enforce all-at-once registration (400)
        if (Array.isArray(courseCodes)) {
            const eligibleSet = new Set(eligibleForSem.map(c => c.courseCode.toUpperCase()));
            const requestedSet = new Set(courseCodes.map(c => String(c).trim().toUpperCase()).filter(Boolean));
            for (const reqCode of requestedSet) {
                if (!eligibleSet.has(reqCode)) {
                    return res.status(403).json({ error: `Course ${reqCode} is NOT eligible for Supplementary Re-ESE.` });
                }
            }
            if (requestedSet.size !== eligibleSet.size) {
                return res.status(400).json({ error: 'All eligible Re-ESE courses must be registered together at once.' });
            }
        }

        const existing = await listReEseRegistrations({ permanentStudentKey: profile.permKey, originSemesterCode: targetSem });
        if (existing.length > 0) {
            return res.status(409).json({
                error: `Re-ESE registration ${existing[0].registrationRefId} is already submitted for ${targetSem}.`,
                registration: existing[0]
            });
        }

        const regRefId = generateRegistrationRefId(targetSem);
        const regDoc = await upsertReEseRegistration({
            registrationRefId: regRefId,
            permanentStudentKey: profile.permKey,
            studentId: cand.studentId,
            rollNo: cand.rollNo || cand.studentId,
            candidateName: cand.name || cand.registrationData?.preferredName || 'Candidate',
            originSemesterCode: targetSem,
            academicTerm: eligibleForSem[0].academicTerm || targetSem,
            candidateDeclarationAccepted: true,
            registeredAllEligibleAtOnce: true,
            submittedAt: new Date(),
            courses: eligibleForSem.map(c => ({
                courseCode: c.courseCode,
                courseName: c.courseName,
                courseType: c.courseType,
                credits: c.credits,
                taMaxWeight: c.taMaxWeight,
                mstMaxWeight: c.mstMaxWeight,
                eseMaxWeight: c.eseMaxWeight,
                passingScore: c.passingScore,
                componentMinPercent: c.componentMinPercent,
                frozenTa: c._frozenTa,
                frozenMst: c._frozenMst,
                originalEse: c._originalEse,
                originalFinalScore: c._originalFinalScore,
                originalGrade: c.currentGrade,
                registrationStatus: 'registered',
                componentReviewStatus: 'not_required'
            }))
        });

        for (const c of eligibleForSem) {
            await updateRepeatAssignmentRecord(
                { permanentStudentKey: profile.permKey, courseCode: c.courseCode, originSemesterCode: targetSem },
                { status: 'enrolled', targetSemesterCode: `${targetSem}-RE-ESE`, notes: `Registered via ${regRefId}` }
            );
        }

        await logSystemAction(cand.studentId || cand.username, 'RE_ESE_REGISTERED', `Candidate registered for all ${eligibleForSem.length} eligible Re-ESE course(s) in ${targetSem} (${regRefId})`, 'info');
        return res.json({ success: true, registration: regDoc });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/admit-card/pdf', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getReEsePortalConfig();
        const cand = await findCandidateFromReq(req);
        if (!cand) return res.status(404).json({ error: 'Candidate not found' });

        const permKey = await resolvePermanentStudentKey(cand);
        const regs = await listReEseRegistrations({ permanentStudentKey: permKey });
        const reqSem = req.query.semesterCode ? String(req.query.semesterCode).trim().toUpperCase() : null;
        const reg = reqSem ? regs.find(r => String(r.originSemesterCode).toUpperCase() === reqSem) : regs[0];

        if (!reg) {
            return res.status(404).json({ error: 'No Supplementary Re-ESE registration found to generate admit card.' });
        }

        const pdfBuffer = await generateReEseAdmitCardPdfBuffer({
            registration: reg,
            candidate: cand,
            schedule: portalCfg.reEseSchedule,
            scheduleNote: portalCfg.reEseScheduleNote
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="BICS_ReESE_Admit_${reg.studentId}_${reg.originSemesterCode}.pdf"`);
        return res.send(pdfBuffer);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// ADMIN RE-ESE, MARKS UPDATE & BACKLOG CARRY-FORWARD (mounted at /api/admin/re-ese)
// =========================================================================

router.get('/overview', requireAdmin, async (req, res) => {
    try {
        await ensureCatalogSeeded();
        const portalCfg = await getReEsePortalConfig();
        const semesterCode = String(req.query.semesterCode || portalCfg.activeSemesterCode || 'SEM-1').trim().toUpperCase();

        const [semesters, courses, obligations, registrations, transcripts] = await Promise.all([
            listSemesters(),
            listCourses({ semesterCode }),
            listRepeatAssignments({ originSemesterCode: semesterCode }),
            listReEseRegistrations({ originSemesterCode: semesterCode }),
            listTranscriptsArchive()
        ]);

        const transcriptByKey = new Map(transcripts.map(t => [String(t.permanentStudentKey).toUpperCase(), t]));
        const courseDefMap = new Map(courses.map(c => [String(c.courseCode).toUpperCase(), c]));
        const regByKey = new Map(registrations.map(r => [String(r.permanentStudentKey).toUpperCase(), r]));

        const eligibleObligations = obligations.filter(o => o.obligationType === 'ELIGIBLE_REPEAT_ESE').map(o => {
            const tr = transcriptByKey.get(String(o.permanentStudentKey).toUpperCase());
            const sem = (tr?.semesters || []).find(s => String(s.semesterCode).toUpperCase() === semesterCode);
            const cRow = (sem?.courses || []).find(c => String(c.courseCode).toUpperCase() === String(o.courseCode).toUpperCase());
            const cDef = courseDefMap.get(String(o.courseCode).toUpperCase()) || {};
            const frozenTa = Number(cRow?.internalTa || 0);
            const frozenMst = Number(cRow?.internalMst || 0);
            const sim = calculateReEseCourseOutcome(frozenTa, frozenMst, 0, cDef);

            return {
                ...o,
                isRegistered: regByKey.has(String(o.permanentStudentKey).toUpperCase()),
                registrationRefId: regByKey.get(String(o.permanentStudentKey).toUpperCase())?.registrationRefId || '',
                frozenTa,
                frozenMst,
                originalEse: Number(cRow?.internalEse || 0),
                originalFinalScore: Number(cRow?.finalScore || 0),
                minRawEseNeeded: sim.minRawEseNeeded
            };
        });

        const repeatObligations = obligations.filter(o => o.obligationType !== 'ELIGIBLE_REPEAT_ESE');

        return res.json({
            success: true,
            semesterCode,
            semesters,
            config: portalCfg,
            eligibleObligations,
            repeatObligations,
            registrations
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/settings', requireAdmin, async (req, res) => {
    try {
        const {
            reEsePortalActive,
            reEseRegistrationOpen,
            reEseRegistrationDeadline,
            reEseScheduleNote,
            reEseSchedule
        } = req.body;

        const updates = {};
        if (reEsePortalActive !== undefined) updates.reEsePortalActive = Boolean(reEsePortalActive);
        if (reEseRegistrationOpen !== undefined) updates.reEseRegistrationOpen = Boolean(reEseRegistrationOpen);
        if (reEseRegistrationDeadline !== undefined) {
            updates.reEseRegistrationDeadline = reEseRegistrationDeadline ? new Date(reEseRegistrationDeadline) : null;
        }
        if (reEseScheduleNote !== undefined) updates.reEseScheduleNote = String(reEseScheduleNote || '');
        if (Array.isArray(reEseSchedule)) updates.reEseSchedule = reEseSchedule;

        const saved = await updateReEsePortalConfig(updates);
        await logSystemAction(req.user?.username || 'admin', 'RE_ESE_SETTINGS_UPDATED', `Updated Re-ESE settings (active=${saved.reEsePortalActive}, open=${saved.reEseRegistrationOpen})`, 'info');
        return res.json({ success: true, config: saved });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/admin-register', requireAdmin, async (req, res) => {
    try {
        const { permanentStudentKey, studentId, originSemesterCode } = req.body;
        const targetKey = String(permanentStudentKey || studentId || '').trim().toUpperCase();
        const semCode = String(originSemesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        if (!targetKey) return res.status(400).json({ error: 'permanentStudentKey or studentId is required' });

        const tr = await getTranscriptByKey(targetKey);
        if (!tr) return res.status(404).json({ error: 'Transcript record not found in archive' });

        const existing = await listReEseRegistrations({ permanentStudentKey: targetKey, originSemesterCode: semCode });
        if (existing.length > 0) return res.json({ success: true, registration: existing[0], alreadyExists: true });

        const semObj = (tr.semesters || []).find(s => String(s.semesterCode).toUpperCase() === semCode);
        if (!semObj) return res.status(404).json({ error: `Semester ${semCode} not found on transcript` });

        const courses = await listCourses({ semesterCode: semCode });
        const cMap = new Map(courses.map(c => [String(c.courseCode).toUpperCase(), c]));
        const eligibleCourses = (semObj.courses || []).filter(c => c.status === 'FAIL' && c.failResolutionType === 'ELIGIBLE_REPEAT_ESE' && c.courseType === 'theory');
        if (eligibleCourses.length === 0) {
            return res.status(400).json({ error: `Student ${targetKey} has no eligible Re-ESE courses in ${semCode}` });
        }

        const regRefId = generateRegistrationRefId(semCode);
        const regDoc = await upsertReEseRegistration({
            registrationRefId: regRefId,
            permanentStudentKey: targetKey,
            studentId: tr.studentId,
            rollNo: tr.rollNo || tr.studentId,
            candidateName: tr.candidateName,
            originSemesterCode: semCode,
            academicTerm: semObj.academicTerm || semCode,
            candidateDeclarationAccepted: true,
            registeredAllEligibleAtOnce: true,
            submittedAt: new Date(),
            auditNotes: `Manually enrolled by Admin (${req.user?.username || 'admin'})`,
            courses: eligibleCourses.map(c => {
                const cDef = cMap.get(String(c.courseCode).toUpperCase()) || {};
                return {
                    courseCode: c.courseCode,
                    courseName: c.courseName,
                    courseType: c.courseType,
                    credits: Number(c.credits ?? cDef.credits ?? 4),
                    taMaxWeight: Number(cDef.taMaxWeight ?? 20),
                    mstMaxWeight: Number(cDef.mstMaxWeight ?? 30),
                    eseMaxWeight: Number(cDef.eseMaxWeight ?? 50),
                    passingScore: Number(cDef.passingScore ?? 60),
                    componentMinPercent: Number(cDef.componentMinPercent ?? 40),
                    frozenTa: Number(c.internalTa || 0),
                    frozenMst: Number(c.internalMst || 0),
                    originalEse: Number(c.internalEse || 0),
                    originalFinalScore: Number(c.finalScore || 0),
                    originalGrade: c.grade,
                    registrationStatus: 'registered',
                    componentReviewStatus: 'not_required'
                };
            })
        });

        for (const c of eligibleCourses) {
            await updateRepeatAssignmentRecord(
                { permanentStudentKey: targetKey, courseCode: c.courseCode, originSemesterCode: semCode },
                { status: 'enrolled', targetSemesterCode: `${semCode}-RE-ESE`, notes: `Admin enrolled (${regRefId})` }
            );
        }

        return res.json({ success: true, registration: regDoc });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/enter-marks', requireAdmin, async (req, res) => {
    try {
        const { registrationRefId, entries } = req.body;
        if (!registrationRefId || !Array.isArray(entries) || entries.length === 0) {
            return res.status(400).json({ error: 'registrationRefId and entries array are required' });
        }

        const matches = await listReEseRegistrations({ registrationRefId });
        const reg = matches[0];
        if (!reg) return res.status(404).json({ error: 'Re-ESE registration record not found' });

        const entryMap = new Map(entries.map(e => [String(e.courseCode || '').trim().toUpperCase(), e]));
        const nextCourses = (reg.courses || []).map(c => {
            const upd = entryMap.get(String(c.courseCode).toUpperCase());
            if (!upd) return c;

            if (upd.absent === true) {
                return {
                    ...c,
                    registrationStatus: 'absent',
                    newEseRaw: 0,
                    newScaledEse: 0,
                    componentMinPassed: false,
                    componentShortfalls: ['Marked Absent'],
                    componentReviewStatus: 'not_required',
                    revisedRawScore: Number((c.frozenTa + c.frozenMst).toFixed(2)),
                    revisedFinalScore: Number((c.frozenTa + c.frozenMst).toFixed(2)),
                    revisedGrade: 'FF',
                    revisedGradePoint: 0,
                    revisedStatus: 'FAIL',
                    counterfoilCode: String(upd.counterfoilCode || c.counterfoilCode || ''),
                    evaluatedBy: req.user?.username || 'admin',
                    evaluatedAt: new Date()
                };
            }

            const eseRaw = Number(upd.newEseRaw ?? 0);
            if (isNaN(eseRaw) || eseRaw < 0 || eseRaw > 100) {
                throw new Error(`Invalid ESE mark for ${c.courseCode}: must be between 0 and 100`);
            }

            const evalResult = calculateReEseCourseOutcome(c.frozenTa, c.frozenMst, eseRaw, {
                taMaxWeight: c.taMaxWeight,
                mstMaxWeight: c.mstMaxWeight,
                eseMaxWeight: c.eseMaxWeight,
                passingScore: c.passingScore,
                componentMinPercent: c.componentMinPercent
            }, {
                componentReviewStatus: upd.componentReviewStatus || c.componentReviewStatus
            });

            return {
                ...c,
                registrationStatus: evalResult.componentReviewStatus === 'pending_review' ? 'pending_review' : 'marks_entered',
                newEseRaw: evalResult.newEseRaw,
                newScaledEse: evalResult.newScaledEse,
                counterfoilCode: String(upd.counterfoilCode ?? c.counterfoilCode ?? ''),
                componentMinPassed: evalResult.componentMinPassed,
                componentShortfalls: evalResult.componentShortfalls,
                componentReviewStatus: evalResult.componentReviewStatus,
                revisedRawScore: evalResult.rawFinalScore,
                revisedFinalScore: evalResult.finalScore,
                revisedGrade: evalResult.grade,
                revisedGradePoint: evalResult.gradePoint,
                revisedStatus: evalResult.status,
                evaluatedBy: req.user?.username || 'admin',
                evaluatedAt: new Date()
            };
        });

        const saved = await upsertReEseRegistration({ ...reg, courses: nextCourses });
        await logSystemAction(req.user?.username || 'admin', 'RE_ESE_MARKS_ENTERED', `Saved Re-ESE marks for ${reg.studentId} (${reg.registrationRefId})`, 'info');
        return res.json({ success: true, registration: saved });
    } catch (e) {
        return res.status(400).json({ error: e.message });
    }
});

router.post('/resolve-component-review', requireAdmin, async (req, res) => {
    try {
        const { registrationRefId, courseCode, decision, note } = req.body;
        if (!registrationRefId || !courseCode || !['condoned_pass', 'failed_enforced'].includes(decision)) {
            return res.status(400).json({ error: 'registrationRefId, courseCode, and decision (condoned_pass | failed_enforced) are required' });
        }
        const matches = await listReEseRegistrations({ registrationRefId });
        const reg = matches[0];
        if (!reg) return res.status(404).json({ error: 'Re-ESE registration record not found' });

        let updatedCourse = null;
        const nextCourses = (reg.courses || []).map(c => {
            if (String(c.courseCode).toUpperCase() !== String(courseCode).trim().toUpperCase()) return c;
            const evalResult = calculateReEseCourseOutcome(c.frozenTa, c.frozenMst, c.newEseRaw || 0, c, {
                componentReviewStatus: decision
            });
            updatedCourse = {
                ...c,
                registrationStatus: 'marks_entered',
                componentReviewStatus: decision,
                componentReviewNote: String(note || ''),
                componentReviewedBy: req.user?.username || 'admin',
                componentReviewedAt: new Date(),
                revisedFinalScore: evalResult.finalScore,
                revisedGrade: evalResult.grade,
                revisedGradePoint: evalResult.gradePoint,
                revisedStatus: evalResult.status
            };
            return updatedCourse;
        });

        if (!updatedCourse) return res.status(404).json({ error: 'Course not found in Re-ESE registration' });
        const saved = await upsertReEseRegistration({ ...reg, courses: nextCourses });
        await logSystemAction(req.user?.username || 'admin', 'RE_ESE_COMPONENT_REVIEW', `Set ${decision} on Re-ESE ${courseCode} for ${reg.studentId}`, 'info');
        return res.json({ success: true, registration: saved, course: updatedCourse });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

/**
 * Authoritatively finalizes Re-ESE results and syncs:
 * 1. Persistent ArchiveStudentTranscript (course score/grade, reExamRecords, SGPA, cumulativeCgpa, transcriptRevision+1)
 * 2. Persistent ArchiveResultBatch (so StudentResultsView reflects cleared grade immediately)
 * 3. ArchiveCourseRepeatAssignment (passed vs. converted to REPEAT_COURSE for next semester)
 * 4. Active primary DB AcademicMarksLedger (if present)
 */
router.post('/finalize-and-sync', requireAdmin, async (req, res) => {
    try {
        const originSemesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const targetIds = Array.isArray(req.body?.registrationRefIds) ? new Set(req.body.registrationRefIds.map(s => String(s).toUpperCase())) : null;

        const allRegs = await listReEseRegistrations({ originSemesterCode });
        const regsToFinalize = targetIds
            ? allRegs.filter(r => targetIds.has(String(r.registrationRefId).toUpperCase()))
            : allRegs;

        if (regsToFinalize.length === 0) {
            return res.status(404).json({ error: `No Re-ESE registrations found to finalize for ${originSemesterCode}.` });
        }

        // Pre-flight check: no pending_review or un-entered marks allowed
        const blockers = [];
        regsToFinalize.forEach(reg => {
            (reg.courses || []).forEach(c => {
                if (c.componentReviewStatus === 'pending_review' || c.registrationStatus === 'pending_review') {
                    blockers.push(`${reg.studentId} — ${c.courseCode}: Re-ESE < 40% shortfall pending Admin Review`);
                }
                if (c.registrationStatus === 'registered') {
                    blockers.push(`${reg.studentId} — ${c.courseCode}: Re-ESE marks have not been entered yet`);
                }
            });
        });

        if (blockers.length > 0) {
            return res.status(409).json({
                error: 'Cannot finalize Re-ESE results while marks are missing or 40% reviews are pending.',
                blockers
            });
        }

        const batch = await getBatchDoc(originSemesterCode);
        const batchResults = Array.isArray(batch?.studentResults) ? [...batch.studentResults] : [];
        let passedCount = 0;
        let failedCount = 0;

        for (const reg of regsToFinalize) {
            const tr = await getTranscriptByKey(reg.permanentStudentKey);
            if (!tr) continue;

            const semList = Array.isArray(tr.semesters) ? [...tr.semesters] : [];
            const semIdx = semList.findIndex(s => String(s.semesterCode).toUpperCase() === originSemesterCode);
            if (semIdx === -1) continue;

            const regCourseMap = new Map((reg.courses || []).map(c => [String(c.courseCode).toUpperCase(), c]));
            const nextReExamRecords = Array.isArray(tr.reExamRecords) ? [...tr.reExamRecords] : [];
            const finalizedRegCourses = [];

            const updatedSemCourses = (semList[semIdx].courses || []).map(sc => {
                const rc = regCourseMap.get(String(sc.courseCode).toUpperCase());
                if (!rc) return sc;

                const isPass = rc.revisedStatus === 'PASS' && rc.revisedGrade !== 'FF' && rc.registrationStatus !== 'absent';
                if (isPass) passedCount++;
                else failedCount++;

                nextReExamRecords.push({
                    courseCode: rc.courseCode,
                    semesterCode: originSemesterCode,
                    requestType: 'RE_ESE',
                    originalScore: Number(rc.originalFinalScore ?? sc.finalScore ?? 0),
                    revisedScore: Number(rc.revisedFinalScore ?? 0),
                    originalGrade: rc.originalGrade || sc.grade,
                    revisedGrade: isPass ? rc.revisedGrade : 'FF',
                    registrationRefId: reg.registrationRefId,
                    status: isPass ? 'passed' : 'failed_repeat_required',
                    updatedAt: new Date()
                });

                const updatedRow = {
                    ...sc,
                    finalScore: Number(rc.revisedFinalScore ?? sc.finalScore ?? 0),
                    grade: isPass ? rc.revisedGrade : 'FF',
                    gradePoint: isPass ? Number(rc.revisedGradePoint || 0) : 0,
                    status: isPass ? 'PASS' : 'FAIL',
                    internalEse: Number(rc.newScaledEse ?? sc.internalEse ?? 0),
                    isRepeatAttempt: true,
                    attemptNumber: Math.max(2, Number(sc.attemptNumber || 1) + 1),
                    failResolutionType: isPass ? 'NONE' : 'REPEAT_COURSE',
                    reevaluationEligible: false
                };

                finalizedRegCourses.push({
                    ...rc,
                    registrationStatus: rc.registrationStatus === 'absent' ? 'absent' : (isPass ? 'evaluated_pass' : 'evaluated_fail')
                });

                return updatedRow;
            });

            // Recompute origin semester SGPA & cumulative CGPA across all semesters
            const priorOrOtherSems = semList.filter((_, idx) => idx !== semIdx);
            const gpa = calculateSemesterAndCumulativeGpa(updatedSemCourses, priorOrOtherSems);

            semList[semIdx] = {
                ...semList[semIdx],
                revision: Number(semList[semIdx].revision || 1) + 1,
                creditsRegistered: gpa.creditsRegistered,
                creditsEarned: gpa.creditsEarned,
                sgpa: gpa.sgpa,
                overallStatus: gpa.overallStatus,
                courses: updatedSemCourses
            };

            let totReg = 0;
            let totEarn = 0;
            let totWt = 0;
            semList.forEach(s => {
                (s.courses || []).forEach(c => {
                    const cr = Number(c.credits || 0);
                    const gp = Number(c.gradePoint || 0);
                    totReg += cr;
                    totWt += cr * gp;
                    if (c.status === 'PASS' && c.grade !== 'FF') totEarn += cr;
                });
            });
            const newCgpa = totReg > 0 ? Number((totWt / totReg).toFixed(2)) : 0;

            await upsertTranscriptRecord({
                ...tr,
                semesters: semList,
                cumulativeCgpa: newCgpa,
                totalCreditsRegistered: Number(totReg.toFixed(2)),
                totalCreditsEarned: Number(totEarn.toFixed(2)),
                transcriptRevision: Number(tr.transcriptRevision || 1) + 1,
                reExamRecords: nextReExamRecords
            });

            // Save finalized state on Re-ESE registration
            await upsertReEseRegistration({
                ...reg,
                courses: finalizedRegCourses.length > 0 ? finalizedRegCourses : reg.courses,
                finalizedAt: new Date(),
                finalizedBy: req.user?.username || 'admin'
            });

            // Update ArchiveCourseRepeatAssignment & Active Primary Ledger
            for (const rc of (finalizedRegCourses.length > 0 ? finalizedRegCourses : reg.courses)) {
                const isPass = rc.registrationStatus === 'evaluated_pass';
                const attemptEntry = {
                    attemptNo: 2,
                    semesterCode: originSemesterCode,
                    newEseScore: Number(rc.newScaledEse || 0),
                    finalScore: Number(rc.revisedFinalScore || 0),
                    grade: rc.revisedGrade || 'FF',
                    gradePoint: Number(rc.revisedGradePoint || 0),
                    status: isPass ? 'PASS' : 'FAIL',
                    evaluatedAt: new Date()
                };

                const existingObligs = await listRepeatAssignments({
                    permanentStudentKey: reg.permanentStudentKey,
                    courseCode: rc.courseCode,
                    originSemesterCode
                });
                const prevAttempts = Array.isArray(existingObligs[0]?.repeatEseAttempts) ? existingObligs[0].repeatEseAttempts : [];

                await updateRepeatAssignmentRecord(
                    { permanentStudentKey: reg.permanentStudentKey, courseCode: rc.courseCode, originSemesterCode },
                    isPass
                        ? { status: 'passed', repeatEseAttempts: [...prevAttempts, attemptEntry], notes: `Cleared via Re-ESE (${reg.registrationRefId})` }
                        : {
                            obligationType: 'REPEAT_COURSE',
                            status: 'pending',
                            targetSemesterCode: '',
                            repeatEseAttempts: [...prevAttempts, attemptEntry],
                            reason: 'Failed / Absent in Supplementary Re-ESE — must repeat full course in next semester'
                        }
                );

                // Sync active DB AcademicMarksLedger if present
                if (dbState.useMongo) {
                    const ledger = await AcademicMarksLedgerModel.findOne({ courseCode: rc.courseCode });
                    if (ledger) {
                        const sIdx = (ledger.studentMarks || []).findIndex(sm => String(sm.studentId).trim().toUpperCase() === String(reg.studentId).trim().toUpperCase());
                        if (sIdx !== -1) {
                            ledger.studentMarks[sIdx].eseWritten = Number(rc.newEseRaw || 0);
                            ledger.studentMarks[sIdx].scaledEse = Number(rc.newScaledEse || 0);
                            ledger.studentMarks[sIdx].finalScore = Number(rc.revisedFinalScore || 0);
                            ledger.studentMarks[sIdx].grade = isPass ? rc.revisedGrade : 'FF';
                            ledger.studentMarks[sIdx].gradePoint = isPass ? Number(rc.revisedGradePoint || 0) : 0;
                            ledger.studentMarks[sIdx].status = isPass ? 'PASS' : 'FAIL';
                            ledger.studentMarks[sIdx].isRepeatAttempt = true;
                            ledger.studentMarks[sIdx].failResolutionType = isPass ? 'NONE' : 'REPEAT_COURSE';
                            ledger.markModified('studentMarks');
                            await ledger.save();
                        }
                    }
                } else {
                    const db = getJSONData();
                    const ledger = (db.academicMarksLedgers || []).find(l => l.courseCode === rc.courseCode);
                    if (ledger) {
                        const sIdx = (ledger.studentMarks || []).findIndex(sm => String(sm.studentId).trim().toUpperCase() === String(reg.studentId).trim().toUpperCase());
                        if (sIdx !== -1) {
                            ledger.studentMarks[sIdx] = {
                                ...ledger.studentMarks[sIdx],
                                eseWritten: Number(rc.newEseRaw || 0),
                                scaledEse: Number(rc.newScaledEse || 0),
                                finalScore: Number(rc.revisedFinalScore || 0),
                                grade: isPass ? rc.revisedGrade : 'FF',
                                gradePoint: isPass ? Number(rc.revisedGradePoint || 0) : 0,
                                status: isPass ? 'PASS' : 'FAIL',
                                isRepeatAttempt: true,
                                failResolutionType: isPass ? 'NONE' : 'REPEAT_COURSE'
                            };
                            saveJSONData(db);
                        }
                    }
                }
            }

            // Update operational batch snapshot if present
            const bIdx = batchResults.findIndex(sr => String(sr.permanentStudentKey).toUpperCase() === String(reg.permanentStudentKey).toUpperCase());
            if (bIdx !== -1) {
                batchResults[bIdx] = {
                    ...batchResults[bIdx],
                    courses: updatedSemCourses,
                    semesterSummary: {
                        ...batchResults[bIdx].semesterSummary,
                        creditsRegistered: semList[semIdx].creditsRegistered,
                        creditsEarned: semList[semIdx].creditsEarned,
                        sgpa: semList[semIdx].sgpa,
                        cgpa: newCgpa,
                        overallStatus: semList[semIdx].overallStatus
                    }
                };
            }
        }

        if (batch) {
            await saveBatchDoc({
                ...batch,
                revision: Number(batch.revision || 1) + 1,
                studentResults: batchResults
            });
        }

        await logSystemAction(req.user?.username || 'admin', 'RE_ESE_FINALIZED', `Finalized ${regsToFinalize.length} Re-ESE registration(s) in ${originSemesterCode}: ${passedCount} passed, ${failedCount} converted to Repeat Course.`, 'info');
        return res.json({
            success: true,
            finalizedCount: regsToFinalize.length,
            passedCount,
            failedCount
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/promote-repeats-to-semester', requireAdmin, async (req, res) => {
    try {
        const originSemesterCode = String(req.body?.originSemesterCode || 'SEM-1').trim().toUpperCase();
        const targetSemesterCode = String(req.body?.targetSemesterCode || '').trim().toUpperCase();
        if (!targetSemesterCode) return res.status(400).json({ error: 'targetSemesterCode is required' });

        const all = await listRepeatAssignments({ originSemesterCode });
        const pendingRepeats = all.filter(r =>
            r.status === 'pending' &&
            (r.obligationType === 'REPEAT_COURSE' || r.obligationType === 'ELIGIBLE_REPEAT_ESE')
        );

        let promotedCount = 0;
        for (const r of pendingRepeats) {
            await updateRepeatAssignmentRecord(
                { permanentStudentKey: r.permanentStudentKey, courseCode: r.courseCode, originSemesterCode },
                {
                    obligationType: 'REPEAT_COURSE',
                    status: 'assigned',
                    targetSemesterCode,
                    assignedBy: req.user?.username || 'admin',
                    assignedAt: new Date(),
                    notes: r.obligationType === 'ELIGIBLE_REPEAT_ESE'
                        ? `Unregistered for Re-ESE — promoted to Repeat Course in ${targetSemesterCode}`
                        : `Assigned for course repeat in ${targetSemesterCode}`
                }
            );
            promotedCount++;
        }

        await logSystemAction(req.user?.username || 'admin', 'BACKLOGS_CARRIED_FORWARD', `Promoted ${promotedCount} pending backlog obligation(s) from ${originSemesterCode} to ${targetSemesterCode}`, 'info');
        return res.json({ success: true, promotedCount, targetSemesterCode });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
