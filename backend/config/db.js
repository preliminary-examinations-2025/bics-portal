const mongoose = require('mongoose');
mongoose.set('bufferCommands', false);
const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', 'db.json');
const ARCHIVE_DB_FILE = path.join(__dirname, '..', 'db_archive.json');

const deriveArchiveMongoUri = (primaryUri = '') => {
    if (process.env.ARCHIVE_MONGO_URI && process.env.ARCHIVE_MONGO_URI.trim()) {
        return process.env.ARCHIVE_MONGO_URI.trim();
    }
    const raw = String(primaryUri || 'mongodb://localhost:27017/bics_db').trim();
    try {
        // Preserve scheme, credentials, host and query params while targeting persistent bics_transcripts_archive DB
        const qIdx = raw.indexOf('?');
        const base = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
        const query = qIdx >= 0 ? raw.slice(qIdx) : '';
        const schemeEnd = base.indexOf('://');
        const slashIdx = schemeEnd >= 0 ? base.indexOf('/', schemeEnd + 3) : base.lastIndexOf('/');
        if (slashIdx === -1) {
            return `${base}/bics_transcripts_archive${query}`;
        }
        return `${base.slice(0, slashIdx)}/bics_transcripts_archive${query}`;
    } catch {
        return 'mongodb://localhost:27017/bics_transcripts_archive';
    }
};

const initialArchiveDB = {
    semesters: [],
    courses: [],
    studentTranscripts: [],
    repeatAssignments: [],
    resultBatches: [],
    reEseRegistrations: []
};

const initialDB = {
    candidates: [],
    videoLectures: [],
    courseMaterials: [],
    tests: [],
    testSubmissions: [],
    emailLogs: [],
    tickets: [],
    classroomSubmissions: [],
    config: {
        courseRegistrationActive: true,
        onlineExamActive: true,
        midSemFeedbackActive: false,
        endSemFeedbackActive: false,
        exitFormActive: false,
        hallTicketDownloadActive: true,
        counterfoilActive: true,
        hallTicketUrl: '',
        timetableNotice: 'Examination timetable will be published by the Department of Examination.',
        examType: 'midsem',
        devModeActive: false,
        timetable: [],
        classTests: [],
        announcements: []
    }
};

if (!fs.existsSync(DB_FILE)) {
    try {
        fs.writeFileSync(DB_FILE, JSON.stringify(initialDB, null, 2));
    } catch (e) {
        console.warn("Could not create local db.json fallback on Serverless:", e.message);
    }
}

const getJSONData = () => {
    try {
        if (fs.existsSync(DB_FILE)) {
            return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
        }
    } catch (e) {
        console.error("Failed to read local JSON data:", e);
    }
    return initialDB;
};

const saveJSONData = (data) => {
    try {
        if (!process.env.VERCEL) {
            fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
        }
    } catch (e) {
        console.error("Local JSON write bypassed on serverless:", e.message);
    }
};

const getArchiveJSONData = () => {
    try {
        if (fs.existsSync(ARCHIVE_DB_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(ARCHIVE_DB_FILE, 'utf8'));
            return {
                ...JSON.parse(JSON.stringify(initialArchiveDB)),
                ...parsed,
                semesters: Array.isArray(parsed?.semesters) ? parsed.semesters : [],
                courses: Array.isArray(parsed?.courses) ? parsed.courses : [],
                studentTranscripts: Array.isArray(parsed?.studentTranscripts) ? parsed.studentTranscripts : [],
                repeatAssignments: Array.isArray(parsed?.repeatAssignments) ? parsed.repeatAssignments : [],
                resultBatches: Array.isArray(parsed?.resultBatches) ? parsed.resultBatches : [],
                reEseRegistrations: Array.isArray(parsed?.reEseRegistrations) ? parsed.reEseRegistrations : []
            };
        }
    } catch (e) {
        console.error("Failed to read archive JSON data:", e);
    }
    return JSON.parse(JSON.stringify(initialArchiveDB));
};

const saveArchiveJSONData = (data) => {
    try {
        if (!process.env.VERCEL) {
            fs.writeFileSync(ARCHIVE_DB_FILE, JSON.stringify(data, null, 2));
        }
    } catch (e) {
        console.error("Archive JSON write bypassed on serverless:", e.message);
    }
};

const dbState = {
    useMongo: false,
    isConnected: false,
    archiveConnected: false,
    useArchiveMongo: false
};

const archiveConnection = mongoose.createConnection();
archiveConnection.set('bufferCommands', false);
archiveConnection.on('connected', () => {
    dbState.archiveConnected = true;
    dbState.useArchiveMongo = true;
    console.log("--> Persistent Archive DB connection established (bics_transcripts_archive).");
});
archiveConnection.on('disconnected', () => {
    dbState.archiveConnected = false;
    dbState.useArchiveMongo = false;
});
archiveConnection.on('error', (err) => {
    dbState.archiveConnected = false;
    dbState.useArchiveMongo = false;
    console.warn("--> Persistent Archive DB connection warning:", err.message);
});

let isConnecting = false;
let lastConnectAttempt = 0;
const RECONNECT_COOLDOWN_MS = 30000; // 30 seconds

// Mongoose connection lifecycle listeners
mongoose.connection.on('connected', () => {
    dbState.isConnected = true;
    dbState.useMongo = true;
    console.log("--> MongoDB connection established.");
});

mongoose.connection.on('disconnected', () => {
    dbState.isConnected = false;
    dbState.useMongo = false;
    console.warn("--> MongoDB disconnected. Active in local JSON database mode.");
});

mongoose.connection.on('error', (err) => {
    dbState.isConnected = false;
    dbState.useMongo = false;
    console.error("--> MongoDB connection error:", err.message);
});

const connectDB = async (models = {}) => {
    const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/bics_db';
    if (dbState.isConnected && mongoose.connection.readyState === 1) {
        dbState.useMongo = true;
        return;
    }
    if (isConnecting || mongoose.connection.readyState === 2) {
        return;
    }
    const now = Date.now();
    if (now - lastConnectAttempt < RECONNECT_COOLDOWN_MS) {
        return;
    }
    lastConnectAttempt = now;
    isConnecting = true;

    try {
        console.log("--> Connecting to MongoDB Atlas...");
        const archiveUri = deriveArchiveMongoUri(MONGO_URI);
        await mongoose.connect(MONGO_URI, { 
            serverSelectionTimeoutMS: 5000,
            connectTimeoutMS: 10000,
            socketTimeoutMS: 45000,
            maxPoolSize: 20,
            minPoolSize: 2,
            bufferCommands: false
        });
        dbState.isConnected = true;
        dbState.useMongo = true;
        console.log("--> Connected to MongoDB successfully.");

        try {
            if (archiveConnection.readyState !== 1) {
                await archiveConnection.openUri(archiveUri, {
                    serverSelectionTimeoutMS: 5000,
                    connectTimeoutMS: 10000,
                    socketTimeoutMS: 45000,
                    maxPoolSize: 10,
                    minPoolSize: 1,
                    bufferCommands: false
                });
                dbState.archiveConnected = true;
                dbState.useArchiveMongo = true;
            }
        } catch (archErr) {
            console.warn("--> Archive DB openUri fallback warning (using local archive store if needed):", archErr.message);
        }
        
        // Seed clean baseline ConfigModel if primary DB is empty (preserving active semester from persistent archive DB)
        if (models.ConfigModel) {
            const count = await models.ConfigModel.countDocuments();
            if (count === 0) {
                let inheritedSemCode = 'SEM-1';
                let inheritedTermTitle = 'Semester I';
                try {
                    if (archiveConnection.readyState === 1 && archiveConnection.db) {
                        const archSemCol = archiveConnection.db.collection('archive_semesters');
                        const activeArchSem = await archSemCol.findOne({ isActive: true });
                        if (activeArchSem?.semesterCode) {
                            inheritedSemCode = String(activeArchSem.semesterCode).trim().toUpperCase();
                            inheritedTermTitle = String(activeArchSem.title || inheritedSemCode).trim();
                        }
                    }
                } catch (semSyncErr) {
                    console.warn("--> Could not read active archive semester during fresh DB seed:", semSyncErr.message);
                }

                const config = new models.ConfigModel({
                    ...initialDB.config,
                    activeSemesterCode: inheritedSemCode,
                    resultsAcademicTerm: inheritedTermTitle
                });
                await config.save();
                console.log(`--> Clean system config seeded in MongoDB (activeSemesterCode: ${inheritedSemCode}).`);
            }
        }
    } catch (err) {
        console.error("--> MongoDB connection failed:", err.message);
        const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL;
        dbState.isConnected = false;
        dbState.useMongo = false;
        if (isProduction) {
            console.error("--> [CRITICAL PRODUCTION FAILURE] Cannot fall back to local db.json in production environment. Failing loudly.");
        }
    } finally {
        isConnecting = false;
    }
};

module.exports = {
    dbState,
    connectDB,
    archiveConnection,
    deriveArchiveMongoUri,
    getJSONData,
    saveJSONData,
    getArchiveJSONData,
    saveArchiveJSONData,
    initialDB,
    initialArchiveDB,
    DB_FILE,
    ARCHIVE_DB_FILE
};
