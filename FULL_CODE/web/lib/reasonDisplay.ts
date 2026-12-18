/** Display-only formatter to surface trailing "; XX% score" as a muted tag. */

export interface FormattedReason {
  mainText: string;
  evidenceStrength: string | null;
}

const TRAILING_SCORE_PAREN_RE =
  /^(.*?);\s*(?:(\d+(?:\.\d+)?)%\s*score|score\s*(\d+(?:\.\d+)?)%)\s*\)\s*$/i;
const TRAILING_SCORE_RE =
  /^(.*?);\s*(?:(\d+(?:\.\d+)?)%\s*score|score\s*(\d+(?:\.\d+)?)%)\s*$/i;

export function formatReasonDisplay(reason: string): FormattedReason {
  const clean = reason.trim();
  const parenMatch = TRAILING_SCORE_PAREN_RE.exec(clean);
  if (parenMatch) {
    const mainText = `${(parenMatch[1] ?? clean).trim()})`;
    const pct = parenMatch[2] ?? parenMatch[3] ?? "";
    return {
      mainText,
      evidenceStrength: pct ? `evidence strength ${pct}%` : null,
    };
  }
  const match = TRAILING_SCORE_RE.exec(clean);
  if (!match) {
    return { mainText: reason, evidenceStrength: null };
  }
  const mainText = (match[1] ?? clean).trim();
  const pct = match[2] ?? match[3] ?? "";
  return {
    mainText,
    evidenceStrength: pct ? `evidence strength ${pct}%` : null,
  };
}
