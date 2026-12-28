const { executeCode } = require('./codeRunner');

/**
 * Computes score for a Multiple Choice Correct (MCC) question in either
 * Binary (all-or-nothing, default) or Partial Credit mode.
 *
 * Partial Credit rules (when enablePartialCredit === true):
 * - Any incorrect option selected OR 0 correct options selected => 0
 * - All K correct options selected (0 incorrect) => 100% of maxPoints
 * - Partial subset (1 <= c < K, 0 incorrect) => 25% per correct option (capped at 75% if K > 4)
 *
 * @returns {{ score: number, isPartial: boolean, isExactMatch: boolean, correctSelected: number, incorrectSelected: number, totalCorrect: number }}
 */
function calculateMccQuestionScore(maxPoints, correctIndices = [], selectedIndices = [], enablePartialCredit = false) {
    const qPoints = Math.max(0, Number(maxPoints || 0));
    const correctSet = new Set(
        (Array.isArray(correctIndices) ? correctIndices : [])
            .map(Number)
            .filter(n => Number.isFinite(n))
    );
    const selectedSet = new Set(
        (Array.isArray(selectedIndices) ? selectedIndices : [])
            .map(Number)
            .filter(n => Number.isFinite(n))
    );

    const totalCorrect = correctSet.size;
    let correctSelected = 0;
    let incorrectSelected = 0;

    for (const val of selectedSet) {
        if (correctSet.has(val)) {
            correctSelected++;
        } else {
            incorrectSelected++;
        }
    }

    const isExactMatch = totalCorrect > 0 && incorrectSelected === 0 && correctSelected === totalCorrect;
    if (totalCorrect === 0 || incorrectSelected > 0 || correctSelected === 0) {
        return { score: 0, isPartial: false, isExactMatch: false, correctSelected, incorrectSelected, totalCorrect };
    }

    if (isExactMatch) {
        return { score: qPoints, isPartial: false, isExactMatch: true, correctSelected, incorrectSelected, totalCorrect };
    }

    if (!enablePartialCredit) {
        return { score: 0, isPartial: false, isExactMatch: false, correctSelected, incorrectSelected, totalCorrect };
    }

    const partialFraction = Math.min(0.25 * correctSelected, 0.75);
    const score = Number((qPoints * partialFraction).toFixed(2));
    return { score, isPartial: score > 0 && score < qPoints, isExactMatch: false, correctSelected, incorrectSelected, totalCorrect };
}

function calculateSubmissionScore(submission, test) {
    if (!test || !submission) return submission;

    const testMaxMarks = Number(test.marks || 100);
    if (submission.verificationStatus === 'annulled' || submission.eirfStatus === 'rejected') {
        submission.score = 0;
        submission.totalScore = 0;
        submission.evaluation = submission.evaluation || {};
        submission.evaluation.mcqScore = 0;
        submission.evaluation.codingScore = 0;
        submission.evaluation.webScore = 0;
        submission.evaluation.totalScore = 0;
        submission.evaluation.score = 0;
        submission.evaluation.maxScore = testMaxMarks;
        submission.evaluation.percentage = 0;
        return submission;
    }

    submission.answers = submission.answers || [];
    let mcqPoints = 0;
    let codingPoints = 0;
    let webPoints = 0;

    const questionMap = new Map();
    const questionIndexMap = new Map();
    (test.questions || []).forEach((q, idx) => {
        const keys = [];
        if (q.id) keys.push(String(q.id));
        if (q._id) keys.push(String(q._id));
        if (keys.length === 0) keys.push(String(idx));
        keys.forEach(k => {
            questionMap.set(k, q);
            questionIndexMap.set(k, idx);
        });
    });

    // Reconcile missing answers for bonus questions or resolved objections on unanswered questions
    const matchedQuestionKeys = new Set();
    submission.answers.forEach((ans, index) => {
        if (ans.questionId && String(ans.questionId) !== 'undefined') {
            const matchedQ = questionMap.get(String(ans.questionId));
            if (matchedQ) {
                if (matchedQ.id) matchedQuestionKeys.add(String(matchedQ.id));
                if (matchedQ._id) matchedQuestionKeys.add(String(matchedQ._id));
                matchedQuestionKeys.add(`idx:${questionIndexMap.get(String(ans.questionId))}`);
            }
        } else if (test.questions && test.questions[index]) {
            const matchedQ = test.questions[index];
            if (matchedQ.id) matchedQuestionKeys.add(String(matchedQ.id));
            if (matchedQ._id) matchedQuestionKeys.add(String(matchedQ._id));
            matchedQuestionKeys.add(`idx:${index}`);
        }
    });

    (test.questions || []).forEach((q, idx) => {
        const qKeyId = q.id ? String(q.id) : (q._id ? String(q._id) : String(idx));
        const alreadyAnswered =
            matchedQuestionKeys.has(`idx:${idx}`) ||
            (q.id && matchedQuestionKeys.has(String(q.id))) ||
            (q._id && matchedQuestionKeys.has(String(q._id)));
        if (alreadyAnswered) return;

        const isBonus = Boolean(q.isBonus || q.grantBonusToAll || q.isBonusQuestion);
        const resolvedObj = (submission.objections || []).find(o =>
            (o.status === 'resolved' || o.status === 'resolved_accepted') &&
            (o.questionIndex === idx || (o.questionId && (String(o.questionId) === String(q.id) || String(o.questionId) === String(q._id)))) &&
            o.resolvedMarks !== undefined && o.resolvedMarks !== null && !isNaN(o.resolvedMarks)
        );
        if (isBonus || resolvedObj) {
            submission.answers.push({
                questionId: qKeyId,
                type: q.type || 'mcq',
                score: 0,
                maxPoints: Number(q.points || 0)
            });
        }
    });

    submission.answers.forEach((ans, index) => {
        let quest = null;
        let qIdx = index;
        if (ans.questionId && String(ans.questionId) !== 'undefined') {
            quest = questionMap.get(String(ans.questionId));
            if (questionIndexMap.has(String(ans.questionId))) {
                qIdx = questionIndexMap.get(String(ans.questionId));
            }
        }
        if (!quest && test.questions && test.questions[index]) {
            quest = test.questions[index];
            qIdx = index;
        }

        const qPoints = Number(quest?.points ?? ans.maxPoints ?? 0);
        ans.maxPoints = qPoints;

        // Check if an objection was resolved for this question
        const resolvedObj = (submission.objections || []).find(o => 
            (o.status === 'resolved' || o.status === 'resolved_accepted') &&
            (o.questionIndex === qIdx || o.questionIndex === index || (o.questionId && String(o.questionId) === String(ans.questionId)))
        );

        if (resolvedObj && resolvedObj.resolvedMarks !== undefined && resolvedObj.resolvedMarks !== null && !isNaN(resolvedObj.resolvedMarks)) {
            ans.score = Number(resolvedObj.resolvedMarks);
            ans.resolvedMarks = Number(resolvedObj.resolvedMarks);
            ans.isObjectionResolved = true;
        } else if (ans.isObjectionResolved && ans.scoreAfterObjection !== undefined && ans.scoreAfterObjection !== null) {
            ans.score = Number(ans.scoreAfterObjection);
        }
        // 1. Check Bonus Question Rules
        else if (quest && (quest.isBonus || quest.grantBonusToAll || quest.isBonusQuestion)) {
            ans.score = qPoints;
            ans.isBonusAwarded = true;
        } 
        // 2. MCQ Automated Scoring (Single Choice SCC & Multi Choice MCC)
        else if (quest && (quest.type === 'mcq' || quest.type === 'scc' || quest.type === 'mcc')) {
            if (!ans.isManuallyGraded && !ans.isObjectionResolved) {
                const isMulti = quest.type === 'mcc' || quest.isMultiChoice === true || (Array.isArray(quest.correctOptionIndices) && quest.correctOptionIndices.length > 1);

                if (isMulti) {
                    const correctArr = Array.isArray(quest.correctOptionIndices) && quest.correctOptionIndices.length > 0
                        ? quest.correctOptionIndices
                        : (quest.correctOptionIndex !== undefined && quest.correctOptionIndex !== null ? [quest.correctOptionIndex] : []);
                    const selectedArr = Array.isArray(ans.selectedOptionIndices) && ans.selectedOptionIndices.length > 0
                        ? ans.selectedOptionIndices
                        : (ans.selectedOptionIndex !== undefined && ans.selectedOptionIndex !== null ? [ans.selectedOptionIndex] : []);

                    const mccResult = calculateMccQuestionScore(qPoints, correctArr, selectedArr, Boolean(test.enablePartialCredit));
                    ans.score = mccResult.score;
                } else {
                    // Single Choice Correct (SCC)
                    const expectedIndex = quest.correctOptionIndex !== undefined && quest.correctOptionIndex !== null
                        ? Number(quest.correctOptionIndex)
                        : (Array.isArray(quest.correctOptionIndices) && quest.correctOptionIndices.length > 0 ? Number(quest.correctOptionIndices[0]) : null);
                    const selectedCandidateIndex = ans.selectedOptionIndex !== undefined && ans.selectedOptionIndex !== null
                        ? Number(ans.selectedOptionIndex)
                        : (Array.isArray(ans.selectedOptionIndices) && ans.selectedOptionIndices.length > 0 ? Number(ans.selectedOptionIndices[0]) : null);

                    if (expectedIndex !== null && selectedCandidateIndex !== null && expectedIndex === selectedCandidateIndex) {
                        ans.score = qPoints;
                    } else {
                        ans.score = 0;
                    }
                }
            }
        }
        // 3. Coding Automated Scoring (if testCaseResults exist and not manually graded)
        else if (quest && quest.type === 'coding') {
            if (!ans.isManuallyGraded && !ans.isObjectionResolved) {
                if (ans.testCaseResults && ans.testCaseResults.length > 0) {
                    let tcPoints = 0;
                    ans.testCaseResults.forEach(tc => {
                        const pts = Number(tc.scoredPoints !== undefined ? tc.scoredPoints : (tc.status === 'Accepted' || tc.status === 'passed' ? (tc.points || 0) : 0));
                        tcPoints += pts;
                    });
                    ans.score = tcPoints;
                } else if (ans.score === undefined || ans.score === null) {
                    ans.score = 0;
                }
            }
        }
        // 4. Web Coding Automated Scoring (deferred for LLMs / manual evaluation)
        else if (quest && quest.type === 'web') {
            if (!ans.isManuallyGraded && !ans.isObjectionResolved) {
                const isAiCompleted = Boolean(ans.aiEvaluation && (ans.aiEvaluation.isEvaluated === true || ans.aiEvaluation.status === 'completed'));
                if (isAiCompleted && ans.aiEvaluation.score !== undefined && ans.aiEvaluation.score !== null) {
                    ans.score = Number(ans.aiEvaluation.score) || 0;
                    ans.pendingEvaluation = false;
                } else if (ans.score !== undefined && ans.score !== null && Number(ans.score) > 0) {
                    ans.pendingEvaluation = false;
                } else {
                    ans.pendingEvaluation = true;
                    ans.score = 0;
                }
            } else {
                ans.pendingEvaluation = false;
            }
        }

        // Strict per-question boundary guard (0 <= ans.score <= qPoints)
        ans.score = Math.max(0, Math.min(Number(ans.score || 0), qPoints));

        // Accumulate by type
        if (quest?.type === 'coding' || (!quest && ans.type === 'coding')) {
            codingPoints += ans.score;
        } else if (quest?.type === 'web' || (!quest && ans.type === 'web')) {
            webPoints += ans.score;
        } else {
            mcqPoints += ans.score;
        }
    });

    const rawTotal = mcqPoints + codingPoints + webPoints;
    const finalTotal = Number(Math.min(rawTotal, testMaxMarks).toFixed(2));
    const roundedMcq = Number(mcqPoints.toFixed(2));

    submission.score = finalTotal;
    submission.totalScore = finalTotal;

    submission.evaluation = submission.evaluation || {};
    submission.evaluation.mcqScore = roundedMcq;
    submission.evaluation.codingScore = Number((codingPoints + webPoints).toFixed(2));
    submission.evaluation.webScore = Number(webPoints.toFixed(2));
    submission.evaluation.totalScore = finalTotal;
    submission.evaluation.score = finalTotal;
    submission.evaluation.maxScore = testMaxMarks;
    submission.evaluation.percentage = testMaxMarks > 0 ? Math.round((finalTotal / testMaxMarks) * 100) : 0;

    return submission;
}

function recalculateMCQScore(submission, test) {
    return calculateSubmissionScore(submission, test);
}

function calculateCodingScoreFast(submission, test) {
    if (!test || !submission) return;
    const testMaxMarks = Number(test.marks || 100);
    if (submission.verificationStatus === 'annulled' || submission.eirfStatus === 'rejected') {
        submission.score = 0;
        submission.totalScore = 0;
        submission.evaluation = submission.evaluation || {};
        submission.evaluation.mcqScore = 0;
        submission.evaluation.codingScore = 0;
        submission.evaluation.webScore = 0;
        submission.evaluation.totalScore = 0;
        submission.evaluation.score = 0;
        submission.evaluation.maxScore = testMaxMarks;
        submission.evaluation.percentage = 0;
        return;
    }

    submission.answers = submission.answers || [];
    let totalCodingPoints = 0;
    let totalWebPoints = 0;

    const questionMap = new Map();
    (test.questions || []).forEach((q, idx) => {
        if (q.id) questionMap.set(String(q.id), q);
        if (q._id) questionMap.set(String(q._id), q);
        if (!q.id && !q._id) questionMap.set(String(idx), q);
    });

    submission.answers.forEach((ans, index) => {
        let quest = null;
        if (ans.questionId && String(ans.questionId) !== 'undefined') {
            quest = questionMap.get(String(ans.questionId));
        }
        if (!quest && test.questions && test.questions[index]) {
            quest = test.questions[index];
        }

        const qPoints = Number(quest?.points ?? ans.maxPoints ?? 0);
        if (qPoints > 0) ans.maxPoints = qPoints;

        if (quest && quest.type === 'coding') {
            if (!ans.isManuallyGraded && !ans.isObjectionResolved) {
                if (ans.testCaseResults && ans.testCaseResults.length > 0) {
                    let questionPoints = 0;
                    ans.testCaseResults.forEach(tc => {
                        const pts = Number(tc.scoredPoints !== undefined ? tc.scoredPoints : (tc.status === 'Accepted' || tc.status === 'passed' ? (tc.points || 0) : 0));
                        questionPoints += pts;
                    });
                    ans.score = questionPoints;
                } else if (ans.score === undefined || ans.score === null) {
                    ans.score = 0;
                }
            }
            if (qPoints > 0) ans.score = Math.max(0, Math.min(Number(ans.score || 0), qPoints));
            totalCodingPoints += Number(ans.score || 0);
        } else if (quest && quest.type === 'web') {
            if (!ans.isManuallyGraded && !ans.isObjectionResolved) {
                const isAiCompleted = Boolean(ans.aiEvaluation && (ans.aiEvaluation.isEvaluated === true || ans.aiEvaluation.status === 'completed'));
                if (isAiCompleted && ans.aiEvaluation.score !== undefined && ans.aiEvaluation.score !== null) {
                    ans.score = Number(ans.aiEvaluation.score) || 0;
                    ans.pendingEvaluation = false;
                } else if (ans.score !== undefined && ans.score !== null && Number(ans.score) > 0) {
                    ans.pendingEvaluation = false;
                } else {
                    ans.pendingEvaluation = true;
                    ans.score = 0;
                }
            } else {
                ans.pendingEvaluation = false;
            }
            if (qPoints > 0) ans.score = Math.max(0, Math.min(Number(ans.score || 0), qPoints));
            totalWebPoints += Number(ans.score || 0);
        }
    });

    const mcqScore = Number(submission.evaluation?.mcqScore || 0);
    const rawTotal = mcqScore + totalCodingPoints + totalWebPoints;
    const finalTotal = Number(Math.min(rawTotal, testMaxMarks).toFixed(2));

    submission.score = finalTotal;
    submission.totalScore = finalTotal;

    submission.evaluation = submission.evaluation || {};
    submission.evaluation.codingScore = Number((totalCodingPoints + totalWebPoints).toFixed(2));
    submission.evaluation.webScore = Number(totalWebPoints.toFixed(2));
    submission.evaluation.totalScore = finalTotal;
    submission.evaluation.score = finalTotal;
    submission.evaluation.maxScore = testMaxMarks;
    submission.evaluation.percentage = testMaxMarks > 0 ? Math.round((finalTotal / testMaxMarks) * 100) : 0;
    submission.evaluation.evaluatedAt = new Date();
}

async function recalculateCodingScore(submission, test) {
    if (!test || !submission) return;
    submission.answers = submission.answers || [];
    const codingTasks = [];

    for (let i = 0; i < submission.answers.length; i++) {
        const ans = submission.answers[i];
        const quest = (test.questions || []).find((q, idx) => String(q.id || q._id || idx) === String(ans.questionId)) || test.questions?.[i];
        if (quest && quest.type === 'coding') {
            ans.testCaseResults = [];
            if (!ans.submittedCode || ans.submittedCode.trim() === '') {
                ans.score = 0;
                if (quest.testCases) {
                    quest.testCases.forEach(tc => {
                        ans.testCaseResults.push({
                            status: 'No Submission',
                            points: Number(tc.points || 0),
                            scoredPoints: 0,
                            actualOutput: '',
                            expectedOutput: tc.output || '',
                            input: tc.input || ''
                        });
                    });
                }
                continue;
            }

            codingTasks.push((async () => {
                try {
                    const runRes = await executeCode(
                        ans.submittedCode, 
                        quest.testCases || [], 
                        quest.timeLimitMs || 2000, 
                        quest.memoryLimitMb || 128
                    );
                    let codingPoints = 0;
                    if (runRes && runRes.success && runRes.results) {
                        runRes.results.forEach((res, resIdx) => {
                            const tc = quest.testCases[resIdx];
                            const tcStatus = res.status || 'Failed';
                            const isAccepted = tcStatus === 'Accepted';
                            const pts = tc ? Number(tc.points || 0) : 0;
                            const scored = isAccepted ? pts : 0;
                            if (isAccepted) {
                                codingPoints += pts;
                            }
                            ans.testCaseResults.push({
                                status: tcStatus,
                                points: pts,
                                scoredPoints: scored,
                                actualOutput: res.actualOutput !== undefined ? res.actualOutput : (res.stdout || ''),
                                expectedOutput: tc ? (tc.output || '') : '',
                                input: tc ? (tc.input || '') : ''
                            });
                        });
                    } else if (runRes && runRes.status === 'Compilation Error') {
                        if (quest.testCases) {
                            quest.testCases.forEach(tc => {
                                ans.testCaseResults.push({
                                    status: 'Compilation Error',
                                    points: Number(tc.points || 0),
                                    scoredPoints: 0,
                                    actualOutput: runRes ? (runRes.compileError || runRes.error || 'Compilation Error') : 'Compilation Error',
                                    expectedOutput: tc.output || '',
                                    input: tc.input || ''
                                });
                            });
                        }
                    } else {
                        if (quest.testCases) {
                            quest.testCases.forEach(tc => {
                                ans.testCaseResults.push({
                                    status: 'Runtime Error',
                                    points: Number(tc.points || 0),
                                    scoredPoints: 0,
                                    actualOutput: 'Runtime Error',
                                    expectedOutput: tc.output || '',
                                    input: tc.input || ''
                                });
                            });
                        }
                    }
                    ans.score = codingPoints;
                } catch (err) {
                    console.error("Autograding failed for question", quest.id, err);
                    ans.score = 0;
                    if (quest.testCases) {
                        quest.testCases.forEach(tc => {
                            ans.testCaseResults.push({
                                status: 'Autograding Error',
                                points: Number(tc.points || 0),
                                scoredPoints: 0,
                                actualOutput: err?.message || 'Autograding Error',
                                expectedOutput: tc.output || '',
                                input: tc.input || ''
                            });
                        });
                    }
                }
            })());
        } else if (quest && quest.type === 'web') {
            if (ans.score === undefined) ans.score = 0;
        }
    }

    if (codingTasks.length > 0) {
        await Promise.all(codingTasks);
    }

    let totalCodingScore = 0;
    submission.answers.forEach((ans, idx) => {
        const quest = (test.questions || []).find((q, qIdx) => String(q.id || q._id || qIdx) === String(ans.questionId)) || test.questions?.[idx];
        if (quest && quest.type === 'coding') {
            totalCodingScore += Number(ans.score || 0);
        }
    });

    submission.evaluation = submission.evaluation || {};
    submission.evaluation.codingScore = totalCodingScore;
}

function getSubmissionScore(sub) {
    if (!sub) return 0;
    if (sub.score !== undefined && sub.score !== null && !isNaN(sub.score)) return Number(sub.score);
    if (sub.totalScore !== undefined && sub.totalScore !== null && !isNaN(sub.totalScore)) return Number(sub.totalScore);
    if (sub.evaluation) {
        if (sub.evaluation.score !== undefined && sub.evaluation.score !== null && !isNaN(sub.evaluation.score)) return Number(sub.evaluation.score);
        if (sub.evaluation.totalScore !== undefined && sub.evaluation.totalScore !== null && !isNaN(sub.evaluation.totalScore)) return Number(sub.evaluation.totalScore);
        const mcq = Number(sub.evaluation.mcqScore || 0);
        const coding = Number(sub.evaluation.codingScore || 0);
        const web = Number(sub.evaluation.webScore || 0);
        if (mcq > 0 || coding > 0 || web > 0) return mcq + coding + web;
    }
    if (Array.isArray(sub.answers) && sub.answers.length > 0) {
        let sum = 0;
        sub.answers.forEach(a => { sum += Number(a.score || 0); });
        return sum;
    }
    return 0;
}

function buildSubmissionMap(submissions) {
    const map = new Map();
    (submissions || []).forEach(sub => {
        if (sub.candidateId) map.set(String(sub.candidateId), sub);
        if (sub.studentId) map.set(String(sub.studentId), sub);
        if (sub.candidateName) map.set(String(sub.candidateName).toLowerCase().trim(), sub);
    });
    return map;
}

function findSubmissionForStudent(cand, existingSm, subMap) {
    if (!subMap) return null;
    const sId = String(cand?.studentId || cand?.registrationData?.studentId || cand?.rollNo || cand?._id || existingSm?.studentId || '');
    const candId = String(cand?._id || cand?.id || '');
    const candName = String(cand?.name || cand?.registrationData?.preferredName || cand?.registrationData?.fullName || existingSm?.studentName || '').toLowerCase().trim();

    return subMap.get(sId) || subMap.get(candId) || subMap.get(candName) || null;
}

function findCounterfoilForStudent(cand, existingSm, counterfoils, examType, semesterCode = null) {
    if (!Array.isArray(counterfoils) || counterfoils.length === 0) return null;

    const sId = String(cand?.studentId || cand?.registrationData?.studentId || cand?.rollNo || cand?._id || existingSm?.studentId || '').toUpperCase().trim();
    const candId = String(cand?._id || cand?.id || '').toUpperCase().trim();
    const candName = String(cand?.name || cand?.registrationData?.preferredName || cand?.registrationData?.fullName || existingSm?.studentName || '').toLowerCase().trim();
    const targetSem = semesterCode ? String(semesterCode).toUpperCase().trim() : null;

    return counterfoils.find(c => {
        const isExamMatch = c.examType === examType || 
            (examType === 'midsem' && c.examinationName?.toLowerCase().includes('mid')) ||
            (examType === 'endsem' && c.examinationName?.toLowerCase().includes('end'));
        if (!isExamMatch) return false;

        if (targetSem) {
            const cfSem = String(c.semesterCode || 'SEM-1').toUpperCase().trim();
            if (cfSem !== targetSem) return false;
        }

        const cfStudentId = String(c.studentId || '').toUpperCase().trim();
        const cfCandId = String(c.candidateId || '').toUpperCase().trim();
        const cfName = String(c.studentName || '').toLowerCase().trim();

        return (
            (cfStudentId && (cfStudentId === sId || cfStudentId === candId)) ||
            (cfCandId && candId && cfCandId === candId) ||
            (cfName && candName && cfName === candName)
        );
    }) || null;
}

function truncateToTwoDigits(val) {
    if (val === undefined || val === null || isNaN(val)) return 0;
    return Math.trunc(Number(val) * 100 + 1e-9) / 100;
}

function roundUpToTwoDecimals(val) {
    if (val === undefined || val === null || isNaN(val)) return 0;
    const clamped = Math.max(0, Math.min(100, Number(val)));
    return Math.ceil(clamped * 100 - 1e-9) / 100;
}

function applyBoundaryRounding(rawTotal) {
    const rounded = roundUpToTwoDecimals(rawTotal);
    for (const boundary of [60, 70, 80, 90, 100]) {
        if (rounded >= boundary - 0.5 && rounded < boundary) {
            return boundary;
        }
    }
    return rounded;
}

function getGradeFromScore(finalScore, passingScore = 60) {
    const score = Number(finalScore || 0);
    if (score < passingScore) {
        return { grade: 'FF', gradePoint: 0, status: 'FAIL' };
    }
    const gp = Math.min(10, Math.max(6, Math.ceil(score / 10)));
    const gradeMap = { 10: 'AA', 9: 'AB', 8: 'BB', 7: 'CC', 6: 'DD' };
    return { grade: gradeMap[gp] || 'DD', gradePoint: gp, status: 'PASS' };
}

function calculateSemesterAndCumulativeGpa(courses = [], priorSemesters = []) {
    const normalizeCourse = (c) => {
        const credits = Math.max(0, Number(c?.credits ?? (c?.courseType === 'lab' || c?.type === 'lab' ? 2 : 4)));
        const gp = Math.max(0, Number(c?.gradePoint ?? 0));
        const isPass = c?.status === 'PASS' && c?.grade !== 'FF' && gp > 0;
        return { credits, gp, isPass };
    };

    let semRegCredits = 0;
    let semEarnedCredits = 0;
    let semWeightedPoints = 0;
    let coursesPassed = 0;

    (courses || []).forEach(c => {
        const { credits, gp, isPass } = normalizeCourse(c);
        semRegCredits += credits;
        semWeightedPoints += credits * gp;
        if (isPass) {
            semEarnedCredits += credits;
            coursesPassed++;
        }
    });

    const sgpa = semRegCredits > 0 ? Number((semWeightedPoints / semRegCredits).toFixed(2)) : 0;

    let cumRegCredits = semRegCredits;
    let cumEarnedCredits = semEarnedCredits;
    let cumWeightedPoints = semWeightedPoints;

    (priorSemesters || []).forEach(sem => {
        (sem?.courses || []).forEach(c => {
            const { credits, gp, isPass } = normalizeCourse(c);
            cumRegCredits += credits;
            cumWeightedPoints += credits * gp;
            if (isPass) cumEarnedCredits += credits;
        });
    });

    const cgpa = cumRegCredits > 0 ? Number((cumWeightedPoints / cumRegCredits).toFixed(2)) : 0;
    const totalCourses = Array.isArray(courses) ? courses.length : 0;
    const overallStatus = totalCourses > 0 && coursesPassed === totalCourses ? 'PASS' : 'FAIL';

    return {
        creditsRegistered: Number(semRegCredits.toFixed(2)),
        creditsEarned: Number(semEarnedCredits.toFixed(2)),
        sgpa,
        cgpa,
        cumulativeCreditsRegistered: Number(cumRegCredits.toFixed(2)),
        cumulativeCreditsEarned: Number(cumEarnedCredits.toFixed(2)),
        coursesPassed,
        totalCourses,
        overallStatus
    };
}

function calculateMarksLedgerEntry(m, typeOrCourseDef) {
    const courseDef = (typeOrCourseDef && typeof typeOrCourseDef === 'object') ? typeOrCourseDef : { type: typeOrCourseDef };
    const resolvedType = (courseDef.courseType || courseDef.type || 'theory').toLowerCase();
    const isTheory = resolvedType === 'theory';

    const taMaxWeight = Number(courseDef.taMaxWeight ?? (isTheory ? 20 : 40));
    const mstMaxWeight = Number(courseDef.mstMaxWeight ?? (isTheory ? 30 : 20));
    const eseMaxWeight = Number(courseDef.eseMaxWeight ?? (isTheory ? 50 : 40));
    const passingScore = Number(courseDef.passingScore ?? 60);
    const componentMinPercent = Number(courseDef.componentMinPercent ?? 40);
    const credits = Number(m.credits ?? courseDef.credits ?? (isTheory ? 4 : 2));

    let totalTa = 0;
    let scaledAssignment = 0;
    let scaledClassTest = 0;
    let scaledQuiz = 0;
    let scaledProject = 0;

    let scaledPracticals = 0;
    let scaledKata = 0;
    let scaledLabQuiz = 0;
    let scaledLabProject = 0;

    if (isTheory) {
        // 1. Assignments: 5 * 100 = 500m -> scaled to 5m
        const a1 = Math.min(100, Math.max(0, Number(m.theoryAssignments?.a1 ?? m.a1 ?? 0)));
        const a2 = Math.min(100, Math.max(0, Number(m.theoryAssignments?.a2 ?? m.a2 ?? 0)));
        const a3 = Math.min(100, Math.max(0, Number(m.theoryAssignments?.a3 ?? m.a3 ?? 0)));
        const a4 = Math.min(100, Math.max(0, Number(m.theoryAssignments?.a4 ?? m.a4 ?? 0)));
        const a5 = Math.min(100, Math.max(0, Number(m.theoryAssignments?.a5 ?? m.a5 ?? 0)));
        const sumA = a1 + a2 + a3 + a4 + a5;

        if (m.theoryAssignments || sumA > 0) {
            scaledAssignment = truncateToTwoDigits(Math.min(5, Math.max(0, (sumA / 500) * 5)));
        } else {
            scaledAssignment = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taAssignment || 0))));
        }

        // 2. Class Tests: 5 * 20 = 100m -> scaled to 5m
        const ct1 = Math.min(20, Math.max(0, Number(m.theoryClassTests?.ct1 ?? m.ct1 ?? 0)));
        const ct2 = Math.min(20, Math.max(0, Number(m.theoryClassTests?.ct2 ?? m.ct2 ?? 0)));
        const ct3 = Math.min(20, Math.max(0, Number(m.theoryClassTests?.ct3 ?? m.ct3 ?? 0)));
        const ct4 = Math.min(20, Math.max(0, Number(m.theoryClassTests?.ct4 ?? m.ct4 ?? 0)));
        const ct5 = Math.min(20, Math.max(0, Number(m.theoryClassTests?.ct5 ?? m.ct5 ?? 0)));
        const sumCT = ct1 + ct2 + ct3 + ct4 + ct5;

        if (m.theoryClassTests || sumCT > 0) {
            scaledClassTest = truncateToTwoDigits(Math.min(5, Math.max(0, (sumCT / 100) * 5)));
        } else {
            scaledClassTest = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taClassTest || 0))));
        }

        // 3. Quizzes: MST Q1(20) + MST Q2(40) + MST Q3(40) + ESE Q1(30) + ESE Q2(60) + ESE Q3(60) = 250m -> scaled to 5m
        const mq1 = Math.min(20, Math.max(0, Number(m.theoryQuizzes?.mstQuiz1 ?? m.mstQuiz1 ?? 0)));
        const mq2 = Math.min(40, Math.max(0, Number(m.theoryQuizzes?.mstQuiz2 ?? m.mstQuiz2 ?? 0)));
        const mq3 = Math.min(40, Math.max(0, Number(m.theoryQuizzes?.mstQuiz3 ?? m.mstQuiz3 ?? 0)));
        const eq1 = Math.min(30, Math.max(0, Number(m.theoryQuizzes?.eseQuiz1 ?? m.eseQuiz1 ?? 0)));
        const eq2 = Math.min(60, Math.max(0, Number(m.theoryQuizzes?.eseQuiz2 ?? m.eseQuiz2 ?? 0)));
        const eq3 = Math.min(60, Math.max(0, Number(m.theoryQuizzes?.eseQuiz3 ?? m.eseQuiz3 ?? 0)));
        const sumQ = mq1 + mq2 + mq3 + eq1 + eq2 + eq3;

        if (m.theoryQuizzes || sumQ > 0) {
            scaledQuiz = truncateToTwoDigits(Math.min(5, Math.max(0, (sumQ / 250) * 5)));
        } else {
            scaledQuiz = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taQuiz || 0))));
        }

        // 4. Project: 250m -> scaled to 5m
        const rawProj = Math.min(250, Math.max(0, Number(m.theoryProject ?? m.project ?? 0)));
        if (m.theoryProject !== undefined || rawProj > 0) {
            scaledProject = truncateToTwoDigits(Math.min(5, Math.max(0, (rawProj / 250) * 5)));
        } else {
            scaledProject = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taIdeation || m.taProject || 0))));
        }

        totalTa = truncateToTwoDigits(Math.min(20, Math.max(0, scaledAssignment + scaledClassTest + scaledQuiz + scaledProject)));
    } else {
        // Lab Course
        // 1. Practicals: 10 * 10 = 100m -> scaled to 20m
        let sumP = 0;
        const pObj = m.labPracticals || {};
        for (let i = 1; i <= 10; i++) {
            const pVal = Math.min(10, Math.max(0, Number(pObj[`p${i}`] ?? m[`p${i}`] ?? 0)));
            sumP += pVal;
        }

        if (m.labPracticals || sumP > 0) {
            scaledPracticals = truncateToTwoDigits(Math.min(20, Math.max(0, (sumP / 100) * 20)));
        } else {
            scaledPracticals = truncateToTwoDigits(Math.min(20, Math.max(0, Number(m.taPracticalEval || 0))));
        }

        // 2. Kata Contests: Best 5 out of first 8 Contests -> 5m (1 mark per contest max)
        if (Array.isArray(m.labKataContests) && m.labKataContests.length > 0) {
            const firstEight = m.labKataContests.slice(0, 8);
            const contestScores = firstEight.map(kc => {
                const cMark = kc.scaledMark !== undefined && kc.scaledMark !== null
                    ? Number(kc.scaledMark)
                    : (kc.normalizedScore !== undefined ? (Number(kc.normalizedScore) / 5) : 0);
                return truncateToTwoDigits(Math.min(1.0, Math.max(0, cMark)));
            });
            // Sort descending to evaluate best 5 out of the first 8 contests
            contestScores.sort((a, b) => b - a);
            const top5Sum = contestScores.slice(0, 5).reduce((acc, val) => acc + val, 0);
            scaledKata = truncateToTwoDigits(Math.min(5, Math.max(0, top5Sum)));
        } else if (m.taKata !== undefined) {
            scaledKata = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taKata || 0))));
        } else {
            scaledKata = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taPracticalEval ? (m.taPracticalEval > 20 ? (m.taPracticalEval - 20) : 0) : 0))));
        }

        // 3. Lab Quizzes: Online Lab Quiz (40m) + Written Lab Quiz 02 (60m) = 100m -> scaled to 5m
        const lq1 = Math.min(40, Math.max(0, Number(m.labQuizzes?.quiz1 ?? m.labQuiz1 ?? 0)));
        const lq2 = Math.min(60, Math.max(0, Number(m.labQuizzes?.quiz2 ?? m.labQuiz2 ?? 0)));
        const sumLQ = lq1 + lq2;

        if (m.labQuizzes || sumLQ > 0) {
            scaledLabQuiz = truncateToTwoDigits(Math.min(5, Math.max(0, (sumLQ / 100) * 5)));
        } else {
            scaledLabQuiz = truncateToTwoDigits(Math.min(5, Math.max(0, Number(m.taLabQuiz || 0))));
        }

        // 4. Lab Project: 250m -> scaled to 10m
        const rawLabProj = Math.min(250, Math.max(0, Number(m.labProject ?? m.project ?? 0)));
        if (m.labProject !== undefined || rawLabProj > 0) {
            scaledLabProject = truncateToTwoDigits(Math.min(10, Math.max(0, (rawLabProj / 250) * 10)));
        } else {
            scaledLabProject = truncateToTwoDigits(Math.min(10, Math.max(0, Number(m.taProject || 0))));
        }

        totalTa = truncateToTwoDigits(Math.min(40, Math.max(0, scaledPracticals + scaledKata + scaledLabQuiz + scaledLabProject)));
    }

    // 2. Mid Semester Test (MST) Computation
    let scaledMst = 0;
    const wMst = m.mstWrittenStatus === 'rejected' ? 0 : Math.min(40, Math.max(0, Number(m.mstWritten || 0)));
    if (isTheory) {
        // Theory: MST 40m graded to mstMaxWeight (default 30m)
        scaledMst = truncateToTwoDigits((wMst / 40) * mstMaxWeight);
    } else {
        // Lab: MST Online (40) + MST Written (40) + MST Viva (20) = 100m graded to mstMaxWeight (default 20m)
        const oMst = Math.min(40, Math.max(0, Number(m.mstOnline || 0)));
        const vMst = Math.min(20, Math.max(0, Number(m.mstViva || 0)));
        const rawMst = wMst + oMst + vMst;
        scaledMst = truncateToTwoDigits((rawMst / 100) * mstMaxWeight);
    }

    // 3. End Semester Exam (ESE) Computation
    let scaledEse = 0;
    const wEse = m.eseWrittenStatus === 'rejected' ? 0 : Math.min(100, Math.max(0, Number(m.eseWritten || 0)));
    if (isTheory) {
        // Theory: ESE 100m graded down to eseMaxWeight (default 50m)
        scaledEse = truncateToTwoDigits((wEse / 100) * eseMaxWeight);
    } else {
        // Lab: ESE Online (100) + ESE Written (100) + Practical Exam (50m: Experiment 25m + Viva 25m) = 250m graded to eseMaxWeight (default 40m)
        const oEse = Math.min(100, Math.max(0, Number(m.eseOnline || 0)));
        const expEse = Math.min(25, Math.max(0, Number(m.eseExperiment || 0)));
        const vEse = Math.min(25, Math.max(0, Number(m.eseViva || 0)));
        const rawEse = wEse + oEse + expEse + vEse;
        scaledEse = truncateToTwoDigits(Math.min(eseMaxWeight, Math.max(0, (rawEse / 250) * eseMaxWeight)));
    }

    // 4. Final Consolidated Score (Rounded up to 2 decimals + all-boundary grace rounding) & Letter Grade Computation
    const cappedTa = truncateToTwoDigits(Math.min(taMaxWeight, totalTa));
    const rawFinalScore = roundUpToTwoDecimals(cappedTa + scaledMst + scaledEse);
    const finalScore = applyBoundaryRounding(rawFinalScore);

    let { grade, gradePoint, status } = getGradeFromScore(finalScore, passingScore);

    // 5. 40% Minimum Check Across TA, MST & ESE Components (Admin review required if >= 60 overall but component < 40%)
    const minRatio = componentMinPercent / 100;
    const minTaReq = truncateToTwoDigits(taMaxWeight * minRatio);
    const minMstReq = truncateToTwoDigits(mstMaxWeight * minRatio);
    const minEseReq = truncateToTwoDigits(eseMaxWeight * minRatio);

    const componentShortfalls = [];
    if (cappedTa < minTaReq) componentShortfalls.push(`TA (${cappedTa.toFixed(2)} / ${minTaReq.toFixed(2)} min)`);
    if (scaledMst < minMstReq) componentShortfalls.push(`MST (${scaledMst.toFixed(2)} / ${minMstReq.toFixed(2)} min)`);
    if (scaledEse < minEseReq) componentShortfalls.push(`ESE (${scaledEse.toFixed(2)} / ${minEseReq.toFixed(2)} min)`);

    const componentMinPassed = componentShortfalls.length === 0;
    let componentReviewStatus = 'not_required';

    if (finalScore >= passingScore && !componentMinPassed) {
        if (m.componentReviewStatus === 'condoned_pass') {
            componentReviewStatus = 'condoned_pass';
        } else if (m.componentReviewStatus === 'failed_enforced') {
            componentReviewStatus = 'failed_enforced';
            grade = 'FF';
            gradePoint = 0;
            status = 'FAIL';
        } else {
            componentReviewStatus = 'pending_review';
        }
    }

    // 6. Internal Failure Classification for Subsystems 2 & 3 (Concealed from Candidate Result UI)
    let failResolutionType = 'NONE';
    let reevaluationEligible = false;
    if (status === 'FAIL') {
        if (!isTheory) {
            failResolutionType = 'REPEAT_COURSE';
            reevaluationEligible = false;
        } else {
            const repeatEseBenchmark = truncateToTwoDigits(0.70 * eseMaxWeight); // 35 out of 50 for default theory ESE
            const projectedWith70Ese = roundUpToTwoDecimals(cappedTa + scaledMst + repeatEseBenchmark);
            if (projectedWith70Ese >= passingScore) {
                failResolutionType = 'ELIGIBLE_REPEAT_ESE';
                reevaluationEligible = true;
            } else {
                failResolutionType = 'REPEAT_COURSE';
                reevaluationEligible = false;
            }
        }
    }

    return {
        ...m,
        credits,
        // Preserve legacy and computed fields with rounded/truncated values up to 2 decimal places
        taAssignment: truncateToTwoDigits(scaledAssignment),
        taClassTest: truncateToTwoDigits(scaledClassTest),
        taQuiz: truncateToTwoDigits(scaledQuiz),
        taIdeation: truncateToTwoDigits(scaledProject),

        taPracticalEval: truncateToTwoDigits(scaledPracticals),
        taKata: truncateToTwoDigits(scaledKata),
        taLabQuiz: truncateToTwoDigits(scaledLabQuiz),
        taProject: truncateToTwoDigits(isTheory ? scaledProject : scaledLabProject),

        totalTa: cappedTa,
        scaledMst: truncateToTwoDigits(scaledMst),
        scaledEse: truncateToTwoDigits(scaledEse),
        rawFinalScore,
        finalScore,
        grade,
        gradePoint,
        status,
        componentMinPassed,
        componentShortfalls,
        componentReviewStatus,
        failResolutionType,
        reevaluationEligible
    };
}

/**
 * Evaluates a Re-ESE attempt with frozen internal TA + MST marks and a newly scored ESE (/100).
 * Uses regular grading scale (ceil(score / 10)), all-boundary .50 grace rounding,
 * and checks 40% minimum criterion on the new ESE component (flagging pending_review if overall >= 60 but new ESE < 40%).
 */
function calculateReEseCourseOutcome(frozenTa = 0, frozenMst = 0, newEseRaw = 0, courseDef = {}, opts = {}) {
    const taMaxWeight = Number(courseDef.taMaxWeight ?? 20);
    const mstMaxWeight = Number(courseDef.mstMaxWeight ?? 30);
    const eseMaxWeight = Number(courseDef.eseMaxWeight ?? 50);
    const passingScore = Number(courseDef.passingScore ?? 60);
    const componentMinPercent = Number(courseDef.componentMinPercent ?? 40);

    const taVal = truncateToTwoDigits(Math.min(taMaxWeight, Math.max(0, Number(frozenTa || 0))));
    const mstVal = truncateToTwoDigits(Math.min(mstMaxWeight, Math.max(0, Number(frozenMst || 0))));
    const eseRaw = Math.min(100, Math.max(0, Number(newEseRaw || 0)));
    const newScaledEse = truncateToTwoDigits((eseRaw / 100) * eseMaxWeight);

    const rawFinalScore = roundUpToTwoDecimals(taVal + mstVal + newScaledEse);
    const finalScore = applyBoundaryRounding(rawFinalScore);
    let { grade, gradePoint, status } = getGradeFromScore(finalScore, passingScore);

    // 40% minimum criterion on new Re-ESE component
    const minRatio = componentMinPercent / 100;
    const minEseReq = truncateToTwoDigits(eseMaxWeight * minRatio);
    const componentShortfalls = [];
    if (newScaledEse < minEseReq) {
        componentShortfalls.push(`Re-ESE (${newScaledEse.toFixed(2)} / ${minEseReq.toFixed(2)} min)`);
    }
    const componentMinPassed = componentShortfalls.length === 0;
    let componentReviewStatus = 'not_required';

    if (finalScore >= passingScore && !componentMinPassed) {
        if (opts.componentReviewStatus === 'condoned_pass') {
            componentReviewStatus = 'condoned_pass';
        } else if (opts.componentReviewStatus === 'failed_enforced') {
            componentReviewStatus = 'failed_enforced';
            grade = 'FF';
            gradePoint = 0;
            status = 'FAIL';
        } else {
            componentReviewStatus = 'pending_review';
        }
    }

    // Calculate minimum raw ESE (/100) needed to reach passing threshold (accounting for 59.50 boundary grace)
    const graceThreshold = passingScore - 0.50;
    const scaledNeededForTotal = Math.max(0, graceThreshold - (taVal + mstVal));
    const minScaledNeeded = Math.max(scaledNeededForTotal, minEseReq);
    const minRawEseNeeded = eseMaxWeight > 0 ? roundUpToTwoDecimals((minScaledNeeded / eseMaxWeight) * 100) : 100;

    return {
        frozenTa: taVal,
        frozenMst: mstVal,
        newEseRaw: roundUpToTwoDecimals(eseRaw),
        newScaledEse,
        rawFinalScore,
        finalScore,
        grade,
        gradePoint,
        status,
        componentMinPassed,
        componentShortfalls,
        componentReviewStatus,
        failResolutionType: status === 'FAIL' ? 'REPEAT_COURSE' : 'NONE',
        minRawEseNeeded: Math.min(100, minRawEseNeeded)
    };
}

module.exports = {
    calculateMccQuestionScore,
    calculateSubmissionScore,
    recalculateMCQScore,
    calculateCodingScoreFast,
    recalculateCodingScore,
    getSubmissionScore,
    buildSubmissionMap,
    findSubmissionForStudent,
    findCounterfoilForStudent,
    roundUpToTwoDecimals,
    applyBoundaryRounding,
    getGradeFromScore,
    calculateSemesterAndCumulativeGpa,
    calculateMarksLedgerEntry,
    calculateReEseCourseOutcome
};
