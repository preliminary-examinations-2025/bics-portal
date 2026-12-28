/**
 * End-to-End Verification Suite for the Counterfoil Subsystem:
 * - Identity resolution (ObjectId/candidateId -> canonical academic studentId)
 * - IDOR enforcement across both :id and :studentId aliases
 * - Server-side counterfoilActive toggle enforcement
 * - Strict question-count & marks bounds validation
 * - Multi-semester scoping & repeat course isolation (SEM-1 vs SEM-2)
 * - Reject -> MarksLedger exclusion (0m) & cleared approvedAt
 * - Resubmit -> Approve -> Auto-sync to AcademicMarksLedger & grading lock
 * - Malformed ID 404 safety (no CastError 500)
 */

const assert = require('assert');
const fs = require('fs');

function makeRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
        type() {
            return this;
        },
        send(payload) {
            this.body = payload;
            return this;
        }
    };
}

async function runRouteChain(router, method, url, reqInit = {}) {
    const cleanUrl = url.split('?')[0];
    const queryStr = url.includes('?') ? url.split('?')[1] : '';
    const query = Object.fromEntries(new URLSearchParams(queryStr).entries());

    const req = {
        method: method.toUpperCase(),
        url,
        originalUrl: `/api${url}`,
        path: cleanUrl,
        query: { ...query, ...(reqInit.query || {}) },
        params: {},
        body: reqInit.body || {},
        headers: reqInit.headers || {},
        user: reqInit.user || null
    };
    const res = makeRes();

    await new Promise((resolve, reject) => {
        const next = (err) => {
            if (err) return reject(err);
            return resolve();
        };
        const originalJson = res.json.bind(res);
        res.json = (payload) => {
            originalJson(payload);
            resolve();
            return res;
        };
        router.handle(req, res, next);
    });

    return res;
}

async function runTests() {
    console.log('==================================================================');
    console.log('🧪 RUNNING COUNTERFOIL END-TO-END TEST SUITE');
    console.log('==================================================================');

    const dbConfig = require('../config/db');
    dbConfig.dbState.useMongo = false;
    dbConfig.dbState.archiveConnected = false;

    const mainDbExists = fs.existsSync(dbConfig.DB_FILE);
    const mainDbBackup = mainDbExists ? fs.readFileSync(dbConfig.DB_FILE, 'utf8') : null;
    const archDbExists = fs.existsSync(dbConfig.ARCHIVE_DB_FILE);
    const archDbBackup = archDbExists ? fs.readFileSync(dbConfig.ARCHIVE_DB_FILE, 'utf8') : null;

    try {
        const candObjId = '67f1234567890abcdef12345';
        const otherObjId = '67f9999999990abcdef99999';

        dbConfig.saveJSONData({
            candidates: [
                {
                    _id: candObjId,
                    id: candObjId,
                    studentId: '2025001',
                    username: 'umar_2025001',
                    name: 'Umar Khan',
                    rollNo: '2025001',
                    eligible: true,
                    registrationData: { preferredName: 'Umar Khan', studentId: '2025001' }
                },
                {
                    _id: otherObjId,
                    id: otherObjId,
                    studentId: '2025002',
                    username: 'alice_2025002',
                    name: 'Alice Two',
                    rollNo: '2025002',
                    eligible: true
                }
            ],
            admins: [{ _id: 'adm1', username: 'admin', role: 'admin', name: 'System Admin' }],
            config: {
                activeSemesterCode: 'SEM-1',
                counterfoilActive: true,
                examType: 'endsem'
            },
            tests: [],
            testSubmissions: [],
            counterfoilSubmissions: [],
            academicMarksLedgers: [
                {
                    _id: 'led_cs01t',
                    courseCode: 'R526CS01T',
                    courseName: 'Introduction to Computer Science',
                    courseType: 'theory',
                    credits: 4,
                    isLocked: false,
                    studentMarks: [
                        {
                            studentId: '2025001',
                            studentName: 'Umar Khan',
                            rollNo: '2025001',
                            taAssignment: 5,
                            taClassTest: 5,
                            taQuiz: 5,
                            taIdeation: 3,
                            mstWritten: 32,
                            mstWrittenStatus: 'approved',
                            eseWritten: 0,
                            eseWrittenStatus: 'manual'
                        }
                    ]
                }
            ],
            objections: [],
            logs: []
        });

        dbConfig.saveArchiveJSONData({
            semesters: [
                { semesterCode: 'SEM-1', title: 'Semester I', semesterNumber: 1, academicYear: '2026', isActive: true, isArchived: false },
                { semesterCode: 'SEM-2', title: 'Semester II', semesterNumber: 2, academicYear: '2026', isActive: false, isArchived: false }
            ],
            courses: [
                { courseCode: 'R526CS01T', courseName: 'Introduction to Computer Science', courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 1 }
            ],
            studentTranscripts: [],
            repeatAssignments: [],
            resultBatches: []
        });

        const counterfoilRouter = require('../routes/counterfoil');
        const { calculateMarksLedgerEntry } = require('../utils/scoreCalculator');

        const umarUser = { id: candObjId, studentId: '2025001', username: 'umar_2025001', role: 'student' };
        const adminUser = { id: 'admin', username: 'admin', role: 'admin' };

        // 1. Server-side counterfoilActive toggle enforcement
        const dbPaused = dbConfig.getJSONData();
        dbPaused.config.counterfoilActive = false;
        dbConfig.saveJSONData(dbPaused);

        const resDisabled = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: candObjId,
                studentName: 'Umar Khan',
                courseCode: 'R526CS01T',
                courseName: 'Introduction to Computer Science',
                examType: 'endsem',
                questionMarks: [1, 2, 3, 4, 5].map(n => ({ questionNo: n, obtainedMarks: 15, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resDisabled.statusCode, 403, 'Must reject submit with 403 when counterfoilActive is false');

        // Re-enable counterfoil
        dbPaused.config.counterfoilActive = true;
        dbConfig.saveJSONData(dbPaused);

        // 2. Strict question count / bounds validation
        const resBadCount = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: '2025001',
                courseCode: 'R526CS01T',
                examType: 'endsem',
                questionMarks: [{ questionNo: 1, obtainedMarks: 10, maxMarks: 20 }]
            }
        });
        assert.strictEqual(resBadCount.statusCode, 400, 'Must reject endsem with fewer than 5 questions');

        const resOutOfBounds = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: '2025001',
                courseCode: 'R526CS01T',
                examType: 'endsem',
                questionMarks: [25, 10, 10, 10, 10].map((m, i) => ({ questionNo: i + 1, obtainedMarks: m, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resOutOfBounds.statusCode, 400, 'Must reject obtainedMarks exceeding maxMarks per question');

        // 3. Even if frontend/caller passes ObjectId as studentId, backend normalizes to academic studentId ('2025001')
        const resSubmit = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: candObjId, // simulate legacy ObjectId payload
                studentName: 'Umar Khan',
                courseCode: 'r526cs01t',
                examType: 'endsem',
                questionMarks: [16, 16, 16, 16, 16].map((m, i) => ({ questionNo: i + 1, obtainedMarks: m, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resSubmit.statusCode, 200, `Expected 200 on valid submit, got ${JSON.stringify(resSubmit.body)}`);
        assert.strictEqual(resSubmit.body.submission.studentId, '2025001', 'Submitted studentId must resolve to canonical academic ID 2025001');
        assert.strictEqual(resSubmit.body.submission.semesterCode, 'SEM-1');
        assert.strictEqual(resSubmit.body.submission.totalObtained, 80);
        assert.strictEqual(resSubmit.body.submission.totalMax, 100);
        const cfId = resSubmit.body.submission._id;

        // 4. Student immediately sees own submission on GET via ObjectId or studentId, while other student is blocked (403)
        const resGetByObj = await runRouteChain(counterfoilRouter, 'GET', `/counterfoil/my-submissions/${candObjId}?semesterCode=SEM-1`, {
            user: umarUser
        });
        assert.strictEqual(resGetByObj.statusCode, 200);
        assert.strictEqual(resGetByObj.body.length, 1);
        assert.strictEqual(resGetByObj.body[0].studentId, '2025001');

        const resIdorAlias = await runRouteChain(counterfoilRouter, 'GET', `/counterfoil/my-submissions/${otherObjId}`, {
            user: umarUser
        });
        assert.strictEqual(resIdorAlias.statusCode, 403, 'IDOR check must block accessing another candidate counterfoil');

        // 5. Malformed ID on admin action returns 404 safely
        const resMissing = await runRouteChain(counterfoilRouter, 'POST', '/admin/counterfoil/action/not-a-valid-id', {
            user: adminUser,
            body: { status: 'approved' }
        });
        assert.strictEqual(resMissing.statusCode, 404);

        // 6. Admin rejects counterfoil -> cleared marks in ledger (0) & rejected status excluded in scoreCalculator
        const resReject = await runRouteChain(counterfoilRouter, 'POST', `/admin/counterfoil/action/${cfId}`, {
            user: adminUser,
            body: { status: 'rejected', adminRemarks: 'Recheck Q3 total' }
        });
        assert.strictEqual(resReject.statusCode, 200);
        assert.strictEqual(resReject.body.submission.status, 'rejected');
        assert.strictEqual(resReject.body.submission.approvedAt, null);

        const afterRejectDb = dbConfig.getJSONData();
        const rejectedRow = afterRejectDb.academicMarksLedgers[0].studentMarks[0];
        assert.strictEqual(rejectedRow.eseWrittenStatus, 'rejected');
        assert.strictEqual(rejectedRow.eseWritten, 0);
        assert.strictEqual(rejectedRow.scaledEse, 0);

        // Verify scoreCalculator defensively excludes rejected even if numeric field were non-zero
        const calcGuard = calculateMarksLedgerEntry({
            mstWritten: 36,
            mstWrittenStatus: 'rejected',
            eseWritten: 90,
            eseWrittenStatus: 'rejected'
        }, { courseType: 'theory', credits: 4 });
        assert.strictEqual(calcGuard.scaledMst, 0, 'Rejected MST counterfoil must not contribute to scaledMst');
        assert.strictEqual(calcGuard.scaledEse, 0, 'Rejected ESE counterfoil must not contribute to scaledEse');

        // 7. Candidate resubmits after rejection -> Admin approves -> Syncs to MarksLedger & locks further SEM-1 edits
        const resResubmit = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: '2025001',
                courseCode: 'R526CS01T',
                examType: 'endsem',
                questionMarks: [18, 17, 17, 16, 16].map((m, i) => ({ questionNo: i + 1, obtainedMarks: m, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resResubmit.statusCode, 200);
        assert.strictEqual(resResubmit.body.submission.status, 'pending_approval');
        assert.strictEqual(resResubmit.body.submission.totalObtained, 84);

        const resApprove = await runRouteChain(counterfoilRouter, 'POST', `/admin/counterfoil/action/${cfId}`, {
            user: adminUser,
            body: { status: 'approved', adminRemarks: 'Verified sheet' }
        });
        assert.strictEqual(resApprove.statusCode, 200);
        assert.strictEqual(resApprove.body.submission.status, 'approved');
        assert.ok(resApprove.body.submission.approvedAt);

        const afterApproveDb = dbConfig.getJSONData();
        const approvedRow = afterApproveDb.academicMarksLedgers[0].studentMarks[0];
        assert.strictEqual(approvedRow.eseWrittenStatus, 'approved');
        assert.strictEqual(approvedRow.eseWritten, 84);
        assert.strictEqual(approvedRow.scaledEse, 42);
        assert.strictEqual(approvedRow.status, 'PASS');

        // Locked in SEM-1
        const resEditLocked = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: '2025001',
                courseCode: 'R526CS01T',
                examType: 'endsem',
                semesterCode: 'SEM-1',
                questionMarks: [20, 20, 20, 20, 20].map((m, i) => ({ questionNo: i + 1, obtainedMarks: m, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resEditLocked.statusCode, 400, 'Approved SEM-1 counterfoil must not be modifiable in SEM-1');

        // 8. Repeat course in SEM-2 for same courseCode & examType succeeds independently
        const resSem2Submit = await runRouteChain(counterfoilRouter, 'POST', '/counterfoil/submit', {
            user: umarUser,
            body: {
                candidateId: candObjId,
                studentId: '2025001',
                courseCode: 'R526CS01T',
                examType: 'endsem',
                semesterCode: 'SEM-2',
                questionMarks: [15, 15, 15, 15, 15].map((m, i) => ({ questionNo: i + 1, obtainedMarks: m, maxMarks: 20 }))
            }
        });
        assert.strictEqual(resSem2Submit.statusCode, 200, 'Repeat course counterfoil in SEM-2 must not be blocked by SEM-1 approval');
        assert.strictEqual(resSem2Submit.body.submission.semesterCode, 'SEM-2');
        assert.strictEqual(resSem2Submit.body.submission.totalObtained, 75);

        const resGetSem1Only = await runRouteChain(counterfoilRouter, 'GET', `/counterfoil/my-submissions/${candObjId}?semesterCode=SEM-1`, {
            user: umarUser
        });
        assert.strictEqual(resGetSem1Only.body.length, 1);
        assert.strictEqual(resGetSem1Only.body[0].totalObtained, 84);

        const resGetSem2Only = await runRouteChain(counterfoilRouter, 'GET', `/counterfoil/my-submissions/${candObjId}?semesterCode=SEM-2`, {
            user: umarUser
        });
        assert.strictEqual(resGetSem2Only.body.length, 1);
        assert.strictEqual(resGetSem2Only.body[0].totalObtained, 75);

        console.log('ALL COUNTERFOIL E2E ASSERTIONS PASSED SUCCESSFULLY!');
    } finally {
        if (mainDbExists && mainDbBackup !== null) fs.writeFileSync(dbConfig.DB_FILE, mainDbBackup, 'utf8');
        if (archDbExists && archDbBackup !== null) fs.writeFileSync(dbConfig.ARCHIVE_DB_FILE, archDbBackup, 'utf8');
    }
}

runTests().catch((err) => {
    console.error('❌ COUNTERFOIL E2E TEST FAILED:', err);
    process.exit(1);
});
