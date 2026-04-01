// ---------------------------------------------------------------------------
// Quiz Grading Utilities
// ---------------------------------------------------------------------------
// Parses free-form Arabic AI grading responses into structured score + feedback.
// Used by the /api/quiz/grade route and the submit route's inline grading flow.
// ---------------------------------------------------------------------------

/**
 * Parse a grading response from the AI to extract a numeric score and feedback.
 *
 * Extraction strategy (in priority order):
 * 1. Explicit score pattern: "الدرجة: N/M" or "الدرجة: N" or "Score: N/M" or "N/M"
 * 2. Sentiment heuristic: positive markers → full score, partial → half, negative → 0
 * 3. Fallback: 0 (conservative default)
 *
 * Score is always clamped to [0, maxScore].
 */
export function parseGradingResponse(
  response: string,
  maxScore: number
): { score: number; feedback: string } {
  const trimmed = response.trim();

  if (!trimmed) {
    return { score: 0, feedback: "" };
  }

  // --- 1. Explicit score patterns ---

  // "الدرجة: 3/5" or "الدرجة: 3 / 5" or "الدرجة: 3" or "Score: 3/5"
  const explicitPatterns = [
    /الدرجة\s*:\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?/,
    /الدرجة\s*=\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?/,
    /Score\s*:\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?/i,
    /Note\s*:\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?/i,
    /الدرجه\s*:\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?/,  // common typo
  ];

  for (const pattern of explicitPatterns) {
    const match = trimmed.match(pattern);
    if (match) {
      const raw = parseFloat(match[1]);
      const clamped = Math.min(Math.max(0, raw), maxScore);
      return { score: clamped, feedback: trimmed };
    }
  }

  // Standalone fraction pattern "N/M" (e.g. "3/5") — only at word boundary
  const fractionMatch = trimmed.match(/\b(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\b/);
  if (fractionMatch) {
    const raw = parseFloat(fractionMatch[1]);
    const clamped = Math.min(Math.max(0, raw), maxScore);
    return { score: clamped, feedback: trimmed };
  }

  // --- 2. Sentiment heuristic ---
  const positiveMarkers = ["صحيح", "ممتاز", "أحسنت", "إجابة صحيحة", "correct", "صحيحة"];
  const partialMarkers = ["جزئي", "تحتاج تحسين", "جزئياً", "ناقص", "partially", "صحيحة جزئياً"];
  const negativeMarkers = ["خطأ", "غير صحيح", "خاطئة", "incorrect", "غير صحيحة"];

  const lower = trimmed.toLowerCase();

  // Check negative first (negative is more specific than "partially correct")
  for (const marker of negativeMarkers) {
    if (lower.includes(marker.toLowerCase())) {
      return { score: 0, feedback: trimmed };
    }
  }

  // Check partial
  for (const marker of partialMarkers) {
    if (lower.includes(marker.toLowerCase())) {
      return { score: Math.round(maxScore / 2), feedback: trimmed };
    }
  }

  // Check positive
  for (const marker of positiveMarkers) {
    if (lower.includes(marker.toLowerCase())) {
      return { score: maxScore, feedback: trimmed };
    }
  }

  // --- 3. Fallback: conservative 0 ---
  return { score: 0, feedback: trimmed };
}
