import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileAudio,
  FileText,
  History,
  Lightbulb,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Youtube,
} from 'lucide-react';
import { CAMBRIDGE_UNITS } from '../data/cambridgeUnits';
import {
  DiffResult,
  MistakeEntry,
  PracticeSessionRecord,
  SubtitleCue,
  VocabNoteEntry,
} from '../types/dictation';
import {
  extractYouTubeId,
  formatTime,
  parsePlainTranscript,
  parseSubtitle,
} from '../utils/subtitleParser';
import { compareDictation, getNextWordHint } from '../utils/diffChecker';
import { extractGivenHints } from '../utils/properNouns';
import {
  addHistoryEntry,
  addVocabNote,
  clearMistakes,
  exportLearningBackup,
  getUnitCompletedSentences,
  importLearningBackup,
  loadAllProgress,
  loadDeviceSession,
  loadHistory,
  loadMistakes,
  loadProgress,
  loadVocabNotes,
  recordMistakes,
  removeMistake,
  removeVocabNote,
  resetRecordingProgress,
  saveDeviceSession,
  saveProgress,
  saveSentenceDraft,
  updateVocabNote,
} from '../utils/storage';
import {
  YouTubeSegmentPlayer,
  YouTubeSegmentPlayerHandle,
} from './YouTubeSegmentPlayer';
import { VocabNotesSection } from './VocabNotesSection';
import { LearningProgressSection } from './LearningProgressSection';

const FALLBACK_CUES: SubtitleCue[] = [
  {
    id: 1,
    start: 0,
    end: 5,
    text: 'Loading subtitle track or upload your own SRT/VTT file to begin practicing.',
  },
];

type MediaSourceMode = 'cambridge' | 'local' | 'youtube';

export default function DictationPractice() {
  const initialSession = useMemo(() => loadDeviceSession(), []);
  const initialUnit = useMemo(
    () =>
      CAMBRIDGE_UNITS.find((u) => u.id === initialSession?.activeUnitId) ??
      CAMBRIDGE_UNITS[0],
    [initialSession]
  );
  const initialRecording = useMemo(
    () =>
      initialUnit.recordings.find(
        (r) => r.id === initialSession?.activeRecordingId
      ) ?? initialUnit.recordings[0],
    [initialUnit, initialSession]
  );

  const [unitId, setUnitId] = useState<string>(initialUnit.id);
  const [recordingId, setRecordingId] = useState<string>(initialRecording.id);
  const [cues, setCues] = useState<SubtitleCue[]>(FALLBACK_CUES);
  const [sourceMode, setSourceMode] = useState<MediaSourceMode>('cambridge');
  const [audioUrl, setAudioUrl] = useState<string | null>(initialRecording.audioUrl);
  const [localAudioName, setLocalAudioName] = useState<string | null>(null);
  const [localSubName, setLocalSubName] = useState<string | null>(null);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeId, setYoutubeId] = useState<string | null>(null);

  const [showTranscriptPaste, setShowTranscriptPaste] = useState(false);
  const [plainTranscript, setPlainTranscript] = useState('');
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);

  // Practice state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<number[]>([]);
  const [userInput, setUserInput] = useState('');
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [showAnswer, setShowAnswer] = useState(false);
  const [realtimeDiff, setRealtimeDiff] = useState<boolean>(
    initialSession?.realtimeDiff ?? false
  );

  // Audio playback controls (play once per sentence by default; Ctrl replays)
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoLoop, setAutoLoop] = useState<boolean>(
    initialSession?.autoLoop ?? false
  );
  const [playbackRate, setPlaybackRate] = useState<number>(
    initialSession?.playbackRate ?? 1
  );

  // LocalStorage records
  const [progressMap, setProgressMap] = useState(() => loadAllProgress());
  const [mistakes, setMistakes] = useState<MistakeEntry[]>(() => loadMistakes());
  const [history, setHistory] = useState<PracticeSessionRecord[]>(() => loadHistory());
  const [vocabNotes, setVocabNotes] = useState<VocabNoteEntry[]>(() => loadVocabNotes());
  const [lastSavedAt, setLastSavedAt] = useState<string>(
    initialSession?.updatedAt ?? new Date().toISOString()
  );
  const [noteWord, setNoteWord] = useState('');
  const [noteMeaning, setNoteMeaning] = useState('');
  const [noteSavedNotice, setNoteSavedNotice] = useState<string | null>(null);
  const [activeBottomTab, setActiveBottomTab] = useState<'mistakes' | 'history'>('mistakes');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YouTubeSegmentPlayerHandle | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const noteMeaningRef = useRef<HTMLInputElement | null>(null);
  const ctrlUsedWithOtherKey = useRef(false);

  const activeUnit = useMemo(
    () => CAMBRIDGE_UNITS.find((u) => u.id === unitId) ?? CAMBRIDGE_UNITS[0],
    [unitId]
  );

  const activeRecording = useMemo(
    () =>
      activeUnit.recordings.find((r) => r.id === recordingId) ??
      activeUnit.recordings[0],
    [activeUnit, recordingId]
  );

  const currentCue = cues[currentIndex];
  const isCurrentSolved = Boolean(diffResult?.isExactMatch);
  const givenHints = useMemo(
    () => (currentCue ? extractGivenHints(currentCue.text) : []),
    [currentCue]
  );

  const handleClickWordToNote = (rawWord: string) => {
    const cleaned = rawWord.replace(/^[^A-Za-z0-9'’-]+|[^A-Za-z0-9'’-]+$/g, '');
    if (!cleaned) return;
    setNoteWord(cleaned);
    setNoteSavedNotice(null);
    noteMeaningRef.current?.focus();
  };

  const handleQuickSaveNote = () => {
    const clean = noteWord.trim();
    if (!clean) return;
    const updated = addVocabNote({
      word: clean,
      meaning: noteMeaning.trim(),
      unitId: activeUnit.id,
      unitTitle: activeUnit.title,
      contextSentence: currentCue?.text ?? '',
    });
    setVocabNotes(updated);
    setNoteWord('');
    setNoteMeaning('');
    setNoteSavedNotice(`Đã lưu "${clean}" vào mục Từ vựng đã Note`);
    window.setTimeout(() => setNoteSavedNotice(null), 2500);
  };

  // Revoke object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const handleSelectUnit = (nextUnitId: string) => {
    const nextUnit = CAMBRIDGE_UNITS.find((u) => u.id === nextUnitId);
    setUnitId(nextUnitId);
    if (nextUnit && nextUnit.recordings.length > 0) {
      setRecordingId(nextUnit.recordings[0].id);
    }
  };

  // Load recording audio + subtitle + saved progress from LocalStorage
  useEffect(() => {
    let cancelled = false;
    if (loopTimerRef.current) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    setIsPlaying(false);
    setUserInput('');
    setDiffResult(null);
    setShowAnswer(false);
    setMediaNotice(null);

    const saved = loadProgress(activeRecording.id);

    async function initRecording() {
      let nextCues: SubtitleCue[] = FALLBACK_CUES;
      let nextSource: MediaSourceMode = 'cambridge';
      let nextAudio: string | null = activeRecording.audioUrl;
      let nextYtId: string | null = null;

      if (saved?.customSubtitleRaw) {
        const parsedCustom = parseSubtitle(saved.customSubtitleRaw);
        if (parsedCustom.length > 0) {
          nextCues = parsedCustom;
          setLocalSubName('Phụ đề đã lưu');
        }
      } else {
        setLocalSubName(null);
      }

      if (saved?.youtubeUrl) {
        const parsedYt = extractYouTubeId(saved.youtubeUrl);
        if (parsedYt) {
          nextYtId = parsedYt;
          nextSource = 'youtube';
          nextAudio = null;
          setYoutubeInput(saved.youtubeUrl);
        }
      } else {
        setYoutubeInput('');
      }

      if (!saved?.customSubtitleRaw) {
        try {
          const res = await fetch(activeRecording.srtUrl);
          if (res.ok) {
            const srtText = await res.text();
            const parsed = parseSubtitle(srtText);
            if (parsed.length > 0) {
              nextCues = parsed;
            }
          }
        } catch {
          // Keep fallback cues if fetch fails
        }
      }

      if (cancelled) return;

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setLocalAudioName(null);
      setCues(nextCues);
      setAudioUrl(nextAudio);
      setYoutubeId(nextYtId);
      setSourceMode(nextSource);

      const latestSaved = loadProgress(activeRecording.id);
      const restoredIdx = latestSaved
        ? Math.min(latestSaved.currentIndex, Math.max(0, nextCues.length - 1))
        : 0;
      const restoredCompleted = latestSaved?.completedIds ?? [];
      const targetCue = nextCues[restoredIdx];
      const restoredInput =
        (targetCue && latestSaved?.sentenceInputs?.[targetCue.id]) ?? '';

      setCurrentIndex(restoredIdx);
      setCompletedIds(restoredCompleted);
      setUserInput(restoredInput);

      if (
        targetCue &&
        restoredCompleted.includes(targetCue.id) &&
        restoredInput.trim()
      ) {
        setDiffResult(compareDictation(restoredInput, targetCue.text));
      } else {
        setDiffResult(null);
      }
    }

    initRecording();
    return () => {
      cancelled = true;
    };
  }, [activeRecording]);

  // Persist active device session automatically whenever unit/recording/preferences change
  useEffect(() => {
    const savedSession = saveDeviceSession({
      activeUnitId: unitId,
      activeRecordingId: activeRecording.id,
      playbackRate,
      autoLoop,
      realtimeDiff,
    });
    setLastSavedAt(savedSession.updatedAt);
  }, [unitId, activeRecording.id, playbackRate, autoLoop, realtimeDiff]);

  const stopPlayback = useCallback(() => {
    if (loopTimerRef.current) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    ytPlayerRef.current?.pause();
    setIsPlaying(false);
  }, []);

  const playCurrentSentence = useCallback(() => {
    if (!currentCue) return;
    if (loopTimerRef.current) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }

    if (sourceMode === 'youtube' && youtubeId) {
      ytPlayerRef.current?.playSegment(currentCue.start, currentCue.end, playbackRate);
      return;
    }

    const audio = audioRef.current;
    if (audio && audioUrl) {
      audio.playbackRate = playbackRate;
      audio.currentTime = currentCue.start;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [currentCue, sourceMode, youtubeId, audioUrl, playbackRate]);

  const scheduleAutoLoopIfNeeded = useCallback(() => {
    if (autoLoop && !isCurrentSolved) {
      loopTimerRef.current = window.setTimeout(() => {
        playCurrentSentence();
      }, 750);
    }
  }, [autoLoop, isCurrentSolved, playCurrentSentence]);

  // High-precision segment monitor for HTML5 Audio
  useEffect(() => {
    if (sourceMode === 'youtube') return;
    const audio = audioRef.current;
    if (!audio || !currentCue || !isPlaying) return;

    const interval = window.setInterval(() => {
      if (audio.currentTime >= currentCue.end) {
        audio.pause();
        setIsPlaying(false);
        scheduleAutoLoopIfNeeded();
      }
    }, 50);

    return () => {
      window.clearInterval(interval);
    };
  }, [sourceMode, currentCue, isPlaying, scheduleAutoLoopIfNeeded]);

  // Keep playback rate synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
    if (sourceMode === 'youtube') {
      ytPlayerRef.current?.setRate(playbackRate);
    }
  }, [playbackRate, sourceMode]);

  const persistRecordingState = useCallback(
    (
      nextIndex: number,
      nextCompleted: number[],
      extra?: {
        customSubtitleRaw?: string;
        youtubeUrl?: string;
        sentenceInputs?: Record<number, string>;
      }
    ) => {
      const prev = loadProgress(activeRecording.id);
      const now = new Date().toISOString();
      saveProgress({
        recordingId: activeRecording.id,
        unitId,
        currentIndex: nextIndex,
        completedIds: nextCompleted,
        sentenceInputs: extra?.sentenceInputs ?? prev?.sentenceInputs,
        customSubtitleRaw: extra?.customSubtitleRaw ?? prev?.customSubtitleRaw,
        youtubeUrl: extra?.youtubeUrl ?? prev?.youtubeUrl,
        updatedAt: now,
      });
      setProgressMap(loadAllProgress());
      setLastSavedAt(now);
    },
    [activeRecording.id, unitId]
  );

  // Upload handlers
  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPlayback();

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    objectUrlRef.current = url;

    setYoutubeId(null);
    setSourceMode('local');
    setAudioUrl(url);
    setLocalAudioName(file.name);
    setMediaNotice(`Đã nạp file audio từ máy: ${file.name}`);
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopPlayback();

    const text = await file.text();
    const parsed = parseSubtitle(text);
    if (parsed.length === 0) {
      setMediaNotice('Không đọc được phụ đề. Hãy kiểm tra định dạng .srt hoặc .vtt.');
      return;
    }

    setCues(parsed);
    setCurrentIndex(0);
    setCompletedIds([]);
    setUserInput('');
    setDiffResult(null);
    setShowAnswer(false);
    setLocalSubName(file.name);
    persistRecordingState(0, [], { customSubtitleRaw: text });
    setMediaNotice(`Đã cắt ${parsed.length} câu từ phụ đề ${file.name}`);
  };

  const handleLoadYouTube = () => {
    const id = extractYouTubeId(youtubeInput);
    if (!id) {
      setMediaNotice('Link YouTube không hợp lệ. Ví dụ: https://www.youtube.com/watch?v=...');
      return;
    }
    stopPlayback();
    setAudioUrl(null);
    setYoutubeId(id);
    setSourceMode('youtube');
    persistRecordingState(currentIndex, completedIds, { youtubeUrl: youtubeInput.trim() });
    setMediaNotice('Đã nhúng video YouTube. Bạn có thể dùng phụ đề sẵn có hoặc tải file .srt/.vtt riêng.');
  };

  const handleRestoreCambridgeAudio = async () => {
    stopPlayback();
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setLocalAudioName(null);
    setLocalSubName(null);
    setYoutubeId(null);
    setYoutubeInput('');
    setSourceMode('cambridge');
    setAudioUrl(activeRecording.audioUrl);

    try {
      const res = await fetch(activeRecording.srtUrl);
      if (res.ok) {
        const srtText = await res.text();
        const parsed = parseSubtitle(srtText);
        if (parsed.length > 0) {
          setCues(parsed);
          setCurrentIndex(0);
          setUserInput('');
          setDiffResult(null);
          setShowAnswer(false);
        }
      }
    } catch {
      // Ignore
    }
    saveProgress({
      recordingId: activeRecording.id,
      unitId,
      currentIndex: 0,
      completedIds,
      updatedAt: new Date().toISOString(),
    });
    setProgressMap(loadAllProgress());
    setMediaNotice(`Đã khôi phục audio gốc ${activeRecording.label}.`);
  };

  const handleApplyPlainTranscript = () => {
    const parsed = parsePlainTranscript(plainTranscript);
    if (parsed.length === 0) {
      setMediaNotice('Vui lòng nhập ít nhất 1 dòng transcript.');
      return;
    }
    stopPlayback();
    setCues(parsed);
    setCurrentIndex(0);
    setCompletedIds([]);
    setUserInput('');
    setDiffResult(null);
    setShowAnswer(false);
    setShowTranscriptPaste(false);
    setLocalSubName('Transcript dán thủ công');
    setMediaNotice(`Đã tạo ${parsed.length} câu từ transcript (ước lượng 6s/câu).`);
  };

  // Evaluation
  const handleCheck = useCallback(() => {
    if (!currentCue) return;
    const result = compareDictation(userInput, currentCue.text);
    setDiffResult(result);

    const prev = loadProgress(activeRecording.id);
    const updatedInputs = {
      ...(prev?.sentenceInputs ?? {}),
      ...(userInput ? { [currentCue.id]: userInput } : {}),
    };

    if (result.isExactMatch) {
      if (loopTimerRef.current) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      const nextCompleted = Array.from(new Set([...completedIds, currentCue.id]));
      setCompletedIds(nextCompleted);
      persistRecordingState(currentIndex, nextCompleted, {
        sentenceInputs: updatedInputs,
      });

      const updatedHistory = addHistoryEntry({
        unitId,
        unitTitle: `${activeUnit.title} (${activeRecording.label})`,
        completedCount: nextCompleted.length,
        totalCount: cues.length,
      });
      setHistory(updatedHistory);
    } else {
      persistRecordingState(currentIndex, completedIds, {
        sentenceInputs: updatedInputs,
      });
      if (result.missedWords.length > 0) {
        const updated = recordMistakes(result.missedWords, unitId, currentCue.text);
        setMistakes(updated);
      }
    }
  }, [
    currentCue,
    userInput,
    completedIds,
    persistRecordingState,
    currentIndex,
    unitId,
    activeUnit.title,
    activeRecording.id,
    activeRecording.label,
    cues.length,
  ]);

  const handleHint = () => {
    if (!currentCue) return;
    const hinted = getNextWordHint(userInput, currentCue.text);
    setUserInput(hinted);
    const nextMap = saveSentenceDraft(
      activeRecording.id,
      unitId,
      currentIndex,
      currentCue.id,
      hinted
    );
    setProgressMap(nextMap);
    setLastSavedAt(new Date().toISOString());
    if (realtimeDiff) {
      setDiffResult(compareDictation(hinted, currentCue.text));
    }
    inputRef.current?.focus();
  };

  const goToSentence = useCallback(
    (nextIdx: number, autoPlayNext = false) => {
      if (nextIdx < 0 || nextIdx >= cues.length) return;
      stopPlayback();
      const nextCue = cues[nextIdx];
      const latestSaved = loadProgress(activeRecording.id);
      const savedInput =
        (nextCue && latestSaved?.sentenceInputs?.[nextCue.id]) ?? '';

      setCurrentIndex(nextIdx);
      setUserInput(savedInput);
      if (nextCue && completedIds.includes(nextCue.id) && savedInput.trim()) {
        setDiffResult(compareDictation(savedInput, nextCue.text));
      } else {
        setDiffResult(null);
      }
      setShowAnswer(false);
      persistRecordingState(nextIdx, completedIds);

      window.setTimeout(() => {
        inputRef.current?.focus();
        if (autoPlayNext) {
          if (!nextCue) return;
          if (sourceMode === 'youtube' && youtubeId) {
            ytPlayerRef.current?.playSegment(nextCue.start, nextCue.end, playbackRate);
          } else if (audioRef.current && audioUrl) {
            audioRef.current.playbackRate = playbackRate;
            audioRef.current.currentTime = nextCue.start;
            audioRef.current
              .play()
              .then(() => setIsPlaying(true))
              .catch(() => {});
          }
        }
      }, 60);
    },
    [
      cues,
      stopPlayback,
      activeRecording.id,
      persistRecordingState,
      completedIds,
      sourceMode,
      youtubeId,
      playbackRate,
      audioUrl,
    ]
  );

  // Global standalone Control key -> Replay current sentence (preserves Ctrl+C/V/A)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Control' && e.ctrlKey) {
        ctrlUsedWithOtherKey.current = true;
      }
      if (e.key === 'Control') {
        ctrlUsedWithOtherKey.current = false;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Control' && !ctrlUsedWithOtherKey.current) {
        e.preventDefault();
        playCurrentSentence();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [playCurrentSentence]);

  const handleInputChange = (val: string) => {
    setUserInput(val);
    if (currentCue) {
      const nextMap = saveSentenceDraft(
        activeRecording.id,
        unitId,
        currentIndex,
        currentCue.id,
        val
      );
      setProgressMap(nextMap);
      setLastSavedAt(new Date().toISOString());
    }
    if (realtimeDiff && currentCue) {
      setDiffResult(compareDictation(val, currentCue.text));
    }
  };

  const handleJumpToRecording = (targetUnitId: string, targetRecId: string) => {
    stopPlayback();
    setUnitId(targetUnitId);
    setRecordingId(targetRecId);
  };

  const handleResetRecording = (targetUnitId: string, targetRecId: string) => {
    const nextMap = resetRecordingProgress(targetRecId, targetUnitId);
    setProgressMap(nextMap);
    setLastSavedAt(new Date().toISOString());
    if (targetRecId === activeRecording.id) {
      setCurrentIndex(0);
      setCompletedIds([]);
      setUserInput('');
      setDiffResult(null);
      setShowAnswer(false);
    }
  };

  const handleExportBackup = () => {
    const json = exportLearningBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cambridge-grammar-progress-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File) => {
    const text = await file.text();
    if (!importLearningBackup(text)) {
      setMediaNotice('File sao lưu không hợp lệ.');
      return;
    }
    const nextSession = loadDeviceSession();
    const nextProgress = loadAllProgress();
    setProgressMap(nextProgress);
    setMistakes(loadMistakes());
    setHistory(loadHistory());
    setVocabNotes(loadVocabNotes());
    if (nextSession) {
      setUnitId(nextSession.activeUnitId);
      setRecordingId(nextSession.activeRecordingId);
      setPlaybackRate(nextSession.playbackRate);
      setAutoLoop(nextSession.autoLoop);
      setRealtimeDiff(nextSession.realtimeDiff);
    }
    setLastSavedAt(new Date().toISOString());
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (isCurrentSolved) {
        if (currentIndex < cues.length - 1) {
          goToSentence(currentIndex + 1, true);
        }
      } else {
        handleCheck();
      }
    }
  };

  const progressPercent =
    cues.length === 0 ? 0 : Math.round((completedIds.length / cues.length) * 100);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                Cambridge Grammar for IELTS — Dictation Studio
              </h1>
              <p className="text-xs text-slate-500">
                Đầy đủ 25 Units (32 bài nghe gốc) · Nhấn{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px] font-mono">
                  Ctrl
                </kbd>{' '}
                nghe lại ·{' '}
                <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded text-[11px] font-mono">
                  Enter
                </kbd>{' '}
                kiểm tra / câu tiếp
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 font-medium border border-indigo-200">
              {sourceMode === 'cambridge' && `Audio gốc Cambridge — ${activeRecording.label}`}
              {sourceMode === 'local' && `MP3: ${localAudioName ?? 'File máy'}`}
              {sourceMode === 'youtube' && 'Nguồn: YouTube'}
            </span>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar: 25 Units of Cambridge Grammar for IELTS */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                25 Units — Cambridge Grammar
              </span>
              <span className="text-[11px] text-slate-400">32 Tracks</span>
            </div>
            <div className="max-h-[460px] lg:max-h-[680px] overflow-y-auto divide-y divide-slate-100">
              {CAMBRIDGE_UNITS.map((unit) => {
                const isActive = unit.id === unitId;
                const doneCount = getUnitCompletedSentences(progressMap, unit);

                return (
                  <button
                    key={unit.id}
                    onClick={() => handleSelectUnit(unit.id)}
                    className={`w-full text-left px-4 py-3 transition flex items-start justify-between gap-2 ${
                      isActive
                        ? 'bg-indigo-50/90 border-l-4 border-l-indigo-600'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-sm font-semibold truncate ${
                            isActive ? 'text-indigo-900' : 'text-slate-800'
                          }`}
                        >
                          {unit.title}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {unit.grammarFocus}
                      </p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                          {unit.recordings.length} bài nghe
                        </span>
                        {doneCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-medium">
                            Đã xong {doneCount} câu
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main Studio */}
        <main className="lg:col-span-8 xl:col-span-9 space-y-5">
          {/* Media & Subtitle Card */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">{activeUnit.title}</h2>
                <p className="text-xs text-slate-500">{activeUnit.grammarFocus}</p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {sourceMode !== 'cambridge' && (
                  <button
                    onClick={handleRestoreCambridgeAudio}
                    className="text-xs font-medium text-emerald-700 hover:text-emerald-800 underline underline-offset-2"
                  >
                    Quay lại audio gốc Cambridge
                  </button>
                )}
                <button
                  onClick={() => setShowTranscriptPaste((s) => !s)}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 underline underline-offset-2"
                >
                  {showTranscriptPaste ? 'Đóng nhập transcript' : 'Dán transcript thủ công'}
                </button>
              </div>
            </div>

            {/* Recording Tabs for Units with multiple parts (e.g. 1a / 1b) */}
            {activeUnit.recordings.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-medium text-slate-500 mr-1">
                  Chọn bài nghe:
                </span>
                {activeUnit.recordings.map((recItem) => {
                  const isRecActive = recItem.id === activeRecording.id;
                  const recDone = progressMap[recItem.id]?.completedIds.length ?? 0;
                  return (
                    <button
                      key={recItem.id}
                      onClick={() => setRecordingId(recItem.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                        isRecActive
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      <span>{recItem.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                          isRecActive
                            ? 'bg-indigo-500 text-white'
                            : 'bg-white text-slate-500'
                        }`}
                      >
                        Track {String(recItem.trackNumber).padStart(2, '0')}
                      </span>
                      {recDone > 0 && (
                        <span
                          className={`text-[10px] font-bold ${
                            isRecActive ? 'text-emerald-200' : 'text-emerald-600'
                          }`}
                        >
                          ✓{recDone}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/30 cursor-pointer transition">
                <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <FileAudio className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800">
                    Tải file Audio khác (.mp3 / .wav)
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {localAudioName ??
                      `Đang phát: ${activeRecording.label} (Track ${String(
                        activeRecording.trackNumber
                      ).padStart(2, '0')})`}
                  </div>
                </div>
                <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleAudioUpload}
                  className="hidden"
                />
              </label>

              <label className="flex items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 hover:border-emerald-400 hover:bg-emerald-50/30 cursor-pointer transition">
                <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-800">
                    Tải file phụ đề riêng (.srt / .vtt)
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {localSubName ?? `Đang dùng phụ đề tự động (${activeRecording.id}.srt)`}
                  </div>
                </div>
                <Upload className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="file"
                  accept=".srt,.vtt"
                  onChange={handleSubtitleUpload}
                  className="hidden"
                />
              </label>
            </div>

            {/* YouTube Embed Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Youtube className="w-4 h-4 text-rose-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={youtubeInput}
                  onChange={(e) => setYoutubeInput(e.target.value)}
                  placeholder="Hoặc dán link YouTube khác cho bài nghe này..."
                  className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                onClick={handleLoadYouTube}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition shrink-0"
              >
                Nhúng YouTube
              </button>
            </div>

            {showTranscriptPaste && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-xs text-slate-600">
                  Mỗi dòng sẽ được tách thành 1 câu luyện tập:
                </p>
                <textarea
                  rows={4}
                  value={plainTranscript}
                  onChange={(e) => setPlainTranscript(e.target.value)}
                  placeholder="Dán nội dung bài nghe vào đây (mỗi câu một dòng)..."
                  className="w-full rounded-lg border border-slate-300 p-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex justify-end">
                  <button
                    onClick={handleApplyPlainTranscript}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
                  >
                    Tạo danh sách câu
                  </button>
                </div>
              </div>
            )}

            {mediaNotice && (
              <div className="text-xs px-3 py-2 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200">
                {mediaNotice}
              </div>
            )}

            {/* Native HTML5 Audio or YouTube Segment Player */}
            {sourceMode !== 'youtube' && audioUrl && (
              <audio
                ref={audioRef}
                src={audioUrl}
                controls
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                className="w-full h-10"
              />
            )}

            {sourceMode === 'youtube' && youtubeId && (
              <YouTubeSegmentPlayer
                ref={ytPlayerRef}
                videoId={youtubeId}
                onPlayStateChange={setIsPlaying}
                onSegmentEnd={scheduleAutoLoopIfNeeded}
              />
            )}
          </section>

          {/* Dictation Workspace */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            {/* Top Status & Options */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200">
                  Câu {currentIndex + 1} / {cues.length}
                </span>
                {currentCue && (
                  <span className="text-xs font-mono text-slate-500">
                    {formatTime(currentCue.start)} → {formatTime(currentCue.end)}
                  </span>
                )}
                <span className="text-xs font-medium text-emerald-700">
                  Hoàn thành: {progressPercent}%
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoLoop}
                    onChange={(e) => setAutoLoop(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <Repeat className="w-3.5 h-3.5 text-slate-500" />
                  Lặp tự động
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={realtimeDiff}
                    onChange={(e) => setRealtimeDiff(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500"
                  />
                  <Sparkles className="w-3.5 h-3.5 text-slate-500" />
                  Chấm real-time
                </label>

                <div className="flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-slate-500" />
                  <select
                    aria-label="Tốc độ phát"
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(Number(e.target.value))}
                    className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white"
                  >
                    <option value={0.75}>0.75x</option>
                    <option value={0.9}>0.9x</option>
                    <option value={1}>1.0x</option>
                    <option value={1.25}>1.25x</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Progress Bar + Sentence Jump Pills */}
            <div className="space-y-2.5">
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-indigo-600 transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                {cues.map((cue, idx) => {
                  const done = completedIds.includes(cue.id);
                  const active = idx === currentIndex;
                  return (
                    <button
                      key={cue.id}
                      onClick={() => goToSentence(idx)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 ${
                        active
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : done
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {done && <CheckCircle2 className="w-3 h-3" />}
                      {idx + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Playback & Navigation Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={isPlaying ? stopPlayback : playCurrentSentence}
                disabled={!audioUrl && !youtubeId}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700 disabled:opacity-40 transition shadow-sm"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4" />
                    Tạm dừng
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Nghe câu này (Ctrl)
                  </>
                )}
              </button>

              <button
                onClick={playCurrentSentence}
                disabled={!audioUrl && !youtubeId}
                title="Phát lại từ đầu câu"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <RotateCcw className="w-4 h-4" />
                Nghe lại
              </button>

              <button
                onClick={() => goToSentence(currentIndex - 1)}
                disabled={currentIndex === 0}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
                Trước
              </button>

              <button
                onClick={() => goToSentence(currentIndex + 1)}
                disabled={currentIndex === cues.length - 1}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 text-sm text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                Tiếp
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="ml-auto flex items-center gap-2">
                <button
                  onClick={handleHint}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs sm:text-sm font-medium hover:bg-amber-100 transition"
                >
                  <Lightbulb className="w-4 h-4" />
                  Gợi ý 1 từ
                </button>

                <button
                  onClick={() => setShowAnswer((s) => !s)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-600 hover:bg-slate-100 transition"
                >
                  {showAnswer ? (
                    <>
                      <EyeOff className="w-4 h-4" />
                      Ẩn đáp án
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" />
                      Hiện đáp án
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Pre-given Proper Nouns / Places / Spelled Names */}
            {givenHints.length > 0 && (
              <div className="p-3 rounded-xl bg-sky-50/80 border border-sky-200 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-sky-900">
                  📌 Từ cho sẵn (tên riêng / địa danh — không cần gõ cũng tính đúng):
                </span>
                {givenHints.map((hint) => (
                  <button
                    key={hint}
                    type="button"
                    onClick={() => {
                      setUserInput((prev) =>
                        prev.trim() ? `${prev.trim()} ${hint}` : hint
                      );
                      inputRef.current?.focus();
                    }}
                    title="Bấm để chèn nhanh vào ô gõ"
                    className="px-2.5 py-0.5 rounded-full bg-white text-sky-800 border border-sky-300 text-xs font-semibold hover:bg-sky-100 transition"
                  >
                    {hint}
                  </button>
                ))}
              </div>
            )}

            {/* Dictation Input Area */}
            <div className="space-y-3">
              <textarea
                ref={inputRef}
                rows={3}
                value={userInput}
                onChange={(e) => handleInputChange(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder="Nghe câu hiện tại (mỗi câu phát 1 lần, bấm Ctrl để nghe lại) và gõ nội dung nghe được (không bắt lỗi dấu chấm/phẩy hay viết tắt)..."
                spellCheck={false}
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 p-4 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/40"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  onClick={
                    isCurrentSolved
                      ? () => goToSentence(currentIndex + 1, true)
                      : handleCheck
                  }
                  disabled={isCurrentSolved && currentIndex === cues.length - 1}
                  className={`px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition shadow-sm ${
                    isCurrentSolved
                      ? 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-500'
                      : 'bg-slate-900 hover:bg-slate-800'
                  }`}
                >
                  {isCurrentSolved
                    ? currentIndex === cues.length - 1
                      ? 'Hoàn thành câu cuối cùng!'
                      : 'Chính xác! Sang câu tiếp (Enter)'
                    : 'Kiểm tra (Enter)'}
                </button>

                {diffResult && (
                  <div className="flex items-center gap-3 text-sm">
                    <span className="text-slate-600">
                      Đúng{' '}
                      <strong className="text-slate-900">
                        {diffResult.correctCount}/{diffResult.totalWords}
                      </strong>{' '}
                      từ
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-bold text-xs ${
                        diffResult.isExactMatch
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {diffResult.accuracy}%
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Word-level Diff Viewer */}
            {diffResult && (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>Kết quả so sánh từng từ (bấm vào từ để Note từ vựng):</span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-emerald-200 inline-block" /> Đúng
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-sky-200 inline-block" /> Từ cho sẵn
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-rose-200 inline-block" /> Gõ sai / dư
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-200 inline-block" /> Từ còn thiếu
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-base leading-relaxed pt-1">
                  {diffResult.tokens.map((t, idx) => {
                    if (t.status === 'correct') {
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleClickWordToNote(t.word)}
                          title="Bấm để note từ này"
                          className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-medium hover:ring-2 hover:ring-amber-400 transition"
                        >
                          {t.word}
                        </button>
                      );
                    }
                    if (t.status === 'given') {
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleClickWordToNote(t.word)}
                          title="Tên riêng / địa danh cho sẵn (bấm để note)"
                          className="px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-200 font-medium hover:ring-2 hover:ring-amber-400 transition"
                        >
                          {t.word}
                        </button>
                      );
                    }
                    if (t.status === 'wrong') {
                      return (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-700 line-through"
                          title="Từ bạn gõ chưa khớp"
                        >
                          {t.word}
                        </span>
                      );
                    }
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => showAnswer && handleClickWordToNote(t.word)}
                        className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 font-mono text-sm"
                        title={showAnswer ? 'Bấm để note từ này' : 'Từ bị thiếu'}
                      >
                        {showAnswer
                          ? t.word
                          : `${t.word[0] ?? ''}${'_'.repeat(Math.max(2, t.word.length - 1))}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Transcript Reveal (words clickable to note) */}
            {showAnswer && currentCue && (
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-950 text-sm space-y-1.5">
                <div className="font-semibold text-xs text-indigo-700">
                  Transcript gốc (bấm vào từ bất kỳ để note):
                </div>
                <div className="flex flex-wrap gap-1 leading-relaxed">
                  {currentCue.text.split(/\s+/).map((w, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleClickWordToNote(w)}
                      className="px-1 rounded hover:bg-indigo-200/70 transition cursor-pointer"
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Note Bar */}
            <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <BookmarkPlus className="w-4 h-4 text-amber-700" />
                  Note nhanh từ chưa biết
                </span>
                {noteSavedNotice && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {noteSavedNotice}
                  </span>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={noteWord}
                  onChange={(e) => setNoteWord(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickSaveNote();
                    }
                  }}
                  placeholder="Từ / cụm từ chưa biết..."
                  className="sm:w-52 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <input
                  ref={noteMeaningRef}
                  type="text"
                  value={noteMeaning}
                  onChange={(e) => setNoteMeaning(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickSaveNote();
                    }
                  }}
                  placeholder="Nghĩa hoặc ghi chú của bạn..."
                  className="flex-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400"
                />
                <button
                  type="button"
                  onClick={handleQuickSaveNote}
                  disabled={!noteWord.trim()}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 text-white text-xs sm:text-sm font-semibold hover:bg-amber-700 disabled:opacity-40 transition shrink-0"
                >
                  + Lưu từ
                </button>
              </div>
            </div>
          </section>

          {/* Dedicated Vocabulary Notes Section */}
          <VocabNotesSection
            notes={vocabNotes}
            activeUnitId={activeUnit.id}
            onUpdate={(id, w, m) => setVocabNotes(updateVocabNote(id, w, m))}
            onRemove={(id) => setVocabNotes(removeVocabNote(id))}
          />

          {/* Dedicated Per-Device Learning Session & Progress Section */}
          <LearningProgressSection
            activeUnitTitle={activeUnit.title}
            activeRecordingId={activeRecording.id}
            activeRecordingLabel={activeRecording.label}
            currentSentenceNumber={currentIndex + 1}
            totalSentencesInRecording={cues.length}
            progressMap={progressMap}
            vocabCount={vocabNotes.length}
            mistakeCount={mistakes.length}
            lastSavedAt={lastSavedAt}
            onJumpToRecording={handleJumpToRecording}
            onResetRecording={handleResetRecording}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />

          {/* Bottom Panel: Mistake Bank & Practice History */}
          <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setActiveBottomTab('mistakes')}
                  className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                    activeBottomTab === 'mistakes'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Kho từ hay gõ sai ({mistakes.length})
                </button>
                <button
                  onClick={() => setActiveBottomTab('history')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition ${
                    activeBottomTab === 'history'
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  Lịch sử luyện tập ({history.length})
                </button>
              </div>

              {activeBottomTab === 'mistakes' && mistakes.length > 0 && (
                <button
                  onClick={() => setMistakes(clearMistakes())}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa tất cả
                </button>
              )}
            </div>

            {activeBottomTab === 'mistakes' ? (
              mistakes.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  Chưa có từ sai nào được ghi nhận. Khi bạn bấm Kiểm tra mà gõ thiếu hoặc sai từ, từ đó sẽ tự động lưu vào đây để ôn lại.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {mistakes.slice(0, 30).map((m) => (
                    <span
                      key={m.word}
                      title={`Unit: ${m.unitId}\nCâu mẫu: ${m.exampleSentence}`}
                      className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200"
                    >
                      <span className="font-semibold">{m.word}</span>
                      <span className="text-[11px] px-1.5 py-0.2 rounded-full bg-rose-200/70 text-rose-900 font-bold">
                        ×{m.count}
                      </span>
                      <button
                        onClick={() => setMistakes(removeMistake(m.word))}
                        title="Đã thuộc từ này"
                        className="ml-0.5 text-rose-400 hover:text-rose-700"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )
            ) : history.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">
                Chưa có lịch sử hoàn thành câu nào. Hãy hoàn thành câu đầu tiên để lưu vào LocalStorage.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                {history.map((item) => (
                  <div
                    key={item.id}
                    className="py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-800">
                        {item.unitTitle}
                      </span>
                      <span className="ml-2 text-emerald-700 font-medium">
                        ({item.completedCount}/{item.totalCount} câu)
                      </span>
                    </div>
                    <span className="text-slate-400">
                      {new Date(item.timestamp).toLocaleString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
