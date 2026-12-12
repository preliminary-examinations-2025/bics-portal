const express = require('express');
const router = express.Router();
const {
    dbState,
    getJSONData,
    saveJSONData,
    getArchiveJSONData,
    saveArchiveJSONData
} = require('../config/db');
const {
    ArchiveSemesterModel,
    ArchiveCourseModel,
    ArchiveCourseRepeatAssignmentModel,
    ConfigModel,
    CandidateModel,
    AcademicMarksLedgerModel
} = require('../models');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { logSystemAction } = require('../utils/logger');
const {
    useArchiveMongoDb,
    normalizeCourseDoc,
    ensureCatalogSeeded,
    getActiveSemesterCode,
    listSemesters,
    listCourses,
    listTranscriptsArchive,
    listRepeatAssignments,
    linkOperationalCandidateToArchive,
    getCoursesForCandidate
} = require('../services/academicArchiveService');

// =========================================================================
// CANDIDATE & PORTAL READ ENDPOINTS (mounted at /api/courses)
// =========================================================================

router.get('/semesters', async (req, res) => {
    try {
        const semesters = await listSemesters();
        const activeSemesterCode = await getActiveSemesterCode();
        return res.json({ success: true, activeSemesterCode, semesters });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/active', requireAuth, async (req, res) => {
    try {
        const requestedSem = req.query.semesterCode ? String(req.query.semesterCode).trim() : null;
        const activeSemesterCode = requestedSem || (await getActiveSemesterCode());

        if (req.user?.role === 'candidate') {
            let cand = null;
            if (dbState.useMongo) {
                cand = await CandidateModel.findById(req.user.id).lean() ||
                    await CandidateModel.findOne({ studentId: req.user.studentId }).lean();
            } else {
                const db = getJSONData();
                cand = (db.candidates || []).find(c => String(c._id || c.id) === String(req.user.id) || String(c.studentId) === String(req.user.studentId));
            }
            const courses = await getCoursesForCandidate(cand, activeSemesterCode);
            return res.json({ success: true, activeSemesterCode, courses });
        }

        const courses = await listCourses({ semesterCode: activeSemesterCode });
        return res.json({ success: true, activeSemesterCode, courses });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/catalog', async (req, res) => {
    try {
        const semesterCode = req.query.semesterCode ? String(req.query.semesterCode).trim() : null;
        const includeInactive = req.query.includeInactive === 'true';
        const activeSemesterCode = await getActiveSemesterCode();
        const targetSem = semesterCode || activeSemesterCode;
        const courses = await listCourses({ semesterCode: targetSem, includeInactive });
        return res.json({ success: true, activeSemesterCode, semesterCode: targetSem, courses });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// =========================================================================
// ADMIN MANAGEMENT ENDPOINTS (mounted at /api/admin/courses)
// =========================================================================

router.post('/semesters', requireAdmin, async (req, res) => {
    try {
        await ensureCatalogSeeded();
        const { semesterCode, title, semesterNumber, academicYear, isActive, notes } = req.body;
        const code = String(semesterCode || '').trim().toUpperCase();
        if (!code || !title) {
            return res.status(400).json({ error: 'semesterCode and title are required' });
        }

        let savedSem = null;
        if (useArchiveMongoDb()) {
            if (isActive) {
                await ArchiveSemesterModel.updateMany({}, { $set: { isActive: false } });
            }
            savedSem = await ArchiveSemesterModel.findOneAndUpdate(
                { semesterCode: code },
                {
                    $set: {
                        semesterCode: code,
                        title: String(title).trim(),
                        semesterNumber: Number(semesterNumber || 1),
                        academicYear: String(academicYear || '2026').trim(),
                        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
                        notes: String(notes || '')
                    }
                },
                { upsert: true, new: true }
            ).lean();
        } else {
            const arch = getArchiveJSONData();
            arch.semesters = arch.semesters || [];
            if (isActive) {
                arch.semesters.forEach(s => { s.isActive = false; });
            }
            const idx = arch.semesters.findIndex(s => s.semesterCode === code);
            const doc = {
                semesterCode: code,
                title: String(title).trim(),
                semesterNumber: Number(semesterNumber || 1),
                academicYear: String(academicYear || '2026').trim(),
                isActive: isActive !== undefined ? Boolean(isActive) : (idx !== -1 ? Boolean(arch.semesters[idx].isActive) : false),
                isArchived: idx !== -1 ? Boolean(arch.semesters[idx].isArchived) : false,
                notes: String(notes || '')
            };
            if (idx !== -1) arch.semesters[idx] = { ...arch.semesters[idx], ...doc };
            else arch.semesters.push(doc);
            saveArchiveJSONData(arch);
            savedSem = doc;
        }

        if (isActive) {
            if (dbState.useMongo) {
                await ConfigModel.updateOne({}, { $set: { activeSemesterCode: code, resultsAcademicTerm: String(title).trim() } });
            } else {
                const db = getJSONData();
                db.config = db.config || {};
                db.config.activeSemesterCode = code;
                db.config.resultsAcademicTerm = String(title).trim();
                saveJSONData(db);
            }
        }

        await logSystemAction('admin', 'SEMESTER_SAVED', `Configured semester ${code} ("${title}")`, 'info');
        return res.json({ success: true, semester: savedSem });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/semesters/activate/:semesterCode', requireAdmin, async (req, res) => {
    try {
        await ensureCatalogSeeded();
        const code = String(req.params.semesterCode || '').trim().toUpperCase();
        let targetSem = null;

        if (useArchiveMongoDb()) {
            targetSem = await ArchiveSemesterModel.findOne({ semesterCode: code }).lean();
            if (!targetSem) return res.status(404).json({ error: `Semester ${code} not found` });
            await ArchiveSemesterModel.updateMany({}, { $set: { isActive: false } });
            targetSem = await ArchiveSemesterModel.findOneAndUpdate(
                { semesterCode: code },
                { $set: { isActive: true } },
                { new: true }
            ).lean();
        } else {
            const arch = getArchiveJSONData();
            targetSem = (arch.semesters || []).find(s => s.semesterCode === code);
            if (!targetSem) return res.status(404).json({ error: `Semester ${code} not found` });
            arch.semesters.forEach(s => { s.isActive = (s.semesterCode === code); });
            saveArchiveJSONData(arch);
        }

        if (dbState.useMongo) {
            await ConfigModel.updateOne({}, { $set: { activeSemesterCode: code, resultsAcademicTerm: targetSem.title } });
        } else {
            const db = getJSONData();
            db.config = db.config || {};
            db.config.activeSemesterCode = code;
            db.config.resultsAcademicTerm = targetSem.title;
            saveJSONData(db);
        }

        await logSystemAction('admin', 'SEMESTER_ACTIVATED', `Activated semester ${code} ("${targetSem.title}")`, 'info');
        return res.json({ success: true, activeSemesterCode: code, semester: targetSem });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/', requireAdmin, async (req, res) => {
    try {
        await ensureCatalogSeeded();
        const {
            courseCode,
            courseName,
            semesterCode,
            courseType,
            credits,
            taMaxWeight,
            mstMaxWeight,
            eseMaxWeight,
            passingScore,
            componentMinPercent,
            examMode,
            kataTrack,
            order,
            isActive
        } = req.body;

        const cleanCode = String(courseCode || req.body.code || '').trim().toUpperCase();
        const cleanName = String(courseName || req.body.name || '').trim();
        const cleanSem = String(semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const resolvedType = String(courseType || req.body.type || 'theory').toLowerCase() === 'lab' ? 'lab' : 'theory';

        if (!cleanCode || !cleanName) {
            return res.status(400).json({ error: 'courseCode and courseName are required' });
        }

        const payload = {
            courseCode: cleanCode,
            courseName: cleanName,
            semesterCode: cleanSem,
            courseType: resolvedType,
            credits: Number(credits ?? (resolvedType === 'lab' ? 2 : 4)),
            taMaxWeight: Number(taMaxWeight ?? (resolvedType === 'lab' ? 40 : 20)),
            mstMaxWeight: Number(mstMaxWeight ?? (resolvedType === 'lab' ? 20 : 30)),
            eseMaxWeight: Number(eseMaxWeight ?? (resolvedType === 'lab' ? 40 : 50)),
            passingScore: Number(passingScore ?? 60),
            componentMinPercent: Number(componentMinPercent ?? 40),
            examMode: examMode || (resolvedType === 'lab' ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)'),
            kataTrack: kataTrack || 'none',
            order: Number(order ?? 99),
            isActive: isActive !== undefined ? Boolean(isActive) : true
        };

        let savedCourse = null;
        if (useArchiveMongoDb()) {
            savedCourse = await ArchiveCourseModel.findOneAndUpdate(
                { courseCode: cleanCode, semesterCode: cleanSem },
                { $set: payload },
                { upsert: true, new: true }
            ).lean();
            // Keep existing operational ledger course metadata aligned
            await AcademicMarksLedgerModel.updateMany(
                { courseCode: cleanCode },
                {
                    $set: {
                        courseName: cleanName,
                        courseType: resolvedType,
                        semesterCode: cleanSem,
                        credits: payload.credits,
                        taMaxWeight: payload.taMaxWeight,
                        mstMaxWeight: payload.mstMaxWeight,
                        eseMaxWeight: payload.eseMaxWeight
                    }
                }
            ).catch(() => {});
        } else {
            const arch = getArchiveJSONData();
            arch.courses = arch.courses || [];
            const idx = arch.courses.findIndex(c => c.courseCode === cleanCode && c.semesterCode === cleanSem);
            const normalized = normalizeCourseDoc(payload);
            if (idx !== -1) arch.courses[idx] = { ...arch.courses[idx], ...normalized };
            else arch.courses.push(normalized);
            saveArchiveJSONData(arch);
            savedCourse = normalized;
        }

        await logSystemAction('admin', 'COURSE_SAVED', `Saved course ${cleanCode} (${cleanName}, ${payload.credits} cr, ${resolvedType}) in ${cleanSem}`, 'info');
        return res.json({ success: true, course: normalizeCourseDoc(savedCourse) });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.delete('/:courseCode', requireAdmin, async (req, res) => {
    try {
        const cleanCode = String(req.params.courseCode || '').trim().toUpperCase();
        const semesterCode = String(req.query.semesterCode || (await getActiveSemesterCode())).trim().toUpperCase();
        const hardDelete = req.query.force === 'true';

        if (useArchiveMongoDb()) {
            if (hardDelete) {
                await ArchiveCourseModel.deleteOne({ courseCode: cleanCode, semesterCode });
            } else {
                await ArchiveCourseModel.updateOne({ courseCode: cleanCode, semesterCode }, { $set: { isActive: false } });
            }
        } else {
            const arch = getArchiveJSONData();
            arch.courses = arch.courses || [];
            if (hardDelete) {
                arch.courses = arch.courses.filter(c => !(c.courseCode === cleanCode && c.semesterCode === semesterCode));
            } else {
                const target = arch.courses.find(c => c.courseCode === cleanCode && c.semesterCode === semesterCode);
                if (target) target.isActive = false;
            }
            saveArchiveJSONData(arch);
        }

        await logSystemAction('admin', 'COURSE_UPDATED', `${hardDelete ? 'Removed' : 'Deactivated'} course ${cleanCode} in ${semesterCode}`, 'info');
        return res.json({ success: true });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/repeat-obligations', requireAdmin, async (req, res) => {
    try {
        const targetSemesterCode = req.query.targetSemesterCode ? String(req.query.targetSemesterCode).trim().toUpperCase() : await getActiveSemesterCode();
        const assignments = await listRepeatAssignments({});
        const transcripts = await listTranscriptsArchive();

        // Also surface any REPEAT_COURSE or ELIGIBLE_REPEAT_ESE courses from historical transcripts not yet assigned
        const historicalFailures = [];
        transcripts.forEach(tr => {
            (tr.semesters || []).forEach(sem => {
                (sem.courses || []).forEach(c => {
                    if (c.status === 'FAIL') {
                        historicalFailures.push({
                            permanentStudentKey: tr.permanentStudentKey,
                            studentId: tr.studentId,
                            rollNo: tr.rollNo,
                            candidateName: tr.candidateName,
                            courseCode: c.courseCode,
                            courseName: c.courseName,
                            courseType: c.courseType,
                            credits: c.credits,
                            originSemesterCode: sem.semesterCode,
                            finalScore: c.finalScore,
                            grade: c.grade,
                            failResolutionType: c.failResolutionType || (c.courseType === 'lab' ? 'REPEAT_COURSE' : 'REPEAT_COURSE'),
                            reevaluationEligible: Boolean(c.reevaluationEligible)
                        });
                    }
                });
            });
        });

        return res.json({
            success: true,
            targetSemesterCode,
            assignments,
            historicalFailures
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/repeat-assignments', requireAdmin, async (req, res) => {
    try {
        const {
            permanentStudentKey,
            studentId,
            rollNo,
            candidateName,
            courseCode,
            courseName,
            courseType,
            credits,
            originSemesterCode,
            targetSemesterCode,
            obligationType,
            status,
            reason,
            notes
        } = req.body;

        const permKey = String(permanentStudentKey || studentId || '').trim().toUpperCase();
        const cleanCourse = String(courseCode || '').trim().toUpperCase();
        const cleanOrigin = String(originSemesterCode || 'SEM-1').trim().toUpperCase();
        const cleanTarget = String(targetSemesterCode || (await getActiveSemesterCode())).trim().toUpperCase();

        if (!permKey || !cleanCourse) {
            return res.status(400).json({ error: 'permanentStudentKey/studentId and courseCode are required' });
        }

        const doc = {
            permanentStudentKey: permKey,
            studentId: String(studentId || permKey).trim(),
            rollNo: String(rollNo || studentId || '').trim(),
            candidateName: String(candidateName || 'Candidate').trim(),
            courseCode: cleanCourse,
            courseName: String(courseName || cleanCourse).trim(),
            courseType: String(courseType || (cleanCourse.endsWith('L') ? 'lab' : 'theory')).toLowerCase() === 'lab' ? 'lab' : 'theory',
            credits: Number(credits ?? (cleanCourse.endsWith('L') ? 2 : 4)),
            originSemesterCode: cleanOrigin,
            targetSemesterCode: cleanTarget,
            obligationType: obligationType || 'REPEAT_COURSE',
            status: status || 'assigned',
            reason: String(reason || '').trim(),
            notes: String(notes || '').trim(),
            assignedBy: req.user?.username || 'admin',
            assignedAt: new Date()
        };

        let saved = null;
        if (useArchiveMongoDb()) {
            saved = await ArchiveCourseRepeatAssignmentModel.findOneAndUpdate(
                { permanentStudentKey: permKey, courseCode: cleanCourse, originSemesterCode: cleanOrigin },
                { $set: doc },
                { upsert: true, new: true }
            ).lean();
        } else {
            const arch = getArchiveJSONData();
            arch.repeatAssignments = arch.repeatAssignments || [];
            const idx = arch.repeatAssignments.findIndex(r =>
                String(r.permanentStudentKey).toUpperCase() === permKey &&
                String(r.courseCode).toUpperCase() === cleanCourse &&
                String(r.originSemesterCode).toUpperCase() === cleanOrigin
            );
            const idVal = idx !== -1 ? arch.repeatAssignments[idx]._id : `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
            saved = { _id: idVal, ...doc };
            if (idx !== -1) arch.repeatAssignments[idx] = saved;
            else arch.repeatAssignments.push(saved);
            saveArchiveJSONData(arch);
        }

        await logSystemAction('admin', 'REPEAT_COURSE_ASSIGNED', `Assigned ${cleanCourse} (${doc.obligationType}, status: ${doc.status}) to ${permKey} for ${cleanTarget}`, 'info');
        return res.json({ success: true, assignment: saved });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.delete('/repeat-assignments/:id', requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        if (useArchiveMongoDb()) {
            await ArchiveCourseRepeatAssignmentModel.deleteOne({ _id: id });
        } else {
            const arch = getArchiveJSONData();
            arch.repeatAssignments = (arch.repeatAssignments || []).filter(r => String(r._id) !== String(id));
            saveArchiveJSONData(arch);
        }
        return res.json({ success: true });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.get('/archive-links', requireAdmin, async (req, res) => {
    try {
        let candidates = [];
        if (dbState.useMongo) {
            candidates = await CandidateModel.find()
                .select('studentId rollNo name username archiveStudentKey registrationData.preferredName registrationData.collegeEmail registrationData.personalEmail registrationData.personalPhone')
                .lean();
        } else {
            candidates = getJSONData().candidates || [];
        }
        const transcripts = await listTranscriptsArchive();

        const rows = candidates.map(c => {
            const cid = String(c._id || c.id || '');
            const cEmail = String(c.registrationData?.collegeEmail || c.registrationData?.personalEmail || '').toLowerCase().trim();
            const cUser = String(c.username || '').toLowerCase().trim();
            const cName = String(c.name || c.registrationData?.preferredName || '').toLowerCase().trim();
            const linkedKey = String(c.archiveStudentKey || '').trim().toUpperCase();

            const linkedTranscript = linkedKey
                ? transcripts.find(t => String(t.permanentStudentKey).toUpperCase() === linkedKey)
                : transcripts.find(t => {
                    const al = t.aliases || {};
                    return (
                        String(t.studentId).toUpperCase() === String(c.studentId || '').toUpperCase() ||
                        (al.usernames || []).includes(cUser) ||
                        (cEmail && (al.emails || []).includes(cEmail)) ||
                        (al.operationalCandidateIds || []).includes(cid)
                    );
                });

            const suggestedMatches = linkedTranscript ? [] : transcripts.filter(t => {
                const tName = String(t.candidateName || '').toLowerCase().trim();
                return tName && cName && tName === cName;
            }).map(t => ({
                permanentStudentKey: t.permanentStudentKey,
                studentId: t.studentId,
                candidateName: t.candidateName,
                semestersCount: (t.semesters || []).length
            }));

            return {
                candidateId: cid,
                studentId: c.studentId || '',
                rollNo: c.rollNo || '',
                username: c.username || '',
                name: c.name || c.registrationData?.preferredName || 'Candidate',
                email: cEmail,
                archiveStudentKey: linkedKey || linkedTranscript?.permanentStudentKey || '',
                isExplicitlyLinked: Boolean(linkedKey),
                semestersCount: linkedTranscript ? (linkedTranscript.semesters || []).length : 0,
                cumulativeCgpa: linkedTranscript ? (linkedTranscript.cumulativeCgpa || 0) : null,
                suggestedMatches
            };
        });

        return res.json({
            success: true,
            candidates: rows,
            archiveTranscripts: transcripts.map(t => ({
                permanentStudentKey: t.permanentStudentKey,
                studentId: t.studentId,
                rollNo: t.rollNo,
                candidateName: t.candidateName,
                cumulativeCgpa: t.cumulativeCgpa || 0,
                semestersCount: (t.semesters || []).length
            }))
        });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

router.post('/archive-links/link', requireAdmin, async (req, res) => {
    try {
        const { candidateId, permanentStudentKey } = req.body;
        if (!candidateId || !permanentStudentKey) {
            return res.status(400).json({ error: 'candidateId and permanentStudentKey are required' });
        }
        const result = await linkOperationalCandidateToArchive(candidateId, permanentStudentKey);
        await logSystemAction('admin', 'ARCHIVE_CANDIDATE_LINKED', `Linked operational candidate ${candidateId} to persistent archive ${permanentStudentKey}`, 'info');
        return res.json({ success: true, ...result });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

module.exports = router;
