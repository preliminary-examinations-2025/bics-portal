/**
 * Verification Suite for Binary vs. Partial Credit MCC Scoring System
 * Tests:
 * 1. Backend calculateMccQuestionScore & calculateSubmissionScore (binary default, partial credit rules, decimals, guards)
 * 2. Frontend shared helper parity (frontend & frontend_ot mccScoring.js)
 * 3. Admin & Candidate API routes (JSON mode isolated via in-memory snapshot restore): toggle-partial-credit, reevaluate-all, sanitization
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const ROOT_DIR = path.resolve(__dirname, '..', '..');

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
    console.log('🧪 RUNNING BINARY VS PARTIAL CREDIT MCC SCORING TEST SUITE');
    console.log('==================================================================');

    const {
        calculateMccQuestionScore,
        calculateSubmissionScore,
        calculateCodingScoreFast
    } = require('../utils/scoreCalculator');

    // Load both frontend helpers to verify 100% parity
    const adminHelperMod = await import(pathToFileURL(path.join(ROOT_DIR, 'frontend', 'src', 'utils', 'mccScoring.js')).href);
    const otHelperMod = await import(pathToFileURL(path.join(ROOT_DIR, 'frontend_ot', 'src', 'utils', 'mccScoring.js')).href);

    const assertAllModesMatch = (maxPts, correctIdx, selectedIdx, partialEnabled, expectedScore, label) => {
        const b = calculateMccQuestionScore(maxPts, correctIdx, selectedIdx, partialEnabled);
        const f1 = adminHelperMod.calculateMccQuestionScore(maxPts, correctIdx, selectedIdx, partialEnabled);
        const f2 = otHelperMod.calculateMccQuestionScore(maxPts, correctIdx, selectedIdx, partialEnabled);
        assert.strictEqual(b.score, expectedScore, `[Backend] ${label}: expected ${expectedScore}, got ${b.score}`);
        assert.strictEqual(f1.score, expectedScore, `[Admin FE] ${label}: expected ${expectedScore}, got ${f1.score}`);
        assert.strictEqual(f2.score, expectedScore, `[OT FE] ${label}: expected ${expectedScore}, got ${f2.score}`);
    };

    // ------------------------------------------------------------------
    // PART 1: Pure MCC Math Matrix (Binary vs Partial Credit)
    // ------------------------------------------------------------------
    console.log('\n[PART 1] Verifying binary default & partial credit truth table across backend + both frontends...');

    // Binary mode checks
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 1, 2], false, 0, 'Binary K=4, 3/4 -> 0');
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 1, 2, 3], false, 4, 'Binary K=4, 4/4 -> 4');
    assertAllModesMatch(4, [0, 1, 2], [0, 1], false, 0, 'Binary K=3, 2/3 -> 0');
    assertAllModesMatch(4, [0, 1, 2], [0, 1, 2], false, 4, 'Binary K=3, 3/3 -> 4');
    assertAllModesMatch(2, [0, 2], [0], false, 0, 'Binary K=2, 1/2 -> 0');
    assertAllModesMatch(2, [0, 2], [0, 2], false, 2, 'Binary K=2, 2/2 -> 2');

    // Partial credit ON: K=4 (25% per correct, 100% all 4, 0 if wrong)
    assertAllModesMatch(4, [0, 1, 2, 3], [0], true, 1, 'Partial K=4 P=4, 1/4 -> 1 (25%)');
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 2], true, 2, 'Partial K=4 P=4, 2/4 -> 2 (50%)');
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 1, 3], true, 3, 'Partial K=4 P=4, 3/4 -> 3 (75%)');
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 1, 2, 3], true, 4, 'Partial K=4 P=4, 4/4 -> 4 (100%)');
    assertAllModesMatch(1, [0, 1, 2, 3], [1], true, 0.25, 'Partial K=4 P=1, 1/4 -> 0.25');
    assertAllModesMatch(1, [0, 1, 2, 3], [1, 3], true, 0.5, 'Partial K=4 P=1, 2/4 -> 0.5');
    assertAllModesMatch(1, [0, 1, 2, 3], [0, 1, 2], true, 0.75, 'Partial K=4 P=1, 3/4 -> 0.75');

    // Partial credit ON: K=3 (25% per correct pick, 100% all 3, 0 if any wrong)
    assertAllModesMatch(4, [0, 1, 2], [0], true, 1, 'Partial K=3 P=4, 1/3 -> 1 (25%)');
    assertAllModesMatch(4, [0, 1, 2], [0, 2], true, 2, 'Partial K=3 P=4, 2/3 -> 2 (50%)');
    assertAllModesMatch(4, [0, 1, 2], [0, 1, 2], true, 4, 'Partial K=3 P=4, 3/3 -> 4 (100%)');
    assertAllModesMatch(2, [0, 1, 2], [2], true, 0.5, 'Partial K=3 P=2, 1/3 -> 0.5');
    assertAllModesMatch(2, [0, 1, 2], [0, 2], true, 1, 'Partial K=3 P=2, 2/3 -> 1');
    assertAllModesMatch(2, [0, 1, 2], [0, 1, 2], true, 2, 'Partial K=3 P=2, 3/3 -> 2');
    assertAllModesMatch(1, [0, 1, 2], [1], true, 0.25, 'Partial K=3 P=1, 1/3 -> 0.25');
    assertAllModesMatch(1, [0, 1, 2], [0, 1], true, 0.5, 'Partial K=3 P=1, 2/3 -> 0.5');

    // Partial credit ON: K=2 (confirmed 25% for 1 correct, 100% for both, 0 if any wrong)
    assertAllModesMatch(4, [1, 3], [1], true, 1, 'Partial K=2 P=4, 1/2 -> 1 (25%)');
    assertAllModesMatch(4, [1, 3], [1, 3], true, 4, 'Partial K=2 P=4, 2/2 -> 4 (100%)');
    assertAllModesMatch(1, [1, 3], [3], true, 0.25, 'Partial K=2 P=1, 1/2 -> 0.25');

    // Partial credit ON: Any wrong option -> strictly 0
    assertAllModesMatch(4, [0, 1, 2], [0, 1, 2, 3], true, 0, 'Partial K=3 + 1 wrong -> 0');
    assertAllModesMatch(4, [0, 1, 2, 3], [0, 1, 4], true, 0, 'Partial K=4 + 1 wrong -> 0');
    assertAllModesMatch(4, [0, 2], [0, 1], true, 0, 'Partial K=2 + 1 wrong -> 0');
    assertAllModesMatch(4, [0, 1, 2], [], true, 0, 'Partial K=3, 0 selected -> 0');

    // Cap guard for K=5
    assertAllModesMatch(4, [0, 1, 2, 3, 4], [0, 1, 2, 3], true, 3, 'Partial K=5, 4/5 capped at 75% (3)');
    assertAllModesMatch(4, [0, 1, 2, 3, 4], [0, 1, 2, 3, 4], true, 4, 'Partial K=5, 5/5 -> 4 (100%)');
    console.log('  ✅ Truth table & decimal precision verified identically across backend & both frontends.');

    // ------------------------------------------------------------------
    // PART 2: calculateSubmissionScore & calculateCodingScoreFast integration
    // ------------------------------------------------------------------
    console.log('\n[PART 2] Verifying calculateSubmissionScore preserves legacy binary & overrides...');
    const legacyTest = {
        marks: 10,
        // Note: enablePartialCredit intentionally omitted (legacy exam)
        questions: [
            { id: 'q_mcc', type: 'mcc', isMultiChoice: true, points: 4, correctOptionIndices: [0, 1, 2] },
            { id: 'q_scc', type: 'scc', points: 2, correctOptionIndex: 1 },
            { id: 'q_coding', type: 'coding', points: 4 }
        ]
    };

    const legacySub = {
        answers: [
            { questionId: 'q_mcc', type: 'mcc', selectedOptionIndices: [0, 1] },
            { questionId: 'q_scc', type: 'scc', selectedOptionIndex: 1 },
            { questionId: 'q_coding', type: 'coding', testCaseResults: [{ status: 'Accepted', scoredPoints: 4, points: 4 }] }
        ]
    };
    calculateSubmissionScore(legacySub, legacyTest);
    assert.strictEqual(legacySub.answers[0].score, 0, 'Legacy exam with omitted enablePartialCredit MUST remain binary (0)');
    assert.strictEqual(legacySub.totalScore, 6, 'Legacy exam total: 0 + 2 + 4 = 6');

    const partialTest = {
        ...legacyTest,
        marks: 12,
        enablePartialCredit: true,
        questions: [
            { id: 'q_mcc_1', type: 'mcc', isMultiChoice: true, points: 1, correctOptionIndices: [0, 1, 2, 3] }, // 1/4 -> 0.25
            { id: 'q_mcc_2', type: 'mcc', isMultiChoice: true, points: 2, correctOptionIndices: [0, 1, 2] },    // 2/3 -> 1.0
            { id: 'q_mcc_manual', type: 'mcc', isMultiChoice: true, points: 3, correctOptionIndices: [0, 1] },
            { id: 'q_scc_single', type: 'scc', points: 2, correctOptionIndex: 1 },
            { id: 'q_bonus', type: 'mcc', isMultiChoice: true, grantBonusToAll: true, points: 4, correctOptionIndices: [0, 1] }
        ]
    };
    const partialSub = {
        answers: [
            { questionId: 'q_mcc_1', type: 'mcc', selectedOptionIndices: [2] },
            { questionId: 'q_mcc_2', type: 'mcc', selectedOptionIndices: [0, 2] },
            { questionId: 'q_mcc_manual', type: 'mcc', selectedOptionIndices: [0], isManuallyGraded: true, score: 2.5 },
            { questionId: 'q_scc_single', type: 'scc', selectedOptionIndex: 1 },
            { questionId: 'q_bonus', type: 'mcc', selectedOptionIndices: [] }
        ]
    };
    calculateSubmissionScore(partialSub, partialTest);
    assert.strictEqual(partialSub.answers[0].score, 0.25, '1/4 of 1 mark = 0.25');
    assert.strictEqual(partialSub.answers[1].score, 1, '2/3 of 2 marks = 1');
    assert.strictEqual(partialSub.answers[2].score, 2.5, 'Manual override score preserved');
    assert.strictEqual(partialSub.answers[3].score, 2, 'SCC unaffected by partial credit');
    assert.strictEqual(partialSub.answers[4].score, 4, 'Bonus question grants full points');
    assert.strictEqual(partialSub.evaluation.mcqScore, 9.75, 'Decimal sum 0.25 + 1 + 2.5 + 2 + 4 = 9.75');
    assert.strictEqual(partialSub.totalScore, 9.75);

    // Verify calculateCodingScoreFast preserves decimal mcqScore
    calculateCodingScoreFast(partialSub, partialTest);
    assert.strictEqual(partialSub.totalScore, 9.75);

    // Annulled submission always stays 0 even with partial credit ON
    const annulledSub = { ...partialSub, verificationStatus: 'annulled' };
    calculateSubmissionScore(annulledSub, partialTest);
    assert.strictEqual(annulledSub.totalScore, 0);
    console.log('  ✅ Legacy binary default, manual override, bonus, SCC, decimal sums & annulled guard verified.');

    // ------------------------------------------------------------------
    // PART 3: Backend routes (toggle-partial-credit, reevaluate-all, sanitization) in JSON fallback mode
    // ------------------------------------------------------------------
    console.log('\n[PART 3] Verifying adminTests & candidate tests routes end-to-end (JSON sandbox)...');
    const dbConfig = require('../config/db');
    const adminTestsRouter = require('../routes/adminTests');
    const testsRouter = require('../routes/tests');

    const origUseMongo = dbConfig.dbState.useMongo;
    const dbFileExisted = fs.existsSync(dbConfig.DB_FILE);
    const origDbFileContent = dbFileExisted ? fs.readFileSync(dbConfig.DB_FILE, 'utf8') : null;

    try {
        dbConfig.dbState.useMongo = false;

        const createHandler = getRouteHandler(adminTestsRouter, 'post', '/');
        const togglePartialHandler = getRouteHandler(adminTestsRouter, 'post', '/toggle-partial-credit/:id');
        const reevalAllHandler = getRouteHandler(adminTestsRouter, 'post', '/reevaluate-all/:testId');
        const getTestHandler = getRouteHandler(testsRouter, 'get', '/:id');

        // Create exam with omitted enablePartialCredit (defaults false)
        const resCreate = makeRes();
        await createHandler({
            body: {
                title: 'Partial Credit Toggle Lifecycle Exam',
                marks: 10,
                duration: 60,
                startDate: new Date().toISOString(),
                endDate: new Date(Date.now() + 3600000).toISOString(),
                isPublished: true,
                questions: [
                    {
                        id: 'q1',
                        type: 'mcc',
                        points: 4,
                        options: ['A', 'B', 'C', 'D'],
                        correctOptionIndices: [0, 1, 2]
                    },
                    {
                        id: 'q2',
                        type: 'scc',
                        points: 2,
                        options: ['X', 'Y'],
                        correctOptionIndex: 0
                    }
                ]
            }
        }, resCreate);
        assert.strictEqual(resCreate.statusCode, 200);
        const createdTest = resCreate.body.test;
        assert.strictEqual(createdTest.enablePartialCredit, false, 'New test with omitted flag defaults to binary (false)');

        // Seed submission into local JSON DB: picked 2 of 3 correct on MCC (0 under binary) + correct SCC (2)
        const testId = createdTest.id;
        const dbData = dbConfig.getJSONData();
        dbData.testSubmissions = dbData.testSubmissions || [];
        dbData.testSubmissions.push({
            id: 'sub_partial_test_1',
            _id: 'sub_partial_test_1',
            testId,
            status: 'submitted',
            answers: [
                { questionId: 'q1', type: 'mcc', selectedOptionIndices: [0, 2], score: 0 },
                { questionId: 'q2', type: 'scc', selectedOptionIndex: 0, score: 2 }
            ],
            score: 2,
            totalScore: 2,
            evaluation: { mcqScore: 2, totalScore: 2, score: 2 }
        });
        dbConfig.saveJSONData(dbData);

        // Toggle partial credit ON
        const resToggle = makeRes();
        await togglePartialHandler({ params: { id: testId }, body: { enabled: true } }, resToggle);
        assert.strictEqual(resToggle.statusCode, 200);
        assert.strictEqual(resToggle.body.enablePartialCredit, true);
        assert.strictEqual(resToggle.body.submissionsCount, 1);

        // Bulk re-evaluate all -> MCC becomes 2 (50% of 4), total becomes 4
        const resReeval = makeRes();
        await reevalAllHandler({ params: { testId } }, resReeval);
        assert.strictEqual(resReeval.statusCode, 200);
        assert.strictEqual(resReeval.body.count, 1);

        const refreshedDb = dbConfig.getJSONData();
        const updatedSub = refreshedDb.testSubmissions.find(s => s.id === 'sub_partial_test_1');
        assert.strictEqual(updatedSub.answers[0].score, 2, '2/3 correct of 4 pts = 2 under partial credit');
        assert.strictEqual(updatedSub.totalScore, 4, '2 + 2 = 4 after reevaluate-all');

        // Candidate GET /api/tests/:id exposes enablePartialCredit: true while stripping correctOptionIndices
        const resGetCand = makeRes();
        await getTestHandler({ params: { id: testId }, user: { role: 'candidate', id: 'c1' } }, resGetCand);
        assert.strictEqual(resGetCand.statusCode, 200);
        assert.strictEqual(resGetCand.body.enablePartialCredit, true);
        assert.strictEqual(resGetCand.body.questions[0].correctOptionIndices, undefined, 'Candidate test payload must NEVER expose correctOptionIndices');
        console.log('  ✅ Admin create, toggle-partial-credit, reevaluate-all & candidate GET sanitization verified.');
    } finally {
        dbConfig.dbState.useMongo = origUseMongo;
        if (dbFileExisted) {
            fs.writeFileSync(dbConfig.DB_FILE, origDbFileContent, 'utf8');
        } else if (fs.existsSync(dbConfig.DB_FILE)) {
            fs.unlinkSync(dbConfig.DB_FILE);
        }
    }

    console.log('\n==================================================================');
    console.log('🎉 ALL BINARY VS PARTIAL CREDIT MCC TESTS PASSED 100%!');
    console.log('==================================================================');
}

runTests().catch((err) => {
    console.error('❌ Test suite failed:', err);
    process.exit(1);
});
