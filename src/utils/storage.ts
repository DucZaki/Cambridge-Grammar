import {
  CambridgeUnit,
  MistakeEntry,
  PracticeSessionRecord,
  UnitProgress,
} from '../types/dictation';

const PROGRESS_KEY = 'cgfi_dictation_progress_v2';
const MISTAKES_KEY = 'cgfi_dictation_mistakes_v2';
const HISTORY_KEY = 'cgfi_dictation_history_v2';

export function loadAllProgress(): Record<string, UnitProgress> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function loadProgress(recordingId: string): UnitProgress | null {
  const map = loadAllProgress();
  return map[recordingId] ?? null;
}

export function saveProgress(progress: UnitProgress): void {
  try {
    const map = loadAllProgress();
    map[progress.recordingId] = progress;
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function getUnitCompletedSentences(
  allProgress: Record<string, UnitProgress>,
  unit: CambridgeUnit
): number {
  return unit.recordings.reduce((sum, r) => {
    return sum + (allProgress[r.id]?.completedIds.length ?? 0);
  }, 0);
}

export function loadMistakes(): MistakeEntry[] {
  try {
    const raw = localStorage.getItem(MISTAKES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function recordMistakes(
  words: string[],
  unitId: string,
  exampleSentence: string
): MistakeEntry[] {
  const current = loadMistakes();
  const map = new Map(current.map((m) => [m.word, m]));
  const now = new Date().toISOString();

  for (const w of words) {
    if (!w || w.length < 2) continue;
    const existing = map.get(w);
    if (existing) {
      existing.count += 1;
      existing.lastSeen = now;
      existing.unitId = unitId;
      existing.exampleSentence = exampleSentence;
    } else {
      map.set(w, {
        word: w,
        count: 1,
        lastSeen: now,
        unitId,
        exampleSentence,
      });
    }
  }

  const updated = Array.from(map.values()).sort((a, b) => b.count - a.count);
  try {
    localStorage.setItem(MISTAKES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return updated;
}

export function removeMistake(word: string): MistakeEntry[] {
  const updated = loadMistakes().filter((m) => m.word !== word);
  try {
    localStorage.setItem(MISTAKES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return updated;
}

export function clearMistakes(): MistakeEntry[] {
  try {
    localStorage.removeItem(MISTAKES_KEY);
  } catch {
    // Ignore
  }
  return [];
}

export function loadHistory(): PracticeSessionRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function addHistoryEntry(
  entry: Omit<PracticeSessionRecord, 'id' | 'timestamp'>
): PracticeSessionRecord[] {
  const current = loadHistory();
  const next: PracticeSessionRecord = {
    ...entry,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
  };

  const filtered = current.filter(
    (item, idx) => !(idx === 0 && item.unitId === entry.unitId)
  );
  const updated = [next, ...filtered].slice(0, 30);

  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
  } catch {
    // Ignore quota errors
  }
  return updated;
}
