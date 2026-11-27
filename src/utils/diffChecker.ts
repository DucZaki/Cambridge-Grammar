import { DiffResult, DiffToken } from '../types/dictation';

/**
 * Normalizes a word to lowercase alphanumeric while preserving internal apostrophes
 * such as "don't", "it's", "i'm".
 */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .replace(/[^a-z0-9']/g, '');
}

function tokenize(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

/**
 * Word-level LCS diff checker between user's dictation input and the target sentence.
 */
export function compareDictation(userInput: string, targetText: string): DiffResult {
  const userWords = tokenize(userInput);
  const targetWords = tokenize(targetText);

  const m = userWords.length;
  const n = targetWords.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (normalizeWord(userWords[i]) === normalizeWord(targetWords[j])) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const tokens: DiffToken[] = [];
  const missedWords: string[] = [];
  let i = 0;
  let j = 0;
  let correctCount = 0;

  while (i < m && j < n) {
    if (normalizeWord(userWords[i]) === normalizeWord(targetWords[j])) {
      tokens.push({ word: targetWords[j], status: 'correct' });
      correctCount++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      tokens.push({ word: userWords[i], status: 'wrong' });
      i++;
    } else {
      tokens.push({ word: targetWords[j], status: 'missing' });
      const norm = normalizeWord(targetWords[j]);
      if (norm) missedWords.push(norm);
      j++;
    }
  }

  while (i < m) {
    tokens.push({ word: userWords[i], status: 'wrong' });
    i++;
  }

  while (j < n) {
    tokens.push({ word: targetWords[j], status: 'missing' });
    const norm = normalizeWord(targetWords[j]);
    if (norm) missedWords.push(norm);
    j++;
  }

  const accuracy = n === 0 ? 100 : Math.round((correctCount / n) * 100);
  const isExactMatch =
    n > 0 && correctCount === n && tokens.every((t) => t.status === 'correct');

  return {
    tokens,
    isExactMatch,
    accuracy,
    missedWords,
    correctCount,
    totalWords: n,
  };
}

/**
 * Reveals the next missing/incorrect word from left to right and returns an updated input string.
 */
export function getNextWordHint(userInput: string, targetText: string): string {
  const userWords = tokenize(userInput);
  const targetWords = tokenize(targetText);

  if (targetWords.length === 0) return userInput;

  let matchIndex = 0;
  while (
    matchIndex < userWords.length &&
    matchIndex < targetWords.length &&
    normalizeWord(userWords[matchIndex]) === normalizeWord(targetWords[matchIndex])
  ) {
    matchIndex++;
  }

  if (matchIndex >= targetWords.length) {
    return targetWords.join(' ');
  }

  const fixedPrefix = targetWords.slice(0, matchIndex + 1);
  const trailing = userWords.slice(matchIndex + 1);
  return [...fixedPrefix, ...trailing].join(' ');
}
