import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Download,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { CAMBRIDGE_UNITS } from '../data/cambridgeUnits';
import { UnitProgress } from '../types/dictation';

interface LearningProgressSectionProps {
  activeUnitTitle: string;
  activeRecordingId: string;
  activeRecordingLabel: string;
  currentSentenceNumber: number;
  totalSentencesInRecording: number;
  progressMap: Record<string, UnitProgress>;
  vocabCount: number;
  mistakeCount: number;
  lastSavedAt: string;
  onJumpToRecording: (unitId: string, recordingId: string) => void;
  onResetRecording: (unitId: string, recordingId: string) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function LearningProgressSection({
  activeUnitTitle,
  activeRecordingId,
  activeRecordingLabel,
  currentSentenceNumber,
  totalSentencesInRecording,
  progressMap,
  vocabCount,
  mistakeCount,
  lastSavedAt,
  onJumpToRecording,
  onResetRecording,
  onExportBackup,
  onImportBackup,
}: LearningProgressSectionProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const stats = useMemo(() => {
    let totalCompletedSentences = 0;
    const touchedUnits = new Set<string>();
    const activeItems: Array<{
      unitId: string;
      unitTitle: string;
      recordingId: string;
      recordingLabel: string;
      completedCount: number;
      currentIndex: number;
      draftCount: number;
      updatedAt: string;
    }> = [];

    for (const unit of CAMBRIDGE_UNITS) {
      for (const rec of unit.recordings) {
        const prog = progressMap[rec.id];
        if (!prog) continue;
        const completedCount = prog.completedIds?.length ?? 0;
        const draftCount = Object.values(prog.sentenceInputs ?? {}).filter((v) =>
          v.trim()
        ).length;
        const hasActivity =
          completedCount > 0 || prog.currentIndex > 0 || draftCount > 0;

        if (hasActivity) {
          touchedUnits.add(unit.id);
          totalCompletedSentences += completedCount;
          activeItems.push({
            unitId: unit.id,
            unitTitle: unit.title,
            recordingId: rec.id,
            recordingLabel: rec.label,
            completedCount,
            currentIndex: prog.currentIndex,
            draftCount,
            updatedAt: prog.updatedAt,
          });
        }
      }
    }

    activeItems.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    return {
      totalCompletedSentences,
      touchedUnitsCount: touchedUnits.size,
      activeItems,
    };
  }, [progressMap]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onImportBackup(file);
    setStatusMessage(`Đã khôi phục dữ liệu từ ${file.name}`);
    e.target.value = '';
    window.setTimeout(() => setStatusMessage(null), 3000);
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center">
            <Activity className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              📊 Quá trình học trên máy này
            </h3>
            <p className="text-[11px] text-slate-500">
              Tự động lưu Unit, bài nghe, câu đang làm, bản nháp đang gõ và cài đặt riêng cho từng máy.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Đã lưu lúc{' '}
            {new Date(lastSavedAt).toLocaleTimeString('vi-VN', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </span>

          <button
            type="button"
            onClick={() => {
              onExportBackup();
              setStatusMessage('Đã tải file sao lưu tiến độ (.json)');
              window.setTimeout(() => setStatusMessage(null), 2500);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất tiến độ
          </button>

          <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition">
            <Upload className="w-3.5 h-3.5" />
            Khôi phục
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {statusMessage && (
        <div className="text-xs px-3 py-2 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
          {statusMessage}
        </div>
      )}

      {/* 4 Summary Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl bg-indigo-50/70 border border-indigo-200/80 p-3">
          <div className="text-[11px] text-indigo-700 font-medium">Đang học</div>
          <div className="text-xs sm:text-sm font-bold text-indigo-950 truncate mt-0.5">
            {activeUnitTitle}
          </div>
          <div className="text-[11px] text-indigo-700 mt-0.5">
            {activeRecordingLabel} · Câu {currentSentenceNumber}/
            {totalSentencesInRecording}
          </div>
        </div>

        <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/80 p-3">
          <div className="text-[11px] text-emerald-700 font-medium">
            Tổng câu hoàn thành
          </div>
          <div className="text-lg font-bold text-emerald-950 mt-0.5">
            {stats.totalCompletedSentences} câu
          </div>
          <div className="text-[11px] text-emerald-700">Trên toàn bộ 32 tracks</div>
        </div>

        <div className="rounded-xl bg-sky-50/70 border border-sky-200/80 p-3">
          <div className="text-[11px] text-sky-700 font-medium">Units đã học</div>
          <div className="text-lg font-bold text-sky-950 mt-0.5">
            {stats.touchedUnitsCount} / 25
          </div>
          <div className="text-[11px] text-sky-700">Units có tiến độ</div>
        </div>

        <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-3">
          <div className="text-[11px] text-amber-800 font-medium">
            Từ vựng &amp; lỗi
          </div>
          <div className="text-sm sm:text-base font-bold text-amber-950 mt-0.5">
            {vocabCount} note · {mistakeCount} lỗi
          </div>
          <div className="text-[11px] text-amber-800">Lưu riêng trên máy này</div>
        </div>
      </div>

      {/* Quick Resume List */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-600">
          Danh sách bài đang học trên máy này ({stats.activeItems.length})
        </div>
        {stats.activeItems.length === 0 ? (
          <p className="text-xs text-slate-400">
            Khi bạn gõ câu đầu tiên hoặc chuyển câu, phiên học sẽ tự động lưu lại ở đây để lần sau mở lại đúng chỗ.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
            {stats.activeItems.map((item) => {
              const isCurrent = item.recordingId === activeRecordingId;
              return (
                <div
                  key={item.recordingId}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 transition ${
                    isCurrent
                      ? 'border-indigo-300 bg-indigo-50/50'
                      : 'border-slate-200 bg-slate-50/50 hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {item.unitTitle}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium shrink-0">
                        {item.recordingLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Đang ở câu {item.currentIndex + 1} · Đã xong{' '}
                      <strong className="text-emerald-700">
                        {item.completedCount}
                      </strong>{' '}
                      câu
                      {item.draftCount > 0 ? ` · ${item.draftCount} bản nháp` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() =>
                          onJumpToRecording(item.unitId, item.recordingId)
                        }
                        title="Học tiếp bài này"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-700 transition"
                      >
                        Học tiếp
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onResetRecording(item.unitId, item.recordingId)
                      }
                      title="Làm lại bài này từ đầu"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-white transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
