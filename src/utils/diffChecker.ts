import { DiffResult, DiffToken } from '../types/dictation';
import {
  detectGivenFlags,
  isSpelledLetterSequence,
  TokenWithSentenceMeta,
} from './properNouns';

interface WordToken extends TokenWithSentenceMeta {
  noApos: string;
  isGiven: boolean;
  isFiller: boolean;
}

const OPTIONAL_FILLERS = new Set([
  'uh',
  'um',
  'uhm',
  'er',
  'erm',
  'ah',
  'oh',
  'hmm',
  'mm',
  'eh',
  'okay',
  'ok',
  'yeah',
  'yep',
  'alright',
]);

const LEADING_FILLERS = new Set(['well', 'right', 'sure']);

const ONE_TO_ONE_EQUIV: Array<[string, string]> = [
  ['ok', 'okay'],
  ['tv', 'television'],
  ['maths', 'math'],
  ['mum', 'mom'],
  ['mums', 'moms'],
  ['practise', 'practice'],
  ['practised', 'practiced'],
  ['practising', 'practicing'],
  ['centre', 'center'],
  ['centres', 'centers'],
  ['metre', 'meter'],
  ['metres', 'meters'],
  ['kilometre', 'kilometer'],
  ['kilometres', 'kilometers'],
  ['colour', 'color'],
  ['colours', 'colors'],
  ['favourite', 'favorite'],
  ['favourites', 'favorites'],
  ['organisation', 'organization'],
  ['organise', 'organize'],
  ['realise', 'realize'],
  ['programme', 'program'],
  ['programmes', 'programs'],
  ['travelling', 'traveling'],
  ['travelled', 'traveled'],
  ['grey', 'gray'],
  ['0', 'zero'],
  ['1', 'one'],
  ['2', 'two'],
  ['3', 'three'],
  ['4', 'four'],
  ['5', 'five'],
  ['6', 'six'],
  ['7', 'seven'],
  ['8', 'eight'],
  ['9', 'nine'],
  ['10', 'ten'],
  ['11', 'eleven'],
  ['12', 'twelve'],
  ['13', 'thirteen'],
  ['14', 'fourteen'],
  ['15', 'fifteen'],
  ['16', 'sixteen'],
  ['17', 'seventeen'],
  ['18', 'eighteen'],
  ['19', 'nineteen'],
  ['20', 'twenty'],
  ['30', 'thirty'],
  ['40', 'forty'],
  ['50', 'fifty'],
  ['60', 'sixty'],
  ['70', 'seventy'],
  ['80', 'eighty'],
  ['90', 'ninety'],
  ['1st', 'first'],
  ['2nd', 'second'],
  ['3rd', 'third'],
  ['4th', 'fourth'],
  ['5th', 'fifth'],
  ['mr', 'mister'],
];

const EQUIV_MAP = new Map<string, Set<string>>();
for (const [a, b] of ONE_TO_ONE_EQUIV) {
  if (!EQUIV_MAP.has(a)) EQUIV_MAP.set(a, new Set([a]));
  if (!EQUIV_MAP.has(b)) EQUIV_MAP.set(b, new Set([b]));
  EQUIV_MAP.get(a)!.add(b);
  EQUIV_MAP.get(b)!.add(a);
}

const CONTRACTION_PAIRS: Array<[string[], [string, string]]> = [
  [["i'm", 'im'], ['i', 'am']],
  [["you're", 'youre'], ['you', 'are']],
  [["we're"], ['we', 'are']],
  [["they're", 'theyre'], ['they', 'are']],
  [["i've", 'ive'], ['i', 'have']],
  [["you've", 'youve'], ['you', 'have']],
  [["we've", 'weve'], ['we', 'have']],
  [["they've", 'theyve'], ['they', 'have']],
  [["i'll", 'ill'], ['i', 'will']],
  [["you'll", 'youll'], ['you', 'will']],
  [["we'll"], ['we', 'will']],
  [["they'll", 'theyll'], ['they', 'will']],
  [["he'll"], ['he', 'will']],
  [["she'll"], ['she', 'will']],
  [["it'll", 'itll'], ['it', 'will']],
  [["don't", 'dont'], ['do', 'not']],
  [["doesn't", 'doesnt'], ['does', 'not']],
  [["didn't", 'didnt'], ['did', 'not']],
  [["can't", 'cant', 'cannot'], ['can', 'not']],
  [["won't", 'wont'], ['will', 'not']],
  [["isn't", 'isnt'], ['is', 'not']],
  [["aren't", 'arent'], ['are', 'not']],
  [["wasn't", 'wasnt'], ['was', 'not']],
  [["weren't", 'werent'], ['were', 'not']],
  [["haven't", 'havent'], ['have', 'not']],
  [["hasn't", 'hasnt'], ['has', 'not']],
  [["hadn't", 'hadnt'], ['had', 'not']],
  [["wouldn't", 'wouldnt'], ['would', 'not']],
  [["couldn't", 'couldnt'], ['could', 'not']],
  [["shouldn't", 'shouldnt'], ['should', 'not']],
  [["mustn't", 'mustnt'], ['must', 'not']],
  [["needn't", 'neednt'], ['need', 'not']],
  [["let's", 'lets'], ['let', 'us']],
  [['25'], ['twenty', 'five']],
  [['100'], ['one', 'hundred']],
  [['uk'], ['united', 'kingdom']],
];

const TWO_WORD_MAP = new Map<string, Set<string>>();
for (const [singles, pair] of CONTRACTION_PAIRS) {
  const pairKey = `${pair[0]} ${pair[1]}`;
  for (const s of singles) {
    if (!TWO_WORD_MAP.has(s)) TWO_WORD_MAP.set(s, new Set());
    TWO_WORD_MAP.get(s)!.add(pairKey);
  }
}

/**
 * Normalizes a word to lowercase alphanumeric while preserving internal apostrophes.
 */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')
    .replace(/[^a-z0-9']/g, '');
}

function tokenizeSmart(text: string, markGiven: boolean): WordToken[] {
  const rawChunks = text.trim().split(/\s+/).filter(Boolean);
  const tokens: WordToken[] = [];
  let nextIsSentenceStart = true;

  for (const chunk of rawChunks) {
    const endsSentence = /[.!?]["'”’)]*$/.test(chunk);

    if (isSpelledLetterSequence(chunk)) {
      const clean = chunk.replace(/^[^A-Za-z0-9-]+|[^A-Za-z0-9-]+$/g, '');
      const norm = clean.toLowerCase().replace(/[^a-z0-9]/g, '');
      tokens.push({
        display: clean || chunk,
        norm,
        noApos: norm,
        isSentenceStart: nextIsSentenceStart,
        isSpelledCode: true,
        isGiven: false,
        isFiller: false,
      });
      nextIsSentenceStart = endsSentence;
      continue;
    }

    // Split on punctuation like commas/periods/hyphens/slashes even if spaces are missing (e.g. "yes,i")
    const subParts = chunk
      .replace(/[’‘]/g, "'")
      .split(/[,.;:?!()"[\]/—–-]+/)
      .filter(Boolean);

    for (let sIdx = 0; sIdx < subParts.length; sIdx++) {
      const part = subParts[sIdx];
      const norm = normalizeWord(part);
      if (!norm) continue;
      const noApos = norm.replace(/'/g, '');
      const isStart = nextIsSentenceStart && sIdx === 0;
      const idx = tokens.length;

      tokens.push({
        display: part,
        norm,
        noApos,
        isSentenceStart: isStart,
        isSpelledCode: false,
        isGiven: false,
        isFiller:
          OPTIONAL_FILLERS.has(noApos) ||
          (idx === 0 && LEADING_FILLERS.has(noApos)),
      });
    }

    nextIsSentenceStart = endsSentence;
  }

  if (markGiven && tokens.length > 0) {
    const flags = detectGivenFlags(tokens);
    for (let i = 0; i < tokens.length; i++) {
      tokens[i].isGiven = flags[i];
    }
  }

  return tokens;
}

export function areWordsEquivalent(u: WordToken, t: WordToken): boolean {
  if (u.norm === t.norm || u.noApos === t.noApos) return true;
  if (EQUIV_MAP.get(u.noApos)?.has(t.noApos)) return true;
  if (EQUIV_MAP.get(u.norm)?.has(t.norm)) return true;
  return false;
}

function matchesTwoWords(single: WordToken, w1: WordToken, w2: WordToken): boolean {
  const pairKey = `${w1.noApos} ${w2.noApos}`;
  if (TWO_WORD_MAP.get(single.norm)?.has(pairKey)) return true;
  if (TWO_WORD_MAP.get(single.noApos)?.has(pairKey)) return true;

  // Dynamic "'s" (is / has) and "'d" (would / had) contractions (e.g. "peter's" <-> "peter is")
  if (single.norm.endsWith("'s")) {
    const stem = single.norm.slice(0, -2);
    if (w1.noApos === stem && (w2.noApos === 'is' || w2.noApos === 'has')) {
      return true;
    }
  }
  if (single.norm.endsWith("'d")) {
    const stem = single.norm.slice(0, -2);
    if (w1.noApos === stem && (w2.noApos === 'would' || w2.noApos === 'had')) {
      return true;
    }
  }
  return false;
}

function canAbsorbGivenAttempt(u: WordToken, t: WordToken): boolean {
  if (!t.isGiven || !u.noApos || !t.noApos) return false;
  return u.noApos[0] === t.noApos[0];
}

/**
 * Forgiving word-level DP diff checker supporting:
 * - Ignored punctuation & capitalization
 * - Bidirectional contractions (I'm <-> I am, don't <-> do not, etc.)
 * - Pre-given proper nouns / places / spelled names (status: 'given')
 * - Optional conversational fillers (uh, oh, okay, etc.)
 */
export function compareDictation(userInput: string, targetText: string): DiffResult {
  const userTokens = tokenizeSmart(userInput, false);
  const targetTokens = tokenizeSmart(targetText, true);

  const m = userTokens.length;
  const n = targetTokens.length;

  // Handle empty user input cleanly: required words are missing, given words are 'given'
  if (m === 0) {
    const tokens: DiffToken[] = [];
    const missedWords: string[] = [];
    let requiredCount = 0;

    for (const t of targetTokens) {
      if (t.isFiller) continue;
      if (t.isGiven) {
        tokens.push({ word: t.display, status: 'given' });
      } else {
        requiredCount++;
        tokens.push({ word: t.display, status: 'missing' });
        if (t.norm) missedWords.push(t.norm);
      }
    }

    return {
      tokens,
      isExactMatch: requiredCount === 0 && targetTokens.length > 0,
      accuracy: requiredCount === 0 ? 100 : 0,
      missedWords,
      correctCount: 0,
      totalWords: requiredCount,
    };
  }

  // Max-score DP over (i in 0..m, j in 0..n)
  // Using integer scores * 10 to avoid float issues
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  const choice: string[][] = Array.from({ length: m + 1 }, () =>
    Array(n + 1).fill('')
  );

  for (let i = m; i >= 0; i--) {
    for (let j = n; j >= 0; j--) {
      if (i === m && j === n) continue;

      let best = -1e9;
      let bestAct = '';

      const tryAct = (score: number, act: string) => {
        if (score > best) {
          best = score;
          bestAct = act;
        }
      };

      // 1-to-1 match
      if (i < m && j < n && areWordsEquivalent(userTokens[i], targetTokens[j])) {
        tryAct(100 + dp[i + 1][j + 1], 'match1');
      }

      // 1 user contraction <-> 2 target words (e.g. "I'm" <-> "I am")
      if (
        i < m &&
        j + 1 < n &&
        matchesTwoWords(userTokens[i], targetTokens[j], targetTokens[j + 1])
      ) {
        tryAct(190 + dp[i + 1][j + 2], 'u1t2');
      }

      // 2 user words <-> 1 target contraction (e.g. "I am" <-> "I'm")
      if (
        i + 1 < m &&
        j < n &&
        matchesTwoWords(targetTokens[j], userTokens[i], userTokens[i + 1])
      ) {
        tryAct(190 + dp[i + 2][j + 1], 'u2t1');
      }

      // 1-to-1 approximate given proper noun (user tried spelling a hard name)
      if (i < m && j < n && canAbsorbGivenAttempt(userTokens[i], targetTokens[j])) {
        tryAct(40 + dp[i + 1][j + 1], 'givenAttempt');
      }

      // Skip target word
      if (j < n) {
        if (targetTokens[j].isGiven) {
          tryAct(10 + dp[i][j + 1], 'skipGiven');
        } else if (targetTokens[j].isFiller) {
          tryAct(5 + dp[i][j + 1], 'skipFillerT');
        } else {
          tryAct(-5 + dp[i][j + 1], 'missT');
        }
      }

      // Skip user word
      if (i < m) {
        if (userTokens[i].isFiller) {
          tryAct(5 + dp[i + 1][j], 'skipFillerU');
        } else {
          tryAct(-6 + dp[i + 1][j], 'wrongU');
        }
      }

      dp[i][j] = best;
      choice[i][j] = bestAct;
    }
  }

  const tokens: DiffToken[] = [];
  const missedWords: string[] = [];
  let i = 0;
  let j = 0;
  let correctCount = 0;
  let requiredTotal = 0;

  while (i < m || j < n) {
    const act = choice[i][j];
    if (act === 'match1') {
      const t = targetTokens[j];
      if (t.isGiven) {
        tokens.push({ word: t.display, status: 'given' });
      } else {
        tokens.push({ word: t.display, status: 'correct' });
        if (!t.isFiller) {
          correctCount++;
          requiredTotal++;
        }
      }
      i++;
      j++;
    } else if (act === 'u1t2') {
      const t1 = targetTokens[j];
      const t2 = targetTokens[j + 1];
      tokens.push({ word: t1.display, status: 'correct' });
      tokens.push({ word: t2.display, status: 'correct' });
      correctCount += 2;
      requiredTotal += 2;
      i += 1;
      j += 2;
    } else if (act === 'u2t1') {
      const t = targetTokens[j];
      tokens.push({ word: t.display, status: 'correct' });
      correctCount += 1;
      requiredTotal += 1;
      i += 2;
      j += 1;
    } else if (act === 'givenAttempt') {
      tokens.push({ word: targetTokens[j].display, status: 'given' });
      i += 1;
      j += 1;
    } else if (act === 'skipGiven') {
      tokens.push({ word: targetTokens[j].display, status: 'given' });
      j += 1;
    } else if (act === 'skipFillerT') {
      j += 1;
    } else if (act === 'skipFillerU') {
      i += 1;
    } else if (act === 'missT') {
      const t = targetTokens[j];
      tokens.push({ word: t.display, status: 'missing' });
      if (t.norm) missedWords.push(t.norm);
      requiredTotal++;
      j += 1;
    } else if (act === 'wrongU') {
      tokens.push({ word: userTokens[i].display, status: 'wrong' });
      i += 1;
    } else {
      break;
    }
  }

  const hasWrong = tokens.some((t) => t.status === 'wrong');
  const hasMissing = tokens.some((t) => t.status === 'missing');
  const accuracy =
    requiredTotal === 0
      ? hasWrong
        ? 0
        : 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round(
              (correctCount / (requiredTotal + tokens.filter((t) => t.status === 'wrong').length)) *
                100
            )
          )
        );
  const isExactMatch = !hasWrong && !hasMissing && tokens.length > 0;

  return {
    tokens,
    isExactMatch,
    accuracy,
    missedWords,
    correctCount,
    totalWords: requiredTotal,
  };
}

/**
 * Reveals the next missing/incorrect word from left to right (auto-including any pre-given words along the way).
 */
export function getNextWordHint(userInput: string, targetText: string): string {
  const userTokens = tokenizeSmart(userInput, false);
  const targetTokens = tokenizeSmart(targetText, true).filter((t) => !t.isFiller);

  if (targetTokens.length === 0) return userInput;

  let ui = 0;
  let tj = 0;

  while (tj < targetTokens.length) {
    const t = targetTokens[tj];

    if (ui < userTokens.length && areWordsEquivalent(userTokens[ui], t)) {
      ui++;
      tj++;
      continue;
    }
    if (
      ui < userTokens.length &&
      tj + 1 < targetTokens.length &&
      matchesTwoWords(userTokens[ui], t, targetTokens[tj + 1])
    ) {
      ui += 1;
      tj += 2;
      continue;
    }
    if (
      ui + 1 < userTokens.length &&
      matchesTwoWords(t, userTokens[ui], userTokens[ui + 1])
    ) {
      ui += 2;
      tj += 1;
      continue;
    }
    if (t.isGiven) {
      // Skip over pre-given proper nouns automatically until the next required word
      tj++;
      continue;
    }
    break;
  }

  if (tj >= targetTokens.length) {
    return targetTokens.map((t) => t.display).join(' ');
  }

  const fixedPrefix = targetTokens.slice(0, tj + 1).map((t) => t.display);
  const trailing = userTokens.slice(ui + 1).map((u) => u.display);
  return [...fixedPrefix, ...trailing].join(' ');
}
