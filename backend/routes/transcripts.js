const express = require('express');
const router = express.Router();
const { dbState, getJSONData, saveJSONData } = require('../config/db');
const {
    CandidateModel,
    ConfigModel,
    AcademicMarksLedgerModel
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
    getActiveSemesterCode
} = require('../services/academicArchiveService');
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

function sanitizeTranscriptSemesterForStudent(sem, transcript, portalCfg) {
    const cleanCourses = (sem.courses || []).map((c, idx) => ({
        srNo: c.srNo || (idx + 1),
        courseCode: c.courseCode,
        courseName: c.courseName,
        totalMarks: Number(Number(c.finalScore || 0).toFixed(2)),
        maxMarks: 100,
        grade: c.grade,
        isRepeatAttempt: Boolean(portalCfg.transcriptShowReExamBadge && c.isRepeatAttempt)
    }));
    return {
        semesterCode: sem.semesterCode,
        semesterNumber: Number(sem.semesterNumber || 1),
        academicTerm: sem.academicTerm || sem.semesterCode,
        revision: Number(transcript.transcriptRevision || sem.revision || 1),
        resultRefId: sem.resultRefId,
        declaredAt: sem.declaredAt,
        courses: cleanCourses,
        summary: {
            semester: sem.academicTerm || sem.semesterCode,
            creditsRegistered: Number(sem.creditsRegistered || 0),
            creditsEarned: Number(sem.creditsEarned || 0),
            sgpa: Number(sem.sgpa || 0),
            cgpa: Number(transcript.cumulativeCgpa ?? sem.sgpa ?? 0),
            overallStatus: sem.overallStatus || 'FAIL'
        }
    };
}

// =========================================================================
// CANDIDATE TRANSCRIPTS ENDPOINTS (mounted at /api/transcripts)
// =========================================================================

router.get('/my', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getTranscriptPortalConfig();
        if (!portalCfg.transcriptsPortalActive) {
            return res.json({
                available: false,
                state: 'not_released',
                message: 'Official semester transcripts will be released by the Controller of Examinations after final post-result checks and Re-ESE resolution.'
            });
        }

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

        if (!transcript || !Array.isArray(transcript.semesters) || transcript.semesters.length === 0) {
            return res.json({
                available: false,
                state: 'no_records',
                message: 'No declared semester transcript records found for your profile yet.'
            });
        }

        if (transcript.transcriptWithheld) {
            return res.json({
                available: false,
                state: 'withheld',
                withholdReason: transcript.transcriptWithholdReason || 'Transcript withheld pending administrative clearance.'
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
                state: 'semester_withheld_or_pending',
                message: 'Your semester transcript is currently pending release or clearance.'
            });
        }

        const formattedSemesters = visibleSemesters
            .slice()
            .sort((a, b) => Number(a.semesterNumber || 1) - Number(b.semesterNumber || 1))
            .map(s => sanitizeTranscriptSemesterForStudent(s, transcript, portalCfg));

        return res.json({
            available: true,
            state: 'published',
            issueMode: portalCfg.transcriptIssueMode,
            showReExamBadge: portalCfg.transcriptShowReExamBadge,
            transcriptRefId: transcript.transcriptRefId || formattedSemesters[formattedSemesters.length - 1]?.resultRefId || `TRN-2026-${transcript.studentId}`,
            transcriptRevision: Number(transcript.transcriptRevision || 1),
            transcriptVerificationHash: transcript.transcriptVerificationHash || '',
            candidateInfo: {
                name: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
                studentId: cand?.studentId || transcript.studentId,
                rollNo: cand?.rollNo || transcript.rollNo || transcript.studentId,
                programme: transcript.programme || 'BICS 2026 Regular',
                photoUrl: cand?.registrationData?.photoUrl || transcript.photoUrl || ''
            },
            cumulativeSummary: {
                cumulativeCgpa: Number(transcript.cumulativeCgpa || 0),
                totalCreditsRegistered: Number(transcript.totalCreditsRegistered || 0),
                totalCreditsEarned: Number(transcript.totalCreditsEarned || 0),
                semestersCount: formattedSemesters.length
            },
            semesters: formattedSemesters,
            disclaimer: 'This is a computer-generated transcript issued by the Department of Examination, BICS (Kalyan). Verify via QR code or contact the Examination Office for discrepancies.'
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/my/pdf', requireAuth, async (req, res) => {
    try {
        const portalCfg = await getTranscriptPortalConfig();
        if (!portalCfg.transcriptsPortalActive) {
            return res.status(403).json({ error: 'Transcripts have not been enabled for download by Admin yet.' });
        }

        let cand = null;
        if (dbState.useMongo) {
            cand = await CandidateModel.findById(req.user.id).lean() ||
                await CandidateModel.findOne({ studentId: req.user.studentId }).lean();
        } else {
            const db = getJSONData();
            cand = (db.candidates || []).find(c => String(c._id || c.id) === String(req.user.id) || String(c.studentId) === String(req.user.studentId));
        }
        const permKey = cand ? await resolvePermanentStudentKey(cand) : String(req.user?.studentId || '').trim().toUpperCase();
        const transcript = permKey ? await getTranscriptByKey(permKey) : null;

        if (!transcript || transcript.transcriptWithheld) {
            return res.status(403).json({ error: transcript?.transcriptWithholdReason || 'Transcript unavailable or withheld.' });
        }

        const requestedSem = req.query.semesterCode ? String(req.query.semesterCode).trim().toUpperCase() : null;
        const allowedFilter = portalCfg.transcriptReleasedSemesters;
        const releasedSems = (transcript.semesters || []).filter(s => !s.isWithheld && (allowedFilter.length === 0 || allowedFilter.includes(s.semesterCode)));
        const targetSem = requestedSem
            ? releasedSems.find(s => String(s.semesterCode).toUpperCase() === requestedSem)
            : releasedSems[releasedSems.length - 1];

        if (!targetSem) {
            return res.status(404).json({ error: 'Requested semester transcript is unavailable or not yet released.' });
        }

        const pdfBuffer = await generateSemesterTranscriptPdfBuffer({
            transcript: {
                ...transcript,
                candidateName: cand?.name || cand?.registrationData?.preferredName || transcript.candidateName,
                photoUrl: cand?.registrationData?.photoUrl || transcript.photoUrl || ''
            },
            semester: targetSem,
            issueMode: portalCfg.transcriptIssueMode,
            showReExamBadge: portalCfg.transcriptShowReExamBadge
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="BICS_Transcript_${transcript.studentId}_${targetSem.semesterCode}.pdf"`);
        return res.send(pdfBuffer);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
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
// ADMIN TRANSCRIPT VAULT & RELEASE GOVERNANCE (mounted at /api/admin/transcripts)
// =========================================================================

router.get('/overview', requireAdmin, async (req, res) => {
    try {
        const [portalCfg, semesters, transcripts, regs, repeats] = await Promise.all([
            getTranscriptPortalConfig(),
            listSemesters(),
            listTranscriptsArchive(),
            listReEseRegistrations(),
            listRepeatAssignments()
        ]);

        // Compute readiness advisories for releasing transcripts (e.g. unfinalized Re-ESE entries)
        const pendingReEseEvaluations = regs.reduce((acc, r) => {
            const open = (r.courses || []).filter(c => !['evaluated_pass', 'evaluated_fail', 'absent'].includes(c.registrationStatus)).length;
            return acc + open;
        }, 0);
        const pendingComponentReviewsInReEse = regs.reduce((acc, r) => {
            const p = (r.courses || []).filter(c => c.componentReviewStatus === 'pending_review').length;
            return acc + p;
        }, 0);

        // Check active DB pending counterfoils or open objections if primary DB active
        let openObjections = 0;
        if (dbState.useMongo) {
            const { TestSubmissionModel } = require('../models');
            const subs = await TestSubmissionModel.find({ isDeleted: { $ne: true }, 'objections.status': 'pending' }).select('objections').lean();
            openObjections = subs.reduce((c, s) => c + (s.objections || []).filter(o => o.status === 'pending').length, 0);
        } else {
            const db = getJSONData();
            openObjections = (db.testSubmissions || []).filter(s => !s.isDeleted).reduce((c, s) => c + (s.objections || []).filter(o => o.status === 'pending').length, 0);
        }

        const pendingEligibleReEse = repeats.filter(r => r.obligationType === 'ELIGIBLE_REPEAT_ESE' && r.status === 'pending').length;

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
            transcripts: transcripts.map(t => ({
                permanentStudentKey: t.permanentStudentKey,
                transcriptRefId: t.transcriptRefId || `TRN-2026-${t.studentId}`,
                transcriptRevision: Number(t.transcriptRevision || 1),
                transcriptVerificationHash: t.transcriptVerificationHash || '',
                studentId: t.studentId,
                rollNo: t.rollNo || t.studentId,
                candidateName: t.candidateName,
                programme: t.programme || 'BICS 2026 Regular',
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
            }))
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
        await logSystemAction(req.user?.username || 'admin', 'TRANSCRIPTS_PORTAL_SETTINGS', `Updated Transcript settings: active=${saved.transcriptsPortalActive}, mode=${saved.transcriptIssueMode}`, 'info');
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

router.get('/:permanentStudentKey/pdf', requireAdmin, async (req, res) => {
    try {
        const key = String(req.params.permanentStudentKey || '').trim().toUpperCase();
        const transcript = await getTranscriptByKey(key);
        if (!transcript) return res.status(404).json({ error: 'Transcript record not found' });

        const portalCfg = await getTranscriptPortalConfig();
        const semCode = req.query.semesterCode ? String(req.query.semesterCode).trim().toUpperCase() : null;
        const sems = transcript.semesters || [];
        const targetSem = semCode
            ? sems.find(s => String(s.semesterCode).toUpperCase() === semCode)
            : sems[sems.length - 1];
        if (!targetSem) return res.status(404).json({ error: 'Semester record not found in transcript' });

        const pdfBuffer = await generateSemesterTranscriptPdfBuffer({
            transcript,
            semester: targetSem,
            issueMode: portalCfg.transcriptIssueMode,
            showReExamBadge: portalCfg.transcriptShowReExamBadge
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="BICS_Transcript_${transcript.studentId}_${targetSem.semesterCode}.pdf"`);
        return res.send(pdfBuffer);
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
