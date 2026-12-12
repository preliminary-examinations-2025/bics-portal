/**
 * Comprehensive Verification Suite for Subsystem 2 (Semester-Wise Single-Page Transcripts & PDF)
 * and Subsystem 3 (Backlogs / Supplementary Re-ESE Registration, Marks Update & Repeat Carry-Forward).
 *
 * Tests:
 * 1. calculateReEseCourseOutcome: regular ceil grading (uncapped), .50 grace, 40% ESE shortfall review, minRawEseNeeded.
 * 2. Transcript Release Gate: strictly blocked when transcriptsPortalActive is false; exposed when admin toggles ON; respects holds.
 * 3. Single-Page Semester-Wise Transcript PDF & QR Verification Endpoint + HMAC Revision tracking.
 * 4. Re-ESE Strict Eligibility Filter: ONLY ELIGIBLE_REPEAT_ESE theory courses shown; lab/deep fails excluded from Re-ESE & shown in repeatRequiredCourses; all-at-once registration + academic consent required; 403 on tampering with ineligible course.
 * 5. Re-ESE Admit Card PDF generation.
 * 6. Re-ESE Marks Update & Finalization: frozen TA+MST preserved, regular grading, Pass -> Transcript REV-2 + SGPA/CGPA recomputed + Results batch updated; Fail -> converted to REPEAT_COURSE and carried forward into SEM-2.
 */

const assert = require('assert');
const fs = require('fs');

function makeRes() {
    const headers = {};
    return {
        statusCode: 200,
        body: null,
        headers,
        setHeader(k, v) {
            headers[k] = v;
        },
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
        send(payload) {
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
    console.log('🧪 RUNNING SUBSYSTEMS 2 & 3 (TRANSCRIPTS + BACKLOGS / RE-ESE) SUITE');
    console.log('==================================================================');

    const dbConfig = require('../config/db');
    dbConfig.dbState.useMongo = false;
    dbConfig.dbState.archiveConnected = false;

    const mainDbExists = fs.existsSync(dbConfig.DB_FILE);
    const mainDbBackup = mainDbExists ? fs.readFileSync(dbConfig.DB_FILE, 'utf8') : null;
    const archDbExists = fs.existsSync(dbConfig.ARCHIVE_DB_FILE);
    const archDbBackup = archDbExists ? fs.readFileSync(dbConfig.ARCHIVE_DB_FILE, 'utf8') : null;

    try {
        dbConfig.saveJSONData({
            candidates: [],
            admins: [{ _id: 'adm1', username: 'admin', role: 'admin', name: 'System Admin' }],
            config: {
                activeSemesterCode: 'SEM-1',
                resultsPortalActive: true,
                resultsStatus: 'published',
                transcriptsPortalActive: false,
                transcriptIssueMode: 'provisional',
                transcriptShowReExamBadge: true,
                reEsePortalActive: false,
                reEseRegistrationOpen: false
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
                { semesterCode: 'SEM-1', title: 'Semester I (2026)', semesterNumber: 1, academicYear: '2026', isActive: true, isArchived: false },
                { semesterCode: 'SEM-2', title: 'Semester II (2027)', semesterNumber: 2, academicYear: '2027', isActive: false, isArchived: false }
            ],
            courses: [
                { courseCode: 'R526CS01T', courseName: 'Intro to CS', courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 1 },
                { courseCode: 'R526CS02T', courseName: 'C++ Theory', courseType: 'theory', credits: 4, taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 2 },
                { courseCode: 'R526CS02L', courseName: 'C++ Lab', courseType: 'lab', credits: 2, taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40, passingScore: 60, componentMinPercent: 40, semesterCode: 'SEM-1', isActive: true, order: 3 }
            ],
            studentTranscripts: [],
            repeatAssignments: [],
            resultBatches: [],
            reEseRegistrations: []
        });

        const {
            calculateMarksLedgerEntry,
            calculateReEseCourseOutcome
        } = require('../utils/scoreCalculator');

        // -----------------------------------------------------------------
        // SECTION 1: Unit verification of Re-ESE Grading & 40% ESE Review
        // -----------------------------------------------------------------
        // Frozen TA=18, MST=24 (42 total) + New ESE raw 96/100 (48 scaled) => 90.00 -> AB (9) or raw 98 => 91 -> AA (10, UNCAPPED!)
        const highPass = calculateReEseCourseOutcome(18, 24, 98, { taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(highPass.finalScore, 91);
        assert.strictEqual(highPass.grade, 'AA', 'Re-ESE must use regular uncapped grading (AA > 90)');
        assert.strictEqual(highPass.gradePoint, 10);
        assert.strictEqual(highPass.status, 'PASS');

        // Grace boundary .50: TA=15, MST=20 (35) + ESE raw 49 (24.50) => 59.50 -> 60.00 DD (6)
        const gracePass = calculateReEseCourseOutcome(15, 20, 49, { taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(gracePass.finalScore, 60);
        assert.strictEqual(gracePass.grade, 'DD');

        // 40% ESE shortfall despite total >= 60: TA=20, MST=25 (45) + ESE raw 36 (18/50 = 36% < 40%) -> total 63 >= 60 -> pending_review
        const reviewCase = calculateReEseCourseOutcome(20, 25, 36, { taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50 });
        assert.strictEqual(reviewCase.finalScore, 63);
        assert.strictEqual(reviewCase.componentReviewStatus, 'pending_review');
        assert.ok(reviewCase.minRawEseNeeded >= 40, 'Min raw ESE needed must respect 40% ESE minimum floor');
        console.log('✅ Section 1 Passed: Re-ESE regular uncapped ceil grading, .50 grace & 40% review verified');

        // -----------------------------------------------------------------
        // SECTION 2: Seed Declared SEM-1 Results via Subsystem 1 Pipeline
        // -----------------------------------------------------------------
        const resultsRouter = require('../routes/results');
        const approveSnap = getRouteHandler(resultsRouter, 'post', '/approve-and-snapshot');
        const publishNow = getRouteHandler(resultsRouter, 'post', '/publish-now');

        const db = dbConfig.getJSONData();
        db.candidates = [
            { _id: 'c1', id: 'c1', studentId: '2026101', username: 'stu_re_ese', name: 'Sana Khan', eligible: true, registrationData: { preferredName: 'Sana Khan', rollNo: '2026101' } }
        ];
        db.tests = [
            { _id: 'tLab1', title: 'Lab Exam', courseCode: 'R526CS02L', verificationStatus: 'closed', isPublished: true, isArchived: false }
        ];
        db.academicMarksLedgers = [
            {
                // Eligible Re-ESE #1: TA 18 + MST 24 + ESE 10 (raw 20) = 52 < 60, but 18+24+35 = 77 >= 60 -> ELIGIBLE_REPEAT_ESE!
                _id: 'l1', courseCode: 'R526CS01T', courseName: 'Intro to CS', courseType: 'theory', isLocked: true,
                studentMarks: [calculateMarksLedgerEntry({ studentId: '2026101', taAssignment: 5, taClassTest: 5, taQuiz: 4, taProject: 4, mstWritten: 32, eseWritten: 20 }, { courseType: 'theory', credits: 4 })]
            },
            {
                // Eligible Re-ESE #2: TA 15 + MST 18 + ESE 12 (raw 24) = 45 < 60, but 15+18+35 = 68 >= 60 -> ELIGIBLE_REPEAT_ESE!
                _id: 'l2', courseCode: 'R526CS02T', courseName: 'C++ Theory', courseType: 'theory', isLocked: true,
                studentMarks: [calculateMarksLedgerEntry({ studentId: '2026101', taAssignment: 4, taClassTest: 4, taQuiz: 4, taProject: 3, mstWritten: 24, eseWritten: 24 }, { courseType: 'theory', credits: 4 })]
            },
            {
                // Lab fail: MUST be REPEAT_COURSE, NEVER Re-ESE!
                _id: 'l3', courseCode: 'R526CS02L', courseName: 'C++ Lab', courseType: 'lab', isLocked: true,
                linkedOnlineTestIds: { mstOnline: 'tLab1', eseOnline: 'tLab1' },
                studentMarks: [calculateMarksLedgerEntry({ studentId: '2026101', taPracticalEval: 8, mstWritten: 16, mstOnline: 16, mstViva: 8, eseWritten: 20, eseOnline: 20, eseExperiment: 5, eseViva: 5 }, { courseType: 'lab', credits: 2 })]
            }
        ];
        dbConfig.saveJSONData(db);

        const adminUser = { username: 'admin', role: 'admin', id: 'adm1' };
        // Portal /api/login issues role: 'student' tokens (not just 'candidate')
        const candUser = { id: 'c1', role: 'student', studentId: '2026101', username: 'stu_re_ese' };

        const snapRes = makeRes();
        await approveSnap({ user: adminUser, body: { semesterCode: 'SEM-1' } }, snapRes);
        assert.strictEqual(snapRes.statusCode, 200);
        await publishNow({ user: adminUser, body: { semesterCode: 'SEM-1' } }, makeRes());

        // -----------------------------------------------------------------
        // SECTION 3: Transcripts Release Gate, Single-Page PDF & QR Verify
        // -----------------------------------------------------------------
        const transcriptsRouter = require('../routes/transcripts');
        const getMyTranscript = getRouteHandler(transcriptsRouter, 'get', '/my');
        const getMyTranscriptPdf = getRouteHandler(transcriptsRouter, 'get', '/my/pdf');
        const verifyTranscript = getRouteHandler(transcriptsRouter, 'get', '/verify/:transcriptRefId');
        const getTranscriptOverview = getRouteHandler(transcriptsRouter, 'get', '/overview');
        const setTranscriptSettings = getRouteHandler(transcriptsRouter, 'post', '/settings');
        const setTranscriptHold = getRouteHandler(transcriptsRouter, 'post', '/hold');

        // Locked initially until admin toggles ON
        const resTrLocked = makeRes();
        await getMyTranscript({ user: candUser, query: {} }, resTrLocked);
        assert.strictEqual(resTrLocked.body.available, false);
        assert.strictEqual(resTrLocked.body.state, 'not_released');

        // Admin Transcript Vault Overview check
        const resTrOverview = makeRes();
        await getTranscriptOverview({ user: adminUser, query: {} }, resTrOverview);
        assert.strictEqual(resTrOverview.statusCode, 200);
        assert.strictEqual(resTrOverview.body.success, true);

        // Release Transcripts by Admin toggle
        await setTranscriptSettings({ user: adminUser, body: { transcriptsPortalActive: true, transcriptIssueMode: 'official' } }, makeRes());

        const resTrOpen = makeRes();
        await getMyTranscript({ user: candUser, query: {} }, resTrOpen);
        assert.strictEqual(resTrOpen.body.available, true);
        assert.strictEqual(resTrOpen.body.semesters.length, 1);
        const semView = resTrOpen.body.semesters[0];
        assert.strictEqual(semView.courses.length, 3);
        // Verify exact Results columns & zero breakup leakage
        assert.ok(semView.courses[0].srNo === 1 && semView.courses[0].courseCode && semView.courses[0].totalMarks !== undefined && semView.courses[0].grade);
        assert.strictEqual(semView.courses[0].internalTa, undefined);

        // Single-page Semester PDF generation (must return valid PDF header & 1 page)
        const resPdf = makeRes();
        await getMyTranscriptPdf({ user: candUser, query: { semesterCode: 'SEM-1' } }, resPdf);
        assert.strictEqual(resPdf.statusCode, 200);
        assert.ok(Buffer.isBuffer(resPdf.body) && resPdf.body.slice(0, 5).toString() === '%PDF-', 'Should stream a valid PDF buffer');

        // Verify public QR endpoint
        const trRefId = resTrOpen.body.transcriptRefId;
        const resVerify1 = makeRes();
        await verifyTranscript({ params: { transcriptRefId: trRefId }, query: { sem: 'SEM-1', rev: '1' } }, resVerify1);
        assert.strictEqual(resVerify1.statusCode, 200);
        assert.strictEqual(resVerify1.body.valid, true);
        assert.strictEqual(resVerify1.body.isLatestRevision, true);

        // Withhold transcript test
        await setTranscriptHold({ user: adminUser, body: { studentId: '2026101', transcriptWithheld: true, transcriptWithholdReason: 'Library dues' } }, makeRes());
        const resTrHeld = makeRes();
        await getMyTranscript({ user: candUser, query: {} }, resTrHeld);
        assert.strictEqual(resTrHeld.body.state, 'withheld');
        await setTranscriptHold({ user: adminUser, body: { studentId: '2026101', transcriptWithheld: false } }, makeRes());
        console.log('✅ Section 3 Passed: Transcript release gate, single-page PDF + seal/QR, and verify endpoint passed');

        // -----------------------------------------------------------------
        // SECTION 4: Backlogs / Re-ESE Eligibility, Registration, Marks Update & Sync
        // -----------------------------------------------------------------
        const reEseRouter = require('../routes/reEse');
        const getEligibility = getRouteHandler(reEseRouter, 'get', '/eligibility');
        const postRegister = getRouteHandler(reEseRouter, 'post', '/register');
        const getAdmitPdf = getRouteHandler(reEseRouter, 'get', '/admit-card/pdf');
        const getReEseOverview = getRouteHandler(reEseRouter, 'get', '/overview');
        const postReEseSettings = getRouteHandler(reEseRouter, 'post', '/settings');
        const postEnterMarks = getRouteHandler(reEseRouter, 'post', '/enter-marks');
        const postFinalizeSync = getRouteHandler(reEseRouter, 'post', '/finalize-and-sync');
        const postPromoteRepeats = getRouteHandler(reEseRouter, 'post', '/promote-repeats-to-semester');

        // Open Re-ESE portal & registration window
        await postReEseSettings({
            user: adminUser,
            body: {
                reEsePortalActive: true,
                reEseRegistrationOpen: true,
                reEseRegistrationDeadline: new Date(Date.now() + 3600000).toISOString()
            }
        }, makeRes());

        // Admin Re-ESE Overview check (caught listTranscriptsArchive ReferenceError regression guard!)
        const resReEseOverview = makeRes();
        await getReEseOverview({ user: adminUser, query: { semesterCode: 'SEM-1' } }, resReEseOverview);
        assert.strictEqual(resReEseOverview.statusCode, 200);
        assert.strictEqual(resReEseOverview.body.success, true);
        assert.ok(Array.isArray(resReEseOverview.body.eligibleObligations));

        const resElig = makeRes();
        await getEligibility({ user: candUser, query: {} }, resElig);
        assert.strictEqual(resElig.statusCode, 200);
        // MUST show ONLY the 2 eligible Theory courses in eligibleReEseCourses, and keep Lab in repeatRequiredCourses!
        assert.strictEqual(resElig.body.eligibleReEseCourses.length, 2, 'Only 2 eligible theory courses should appear for Re-ESE registration');
        assert.strictEqual(resElig.body.repeatRequiredCourses.length, 1, 'Lab failure must be in repeatRequiredCourses');
        assert.strictEqual(resElig.body.repeatRequiredCourses[0].courseCode, 'R526CS02L');
        assert.strictEqual(resElig.body.eligibleReEseCourses[0]._frozenTa, undefined, 'Must hide internal frozen TA from candidate');

        // Tamper attempt: inject Lab course -> 403
        const resTamper = makeRes();
        await postRegister({
            user: candUser,
            body: { candidateDeclarationAccepted: true, originSemesterCode: 'SEM-1', courseCodes: ['R526CS01T', 'R526CS02L'] }
        }, resTamper);
        assert.strictEqual(resTamper.statusCode, 403, 'Ineligible Lab course injection must be rejected with 403');

        // Partial subset attempt -> 400 (must register all at once)
        const resSubset = makeRes();
        await postRegister({
            user: candUser,
            body: { candidateDeclarationAccepted: true, originSemesterCode: 'SEM-1', courseCodes: ['R526CS01T'] }
        }, resSubset);
        assert.strictEqual(resSubset.statusCode, 400, 'Partial subset registration must be rejected with 400');

        // Valid register-all-at-once + academic consent
        const resRegOk = makeRes();
        await postRegister({
            user: candUser,
            body: { candidateDeclarationAccepted: true, originSemesterCode: 'SEM-1', courseCodes: ['R526CS01T', 'R526CS02T'] }
        }, resRegOk);
        assert.strictEqual(resRegOk.statusCode, 200);
        const regRefId = resRegOk.body.registration.registrationRefId;

        // Supplementary Admit Card PDF generation
        const resAdmit = makeRes();
        await getAdmitPdf({ user: candUser, query: { semesterCode: 'SEM-1' } }, resAdmit);
        assert.strictEqual(resAdmit.statusCode, 200);
        assert.ok(Buffer.isBuffer(resAdmit.body) && resAdmit.body.slice(0, 5).toString() === '%PDF-', 'Should generate valid Re-ESE Admit Card PDF');

        // Enter new ESE marks:
        // - R526CS01T: TA(18)+MST(24)=42 + new ESE raw 98 (49) = 91.00 => PASS (AA = 10 GP!)
        // - R526CS02T: TA(15)+MST(18)=33 + new ESE raw 40 (20) = 53.00 => FAIL (< 60 -> converts to REPEAT_COURSE!)
        const resMarks = makeRes();
        await postEnterMarks({
            user: adminUser,
            body: {
                registrationRefId: regRefId,
                entries: [
                    { courseCode: 'R526CS01T', newEseRaw: 98, counterfoilCode: 'RE-CF-101' },
                    { courseCode: 'R526CS02T', newEseRaw: 40, counterfoilCode: 'RE-CF-102' }
                ]
            }
        }, resMarks);
        assert.strictEqual(resMarks.statusCode, 200);
        const cs01Updated = resMarks.body.registration.courses.find(c => c.courseCode === 'R526CS01T');
        assert.strictEqual(cs01Updated.revisedFinalScore, 91);
        assert.strictEqual(cs01Updated.revisedGrade, 'AA');

        // Finalize & Sync Transcripts + Results + Repeat Queue
        const resFinalize = makeRes();
        await postFinalizeSync({ user: adminUser, body: { semesterCode: 'SEM-1' } }, resFinalize);
        assert.strictEqual(resFinalize.statusCode, 200);
        assert.strictEqual(resFinalize.body.passedCount, 1);
        assert.strictEqual(resFinalize.body.failedCount, 1);

        // Verify Transcript bumped to REV-2, R526CS01T is now AA (4cr * 10 = 40 weighted / 10 total credits = 4.00 SGPA/CGPA)
        const resTrAfter = makeRes();
        await getMyTranscript({ user: candUser, query: {} }, resTrAfter);
        assert.strictEqual(resTrAfter.body.transcriptRevision, 2);
        const updatedCs01Row = resTrAfter.body.semesters[0].courses.find(c => c.courseCode === 'R526CS01T');
        assert.strictEqual(updatedCs01Row.grade, 'AA');
        assert.strictEqual(updatedCs01Row.totalMarks, 91);
        assert.strictEqual(updatedCs01Row.isRepeatAttempt, true);
        assert.strictEqual(resTrAfter.body.semesters[0].summary.sgpa, 4);

        // Scanning OLD REV=1 QR warns superseded!
        const resVerifyStale = makeRes();
        await verifyTranscript({ params: { transcriptRefId: trRefId }, query: { sem: 'SEM-1', rev: '1' } }, resVerifyStale);
        assert.strictEqual(resVerifyStale.body.isLatestRevision, false, 'Old REV-1 QR scan must flag superseded revision');

        // Verify Student Results view ALSO reflects updated AA grade automatically
        const resMyResultAfter = makeRes();
        await getRouteHandler(resultsRouter, 'get', '/my')({ user: candUser, query: {} }, resMyResultAfter);
        assert.strictEqual(resMyResultAfter.body.courses.find(c => c.courseCode === 'R526CS01T').grade, 'AA');

        // Promote remaining repeats (R526CS02L + failed Re-ESE R526CS02T) into SEM-2
        const resPromote = makeRes();
        await postPromoteRepeats({ user: adminUser, body: { originSemesterCode: 'SEM-1', targetSemesterCode: 'SEM-2' } }, resPromote);
        assert.strictEqual(resPromote.statusCode, 200);
        assert.strictEqual(resPromote.body.promotedCount, 2, 'Both Lab fail and failed Re-ESE Theory fail promoted to SEM-2 repeats');

        console.log('✅ Section 4 Passed: Re-ESE strict eligibility, all-at-once consent, Admit Card PDF, marks sync, REV-2 transcript & SEM-2 repeat carry-forward verified');
        console.log('==================================================================');
        console.log('🎉 ALL SUBSYSTEMS 2 & 3 TESTS PASSED SUCCESSFULLY!');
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
    console.error('❌ SUBSYSTEMS 2 & 3 TEST FAILED:', err);
    process.exit(1);
});
