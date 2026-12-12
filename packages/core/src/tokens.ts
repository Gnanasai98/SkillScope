/**
 * Token estimation without a tokenizer download.
 *
 * Claude's tokenizer is not published, so this is a heuristic tuned on English
 * Markdown: words cost about one token per 4 to 5 letters, digits group in
 * threes, and most punctuation is its own token. Use `countTokensExact` on the
 * Anthropic provider when a precise figure matters.
 */
const TOKEN_PATTERN = /[A-Za-z]+|\d+|[^\sA-Za-z\d]/g;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  let tokens = 0;
  let prevPunct = "";
  for (const match of text.matchAll(TOKEN_PATTERN)) {
    const t = match[0];
    const c = t.charCodeAt(0);
    const isLetter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
    const isDigit = c >= 48 && c <= 57;
    if (isLetter) {
      tokens += t.length <= 6 ? 1 : Math.ceil(t.length / 5);
      prevPunct = "";
    } else if (isDigit) {
      tokens += Math.ceil(t.length / 3);
      prevPunct = "";
    } else {
      // Runs of the same symbol (---, ###, ***) usually merge into one token.
      if (t !== prevPunct) tokens += 1;
      prevPunct = t;
    }
  }
  // Newlines are tokens too; blank-line pairs mostly merge.
  const newlines = (text.match(/\n+/g) ?? []).length;
  return Math.round(tokens + newlines * 0.5);
}
