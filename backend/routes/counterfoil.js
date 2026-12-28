const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { CounterfoilSubmissionModel, AcademicMarksLedgerModel, CandidateModel, ConfigModel } = require('../models');
const { dbState, getJSONData, saveJSONData } = require('../config/db');
const { DEFAULT_ACADEMIC_COURSES } = require('../config/constants');
const { logSystemAction } = require('../utils/logger');
const { calculateMarksLedgerEntry } = require('../utils/scoreCalculator');
const { getCourseByCode, getActiveSemesterCode } = require('../services/academicArchiveService');
const { requireAuth, requireAdmin, requireOwnerOrAdmin } = require('../middleware/auth');

function escapeRegExp(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeSemester(sem) {
    return String(sem || 'SEM-1').trim().toUpperCase() || 'SEM-1';
}

async function resolveCandidateIdentity(hints = []) {
    const cleanHints = hints
        .map(h => (h === undefined || h === null ? '' : String(h).trim()))
        .filter(Boolean);

    if (cleanHints.length === 0) {
        return { candidate: null, candidateObjId: '', studentId: '', studentName: '' };
    }

    let cand = null;
    if (dbState.useMongo) {
        for (const h of cleanHints) {
            if (mongoose.Types.ObjectId.isValid(h)) {
                cand = await CandidateModel.findById(h)
                    .select('studentId rollNo username name registrationData.studentId registrationData.fullName registrationData.preferredName')
                    .lean();
                if (cand) break;
            }
        }
        if (!cand) {
            const orConds = [];
            for (const h of cleanHints) {
                const rx = new RegExp(`^${escapeRegExp(h)}$`, 'i');
                orConds.push({ studentId: rx }, { username: rx }, { rollNo: rx }, { 'registrationData.studentId': rx });
            }
            if (orConds.length > 0) {
                cand = await CandidateModel.findOne({ $or: orConds })
                    .select('studentId rollNo username name registrationData.studentId registrationData.fullName registrationData.preferredName')
                    .lean();
            }
        }
    } else {
        const db = getJSONData();
        const list = db.candidates || [];
        cand = list.find(c => {
            const cIds = [c._id, c.id, c.studentId, c.rollNo, c.username, c.registrationData?.studentId]
                .filter(Boolean)
                .map(v => String(v).trim().toUpperCase());
            return cleanHints.some(h => cIds.includes(h.toUpperCase()));
        }) || null;
    }

    if (cand) {
        const resolvedSid = String(
            cand.studentId || cand.registrationData?.studentId || cand.rollNo || cand.username || cand._id || cand.id || ''
        ).trim().toUpperCase();
        const resolvedName = String(
            cand.registrationData?.preferredName || cand.name || cand.registrationData?.fullName || cand.username || 'Candidate'
        ).trim();
        return {
            candidate: cand,
            candidateObjId: String(cand._id || cand.id || ''),
            studentId: resolvedSid,
            studentName: resolvedName
        };
    }

    // Fallback when no candidate record matches (keep non-ObjectId hint first)
    const academicHint = cleanHints.find(h => !mongoose.Types.ObjectId.isValid(h)) || cleanHints[0];
    return {
        candidate: null,
        candidateObjId: cleanHints.find(h => mongoose.Types.ObjectId.isValid(h)) || '',
        studentId: String(academicHint).trim().toUpperCase(),
        studentName: ''
    };
}

// 1. Get student's counterfoil submissions (accepts BICS ObjectID, Mongo ObjectId, or candidate studentId)
router.get(['/counterfoil/my-submissions/:id', '/counterfoil/my-submissions/:studentId'], requireAuth, requireOwnerOrAdmin(req => req.params.id || req.params.studentId), async (req, res) => {
    const targetId = req.params.id || req.params.studentId;
    const requestedSem = req.query.semesterCode ? normalizeSemester(req.query.semesterCode) : null;
    try {
        const identity = await resolveCandidateIdentity([
            targetId,
            req.user?.studentId,
            req.user?.id,
            req.user?.username
        ]);

        const matchKeys = Array.from(new Set([
            identity.studentId,
            identity.candidateObjId,
            targetId
        ].filter(Boolean).map(v => String(v).trim().toUpperCase())));

        if (dbState.useMongo) {
            const orQuery = matchKeys.map(k => ({
                studentId: new RegExp(`^${escapeRegExp(k)}$`, 'i')
            }));
            if (identity.candidateObjId) {
                orQuery.push({ candidateId: identity.candidateObjId });
            }
            const submissions = await CounterfoilSubmissionModel.find(
                orQuery.length > 0 ? { $or: orQuery } : { studentId: '__NONE__' }
            ).sort({ submittedAt: -1 }).lean();

            const filtered = requestedSem
                ? submissions.filter(s => normalizeSemester(s.semesterCode) === requestedSem)
                : submissions;
            return res.json(filtered);
        } else {
            const db = getJSONData();
            db.counterfoilSubmissions = db.counterfoilSubmissions || [];
            const submissions = db.counterfoilSubmissions
                .filter(s => {
                    const cfSid = String(s.studentId || '').trim().toUpperCase();
                    const cfCid = String(s.candidateId || '').trim().toUpperCase();
                    const idMatch = matchKeys.includes(cfSid) || (cfCid && matchKeys.includes(cfCid));
                    if (!idMatch) return false;
                    if (requestedSem && normalizeSemester(s.semesterCode) !== requestedSem) return false;
                    return true;
                })
                .sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
            return res.json(submissions);
        }
    } catch (e) {
        console.error("Counterfoil fetch error:", e);
        return res.status(500).json({ error: e.message });
    }
});

// 2. Submit or update student counterfoil
router.post('/counterfoil/submit', requireAuth, async (req, res) => {
    const { candidateId, studentId, studentName, courseCode, courseName, examType, examinationName, questionMarks, semesterCode } = req.body;
    if ((!studentId && !candidateId) || !courseCode || !examType || !questionMarks || !Array.isArray(questionMarks)) {
        return res.status(400).json({ error: "Missing required counterfoil fields." });
    }

    if (!['midsem', 'endsem'].includes(examType)) {
        return res.status(400).json({ error: "Invalid examType. Must be 'midsem' or 'endsem'." });
    }

    if (req.user && req.user.role !== 'admin') {
        const allowedIds = [String(req.user.id || ''), String(req.user.studentId || ''), String(req.user.username || '')]
            .filter(Boolean)
            .map(v => v.trim().toUpperCase());
        const reqIds = [studentId, candidateId].filter(Boolean).map(v => String(v).trim().toUpperCase());
        if (!reqIds.some(r => allowedIds.includes(r))) {
            return res.status(403).json({ error: "403 Forbidden: You do not have permission to submit counterfoil on behalf of another candidate." });
        }
    }

    try {
        // Server-side enforcement of counterfoilActive system gate
        let sysConf = null;
        if (dbState.useMongo) {
            sysConf = await ConfigModel.findOne().select('counterfoilActive').lean();
        } else {
            sysConf = (getJSONData().config || null);
        }
        if (sysConf && sysConf.counterfoilActive === false && req.user?.role !== 'admin') {
            return res.status(403).json({ error: "Counterfoil Marks Entry is currently closed by the Examination Department." });
        }

        // Validate question-wise marks strictly against exam mode rules
        const expectedQCount = examType === 'midsem' ? 4 : 5;
        const expectedMaxPerQ = examType === 'midsem' ? 10 : 20;
        if (questionMarks.length !== expectedQCount) {
            return res.status(400).json({
                error: `Expected ${expectedQCount} question entries for ${examType === 'midsem' ? 'MST (Mid-Semester)' : 'ESE (End-Semester)'}.`
            });
        }

        const sanitizedQuestions = [];
        let totalObtained = 0;
        let totalMax = 0;
        for (let i = 0; i < expectedQCount; i++) {
            const q = questionMarks[i] || {};
            const qNo = Number(q.questionNo || (i + 1));
            const rawVal = q.obtainedMarks;
            if (rawVal === '' || rawVal === null || rawVal === undefined) {
                return res.status(400).json({ error: `Missing marks for Question Q${qNo}.` });
            }
            const numVal = Number(rawVal);
            if (!Number.isFinite(numVal) || numVal < 0 || numVal > expectedMaxPerQ) {
                return res.status(400).json({
                    error: `Invalid marks for Question Q${qNo}. Allowed range is 0 to ${expectedMaxPerQ}.`
                });
            }
            const cleanObtained = Math.round(numVal * 100) / 100;
            sanitizedQuestions.push({
                questionNo: qNo,
                obtainedMarks: cleanObtained,
                maxMarks: expectedMaxPerQ
            });
            totalObtained += cleanObtained;
            totalMax += expectedMaxPerQ;
        }
        totalObtained = Math.round(totalObtained * 100) / 100;

        // Resolve canonical academic studentId (e.g. 2025001) rather than ObjectId/bicsId
        const hintOrder = [];
        if (req.user?.role !== 'admin') {
            if (req.user?.studentId) hintOrder.push(req.user.studentId);
            if (req.user?.id) hintOrder.push(req.user.id);
        }
        if (studentId) hintOrder.push(studentId);
        if (candidateId) hintOrder.push(candidateId);

        const identity = await resolveCandidateIdentity(hintOrder);
        const sId = identity.studentId || String(studentId || candidateId).trim().toUpperCase();
        const cId = identity.candidateObjId || (candidateId ? String(candidateId).trim() : '');
        const resolvedName = String(studentName || identity.studentName || 'Candidate').trim();

        const cCode = String(courseCode).trim().toUpperCase();
        const targetSemester = normalizeSemester(semesterCode || (await getActiveSemesterCode()));
        const dynamicCourse = await getCourseByCode(cCode, targetSemester);
        const defaultCourse = DEFAULT_ACADEMIC_COURSES.find(c => c.code === cCode);
        const resolvedCourseName = String(dynamicCourse?.courseName || dynamicCourse?.name || defaultCourse?.name || courseName || cCode).trim();

        let submission;
        if (dbState.useMongo) {
            const semQuery = targetSemester === 'SEM-1'
                ? { $or: [{ semesterCode: 'SEM-1' }, { semesterCode: { $exists: false } }, { semesterCode: '' }, { semesterCode: null }] }
                : { semesterCode: targetSemester };

            const idMatchOr = [{ studentId: new RegExp(`^${escapeRegExp(sId)}$`, 'i') }];
            if (cId) {
                idMatchOr.push({ candidateId: cId }, { studentId: new RegExp(`^${escapeRegExp(cId)}$`, 'i') });
            }

            submission = await CounterfoilSubmissionModel.findOne({
                courseCode: cCode,
                examType,
                $and: [{ $or: idMatchOr }, semQuery]
            });

            if (submission) {
                if (submission.status === 'approved') {
                    return res.status(400).json({ error: "Counterfoil for this course has already been approved by admin and cannot be modified." });
                }
                submission.candidateId = cId || submission.candidateId;
                submission.studentId = sId;
                submission.studentName = resolvedName || submission.studentName;
                submission.courseName = resolvedCourseName || submission.courseName;
                submission.semesterCode = targetSemester;
                submission.examinationName = examinationName || submission.examinationName;
                submission.questionMarks = sanitizedQuestions;
                submission.totalObtained = totalObtained;
                submission.totalMax = totalMax;
                submission.status = 'pending_approval';
                submission.adminRemarks = '';
                submission.approvedAt = null;
                submission.submittedAt = new Date();
                await submission.save();
            } else {
                submission = new CounterfoilSubmissionModel({
                    candidateId: cId,
                    studentId: sId,
                    studentName: resolvedName || "Candidate",
                    courseCode: cCode,
                    courseName: resolvedCourseName || cCode,
                    semesterCode: targetSemester,
                    examType,
                    examinationName: examinationName || (examType === 'midsem' ? 'Mid Semester Examination 2026' : 'End Semester Examination 2026'),
                    questionMarks: sanitizedQuestions,
                    totalObtained,
                    totalMax,
                    status: 'pending_approval',
                    submittedAt: new Date()
                });
                await submission.save();
            }
        } else {
            const db = getJSONData();
            db.counterfoilSubmissions = db.counterfoilSubmissions || [];
            const idx = db.counterfoilSubmissions.findIndex(s => {
                const sCodeMatch = String(s.courseCode || '').trim().toUpperCase() === cCode && s.examType === examType;
                if (!sCodeMatch) return false;
                if (normalizeSemester(s.semesterCode) !== targetSemester) return false;
                const cfSid = String(s.studentId || '').trim().toUpperCase();
                return cfSid === sId || (cId && (cfSid === cId.toUpperCase() || String(s.candidateId || '') === cId));
            });
            if (idx !== -1) {
                if (db.counterfoilSubmissions[idx].status === 'approved') {
                    return res.status(400).json({ error: "Counterfoil for this course has already been approved by admin and cannot be modified." });
                }
                db.counterfoilSubmissions[idx].candidateId = cId || db.counterfoilSubmissions[idx].candidateId;
                db.counterfoilSubmissions[idx].studentId = sId;
                db.counterfoilSubmissions[idx].studentName = resolvedName || db.counterfoilSubmissions[idx].studentName;
                db.counterfoilSubmissions[idx].courseName = resolvedCourseName || db.counterfoilSubmissions[idx].courseName;
                db.counterfoilSubmissions[idx].semesterCode = targetSemester;
                db.counterfoilSubmissions[idx].examinationName = examinationName || db.counterfoilSubmissions[idx].examinationName;
                db.counterfoilSubmissions[idx].questionMarks = sanitizedQuestions;
                db.counterfoilSubmissions[idx].totalObtained = totalObtained;
                db.counterfoilSubmissions[idx].totalMax = totalMax;
                db.counterfoilSubmissions[idx].status = 'pending_approval';
                db.counterfoilSubmissions[idx].adminRemarks = '';
                db.counterfoilSubmissions[idx].approvedAt = null;
                db.counterfoilSubmissions[idx].submittedAt = new Date().toISOString();
                submission = db.counterfoilSubmissions[idx];
            } else {
                submission = {
                    _id: "counterfoil_" + Date.now(),
                    candidateId: cId,
                    studentId: sId,
                    studentName: resolvedName || "Candidate",
                    courseCode: cCode,
                    courseName: resolvedCourseName || cCode,
                    semesterCode: targetSemester,
                    examType,
                    examinationName: examinationName || (examType === 'midsem' ? 'Mid Semester Examination 2026' : 'End Semester Examination 2026'),
                    questionMarks: sanitizedQuestions,
                    totalObtained,
                    totalMax,
                    status: 'pending_approval',
                    submittedAt: new Date().toISOString()
                };
                db.counterfoilSubmissions.push(submission);
            }
            saveJSONData(db);
        }

        await logSystemAction(
            sId,
            'COUNTERFOIL_SUBMITTED',
            `Student ${sId} submitted counterfoil for ${cCode} (${targetSemester} / ${examType}): ${totalObtained}/${totalMax}`,
            'info'
        );

        return res.json({ success: true, submission });
    } catch (e) {
        console.error("Counterfoil submit error:", e);
        return res.status(500).json({ error: e.message });
    }
});

// 3. Admin: list all counterfoil submissions
router.get('/admin/counterfoil/list', requireAdmin, async (req, res) => {
    const requestedSem = req.query.semesterCode ? normalizeSemester(req.query.semesterCode) : null;
    try {
        if (dbState.useMongo) {
            const submissions = await CounterfoilSubmissionModel.find().sort({ submittedAt: -1 }).lean();
            const filtered = requestedSem
                ? submissions.filter(s => normalizeSemester(s.semesterCode) === requestedSem)
                : submissions;
            return res.json(filtered);
        } else {
            const db = getJSONData();
            db.counterfoilSubmissions = db.counterfoilSubmissions || [];
            const sorted = [...db.counterfoilSubmissions]
                .filter(s => !requestedSem || normalizeSemester(s.semesterCode) === requestedSem)
                .sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
            return res.json(sorted);
        }
    } catch (e) {
        console.error("Admin counterfoil list error:", e);
        return res.status(500).json({ error: e.message });
    }
});

// 4. Admin: approve or reject counterfoil submission
router.post('/admin/counterfoil/action/:id', requireAdmin, async (req, res) => {
    const { id } = req.params;
    const { status, adminRemarks } = req.body;

    if (!['approved', 'rejected'].includes(status)) {
        return res.status(400).json({ error: "Invalid status parameter. Must be 'approved' or 'rejected'." });
    }

    try {
        let submission;
        if (dbState.useMongo) {
            if (!mongoose.Types.ObjectId.isValid(id)) {
                return res.status(404).json({ error: "Counterfoil submission not found." });
            }
            submission = await CounterfoilSubmissionModel.findById(id);
            if (!submission) {
                return res.status(404).json({ error: "Counterfoil submission not found." });
            }
            // Repair legacy records stored with ObjectId as studentId on action
            if (mongoose.Types.ObjectId.isValid(submission.studentId)) {
                const resolved = await resolveCandidateIdentity([submission.candidateId, submission.studentId]);
                if (resolved.studentId && !mongoose.Types.ObjectId.isValid(resolved.studentId)) {
                    submission.candidateId = submission.candidateId || resolved.candidateObjId || submission.studentId;
                    submission.studentId = resolved.studentId;
                }
            }
            submission.status = status;
            submission.adminRemarks = adminRemarks || '';
            if (status === 'approved') {
                submission.approvedAt = new Date();
            } else {
                submission.approvedAt = null;
            }
            await submission.save();
        } else {
            const db = getJSONData();
            db.counterfoilSubmissions = db.counterfoilSubmissions || [];
            const idx = db.counterfoilSubmissions.findIndex(s => String(s._id) === String(id) || String(s.id) === String(id));
            if (idx === -1) {
                return res.status(404).json({ error: "Counterfoil submission not found." });
            }
            db.counterfoilSubmissions[idx].status = status;
            db.counterfoilSubmissions[idx].adminRemarks = adminRemarks || '';
            if (status === 'approved') {
                db.counterfoilSubmissions[idx].approvedAt = new Date().toISOString();
            } else {
                db.counterfoilSubmissions[idx].approvedAt = null;
            }
            submission = db.counterfoilSubmissions[idx];
            saveJSONData(db);
        }

        try {
            const cCode = String(submission.courseCode || '').trim().toUpperCase();
            const subSem = normalizeSemester(submission.semesterCode);
            const identity = await resolveCandidateIdentity([submission.studentId, submission.candidateId]);
            const matchSet = new Set([
                String(submission.studentId || '').trim().toUpperCase(),
                String(submission.candidateId || '').trim().toUpperCase(),
                String(identity.studentId || '').trim().toUpperCase(),
                String(identity.candidateObjId || '').trim().toUpperCase()
            ].filter(Boolean));
            const examType = submission.examType;
            const dynamicCourse = await getCourseByCode(cCode, subSem);
            const courseDef = dynamicCourse || DEFAULT_ACADEMIC_COURSES.find(c => c.code === cCode) || { type: cCode.endsWith('L') ? 'lab' : 'theory' };
            const approvedScore = status === 'approved' ? Number(submission.totalObtained || 0) : 0;

            if (dbState.useMongo) {
                const ledger = await AcademicMarksLedgerModel.findOne({ courseCode: cCode });
                if (ledger && Array.isArray(ledger.studentMarks)) {
                    let updated = false;
                    ledger.studentMarks.forEach(m => {
                        if (matchSet.has(String(m.studentId || '').toUpperCase().trim())) {
                            if (examType === 'midsem') {
                                m.mstWritten = approvedScore;
                                m.mstWrittenStatus = status;
                            } else if (examType === 'endsem') {
                                m.eseWritten = approvedScore;
                                m.eseWrittenStatus = status;
                            }
                            const recalculated = calculateMarksLedgerEntry(m, courseDef);
                            Object.assign(m, recalculated);
                            updated = true;
                        }
                    });
                    if (updated) await ledger.save();
                }
            } else {
                const db = getJSONData();
                db.academicMarksLedgers = db.academicMarksLedgers || [];
                const ledgerIdx = db.academicMarksLedgers.findIndex(l => l.courseCode === cCode);
                if (ledgerIdx !== -1 && Array.isArray(db.academicMarksLedgers[ledgerIdx].studentMarks)) {
                    db.academicMarksLedgers[ledgerIdx].studentMarks.forEach(m => {
                        if (matchSet.has(String(m.studentId || '').toUpperCase().trim())) {
                            if (examType === 'midsem') {
                                m.mstWritten = approvedScore;
                                m.mstWrittenStatus = status;
                            } else if (examType === 'endsem') {
                                m.eseWritten = approvedScore;
                                m.eseWrittenStatus = status;
                            }
                            const recalculated = calculateMarksLedgerEntry(m, courseDef);
                            Object.assign(m, recalculated);
                        }
                    });
                    saveJSONData(db);
                }
            }
        } catch (syncErr) {
            console.error("Failed to auto-sync counterfoil action to marks ledger:", syncErr);
        }

        await logSystemAction(
            'admin',
            'COUNTERFOIL_ACTION',
            `Admin marked counterfoil ${id} as ${status.toUpperCase()}. Remarks: "${adminRemarks || 'N/A'}"`,
            'info'
        );

        return res.json({ success: true, submission });
    } catch (e) {
        console.error("Admin counterfoil action error:", e);
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
