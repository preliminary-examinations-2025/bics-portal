/**
 * edge_cases_lifecycle_audit.test.js
 * Comprehensive Forensic Audit Suite for BICS Examination Platform Lifecycle
 * 
 * Verifies fixes for:
 * 1. Checkpoint Token Replay Vulnerability (Overdue submission forged as on-time is BLOCKED)
 * 2. Duration Capping Accuracy (Real manual lateness preserved; transit buffer only applied to timer_completed <= 15s)
 * 3. Consent Timestamp Preservation (Authentic pre-exam consent time preserved, not overwritten/clamped)
 * 4. Single-Session Lockout on Refresh (Confirmed working as designed: reload/restart locks re-attempts with 400)
 * 5. Reaped Submission Resurrection Guard (Abandoned session finalized by reaper rejects resurrection with 409)
 * 6. EIRF Rule 3 Outage Exoneration (Verified server outages excused; candidate disconnects flagged)
 * 7. Annulled Submission Score Lock Against Objection Resolution (Zero points firmly locked)
 */

const assert = require('assert');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const bodyParser = require('body-parser');
const mongoose = require('mongoose');

// Target routes & utilities
const testsRouter = require('../routes/tests');
const adminTestsRouter = require('../routes/adminTests');
const proctoringRouter = require('../routes/proctoring');
const objectionsRouter = require('../routes/objections');
const examAttendanceRouter = require('../routes/examAttendance');
const { authorizeApiRequest } = require('../middleware/auth');
const { TestConfigModel, TestSubmissionModel, TestTokenModel } = require('../models');
const { dbState, getJSONData, saveJSONData } = require('../config/db');
const { generateToken } = require('../utils/jwt');
const { evaluateEirfIncident } = require('../services/eirfEvaluator');

// Build an isolated test app
const app = express();
app.use(bodyParser.json({ limit: '10mb' }));

// Attach mock user
let mockCurrentUser = null;
app.use((req, res, next) => {
    if (mockCurrentUser) {
        req.user = mockCurrentUser;
    }
    next();
});

app.use('/api/tests', testsRouter);
app.use('/api/admin/tests', adminTestsRouter);
app.use('/api/tests/proctoring', proctoringRouter);
app.use('/api', objectionsRouter);

let server;
const pipePath = `\\\\.\\pipe\\bics_audit_${process.pid}_${Date.now()}`;

function request(method, path, body = null, headers = {}) {
    return new Promise((resolve, reject) => {
        const opts = {
            socketPath: pipePath,
            path: path,
            method,
            headers: {
                'Host': '127.0.0.1:5000',
                'Content-Type': 'application/json',
                ...headers
            }
        };

        const req = http.request(opts, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                let parsed = null;
                try {
                    parsed = JSON.parse(data);
                } catch {
                    parsed = data;
                }
                resolve({ status: res.statusCode, headers: res.headers, body: parsed });
            });
        });

        req.on('error', reject);
        if (body) {
            req.write(typeof body === 'string' ? body : JSON.stringify(body));
        }
        req.end();
    });
}

async function runAuditSuite() {
    console.log('======================================================================');
    console.log('   DEEP EXAM LIFECYCLE & SECURITY AUDIT: EDGE CASES VERIFICATION     ');
    console.log('======================================================================\n');

    server = http.createServer(app);
    await new Promise(r => server.listen(pipePath, r));

    const auditFindings = [];

    const db = getJSONData();
    db.tests = db.tests || [];
    db.testSubmissions = db.testSubmissions || [];
    db.candidates = db.candidates || [];
    db.tokens = db.tokens || [];

    // Test Config: 30 minutes duration
    const testId = 'test_edge_audit_30m';
    const testDoc = {
        _id: testId,
        id: testId,
        title: 'Audit Examination 30M',
        course: 'Computer Science',
        courseCode: 'CS101',
        duration: 30, // 30 minutes
        marks: 100,
        isPublished: true,
        verificationStatus: 'released',
        questions: [
            { id: 'q1', _id: 'q1', type: 'scc', text: 'Q1', points: 20, correctOptionIndex: 1, options: ['A', 'B', 'C', 'D'] },
            { id: 'q2', _id: 'q2', type: 'scc', text: 'Q2', points: 30, correctOptionIndex: 0, options: ['A', 'B', 'C', 'D'] }
        ]
    };

    // Candidate
    const candidateId = 'cand_edge_audit_001';
    const candidateDoc = {
        _id: candidateId,
        id: candidateId,
        name: 'Audit Candidate',
        studentId: 'STU99999',
        username: 'auditcand'
    };

    db.tests = db.tests.filter(t => (t.id || t._id) !== testId);
    db.tests.push(testDoc);
    db.candidates = db.candidates.filter(c => (c.id || c._id) !== candidateId);
    db.candidates.push(candidateDoc);
    saveJSONData(db);

    mockCurrentUser = {
        id: candidateId,
        _id: candidateId,
        role: 'candidate',
        studentId: 'STU99999',
        username: 'auditcand'
    };

    // -------------------------------------------------------------------------
    // EDGE CASE 1: Checkpoint Token Replay Deadline Bypass (MUST BE BLOCKED)
    // -------------------------------------------------------------------------
    console.log('[PROBE 1] Verifying Checkpoint Token Replay Deadline Bypass Protection...');
    {
        const subId = 'sub_checkpoint_replay_001';
        const startTimestamp = Date.now() - (90 * 60 * 1000); // 90 mins ago
        const checkpointTime = startTimestamp + (10 * 60 * 1000); // Checkpoint issued at minute 10
        
        const validCheckpointToken = crypto
            .createHmac('sha256', process.env.JWT_SECRET || 'bics_exam_audit_secret')
            .update(`${subId}:${checkpointTime}:started`)
            .digest('hex');

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789001',
            testId,
            candidateId,
            studentId: 'STU99999',
            candidateName: 'Audit Candidate',
            startedAt: new Date(startTimestamp),
            lastHeartbeatAt: new Date(startTimestamp + (85 * 60 * 1000)), // Sent heartbeats up to 85m
            status: 'started',
            proctoringLog: { events: [], snapshots: [] }
        });
        saveJSONData(db);

        // Candidate submits 60 minutes AFTER DEADLINE!
        // Supplies minute-10 checkpoint token and elapsedSinceCheckpointMs = 0
        const submitPayload = {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual',
            answers: [
                { questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }
            ],
            lastCheckpointToken: validCheckpointToken,
            lastCheckpointServerTime: checkpointTime,
            elapsedSinceCheckpointMs: 0
        };

        const res = await request('POST', '/api/tests/submit', submitPayload);
        const updatedDb = getJSONData();
        const savedSub = updatedDb.testSubmissions.find(s => (s.id || s._id) === subId);

        // Security requirement: Because this was not a verified offline sync, and checkpoint was stale,
        // server must reject rollback and mark submission as auto-submitted (overtime_exceeded)
        const bypassBlocked = savedSub && (savedSub.status === 'auto-submitted' || savedSub.submissionReason === 'overtime_exceeded');
        console.log(`  -> Server response status: ${res.status}`);
        console.log(`  -> Saved submission status: ${savedSub?.status}, reason: ${savedSub?.submissionReason}`);
        assert.strictEqual(bypassBlocked, true, 'Checkpoint replay must be rejected and flagged overtime_exceeded');

        auditFindings.push({
            name: 'Checkpoint Token Replay Deadline Bypass',
            status: 'PASSED (Protected)',
            detail: 'Stale checkpoint replay was rejected; 60m overdue submission marked auto-submitted (overtime_exceeded).'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 2: Duration Capping Accuracy (Real Manual Lateness Preserved)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 2] Verifying Duration Capping Preserves Real Manual Lateness...');
    {
        // Candidate started 32 minutes and 40 seconds ago (160s past 30-min deadline)
        // Candidate manually clicked "Submit Exam" at minute 32:40 (submissionReason: 'manual')
        const subId = 'sub_capping_leak_002';
        const startTimestamp = Date.now() - ((32 * 60 + 40) * 1000);
        const actualDeadline = startTimestamp + (30 * 60 * 1000);

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789002',
            testId,
            candidateId,
            studentId: 'STU99999',
            candidateName: 'Audit Candidate',
            startedAt: new Date(startTimestamp),
            lastHeartbeatAt: new Date(),
            status: 'started',
            proctoringLog: { events: [], snapshots: [] }
        });
        saveJSONData(db);

        const res = await request('POST', '/api/tests/submit', {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual', // Manual submit 2m40s late
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        const updatedDb = getJSONData();
        const savedSub = updatedDb.testSubmissions.find(s => (s.id || s._id) === subId);
        const savedSubmittedAtMs = new Date(savedSub?.submittedAt).getTime();
        const diffFromDeadline = Math.abs(savedSubmittedAtMs - actualDeadline);

        // Security requirement: Manual lateness of 160s must NOT be capped back to deadline (diffFromDeadline > 100s)
        const latenessPreserved = diffFromDeadline > 100 * 1000;
        console.log(`  -> Recorded submittedAt: ${savedSub?.submittedAt}`);
        console.log(`  -> Elapsed duration recorded: ${Math.round((savedSubmittedAtMs - startTimestamp)/1000)}s (Actual arrival: ${32*60+40}s)`);
        assert.strictEqual(latenessPreserved, true, 'Manual lateness of 160s must be preserved and not capped back to 30:00');

        auditFindings.push({
            name: 'Duration Capping Accuracy',
            status: 'PASSED (Protected)',
            detail: `Manual lateness was preserved (${Math.round((savedSubmittedAtMs - startTimestamp)/1000)}s recorded); capping only applies to timer_completed within 45s.`
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 3: Pre-Exam Consent Timestamps Preserved
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 3] Verifying Pre-Exam Consent Timestamps Preservation...');
    {
        const subId = 'sub_consent_audit_003';
        const serverStartTime = Date.now();
        // Candidate accepted consent 4 minutes BEFORE start
        const authenticConsentTime = new Date(serverStartTime - (4 * 60 * 1000)).toISOString();

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789003',
            testId,
            candidateId,
            studentId: 'STU99999',
            candidateName: 'Audit Candidate',
            startedAt: new Date(serverStartTime),
            lastHeartbeatAt: new Date(serverStartTime),
            status: 'started',
            proctoringLog: {
                events: [
                    { type: 'TEST_STARTED', timestamp: new Date(serverStartTime), startTime: new Date(serverStartTime) }
                ],
                snapshots: []
            }
        });
        saveJSONData(db);

        // Client logs CONSENT_ACCEPTED with authentic pre-exam timestamp
        const resConsent = await request('POST', `/api/tests/proctoring/event/${subId}`, {
            type: 'CONSENT_ACCEPTED',
            details: 'Malpractice undertaking accepted.',
            timestamp: authenticConsentTime
        });

        const updatedDb = getJSONData();
        const savedSub = updatedDb.testSubmissions.find(s => (s.id || s._id) === subId);
        const consentEvent = savedSub?.proctoringLog?.events?.find(e => e.type === 'CONSENT_ACCEPTED');
        const savedConsentTime = consentEvent ? new Date(consentEvent.timestamp).getTime() : 0;

        // Security requirement: Consent timestamp must match authentic pre-exam time within 1000ms
        const timestampPreserved = Math.abs(savedConsentTime - new Date(authenticConsentTime).getTime()) < 1000;
        console.log(`  -> Authentic consent time sent: ${authenticConsentTime}`);
        console.log(`  -> Persisted consent event timestamp: ${consentEvent?.timestamp}`);
        assert.strictEqual(timestampPreserved, true, 'Pre-exam consent timestamp must be preserved');

        auditFindings.push({
            name: 'Consent Timestamp Preservation',
            status: 'PASSED (Protected)',
            detail: 'Pre-exam consent timestamp (4 min prior to start) was preserved intact in audit proctoring log.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 4: Single-Session Refresh Policy (Confirmed Feature)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 4] Verifying Single-Session Lockout on Refresh (Intended Feature)...');
    {
        const tokenStr = 'tok_edge_audit_reload_test';
        const subId = 'sub_reload_test_004';

        db.tokens = db.tokens.filter(t => t.token !== tokenStr);
        db.tokens.push({
            token: tokenStr,
            candidateId,
            testId,
            createdAt: new Date(),
            expiresAt: new Date(Date.now() + 3600000)
        });

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789004',
            testId,
            candidateId,
            studentId: 'STU99999',
            startedAt: new Date(Date.now() - 60000),
            status: 'started',
            answers: []
        });
        saveJSONData(db);

        const res = await request('POST', '/api/tests/verify-token', { token: tokenStr });
        // Confirmed user requirement: Reloading locks re-attempts with 400
        const isLockedOut = res.status === 400 && String(res.body?.error).includes('already attempted');
        console.log(`  -> verify-token HTTP status: ${res.status}`);
        assert.strictEqual(isLockedOut, true, 'Single session policy must reject re-attempt on reload');

        auditFindings.push({
            name: 'Single-Session Policy on Reload',
            status: 'PASSED (Feature Confirmed)',
            detail: 'POST /verify-token returns HTTP 400 for started session, enforcing strict single-attempt exam policy.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 5: Dead-Man Reaper Reversal Guard (Resurrection Blocked)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 5] Verifying Reaped Submission Resurrection Guard...');
    {
        const subId = 'sub_reaper_bypass_005';
        const startTimestamp = Date.now() - (120 * 60 * 1000); // 2 hours ago
        const checkpointTime = startTimestamp + (15 * 60 * 1000);

        const validCheckpointToken = crypto
            .createHmac('sha256', process.env.JWT_SECRET || 'bics_exam_audit_secret')
            .update(`${subId}:${checkpointTime}:started`)
            .digest('hex');

        // Session was auto-submitted by dead-man reaper 1 hour ago
        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789005',
            testId,
            candidateId,
            studentId: 'STU99999',
            startedAt: new Date(startTimestamp),
            submittedAt: new Date(startTimestamp + (45 * 60 * 1000)),
            status: 'auto-submitted',
            submissionReason: 'dead_man_reaper', // Reaped 1 hour ago
            answers: []
        });
        saveJSONData(db);

        // Candidate returns 1 hour later and attempts to resurrect via submit
        const res = await request('POST', '/api/tests/submit', {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual',
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }],
            lastCheckpointToken: validCheckpointToken,
            lastCheckpointServerTime: checkpointTime,
            elapsedSinceCheckpointMs: 0
        });

        // Security requirement: Must return HTTP 409 Conflict because reversal window expired
        const resurrectionBlocked = res.status === 409;
        console.log(`  -> Server response status: ${res.status} (Expected 409)`);
        assert.strictEqual(resurrectionBlocked, true, 'Reaped submission resurrection after window expiration must return 409');

        auditFindings.push({
            name: 'Reaped Submission Resurrection Guard',
            status: 'PASSED (Protected)',
            detail: 'Reaped session returning 1 hour late was strictly blocked with HTTP 409 Conflict.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 6: EIRF Rule 3 Exoneration on Unexcused Disconnects
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 6] Verifying EIRF Evaluation Matrix on Disconnect & Outage...');
    {
        const evalUnexcused = evaluateEirfIncident({
            status: 'submitted',
            proctoringLog: {
                events: [{ type: 'NETWORK_OFFLINE', durationSeconds: 25 }]
            }
        }, { duration: 30 });

        const evalExcused = evaluateEirfIncident({
            status: 'submitted',
            offlineSyncMetadata: { outageVerified: true },
            proctoringLog: {
                events: [{ type: 'NETWORK_OFFLINE', durationSeconds: 25 }]
            }
        }, { duration: 30 });

        assert.strictEqual(evalUnexcused.hasEirfFlag, true, 'Unexcused 25s offline must trigger EIRF flag');
        assert.strictEqual(evalExcused.hasEirfFlag, false, 'Verified server outage must excuse candidate from EIRF flag');

        auditFindings.push({
            name: 'EIRF Rule 3 Outage Exoneration',
            status: 'PASSED (Verified)',
            detail: 'Unexcused 25s offline triggers EIRF; verified server outage strictly exonerates.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 7: Annulled Submission Objection Resolution Score Lock
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 7] Verifying Annulled Submission Score Lock Against Objection Resolution...');
    {
        const subId = 'sub_annulled_obj_007';
        mockCurrentUser = { id: 'admin_001', role: 'admin', username: 'admin' };

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789007',
            testId,
            candidateId,
            studentId: 'STU99999',
            verificationStatus: 'annulled',
            eirfStatus: 'rejected',
            score: 0,
            totalScore: 0,
            evaluation: { totalScore: 0, score: 0 },
            answers: [
                { questionId: 'q1', type: 'scc', score: 0, maxPoints: 20 }
            ],
            objections: [
                { questionId: 'q1', questionIndex: 0, status: 'pending', marksBefore: 0 }
            ]
        });
        saveJSONData(db);

        const res = await request('POST', '/api/admin/tests/objection/resolve', {
            submissionId: subId,
            questionId: 'q1',
            questionIndex: 0,
            status: 'resolved_accepted',
            revisedMarks: 20,
            adminRemarks: 'Question typo verified'
        });

        const updatedDb = getJSONData();
        const savedSub = updatedDb.testSubmissions.find(s => (s.id || s._id) === subId);
        assert.strictEqual(savedSub?.totalScore, 0, 'Annulled totalScore must remain 0');

        auditFindings.push({
            name: 'Score Lock on Annulled Submission',
            status: 'PASSED (Verified)',
            detail: 'Resolving objection for annulled submission maintained zero-score lock.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 8: Missing / Deleted Test Config Does Not Crash /submit
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 8] Verifying Missing/Deleted Test Config Handling on /submit...');
    {
        mockCurrentUser = { id: candidateId, _id: candidateId, role: 'candidate', studentId: 'STU99999', username: 'auditcand' };
        const subId = 'sub_deleted_test_008';
        const startedAt = new Date(Date.now() - 10 * 60 * 1000);

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789008',
            testId: 'test_deleted_missing_999',
            candidateId,
            studentId: 'STU99999',
            candidateName: 'Audit Candidate',
            durationMinutes: 30,
            startedAt,
            lastHeartbeatAt: new Date(),
            status: 'started',
            answers: []
        });
        saveJSONData(db);

        const res = await request('POST', '/api/tests/submit', {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual',
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        assert.strictEqual(res.status, 200, `Submit with deleted test must succeed with 200, got ${res.status}`);
        const savedSub = getJSONData().testSubmissions.find(s => (s.id || s._id) === subId);
        assert.strictEqual(savedSub?.status, 'submitted', 'Deleted-test submission must finalize as submitted');
        assert.ok(savedSub?.receivedAt, 'Deleted-test submission must record wire receivedAt');

        auditFindings.push({
            name: 'Missing / Deleted Test Fallback on /submit',
            status: 'PASSED (Protected)',
            detail: 'Submission with missing/deleted test config succeeded cleanly (HTTP 200) using durationMinutes fallback.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 9: Offline Sync After Draft Save & Long Disconnect (Exact Checkpoint Match)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 9] Verifying Legitimate Offline Sync After Draft Save + Long Disconnect...');
    {
        mockCurrentUser = { id: candidateId, _id: candidateId, role: 'candidate', studentId: 'STU99999', username: 'auditcand' };
        const subId = 'sub_offline_sync_exact_009';
        const now = Date.now();
        const startedAtMs = now - (60 * 60 * 1000); // Started 60m ago (30m exam)
        const checkpointTime = startedAtMs + (25 * 60 * 1000); // Heartbeat checkpoint at minute 25
        const draftSaveTime = startedAtMs + (26 * 60 * 1000); // Draft save at minute 26 overwrote lastHeartbeatAt
        const offlineFinishElapsedMs = 4 * 60 * 1000; // Finished offline at minute 29!

        const validCheckpointToken = crypto
            .createHmac('sha256', process.env.JWT_SECRET || 'bics_exam_audit_secret')
            .update(`${subId}:${checkpointTime}:started`)
            .digest('hex');

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789009',
            testId,
            candidateId,
            studentId: 'STU99999',
            candidateName: 'Audit Candidate',
            durationMinutes: 30,
            startedAt: new Date(startedAtMs),
            lastHeartbeatAt: new Date(draftSaveTime), // Later than checkpoint!
            lastCheckpointServerTime: checkpointTime,
            status: 'started',
            proctoringLog: { events: [], snapshots: [] },
            answers: []
        });
        saveJSONData(db);

        // Save one more draft at minute 60 right before submit, mutating lastHeartbeatAt to "now", to verify isolation
        await request('PUT', `/api/tests/draft/${subId}`, {
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        const res = await request('POST', '/api/tests/submit', {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual',
            isOfflineSync: true,
            lastCheckpointToken: validCheckpointToken,
            lastCheckpointServerTime: checkpointTime,
            elapsedSinceCheckpointMs: offlineFinishElapsedMs,
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        assert.strictEqual(res.status, 200, `Offline sync submit must return 200, got ${res.status}`);
        const savedSub = getJSONData().testSubmissions.find(s => (s.id || s._id) === subId);
        assert.strictEqual(savedSub?.status, 'submitted', `Legitimate offline sync must NOT be marked overtime (got status=${savedSub?.status}, reason=${savedSub?.submissionReason})`);
        assert.strictEqual(savedSub?.submissionReason, 'manual');
        const expectedMin29Ms = startedAtMs + (29 * 60 * 1000);
        assert.ok(Math.abs(new Date(savedSub.submittedAt).getTime() - expectedMin29Ms) < 1000, 'submittedAt must anchor to minute 29');
        assert.ok(Math.abs(new Date(savedSub.receivedAt).getTime() - Date.now()) < 5000, 'receivedAt must reflect current wire arrival (minute 60)');

        auditFindings.push({
            name: 'Dedicated Checkpoint Field & Offline Sync Recovery',
            status: 'PASSED (Verified)',
            detail: 'Offline submission anchored cleanly to minute 29 despite later /draft lastHeartbeatAt overwrites, while receivedAt logged minute 60 arrival.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 10: receivedAt Audit Trail & 45s Transit Latency Calibration
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 10] Verifying receivedAt Persistence & 45s Transit Budget Calibration...');
    {
        const now = Date.now();
        // 10A: timer_completed arriving 30s past 30m deadline -> capped to 30m, receivedAt = 30m30s
        const subTimerId = 'sub_transit_timer_010';
        const timerStartMs = now - ((30 * 60 + 30) * 1000);
        const timerDeadlineMs = timerStartMs + (30 * 60 * 1000);

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subTimerId);
        db.testSubmissions.push({
            id: subTimerId,
            _id: subTimerId,
            submissionRefId: '123456789010',
            testId,
            candidateId,
            studentId: 'STU99999',
            durationMinutes: 30,
            startedAt: new Date(timerStartMs),
            lastHeartbeatAt: new Date(now),
            status: 'started',
            proctoringLog: { events: [], snapshots: [] },
            answers: []
        });
        saveJSONData(db);

        await request('POST', '/api/tests/submit', {
            submissionId: subTimerId,
            status: 'submitted',
            submissionReason: 'timer_completed',
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        const timerSaved = getJSONData().testSubmissions.find(s => (s.id || s._id) === subTimerId);
        assert.strictEqual(new Date(timerSaved.submittedAt).getTime(), timerDeadlineMs, 'timer_completed within 45s budget must cap submittedAt to deadline');
        assert.ok((new Date(timerSaved.receivedAt).getTime() - timerDeadlineMs) >= 29000, 'receivedAt must capture the actual +30s arrival timestamp');

        // 10B: manual submit arriving 30s past deadline -> NOT capped!
        const subManualId = 'sub_transit_manual_010b';
        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subManualId);
        db.testSubmissions.push({
            id: subManualId,
            _id: subManualId,
            submissionRefId: '123456789011',
            testId,
            candidateId,
            studentId: 'STU99999',
            durationMinutes: 30,
            startedAt: new Date(timerStartMs),
            lastHeartbeatAt: new Date(now),
            status: 'started',
            proctoringLog: { events: [], snapshots: [] },
            answers: []
        });
        saveJSONData(db);

        await request('POST', '/api/tests/submit', {
            submissionId: subManualId,
            status: 'submitted',
            submissionReason: 'manual',
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
        });

        const manualSaved = getJSONData().testSubmissions.find(s => (s.id || s._id) === subManualId);
        assert.ok((new Date(manualSaved.submittedAt).getTime() - timerDeadlineMs) >= 29000, 'Manual late submit (+30s) must preserve uncapped arrival timestamp');

        auditFindings.push({
            name: '45s Transit Budget & receivedAt Wire Audit',
            status: 'PASSED (Verified)',
            detail: 'timer_completed (+30s) capped submittedAt to deadline while preserving +30s receivedAt; manual (+30s) stayed uncapped.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 11: reconcileProctoringLog Clamping, Invalid Dates & Pre-Start Exemptions
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 11] Verifying reconcileProctoringLog Clamping, startTime/endTime & NaN Safety...');
    {
        // 11A: 2-arg backward compatibility without bounds must NOT clamp to NaN
        const twoArgRec = testsRouter.reconcileProctoringLog(
            { events: [] },
            {
                events: [
                    { type: 'TAB_SWITCH', timestamp: '2026-10-16T10:05:00Z', details: 'Historic valid' },
                    { type: 'FULLSCREEN_EXIT', timestamp: 'not-a-valid-date', startTime: 'bad', endTime: 'bad', durationSeconds: -50, details: 'Bad date test' }
                ]
            }
        );
        assert.strictEqual(new Date(twoArgRec.events[0].timestamp).toISOString(), '2026-10-16T10:05:00.000Z');
        const badDateEv = twoArgRec.events.find(e => e.details === 'Bad date test');
        assert.ok(Number.isFinite(new Date(badDateEv.timestamp).getTime()), 'Invalid date must be replaced even without bounds');
        assert.ok(Number.isFinite(new Date(badDateEv.startTime).getTime()), 'Invalid startTime must be replaced');
        assert.ok(Number.isFinite(new Date(badDateEv.endTime).getTime()), 'Invalid endTime must be replaced');
        assert.strictEqual(badDateEv.durationSeconds, 0, 'Negative duration must sanitize to 0');

        // 11B: Final /submit clamping (future violation clamped, pre-start consent/biometric exempted, invalid dates fixed)
        const subId = 'sub_reconcile_clamp_011';
        const now = Date.now();
        const startedAtMs = now - (10 * 60 * 1000); // Started 10m ago (600s elapsed)
        const preExamTime = new Date(startedAtMs - (6 * 60 * 1000)); // 6m prior to start

        db.testSubmissions = db.testSubmissions.filter(s => (s.id || s._id) !== subId);
        db.testSubmissions.push({
            id: subId,
            _id: subId,
            submissionRefId: '123456789012',
            testId,
            candidateId,
            studentId: 'STU99999',
            durationMinutes: 30,
            startedAt: new Date(startedAtMs),
            lastHeartbeatAt: new Date(now),
            status: 'started',
            proctoringLog: { events: [], snapshots: [] },
            answers: []
        });
        saveJSONData(db);

        await request('POST', '/api/tests/submit', {
            submissionId: subId,
            status: 'submitted',
            submissionReason: 'manual',
            answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }],
            proctoringLog: {
                events: [
                    { type: 'CONSENT_ACCEPTED', timestamp: preExamTime.toISOString(), details: 'Pre-exam consent' },
                    { type: 'BIOMETRIC_VERIFIED', timestamp: preExamTime.toISOString(), details: 'Pre-exam biometrics' },
                    {
                        type: 'FULLSCREEN_EXIT',
                        timestamp: '2099-01-01T00:00:00.000Z',
                        startTime: '2099-01-01T00:00:00.000Z',
                        endTime: '2099-01-01T00:05:00.000Z',
                        durationSeconds: 999999,
                        details: 'Spoofed future exit'
                    },
                    {
                        type: 'TAB_SWITCH',
                        timestamp: 'invalid-date-string',
                        startTime: 'invalid',
                        endTime: 'invalid',
                        details: 'Malformed date switch'
                    }
                ]
            }
        });

        const clampedSub = getJSONData().testSubmissions.find(s => (s.id || s._id) === subId);
        const evList = clampedSub.proctoringLog.events;
        const consentEv = evList.find(e => e.type === 'CONSENT_ACCEPTED');
        const bioEv = evList.find(e => e.type === 'BIOMETRIC_VERIFIED');
        const spoofEv = evList.find(e => e.details === 'Spoofed future exit');
        const malEv = evList.find(e => e.details === 'Malformed date switch');

        assert.strictEqual(new Date(consentEv.timestamp).getTime(), preExamTime.getTime(), 'CONSENT_ACCEPTED pre-start time preserved on submit');
        assert.strictEqual(new Date(bioEv.timestamp).getTime(), preExamTime.getTime(), 'BIOMETRIC_VERIFIED pre-start time preserved on submit');
        assert.ok(new Date(spoofEv.timestamp).getTime() <= Date.now(), 'Future timestamp clamped to <= serverNow');
        assert.ok(new Date(spoofEv.startTime).getTime() <= Date.now() && new Date(spoofEv.startTime).getTime() >= startedAtMs, 'Future startTime clamped to [startedAt, serverNow]');
        assert.ok(new Date(spoofEv.endTime).getTime() <= Date.now() && new Date(spoofEv.endTime).getTime() >= new Date(spoofEv.startTime).getTime(), 'Future endTime clamped and >= startTime');
        assert.ok(spoofEv.durationSeconds <= 605, `Duration clamped to <= elapsed seconds (got ${spoofEv.durationSeconds})`);
        assert.ok(Number.isFinite(new Date(malEv.timestamp).getTime()) && new Date(malEv.timestamp).getTime() >= startedAtMs, 'Malformed date replaced cleanly');

        auditFindings.push({
            name: 'reconcileProctoringLog Clamping & Safety',
            status: 'PASSED (Verified)',
            detail: 'Future startTime/endTime/duration clamped cleanly, malformed dates rejected, pre-start events exempted, 2-arg calls safe.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 12: Real Dual-Auth Perimeter (/scan vs /biometrics/challenge)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 12] Verifying authenticateToken Exam-Token Rejection (/scan) & /biometrics/challenge Dual-Auth...');
    {
        const authApp = express();
        authApp.use(bodyParser.json());
        authApp.use('/api', authorizeApiRequest);
        authApp.use('/api/tests', testsRouter);
        authApp.use('/api/attendance', examAttendanceRouter);

        const authPipe = `\\\\.\\pipe\\bics_auth_audit_${process.pid}_${Date.now()}`;
        const authSrv = http.createServer(authApp);
        await new Promise(r => authSrv.listen(authPipe, r));

        const reqAuthApp = (method, urlPath, body = null, headers = {}) => new Promise((resolve, reject) => {
            const r = http.request({
                socketPath: authPipe,
                path: urlPath,
                method,
                headers: { 'Host': '127.0.0.1:5000', 'Content-Type': 'application/json', ...headers }
            }, (res) => {
                let d = '';
                res.on('data', c => d += c);
                res.on('end', () => {
                    let p = d;
                    try { p = JSON.parse(d); } catch {}
                    resolve({ status: res.statusCode, body: p });
                });
            });
            r.on('error', reject);
            if (body) r.write(JSON.stringify(body));
            r.end();
        });

        try {
            const examTok = 'tok_dual_auth_probe_' + Date.now();
            db.tokens = db.tokens.filter(t => t.token !== examTok);
            db.tokens.push({ token: examTok, candidateId, testId, createdAt: new Date(), expiresAt: new Date(Date.now() + 3600000) });
            saveJSONData(db);

            // 12A: Exam token sent as Bearer to portal route /api/attendance/scan MUST get 401
            const scanRes = await reqAuthApp('POST', '/api/attendance/scan', { token: 'ATT-123' }, {
                'Authorization': `Bearer ${examTok}`
            });
            assert.strictEqual(scanRes.status, 401, `/api/attendance/scan must reject exam-token Bearer with 401 (got ${scanRes.status})`);

            // 12B: Stale portal Bearer + valid x-exam-token on GET /api/tests/biometrics/challenge MUST get 200
            const chRes = await reqAuthApp('GET', '/api/tests/biometrics/challenge', null, {
                'Authorization': 'Bearer invalid.stale.jwt',
                'x-exam-token': examTok
            });
            assert.strictEqual(chRes.status, 200, `/api/tests/biometrics/challenge must succeed (200) with stale Bearer + x-exam-token (got ${chRes.status})`);
            assert.ok(chRes.body?.challengeId && chRes.body?.action, 'Challenge payload must include challengeId and action');
        } finally {
            authSrv.close();
        }

        auditFindings.push({
            name: 'Dual-Auth Perimeter & Biometric Challenge',
            status: 'PASSED (Verified)',
            detail: '/api/attendance/scan rejected exam token with 401 while /api/tests/biometrics/challenge accepted stale Bearer + x-exam-token (200).'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 13: Simulated Mongo Path (Reaped ReferenceError + Deleted Test)
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 13] Verifying MongoDB Code Path for TDZ Fix & Deleted Test Config...');
    {
        const origUseMongo = dbState.useMongo;
        const origTestFindOne = TestConfigModel.findOne;
        const origSubFindOne = TestSubmissionModel.findOne;

        try {
            dbState.useMongo = true;
            const reapedSubId = new mongoose.Types.ObjectId();
            const activeSubId = new mongoose.Types.ObjectId();
            const mTestId = new mongoose.Types.ObjectId();
            const mCandId = new mongoose.Types.ObjectId();

            mockCurrentUser = { id: String(mCandId), _id: String(mCandId), role: 'candidate', studentId: 'STU99999', username: 'auditcand' };

            const reapedMockDoc = {
                _id: reapedSubId,
                submissionRefId: '999000111222',
                testId: mTestId,
                candidateId: mCandId,
                studentId: 'STU99999',
                durationMinutes: 30,
                startedAt: new Date(Date.now() - 90 * 60 * 1000),
                status: 'auto-submitted',
                submissionReason: 'dead_man_reaper',
                toObject: function() { return { ...this }; }
            };

            const deletedTestActiveDoc = {
                _id: activeSubId,
                submissionRefId: '999000111333',
                testId: mTestId,
                candidateId: mCandId,
                studentId: 'STU99999',
                durationMinutes: 30,
                startedAt: new Date(Date.now() - 10 * 60 * 1000),
                lastHeartbeatAt: new Date(),
                status: 'started',
                proctoringLog: { events: [], snapshots: [] },
                answers: [],
                markModified: () => {},
                save: async function() { return this; },
                toObject: function() { return { ...this }; }
            };

            TestSubmissionModel.findOne = (query) => {
                const target = (String(query?._id) === String(reapedSubId) || query?.submissionRefId === '999000111222')
                    ? reapedMockDoc
                    : ((String(query?._id) === String(activeSubId) || query?.submissionRefId === '999000111333') ? deletedTestActiveDoc : null);
                const wrapper = {
                    select: () => wrapper,
                    then: (resolve) => resolve(target)
                };
                return wrapper;
            };
            TestConfigModel.findOne = async () => null; // Simulate deleted/missing TestConfig

            // 13A: Reaped submission in Mongo path must return 409, NOT 500 ReferenceError!
            const reapRes = await request('POST', '/api/tests/submit', {
                submissionId: String(reapedSubId),
                status: 'submitted',
                answers: []
            });
            assert.strictEqual(reapRes.status, 409, `Mongo path reaped resubmit must return 409 (got ${reapRes.status}: ${JSON.stringify(reapRes.body)})`);

            // 13B: Missing TestConfig in Mongo path must return 200, NOT 500 TypeError!
            const delRes = await request('POST', '/api/tests/submit', {
                submissionId: String(activeSubId),
                status: 'submitted',
                submissionReason: 'manual',
                answers: [{ questionId: 'q1', type: 'scc', selectedOptionIndex: 1 }]
            });
            assert.strictEqual(delRes.status, 200, `Mongo path missing test must return 200 (got ${delRes.status}: ${JSON.stringify(delRes.body)})`);
            assert.ok(deletedTestActiveDoc.receivedAt instanceof Date, 'Mongo path must populate receivedAt Date');
        } finally {
            dbState.useMongo = origUseMongo;
            TestConfigModel.findOne = origTestFindOne;
            TestSubmissionModel.findOne = origSubFindOne;
            mockCurrentUser = { id: candidateId, _id: candidateId, role: 'candidate', studentId: 'STU99999', username: 'auditcand' };
        }

        auditFindings.push({
            name: 'Mongo Path TDZ Fix & Missing Test Fallback',
            status: 'PASSED (Verified)',
            detail: 'Mongo path cleanly returned 409 for overdue reaped session (zero ReferenceError) and 200 when TestConfig was missing.'
        });
    }

    // -------------------------------------------------------------------------
    // EDGE CASE 14: Complete Pre-Active -> Active -> Post-Active Workflow E2E
    // -------------------------------------------------------------------------
    console.log('\n[PROBE 14] Verifying Complete End-to-End Pre-Active -> Active -> Post-Active Workflow...');
    {
        const wfApp = express();
        wfApp.use(bodyParser.json({ limit: '10mb' }));
        wfApp.use('/api', authorizeApiRequest);
        wfApp.use('/api/tests', testsRouter);
        wfApp.use('/api/admin/tests', adminTestsRouter);
        wfApp.use('/api/tests/proctoring', proctoringRouter);
        wfApp.use('/api', objectionsRouter);

        const wfPipe = `\\\\.\\pipe\\bics_wf_audit_${process.pid}_${Date.now()}`;
        const wfSrv = http.createServer(wfApp);
        await new Promise(r => wfSrv.listen(wfPipe, r));

        const wfReq = (method, urlPath, body = null, headers = {}) => new Promise((resolve, reject) => {
            const r = http.request({
                socketPath: wfPipe,
                path: urlPath,
                method,
                headers: { 'Host': '127.0.0.1:5000', 'Content-Type': 'application/json', ...headers }
            }, (res) => {
                let d = '';
                res.on('data', c => d += c);
                res.on('end', () => {
                    let p = d;
                    try { p = JSON.parse(d); } catch {}
                    resolve({ status: res.statusCode, body: p });
                });
            });
            r.on('error', reject);
            if (body) r.write(JSON.stringify(body));
            r.end();
        });

        try {
            const adminJwt = generateToken({ id: 'admin_wf', role: 'admin', username: 'admin' });
            const wfCandId = 'cand_wf_e2e_014';
            const wfTestId = 'test_wf_e2e_014';

            const curDb = getJSONData();
            curDb.candidates = curDb.candidates.filter(c => (c.id || c._id) !== wfCandId);
            curDb.candidates.push({
                _id: wfCandId,
                id: wfCandId,
                name: 'Workflow Candidate',
                studentId: 'STU88814',
                username: 'wfcand',
                registrationStatus: 'Approved'
            });
            curDb.tests = curDb.tests.filter(t => (t.id || t._id) !== wfTestId);
            curDb.tests.push({
                _id: wfTestId,
                id: wfTestId,
                title: 'Full Lifecycle Verification Exam',
                course: 'Algorithms',
                courseCode: 'CS301',
                duration: 45,
                marks: 30,
                isPublished: true,
                verificationStatus: 'not_released',
                questions: [
                    { id: 'wq1', _id: 'wq1', type: 'scc', text: '2+2?', points: 10, correctOptionIndex: 1, options: ['3', '4', '5'] },
                    { id: 'wq2', _id: 'wq2', type: 'scc', text: '3+3?', points: 20, correctOptionIndex: 0, options: ['6', '7', '8'] }
                ]
            });
            curDb.testSubmissions = curDb.testSubmissions.filter(s => String(s.candidateId) !== wfCandId);
            saveJSONData(curDb);

            const candJwt = generateToken({ id: wfCandId, role: 'student', studentId: 'STU88814', username: 'wfcand' });
            const candHeaders = { 'Authorization': `Bearer ${candJwt}` };
            const adminHeaders = { 'Authorization': `Bearer ${adminJwt}` };

            // --- PHASE 1: PRE-ACTIVE ---
            const activeRes = await wfReq('GET', '/api/tests/active', null, candHeaders);
            assert.strictEqual(activeRes.status, 200);
            assert.ok(activeRes.body.some(t => t.id === wfTestId || t._id === wfTestId), 'Published test visible in /active');

            const tokGenRes = await wfReq('POST', '/api/tests/generate-token', { testId: wfTestId }, candHeaders);
            assert.strictEqual(tokGenRes.status, 200);
            const examToken = tokGenRes.body.token;
            const dualHeaders = { 'Authorization': `Bearer ${candJwt}`, 'x-exam-token': examToken };

            const verTokRes = await wfReq('POST', '/api/tests/verify-token', { token: examToken }, dualHeaders);
            assert.strictEqual(verTokRes.status, 200);
            assert.strictEqual(verTokRes.body.test.questions[0].correctOptionIndex, undefined, 'verify-token strips answer keys');

            const precheckRes = await wfReq('POST', '/api/tests/precheck', {
                testId: wfTestId,
                probes: { camera: true, microphone: true, audioCtx: true }
            }, dualHeaders);
            assert.strictEqual(precheckRes.status, 200);
            const startTicket = precheckRes.body.startTicket;

            const staleDual = { 'Authorization': 'Bearer stale.token.invalid', 'x-exam-token': examToken };
            const chRes = await wfReq('GET', '/api/tests/biometrics/challenge', null, staleDual);
            assert.strictEqual(chRes.status, 200);

            // --- PHASE 2: ACTIVE ---
            const startRes = await wfReq('POST', `/api/tests/start/${wfTestId}`, { startTicket }, dualHeaders);
            assert.strictEqual(startRes.status, 200);
            const wfSubId = startRes.body.submission.id || startRes.body.submission._id;
            assert.strictEqual(startRes.body.submission.status, 'started');

            // Heartbeat issues checkpoint token & persists lastCheckpointServerTime
            const hbRes = await wfReq('POST', `/api/tests/heartbeat/${wfSubId}`, {}, dualHeaders);
            assert.strictEqual(hbRes.status, 200);
            assert.ok(hbRes.body.checkpointToken && hbRes.body.serverTime, 'Heartbeat returns checkpointToken and serverTime');

            // Draft save updates answers cleanly without breaking checkpoint token
            const draftRes = await wfReq('PUT', `/api/tests/draft/${wfSubId}`, {
                answers: [{ questionId: 'wq1', type: 'scc', selectedOptionIndex: 1 }]
            }, dualHeaders);
            assert.strictEqual(draftRes.status, 200);

            // Re-try verify-token on active session -> blocked with 400 (single-session lock)
            const reloadBlock = await wfReq('POST', '/api/tests/verify-token', { token: examToken }, dualHeaders);
            assert.strictEqual(reloadBlock.status, 400);

            // Final submit (Q1 correct = 10 pts, Q2 wrong = 0 pts)
            const subRes = await wfReq('POST', '/api/tests/submit', {
                submissionId: wfSubId,
                status: 'submitted',
                submissionReason: 'manual',
                answers: [
                    { questionId: 'wq1', type: 'scc', selectedOptionIndex: 1 },
                    { questionId: 'wq2', type: 'scc', selectedOptionIndex: 2 }
                ]
            }, dualHeaders);
            assert.strictEqual(subRes.status, 200);
            assert.strictEqual(subRes.body.submission.totalScore, 10);
            assert.ok(subRes.body.submission.receivedAt, 'Submit response includes receivedAt');

            // --- PHASE 3: POST-ACTIVE ---
            // Evaluation blocked before release (403)
            const lockedEval = await wfReq('GET', `/api/tests/evaluation/${wfSubId}`, null, candHeaders);
            assert.strictEqual(lockedEval.status, 403);

            // Admin releases evaluation
            const relRes = await wfReq('POST', `/api/admin/tests/toggle-release/${wfTestId}`, { verificationStatus: 'released' }, adminHeaders);
            assert.strictEqual(relRes.status, 200);

            // Admin submissions endpoint includes receivedAt
            const adminSubs = await wfReq('GET', `/api/admin/tests/submissions/${wfTestId}`, null, adminHeaders);
            assert.strictEqual(adminSubs.status, 200);
            assert.ok(adminSubs.body.some(s => s.submissionRefId === subRes.body.submission.submissionRefId && Boolean(s.receivedAt)), 'Admin submissions list includes receivedAt');

            // Candidate views evaluation
            const evalRes = await wfReq('GET', `/api/tests/evaluation/${wfSubId}`, null, candHeaders);
            assert.strictEqual(evalRes.status, 200);

            // Candidate raises objection on Q2, admin resolves (+20 marks -> total 30)
            const objRes = await wfReq('POST', `/api/tests/objection/${wfSubId}`, {
                questionIndex: 1,
                questionId: 'wq2',
                reason: 'Answer Key Discrepancy',
                details: 'Option typo verified'
            }, candHeaders);
            assert.strictEqual(objRes.status, 200);

            const resObj = await wfReq('POST', '/api/admin/tests/objection/resolve', {
                submissionId: wfSubId,
                questionIndex: 1,
                questionId: 'wq2',
                status: 'resolved_accepted',
                revisedMarks: 20,
                adminRemarks: 'Marks awarded'
            }, adminHeaders);
            assert.strictEqual(resObj.status, 200);
            assert.strictEqual(resObj.body.submission?.totalScore, 30, 'Objection resolution updated totalScore to 30');

            // Admin closes verification window -> blocks further evaluation & objections (403)
            const closeRes = await wfReq('POST', `/api/admin/tests/toggle-release/${wfTestId}`, { verificationStatus: 'closed' }, adminHeaders);
            assert.strictEqual(closeRes.status, 200);

            const closedEval = await wfReq('GET', `/api/tests/evaluation/${wfSubId}`, null, candHeaders);
            assert.strictEqual(closedEval.status, 403);
        } finally {
            wfSrv.close();
        }

        auditFindings.push({
            name: 'Full E2E Pre-Active -> Active -> Post-Active Workflow',
            status: 'PASSED (Verified)',
            detail: 'Verified full candidate & admin lifecycle end-to-end with real auth middleware, checkpoints, receivedAt, and objections.'
        });
    }

    server.close();

    console.log('\n======================================================================');
    console.log('                      AUDIT PROBE RESULTS');
    console.log('======================================================================\n');
    auditFindings.forEach((f, idx) => {
        console.log(`[${idx + 1}] ${f.name} -> ${f.status}`);
        console.log(`    Detail: ${f.detail}\n`);
    });

    console.log('🎉 ALL LIFECYCLE EDGE CASES & INTEGRITY PROBES PASSED 100%!\n');
    return auditFindings;
}

if (require.main === module) {
    runAuditSuite().then(() => {
        process.exit(0);
    }).catch(err => {
        console.error('Audit execution error:', err);
        process.exit(1);
    });
}

module.exports = { runAuditSuite };
