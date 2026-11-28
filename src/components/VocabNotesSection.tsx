import { useMemo, useState } from 'react';
import { BookMarked, Check, Pencil, Search, Trash2, X } from 'lucide-react';
import { VocabNoteEntry } from '../types/dictation';

interface VocabNotesSectionProps {
  notes: VocabNoteEntry[];
  activeUnitId: string;
  onUpdate: (id: string, word: string, meaning: string) => void;
  onRemove: (id: string) => void;
}

export function VocabNotesSection({
  notes,
  activeUnitId,
  onUpdate,
  onRemove,
}: VocabNotesSectionProps) {
  const [query, setQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | 'current'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editWord, setEditWord] = useState('');
  const [editMeaning, setEditMeaning] = useState('');

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes.filter((n) => {
      if (unitFilter === 'current' && n.unitId !== activeUnitId) return false;
      if (!q) return true;
      return (
        n.word.toLowerCase().includes(q) ||
        n.meaning.toLowerCase().includes(q) ||
        n.contextSentence.toLowerCase().includes(q)
      );
    });
  }, [notes, query, unitFilter, activeUnitId]);

  const startEdit = (note: VocabNoteEntry) => {
    setEditingId(note.id);
    setEditWord(note.word);
    setEditMeaning(note.meaning);
  };

  const commitEdit = (id: string) => {
    if (!editWord.trim()) return;
    onUpdate(id, editWord, editMeaning);
    setEditingId(null);
  };

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
            <BookMarked className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              📒 Mục Từ vựng đã Note ({notes.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Bấm vào bất kỳ từ nào ở phần kết quả / transcript để note nhanh, tự động lưu trong trình duyệt.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs">
            <button
              type="button"
              onClick={() => setUnitFilter('all')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                unitFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Tất cả Units
            </button>
            <button
              type="button"
              onClick={() => setUnitFilter('current')}
              className={`px-2.5 py-1 rounded-md font-medium transition ${
                unitFilter === 'current'
                  ? 'bg-white text-indigo-700 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Unit đang học
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm từ hoặc nghĩa..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>
      </div>

      {filteredNotes.length === 0 ? (
        <p className="text-xs text-slate-400 py-2">
          {notes.length === 0
            ? 'Chưa có từ nào được note. Hãy nhập từ chưa biết ở thanh Note phía trên hoặc bấm trực tiếp vào từ trong kết quả.'
            : 'Không tìm thấy từ nào khớp với bộ lọc hiện tại.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-1">
          {filteredNotes.map((note) => {
            const isEditing = editingId === note.id;

            return (
              <div
                key={note.id}
                className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5 space-y-2 flex flex-col justify-between"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editWord}
                      onChange={(e) => setEditWord(e.target.value)}
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <input
                      type="text"
                      value={editMeaning}
                      onChange={(e) => setEditMeaning(e.target.value)}
                      placeholder="Nghĩa / ghi chú..."
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-slate-600 hover:bg-slate-200/70"
                      >
                        <X className="w-3.5 h-3.5" />
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={() => commitEdit(note.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-600 text-white hover:bg-amber-700"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Lưu
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          {note.word}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-amber-200 text-amber-800 font-medium">
                            {note.unitId.toUpperCase()}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEdit(note)}
                            title="Sửa note"
                            className="p-1 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-white"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onRemove(note.id)}
                            title="Xóa note"
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {note.meaning && (
                        <p className="text-xs text-slate-700 font-medium">
                          {note.meaning}
                        </p>
                      )}
                    </div>

                    {note.contextSentence && (
                      <p className="text-[11px] text-slate-500 italic border-t border-amber-200/60 pt-1.5 line-clamp-2">
                        “{note.contextSentence}”
                      </p>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
