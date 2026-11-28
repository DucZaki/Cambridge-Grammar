export interface SubtitleCue {
  id: number;
  start: number;
  end: number;
  text: string;
}

export type DiffStatus = 'correct' | 'given' | 'wrong' | 'missing';

export interface DiffToken {
  word: string;
  status: DiffStatus;
}

export interface DiffResult {
  tokens: DiffToken[];
  isExactMatch: boolean;
  accuracy: number;
  missedWords: string[];
  correctCount: number;
  totalWords: number;
}

export interface UnitRecording {
  id: string;
  label: string;
  trackNumber: number;
  audioUrl: string;
  srtUrl: string;
}

export interface CambridgeUnit {
  id: string;
  number: number;
  title: string;
  grammarFocus: string;
  recordings: UnitRecording[];
}

export interface MistakeEntry {
  word: string;
  count: number;
  lastSeen: string;
  unitId: string;
  exampleSentence: string;
}

export interface VocabNoteEntry {
  id: string;
  word: string;
  meaning: string;
  unitId: string;
  unitTitle: string;
  contextSentence: string;
  createdAt: string;
}

export interface PracticeSessionRecord {
  id: string;
  unitId: string;
  unitTitle: string;
  completedCount: number;
  totalCount: number;
  timestamp: string;
}

export interface UnitProgress {
  recordingId: string;
  unitId: string;
  currentIndex: number;
  completedIds: number[];
  sentenceInputs?: Record<number, string>;
  customSubtitleRaw?: string;
  youtubeUrl?: string;
  updatedAt: string;
}

export interface DeviceSession {
  activeUnitId: string;
  activeRecordingId: string;
  playbackRate: number;
  autoLoop: boolean;
  realtimeDiff: boolean;
  updatedAt: string;
}
