// Fuzzy check of whether the caller said the protected person's name.
// Speech-to-text often misspells names, so this tolerates near misses.

import type { TranscriptEntry } from './types.js';

/** Lowercase, drop non-letters, simplify common spellings, drop vowels, collapse repeats. */
export function consonantSkeleton(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ph/g, 'f')
    .replace(/ck/g, 'k')
    .replace(/tch/g, 'ch')
    .replace(/wr/g, 'r')
    .replace(/kn/g, 'n')
    .replace(/[aeiouy]/g, '')
    .replace(/(.)\1+/g, '$1');
}

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export function checkIfKnewName(transcript: TranscriptEntry[], recipientName: string): boolean {
  const nameLower = recipientName.toLowerCase().trim();
  if (!nameLower) return false;
  const targetSkeleton = consonantSkeleton(recipientName);
  const maxEditDist = Math.floor(targetSkeleton.length * 0.4);

  for (const entry of transcript) {
    if (entry.role !== 'caller') continue;
    const lower = entry.text.toLowerCase();
    if (lower.includes(nameLower)) return true;
    if (targetSkeleton.length < 3) continue;
    const callerSkeleton = consonantSkeleton(entry.text);
    if (callerSkeleton.includes(targetSkeleton)) return true;
    const tLen = targetSkeleton.length;
    for (let winSize = Math.max(1, tLen - 1); winSize <= tLen + 1; winSize++) {
      for (let i = 0; i + winSize <= callerSkeleton.length; i++) {
        if (levenshtein(callerSkeleton.slice(i, i + winSize), targetSkeleton) <= maxEditDist) return true;
      }
    }
  }
  return false;
}
