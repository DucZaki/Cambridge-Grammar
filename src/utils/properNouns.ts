export const KNOWN_PROPER_NOUNS = new Set([
  'peter',
  'harley',
  'john',
  'doherty',
  'alison',
  'martin',
  'freya',
  'simon',
  'sarah',
  'jack',
  'smith',
  'bill',
  'tina',
  'mozart',
  'wolfgang',
  'amadeus',
  'nannerl',
  'nanneral',
  'leopold',
  'chi',
  'wen',
  'yi',
  'ling',
  'lucy',
  'joe',
  'deborah',
  'amanda',
  'anna',
  'carl',
  'claire',
  'dawson',
  'bowers',
  'janet',
  'jorg',
  'leonardo',
  'vinci',
  'lewis',
  'matthew',
  'mike',
  'millie',
  'murphy',
  'nick',
  'phillips',
  'pucari',
  'pugh',
  'schlöck',
  'schlock',
  'sue',
  'tim',
  'anglecide',
  'angleside',
  'anglesey',
  'marrakech',
  'morocco',
  'gujarati',
  'cantonese',
  'sumerian',
  'pompeii',
  'vesuvius',
  'salzburg',
  'linz',
  'vienna',
  'athens',
  'swindon',
  'birmingham',
  'yorkshire',
  'fairfield',
  'greenville',
  'llama',
  'lamma',
  'sydney',
  'thailand',
  'hong',
  'kong',
  'scotland',
  'greece',
  'rome',
  'romans',
  'celts',
  'egyptians',
  'turkey',
  'australia',
  'canada',
  'germany',
  'spain',
  'india',
  'china',
  'london',
  'york',
  'envasat',
  'envisat',
  'esa',
  'mtr',
]);

const NON_GIVEN_CAPS = new Set([
  'i',
  "i'm",
  "i've",
  "i'd",
  "i'll",
  'im',
  'ive',
  'id',
  'ill',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'thursdays',
  'friday',
  'saturday',
  'sunday',
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'english',
  'british',
  'french',
  'italian',
  'european',
  'american',
  'canadian',
  'indian',
  'turkish',
  'ok',
  'okay',
  'tv',
  'cds',
  'ad',
  'bc',
  'mr',
  'mrs',
  'ms',
  'dr',
  "students'",
  'students',
]);

const PLACE_SUFFIXES = new Set([
  'street',
  'road',
  'avenue',
  'lane',
  'drive',
  'boulevard',
  'square',
  'harbour',
  'harbor',
  'island',
  'bridge',
  'palace',
  'castle',
  'station',
]);

export interface TokenWithSentenceMeta {
  display: string;
  norm: string;
  isSentenceStart: boolean;
  isSpelledCode: boolean;
}

export function isSpelledLetterSequence(token: string): boolean {
  const clean = token.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
  return /^(?:[A-Za-z]-){2,}[A-Za-z]$/.test(clean) || /^ERS-[12]$/i.test(clean);
}

/**
 * Flags tokens that are proper nouns, places, streets, or spelled-out names
 * so they are pre-given to the learner and auto-credited during dictation.
 */
export function detectGivenFlags(tokens: TokenWithSentenceMeta[]): boolean[] {
  const flags = new Array<boolean>(tokens.length).fill(false);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const clean = tok.display.replace(/^[^A-Za-z0-9'’-]+|[^A-Za-z0-9'’-]+$/g, '');
    const stem = tok.norm.replace(/'s$/, '');

    if (tok.isSpelledCode || isSpelledLetterSequence(tok.display)) {
      flags[i] = true;
      continue;
    }

    if (KNOWN_PROPER_NOUNS.has(tok.norm) || KNOWN_PROPER_NOUNS.has(stem)) {
      flags[i] = true;
      continue;
    }

    // Capitalized place / street suffix (e.g. "Sydney Harbour", "Llama Island", "Oxford Street")
    if (
      /^[A-Z]/.test(clean) &&
      PLACE_SUFFIXES.has(tok.norm) &&
      i > 0 &&
      /^[A-Z]/.test(tokens[i - 1].display.replace(/^[^A-Za-z]+/, ''))
    ) {
      flags[i] = true;
      // Walk backward across consecutive capitalized modifier words (e.g. "National Weather Station")
      let k = i - 1;
      while (k >= 0) {
        const prevClean = tokens[k].display.replace(/^[^A-Za-z]+/, '');
        if (/^[A-Z]/.test(prevClean) && !NON_GIVEN_CAPS.has(tokens[k].norm)) {
          flags[k] = true;
          if (tokens[k].isSentenceStart) break;
          k--;
        } else {
          break;
        }
      }
      continue;
    }

    // Any remaining mid-sentence capitalized word not in common non-given list
    if (
      !tok.isSentenceStart &&
      /^[A-Z]/.test(clean) &&
      !NON_GIVEN_CAPS.has(tok.norm) &&
      !NON_GIVEN_CAPS.has(stem)
    ) {
      flags[i] = true;
    }
  }

  return flags;
}

/**
 * Extracts unique clean display words/phrases that are pre-given for the current cue.
 */
export function extractGivenHints(targetText: string): string[] {
  const rawParts = targetText.trim().split(/\s+/).filter(Boolean);
  const meta: TokenWithSentenceMeta[] = [];

  for (let i = 0; i < rawParts.length; i++) {
    const part = rawParts[i];
    const isSentenceStart = i === 0 || /[.!?]["']?$/.test(rawParts[i - 1]);
    const clean = part.replace(/^[^A-Za-z0-9'’-]+|[^A-Za-z0-9'’-]+$/g, '');
    const norm = clean
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .replace(/[^a-z0-9'-]/g, '');

    meta.push({
      display: clean || part,
      norm: norm.replace(/-/g, ''),
      isSentenceStart,
      isSpelledCode: isSpelledLetterSequence(part),
    });
  }

  const flags = detectGivenFlags(meta);
  const hints: string[] = [];
  const seen = new Set<string>();

  let i = 0;
  while (i < meta.length) {
    if (!flags[i]) {
      i++;
      continue;
    }
    const group = [meta[i].display];
    while (i + 1 < meta.length && flags[i + 1]) {
      i++;
      group.push(meta[i].display);
    }
    const phrase = group.join(' ');
    const key = phrase.toLowerCase();
    if (phrase && !seen.has(key)) {
      seen.add(key);
      hints.push(phrase);
    }
    i++;
  }

  return hints;
}
