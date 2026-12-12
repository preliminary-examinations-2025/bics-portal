const mongoose = require('mongoose');

const TimetableSubSchema = new mongoose.Schema({
    code: String,
    course: String,
    category: { type: String, default: 'theory' },
    date: String,
    time: String,
    marks: Number,
    mode: { type: String, default: 'Online Proctored' },
    reportTime: { type: String, default: '09:30 AM' }
}, { _id: false, id: false });

const ClassTestSubSchema = new mongoose.Schema({
    id: String,
    courseName: String,
    date: String,
    time: String,
    topic: String,
    marks: Number
}, { _id: false, id: false });

const AnnouncementSubSchema = new mongoose.Schema({
    id: Number,
    date: String,
    text: String
}, { _id: false, id: false });

const ConfigSchema = new mongoose.Schema({
    courseRegistrationActive: { type: Boolean, default: true },
    onlineExamActive: { type: Boolean, default: true },
    midSemFeedbackActive: { type: Boolean, default: false },
    endSemFeedbackActive: { type: Boolean, default: false },
    exitFormActive: { type: Boolean, default: false },
    hallTicketDownloadActive: { type: Boolean, default: true },
    counterfoilActive: { type: Boolean, default: true },
    hallTicketUrl: { type: String, default: '/public/textbooks/CS_Introduction_Textbook.pdf' },
    timetableNotice: { type: String, default: 'Mid semester test for BICS 2026 will be held in mid-August' },
    examType: { type: String, default: 'midsem' }, // 'midsem' or 'endsem'
    devModeActive: { type: Boolean, default: false }, // Development mode: skips 1-min prep wait & disables 3-strike proctoring auto-submit
    activeSemesterCode: { type: String, default: 'SEM-1' },
    resultsPortalActive: { type: Boolean, default: false },
    resultsReleaseAt: { type: Date, default: null },
    resultsCountdownVisible: { type: Boolean, default: true },
    resultsStatus: { type: String, default: 'draft' },
    resultsAcademicTerm: { type: String, default: 'Semester I' },
    transcriptsPortalActive: { type: Boolean, default: false },
    transcriptReleasedSemesters: { type: [String], default: [] },
    transcriptIssueMode: { type: String, default: 'provisional' }, // 'provisional' | 'official'
    transcriptShowReExamBadge: { type: Boolean, default: true },
    reEsePortalActive: { type: Boolean, default: false },
    reEseRegistrationOpen: { type: Boolean, default: false },
    reEseRegistrationDeadline: { type: Date, default: null },
    reEseScheduleNote: { type: String, default: '' },
    reEseSchedule: { type: [mongoose.Schema.Types.Mixed], default: [] },
    timetable: [TimetableSubSchema],
    classTests: [ClassTestSubSchema],
    announcements: [AnnouncementSubSchema]
});

const ConfigModel = mongoose.model('Config', ConfigSchema);

module.exports = {
    TimetableSubSchema,
    ClassTestSubSchema,
    AnnouncementSubSchema,
    ConfigSchema,
    ConfigModel
};
