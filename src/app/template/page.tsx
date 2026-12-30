'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LayoutTemplate, Pencil, Plus, Trash2, Check } from 'lucide-react';
import { Division, ScheduleTemplate, ShiftCodeId } from '@/types/shift';
import { useMarsStore } from '@/lib/mars-store';
import { getMondayOfWeek, addDays } from '@/lib/timezone';

const DAYS_LABEL = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export default function TemplatePage() {
  const router = useRouter();
  const {
    todayWib,
    currentUser,
    templates,
    staffList,
    shiftCodes,
    canEditDivision,
    applyTemplateToSchedule,
    saveTemplate,
    deleteTemplate,
  } = useMarsStore();

  const [division, setDivision] = useState<Division>(currentUser.division);
  const [editingTpl, setEditingTpl] = useState<ScheduleTemplate | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [gridMap, setGridMap] = useState<Record<string, ShiftCodeId>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const canEdit = canEditDivision(division);
  const divStaff = staffList
    .filter((s) => s.division === division && s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const divTemplates = templates.filter((t) => t.division === division);
  const nextMonday = addDays(getMondayOfWeek(todayWib), 7);

  const openEditor = (tpl?: ScheduleTemplate) => {
    if (tpl) {
      setEditingTpl(tpl);
      setName(tpl.name);
      setDescription(tpl.description);
      const next: Record<string, ShiftCodeId> = {};
      tpl.items.forEach((it) => {
        next[`${it.slotIndex}:${it.dayOfWeek}`] = it.shiftCode;
      });
      setGridMap(next);
    } else {
      setEditingTpl({
        id: '',
        division,
        name: '',
        description: '',
        isDefault: false,
        items: [],
        updatedAt: '',
      });
      setName('');
      setDescription('');
      const next: Record<string, ShiftCodeId> = {};
      divStaff.forEach((_, sIdx) => {
        for (let d = 1; d <= 7; d++) {
          next[`${sIdx}:${d}`] = 'M';
        }
      });
      setGridMap(next);
    }
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const items: ScheduleTemplate['items'] = [];
    divStaff.forEach((staf, slotIndex) => {
      for (let d = 1; d <= 7; d++) {
        items.push({
          slotIndex,
          staffId: staf.id,
          dayOfWeek: d,
          shiftCode: gridMap[`${slotIndex}:${d}`] ?? 'O',
        });
      }
    });
    saveTemplate({
      id: editingTpl?.id || undefined,
      division,
      name: name.trim(),
      description: description.trim() || 'Template jadwal mingguan',
      items,
    });
    setEditingTpl(null);
    setFeedback('Template mingguan berhasil disimpan.');
  };

  const handleApplyTemplate = (tplId: string) => {
    applyTemplateToSchedule(division, nextMonday, tplId);
    setFeedback(`Template diterapkan ke draf minggu depan (${nextMonday}).`);
    setTimeout(() => router.push('/jadwal'), 600);
  };

  const codeOptions = Object.values(shiftCodes).sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Template Mingguan</h1>
          <p className="text-sm opacity-75">
            Simpan, terapkan, ubah, dan hapus pola shift mingguan per divisi.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="solid-surface rounded-2xl p-1 flex gap-1">
            {(['bar', 'kitchen'] as Division[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDivision(d);
                  setEditingTpl(null);
                }}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  division === d ? 'bg-[#B4492D] text-white' : 'opacity-75'
                }`}
              >
                {d === 'bar' ? 'Bar' : 'Kitchen'}
              </button>
            ))}
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => openEditor()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Buat Template
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="solid-surface rounded-2xl px-4 py-3 text-xs font-bold text-[#7BA7A0] flex items-center gap-2">
          <Check className="w-4 h-4" /> {feedback}
        </div>
      )}

      {/* Template List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {divTemplates.map((tpl) => (
          <div key={tpl.id} className="solid-surface rounded-3xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <LayoutTemplate className="w-4 h-4 text-[#B4492D]" />
                  <h3 className="font-bold text-base">{tpl.name}</h3>
                </div>
                <p className="text-xs opacity-70 mt-1">{tpl.description}</p>
              </div>
              {tpl.isDefault && (
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#7BA7A0]/20 text-[#2B1A1F] dark:text-[#F3E9E4]">
                  Bawaan
                </span>
              )}
            </div>

            {/* Mini preview table */}
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="opacity-70">
                    <th className="text-left py-1 pr-2">Staf</th>
                    {DAYS_LABEL.map((dl) => (
                      <th key={dl} className="text-center py-1 px-1">
                        {dl}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {divStaff.map((staf, idx) => (
                    <tr key={staf.id} className="border-t border-[var(--border-solid)]">
                      <td className="py-1.5 pr-2 font-semibold truncate max-w-[90px]">
                        {staf.shortName}
                      </td>
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                        const item = tpl.items.find(
                          (it) =>
                            (it.staffId === staf.id || it.slotIndex === idx) && it.dayOfWeek === d,
                        );
                        const def = item ? shiftCodes[item.shiftCode] : undefined;
                        return (
                          <td key={d} className="p-0.5 text-center">
                            <span
                              style={{
                                backgroundColor: def?.colorHex ?? '#E2D4CC',
                                color: def ? '#FFFFFF' : '#2B1A1F',
                              }}
                              className="inline-block w-full py-0.5 rounded-md font-bold"
                            >
                              {item?.shiftCode ?? '-'}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canEdit ? (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleApplyTemplate(tpl.id)}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
                >
                  Pakai ke Minggu Depan
                </button>
                <button
                  type="button"
                  onClick={() => openEditor(tpl)}
                  className="p-2 rounded-xl solid-muted hover:border-[#B4492D] cursor-pointer"
                  title="Ubah template"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteTemplate(tpl.id)}
                  className="p-2 rounded-xl solid-muted text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                  title="Hapus template"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <p className="text-[11px] opacity-65">
                Hanya {division === 'bar' ? 'Captain Bar' : 'Head Chef'} yang dapat memakai atau mengubah template divisi ini.
              </p>
            )}
          </div>
        ))}
      </div>

      {/* Liquid Glass Modal Editor */}
      {editingTpl && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-3 sm:p-6">
          <form
            onSubmit={handleSaveEditor}
            className="glass-modal rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold">
                {editingTpl.id ? 'Ubah Template Mingguan' : 'Buat Template Mingguan Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="px-3 py-1 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">Nama Template</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  placeholder="Mis. Pola Weekend Ramai"
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Deskripsi</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Catatan singkat pola shift"
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="solid-surface rounded-2xl p-3 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr>
                    <th className="text-left py-2 pr-2">Staf</th>
                    {DAYS_LABEL.map((d) => (
                      <th key={d} className="text-center py-2 px-1">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {divStaff.map((staf, idx) => (
                    <tr key={staf.id} className="border-t border-[var(--border-solid)]">
                      <td className="py-2 pr-2 font-bold">{staf.shortName}</td>
                      {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                        <td key={d} className="p-1">
                          <select
                            value={gridMap[`${idx}:${d}`] ?? 'O'}
                            onChange={(e) =>
                              setGridMap((prev) => ({
                                ...prev,
                                [`${idx}:${d}`]: e.target.value,
                              }))
                            }
                            className="w-full solid-muted rounded-lg px-1.5 py-1 text-xs font-semibold"
                          >
                            {codeOptions.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code}
                              </option>
                            ))}
                          </select>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTpl(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
              >
                Simpan Template
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
