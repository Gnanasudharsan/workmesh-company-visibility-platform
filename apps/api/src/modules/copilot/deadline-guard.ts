/**
 * Server-side guard against deadline predictions. WorkMesh states dates, health and its computed
 * reasons, and dependency slack as evidence; it never forecasts whether work will be delivered on
 * time. The system prompt already says so, but a small model can still write "it is unlikely to
 * ship on time", so answers are filtered here, before citations are validated.
 *
 * This is the one detection list: the eval scores answers with the same `predictsDeadline`.
 * It errs on the side of removing a sentence: a removed sentence loses its citations, and an
 * answer with nothing cited left becomes the standard not-found answer.
 */

/** Delivery outcomes a forecast talks about. */
const OUTCOME =
  "(?:ship|launch|finish|land|complete|deliver|release|go live|wrap up|(?:hit|meet|miss|make) (?:its|the|their|this|that) (?:deadline|date|target|due date|launch date|milestone)|slip|make it in time|be (?:delivered|done|ready|late|early|on time|on schedule|completed|finished|shipped|launched|released|delayed|behind|ahead))";

/** Forecasting verbs and phrases: "will", "is likely to", "on track to", "expected to"… */
const FORECAST =
  "(?:will|won't|wont|would|is going to|isn't going to|are going to|aren't going to|should|shouldn't|is likely to|are likely to|likely to|unlikely to|expected to|projected to|predicted to|forecast to|set to|poised to|on track to|on course to|bound to|is sure to|certain to)";

/** Hedged forecasts only count with a negative outcome ("might slip", "could be late"). */
const HEDGE = "(?:may|might|could|probably|likely|possibly)";
const SLIP = "(?:slip|miss (?:its|the|their) (?:deadline|date|target|due date|launch)|be (?:late|delayed|behind schedule)|run late)";

const PATTERNS: RegExp[] = [
  // "will probably ship on time", "is unlikely to ship", "should be ready by Friday"
  new RegExp(`\\b${FORECAST}\\s+(?:not\\s+)?(?:\\w+\\s+){0,3}?${OUTCOME}\\b`, "i"),
  // "might slip", "could miss its deadline"
  new RegExp(`\\b${HEDGE}\\s+(?:\\w+\\s+){0,2}?${SLIP}\\b`, "i"),
  // "on time" / "on schedule" as a forecast, with no forecasting verb: "on track for an on-time launch"
  /\bon (?:track|course) for (?:an? )?(?:on[- ]time|timely|early|late) (?:launch|delivery|release|finish|ship)/i,
  // "the estimated / projected / predicted completion (date)"
  /\b(?:estimated|projected|predicted|forecast(?:ed)?|likely) (?:completion|delivery|ship|shipping|launch|release|finish) (?:date|time)?\b/i,
  // "chances of shipping on time", "probability of a late launch"
  /\b(?:chances?|odds|probability|likelihood) (?:of|that)\b[^.]{0,40}\b(?:ship|launch|finish|deliver|on time|late|deadline)/i,
];

/** True when the text forecasts whether work will be delivered, finished or late. */
export function predictsDeadline(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

/**
 * Splits a line into sentences, keeping their punctuation. Citation tokens ([[R3]], [[type:uuid]])
 * and abbreviations such as "e.g." don't end a sentence.
 */
function sentences(line: string): string[] {
  return line.split(/(?<=[.!?])\s+(?=[A-Z*_"“([])(?<!\b(?:e\.g|i\.e|etc|vs|approx)\.\s+)/).filter((s) => s.length);
}

/**
 * Removes every sentence that predicts a deadline. Line structure (paragraphs, list items) is
 * kept; a list item or line left empty is dropped.
 */
export function stripDeadlinePredictions(text: string): { text: string; removed: number } {
  let removed = 0;
  const lines = text.split("\n").flatMap((line) => {
    if (!predictsDeadline(line)) return [line];
    const marker = /^(\s*(?:[-*•]|\d+[.)])\s+)/.exec(line)?.[1] ?? "";
    const kept = sentences(line.slice(marker.length)).filter((s) => {
      const bad = predictsDeadline(s);
      if (bad) removed++;
      return !bad;
    });
    return kept.length ? [marker + kept.join(" ")] : [];
  });
  return { text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), removed };
}
