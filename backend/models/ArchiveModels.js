const mongoose = require('mongoose');
const { archiveConnection } = require('../config/db');

// 1. Persistent Semester Definitions (survives /test -> /sem2 DB switches)
const ArchiveSemesterSchema = new mongoose.Schema({
    semesterCode: { type: String, required: true, unique: true }, // e.g. 'SEM-1', 'SEM-2'
    title: { type: String, required: true }, // e.g. 'Semester I'
    semesterNumber: { type: Number, default: 1 },
    academicYear: { type: String, default: '2026' },
    isActive: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
    archivedAt: Date,
    notes: { type: String, default: '' }
}, { versionKey: false, timestamps: true });

// 2. Persistent Dynamic Course Catalog (scoped by semesterCode)
const ArchiveCourseSchema = new mongoose.Schema({
    courseCode: { type: String, required: true },
    courseName: { type: String, required: true },
    semesterCode: { type: String, required: true, default: 'SEM-1' },
    courseType: { type: String, enum: ['theory', 'lab'], required: true, default: 'theory' },
    credits: { type: Number, required: true, default: 4 },
    taMaxWeight: { type: Number, default: 20 },
    mstMaxWeight: { type: Number, default: 30 },
    eseMaxWeight: { type: Number, default: 50 },
    passingScore: { type: Number, default: 60 },
    componentMinPercent: { type: Number, default: 40 },
    examMode: { type: String, default: 'Written Counterfoil (WF)' },
    kataTrack: { type: String, enum: ['shin', 'forma', 'none', ''], default: 'none' },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 1 }
}, { versionKey: false, timestamps: true });
ArchiveCourseSchema.index({ courseCode: 1, semesterCode: 1 }, { unique: true });

// 3. Persistent Student Transcripts & Canonical Cross-Semester Identity Linking
const ArchiveStudentTranscriptCourseSchema = new mongoose.Schema({
    srNo: Number,
    courseCode: String,
    courseName: String,
    courseType: { type: String, enum: ['theory', 'lab'], default: 'theory' },
    credits: { type: Number, default: 4 },
    finalScore: { type: Number, default: 0 },
    grade: { type: String, default: 'FF' },
    gradePoint: { type: Number, default: 0 },
    status: { type: String, enum: ['PASS', 'FAIL'], default: 'FAIL' },
    failResolutionType: { type: String, enum: ['NONE', 'ELIGIBLE_REPEAT_ESE', 'REPEAT_COURSE'], default: 'NONE' },
    reevaluationEligible: { type: Boolean, default: false },
    isRepeatAttempt: { type: Boolean, default: false },
    attemptNumber: { type: Number, default: 1 },
    // Internal component snapshot for Re-evaluation / Repeat-ESE calculations (never sent to Student Results view)
    internalTa: { type: Number, default: 0 },
    internalMst: { type: Number, default: 0 },
    internalEse: { type: Number, default: 0 }
}, { _id: false });

const ArchiveStudentTranscriptSchema = new mongoose.Schema({
    permanentStudentKey: { type: String, required: true, unique: true }, // Canonical uppercase key (e.g., studentId or admin-linked archive key)
    studentId: { type: String, required: true },
    rollNo: { type: String, default: '' },
    candidateName: { type: String, required: true },
    programme: { type: String, default: 'BICS 2026 Regular' },
    photoUrl: { type: String, default: '' },
    aliases: {
        operationalCandidateIds: { type: [String], default: [] },
        usernames: { type: [String], default: [] },
        emails: { type: [String], default: [] },
        studentIds: { type: [String], default: [] },
        rollNos: { type: [String], default: [] }
    },
    semesters: [{
        semesterCode: String,
        semesterNumber: Number,
        academicTerm: String,
        batchKey: String,
        revision: { type: Number, default: 1 },
        resultRefId: String,
        verificationHash: String,
        declaredAt: Date,
        creditsRegistered: { type: Number, default: 0 },
        creditsEarned: { type: Number, default: 0 },
        sgpa: { type: Number, default: 0 },
        overallStatus: { type: String, default: 'FAIL' },
        isWithheld: { type: Boolean, default: false },
        withholdReason: { type: String, default: '' },
        courses: [ArchiveStudentTranscriptCourseSchema]
    }],
    cumulativeCgpa: { type: Number, default: 0 },
    totalCreditsRegistered: { type: Number, default: 0 },
    totalCreditsEarned: { type: Number, default: 0 },
    transcriptRefId: { type: String, default: '' },
    transcriptRevision: { type: Number, default: 1 },
    transcriptVerificationHash: { type: String, default: '' },
    transcriptWithheld: { type: Boolean, default: false },
    transcriptWithholdReason: { type: String, default: '' },
    reExamRecords: [{
        courseCode: String,
        semesterCode: String,
        requestType: String,
        originalScore: Number,
        revisedScore: Number,
        originalGrade: String,
        revisedGrade: String,
        registrationRefId: String,
        status: String,
        updatedAt: Date
    }]
}, { versionKey: false, timestamps: true });

// 4. Persistent Course Repeat & Repeat-ESE Obligations (survives /test -> /sem2 DB transitions)
const ArchiveCourseRepeatAssignmentSchema = new mongoose.Schema({
    permanentStudentKey: { type: String, required: true },
    studentId: { type: String, required: true },
    rollNo: { type: String, default: '' },
    candidateName: { type: String, required: true },
    courseCode: { type: String, required: true },
    courseName: { type: String, required: true },
    courseType: { type: String, enum: ['theory', 'lab'], default: 'theory' },
    credits: { type: Number, default: 4 },
    originSemesterCode: { type: String, required: true },
    targetSemesterCode: { type: String, default: '' },
    obligationType: { type: String, enum: ['REPEAT_COURSE', 'ELIGIBLE_REPEAT_ESE', 'ADMIN_DECLARED'], default: 'REPEAT_COURSE' },
    status: { type: String, enum: ['pending', 'assigned', 'enrolled', 'passed', 'failed_permanently', 'waived'], default: 'pending' },
    reason: { type: String, default: '' },
    repeatEseAttempts: [{
        attemptNo: Number,
        semesterCode: String,
        newEseScore: Number,
        finalScore: Number,
        grade: String,
        gradePoint: Number,
        status: String,
        evaluatedAt: Date
    }],
    assignedBy: { type: String, default: '' },
    assignedAt: Date,
    notes: { type: String, default: '' }
}, { versionKey: false, timestamps: true });
ArchiveCourseRepeatAssignmentSchema.index({ permanentStudentKey: 1, courseCode: 1, originSemesterCode: 1 });

// 5. Persistent Declared Result Batches (Frozen Verified Snapshots + Timer State)
const ArchiveResultBatchSchema = new mongoose.Schema({
    batchKey: { type: String, required: true, unique: true }, // e.g., 'SEM-1'
    semesterCode: { type: String, required: true },
    academicTerm: { type: String, required: true },
    revision: { type: Number, default: 1 },
    status: { type: String, enum: ['draft', 'verified_approved', 'scheduled', 'published', 'withheld'], default: 'draft' },
    readinessChecks: { type: mongoose.Schema.Types.Mixed, default: {} },
    approvedBy: { type: String, default: '' },
    approvedAt: Date,
    approvalNotes: { type: String, default: '' },
    resultsReleaseAt: Date,
    publishedAt: Date,
    countdownVisibleToStudents: { type: Boolean, default: true },
    lastInvalidatedAt: Date,
    invalidationReason: { type: String, default: '' },
    studentResults: [{
        permanentStudentKey: String,
        candidateId: String,
        studentId: String,
        rollNo: String,
        candidateName: String,
        programme: { type: String, default: 'BICS 2026 Regular' },
        semester: { type: String, default: 'Semester I' },
        semesterCode: String,
        photoUrl: { type: String, default: '' },
        resultRefId: String,
        verificationHash: String,
        isWithheld: { type: Boolean, default: false },
        withholdReason: { type: String, default: '' },
        courses: [ArchiveStudentTranscriptCourseSchema],
        semesterSummary: {
            semesterCode: String,
            academicTerm: String,
            creditsRegistered: { type: Number, default: 0 },
            creditsEarned: { type: Number, default: 0 },
            sgpa: { type: Number, default: 0 },
            cgpa: { type: Number, default: 0 },
            overallStatus: { type: String, default: 'FAIL' },
            coursesPassed: { type: Number, default: 0 },
            totalCourses: { type: Number, default: 0 }
        }
    }]
}, { versionKey: false, timestamps: true });

const ArchiveReEseCourseSchema = new mongoose.Schema({
    courseCode: { type: String, required: true },
    courseName: { type: String, required: true },
    courseType: { type: String, enum: ['theory', 'lab'], default: 'theory' },
    credits: { type: Number, default: 4 },
    taMaxWeight: { type: Number, default: 20 },
    mstMaxWeight: { type: Number, default: 30 },
    eseMaxWeight: { type: Number, default: 50 },
    passingScore: { type: Number, default: 60 },
    componentMinPercent: { type: Number, default: 40 },
    frozenTa: { type: Number, default: 0 },
    frozenMst: { type: Number, default: 0 },
    originalEse: { type: Number, default: 0 },
    originalFinalScore: { type: Number, default: 0 },
    originalGrade: { type: String, default: 'FF' },
    registrationStatus: {
        type: String,
        enum: ['registered', 'marks_entered', 'pending_review', 'evaluated_pass', 'evaluated_fail', 'absent'],
        default: 'registered'
    },
    newEseRaw: { type: Number, default: null },
    newScaledEse: { type: Number, default: 0 },
    counterfoilCode: { type: String, default: '' },
    linkedTestSubmissionId: { type: String, default: '' },
    componentMinPassed: { type: Boolean, default: true },
    componentShortfalls: { type: [String], default: [] },
    componentReviewStatus: {
        type: String,
        enum: ['not_required', 'pending_review', 'condoned_pass', 'failed_enforced'],
        default: 'not_required'
    },
    componentReviewNote: { type: String, default: '' },
    componentReviewedBy: { type: String, default: '' },
    componentReviewedAt: Date,
    revisedRawScore: { type: Number, default: null },
    revisedFinalScore: { type: Number, default: null },
    revisedGrade: { type: String, default: '' },
    revisedGradePoint: { type: Number, default: 0 },
    revisedStatus: { type: String, default: '' },
    evaluatedBy: { type: String, default: '' },
    evaluatedAt: Date
}, { _id: false });

const ArchiveReEseRegistrationSchema = new mongoose.Schema({
    registrationRefId: { type: String, required: true, unique: true },
    permanentStudentKey: { type: String, required: true },
    studentId: { type: String, required: true },
    rollNo: { type: String, default: '' },
    candidateName: { type: String, required: true },
    originSemesterCode: { type: String, required: true },
    academicTerm: { type: String, default: '' },
    candidateDeclarationAccepted: { type: Boolean, default: true },
    registeredAllEligibleAtOnce: { type: Boolean, default: true },
    courses: [ArchiveReEseCourseSchema],
    submittedAt: Date,
    finalizedAt: Date,
    finalizedBy: { type: String, default: '' },
    auditNotes: { type: String, default: '' }
}, { versionKey: false, timestamps: true });
ArchiveReEseRegistrationSchema.index({ permanentStudentKey: 1, originSemesterCode: 1 });

const ArchiveSemesterModel = archiveConnection.model('ArchiveSemester', ArchiveSemesterSchema, 'archive_semesters');
const ArchiveCourseModel = archiveConnection.model('ArchiveCourse', ArchiveCourseSchema, 'archive_courses');
const ArchiveStudentTranscriptModel = archiveConnection.model('ArchiveStudentTranscript', ArchiveStudentTranscriptSchema, 'archive_student_transcripts');
const ArchiveCourseRepeatAssignmentModel = archiveConnection.model('ArchiveCourseRepeatAssignment', ArchiveCourseRepeatAssignmentSchema, 'archive_course_repeat_assignments');
const ArchiveResultBatchModel = archiveConnection.model('ArchiveResultBatch', ArchiveResultBatchSchema, 'archive_result_batches');
const ArchiveReEseRegistrationModel = archiveConnection.model('ArchiveReEseRegistration', ArchiveReEseRegistrationSchema, 'archive_re_ese_registrations');

// 6. Persistent Student Transcript Application & Admin Approval/Dispatch Ledger
const ArchiveTranscriptRequestSchema = new mongoose.Schema({
    requestRefId: { type: String, required: true, unique: true },
    permanentStudentKey: { type: String, required: true, index: true },
    studentId: { type: String, required: true },
    rollNo: { type: String, default: '' },
    candidateName: { type: String, required: true },
    recipientEmail: { type: String, required: true },
    semesterCode: { type: String, required: true },
    academicTerm: { type: String, default: '' },
    purpose: { type: String, required: true, default: 'Official Personal Record' },
    purposeDetails: { type: String, default: '' },
    recipientInstitution: { type: String, default: '' },
    remarks: { type: String, default: '' },
    declarationAccepted: { type: Boolean, default: true },
    status: {
        type: String,
        enum: ['pending', 'approved_dispatched', 'rejected', 'dispatch_failed'],
        default: 'pending',
        index: true
    },
    requestedAt: { type: Date, default: Date.now },
    reviewedBy: { type: String, default: '' },
    reviewedAt: Date,
    reviewNote: { type: String, default: '' },
    dispatchedAt: Date,
    emailLogId: { type: String, default: '' },
    transcriptRefId: { type: String, default: '' },
    transcriptRevisionAtDispatch: { type: Number, default: 1 }
}, { versionKey: false, timestamps: true });
ArchiveTranscriptRequestSchema.index({ permanentStudentKey: 1, semesterCode: 1, requestedAt: -1 });

const ArchiveTranscriptRequestModel = archiveConnection.model('ArchiveTranscriptRequest', ArchiveTranscriptRequestSchema, 'archive_transcript_requests');

module.exports = {
    ArchiveSemesterSchema,
    ArchiveSemesterModel,
    ArchiveCourseSchema,
    ArchiveCourseModel,
    ArchiveStudentTranscriptSchema,
    ArchiveStudentTranscriptModel,
    ArchiveCourseRepeatAssignmentSchema,
    ArchiveCourseRepeatAssignmentModel,
    ArchiveResultBatchSchema,
    ArchiveResultBatchModel,
    ArchiveReEseCourseSchema,
    ArchiveReEseRegistrationSchema,
    ArchiveReEseRegistrationModel,
    ArchiveTranscriptRequestSchema,
    ArchiveTranscriptRequestModel
};
