/**
 * Comprehensive Verification Suite for Refurbished 5-Step Course Registration Wizard:
 * - Current & Previous Semester Context + Unreleased/Withheld Grade Masking
 * - Personalized Handwritten Undertaking PDF Generation
 * - College Email OTP Verification Gate & Mismatch Enforcement
 * - Server-Side Portrait Sanity Check & referencePhotoUrl Biometric Sync
 * - Silent Client + Server Security Telemetry Attestation & Candidate Redaction vs Admin Exposure
 * - Admin Rejection Remarks & Resubmission File Reuse
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { Jimp } = require('jimp');

function makeRes() {
    return {
        statusCode: 200,
        headers: {},
        body: null,
        setHeader(k, v) {
            this.headers[k] = v;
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
    console.log('🧪 RUNNING REGISTRATION WIZARD & SECURITY TELEMETRY TEST SUITE');
    console.log('==================================================================');

    const dbConfig = require('../config/db');
    dbConfig.dbState.useMongo = false;
    dbConfig.dbState.archiveConnected = false;

    const mainDbExists = fs.existsSync(dbConfig.DB_FILE);
    const mainDbBackup = mainDbExists ? fs.readFileSync(dbConfig.DB_FILE, 'utf8') : null;
    const archDbExists = fs.existsSync(dbConfig.ARCHIVE_DB_FILE);
    const archDbBackup = archDbExists ? fs.readFileSync(dbConfig.ARCHIVE_DB_FILE, 'utf8') : null;
    const uploadsDir = path.join(__dirname, '..', 'public', 'uploads');
    const preUploads = new Set(fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : []);

    try {
        const candId = '65f000000000000000000101';
        const permKey = '2025099';

        dbConfig.saveJSONData({
            candidates: [{
                _id: candId,
                id: candId,
                studentId: '2025099',
                archiveStudentKey: permKey,
                semesterCode: 'SEM-2',
                name: 'Aarav Kulkarni',
                username: 'aarav2025099',
                password: 'hashed_pw_placeholder',
                eligible: true,
                registrationSubmitted: false,
                registrationStatus: 'Pending',
                registeredCourses: [],
                registrationData: {}
            }],
            admins: [{ _id: 'adm1', username: 'admin', role: 'admin', name: 'System Admin' }],
            systemConfig: { courseRegistrationActive: true, examType: 'endsem' },
            config: { activeSemesterCode: 'SEM-2' },
            tests: [],
            testSubmissions: [],
            logs: []
        });

        dbConfig.saveArchiveJSONData({
            semesters: [
                { semesterCode: 'SEM-1', title: 'Semester I (2026)', semesterNumber: 1, academicYear: '2026', isActive: false, isArchived: true },
                { semesterCode: 'SEM-2', title: 'Semester II (2026)', semesterNumber: 2, academicYear: '2026', isActive: true, isArchived: false }
            ],
            courses: [
                { courseCode: 'R526CS01T', courseName: 'Intro to CS', courseType: 'theory', credits: 4, semesterCode: 'SEM-1', isActive: true, order: 1 },
                { courseCode: 'R526CS05T', courseName: 'Data Structures & Algorithms', courseType: 'theory', credits: 4, semesterCode: 'SEM-2', isActive: true, order: 1 },
                { courseCode: 'R526CS05L', courseName: 'Data Structures Lab', courseType: 'lab', credits: 2, semesterCode: 'SEM-2', isActive: true, order: 2 }
            ],
            studentTranscripts: [{
                permanentStudentKey: permKey,
                studentId: '2025099',
                candidateName: 'Aarav Kulkarni',
                cumulativeCgpa: 8.5,
                transcriptWithheld: false,
                semesters: [{
                    semesterCode: 'SEM-1',
                    semesterNumber: 1,
                    academicTerm: 'Semester I (2026)',
                    creditsRegistered: 4,
                    creditsEarned: 4,
                    sgpa: 8.5,
                    overallStatus: 'PASS',
                    isWithheld: false,
                    courses: [
                        { srNo: 1, courseCode: 'R526CS01T', courseName: 'Intro to CS', courseType: 'theory', credits: 4, grade: 'AB', gradePoint: 9, status: 'PASS', internalTa: 18, internalMst: 26, internalEse: 42 }
                    ]
                }]
            }],
            repeatAssignments: [{
                permanentStudentKey: permKey,
                studentId: '2025099',
                courseCode: 'R526CS02L',
                courseName: 'C++ Programming Lab',
                courseType: 'lab',
                credits: 2,
                originSemesterCode: 'SEM-1',
                targetSemesterCode: 'SEM-2',
                status: 'assigned'
            }],
            resultBatches: []
        });

        // Stub Gmail email sending cleanly in memory so no external network call occurs
        const gmailService = require('../services/gmailEmailService');
        let lastDispatchedOtp = null;
        gmailService.sendVerificationCodeEmail = async (opts) => {
            lastDispatchedOtp = { to: opts.to, code: opts.code };
            return { success: true };
        };

        // Reload routes after stubbing sendVerificationCodeEmail
        delete require.cache[require.resolve('../routes/candidates')];
        const candidatesRouter = require('../routes/candidates');

        const getContextHandler = getRouteHandler(candidatesRouter, 'get', '/candidate/registration-context/:id');
        const saveDraftHandler = getRouteHandler(candidatesRouter, 'post', '/candidate/registration-draft/:id');
        const genUndertakingHandler = getRouteHandler(candidatesRouter, 'post', '/candidate/undertaking-template/:id');
        const sendOtpHandler = getRouteHandler(candidatesRouter, 'post', '/candidate/send-verification-code/:id');
        const verifyOtpHandler = getRouteHandler(candidatesRouter, 'post', '/candidate/verify-code/:id');
        const completeRegHandler = getRouteHandler(candidatesRouter, 'post', '/candidate/complete-registration/:id');
        const adminVerifyHandler = getRouteHandler(candidatesRouter, 'post', '/admin/verify-registration/:id');
        const adminListHandler = getRouteHandler(candidatesRouter, 'get', '/admin/candidates');

        // 1. Test Registration Context (Active + Repeat Courses + Released Previous Semester with internal marks stripped)
        {
            const res = makeRes();
            await getContextHandler({ params: { id: candId }, user: { id: candId, role: 'student' } }, res);
            assert.strictEqual(res.statusCode, 200);
            assert.strictEqual(res.body.activeSemester.semesterCode, 'SEM-2');
            assert.strictEqual(res.body.currentCourses.length, 3, 'Should include 2 SEM-2 courses + 1 repeat course');
            assert.strictEqual(res.body.creditSummary.totalCredits, 8);
            assert.strictEqual(res.body.creditSummary.repeatCredits, 2);
            assert.strictEqual(res.body.previousSemesters.length, 1);
            assert.strictEqual(res.body.previousSemesters[0].released, true);
            assert.strictEqual(res.body.previousSemesters[0].sgpa, 8.5);
            assert.strictEqual(res.body.previousSemesters[0].courses[0].internalTa, undefined, 'Internal component marks must never be exposed');
            console.log('✅ [1/6] Registration context includes active + repeat courses, credits & prior archive.');
        }

        // 2. Test Previous Semester Withheld Privacy Masking
        {
            const arch = dbConfig.getArchiveJSONData();
            arch.studentTranscripts[0].semesters[0].isWithheld = true;
            dbConfig.saveArchiveJSONData(arch);

            const res = makeRes();
            await getContextHandler({ params: { id: candId }, user: { id: candId, role: 'student' } }, res);
            assert.strictEqual(res.statusCode, 200);
            assert.strictEqual(res.body.previousSemesters[0].released, false);
            assert.strictEqual(res.body.previousSemesters[0].sgpa, null, 'Withheld semester must mask SGPA');
            assert.strictEqual(res.body.previousSemesters[0].courses[0].grade, 'Pending', 'Withheld semester must mask grade');

            arch.studentTranscripts[0].semesters[0].isWithheld = false;
            dbConfig.saveArchiveJSONData(arch);
            console.log('✅ [2/6] Withheld/unreleased previous semester marks cleanly masked.');
        }

        // 3. Test College Email OTP Send -> Verify -> Bound Enforcement
        {
            const badEmailRes = makeRes();
            await sendOtpHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                body: { purpose: 'registration_college_email', email: 'not-an-email' }
            }, badEmailRes);
            assert.strictEqual(badEmailRes.statusCode, 400);

            const sendRes = makeRes();
            await sendOtpHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                body: { purpose: 'registration_college_email', email: 'Aarav.K@college.edu' }
            }, sendRes);
            assert.strictEqual(sendRes.statusCode, 200);
            assert.strictEqual(lastDispatchedOtp.to, 'aarav.k@college.edu');

            const verifyRes = makeRes();
            await verifyOtpHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                body: { code: lastDispatchedOtp.code, type: 'registration', email: 'aarav.k@college.edu' }
            }, verifyRes);
            assert.strictEqual(verifyRes.statusCode, 200);
            assert.strictEqual(verifyRes.body.verifiedEmail, 'aarav.k@college.edu');
            console.log('✅ [3/6] College Email OTP dispatch and cryptographic verification bound cleanly.');
        }

        // 3B. Test Cross-Device Registration Draft Save & Persistence
        {
            const draftRes = makeRes();
            await saveDraftHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                body: {
                    form: { legalName: 'Aarav Rajesh Kulkarni', xBoard: 'CBSE', xiiStream: 'Science (PCM / CS)' },
                    currentStep: 3,
                    maxReachedStep: 3,
                    coursesConfirmed: false
                }
            }, draftRes);
            assert.strictEqual(draftRes.statusCode, 200);
            assert.strictEqual(draftRes.body.registrationDraft.currentStep, 3);
            assert.strictEqual(draftRes.body.registrationDraft.form.xBoard, 'CBSE');

            const ctxRes = makeRes();
            await getContextHandler({ params: { id: candId }, user: { id: candId, role: 'student' } }, ctxRes);
            assert.strictEqual(ctxRes.statusCode, 200);
            assert.strictEqual(ctxRes.body.candidate.registrationDraft.form.xiiStream, 'Science (PCM / CS)');
            console.log('✅ [3B/6] Cross-device server draft persisted and returned on registration context.');
        }

        // 4. Test Pre-Filled Plain-Arial Letter Undertaking PDF Generation
        let generatedUndertakingRef = '';
        {
            const pdfRes = makeRes();
            await genUndertakingHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                protocol: 'http',
                get: () => 'localhost:5000',
                body: {
                    draft: {
                        legalName: 'Aarav Rajesh Kulkarni',
                        preferredName: 'Aarav Kulkarni',
                        collegeEmail: 'aarav.k@college.edu',
                        personalPhone: '9876543210',
                        fatherName: 'Rajesh Kulkarni',
                        residenceType: 'Campus Hostel'
                    }
                }
            }, pdfRes);
            assert.strictEqual(pdfRes.statusCode, 200);
            assert.strictEqual(pdfRes.headers['Content-Type'], 'application/pdf');
            generatedUndertakingRef = pdfRes.headers['X-Undertaking-Ref'];
            assert.ok(generatedUndertakingRef.startsWith('UND-SEM2-'), 'Ref ID format must match expected prefix');
            assert.ok(Buffer.isBuffer(pdfRes.body) && pdfRes.body.slice(0, 5).toString() === '%PDF-', 'Response must be valid PDF bytes');
            const pdfLatin1 = pdfRes.body.toString('latin1');
            assert.ok(pdfLatin1.includes('/Helvetica'), 'Undertaking letter must use plain Arial-metric Helvetica font');
            assert.ok(!pdfLatin1.includes('PlusJakartaSans'), 'Undertaking letter must NOT embed PlusJakartaSans box styling');
            console.log(`✅ [4/6] Generated plain-Arial letter Undertaking PDF (${generatedUndertakingRef}, ${pdfRes.body.length} bytes).`);
        }

        // 5. Test Complete Registration Enforcement (Blocks Email Mismatch + Missing Terms + Corrupt Photo, Succeeds with Valid Inputs)
        const validImg = new Jimp({ width: 90, height: 90, color: 0x336699ff });
        const validPngBuf = await validImg.getBuffer('image/png');
        const validPdfBuf = Buffer.from('%PDF-1.4\n%Signed Test Undertaking\n%%EOF', 'utf8');

        {
            const mismatchRes = makeRes();
            await completeRegHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                ip: '203.0.113.10',
                headers: { 'user-agent': 'TestBrowser/1.0' },
                protocol: 'http',
                get: () => 'localhost:5000',
                files: {
                    photo: [{ originalname: 'photo.png', mimetype: 'image/png', buffer: validPngBuf }],
                    signature: [{ originalname: 'sig.png', mimetype: 'image/png', buffer: validPngBuf }],
                    undertaking: [{ originalname: 'und.pdf', mimetype: 'application/pdf', buffer: validPdfBuf }]
                },
                body: {
                    legalName: 'Aarav Rajesh Kulkarni',
                    preferredName: 'Aarav Kulkarni',
                    dob: '2006-05-12',
                    permanentAddress: '10 MG Road, Kalyan',
                    localAddress: '10 MG Road, Kalyan',
                    billingAddress: '10 MG Road, Kalyan',
                    emergencyName: 'Rajesh Kulkarni',
                    emergencyRelation: 'Parent (Mother / Father)',
                    emergencyAddress: '10 MG Road, Kalyan',
                    emergencyPhone: '9876543211',
                    personalPhone: '9876543210',
                    personalEmail: 'aarav@gmail.com',
                    collegeEmail: 'hijacked@college.edu',
                    termsAccepted: 'true'
                }
            }, mismatchRes);
            assert.strictEqual(mismatchRes.statusCode, 400, 'Should reject mismatched unverified collegeEmail');

            const corruptPhotoRes = makeRes();
            await completeRegHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                ip: '203.0.113.10',
                headers: { 'user-agent': 'TestBrowser/1.0' },
                protocol: 'http',
                get: () => 'localhost:5000',
                files: {
                    photo: [{ originalname: 'bad.png', mimetype: 'image/png', buffer: Buffer.from('not-an-image-at-all-12345678901234567890') }],
                    signature: [{ originalname: 'sig.png', mimetype: 'image/png', buffer: validPngBuf }],
                    undertaking: [{ originalname: 'und.pdf', mimetype: 'application/pdf', buffer: validPdfBuf }]
                },
                body: {
                    legalName: 'Aarav Rajesh Kulkarni',
                    preferredName: 'Aarav Kulkarni',
                    dob: '2006-05-12',
                    permanentAddress: '10 MG Road, Kalyan',
                    localAddress: '10 MG Road, Kalyan',
                    billingAddress: '10 MG Road, Kalyan',
                    emergencyName: 'Rajesh Kulkarni',
                    emergencyRelation: 'Parent (Mother / Father)',
                    emergencyAddress: '10 MG Road, Kalyan',
                    emergencyPhone: '9876543211',
                    personalPhone: '9876543210',
                    personalEmail: 'aarav@gmail.com',
                    collegeEmail: 'aarav.k@college.edu',
                    termsAccepted: 'true'
                }
            }, corruptPhotoRes);
            assert.strictEqual(corruptPhotoRes.statusCode, 400, 'Should reject corrupted/non-image photo buffer');

            const missingAccomDocRes = makeRes();
            await completeRegHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                ip: '203.0.113.10',
                headers: { 'user-agent': 'ChromeTest/122.0' },
                protocol: 'http',
                get: () => 'localhost:5000',
                files: {
                    photo: [{ originalname: 'photo.png', mimetype: 'image/png', buffer: validPngBuf }],
                    signature: [{ originalname: 'sig.png', mimetype: 'image/png', buffer: validPngBuf }],
                    undertaking: [{ originalname: 'und.pdf', mimetype: 'application/pdf', buffer: validPdfBuf }]
                },
                body: {
                    legalName: 'Aarav Rajesh Kulkarni',
                    preferredName: 'Aarav Kulkarni',
                    dob: '2006-05-12',
                    permanentAddress: '10 MG Road, Kalyan',
                    localAddress: '10 MG Road, Kalyan',
                    billingAddress: '10 MG Road, Kalyan',
                    emergencyName: 'Rajesh Kulkarni',
                    emergencyRelation: 'Parent (Mother / Father)',
                    emergencyAddress: '10 MG Road, Kalyan',
                    emergencyPhone: '9876543211',
                    personalPhone: '9876543210',
                    personalEmail: 'aarav@gmail.com',
                    collegeEmail: 'aarav.k@college.edu',
                    accommodations: JSON.stringify({ required: true, details: 'Extra time needed' }),
                    termsAccepted: 'true'
                }
            }, missingAccomDocRes);
            assert.strictEqual(missingAccomDocRes.statusCode, 400, 'Should require supportingDoc when accommodationRequested is true');

            const okRes = makeRes();
            await completeRegHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                ip: '203.0.113.10',
                headers: { 'user-agent': 'ChromeTest/122.0', 'x-forwarded-for': '203.0.113.10' },
                protocol: 'http',
                get: () => 'localhost:5000',
                files: {
                    photo: [{ originalname: 'photo.png', mimetype: 'image/png', buffer: validPngBuf }],
                    signature: [{ originalname: 'sig.png', mimetype: 'image/png', buffer: validPngBuf }],
                    undertaking: [{ originalname: 'und.pdf', mimetype: 'application/pdf', buffer: validPdfBuf }],
                    supportingDoc: [{ originalname: 'accom.pdf', mimetype: 'application/pdf', buffer: validPdfBuf }]
                },
                body: {
                    legalName: 'Aarav Rajesh Kulkarni',
                    preferredName: 'Aarav Kulkarni',
                    dob: '2006-05-12',
                    gender: 'Male',
                    bloodGroup: 'O+',
                    nationality: 'Indian',
                    abcApaarId: '123456789012',
                    permanentAddress: '10 MG Road, Kalyan, Maharashtra, 421301',
                    localAddress: 'Hostel B, Kalyan, Maharashtra, 421301',
                    billingAddress: '10 MG Road, Kalyan, Maharashtra, 421301',
                    residenceType: 'Campus Hostel',
                    parents: JSON.stringify({ fatherName: 'Rajesh Kulkarni', fatherPhone: '9876543211', motherName: 'Sunita Kulkarni' }),
                    academics: JSON.stringify({
                        classX: { board: 'CBSE', school: 'Kalyan Public School', passingYear: '2024', scoreType: 'Percentage', scoreValue: '92.4' },
                        classXII: { board: 'CBSE', stream: 'Science (PCM / CS)', institution: 'Model Jr College', passingYear: '2026', scoreType: 'Percentage', scoreValue: '89.0' },
                        admissionMode: 'Regular Merit / CAP',
                        priorComputingSkills: ['C / C++', 'Python']
                    }),
                    accommodations: JSON.stringify({ required: true, details: 'Extra time needed' }),
                    emergencyName: 'Rajesh Kulkarni',
                    emergencyRelation: 'Parent (Mother / Father)',
                    emergencyAddress: '10 MG Road, Kalyan',
                    emergencyPhone: '9876543211',
                    personalPhone: '9876543210',
                    personalEmail: 'aarav@gmail.com',
                    collegeEmail: 'aarav.k@college.edu',
                    termsAccepted: 'true',
                    acceptedTermsVersion: 'v2026.2',
                    undertakingRefId: generatedUndertakingRef,
                    securityMetadata: JSON.stringify({
                        ip: '203.0.113.10',
                        operatingSystem: 'Windows 11',
                        browser: 'Google Chrome',
                        timezone: 'Asia/Kolkata',
                        capturedAt: new Date().toISOString()
                    })
                }
            }, okRes);
            assert.strictEqual(okRes.statusCode, 200);
            assert.strictEqual(okRes.body.success, true);
            assert.strictEqual(okRes.body.profile.registrationData.legalName, 'Aarav Rajesh Kulkarni');
            assert.strictEqual(okRes.body.profile.registrationData.parents.fatherName, 'Rajesh Kulkarni');
            assert.strictEqual(okRes.body.profile.registrationData.academics.classXII.board, 'CBSE');
            assert.ok(okRes.body.profile.registrationData.supportingDocUrl, 'supportingDocUrl must be persisted');
            assert.strictEqual(okRes.body.profile.registrationDraft, null, 'registrationDraft must clear on submission');
            assert.strictEqual(okRes.body.profile.referencePhotoUrl, okRes.body.profile.registrationData.photoUrl, 'referencePhotoUrl must sync with official portrait');
            assert.strictEqual(okRes.body.profile.registrationSecurityMetadata.clientTelemetry, undefined, 'Candidate response must redact raw telemetry fingerprint');
            assert.strictEqual(okRes.body.profile.registrationSecurityMetadata.recorded, true);

            // Admin candidates endpoint exposes full telemetry
            const admRes = makeRes();
            await adminListHandler({ user: { role: 'admin' } }, admRes);
            assert.strictEqual(admRes.statusCode, 200);
            assert.strictEqual(admRes.body[0].registrationSecurityMetadata.clientTelemetry.operatingSystem, 'Windows 11');
            assert.strictEqual(admRes.body[0].registrationSecurityMetadata.serverAttestation.requestIp, '203.0.113.10');
            console.log('✅ [5/6] Submission validated portrait, synced referencePhotoUrl, recorded telemetry & redacted candidate payload.');
        }

        // 6. Test Admin Rejection Remarks + File Reuse Resubmission
        {
            const rejRes = makeRes();
            await adminVerifyHandler({
                params: { id: candId },
                user: { username: 'admin', role: 'admin' },
                body: { status: 'Rejected', remarks: 'Please clarify local hostel block in Local Address.' }
            }, rejRes);
            assert.strictEqual(rejRes.statusCode, 200);
            assert.strictEqual(rejRes.body.registrationStatus, 'Rejected');
            assert.strictEqual(rejRes.body.registrationSubmitted, false);
            assert.strictEqual(rejRes.body.registrationReview.remarks, 'Please clarify local hostel block in Local Address.');

            // Candidate edits address and resubmits without re-uploading any of the 3 files
            const resubmitRes = makeRes();
            await completeRegHandler({
                params: { id: candId },
                user: { id: candId, role: 'student' },
                ip: '203.0.113.10',
                headers: { 'user-agent': 'ChromeTest/122.0' },
                protocol: 'http',
                get: () => 'localhost:5000',
                files: {},
                body: {
                    legalName: 'Aarav Rajesh Kulkarni',
                    preferredName: 'Aarav Kulkarni',
                    dob: '2006-05-12',
                    permanentAddress: '10 MG Road, Kalyan',
                    localAddress: 'Hostel Block B, Room 204',
                    billingAddress: '10 MG Road, Kalyan',
                    emergencyName: 'Rajesh Kulkarni',
                    emergencyRelation: 'Parent (Mother / Father)',
                    emergencyAddress: '10 MG Road, Kalyan',
                    emergencyPhone: '9876543211',
                    personalPhone: '9876543210',
                    personalEmail: 'aarav@gmail.com',
                    collegeEmail: 'aarav.k@college.edu',
                    termsAccepted: 'true'
                }
            }, resubmitRes);
            assert.strictEqual(resubmitRes.statusCode, 200);
            assert.strictEqual(resubmitRes.body.profile.registrationStatus, 'Pending');
            assert.strictEqual(resubmitRes.body.profile.registrationData.localAddress, 'Hostel Block B, Room 204');
            assert.ok(resubmitRes.body.profile.registrationData.photoUrl, 'Existing photo URL must be reused on resubmission');
            console.log('✅ [6/6] Admin rejection remarks persisted and resubmission reused existing valid files.');
        }

        console.log('==================================================================');
        console.log('🎉 ALL REGISTRATION WIZARD TESTS PASSED (6/6 SUITES)');
        console.log('==================================================================');
    } finally {
        if (mainDbBackup !== null) fs.writeFileSync(dbConfig.DB_FILE, mainDbBackup, 'utf8');
        else if (fs.existsSync(dbConfig.DB_FILE)) fs.unlinkSync(dbConfig.DB_FILE);

        if (archDbBackup !== null) fs.writeFileSync(dbConfig.ARCHIVE_DB_FILE, archDbBackup, 'utf8');
        else if (fs.existsSync(dbConfig.ARCHIVE_DB_FILE)) fs.unlinkSync(dbConfig.ARCHIVE_DB_FILE);

        if (fs.existsSync(uploadsDir)) {
            for (const f of fs.readdirSync(uploadsDir)) {
                if (!preUploads.has(f)) {
                    try { fs.unlinkSync(path.join(uploadsDir, f)); } catch (_) {}
                }
            }
        }
    }
}

runTests().catch((err) => {
    console.error('❌ REGISTRATION WIZARD TEST FAILED:', err);
    process.exit(1);
});
