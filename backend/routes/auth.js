const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const { CandidateModel, ConfigModel } = require('../models');
const { dbState, getJSONData, saveJSONData, initialDB } = require('../config/db');
const { logSystemAction } = require('../utils/logger');
const { generateToken, verifyToken, revokeToken } = require('../utils/jwt');
const { hashPassword, comparePassword, isBcryptHash } = require('../utils/password');
const { requireAuth, requireOwnerOrAdmin } = require('../middleware/auth');
const { resolveToObjectId } = require('../utils/bicsId');

// Rate limiter and lockout trackers
const adminFailedLogins = new Map(); // ip -> { count, lockedUntil }
const clientErrorRateLimits = new Map(); // ip -> { count, windowStart }

// 1. Unified Login (Admin & Candidate)
router.post('/login', async (req, res) => {
    const { username, password, rememberMe } = req.body;
    const studentExpiresIn = rememberMe ? (process.env.JWT_STUDENT_EXPIRES_IN || '7d') : '24h';

    // Strict input type validation: blocks NoSQL query operator injection (e.g., {"password": {"$ne": ""}})
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
        return res.status(400).json({ error: "Invalid username or password format." });
    }

    const cleanUsername = username.trim();
    const clientIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || 'unknown';

    // Authenticate System Administrator
    const adminUser = (process.env.ADMIN_USER || 'admin').trim();
    const adminPass = (process.env.ADMIN_PASS || 'admin123').trim();
    if (cleanUsername.toLowerCase() === adminUser.toLowerCase()) {
        const lockRecord = adminFailedLogins.get(clientIp);
        if (lockRecord && lockRecord.lockedUntil && Date.now() < lockRecord.lockedUntil) {
            const waitMins = Math.ceil((lockRecord.lockedUntil - Date.now()) / 60000);
            return res.status(429).json({ 
                error: `Admin login locked due to multiple failed attempts. Please try again in ${waitMins} minute${waitMins === 1 ? '' : 's'}.` 
            });
        }

        if (password === adminPass || password.trim() === adminPass) {
            adminFailedLogins.delete(clientIp);
            const token = generateToken({
                id: 'admin',
                role: 'admin',
                username: adminUser
            }, '12h');

            const userAgent = req.headers['user-agent'] || '';
            await logSystemAction({
                actor: 'admin',
                actorId: 'admin',
                actorRole: 'admin',
                action: 'USER_SIGN_IN',
                resourceType: 'auth',
                resourceId: 'admin',
                details: `System Administrator logged into portal from IP ${clientIp}`,
                ipAddress: clientIp,
                userAgent: userAgent,
                severity: 'info'
            });

            return res.json({
                success: true,
                token,
                role: 'admin',
                name: 'System Administrator',
                user: {
                    id: 'admin',
                    role: 'admin',
                    name: 'System Administrator',
                    username: adminUser,
                    lastLoginAt: new Date(),
                    lastLoginIp: clientIp
                }
            });
        } else {
            const current = adminFailedLogins.get(clientIp) || { count: 0, lockedUntil: null };
            current.count += 1;
            if (current.count >= 5) {
                current.lockedUntil = Date.now() + 15 * 60 * 1000;
                adminFailedLogins.set(clientIp, current);
                await logSystemAction('system', 'SECURITY_LOCKOUT', `Admin account locked out after 5 consecutive failed attempts from IP ${clientIp}`, 'error');
                return res.status(429).json({ 
                    error: "Admin account locked due to 5 consecutive failed attempts. Please try again in 15 minutes." 
                });
            }
            adminFailedLogins.set(clientIp, current);
            const remainingAttempts = 5 - current.count;
            return res.status(401).json({ 
                error: `Invalid admin credentials. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining before lockout.` 
            });
        }
    }

    // Authenticate Student
    if (dbState.useMongo) {
        try {
            const student = await CandidateModel.findOne({ username: cleanUsername });
            if (!student) {
                await logSystemAction(cleanUsername, 'SIGN_IN_FAILED', `Failed login attempt for username: ${cleanUsername}`, 'warning');
                return res.status(401).json({ error: "Invalid username or password" });
            }

            const isValidPassword = await comparePassword(password, student.password);
            if (!isValidPassword) {
                await logSystemAction(cleanUsername, 'SIGN_IN_FAILED', `Invalid password for username: ${cleanUsername}`, 'warning');
                return res.status(401).json({ error: "Invalid username or password" });
            }

            // Transparent migration: Upgrade plaintext password to salted bcrypt hash
            if (!isBcryptHash(student.password)) {
                try {
                    student.password = await hashPassword(password);
                    await student.save();
                    console.log(`[AUTH MIGRATION] Automatically upgraded password for candidate "${cleanUsername}" to salted bcrypt hash.`);
                } catch (migErr) {
                    console.warn(`[AUTH MIGRATION NOTICE] Could not save upgraded hash:`, migErr.message);
                }
            }

            const studentIdVal = student.studentId || student.username;
            const userAgent = req.headers['user-agent'] || '';

            student.lastLoginAt = new Date();
            student.lastLoginIp = clientIp;
            student.lastLoginUserAgent = userAgent;
            student.loginCount = (student.loginCount || 0) + 1;
            await student.save();

            const token = generateToken({
                id: student._id.toString(),
                studentId: studentIdVal,
                role: 'student',
                username: student.username
            }, studentExpiresIn);

            await logSystemAction({
                actor: student.name || cleanUsername,
                actorId: student._id.toString(),
                actorRole: 'student',
                action: 'USER_SIGN_IN',
                resourceType: 'auth',
                resourceId: student._id.toString(),
                details: `Student "${student.name || cleanUsername}" logged in successfully from IP ${clientIp}. Total logins: ${student.loginCount}`,
                ipAddress: clientIp,
                userAgent: userAgent,
                severity: 'info'
            });

            const email = student.registrationData?.collegeEmail || 
                          student.registrationData?.personalEmail || 
                          student.email || 
                          '';

            return res.json({
                success: true,
                token,
                role: 'student',
                id: student._id,
                studentId: studentIdVal,
                username: student.username,
                name: student.name,
                user: {
                    id: student._id,
                    studentId: studentIdVal,
                    role: 'student',
                    username: student.username,
                    name: student.name,
                    email: email,
                    lastLoginAt: student.lastLoginAt,
                    lastLoginIp: student.lastLoginIp,
                    kataHandle: student.kataProfile?.handle || null
                }
            });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        const student = (db.candidates || []).find(c => c.username === cleanUsername);
        if (!student) {
            await logSystemAction(cleanUsername, 'SIGN_IN_FAILED', `Failed login attempt for username: ${cleanUsername}`, 'warning');
            return res.status(401).json({ error: "Invalid username or password" });
        }

        const isValidPassword = await comparePassword(password, student.password);
        if (!isValidPassword) {
            await logSystemAction(cleanUsername, 'SIGN_IN_FAILED', `Invalid password for username: ${cleanUsername}`, 'warning');
            return res.status(401).json({ error: "Invalid username or password" });
        }

        // Transparent migration in fallback JSON db
        if (!isBcryptHash(student.password)) {
            try {
                student.password = await hashPassword(password);
                saveJSONData(db);
                console.log(`[AUTH MIGRATION] Automatically upgraded db.json password for candidate "${cleanUsername}" to salted bcrypt hash.`);
            } catch (migErr) {
                console.warn(`[AUTH MIGRATION NOTICE] Could not save upgraded hash in db.json:`, migErr.message);
            }
        }

        const studentIdVal = student.studentId || student.username;
        const token = generateToken({
            id: String(student.id || student._id),
            studentId: studentIdVal,
            role: 'student',
            username: student.username
        }, studentExpiresIn);

        await logSystemAction(student.name || cleanUsername, 'USER_SIGN_IN', `Student "${student.name || cleanUsername}" logged into portal with signed JWT`, 'info');
        return res.json({
            success: true,
            token,
            role: 'student',
            id: student.id || student._id,
            studentId: studentIdVal,
            username: student.username,
            name: student.name,
            user: {
                id: student.id || student._id,
                studentId: studentIdVal,
                role: 'student',
                username: student.username,
                name: student.name
            }
        });
    }
});

// Session Validation Endpoint: Allows frontend to verify currently stored JWT on page refresh
router.get('/verify-session', async (req, res) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
        return res.status(401).json({ valid: false, error: "No token provided." });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
        return res.status(401).json({ valid: false, error: "Token is invalid or expired." });
    }

    return res.json({
        valid: true,
        user: {
            id: decoded.id,
            role: decoded.role,
            username: decoded.username,
            studentId: decoded.studentId,
            name: decoded.role === 'admin' ? 'System Administrator' : decoded.username
        }
    });
});

// Logout endpoint
router.post('/logout', async (req, res) => {
    const { username, role, token: bodyToken } = req.body || {};
    const authHeader = req.headers['authorization'];
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    const tokenToRevoke = bearerToken || bodyToken;
    if (tokenToRevoke) {
        revokeToken(tokenToRevoke);
    }
    if (username) {
        await logSystemAction(username, 'USER_SIGN_OUT', `${role === 'admin' ? 'Admin' : 'Student'} logged out of portal`, 'info');
    }
    return res.json({ success: true, message: 'Logged out successfully' });
});

// Client Error Logging endpoint (Rate limited & bounded)
router.post('/log-client-error', async (req, res) => {
    const clientIp = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.ip || 'unknown';
    const now = Date.now();
    const rateData = clientErrorRateLimits.get(clientIp) || { count: 0, windowStart: now };
    if (now - rateData.windowStart > 60000) {
        rateData.count = 0;
        rateData.windowStart = now;
    }
    rateData.count++;
    clientErrorRateLimits.set(clientIp, rateData);

    if (rateData.count > 20) {
        return res.status(429).json({ error: "Too many error logs submitted. Rate limit exceeded." });
    }

    const { actor, action, details, severity } = req.body || {};
    const safeActor = String(actor || 'client').slice(0, 50).trim();
    const safeAction = String(action || 'CLIENT_ERROR').slice(0, 50).trim();
    const safeDetails = String(details || 'An external error occurred').slice(0, 1000).trim();
    const safeSeverity = ['info', 'warning', 'error'].includes(severity) ? severity : 'error';

    await logSystemAction(safeActor, safeAction, safeDetails, safeSeverity);
    return res.json({ success: true });
});

const normalizeTimetableRows = (rows) => {
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => {
        const plain = row && typeof row.toObject === 'function' ? row.toObject() : { ...(row || {}) };
        const codeStr = String(plain.code || '').trim();
        const courseStr = String(plain.course || plain.name || plain.title || '').trim();
        const isLab = /(?:L|P)$/i.test(codeStr) || /\blab\b/i.test(courseStr);
        const defaultMode = isLab ? 'Computer Lab' : 'Online Proctored';
        const defaultReportTime = isLab ? '01:30 PM' : '09:30 AM';
        const modeVal = typeof plain.mode === 'string' ? plain.mode.trim() : '';
        const reportTimeVal = typeof plain.reportTime === 'string'
            ? plain.reportTime.trim()
            : (typeof plain.reportingTime === 'string' ? plain.reportingTime.trim() : '');
        const parsedMarks = Number(plain.marks);
        const categoryVal = typeof plain.category === 'string' ? plain.category.trim().toLowerCase() : (isLab ? 'online' : 'theory');
        return {
            code: codeStr,
            course: courseStr,
            category: categoryVal,
            date: String(plain.date || '').trim(),
            time: String(plain.time || '').trim(),
            marks: Number.isFinite(parsedMarks) ? parsedMarks : (categoryVal === 'practical' ? 50 : (isLab ? 100 : 50)),
            mode: modeVal || defaultMode,
            reportTime: reportTimeVal || defaultReportTime
        };
    });
};

// Fetch System Configuration
router.get('/config', async (req, res) => {
    try {
        let configObj = {};
        if (dbState.useMongo) {
            const conf = await ConfigModel.findOne();
            if (conf) {
                if (!conf.timetableNotice) {
                    conf.timetableNotice = 'Mid semester test for BICS 2026 will be held in mid-August';
                    await conf.save();
                }
                configObj = conf.toObject();
            }
        } else {
            const db = getJSONData();
            if (db && db.config) {
                if (!db.config.timetableNotice) {
                    db.config.timetableNotice = 'Mid semester test for BICS 2026 will be held in mid-August';
                    saveJSONData(db);
                }
                configObj = { ...db.config };
            }
        }
        configObj.devModeActive = !!configObj.devModeActive;
        configObj.activeSemesterCode = configObj.activeSemesterCode || 'SEM-1';
        configObj.resultsPortalActive = !!configObj.resultsPortalActive;
        configObj.resultsCountdownVisible = configObj.resultsCountdownVisible !== false;
        configObj.resultsStatus = configObj.resultsStatus || 'draft';
        configObj.resultsAcademicTerm = configObj.resultsAcademicTerm || 'Semester I';
        configObj.transcriptsPortalActive = !!configObj.transcriptsPortalActive;
        configObj.transcriptReleasedSemesters = Array.isArray(configObj.transcriptReleasedSemesters) ? configObj.transcriptReleasedSemesters : [];
        configObj.transcriptIssueMode = configObj.transcriptIssueMode || 'provisional';
        configObj.transcriptShowReExamBadge = configObj.transcriptShowReExamBadge !== false;
        configObj.reEsePortalActive = !!configObj.reEsePortalActive;
        configObj.reEseRegistrationOpen = !!configObj.reEseRegistrationOpen;
        configObj.reEseRegistrationDeadline = configObj.reEseRegistrationDeadline || null;
        configObj.reEseScheduleNote = configObj.reEseScheduleNote || '';
        configObj.reEseSchedule = Array.isArray(configObj.reEseSchedule) ? configObj.reEseSchedule : [];
        configObj.timetable = normalizeTimetableRows(configObj.timetable || []);
        return res.json(configObj);
    } catch (e) {
        await logSystemAction('system', 'TECHNICAL_ERROR', `Failed to fetch system configuration: ${e.message || e}`, 'error');
        return res.status(500).json({ error: e.message });
    }
});

// Update System Configuration (Admin Only)
router.post('/admin/config', async (req, res) => {
    const { courseRegistrationActive, onlineExamActive, midSemFeedbackActive, endSemFeedbackActive, exitFormActive, hallTicketDownloadActive, counterfoilActive, timetable, timetableNotice, announcements, hallTicketUrl, examType, classTests, devModeActive, activeSemesterCode, resultsCountdownVisible, transcriptsPortalActive, transcriptReleasedSemesters, transcriptIssueMode, transcriptShowReExamBadge, reEsePortalActive, reEseRegistrationOpen, reEseRegistrationDeadline, reEseScheduleNote, reEseSchedule } = req.body;
    const normalizedTimetable = timetable !== undefined ? normalizeTimetableRows(timetable) : undefined;

    if (dbState.useMongo) {
        try {
            let conf = await ConfigModel.findOne();
            if (!conf) {
                conf = new ConfigModel(initialDB.config);
            }
            if (courseRegistrationActive !== undefined) conf.courseRegistrationActive = courseRegistrationActive;
            if (onlineExamActive !== undefined) conf.onlineExamActive = onlineExamActive;
            if (midSemFeedbackActive !== undefined) conf.midSemFeedbackActive = midSemFeedbackActive;
            if (endSemFeedbackActive !== undefined) conf.endSemFeedbackActive = endSemFeedbackActive;
            if (exitFormActive !== undefined) conf.exitFormActive = exitFormActive;
            if (hallTicketDownloadActive !== undefined) conf.hallTicketDownloadActive = hallTicketDownloadActive;
            if (counterfoilActive !== undefined) conf.counterfoilActive = counterfoilActive;
            if (timetableNotice !== undefined) conf.timetableNotice = timetableNotice;
            if (hallTicketUrl !== undefined) conf.hallTicketUrl = hallTicketUrl;
            if (examType !== undefined) conf.examType = examType;
            if (devModeActive !== undefined) conf.devModeActive = devModeActive;
            if (activeSemesterCode !== undefined) conf.activeSemesterCode = activeSemesterCode;
            if (resultsCountdownVisible !== undefined) conf.resultsCountdownVisible = resultsCountdownVisible;
            if (transcriptsPortalActive !== undefined) conf.transcriptsPortalActive = transcriptsPortalActive;
            if (transcriptReleasedSemesters !== undefined) { conf.transcriptReleasedSemesters = transcriptReleasedSemesters; conf.markModified('transcriptReleasedSemesters'); }
            if (transcriptIssueMode !== undefined) conf.transcriptIssueMode = transcriptIssueMode;
            if (transcriptShowReExamBadge !== undefined) conf.transcriptShowReExamBadge = transcriptShowReExamBadge;
            if (reEsePortalActive !== undefined) conf.reEsePortalActive = reEsePortalActive;
            if (reEseRegistrationOpen !== undefined) conf.reEseRegistrationOpen = reEseRegistrationOpen;
            if (reEseRegistrationDeadline !== undefined) conf.reEseRegistrationDeadline = reEseRegistrationDeadline;
            if (reEseScheduleNote !== undefined) conf.reEseScheduleNote = reEseScheduleNote;
            if (reEseSchedule !== undefined) { conf.reEseSchedule = reEseSchedule; conf.markModified('reEseSchedule'); }
            
            if (normalizedTimetable !== undefined) {
                conf.timetable = normalizedTimetable;
                conf.markModified('timetable');
            }
            if (announcements !== undefined) {
                conf.announcements = announcements;
                conf.markModified('announcements');
            }
            if (classTests !== undefined) {
                conf.classTests = classTests;
                conf.markModified('classTests');
            }
            await conf.save();
            const savedConfig = conf.toObject();
            savedConfig.timetable = normalizeTimetableRows(savedConfig.timetable || []);
            return res.json({ success: true, config: savedConfig });
        } catch (e) {
            return res.status(500).json({ error: e.message });
        }
    } else {
        const db = getJSONData();
        db.config = db.config || { ...initialDB.config };
        if (courseRegistrationActive !== undefined) db.config.courseRegistrationActive = courseRegistrationActive;
        if (onlineExamActive !== undefined) db.config.onlineExamActive = onlineExamActive;
        if (midSemFeedbackActive !== undefined) db.config.midSemFeedbackActive = midSemFeedbackActive;
        if (endSemFeedbackActive !== undefined) db.config.endSemFeedbackActive = endSemFeedbackActive;
        if (exitFormActive !== undefined) db.config.exitFormActive = exitFormActive;
        if (hallTicketDownloadActive !== undefined) db.config.hallTicketDownloadActive = hallTicketDownloadActive;
        if (counterfoilActive !== undefined) db.config.counterfoilActive = counterfoilActive;
        if (normalizedTimetable !== undefined) db.config.timetable = normalizedTimetable;
        if (timetableNotice !== undefined) db.config.timetableNotice = timetableNotice;
        if (announcements !== undefined) db.config.announcements = announcements;
        if (hallTicketUrl !== undefined) db.config.hallTicketUrl = hallTicketUrl;
        if (examType !== undefined) db.config.examType = examType;
        if (classTests !== undefined) db.config.classTests = classTests;
        if (devModeActive !== undefined) db.config.devModeActive = devModeActive;
        if (activeSemesterCode !== undefined) db.config.activeSemesterCode = activeSemesterCode;
        if (resultsCountdownVisible !== undefined) db.config.resultsCountdownVisible = resultsCountdownVisible;
        if (transcriptsPortalActive !== undefined) db.config.transcriptsPortalActive = transcriptsPortalActive;
        if (transcriptReleasedSemesters !== undefined) db.config.transcriptReleasedSemesters = transcriptReleasedSemesters;
        if (transcriptIssueMode !== undefined) db.config.transcriptIssueMode = transcriptIssueMode;
        if (transcriptShowReExamBadge !== undefined) db.config.transcriptShowReExamBadge = transcriptShowReExamBadge;
        if (reEsePortalActive !== undefined) db.config.reEsePortalActive = reEsePortalActive;
        if (reEseRegistrationOpen !== undefined) db.config.reEseRegistrationOpen = reEseRegistrationOpen;
        if (reEseRegistrationDeadline !== undefined) db.config.reEseRegistrationDeadline = reEseRegistrationDeadline;
        if (reEseScheduleNote !== undefined) db.config.reEseScheduleNote = reEseScheduleNote;
        if (reEseSchedule !== undefined) db.config.reEseSchedule = reEseSchedule;
        db.config.timetable = normalizeTimetableRows(db.config.timetable || []);
        saveJSONData(db);
        return res.json({ success: true, config: db.config });
    }
});

function timingSafeOtpMatch(stored, provided) {
    if (typeof stored !== 'string' || typeof provided !== 'string') return false;
    const a = Buffer.from(stored.trim(), 'utf8');
    const b = Buffer.from(provided.trim(), 'utf8');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

// Change Password Endpoint (Candidate Only - Authenticated Owner or Admin Reject)
router.post(
    '/change-password',
    requireAuth,
    (req, res, next) => {
        if (req.body?.role === 'admin' || req.user?.role === 'admin') {
            const role = req.body?.role || req.user?.role;
            if (role === 'admin') {
                return res.status(403).json({
                    error: "Forbidden: Admin credentials are configuration-authoritative and managed exclusively via server environment variables (.env)."
                });
            }
        }
        return requireOwnerOrAdmin((r) => r.body?.id || r.user?.id)(req, res, next);
    },
    async (req, res) => {
        const { role, id, newPassword, code } = req.body || {};

        if (role === 'admin' || req.user?.role === 'admin') {
            return res.status(403).json({
                error: "Forbidden: Admin credentials are configuration-authoritative and managed exclusively via server environment variables (.env)."
            });
        }

        if (typeof newPassword !== 'string' || newPassword.length < 4) {
            return res.status(400).json({ error: "Password must be at least 4 characters long" });
        }

        if (typeof code !== 'string' || !code.trim()) {
            return res.status(400).json({ error: "Email verification code is required." });
        }

        const rawTargetId = String(id || req.user?.id || '').trim();
        const resolvedId = String(resolveToObjectId(rawTargetId) || rawTargetId);

        const persistJsonStudent = (studentObj) => {
            const db = getJSONData();
            const candIdx = (db.candidates || []).findIndex(c =>
                String(c._id) === String(studentObj._id || studentObj.id) ||
                String(c.id) === String(studentObj._id || studentObj.id) ||
                String(c._id) === resolvedId ||
                String(c.id) === resolvedId
            );
            if (candIdx !== -1) {
                db.candidates[candIdx] = studentObj;
                saveJSONData(db);
            }
        };

        try {
            let student;
            if (dbState.useMongo) {
                if (mongoose.Types.ObjectId.isValid(resolvedId)) {
                    student = await CandidateModel.findById(resolvedId);
                }
                if (!student && rawTargetId) {
                    student = await CandidateModel.findOne({ $or: [{ studentId: rawTargetId }, { username: rawTargetId }] });
                }
            } else {
                const db = getJSONData();
                student = (db.candidates || []).find(c =>
                    String(c.id) === resolvedId ||
                    String(c._id) === resolvedId ||
                    String(c.id) === rawTargetId ||
                    String(c._id) === rawTargetId ||
                    String(c.studentId) === rawTargetId ||
                    String(c.username) === rawTargetId
                );
            }

            if (!student) return res.status(404).json({ error: "Candidate not found" });

            if (!student.verificationCode) {
                return res.status(400).json({ error: "No active verification code found. Please request a new code." });
            }

            if (student.verificationCodeExpires && new Date() > new Date(student.verificationCodeExpires)) {
                student.verificationCode = '';
                student.verificationCodeExpires = null;
                student.verificationAttempts = 0;
                if (dbState.useMongo) await student.save();
                else persistJsonStudent(student);
                return res.status(400).json({ error: "Verification code has expired. Please request a new one." });
            }

            student.verificationAttempts = (student.verificationAttempts || 0) + 1;

            if (!timingSafeOtpMatch(student.verificationCode, code)) {
                if (student.verificationAttempts >= 5) {
                    student.verificationCode = '';
                    student.verificationCodeExpires = null;
                    student.verificationAttempts = 0;
                    if (dbState.useMongo) await student.save();
                    else persistJsonStudent(student);
                    return res.status(429).json({
                        error: "Maximum verification attempts (5) exceeded. Your code has been invalidated. Please request a new code."
                    });
                }

                if (dbState.useMongo) await student.save();
                else persistJsonStudent(student);

                const remainingAttempts = 5 - student.verificationAttempts;
                return res.status(400).json({
                    error: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
                });
            }

            // Salted bcrypt password hashing
            const hashedPassword = await hashPassword(newPassword);

            student.password = hashedPassword;
            student.verificationCode = '';
            student.verificationCodeExpires = null;
            student.verificationAttempts = 0;
            if (dbState.useMongo) {
                await student.save();
            } else {
                persistJsonStudent(student);
            }

            await logSystemAction(student.name || 'candidate', 'PASSWORD_CHANGED', `Student changed account password`, 'info');
            return res.json({ success: true, message: "Password updated successfully." });
        } catch (e) {
            console.error("Password change failed:", e);
            return res.status(500).json({ error: "Server error updating password. Please try again." });
        }
    }
);

// Two-Tier Health check endpoint: Reports Node vitality and DB readiness
router.get('/health', (req, res) => {
    const isDbReady = dbState.isConnected && mongoose.connection.readyState === 1;
    res.json({
        status: isDbReady ? 'ok' : 'degraded_db',
        serverTime: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime()),
        database: isDbReady ? 'connected' : 'degraded'
    });
});

router.normalizeTimetableRows = normalizeTimetableRows;
module.exports = router;
