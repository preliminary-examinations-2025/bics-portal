const crypto = require('crypto');
const {
    dbState,
    getArchiveJSONData,
    saveArchiveJSONData,
    getJSONData
} = require('../config/db');
const { DEFAULT_ACADEMIC_COURSES } = require('../config/constants');
const {
    ArchiveSemesterModel,
    ArchiveCourseModel,
    ArchiveStudentTranscriptModel,
    ArchiveCourseRepeatAssignmentModel,
    ArchiveResultBatchModel,
    ArchiveReEseRegistrationModel,
    ArchiveTranscriptRequestModel,
    ConfigModel,
    CandidateModel
} = require('../models');

const TRANSCRIPT_HMAC_SECRET = process.env.JWT_SECRET || 'bics_transcript_verification_secret_2026';

function computeTranscriptVerificationHash(permKey, revision = 1, semesters = [], cumulativeCgpa = 0) {
    const semSummary = (semesters || [])
        .map(s => `${s.semesterCode}:${s.sgpa}:${(s.courses || []).map(c => `${c.courseCode}=${c.finalScore}:${c.grade}`).join(',')}`)
        .join('|');
    return crypto
        .createHmac('sha256', TRANSCRIPT_HMAC_SECRET)
        .update(`${String(permKey).toUpperCase()}:REV${revision}:${cumulativeCgpa}:${semSummary}`)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();
}

function generateTranscriptRefId(studentId = '') {
    const clean = String(studentId || 'STD').replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase() || 'STD';
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `TRN-2026-${clean}-${rand}`;
}

function useArchiveMongoDb() {
    return Boolean(dbState.useArchiveMongo || (dbState.useMongo && dbState.archiveConnected));
}

function normalizeCourseDoc(c) {
    if (!c) return null;
    const obj = typeof c.toObject === 'function' ? c.toObject() : { ...c };
    const code = String(obj.courseCode || obj.code || '').trim();
    const name = String(obj.courseName || obj.name || code).trim();
    const type = String(obj.courseType || obj.type || (code.endsWith('L') ? 'lab' : 'theory')).toLowerCase() === 'lab' ? 'lab' : 'theory';
    const credits = Number(obj.credits ?? (type === 'lab' ? 2 : 4));
    const taMaxWeight = Number(obj.taMaxWeight ?? (type === 'lab' ? 40 : 20));
    const mstMaxWeight = Number(obj.mstMaxWeight ?? (type === 'lab' ? 20 : 30));
    const eseMaxWeight = Number(obj.eseMaxWeight ?? (type === 'lab' ? 40 : 50));
    return {
        ...obj,
        _id: obj._id || code,
        code,
        courseCode: code,
        name,
        courseName: name,
        type,
        courseType: type,
        credits,
        semesterCode: String(obj.semesterCode || 'SEM-1').trim(),
        taMaxWeight,
        mstMaxWeight,
        eseMaxWeight,
        passingScore: Number(obj.passingScore ?? 60),
        componentMinPercent: Number(obj.componentMinPercent ?? 40),
        examMode: obj.examMode || (type === 'lab' ? 'Online Testing Terminal (OT)' : 'Written Counterfoil (WF)'),
        kataTrack: obj.kataTrack || (code === 'R526CS02L' ? 'shin' : (code === 'R526CS03L' ? 'forma' : 'none')),
        isActive: obj.isActive !== false,
        order: Number(obj.order ?? 99)
    };
}

/**
 * Ensures the persistent archive contains an initial active semester ('SEM-1') and the 6 starter courses
 * if the archive catalog is completely empty. Safe & idempotent across /test -> /sem2 switches.
 */
async function ensureCatalogSeeded() {
    if (useArchiveMongoDb()) {
        const semCount = await ArchiveSemesterModel.countDocuments();
        if (semCount === 0) {
            await ArchiveSemesterModel.create({
                semesterCode: 'SEM-1',
                title: 'Semester I',
                semesterNumber: 1,
                academicYear: '2026',
                isActive: true,
                isArchived: false
            });
        }
        const courseCount = await ArchiveCourseModel.countDocuments();
        if (courseCount === 0) {
            for (const c of DEFAULT_ACADEMIC_COURSES) {
                await ArchiveCourseModel.create({
                    courseCode: c.code,
                    courseName: c.name,
                    semesterCode: c.semesterCode || 'SEM-1',
                    courseType: c.type,
                    credits: c.credits ?? (c.type === 'lab' ? 2 : 4),
                    taMaxWeight: c.taMaxWeight ?? (c.type === 'lab' ? 40 : 20),
                    mstMaxWeight: c.mstMaxWeight ?? (c.type === 'lab' ? 20 : 30),
                    eseMaxWeight: c.eseMaxWeight ?? (c.type === 'lab' ? 40 : 50),
                    passingScore: c.passingScore ?? 60,
                    componentMinPercent: c.componentMinPercent ?? 40,
                    examMode: c.examMode,
                    kataTrack: c.kataTrack || 'none',
                    isActive: true,
                    order: c.order || 1
                }).catch(() => {});
            }
        }
        return;
    }

    const arch = getArchiveJSONData();
    let changed = false;
    if (!Array.isArray(arch.semesters) || arch.semesters.length === 0) {
        arch.semesters = [{
            semesterCode: 'SEM-1',
            title: 'Semester I',
            semesterNumber: 1,
            academicYear: '2026',
            isActive: true,
            isArchived: false
        }];
        changed = true;
    }
    if (!Array.isArray(arch.courses) || arch.courses.length === 0) {
        arch.courses = DEFAULT_ACADEMIC_COURSES.map(c => normalizeCourseDoc(c));
        changed = true;
    }
    if (changed) saveArchiveJSONData(arch);
}

async function getActiveSemesterCode() {
    await ensureCatalogSeeded();
    if (dbState.useMongo) {
        try {
            const cfg = await ConfigModel.findOne().select('activeSemesterCode').lean();
            if (cfg?.activeSemesterCode) return String(cfg.activeSemesterCode).trim();
        } catch {}
    } else {
        const db = getJSONData();
        if (db?.config?.activeSemesterCode) return String(db.config.activeSemesterCode).trim();
    }

    const sems = await listSemesters();
    const active = sems.find(s => s.isActive);
    return active?.semesterCode || sems[0]?.semesterCode || 'SEM-1';
}

async function listSemesters() {
    await ensureCatalogSeeded();
    if (useArchiveMongoDb()) {
        const docs = await ArchiveSemesterModel.find().sort({ semesterNumber: 1, createdAt: 1 }).lean();
        return docs;
    }
    const arch = getArchiveJSONData();
    return [...(arch.semesters || [])].sort((a, b) => Number(a.semesterNumber || 1) - Number(b.semesterNumber || 1));
}

async function listCourses({ semesterCode = null, includeInactive = false } = {}) {
    await ensureCatalogSeeded();
    if (useArchiveMongoDb()) {
        const q = {};
        if (semesterCode && semesterCode !== 'ALL') q.semesterCode = String(semesterCode).trim();
        if (!includeInactive) q.isActive = { $ne: false };
        const docs = await ArchiveCourseModel.find(q).sort({ semesterCode: 1, order: 1, courseCode: 1 }).lean();
        return docs.map(normalizeCourseDoc);
    }
    const arch = getArchiveJSONData();
    return (arch.courses || [])
        .map(normalizeCourseDoc)
        .filter(c => (!semesterCode || semesterCode === 'ALL' || c.semesterCode === String(semesterCode).trim()) && (includeInactive || c.isActive !== false))
        .sort((a, b) => (a.order - b.order) || a.courseCode.localeCompare(b.courseCode));
}

async function getCourseByCode(courseCode, semesterCode = null) {
    const code = String(courseCode || '').trim();
    if (!code) return null;
    const all = await listCourses({ semesterCode: semesterCode || 'ALL', includeInactive: true });
    if (semesterCode) {
        const exact = all.find(c => c.courseCode === code && c.semesterCode === semesterCode);
        if (exact) return exact;
    }
    return all.find(c => c.courseCode === code) || null;
}

/**
 * Resolves a candidate's canonical permanent archive key across username changes and /test -> /sem2 DB switches.
 */
async function resolvePermanentStudentKey(cand) {
    if (!cand) return '';
    if (cand.archiveStudentKey && String(cand.archiveStudentKey).trim()) {
        return String(cand.archiveStudentKey).trim().toUpperCase();
    }

    const candId = String(cand._id || cand.id || '').trim();
    const sId = String(cand.studentId || cand.registrationData?.studentId || '').trim().toUpperCase();
    const rollNo = String(cand.rollNo || '').trim().toUpperCase();
    const username = String(cand.username || '').trim().toLowerCase();
    const email = String(cand.registrationData?.collegeEmail || cand.registrationData?.personalEmail || cand.email || '').trim().toLowerCase();

    if (useArchiveMongoDb()) {
        const orClauses = [];
        if (sId) {
            orClauses.push({ permanentStudentKey: sId }, { studentId: sId }, { 'aliases.studentIds': sId });
        }
        if (rollNo) {
            orClauses.push({ rollNo }, { 'aliases.rollNos': rollNo });
        }
        if (candId) {
            orClauses.push({ 'aliases.operationalCandidateIds': candId });
        }
        if (username) {
            orClauses.push({ 'aliases.usernames': username });
        }
        if (email) {
            orClauses.push({ 'aliases.emails': email });
        }
        if (orClauses.length > 0) {
            const matched = await ArchiveStudentTranscriptModel.findOne({ $or: orClauses })
                .select('permanentStudentKey')
                .lean();
            if (matched?.permanentStudentKey) return matched.permanentStudentKey;
        }
    } else {
        const arch = getArchiveJSONData();
        const matched = (arch.studentTranscripts || []).find(t => {
            const aliases = t.aliases || {};
            return (
                (sId && (String(t.permanentStudentKey).toUpperCase() === sId || String(t.studentId).toUpperCase() === sId || (aliases.studentIds || []).includes(sId))) ||
                (rollNo && (String(t.rollNo || '').toUpperCase() === rollNo || (aliases.rollNos || []).includes(rollNo))) ||
                (candId && (aliases.operationalCandidateIds || []).includes(candId)) ||
                (username && (aliases.usernames || []).includes(username)) ||
                (email && (aliases.emails || []).includes(email))
            );
        });
        if (matched?.permanentStudentKey) return matched.permanentStudentKey;
    }

    return sId || rollNo || candId.toUpperCase();
}

async function listTranscriptsArchive() {
    if (useArchiveMongoDb()) {
        return await ArchiveStudentTranscriptModel.find().lean();
    }
    const arch = getArchiveJSONData();
    return arch.studentTranscripts || [];
}

async function getTranscriptByKey(permanentStudentKey) {
    const key = String(permanentStudentKey || '').trim().toUpperCase();
    if (!key) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveStudentTranscriptModel.findOne({ permanentStudentKey: key }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.studentTranscripts || []).find(t => String(t.permanentStudentKey).toUpperCase() === key) || null;
}

async function upsertTranscriptRecord(record) {
    const key = String(record.permanentStudentKey || record.studentId || '').trim().toUpperCase();
    if (!key) throw new Error('permanentStudentKey is required for archive transcript');

    const existing = await getTranscriptByKey(key);
    const rev = Number(record.transcriptRevision ?? existing?.transcriptRevision ?? 1);
    const refId = record.transcriptRefId || existing?.transcriptRefId || generateTranscriptRefId(record.studentId || key);
    const sems = Array.isArray(record.semesters) ? record.semesters : (existing?.semesters || []);
    const cgpa = Number(record.cumulativeCgpa ?? existing?.cumulativeCgpa ?? 0);
    const verifyHash = computeTranscriptVerificationHash(key, rev, sems, cgpa);

    const payload = {
        ...record,
        permanentStudentKey: key,
        transcriptRefId: refId,
        transcriptRevision: rev,
        transcriptVerificationHash: verifyHash
    };

    if (useArchiveMongoDb()) {
        return await ArchiveStudentTranscriptModel.findOneAndUpdate(
            { permanentStudentKey: key },
            { $set: payload },
            { upsert: true, new: true }
        ).lean();
    }
    const arch = getArchiveJSONData();
    arch.studentTranscripts = arch.studentTranscripts || [];
    const idx = arch.studentTranscripts.findIndex(t => String(t.permanentStudentKey).toUpperCase() === key);
    const updated = { ...payload, updatedAt: new Date().toISOString() };
    if (idx !== -1) arch.studentTranscripts[idx] = { ...arch.studentTranscripts[idx], ...updated };
    else arch.studentTranscripts.push(updated);
    saveArchiveJSONData(arch);
    return updated;
}

async function listRepeatAssignments(filter = {}) {
    if (useArchiveMongoDb()) {
        const q = {};
        if (filter.targetSemesterCode) q.targetSemesterCode = String(filter.targetSemesterCode).trim();
        if (filter.originSemesterCode) q.originSemesterCode = String(filter.originSemesterCode).trim();
        if (filter.permanentStudentKey) q.permanentStudentKey = String(filter.permanentStudentKey).trim().toUpperCase();
        if (filter.courseCode) q.courseCode = String(filter.courseCode).trim();
        return await ArchiveCourseRepeatAssignmentModel.find(q).sort({ createdAt: -1 }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.repeatAssignments || []).filter(r => {
        if (filter.targetSemesterCode && r.targetSemesterCode !== String(filter.targetSemesterCode).trim()) return false;
        if (filter.originSemesterCode && r.originSemesterCode !== String(filter.originSemesterCode).trim()) return false;
        if (filter.permanentStudentKey && String(r.permanentStudentKey).toUpperCase() !== String(filter.permanentStudentKey).trim().toUpperCase()) return false;
        if (filter.courseCode && r.courseCode !== String(filter.courseCode).trim()) return false;
        return true;
    });
}

async function linkOperationalCandidateToArchive(candidateId, permanentStudentKey) {
    const targetKey = String(permanentStudentKey || '').trim().toUpperCase();
    if (!candidateId || !targetKey) throw new Error('candidateId and permanentStudentKey are required');

    let cand = null;
    if (dbState.useMongo) {
        cand = await CandidateModel.findById(candidateId);
        if (!cand) cand = await CandidateModel.findOne({ $or: [{ studentId: candidateId }, { username: candidateId }] });
        if (!cand) throw new Error('Operational candidate not found');
        cand.archiveStudentKey = targetKey;
        await cand.save();
    } else {
        const { saveJSONData } = require('../config/db');
        const db = getJSONData();
        cand = (db.candidates || []).find(c => String(c._id || c.id) === String(candidateId) || String(c.studentId) === String(candidateId));
        if (!cand) throw new Error('Operational candidate not found');
        cand.archiveStudentKey = targetKey;
        saveJSONData(db);
    }

    // Record new aliases in persistent archive transcript so username/id changes remain permanently linked
    const existing = await getTranscriptByKey(targetKey);
    const prevAliases = existing?.aliases || { operationalCandidateIds: [], usernames: [], emails: [], studentIds: [], rollNos: [] };
    const uniq = (arr, v) => Array.from(new Set([...(arr || []), ...(v ? [v] : [])]));

    const newEmail = String(cand.registrationData?.collegeEmail || cand.registrationData?.personalEmail || '').trim().toLowerCase();
    const updatedAliases = {
        operationalCandidateIds: uniq(prevAliases.operationalCandidateIds, String(cand._id || cand.id || '')),
        usernames: uniq(prevAliases.usernames, String(cand.username || '').trim().toLowerCase()),
        emails: uniq(prevAliases.emails, newEmail),
        studentIds: uniq(prevAliases.studentIds, String(cand.studentId || '').trim().toUpperCase()),
        rollNos: uniq(prevAliases.rollNos, String(cand.rollNo || '').trim().toUpperCase())
    };

    const transcript = await upsertTranscriptRecord({
        ...(existing || {
            studentId: String(cand.studentId || targetKey),
            rollNo: cand.rollNo || cand.studentId || '',
            candidateName: cand.name || cand.registrationData?.preferredName || 'Candidate',
            programme: 'BICS 2026 Regular',
            semesters: []
        }),
        permanentStudentKey: targetKey,
        photoUrl: cand.registrationData?.photoUrl || existing?.photoUrl || '',
        aliases: updatedAliases
    });

    return { candidate: cand, transcript };
}

/**
 * Returns active courses for a specific candidate (current active semester courses + any active repeat assignments).
 */
async function getCoursesForCandidate(cand, semesterCode = null) {
    const activeSem = semesterCode || (await getActiveSemesterCode());
    const semCourses = await listCourses({ semesterCode: activeSem });
    if (!cand) return semCourses;

    const permKey = await resolvePermanentStudentKey(cand);
    const repeatRows = await listRepeatAssignments({
        targetSemesterCode: activeSem,
        permanentStudentKey: permKey
    });
    const activeRepeatCodes = new Set(
        repeatRows
            .filter(r => r.status === 'assigned' || r.status === 'enrolled')
            .map(r => String(r.courseCode))
    );

    const existingCodes = new Set(semCourses.map(c => c.courseCode));
    const extras = [];
    for (const rCode of activeRepeatCodes) {
        if (!existingCodes.has(rCode)) {
            const courseDef = await getCourseByCode(rCode);
            const rRow = repeatRows.find(r => r.courseCode === rCode);
            extras.push(normalizeCourseDoc({
                ...(courseDef || {}),
                courseCode: rCode,
                courseName: courseDef?.courseName || rRow?.courseName || rCode,
                courseType: courseDef?.courseType || rRow?.courseType || (rCode.endsWith('L') ? 'lab' : 'theory'),
                credits: courseDef?.credits ?? rRow?.credits ?? (rCode.endsWith('L') ? 2 : 4),
                semesterCode: activeSem,
                isRepeatCourse: true,
                originSemesterCode: rRow?.originSemesterCode || ''
            }));
        }
    }

    return [...semCourses.map(c => ({ ...c, isRepeatCourse: activeRepeatCodes.has(c.courseCode) })), ...extras];
}

async function listReEseRegistrations(filter = {}) {
    if (useArchiveMongoDb()) {
        const q = {};
        if (filter.originSemesterCode) q.originSemesterCode = String(filter.originSemesterCode).trim().toUpperCase();
        if (filter.permanentStudentKey) q.permanentStudentKey = String(filter.permanentStudentKey).trim().toUpperCase();
        if (filter.registrationRefId) q.registrationRefId = String(filter.registrationRefId).trim().toUpperCase();
        return await ArchiveReEseRegistrationModel.find(q).sort({ submittedAt: -1 }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.reEseRegistrations || []).filter(r => {
        if (filter.originSemesterCode && String(r.originSemesterCode).toUpperCase() !== String(filter.originSemesterCode).trim().toUpperCase()) return false;
        if (filter.permanentStudentKey && String(r.permanentStudentKey).toUpperCase() !== String(filter.permanentStudentKey).trim().toUpperCase()) return false;
        if (filter.registrationRefId && String(r.registrationRefId).toUpperCase() !== String(filter.registrationRefId).trim().toUpperCase()) return false;
        return true;
    });
}

async function upsertReEseRegistration(doc) {
    const key = String(doc.permanentStudentKey || '').trim().toUpperCase();
    const sem = String(doc.originSemesterCode || '').trim().toUpperCase();
    const refId = String(doc.registrationRefId || '').trim().toUpperCase();
    if (!key || !sem || !refId) throw new Error('permanentStudentKey, originSemesterCode, and registrationRefId are required');

    if (useArchiveMongoDb()) {
        return await ArchiveReEseRegistrationModel.findOneAndUpdate(
            { registrationRefId: refId },
            { $set: { ...doc, registrationRefId: refId, permanentStudentKey: key, originSemesterCode: sem } },
            { upsert: true, new: true }
        ).lean();
    }
    const arch = getArchiveJSONData();
    arch.reEseRegistrations = arch.reEseRegistrations || [];
    const idx = arch.reEseRegistrations.findIndex(r => String(r.registrationRefId).toUpperCase() === refId);
    const saved = { ...doc, registrationRefId: refId, permanentStudentKey: key, originSemesterCode: sem, updatedAt: new Date().toISOString() };
    if (idx !== -1) arch.reEseRegistrations[idx] = saved;
    else arch.reEseRegistrations.push(saved);
    saveArchiveJSONData(arch);
    return saved;
}

async function updateRepeatAssignmentRecord(filter, updates) {
    const key = String(filter.permanentStudentKey || '').trim().toUpperCase();
    const cCode = String(filter.courseCode || '').trim().toUpperCase();
    const origSem = String(filter.originSemesterCode || '').trim().toUpperCase();

    if (useArchiveMongoDb()) {
        const q = { permanentStudentKey: key, courseCode: cCode };
        if (origSem) q.originSemesterCode = origSem;
        return await ArchiveCourseRepeatAssignmentModel.findOneAndUpdate(q, { $set: updates }, { new: true }).lean();
    }
    const arch = getArchiveJSONData();
    arch.repeatAssignments = arch.repeatAssignments || [];
    const idx = arch.repeatAssignments.findIndex(r =>
        String(r.permanentStudentKey).toUpperCase() === key &&
        String(r.courseCode).toUpperCase() === cCode &&
        (!origSem || String(r.originSemesterCode).toUpperCase() === origSem)
    );
    if (idx !== -1) {
        arch.repeatAssignments[idx] = { ...arch.repeatAssignments[idx], ...updates, updatedAt: new Date().toISOString() };
        saveArchiveJSONData(arch);
        return arch.repeatAssignments[idx];
    }
    return null;
}

async function findOperationalCandidateForUser(reqUser) {
    if (!reqUser || !['student', 'candidate'].includes(String(reqUser.role || '').toLowerCase())) {
        return null;
    }
    const uid = reqUser.id || reqUser._id || '';
    const sid = reqUser.studentId || '';
    const uname = reqUser.username || '';

    if (dbState.useMongo) {
        const mongoose = require('mongoose');
        if (uid && mongoose.Types.ObjectId.isValid(String(uid))) {
            const byId = await CandidateModel.findById(uid).lean();
            if (byId) return byId;
        }
        const orClauses = [];
        if (sid) orClauses.push({ studentId: sid });
        if (uname) orClauses.push({ username: uname });
        if (orClauses.length > 0) {
            return await CandidateModel.findOne({ $or: orClauses }).lean();
        }
        return null;
    }

    const db = getJSONData();
    return (db.candidates || []).find(c =>
        (uid && String(c._id || c.id) === String(uid)) ||
        (sid && String(c.studentId) === String(sid)) ||
        (uname && String(c.username) === String(uname))
    ) || null;
}

function generateTranscriptRequestRefId(studentId = '') {
    const clean = String(studentId || 'STD').replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase() || 'STD';
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `TRQ-2026-${clean}-${rand}`;
}

async function listTranscriptRequests(filter = {}) {
    if (useArchiveMongoDb()) {
        const q = {};
        if (filter.permanentStudentKey) q.permanentStudentKey = String(filter.permanentStudentKey).trim().toUpperCase();
        if (filter.semesterCode) q.semesterCode = String(filter.semesterCode).trim().toUpperCase();
        if (filter.status) q.status = String(filter.status).trim();
        return await ArchiveTranscriptRequestModel.find(q).sort({ requestedAt: -1, createdAt: -1 }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.transcriptRequests || [])
        .filter(r => {
            if (filter.permanentStudentKey && String(r.permanentStudentKey).toUpperCase() !== String(filter.permanentStudentKey).trim().toUpperCase()) return false;
            if (filter.semesterCode && String(r.semesterCode).toUpperCase() !== String(filter.semesterCode).trim().toUpperCase()) return false;
            if (filter.status && String(r.status) !== String(filter.status).trim()) return false;
            return true;
        })
        .sort((a, b) => new Date(b.requestedAt || b.createdAt || 0) - new Date(a.requestedAt || a.createdAt || 0));
}

async function getTranscriptRequestByRef(requestRefId) {
    const ref = String(requestRefId || '').trim().toUpperCase();
    if (!ref) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveTranscriptRequestModel.findOne({ requestRefId: ref }).lean();
    }
    const arch = getArchiveJSONData();
    return (arch.transcriptRequests || []).find(r => String(r.requestRefId || '').toUpperCase() === ref) || null;
}

async function createTranscriptRequest(doc) {
    const key = String(doc.permanentStudentKey || '').trim().toUpperCase();
    const sem = String(doc.semesterCode || '').trim().toUpperCase();
    const refId = String(doc.requestRefId || generateTranscriptRequestRefId(doc.studentId || key)).trim().toUpperCase();
    if (!key || !sem) throw new Error('permanentStudentKey and semesterCode are required');

    const payload = {
        ...doc,
        requestRefId: refId,
        permanentStudentKey: key,
        semesterCode: sem,
        status: doc.status || 'pending',
        requestedAt: doc.requestedAt || new Date()
    };

    if (useArchiveMongoDb()) {
        const created = await ArchiveTranscriptRequestModel.create(payload);
        return created.toObject();
    }
    const arch = getArchiveJSONData();
    arch.transcriptRequests = arch.transcriptRequests || [];
    const saved = { ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    arch.transcriptRequests.push(saved);
    saveArchiveJSONData(arch);
    return saved;
}

async function updateTranscriptRequest(requestRefId, updates) {
    const ref = String(requestRefId || '').trim().toUpperCase();
    if (!ref) return null;
    if (useArchiveMongoDb()) {
        return await ArchiveTranscriptRequestModel.findOneAndUpdate(
            { requestRefId: ref },
            { $set: updates },
            { new: true }
        ).lean();
    }
    const arch = getArchiveJSONData();
    arch.transcriptRequests = arch.transcriptRequests || [];
    const idx = arch.transcriptRequests.findIndex(r => String(r.requestRefId || '').toUpperCase() === ref);
    if (idx === -1) return null;
    arch.transcriptRequests[idx] = { ...arch.transcriptRequests[idx], ...updates, updatedAt: new Date().toISOString() };
    saveArchiveJSONData(arch);
    return arch.transcriptRequests[idx];
}

module.exports = {
    useArchiveMongoDb,
    normalizeCourseDoc,
    ensureCatalogSeeded,
    getActiveSemesterCode,
    listSemesters,
    listCourses,
    getCourseByCode,
    resolvePermanentStudentKey,
    listTranscriptsArchive,
    getTranscriptByKey,
    upsertTranscriptRecord,
    listRepeatAssignments,
    linkOperationalCandidateToArchive,
    getCoursesForCandidate,
    computeTranscriptVerificationHash,
    generateTranscriptRefId,
    listReEseRegistrations,
    upsertReEseRegistration,
    updateRepeatAssignmentRecord,
    findOperationalCandidateForUser,
    generateTranscriptRequestRefId,
    listTranscriptRequests,
    getTranscriptRequestByRef,
    createTranscriptRequest,
    updateTranscriptRequest
};
