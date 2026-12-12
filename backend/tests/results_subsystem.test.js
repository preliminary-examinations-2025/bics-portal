/**
 * Comprehensive Verification Suite for Subsystem 1: Results, Grading Engine,
 * 40% Component Review, Dynamic Semesters/Courses & Persistent Archive DB.
 *
 * Isolates db.json & db_archive.json via in-memory snapshot/restore in finally.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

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
        }
    };
}

function getRouteHandler(router, method, routePath) {
    const layer = router.stack.find(
        (l) => l.route && l.route.path === routePath && l.route.methods[method.toLowerCase()]
    );
    if (!layer) {
        throw new Error(`Route ${method.toUpperCase()} ${routePath} not found on router`);
    }
    return layer.route.stack[layer.route.stack.length - 1].handle;
}

async function runTests() {
    console.log('==================================================================');
    console.log('🧪 RUNNING RESULTS, DYNAMIC CATALOG & ARCHIVE TEST SUITE');
    console.log('==================================================================');

    const dbConfig = require('../config/db');
    dbConfig.dbState.useMongo = false;
    dbConfig.dbState.archiveConnected = false;

    const mainDbExists = fs.existsSync(dbConfig.DB_FILE);
    const mainDbBackup = mainDbExists ? fs.readFileSync(dbConfig.DB_FILE, 'utf8') : null;
    const archDbExists = fs.existsSync(dbConfig.ARCHIVE_DB_FILE);
    const archDbBackup = archDbExists ? fs.readFileSync(dbConfig.ARCHIVE_DB_FILE, 'utf8') : null;

    try {
        // Initialize clean JSON DBs for isolated testing
        dbConfig.saveJSONData({
            candidates: [],
            admins: [{ _id: 'adm1', username: 'admin', role: 'admin', name: 'System Admin' }],
            config: {
                activeSemesterCode: 'SEM-1',
                resultsPortalActive: false,
                resultsReleaseAt: null,
                resultsCountdownVisible: true,
                resultsStatus: 'not_declared'
            },
            tests: [],
            testSubmissions: [],
            counterfoilSubmissions: [],
            academicMarksLedgers: [],
            objections: [],
            logs: []
        });
        dbConfig.saveArchiveJSONData({
            semesters: [
                { semesterCode: 'SEM-1', title: 'Semester I (2026)', semesterNumber: 1, academicYear: '2026', isActive: true, isArchived: false }
            ],
            courses: [
                { courseCode: 'R526CS01T', courseName: 'Introduction to Computer Science', courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 1 },
                { courseCode: 'R526CS02L', courseName: 'Programming Fundamentals with C++ Lab', courseType: 'lab', credits: 2, taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 2 }
            ],
            studentTranscripts: [],
            repeatAssignments: [],
            resultBatches: []
        });

        const {
            roundUpToTwoDecimals,
            applyBoundaryRounding,
            getGradeFromScore,
            calculateMarksLedgerEntry,
            calculateSemesterAndCumulativeGpa
        } = require('../utils/scoreCalculator');

        // -----------------------------------------------------------------
        // SECTION 1: Rounding & Ceil Grading Scale
        // -----------------------------------------------------------------
        assert.strictEqual(roundUpToTwoDecimals(89.291), 89.30, 'Should round up to 2 decimals');
        assert.strictEqual(roundUpToTwoDecimals(59.00), 59, 'Exact integer stays unchanged');

        assert.strictEqual(applyBoundaryRounding(59.49), 59.49, '59.49 must NOT bump to 60');
        assert.strictEqual(applyBoundaryRounding(59.50), 60, '59.50 bumps to 60');
        assert.strictEqual(applyBoundaryRounding(69.49), 69.49, '69.49 stays 69.49');
        assert.strictEqual(applyBoundaryRounding(69.50), 70, '69.50 bumps to 70');
        assert.strictEqual(applyBoundaryRounding(79.50), 80, '79.50 bumps to 80');
        assert.strictEqual(applyBoundaryRounding(89.50), 90, '89.50 bumps to 90');
        assert.strictEqual(applyBoundaryRounding(99.50), 100, '99.50 bumps to 100');

        assert.deepStrictEqual(getGradeFromScore(59.49), { grade: 'FF', gradePoint: 0, status: 'FAIL' });
        assert.deepStrictEqual(getGradeFromScore(60.00), { grade: 'DD', gradePoint: 6, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(60.01), { grade: 'CC', gradePoint: 7, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(70.00), { grade: 'CC', gradePoint: 7, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(70.01), { grade: 'BB', gradePoint: 8, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(80.00), { grade: 'BB', gradePoint: 8, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(80.01), { grade: 'AB', gradePoint: 9, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(90.00), { grade: 'AB', gradePoint: 9, status: 'PASS' });
        assert.deepStrictEqual(getGradeFromScore(90.01), { grade: 'AA', gradePoint: 10, status: 'PASS' });
        console.log('✅ Section 1 Passed: Round-up, all-boundary .50 grace, and ceil(score/10) grades verified');

        // -----------------------------------------------------------------
        // SECTION 2: 40% Component Criterion & Admin Review + Fail Classification
        // -----------------------------------------------------------------
        // Theory case: TA 20/20 (5+5+5+5), MST 30/30 (40/40), ESE 15/50 (30/100 -> 30% < 40%) -> Total 65 >= 60
        const theoryPending = calculateMarksLedgerEntry({
            studentId: 'S01',
            taAssignment: 5,
            taClassTest: 5,
            taQuiz: 5,
            taProject: 5,
            mstWritten: 40,
            eseWritten: 30
        }, { courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });

        assert.strictEqual(theoryPending.finalScore, 65);
        assert.strictEqual(theoryPending.componentReviewStatus, 'pending_review', 'ESE < 40% must trigger admin review instead of auto-fail');
        assert.strictEqual(theoryPending.componentMinPassed, false);
        assert.notStrictEqual(theoryPending.status, 'FAIL', 'Must NOT auto-fail before admin review');
        assert.ok(theoryPending.componentShortfalls.some(s => String(s).includes('ESE')), 'Should record ESE shortfall');

        // Admin condones pass
        const theoryCondoned = calculateMarksLedgerEntry({
            ...theoryPending,
            componentReviewStatus: 'condoned_pass'
        }, { courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(theoryCondoned.grade, 'CC');
        assert.strictEqual(theoryCondoned.gradePoint, 7);
        assert.strictEqual(theoryCondoned.status, 'PASS');

        // Admin enforces fail -> since TA(20)+MST(30)+35 = 85 >= 60, classifies ELIGIBLE_REPEAT_ESE internally
        const theoryEnforcedFail = calculateMarksLedgerEntry({
            ...theoryPending,
            componentReviewStatus: 'failed_enforced'
        }, { courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(theoryEnforcedFail.grade, 'FF');
        assert.strictEqual(theoryEnforcedFail.status, 'FAIL');
        assert.strictEqual(theoryEnforcedFail.failResolutionType, 'ELIGIBLE_REPEAT_ESE');
        assert.strictEqual(theoryEnforcedFail.reevaluationEligible, true);

        // Lab case: TA 14/40 (7 + 0 + 3 + 4 = 14 -> 35% < 40%), MST 20/20 (40+40+20), ESE 36/40 (90+90+22.5+22.5=225/250) -> Total 70 >= 60
        const labPending = calculateMarksLedgerEntry({
            studentId: 'S01',
            taPracticalEval: 7,
            taKata: 0,
            taLabQuiz: 3,
            taProject: 4,
            mstWritten: 40,
            mstOnline: 40,
            mstViva: 20,
            eseWritten: 90,
            eseOnline: 90,
            eseExperiment: 22.5,
            eseViva: 22.5
        }, { courseType: 'lab', credits: 2, taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40 });
        assert.strictEqual(labPending.finalScore, 70);
        assert.strictEqual(labPending.componentReviewStatus, 'pending_review');
        assert.notStrictEqual(labPending.status, 'FAIL', 'Lab component < 40% must NOT auto-fail before admin review');
        assert.ok(labPending.componentShortfalls.some(s => String(s).includes('TA')));

        // Direct fails: Lab -> REPEAT_COURSE; Low Theory (TA 5 + MST 10 + ESE 10 -> 5+10+35=50 < 60) -> REPEAT_COURSE
        const labFail = calculateMarksLedgerEntry({
            studentId: 'S02',
            taPracticalEval: 10,
            mstWritten: 20,
            mstOnline: 20,
            mstViva: 10,
            eseWritten: 25,
            eseOnline: 25,
            eseExperiment: 6.25,
            eseViva: 6.25
        }, { courseType: 'lab', credits: 2, taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40 });
        assert.strictEqual(labFail.status, 'FAIL');
        assert.strictEqual(labFail.failResolutionType, 'REPEAT_COURSE');
        assert.strictEqual(labFail.reevaluationEligible, false);

        const theoryDeepFail = calculateMarksLedgerEntry({
            studentId: 'S02',
            taAssignment: 2,
            taClassTest: 2,
            taQuiz: 1,
            taProject: 0,
            mstWritten: 13.33,
            eseWritten: 20
        }, { courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(theoryDeepFail.failResolutionType, 'REPEAT_COURSE');
        assert.strictEqual(theoryDeepFail.reevaluationEligible, false);
        console.log('✅ Section 2 Passed: 40% component review (Theory + Lab) & fail classification verified');

        // -----------------------------------------------------------------
        // SECTION 3: Credit-Weighted SGPA & CGPA Calculation
        // -----------------------------------------------------------------
        // 4 cr CC (7) + 2 cr FF (0) => weighted = 28, regCredits = 6, earnedCredits = 4, SGPA = 4.67
        const gpa1 = calculateSemesterAndCumulativeGpa([
            { credits: 4, gradePoint: 7, grade: 'CC', status: 'PASS' },
            { credits: 2, gradePoint: 0, grade: 'FF', status: 'FAIL' }
        ], []);
        assert.strictEqual(gpa1.creditsRegistered, 6);
        assert.strictEqual(gpa1.creditsEarned, 4);
        assert.strictEqual(gpa1.sgpa, 4.67);
        assert.strictEqual(gpa1.cgpa, 4.67);

        // Multi-semester: SEM-2 adds 4 cr AA (10) => total points = 28 + 40 = 68, total credits = 10 => CGPA = 6.80
        const gpa2 = calculateSemesterAndCumulativeGpa(
            [{ credits: 4, gradePoint: 10, grade: 'AA', status: 'PASS' }],
            [{ semesterCode: 'SEM-1', courses: [{ credits: 4, gradePoint: 7, grade: 'CC', status: 'PASS' }, { credits: 2, gradePoint: 0, grade: 'FF', status: 'FAIL' }] }]
        );
        assert.strictEqual(gpa2.sgpa, 10);
        assert.strictEqual(gpa2.cgpa, 6.8);
        console.log('✅ Section 3 Passed: Credit-weighted SGPA & cumulative multi-semester CGPA verified');

        // -----------------------------------------------------------------
        // SECTION 4: Express Routers Integration (Verification Gate, Timer, Hold, Cross-Sem Persistence)
        // -----------------------------------------------------------------
        const resultsRouter = require('../routes/results');
        const catalogRouter = require('../routes/academicCatalog');

        const getStatusHandler = getRouteHandler(resultsRouter, 'get', '/status');
        const getReadinessHandler = getRouteHandler(resultsRouter, 'get', '/readiness-audit');
        const resolveComponentHandler = getRouteHandler(resultsRouter, 'post', '/resolve-component-review');
        const approveSnapshotHandler = getRouteHandler(resultsRouter, 'post', '/approve-and-snapshot');
        const scheduleTimerHandler = getRouteHandler(resultsRouter, 'post', '/schedule-timer');
        const publishNowHandler = getRouteHandler(resultsRouter, 'post', '/publish-now');
        const candidateHoldHandler = getRouteHandler(resultsRouter, 'post', '/candidate-hold');
        const archiveTransitionHandler = getRouteHandler(resultsRouter, 'post', '/archive-semester-transition');
        const myResultHandler = getRouteHandler(resultsRouter, 'get', '/my');
        const verifyResultHandler = getRouteHandler(resultsRouter, 'get', '/verify/:resultRefId');

        const getSemestersHandler = getRouteHandler(catalogRouter, 'get', '/semesters');
        const getCatalogHandler = getRouteHandler(catalogRouter, 'get', '/catalog');
        const getRepeatObligHandler = getRouteHandler(catalogRouter, 'get', '/repeat-obligations');
        const getArchiveLinksHandler = getRouteHandler(catalogRouter, 'get', '/archive-links');
        const createSemHandler = getRouteHandler(catalogRouter, 'post', '/semesters');
        const activateSemHandler = getRouteHandler(catalogRouter, 'post', '/semesters/activate/:semesterCode');
        const upsertCourseHandler = getRouteHandler(catalogRouter, 'post', '/');
        const activeCoursesHandler = getRouteHandler(catalogRouter, 'get', '/active');
        const linkArchiveHandler = getRouteHandler(catalogRouter, 'post', '/archive-links/link');
        const assignRepeatHandler = getRouteHandler(catalogRouter, 'post', '/repeat-assignments');

        const adminReqUser = { username: 'admin', role: 'admin', id: 'adm1' };

        // Seed 2 candidates + blockers (unlocked ledger + pending_review component + pending counterfoil + unverified OT)
        const db = dbConfig.getJSONData();
        db.candidates = [
            { _id: 'cand1', id: 'cand1', studentId: '2026001', username: 'alice_s1', name: 'Alice One', eligible: true, registrationData: { preferredName: 'Alice One', rollNo: '2026001' } },
            { _id: 'cand2', id: 'cand2', studentId: '2026002', username: 'bob_s1', name: 'Bob Two', eligible: true, registrationData: { preferredName: 'Bob Two', rollNo: '2026002' } }
        ];
        db.counterfoilSubmissions = [
            { _id: 'cf1', studentId: '2026001', examType: 'endsem', courseCode: 'R526CS01T', status: 'pending_approval' }
        ];
        db.tests = [
            { _id: 'testLab', title: 'C++ Lab Quiz', courseCode: 'R526CS02L', verificationStatus: 'pending', isPublished: true, isArchived: false }
        ];
        db.academicMarksLedgers = [
            {
                _id: 'led1',
                courseCode: 'R526CS01T',
                courseName: 'Introduction to Computer Science',
                courseType: 'theory',
                isLocked: false,
                studentMarks: [
                    // 40% shortfall pending_review (TA 20, MST 30, ESE 15)
                    theoryPending,
                    { ...calculateMarksLedgerEntry({ studentId: '2026002', taAssignment: 5, taClassTest: 5, taQuiz: 5, taProject: 3, mstWritten: 33.34, eseWritten: 80 }, { courseType: 'theory', credits: 4 }), studentName: 'Bob Two' }
                ]
            },
            {
                _id: 'led2',
                courseCode: 'R526CS02L',
                courseName: 'Programming Fundamentals with C++ Lab',
                courseType: 'lab',
                isLocked: true,
                linkedOnlineTestIds: { mstOnline: 'testLab', eseOnline: 'testLab' },
                studentMarks: [
                    { ...calculateMarksLedgerEntry({ studentId: '2026001', taPracticalEval: 18, taKata: 5, taLabQuiz: 5, taProject: 9, mstWritten: 36, mstOnline: 36, mstViva: 18, eseWritten: 92, eseOnline: 92, eseExperiment: 23, eseViva: 23 }, { courseType: 'lab', credits: 2 }), studentName: 'Alice One' },
                    { ...calculateMarksLedgerEntry({ studentId: '2026002', taPracticalEval: 10, mstWritten: 20, mstOnline: 20, mstViva: 10, eseWritten: 25, eseOnline: 25, eseExperiment: 6.25, eseViva: 6.25 }, { courseType: 'lab', credits: 2 }), studentName: 'Bob Two' }
                ]
            }
        ];
        // Fix STU01 studentId match in led1
        db.academicMarksLedgers[0].studentMarks[0].studentId = '2026001';
        db.academicMarksLedgers[0].studentMarks[0].studentName = 'Alice One';
        dbConfig.saveJSONData(db);

        // 4A. Gate blocks snapshot AND timer when prerequisites fail
        const resBlockedTimer = makeRes();
        await scheduleTimerHandler({ user: adminReqUser, body: { semesterCode: 'SEM-1', resultsReleaseAt: new Date(Date.now() + 60000).toISOString() } }, resBlockedTimer);
        assert.strictEqual(resBlockedTimer.statusCode, 409, 'Timer must be hard-blocked before snapshot verification');

        const resBlockedSnap = makeRes();
        await approveSnapshotHandler({ user: adminReqUser, body: { semesterCode: 'SEM-1' } }, resBlockedSnap);
        assert.strictEqual(resBlockedSnap.statusCode, 409, 'Snapshot must block when ledgers unlocked / counterfoil pending / test unverified / 40% pending_review');
        assert.ok(resBlockedSnap.body.blockers.length >= 4, `Expected at least 4 distinct blockers, got ${resBlockedSnap.body.blockers.length}`);

        // 4B. Clear blockers properly via admin review + lock + approve + close test
        const resReview = makeRes();
        await resolveComponentHandler({
            user: adminReqUser,
            body: { courseCode: 'R526CS01T', studentId: '2026001', decision: 'condoned_pass', note: 'Grace approved by committee' }
        }, resReview);
        assert.strictEqual(resReview.statusCode, 200);
        assert.strictEqual(resReview.body.entry.grade, 'CC');

        const dbClean = dbConfig.getJSONData();
        dbClean.counterfoilSubmissions[0].status = 'approved';
        dbClean.tests[0].verificationStatus = 'closed';
        dbClean.academicMarksLedgers[0].isLocked = true;
        dbConfig.saveJSONData(dbClean);

        const resSnapOk = makeRes();
        await approveSnapshotHandler({ user: adminReqUser, body: { semesterCode: 'SEM-1', approvalNotes: 'Verified all sheets' } }, resSnapOk);
        assert.strictEqual(resSnapOk.statusCode, 200, `Snapshot should pass once verified; got ${JSON.stringify(resSnapOk.body)}`);

        // Verify all Admin Results & Catalog read endpoints work cleanly without missing imports
        for (const [fn, reqObj] of [
            [getStatusHandler, { user: adminReqUser, query: { semesterCode: 'SEM-1' } }],
            [getReadinessHandler, { user: adminReqUser, query: { semesterCode: 'SEM-1' } }],
            [getSemestersHandler, { query: {} }],
            [getCatalogHandler, { query: { semesterCode: 'SEM-1' } }],
            [getRepeatObligHandler, { user: adminReqUser, query: {} }],
            [getArchiveLinksHandler, { user: adminReqUser, query: {} }]
        ]) {
            const r = makeRes();
            await fn(reqObj, r);
            assert.strictEqual(r.statusCode, 200, `Expected 200 on read handler`);
            assert.strictEqual(r.body.success, true);
        }

        // 4C. Schedule timer in the future -> student sees scheduled countdown, zero marks leaked!
        const resSchedule = makeRes();
        await scheduleTimerHandler({
            user: adminReqUser,
            body: { semesterCode: 'SEM-1', resultsReleaseAt: new Date(Date.now() + 120000).toISOString(), countdownVisibleToStudents: true }
        }, resSchedule);
        assert.strictEqual(resSchedule.statusCode, 200);
        assert.strictEqual(resSchedule.body.batch.status, 'scheduled');

        const resMyScheduled = makeRes();
        await myResultHandler({ user: { id: 'cand1', role: 'candidate', studentId: '2026001' }, query: {} }, resMyScheduled);
        assert.strictEqual(resMyScheduled.statusCode, 200);
        assert.strictEqual(resMyScheduled.body.state, 'countdown');
        assert.strictEqual(resMyScheduled.body.courses, undefined, 'Must NOT leak grades before timer hits zero');

        // 4D. Publish now -> verify student table strictly hides internal rules & breakups + verify individual hold
        const resPublish = makeRes();
        await publishNowHandler({ user: adminReqUser, body: { semesterCode: 'SEM-1' } }, resPublish);
        assert.strictEqual(resPublish.statusCode, 200);

        const resMyPublished = makeRes();
        await myResultHandler({ user: { id: 'cand1', role: 'candidate', studentId: '2026001' }, query: {} }, resMyPublished);
        assert.strictEqual(resMyPublished.statusCode, 200);
        assert.strictEqual(resMyPublished.body.state, 'published');
        assert.strictEqual(resMyPublished.body.courses.length, 2);
        const firstRow = resMyPublished.body.courses[0];
        assert.ok(firstRow.srNo === 1 && firstRow.courseCode && firstRow.courseName && firstRow.totalMarks !== undefined && firstRow.grade);
        assert.strictEqual(firstRow.ta, undefined, 'Student view must strip TA breakup');
        assert.strictEqual(firstRow.mst, undefined, 'Student view must strip MST breakup');
        assert.strictEqual(firstRow.ese, undefined, 'Student view must strip ESE breakup');
        assert.strictEqual(firstRow.failResolutionType, undefined, 'Student view must strip internal fail/revaluation flags');
        assert.ok(resMyPublished.body.disclaimer.includes('computer-generated'));

        // Public seal verification endpoint
        const resVerify = makeRes();
        await verifyResultHandler({ params: { resultRefId: resMyPublished.body.resultRefId } }, resVerify);
        assert.strictEqual(resVerify.statusCode, 200);
        assert.strictEqual(resVerify.body.valid, true);
        assert.strictEqual(resVerify.body.sgpa, resMyPublished.body.semesterSummary.sgpa);

        // Hold Bob (2026002) individually
        const resHoldBob = makeRes();
        await candidateHoldHandler({
            user: adminReqUser,
            body: { semesterCode: 'SEM-1', studentId: '2026002', isWithheld: true, withholdReason: 'Pending fee clearance' }
        }, resHoldBob);
        assert.strictEqual(resHoldBob.statusCode, 200);

        const resBobHeld = makeRes();
        await myResultHandler({ user: { id: 'cand2', role: 'candidate', studentId: '2026002' }, query: {} }, resBobHeld);
        assert.strictEqual(resBobHeld.body.state, 'withheld_candidate');
        assert.ok(resBobHeld.body.withholdReason.includes('Pending fee clearance'));

        // Release Bob before archiving SEM-1
        await candidateHoldHandler({
            user: adminReqUser,
            body: { semesterCode: 'SEM-1', studentId: '2026002', isWithheld: false }
        }, makeRes());

        // -----------------------------------------------------------------
        // SECTION 5: Cross-Semester DB Transition (/test -> /sem2), Archive Link & Multi-Sem CGPA
        // -----------------------------------------------------------------
        const resArchTransition = makeRes();
        await archiveTransitionHandler({ user: adminReqUser, body: { semesterCode: 'SEM-1' } }, resArchTransition);
        assert.strictEqual(resArchTransition.statusCode, 200);
        assert.strictEqual(resArchTransition.body.preservedTranscriptsCount, 2);

        // Create SEM-2 + new course, assign Bob repeat course from SEM-1, activate SEM-2
        await createSemHandler({ user: adminReqUser, body: { semesterCode: 'SEM-2', title: 'Semester II (2027)', semesterNumber: 2, academicYear: '2027' } }, makeRes());
        await activateSemHandler({ user: adminReqUser, params: { semesterCode: 'SEM-2' } }, makeRes());
        await upsertCourseHandler({
            user: adminReqUser,
            body: { courseCode: 'R526CS05T', courseName: 'Data Structures & Algorithms', courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-2' }
        }, makeRes());

        const resAssignRep = makeRes();
        await assignRepeatHandler({
            user: adminReqUser,
            body: { studentId: '2026002', courseCode: 'R526CS02L', targetSemesterCode: 'SEM-2', reason: 'SEM-1 Lab fail' }
        }, resAssignRep);
        assert.strictEqual(resAssignRep.statusCode, 200);

        // SIMULATE PRIMARY DB WIPE/SWITCH to /sem2 with brand new username for Alice!
        dbConfig.saveJSONData({
            candidates: [
                { _id: 'cand1_sem2', id: 'cand1_sem2', studentId: '2027001', username: 'alice_renamed_sem2', name: 'Alice One', eligible: true, registrationData: { preferredName: 'Alice One', rollNo: '2027001' } },
                { _id: 'cand2_sem2', id: 'cand2_sem2', studentId: '2027002', username: 'bob_sem2', name: 'Bob Two', eligible: true, registrationData: { preferredName: 'Bob Two', rollNo: '2027002' } }
            ],
            admins: [{ _id: 'adm1', username: 'admin', role: 'admin', name: 'System Admin' }],
            config: { activeSemesterCode: 'SEM-2', resultsPortalActive: false, resultsStatus: 'not_declared' },
            tests: [],
            testSubmissions: [],
            counterfoilSubmissions: [],
            academicMarksLedgers: [],
            objections: [],
            logs: []
        });

        // Link Alice's new /sem2 registration (alice_renamed_sem2 / 2027001) to old permanentStudentKey (2026001)
        const resLinkAlice = makeRes();
        await linkArchiveHandler({
            user: adminReqUser,
            body: { candidateId: 'cand1_sem2', permanentStudentKey: '2026001' }
        }, resLinkAlice);
        assert.strictEqual(resLinkAlice.statusCode, 200);

        // Link Bob's new /sem2 registration (2027002) to permanentStudentKey (2026002) & check active courses includes repeat R526CS02L!
        await linkArchiveHandler({
            user: adminReqUser,
            body: { candidateId: 'cand2_sem2', permanentStudentKey: '2026002' }
        }, makeRes());

        const resBobCourses = makeRes();
        await activeCoursesHandler({ user: { id: 'cand2_sem2', role: 'candidate', studentId: '2027002' }, query: {} }, resBobCourses);
        assert.strictEqual(resBobCourses.statusCode, 200);
        const bobCodes = resBobCourses.body.courses.map(c => c.courseCode);
        assert.ok(bobCodes.includes('R526CS05T') && bobCodes.includes('R526CS02L'), 'Linked repeating candidate must receive active SEM-2 course PLUS assigned SEM-1 repeat course');

        // Seed SEM-2 locked ledger for Alice (AA: 10 GP in 4-cr R526CS05T) and Bob (including repeat R526CS02L) and publish SEM-2
        const dbSem2 = dbConfig.getJSONData();
        dbSem2.tests = [
            { _id: 'testLabS2', title: 'Repeat C++ Lab OT', courseCode: 'R526CS02L', verificationStatus: 'closed', isPublished: true, isArchived: false }
        ];
        dbSem2.academicMarksLedgers = [
            {
                _id: 'led_s2',
                courseCode: 'R526CS05T',
                courseName: 'Data Structures & Algorithms',
                courseType: 'theory',
                isLocked: true,
                studentMarks: [
                    { ...calculateMarksLedgerEntry({ studentId: '2027001', taAssignment: 5, taClassTest: 5, taQuiz: 5, taProject: 4, mstWritten: 38, eseWritten: 92 }, { courseType: 'theory', credits: 4 }), studentName: 'Alice One' },
                    { ...calculateMarksLedgerEntry({ studentId: '2027002', taAssignment: 4, taClassTest: 4, taQuiz: 4, taProject: 3, mstWritten: 30, eseWritten: 60 }, { courseType: 'theory', credits: 4 }), studentName: 'Bob Two' }
                ]
            },
            {
                _id: 'led_s2_rep',
                courseCode: 'R526CS02L',
                courseName: 'Programming Fundamentals with C++ Lab',
                courseType: 'lab',
                isLocked: true,
                linkedOnlineTestIds: { mstOnline: 'testLabS2', eseOnline: 'testLabS2' },
                studentMarks: [
                    { ...calculateMarksLedgerEntry({ studentId: '2027002', taPracticalEval: 16, taKata: 4, taLabQuiz: 4, taProject: 8, mstWritten: 32, mstOnline: 32, mstViva: 16, eseWritten: 80, eseOnline: 80, eseExperiment: 20, eseViva: 20 }, { courseType: 'lab', credits: 2 }), studentName: 'Bob Two' }
                ]
            }
        ];
        dbConfig.saveJSONData(dbSem2);

        const snapS2 = makeRes();
        await approveSnapshotHandler({ user: adminReqUser, body: { semesterCode: 'SEM-2' } }, snapS2);
        assert.strictEqual(snapS2.statusCode, 200, `SEM-2 snapshot should succeed; got ${JSON.stringify(snapS2.body)}`);
        await publishNowHandler({ user: adminReqUser, body: { semesterCode: 'SEM-2' } }, makeRes());

        // Check Alice's published SEM-2 result: SEM-1 had R526CS01T (4cr CC=7 -> 28) + R526CS02L (2cr AA=10 -> 20) = 48/6=8.00 SGPA;
        // SEM-2 has R526CS05T (4cr AA=10 -> 40) => cumulative (48+40)/(6+4) = 88/10 = 8.80 CGPA across DB reset + username rename!
        const resAliceSem2 = makeRes();
        await myResultHandler({ user: { id: 'cand1_sem2', role: 'candidate', studentId: '2027001' }, query: {} }, resAliceSem2);
        assert.strictEqual(resAliceSem2.statusCode, 200);
        assert.strictEqual(resAliceSem2.body.state, 'published');
        assert.strictEqual(resAliceSem2.body.semesterSummary.sgpa, 10);
        assert.strictEqual(resAliceSem2.body.semesterSummary.cgpa, 8.8, 'Cumulative CGPA must persist across primary DB reset and username rename');

        const resBobSem2 = makeRes();
        await myResultHandler({ user: { id: 'cand2_sem2', role: 'candidate', studentId: '2027002' }, query: {} }, resBobSem2);
        assert.strictEqual(resBobSem2.statusCode, 200);
        assert.strictEqual(resBobSem2.body.courses.length, 2, 'Repeating student SEM-2 result must include active course + repeated R526CS02L');
        assert.ok(resBobSem2.body.courses.some(c => c.courseCode === 'R526CS02L'), 'Repeat course R526CS02L present in SEM-2 result');

        console.log('✅ Section 4 & 5 Passed: Gate blocks, countdown timer, hold, privacy stripping, and /test -> /sem2 archive persistence verified');
        console.log('==================================================================');
        console.log('🎉 ALL RESULTS SUBSYSTEM TESTS PASSED SUCCESSFULLY!');
        console.log('==================================================================');
    } finally {
        if (mainDbExists && mainDbBackup !== null) {
            fs.writeFileSync(dbConfig.DB_FILE, mainDbBackup, 'utf8');
        } else if (!mainDbExists && fs.existsSync(dbConfig.DB_FILE)) {
            fs.unlinkSync(dbConfig.DB_FILE);
        }
        if (archDbExists && archDbBackup !== null) {
            fs.writeFileSync(dbConfig.ARCHIVE_DB_FILE, archDbBackup, 'utf8');
        } else if (!archDbExists && fs.existsSync(dbConfig.ARCHIVE_DB_FILE)) {
            fs.unlinkSync(dbConfig.ARCHIVE_DB_FILE);
        }
    }
}

runTests().catch(err => {
    console.error('❌ RESULTS SUBSYSTEM TEST FAILED:', err);
    process.exit(1);
});
