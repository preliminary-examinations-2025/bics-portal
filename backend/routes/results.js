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
    AcademicMarksLedgerModel,
    TestConfigModel,
    TestSubmissionModel,
    CounterfoilSubmissionModel,
    CandidateModel,
    ConfigModel,
    ArchiveResultBatchModel,
    ArchiveCourseRepeatAssignmentModel,
    ArchiveSemesterModel
} = require('../models');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { logSystemAction } = require('../utils/logger');
const {
    calculateMarksLedgerEntry,
    calculateSemesterAndCumulativeGpa
} = require('../utils/scoreCalculator');
const {
    useArchiveMongoDb,
    ensureCatalogSeeded,
    getActiveSemesterCode,
    listSemesters,
    listCourses,
    getCoursesForCandidate,
    resolvePermanentStudentKey,
    getTranscriptByKey,
    upsertTranscriptRecord,
    listTranscriptsArchive
} = require('../services/academicArchiveService');

const RESULT_HMAC_SECRET = process.env.JWT_SECRET || 'bics_results_integrity_secret_2026';

function computeVerificationHash(payloadStr) {
    return crypto
        .createHmac('sha256', RESULT_HMAC_SECRET)
        .update(String(payloadStr))
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();
}

function generateResultRefId(semesterCode = 'SEM-1') {
    const cleanSem = String(semesterCode || 'SEM-1').replace(/[^A-Z0-9]/gi, '');
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `RES-2026-${cleanSem}-${code}`;
}

async function getBatchByKey(batchKey) {
    const key = String(batchKey || '').trim().toUpperCase();
    if (!key) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveResultBatchModel.findOne({ batchKey: key }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.resultBatches || []).find(b => String(b.batchKey).toUpperCase() === key) || null;
}

async function saveBatchDoc(batchObj) {
    const key = String(batchObj.batchKey || batchObj.semesterCode || '').trim().toUpperCase();
    if (!key) throw new Error('batchKey is required');

    if (useArchiveMongoDb()) {
        return await ArchiveResultBatchModel.findOneAndUpdate(
            { batchKey: key },
            { $set: { ...batchObj, batchKey: key } },
            { upsert: true, new: true }
        ).lean();
    }
    const arch = getArchiveJSONData();
    arch.resultBatches = arch.resultBatches || [];
    const idx = arch.resultBatches.findIndex(b => String(b.batchKey).toUpperCase() === key);
    const saved = { ...batchObj, batchKey: key, updatedAt: new Date().toISOString() };
    if (idx !== -1) arch.resultBatches[idx] = saved;
    else arch.resultBatches.push(saved);
    saveArchiveJSONData(arch);
    return saved;
}

async function invalidatePendingBatchIfAny(semesterCode, reason = 'Underlying marks ledger unlocked or modified.') {
    const cleanSem = String(semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
    const existing = await getBatchByKey(cleanSem);
    if (!existing) return;
    if (existing.status === 'verified_approved' || existing.status === 'scheduled') {
        await saveBatchDoc({
            ...existing,
            status: 'draft',
            resultsReleaseAt: null,
            lastInvalidatedAt: new Date(),
            invalidationReason: reason
        });
        await syncConfigResultFlags({
            resultsPortalActive: false,
            resultsReleaseAt: null,
            resultsStatus: 'draft'
        });
        await logSystemAction('system', 'RESULTS_APPROVAL_INVALIDATED', `Invalidated scheduled/approved result batch ${cleanSem}: ${reason}`, 'warning');
    }
}

async function syncConfigResultFlags(fields = {}) {
    if (dbState.useMongo) {
        await ConfigModel.updateOne({}, { $set: fields }).catch(() => {});
    } else {
        const db = getJSONData();
        db.config = { ...(db.config || {}), ...fields };
        saveJSONData(db);
    }
}

/**
 * Authoritative Pre-Release Readiness & Verification Audit across all courses in a semester.
 */
async function runReadinessAudit(semesterCode = null) {
    await ensureCatalogSeeded();
    const targetSem = String(semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
    const semesters = await listSemesters();
    const semObj = semesters.find(s => s.semesterCode === targetSem) || { semesterCode: targetSem, title: targetSem, semesterNumber: 1 };
    const courses = await listCourses({ semesterCode: targetSem });

    let ledgers = [];
    let counterfoils = [];
    let tests = [];
    let submissions = [];
    let candidates = [];

    if (dbState.useMongo) {
        [ledgers, counterfoils, tests, submissions, candidates] = await Promise.all([
            AcademicMarksLedgerModel.find().lean(),
            CounterfoilSubmissionModel.find().lean(),
            TestConfigModel.find({ isDeleted: { $ne: true } }).lean(),
            TestSubmissionModel.find({ isDeleted: { $ne: true } }).select('testId candidateId studentId candidateName status verificationStatus eirfStatus objections answers.pendingEvaluation answers.isManuallyGraded answers.score').lean(),
            CandidateModel.find().select('studentId rollNo name username eligible archiveStudentKey registrationData').lean()
        ]);
    } else {
        const db = getJSONData();
        ledgers = db.academicMarksLedgers || [];
        counterfoils = db.counterfoilSubmissions || [];
        tests = (db.tests || []).filter(t => !t.isDeleted);
        submissions = (db.testSubmissions || []).filter(s => !s.isDeleted);
        candidates = db.candidates || [];
    }

    const activeCandidates = candidates.filter(c => c.eligible !== false);
    const blockers = [];
    const courseAudits = [];
    const componentReviewQueue = [];

    if (courses.length === 0) {
        blockers.push({
            type: 'CATALOG_EMPTY',
            courseCode: 'ALL',
            message: `No active courses are configured for semester ${targetSem}.`
        });
    }

    const testById = new Map();
    tests.forEach(t => {
        if (t._id) testById.set(String(t._id), t);
        if (t.id) testById.set(String(t.id), t);
    });

    for (const c of courses) {
        const ledger = ledgers.find(l => l.courseCode === c.courseCode);
        const courseBlockers = [];

        if (!ledger) {
            courseBlockers.push(`Marks ledger not initialized for ${c.courseCode}`);
        } else if (!ledger.isLocked) {
            courseBlockers.push(`Marks ledger for ${c.courseCode} is UNLOCKED (must be locked after verification)`);
        }

        // Check counterfoils pending approval
        const pendingCfs = counterfoils.filter(cf => cf.courseCode === c.courseCode && cf.status === 'pending_approval');
        if (pendingCfs.length > 0) {
            courseBlockers.push(`${pendingCfs.length} written counterfoil submission(s) pending approval in ${c.courseCode}`);
        }

        // Check linked online tests closure & evaluations
        const lIds = ledger?.linkedOnlineTestIds || {};
        const linkedEntries = [
            ['mstQuiz1', lIds.mstQuiz1],
            ['eseQuiz1', lIds.eseQuiz1],
            ['labQuiz1', lIds.labQuiz1],
            ['mstOnline', lIds.mstOnline || ledger?.linkedMstOnlineTestId || (c.type === 'lab' ? ledger?.linkedOnlineTestId : '')],
            ['eseOnline', lIds.eseOnline || ledger?.linkedEseOnlineTestId]
        ].filter(([, tid]) => Boolean(tid));

        if (c.courseType === 'lab') {
            if (!linkedEntries.some(([k]) => k === 'mstOnline') || !linkedEntries.some(([k]) => k === 'eseOnline')) {
                courseBlockers.push(`Lab course ${c.courseCode} is missing required MST Online or ESE Online linked test`);
            }
        }

        for (const [compKey, tid] of linkedEntries) {
            const tCfg = testById.get(String(tid));
            if (!tCfg) {
                courseBlockers.push(`Linked online test ID ${tid} (${compKey}) no longer exists in Tests Manager`);
                continue;
            }
            const vStatus = tCfg.verificationStatus || (tCfg.answersReleased ? 'released' : 'not_released');
            if (vStatus !== 'closed') {
                courseBlockers.push(`Linked test "${tCfg.title}" (${compKey}) verification status is "${vStatus}" (must be "closed")`);
            }
            const tSubs = submissions.filter(s => String(s.testId) === String(tid) || String(s.testId) === String(tCfg._id || tCfg.id));
            const pendingEirf = tSubs.filter(s => s.eirfStatus === 'pending').length;
            if (pendingEirf > 0) {
                courseBlockers.push(`${pendingEirf} pending EIRF proctoring review(s) in "${tCfg.title}"`);
            }
            const openObjections = tSubs.reduce((cnt, s) => cnt + (Array.isArray(s.objections) ? s.objections.filter(o => o.status === 'pending').length : 0), 0);
            if (openObjections > 0) {
                courseBlockers.push(`${openObjections} unresolved candidate objection(s) in "${tCfg.title}"`);
            }
            const ungradedWeb = tSubs.filter(s => Array.isArray(s.answers) && s.answers.some(a => a.pendingEvaluation === true && !a.isManuallyGraded)).length;
            if (ungradedWeb > 0) {
                courseBlockers.push(`${ungradedWeb} submission(s) have pending AI/manual web grading in "${tCfg.title}"`);
            }
        }

        // Check ledger student entries: pending written status, parity & 40% component review queue
        const ledgerMarks = Array.isArray(ledger?.studentMarks) ? ledger.studentMarks : [];
        const evaluatedMarks = ledgerMarks.map(sm => calculateMarksLedgerEntry(sm, c));

        const pendingReviewRows = evaluatedMarks.filter(em => em.componentReviewStatus === 'pending_review');
        pendingReviewRows.forEach(em => {
            componentReviewQueue.push({
                courseCode: c.courseCode,
                courseName: c.courseName,
                courseType: c.courseType,
                credits: c.credits,
                studentId: em.studentId,
                rollNo: em.rollNo || em.studentId,
                studentName: em.studentName,
                totalTa: em.totalTa,
                scaledMst: em.scaledMst,
                scaledEse: em.scaledEse,
                finalScore: em.finalScore,
                componentShortfalls: em.componentShortfalls,
                componentReviewStatus: em.componentReviewStatus
            });
        });

        if (pendingReviewRows.length > 0) {
            courseBlockers.push(`${pendingReviewRows.length} student(s) in ${c.courseCode} scored >= 60 overall but < 40% in a component and require Admin Review`);
        }

        const pendingWrittenInLedger = ledgerMarks.filter(sm => sm.mstWrittenStatus === 'pending_approval' || sm.eseWrittenStatus === 'pending_approval').length;
        if (pendingWrittenInLedger > 0) {
            courseBlockers.push(`${pendingWrittenInLedger} student entry/entries have unapproved counterfoil marks in ${c.courseCode}`);
        }

        // Candidate enrollment parity check
        const ledgerStudSet = new Set(ledgerMarks.map(sm => String(sm.studentId).trim().toUpperCase()));
        const missingCandidates = activeCandidates.filter(cand => !ledgerStudSet.has(String(cand.studentId || '').trim().toUpperCase()));
        if (missingCandidates.length > 0) {
            courseBlockers.push(`${missingCandidates.length} eligible candidate(s) missing saved marks entry in ${c.courseCode} ledger (open & save ledger to sync)`);
        }

        courseBlockers.forEach(msg => blockers.push({ courseCode: c.courseCode, courseName: c.courseName, message: msg }));

        courseAudits.push({
            courseCode: c.courseCode,
            courseName: c.courseName,
            courseType: c.courseType,
            credits: c.credits,
            isLocked: Boolean(ledger?.isLocked),
            linkedTestsCount: linkedEntries.length,
            pendingCounterfoils: pendingCfs.length,
            pendingComponentReviews: pendingReviewRows.length,
            missingCandidatesCount: missingCandidates.length,
            studentCount: ledgerMarks.length,
            isReady: courseBlockers.length === 0,
            blockers: courseBlockers
        });
    }

    return {
        ready: blockers.length === 0,
        semesterCode: targetSem,
        academicTerm: semObj.title || targetSem,
        semesterNumber: Number(semObj.semesterNumber || 1),
        totalCourses: courses.length,
        totalCandidates: activeCandidates.length,
        blockers,
        courseAudits,
        componentReviewQueue
    };
}

/**
 * Syncs a declared/published result batch into the persistent ArchiveStudentTranscript & ArchiveCourseRepeatAssignment tables
 * inside `bics_transcripts_archive` so everything survives /test -> /sem2 DB switches cleanly.
 */
async function syncBatchToPersistentArchive(batch) {
    if (!batch || !Array.isArray(batch.studentResults)) return;

    for (const sr of batch.studentResults) {
        const permKey = String(sr.permanentStudentKey || sr.studentId || '').trim().toUpperCase();
        if (!permKey) continue;

        const existing = await getTranscriptByKey(permKey);
        const existingSemesters = Array.isArray(existing?.semesters) ? existing.semesters.filter(s => s.semesterCode !== batch.semesterCode) : [];

        const newSemEntry = {
            semesterCode: batch.semesterCode,
            semesterNumber: Number(batch.semesterNumber || 1),
            academicTerm: batch.academicTerm,
            batchKey: batch.batchKey,
            revision: batch.revision || 1,
            resultRefId: sr.resultRefId,
            verificationHash: sr.verificationHash,
            declaredAt: batch.publishedAt || new Date(),
            creditsRegistered: sr.semesterSummary?.creditsRegistered || 0,
            creditsEarned: sr.semesterSummary?.creditsEarned || 0,
            sgpa: sr.semesterSummary?.sgpa || 0,
            overallStatus: sr.semesterSummary?.overallStatus || 'FAIL',
            isWithheld: Boolean(sr.isWithheld),
            withholdReason: sr.withholdReason || '',
            courses: sr.courses || []
        };

        const allSemesters = [...existingSemesters, newSemEntry].sort((a, b) => Number(a.semesterNumber || 1) - Number(b.semesterNumber || 1));

        // Recompute cumulative CGPA across all persisted semesters cleanly
        let totalReg = 0;
        let totalEarned = 0;
        let totalWeighted = 0;
        allSemesters.forEach(sem => {
            (sem.courses || []).forEach(c => {
                const cr = Number(c.credits || 0);
                const gp = Number(c.gradePoint || 0);
                totalReg += cr;
                totalWeighted += cr * gp;
                if (c.status === 'PASS' && c.grade !== 'FF') totalEarned += cr;
            });
        });
        const cumulativeCgpa = totalReg > 0 ? Number((totalWeighted / totalReg).toFixed(2)) : 0;

        await upsertTranscriptRecord({
            ...(existing || {}),
            permanentStudentKey: permKey,
            studentId: sr.studentId,
            rollNo: sr.rollNo || sr.studentId,
            candidateName: sr.candidateName,
            programme: sr.programme || 'BICS 2026 Regular',
            photoUrl: sr.photoUrl || existing?.photoUrl || '',
            semesters: allSemesters,
            cumulativeCgpa,
            totalCreditsRegistered: Number(totalReg.toFixed(2)),
            totalCreditsEarned: Number(totalEarned.toFixed(2))
        });

        // Persist repeat / re-exam obligations for failed courses (Lab -> REPEAT_COURSE; Theory -> ELIGIBLE_REPEAT_ESE or REPEAT_COURSE)
        for (const c of (sr.courses || [])) {
            if (c.status === 'FAIL' && c.failResolutionType && c.failResolutionType !== 'NONE') {
                const obligDoc = {
                    permanentStudentKey: permKey,
                    studentId: sr.studentId,
                    rollNo: sr.rollNo || sr.studentId,
                    candidateName: sr.candidateName,
                    courseCode: c.courseCode,
                    courseName: c.courseName,
                    courseType: c.courseType,
                    credits: c.credits,
                    originSemesterCode: batch.semesterCode,
                    obligationType: c.failResolutionType,
                    status: 'pending',
                    reason: c.failResolutionType === 'ELIGIBLE_REPEAT_ESE'
                        ? 'Theory failure eligible for Repeat ESE (TA + MST + 35 >= 60)'
                        : `${c.courseType === 'lab' ? 'Lab course' : 'Theory course'} failure requiring full course repeat`
                };
                if (useArchiveMongoDb()) {
                    await ArchiveCourseRepeatAssignmentModel.findOneAndUpdate(
                        { permanentStudentKey: permKey, courseCode: c.courseCode, originSemesterCode: batch.semesterCode },
                        { $setOnInsert: obligDoc },
                        { upsert: true }
                    );
                } else {
                    const arch = getArchiveJSONData();
                    arch.repeatAssignments = arch.repeatAssignments || [];
                    const exists = arch.repeatAssignments.some(r =>
                        String(r.permanentStudentKey).toUpperCase() === permKey &&
                        String(r.courseCode).toUpperCase() === String(c.courseCode).toUpperCase() &&
                        String(r.originSemesterCode).toUpperCase() === String(batch.semesterCode).toUpperCase()
                    );
                    if (!exists) {
                        arch.repeatAssignments.push({
                            _id: `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                            ...obligDoc
                        });
                        saveArchiveJSONData(arch);
                    }
                }
            }
        }
    }
}

// =========================================================================
// ADMIN RESULTS GOVERNANCE ENDPOINTS (mounted at /api/admin/results)
// =========================================================================

router.get('/status', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.query.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const [audit, batch] = await Promise.all([
            runReadinessAudit(semesterCode),
            getBatchByKey(semesterCode)
        ]);
        return res.json({
            success: true,
            serverNow: Date.now(),
            audit,
            batch
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/readiness-audit', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.query.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const audit = await runReadinessAudit(semesterCode);
        return res.json({ success: true, ...audit });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/resolve-component-review', requireAdmin, async (req, res) => {
    try {
        const { courseCode, studentId, decision, note } = req.body;
        if (!courseCode || !studentId || !['condoned_pass', 'failed_enforced'].includes(decision)) {
            return res.status(400).json({ error: 'courseCode, studentId, and decision (condoned_pass | failed_enforced) are required' });
        }

        const courses = await listCourses({ semesterCode: 'ALL', includeInactive: true });
        const courseDef = courses.find(c => c.courseCode === String(courseCode).trim().toUpperCase()) || {
            type: String(courseCode).endsWith('L') ? 'lab' : 'theory'
        };

        let updatedEntry = null;
        if (dbState.useMongo) {
            const ledger = await AcademicMarksLedgerModel.findOne({ courseCode: String(courseCode).trim().toUpperCase() });
            if (!ledger) return res.status(404).json({ error: 'Marks ledger not found for course' });
            const idx = (ledger.studentMarks || []).findIndex(sm => String(sm.studentId).trim().toUpperCase() === String(studentId).trim().toUpperCase());
            if (idx === -1) return res.status(404).json({ error: 'Student entry not found in ledger' });

            const rawObj = typeof ledger.studentMarks[idx].toObject === 'function' ? ledger.studentMarks[idx].toObject() : { ...ledger.studentMarks[idx] };
            rawObj.componentReviewStatus = decision;
            rawObj.componentReviewNote = String(note || '');
            rawObj.componentReviewedBy = req.user?.username || 'admin';
            rawObj.componentReviewedAt = new Date();
            updatedEntry = calculateMarksLedgerEntry(rawObj, courseDef);
            ledger.studentMarks[idx] = updatedEntry;
            ledger.markModified('studentMarks');
            await ledger.save();
        } else {
            const db = getJSONData();
            const ledger = (db.academicMarksLedgers || []).find(l => l.courseCode === String(courseCode).trim().toUpperCase());
            if (!ledger) return res.status(404).json({ error: 'Marks ledger not found for course' });
            const idx = (ledger.studentMarks || []).findIndex(sm => String(sm.studentId).trim().toUpperCase() === String(studentId).trim().toUpperCase());
            if (idx === -1) return res.status(404).json({ error: 'Student entry not found in ledger' });

            const rawObj = { ...ledger.studentMarks[idx] };
            rawObj.componentReviewStatus = decision;
            rawObj.componentReviewNote = String(note || '');
            rawObj.componentReviewedBy = req.user?.username || 'admin';
            rawObj.componentReviewedAt = new Date().toISOString();
            updatedEntry = calculateMarksLedgerEntry(rawObj, courseDef);
            ledger.studentMarks[idx] = updatedEntry;
            saveJSONData(db);
        }

        await invalidatePendingBatchIfAny(courseDef.semesterCode, `Component review decision applied for ${studentId} in ${courseCode}.`);
        await logSystemAction('admin', 'COMPONENT_REVIEW_DECISION', `Set ${decision} for ${studentId} in ${courseCode} (Final grade: ${updatedEntry.grade})`, 'info');
        return res.json({ success: true, entry: updatedEntry });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/approve-and-snapshot', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const approvalNotes = String(req.body?.approvalNotes || '').trim();

        const audit = await runReadinessAudit(semesterCode);
        if (!audit.ready) {
            return res.status(409).json({
                success: false,
                error: 'Cannot approve results snapshot: verification and linking prerequisites are incomplete.',
                blockers: audit.blockers,
                audit
            });
        }

        const courses = await listCourses({ semesterCode });
        let ledgers = [];
        let candidates = [];
        let allSubmissions = [];

        if (dbState.useMongo) {
            [ledgers, candidates, allSubmissions] = await Promise.all([
                AcademicMarksLedgerModel.find().lean(),
                CandidateModel.find().select('studentId rollNo name username eligible archiveStudentKey registrationData').lean(),
                TestSubmissionModel.find({ isDeleted: { $ne: true } }).select('candidateId studentId verificationStatus eirfStatus').lean()
            ]);
        } else {
            const db = getJSONData();
            ledgers = db.academicMarksLedgers || [];
            candidates = db.candidates || [];
            allSubmissions = (db.testSubmissions || []).filter(s => !s.isDeleted);
        }

        const activeCandidates = candidates.filter(c => c.eligible !== false);
        const existingBatch = await getBatchByKey(semesterCode);
        const existingHoldMap = new Map();
        (existingBatch?.studentResults || []).forEach(sr => {
            existingHoldMap.set(String(sr.permanentStudentKey || sr.studentId).toUpperCase(), {
                isWithheld: Boolean(sr.isWithheld),
                withholdReason: sr.withholdReason || ''
            });
        });

        const studentResults = [];
        for (const cand of activeCandidates) {
            const sId = String(cand.studentId || '').trim();
            const permKey = await resolvePermanentStudentKey(cand);
            const transcript = await getTranscriptByKey(permKey);
            const priorSemesters = (transcript?.semesters || []).filter(s => s.semesterCode !== semesterCode);

            const candidateCourses = await getCoursesForCandidate(cand, semesterCode);
            const effectiveCourses = (Array.isArray(candidateCourses) && candidateCourses.length > 0) ? candidateCourses : courses;

            const courseRows = effectiveCourses.map((c, idx) => {
                const ledger = ledgers.find(l => l.courseCode === c.courseCode);
                const rawSm = (ledger?.studentMarks || []).find(m => String(m.studentId).trim().toUpperCase() === sId.toUpperCase()) || {
                    studentId: sId,
                    studentName: cand.name || 'Candidate'
                };
                const evaluated = calculateMarksLedgerEntry(rawSm, c);
                return {
                    srNo: idx + 1,
                    courseCode: c.courseCode,
                    courseName: c.courseName,
                    courseType: c.courseType,
                    credits: Number(c.credits ?? (c.courseType === 'lab' ? 2 : 4)),
                    finalScore: evaluated.finalScore,
                    grade: evaluated.grade,
                    gradePoint: evaluated.gradePoint,
                    status: evaluated.status,
                    failResolutionType: evaluated.failResolutionType || 'NONE',
                    reevaluationEligible: Boolean(evaluated.reevaluationEligible),
                    isRepeatAttempt: Boolean(c.isRepeatAssignment || evaluated.isRepeatAttempt),
                    attemptNumber: Number(c.isRepeatAssignment ? 2 : (evaluated.attemptNumber || 1)),
                    internalTa: evaluated.totalTa,
                    internalMst: evaluated.scaledMst,
                    internalEse: evaluated.scaledEse
                };
            });

            const gpaSummary = calculateSemesterAndCumulativeGpa(courseRows, priorSemesters);
            const hasAnnulled = allSubmissions.some(s =>
                (String(s.studentId) === sId || String(s.candidateId) === String(cand._id || cand.id)) &&
                (s.verificationStatus === 'annulled' || s.eirfStatus === 'rejected')
            );

            const priorHold = existingHoldMap.get(permKey);
            const isWithheld = priorHold ? priorHold.isWithheld : hasAnnulled;
            const withholdReason = priorHold?.withholdReason || (hasAnnulled ? 'Result withheld pending examination cell / proctoring clearance.' : '');

            const resultRefId = generateResultRefId(semesterCode);
            const verificationHash = computeVerificationHash(`${resultRefId}:${permKey}:${gpaSummary.sgpa}:${gpaSummary.cgpa}:${courseRows.map(r => `${r.courseCode}=${r.finalScore}`).join(',')}`);

            studentResults.push({
                permanentStudentKey: permKey,
                candidateId: String(cand._id || cand.id || sId),
                studentId: sId,
                rollNo: cand.rollNo || sId,
                candidateName: cand.name || cand.registrationData?.preferredName || 'Candidate',
                programme: 'BICS 2026 Regular',
                semester: audit.academicTerm,
                semesterCode,
                photoUrl: cand.registrationData?.photoUrl || '',
                resultRefId,
                verificationHash,
                isWithheld,
                withholdReason,
                courses: courseRows,
                semesterSummary: {
                    semesterCode,
                    academicTerm: audit.academicTerm,
                    creditsRegistered: gpaSummary.creditsRegistered,
                    creditsEarned: gpaSummary.creditsEarned,
                    sgpa: gpaSummary.sgpa,
                    cgpa: gpaSummary.cgpa,
                    overallStatus: gpaSummary.overallStatus,
                    coursesPassed: gpaSummary.coursesPassed,
                    totalCourses: gpaSummary.totalCourses
                }
            });
        }

        const nextRevision = existingBatch ? Number(existingBatch.revision || 1) + 1 : 1;
        const savedBatch = await saveBatchDoc({
            batchKey: semesterCode,
            semesterCode,
            semesterNumber: audit.semesterNumber,
            academicTerm: audit.academicTerm,
            revision: nextRevision,
            status: 'verified_approved',
            readinessChecks: audit,
            approvedBy: req.user?.username || 'admin',
            approvedAt: new Date(),
            approvalNotes,
            resultsReleaseAt: null,
            publishedAt: null,
            countdownVisibleToStudents: existingBatch?.countdownVisibleToStudents !== false,
            studentResults
        });

        await syncConfigResultFlags({
            activeSemesterCode: semesterCode,
            resultsAcademicTerm: audit.academicTerm,
            resultsStatus: 'verified_approved',
            resultsReleaseAt: null,
            resultsPortalActive: false
        });

        await logSystemAction('admin', 'RESULTS_BATCH_APPROVED', `Verified & froze result batch ${semesterCode} (rev ${nextRevision}) covering ${studentResults.length} candidates`, 'info');
        return res.json({ success: true, batch: savedBatch, audit });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/schedule-timer', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const { resultsReleaseAt, countdownVisibleToStudents = true } = req.body;

        if (!resultsReleaseAt) {
            return res.status(400).json({ error: 'resultsReleaseAt date/time is required' });
        }
        const releaseDate = new Date(resultsReleaseAt);
        if (isNaN(releaseDate.getTime())) {
            return res.status(400).json({ error: 'Invalid resultsReleaseAt timestamp' });
        }

        const batch = await getBatchByKey(semesterCode);
        if (!batch || !['verified_approved', 'scheduled', 'published'].includes(batch.status)) {
            return res.status(409).json({
                error: 'Results release timer cannot start before Admin verification, readiness checks pass, and snapshot approval.'
            });
        }

        // Re-verify readiness so unlocked ledgers or new pending approvals block starting the timer
        const audit = await runReadinessAudit(semesterCode);
        if (!audit.ready) {
            await invalidatePendingBatchIfAny(semesterCode, 'Prerequisites no longer pass at timer scheduling time.');
            return res.status(409).json({
                error: 'Cannot start results timer: one or more verification/linking checks are currently incomplete.',
                blockers: audit.blockers
            });
        }

        const nowMs = Date.now();
        const isImmediate = releaseDate.getTime() <= nowMs;
        const nextStatus = isImmediate ? 'published' : 'scheduled';

        const savedBatch = await saveBatchDoc({
            ...batch,
            status: nextStatus,
            resultsReleaseAt: releaseDate,
            countdownVisibleToStudents: Boolean(countdownVisibleToStudents),
            publishedAt: isImmediate ? new Date() : null
        });

        if (isImmediate) {
            await syncBatchToPersistentArchive(savedBatch);
        }

        await syncConfigResultFlags({
            activeSemesterCode: semesterCode,
            resultsAcademicTerm: savedBatch.academicTerm,
            resultsStatus: nextStatus,
            resultsReleaseAt: releaseDate,
            resultsCountdownVisible: Boolean(countdownVisibleToStudents),
            resultsPortalActive: true
        });

        await logSystemAction('admin', 'RESULTS_TIMER_SCHEDULED', `Scheduled result release for ${semesterCode} at ${releaseDate.toISOString()} (status: ${nextStatus})`, 'info');
        return res.json({ success: true, batch: savedBatch, serverNow: Date.now() });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/publish-now', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const batch = await getBatchByKey(semesterCode);
        if (!batch || !['verified_approved', 'scheduled', 'withheld', 'published'].includes(batch.status)) {
            return res.status(409).json({ error: 'Cannot publish results before verification and snapshot approval.' });
        }

        const audit = await runReadinessAudit(semesterCode);
        if (!audit.ready) {
            return res.status(409).json({
                error: 'Cannot publish results: readiness checks failed.',
                blockers: audit.blockers
            });
        }

        const nowDate = new Date();
        const savedBatch = await saveBatchDoc({
            ...batch,
            status: 'published',
            resultsReleaseAt: batch.resultsReleaseAt || nowDate,
            publishedAt: nowDate
        });

        await syncBatchToPersistentArchive(savedBatch);

        await syncConfigResultFlags({
            activeSemesterCode: semesterCode,
            resultsAcademicTerm: savedBatch.academicTerm,
            resultsStatus: 'published',
            resultsReleaseAt: savedBatch.resultsReleaseAt,
            resultsPortalActive: true
        });

        await logSystemAction('admin', 'RESULTS_PUBLISHED', `Declared & published ${semesterCode} results immediately.`, 'info');
        return res.json({ success: true, batch: savedBatch, serverNow: Date.now() });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/withhold-global', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const batch = await getBatchByKey(semesterCode);
        if (!batch) return res.status(404).json({ error: 'Result batch not found' });

        const savedBatch = await saveBatchDoc({
            ...batch,
            status: 'withheld'
        });

        await syncConfigResultFlags({
            resultsStatus: 'withheld',
            resultsPortalActive: false
        });

        await logSystemAction('admin', 'RESULTS_WITHHELD_GLOBAL', `Withheld ${semesterCode} results globally.`, 'warning');
        return res.json({ success: true, batch: savedBatch });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/candidate-hold', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const { permanentStudentKey, studentId, isWithheld, withholdReason } = req.body;
        const targetKey = String(permanentStudentKey || studentId || '').trim().toUpperCase();
        if (!targetKey) return res.status(400).json({ error: 'permanentStudentKey or studentId required' });

        const batch = await getBatchByKey(semesterCode);
        if (!batch) return res.status(404).json({ error: 'Result batch not found' });

        let updatedRow = null;
        const nextResults = (batch.studentResults || []).map(sr => {
            if (String(sr.permanentStudentKey || sr.studentId).toUpperCase() === targetKey || String(sr.studentId).toUpperCase() === targetKey) {
                updatedRow = {
                    ...sr,
                    isWithheld: Boolean(isWithheld),
                    withholdReason: Boolean(isWithheld) ? (String(withholdReason || 'Result withheld by Examination Cell.').trim()) : ''
                };
                return updatedRow;
            }
            return sr;
        });

        if (!updatedRow) return res.status(404).json({ error: 'Candidate not found in result batch' });

        const savedBatch = await saveBatchDoc({ ...batch, studentResults: nextResults });
        if (savedBatch.status === 'published') {
            await syncBatchToPersistentArchive(savedBatch);
        }
        await logSystemAction('admin', 'RESULT_CANDIDATE_HOLD', `${isWithheld ? 'Withheld' : 'Released'} result for ${targetKey} in ${semesterCode}`, 'info');
        return res.json({ success: true, studentResult: updatedRow, batch: savedBatch });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/archive-semester-transition', requireAdmin, async (req, res) => {
    try {
        const semesterCode = String(req.body?.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const batch = await getBatchByKey(semesterCode);
        if (!batch || batch.status !== 'published') {
            return res.status(409).json({
                error: `Semester ${semesterCode} cannot be marked archived before its declared results batch is published.`
            });
        }
        await syncBatchToPersistentArchive(batch);
        if (useArchiveMongoDb()) {
            await ArchiveSemesterModel.updateOne(
                { semesterCode },
                { $set: { isArchived: true, archivedAt: new Date() } }
            );
        } else {
            const arch = getArchiveJSONData();
            const sem = (arch.semesters || []).find(s => s.semesterCode === semesterCode);
            if (sem) {
                sem.isArchived = true;
                sem.archivedAt = new Date().toISOString();
                saveArchiveJSONData(arch);
            }
        }
        const transcripts = await listTranscriptsArchive();
        await logSystemAction('admin', 'SEMESTER_ARCHIVED', `Archived ${semesterCode} to persistent transcript vault (${transcripts.length} student transcript records preserved).`, 'info');
        return res.json({
            success: true,
            semesterCode,
            preservedTranscriptsCount: transcripts.length,
            message: `Semester ${semesterCode} safely archived in bics_transcripts_archive. Ready for next semester DB transition.`
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// CANDIDATE RESULTS PORTAL ENDPOINTS (mounted at /api/results)
// =========================================================================

router.get('/my', requireAuth, async (req, res) => {
    try {
        const activeSem = String(req.query.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        let batch = await getBatchByKey(activeSem);
        const nowMs = Date.now();

        let cand = null;
        if (req.user?.role === 'candidate') {
            if (dbState.useMongo) {
                cand = await CandidateModel.findById(req.user.id).lean() ||
                    await CandidateModel.findOne({ studentId: req.user.studentId }).lean();
            } else {
                const db = getJSONData();
                cand = (db.candidates || []).find(c => String(c._id || c.id) === String(req.user.id) || String(c.studentId) === String(req.user.studentId));
            }
        }

        const permKey = cand ? await resolvePermanentStudentKey(cand) : String(req.user?.studentId || '').trim().toUpperCase();
        const transcript = permKey ? await getTranscriptByKey(permKey) : null;

        // If operational batch is scheduled and release timer has elapsed on authoritative server clock, finalize publication now
        if (batch && batch.status === 'scheduled' && batch.resultsReleaseAt && nowMs >= new Date(batch.resultsReleaseAt).getTime()) {
            batch = await saveBatchDoc({
                ...batch,
                status: 'published',
                publishedAt: batch.publishedAt || new Date()
            });
            await syncBatchToPersistentArchive(batch);
            await syncConfigResultFlags({ resultsStatus: 'published', resultsPortalActive: true });
        }

        // Fallback: if batch is absent from active batch query or switched DB, allow viewing declared semester from persistent transcript archive
        let publishedSemFromArchive = null;
        if ((!batch || batch.status === 'draft') && transcript) {
            publishedSemFromArchive = (transcript.semesters || []).find(s => s.semesterCode === activeSem);
        }

        if (!batch && !publishedSemFromArchive) {
            return res.json({
                available: false,
                state: 'pending_verification',
                semesterCode: activeSem,
                serverNow: nowMs
            });
        }

        if (batch && ['draft', 'verified_approved', 'withheld'].includes(batch.status) && !publishedSemFromArchive) {
            return res.json({
                available: false,
                state: batch.status === 'withheld' ? 'withheld_global' : 'pending_verification',
                semesterCode: batch.semesterCode,
                academicTerm: batch.academicTerm,
                serverNow: nowMs
            });
        }

        if (batch && batch.status === 'scheduled') {
            const releaseAtMs = batch.resultsReleaseAt ? new Date(batch.resultsReleaseAt).getTime() : 0;
            if (!releaseAtMs || nowMs < releaseAtMs) {
                // Authoritative server clock gate: strictly omit all marks & course rows prior to release time
                return res.json({
                    available: false,
                    state: 'countdown',
                    semesterCode: batch.semesterCode,
                    academicTerm: batch.academicTerm,
                    resultsReleaseAt: batch.resultsReleaseAt,
                    countdownVisibleToStudents: batch.countdownVisibleToStudents !== false,
                    serverNow: nowMs
                });
            }
        }

        // Locate student's own declared result record via permanent key or archived semester
        let studentRecord = null;
        if (batch && batch.status === 'published') {
            studentRecord = (batch.studentResults || []).find(sr =>
                String(sr.permanentStudentKey || '').toUpperCase() === permKey ||
                (cand?.studentId && String(sr.studentId || '').toUpperCase() === String(cand.studentId).toUpperCase())
            );
        }

        if (!studentRecord && publishedSemFromArchive) {
            studentRecord = {
                permanentStudentKey: permKey,
                studentId: transcript.studentId,
                rollNo: transcript.rollNo,
                candidateName: transcript.candidateName,
                programme: transcript.programme || 'BICS 2026 Regular',
                semester: publishedSemFromArchive.academicTerm,
                semesterCode: publishedSemFromArchive.semesterCode,
                photoUrl: transcript.photoUrl || cand?.registrationData?.photoUrl || '',
                resultRefId: publishedSemFromArchive.resultRefId,
                verificationHash: publishedSemFromArchive.verificationHash,
                isWithheld: Boolean(publishedSemFromArchive.isWithheld),
                withholdReason: publishedSemFromArchive.withholdReason || '',
                courses: publishedSemFromArchive.courses || [],
                semesterSummary: {
                    semesterCode: publishedSemFromArchive.semesterCode,
                    academicTerm: publishedSemFromArchive.academicTerm,
                    creditsRegistered: publishedSemFromArchive.creditsRegistered,
                    creditsEarned: publishedSemFromArchive.creditsEarned,
                    sgpa: publishedSemFromArchive.sgpa,
                    cgpa: transcript.cumulativeCgpa ?? publishedSemFromArchive.sgpa,
                    overallStatus: publishedSemFromArchive.overallStatus
                }
            };
        }

        if (!studentRecord) {
            return res.json({
                available: false,
                state: 'not_found',
                semesterCode: activeSem,
                serverNow: nowMs
            });
        }

        if (studentRecord.isWithheld) {
            return res.json({
                available: false,
                state: 'withheld_candidate',
                semesterCode: studentRecord.semesterCode,
                academicTerm: studentRecord.semester,
                withholdReason: studentRecord.withholdReason || 'Please contact the Examination Cell Office immediately.',
                serverNow: nowMs
            });
        }

        // Strictly abstract internal grading rules/breakups/failResolutionType/40% flags away from Student Portal
        const cleanCourses = (studentRecord.courses || []).map((c, idx) => ({
            srNo: c.srNo || (idx + 1),
            courseCode: c.courseCode,
            courseName: c.courseName,
            totalMarks: Number(Number(c.finalScore || 0).toFixed(2)),
            maxMarks: 100,
            grade: c.grade
        }));

        const declarationDate = batch?.publishedAt || batch?.resultsReleaseAt || publishedSemFromArchive?.declaredAt || new Date();

        return res.json({
            available: true,
            state: 'published',
            serverNow: nowMs,
            declarationDate,
            resultRefId: studentRecord.resultRefId,
            verificationHash: studentRecord.verificationHash,
            candidateInfo: {
                name: cand?.name || cand?.registrationData?.preferredName || studentRecord.candidateName,
                studentId: cand?.studentId || studentRecord.studentId,
                rollNo: cand?.rollNo || studentRecord.rollNo || studentRecord.studentId,
                programme: studentRecord.programme || 'BICS 2026 Regular',
                semester: studentRecord.semester || batch?.academicTerm || activeSem,
                semesterCode: studentRecord.semesterCode || activeSem,
                photoUrl: cand?.registrationData?.photoUrl || studentRecord.photoUrl || ''
            },
            courses: cleanCourses,
            semesterSummary: {
                semester: studentRecord.semesterSummary?.academicTerm || studentRecord.semester || activeSem,
                creditsRegistered: Number(studentRecord.semesterSummary?.creditsRegistered || 0),
                creditsEarned: Number(studentRecord.semesterSummary?.creditsEarned || 0),
                sgpa: Number(studentRecord.semesterSummary?.sgpa || 0),
                cgpa: Number(transcript?.cumulativeCgpa ?? studentRecord.semesterSummary?.cgpa ?? 0),
                overallStatus: studentRecord.semesterSummary?.overallStatus || 'FAIL'
            },
            disclaimer: 'This is a computer-generated result and does not require a physical signature. For any discrepancies, please contact the Examination Office or raise a ticket immediately.'
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/verify/:resultRefId', async (req, res) => {
    try {
        const ref = String(req.params.resultRefId || '').trim().toUpperCase();
        if (!ref) return res.status(400).json({ valid: false, error: 'resultRefId is required' });

        const transcripts = await listTranscriptsArchive();
        for (const tr of transcripts) {
            for (const sem of (tr.semesters || [])) {
                if (String(sem.resultRefId || '').toUpperCase() === ref) {
                    return res.json({
                        valid: true,
                        resultRefId: sem.resultRefId,
                        verificationHash: sem.verificationHash,
                        candidateName: tr.candidateName,
                        studentId: tr.studentId,
                        academicTerm: sem.academicTerm,
                        declaredAt: sem.declaredAt,
                        sgpa: sem.sgpa,
                        cgpa: tr.cumulativeCgpa,
                        overallStatus: sem.overallStatus
                    });
                }
            }
        }
        return res.status(404).json({ valid: false, error: 'Result verification reference not found' });
    } catch (e) {
        return res.status(500).json({ valid: false, error: e.message });
    }
});

module.exports = router;
module.exports.runReadinessAudit = runReadinessAudit;
module.exports.invalidatePendingBatchIfAny = invalidatePendingBatchIfAny;
