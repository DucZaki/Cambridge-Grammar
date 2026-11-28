import {
  CambridgeUnit,
  DeviceSession,
  MistakeEntry,
  PracticeSessionRecord,
  UnitProgress,
  VocabNoteEntry,
} from '../types/dictation';

const PROGRESS_KEY = 'cgfi_dictation_progress_v2';
const MISTAKES_KEY = 'cgfi_dictation_mistakes_v2';
const HISTORY_KEY = 'cgfi_dictation_history_v2';
const VOCAB_NOTES_KEY = 'cgfi_dictation_vocab_notes_v1';
const SESSION_KEY = 'cgfi_dictation_session_v1';

export function loadDeviceSession(): DeviceSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveDeviceSession(
  session: Omit<DeviceSession, 'updatedAt'>
): DeviceSession {
  const payload: DeviceSession = {
    ...session,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
  return payload;
}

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

export function saveSentenceDraft(
  recordingId: string,
  unitId: string,
  currentIndex: number,
  cueId: number,
  text: string
): Record<string, UnitProgress> {
  const map = loadAllProgress();
  const prev = map[recordingId];
  const nextInputs = { ...(prev?.sentenceInputs ?? {}) };
  if (text) {
    nextInputs[cueId] = text;
  } else {
    delete nextInputs[cueId];
  }

  map[recordingId] = {
    recordingId,
    unitId,
    currentIndex: prev?.currentIndex ?? currentIndex,
    completedIds: prev?.completedIds ?? [],
    sentenceInputs: nextInputs,
    customSubtitleRaw: prev?.customSubtitleRaw,
    youtubeUrl: prev?.youtubeUrl,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
  return map;
}

export function resetRecordingProgress(
  recordingId: string,
  unitId: string
): Record<string, UnitProgress> {
  const map = loadAllProgress();
  const prev = map[recordingId];
  map[recordingId] = {
    recordingId,
    unitId,
    currentIndex: 0,
    completedIds: [],
    sentenceInputs: {},
    customSubtitleRaw: prev?.customSubtitleRaw,
    youtubeUrl: prev?.youtubeUrl,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
  return map;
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

export function loadVocabNotes(): VocabNoteEntry[] {
  try {
    const raw = localStorage.getItem(VOCAB_NOTES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveVocabNotes(notes: VocabNoteEntry[]): void {
  try {
    localStorage.setItem(VOCAB_NOTES_KEY, JSON.stringify(notes));
  } catch {
    // Ignore quota errors
  }
}

export function addVocabNote(
  entry: Omit<VocabNoteEntry, 'id' | 'createdAt'>
): VocabNoteEntry[] {
  const current = loadVocabNotes();
  const cleanWord = entry.word.trim();
  const cleanMeaning = entry.meaning.trim();
  if (!cleanWord) return current;

  const existingIdx = current.findIndex(
    (n) => n.word.toLowerCase() === cleanWord.toLowerCase()
  );

  let updated: VocabNoteEntry[];
  if (existingIdx !== -1) {
    const existing = current[existingIdx];
    const merged: VocabNoteEntry = {
      ...existing,
      word: cleanWord,
      meaning: cleanMeaning || existing.meaning,
      unitId: entry.unitId,
      unitTitle: entry.unitTitle,
      contextSentence: entry.contextSentence || existing.contextSentence,
    };
    updated = [merged, ...current.filter((_, idx) => idx !== existingIdx)];
  } else {
    const created: VocabNoteEntry = {
      ...entry,
      word: cleanWord,
      meaning: cleanMeaning,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    updated = [created, ...current];
  }

  saveVocabNotes(updated);
  return updated;
}

export function updateVocabNote(
  id: string,
  word: string,
  meaning: string
): VocabNoteEntry[] {
  const cleanWord = word.trim();
  const cleanMeaning = meaning.trim();
  const updated = loadVocabNotes().map((n) =>
    n.id === id
      ? {
          ...n,
          word: cleanWord || n.word,
          meaning: cleanMeaning,
        }
      : n
  );
  saveVocabNotes(updated);
  return updated;
}

export function removeVocabNote(id: string): VocabNoteEntry[] {
  const updated = loadVocabNotes().filter((n) => n.id !== id);
  saveVocabNotes(updated);
  return updated;
}

export function exportLearningBackup(): string {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    session: loadDeviceSession(),
    progress: loadAllProgress(),
    mistakes: loadMistakes(),
    history: loadHistory(),
    vocabNotes: loadVocabNotes(),
  };
  return JSON.stringify(payload, null, 2);
}

export function importLearningBackup(jsonRaw: string): boolean {
  try {
    const data = JSON.parse(jsonRaw);
    if (!data || typeof data !== 'object') return false;

    if (data.session && typeof data.session === 'object') {
      localStorage.setItem(SESSION_KEY, JSON.stringify(data.session));
    }
    if (data.progress && typeof data.progress === 'object') {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(data.progress));
    }
    if (Array.isArray(data.mistakes)) {
      localStorage.setItem(MISTAKES_KEY, JSON.stringify(data.mistakes));
    }
    if (Array.isArray(data.history)) {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(data.history));
    }
    if (Array.isArray(data.vocabNotes)) {
      localStorage.setItem(VOCAB_NOTES_KEY, JSON.stringify(data.vocabNotes));
    }
    return true;
  } catch {
    return false;
  }
}
