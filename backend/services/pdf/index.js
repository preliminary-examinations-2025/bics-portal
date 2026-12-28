const { generateHallTicketPdfBuffer, streamHallTicketPdf } = require('./hallTicketPdf');
const { generateEirfVerdictPdfBuffer, generateDigitalVerdictHash, generateForensicSynthesis } = require('./eirfVerdictPdf');
const {
    generateOtrfReportPdfBuffer,
    generateOtrfVerificationHash,
    resolveOtrfArtifactMeta,
    persistOtrfPdfArtifact
} = require('./otrfReportPdf');
const pdfCommon = require('./pdfCommon');
const { generateSemesterTranscriptPdfBuffer } = require('./transcriptPdf');
const { generateReEseAdmitCardPdfBuffer } = require('./reEseAdmitCardPdf');
const { generateUndertakingPdfBuffer, buildUndertakingRefId } = require('./undertakingPdf');

module.exports = {
    generateHallTicketPdfBuffer,
    streamHallTicketPdf,
    generateEirfVerdictPdfBuffer,
    generateDigitalVerdictHash,
    generateForensicSynthesis,
    generateOtrfReportPdfBuffer,
    generateOtrfVerificationHash,
    resolveOtrfArtifactMeta,
    persistOtrfPdfArtifact,
    generateSemesterTranscriptPdfBuffer,
    generateReEseAdmitCardPdfBuffer,
    generateUndertakingPdfBuffer,
    buildUndertakingRefId,
    pdfCommon
};
