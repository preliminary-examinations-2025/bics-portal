/**
 * Shared MCC scoring helper matching backend scoreCalculator.js (`calculateMccQuestionScore`).
 * Partial credit applies only when `enablePartialCredit === true`:
 * - Any incorrect selection or 0 correct selections => 0
 * - All K correct selections (0 incorrect) => maxPoints (100%)
 * - Partial subset (1 <= c < K, 0 incorrect) => 25% per correct option (capped at 75%), rounded to 2 decimals.
 */
export function calculateMccQuestionScore(maxPoints, correctIndices = [], selectedIndices = [], enablePartialCredit = false) {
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
