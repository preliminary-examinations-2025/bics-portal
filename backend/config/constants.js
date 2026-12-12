const mongoose = require('mongoose');

const DEFAULT_ACADEMIC_COURSES = [
    { code: "R526CS01T", name: "Introduction to Computer Science", type: "theory", credits: 4, semesterCode: "SEM-1", taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, examMode: "Written Counterfoil (WF)", kataTrack: "none", order: 1 },
    { code: "R526CS02T", name: "Programming Fundamentals with C++", type: "theory", credits: 4, semesterCode: "SEM-1", taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, examMode: "Written Counterfoil (WF)", kataTrack: "none", order: 2 },
    { code: "R526CS03T", name: "Basics of Web Development", type: "theory", credits: 4, semesterCode: "SEM-1", taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, examMode: "Written Counterfoil (WF)", kataTrack: "none", order: 3 },
    { code: "R526CS04T", name: "Mathematical Thinking", type: "theory", credits: 4, semesterCode: "SEM-1", taMaxWeight: 20, mstMaxWeight: 30, eseMaxWeight: 50, passingScore: 60, componentMinPercent: 40, examMode: "Written Counterfoil (WF)", kataTrack: "none", order: 4 },
    { code: "R526CS02L", name: "Programming Fundamentals with C++ Lab", type: "lab", credits: 2, semesterCode: "SEM-1", taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40, passingScore: 60, componentMinPercent: 40, examMode: "Online Testing Terminal (OT)", kataTrack: "shin", order: 5 },
    { code: "R526CS03L", name: "Basics of Web Development Lab", type: "lab", credits: 2, semesterCode: "SEM-1", taMaxWeight: 40, mstMaxWeight: 20, eseMaxWeight: 40, passingScore: 60, componentMinPercent: 40, examMode: "Online Testing Terminal (OT)", kataTrack: "forma", order: 6 }
];

const SECRET_KEY = process.env.SECRET_KEY || 'bics_portal_secure_secret_key_2026';
const GOOGLE_CLASSROOM_WEBHOOK_KEY = process.env.GOOGLE_CLASSROOM_WEBHOOK_KEY || "bics_classroom_secret_key_2026";

function generateObjectionId() {
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `OBJ-${year}-${code}`;
}

function generateEirfReportId() {
    const year = new Date().getFullYear();
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 5; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `EIRF-${year}-${code}`;
}

const { resolveToObjectId } = require('../utils/bicsId');

const buildCandidateQueryFilter = (candidateIdInput) => {
    if (!candidateIdInput) return null;
    let strVal = candidateIdInput.toString().trim();
    if (!strVal || strVal === 'admin') return null;
    strVal = resolveToObjectId(strVal);
    if (mongoose.Types.ObjectId.isValid(strVal)) {
        return { $or: [{ candidateId: new mongoose.Types.ObjectId(strVal) }, { studentId: strVal }] };
    }
    return { studentId: strVal };
};

module.exports = {
    DEFAULT_ACADEMIC_COURSES,
    SECRET_KEY,
    GOOGLE_CLASSROOM_WEBHOOK_KEY,
    generateObjectionId,
    generateEirfReportId,
    buildCandidateQueryFilter
};
