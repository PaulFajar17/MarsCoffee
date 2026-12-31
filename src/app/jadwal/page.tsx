'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkPlus,
  CalendarOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  History,
  LayoutTemplate,
  Lock,
  Send,
  Sparkles,
  Undo2,
  Users,
} from 'lucide-react';
import {
  Division,
  RecommendationCandidate,
  ShiftAssignment,
  ShiftCodeId,
  SwapImpact,
} from '@/types/shift';
import { useMarsStore } from '@/lib/mars-store';
import { generateWeeklyRecommendations } from '@/lib/scheduler';
import { assignmentKey, validateWeeklySchedule } from '@/lib/shift-helpers';
import { previewCellSwap } from '@/lib/swap';
import {
  addDays,
  formatDateShortId,
  formatDayFullId,
  formatDayShortId,
  formatWeekRangeId,
  getMondayOfWeek,
  getWeekDates,
} from '@/lib/timezone';

export default function JadwalPage() {
  const {
    todayWib,
    currentUser,
    staffList,
    shiftCodes,
    rules,
    schedules,
    templates,
    leaveRequests,
    canEditDivision,
    getOrCreateSchedule,
    setAssignment,
    executeSwap,
    undoLastChange,
    copyLastWeek,
    applyTemplateToSchedule,
    applyRecommendationToSchedule,
    publishSchedule,
    reopenScheduleAsDraft,
    saveScheduleAsTemplate,
  } = useMarsStore();

  const currentMonday = getMondayOfWeek(todayWib);

  const [division, setDivision] = useState<Division>(currentUser.division);
  const [weekStart, setWeekStart] = useState<string>(addDays(currentMonday, 7)); // default next week planning, user can switch easily
  const [selectedMobileDay, setSelectedMobileDay] = useState<number>(0);

  // Cell editor popover/modal
  const [editingCell, setEditingCell] = useState<{ staffId: string; workDate: string } | null>(null);

  // Swap mode state
  const [swapMode, setSwapMode] = useState(false);
  const [swapFirst, setSwapFirst] = useState<{ staffId: string; workDate: string } | null>(null);
  const [swapPreview, setSwapPreview] = useState<SwapImpact | null>(null);

  // Recommendations modal
  const [recommendations, setRecommendations] = useState<RecommendationCandidate[] | null>(null);
  const [activeRecIdx, setActiveRecIdx] = useState(0);

  // History & Template modals
  const [showHistory, setShowHistory] = useState(false);
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [tplName, setTplName] = useState('');
  const [tplDesc, setTplDesc] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const canEdit = canEditDivision(division);
  const schedule = getOrCreateSchedule(division, weekStart);
  const weekDates = useMemo(() => getWeekDates(weekStart), [weekStart]);

  const divStaff = useMemo(
    () =>
      staffList
        .filter((s) => s.division === division && s.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [staffList, division],
  );

  // Gabungkan approvedLeaves ke tampilan agar terlihat jelas jika ada
  const effectiveAssignments = useMemo(() => {
    const merged: Record<string, ShiftAssignment> = { ...schedule.assignments };
    for (const lv of leaveRequests) {
      if (lv.division !== division || lv.status !== 'disetujui') continue;
      if (!weekDates.includes(lv.leaveDate)) continue;
      const key = assignmentKey(lv.staffId, lv.leaveDate);
      merged[key] = {
        staffId: lv.staffId,
        workDate: lv.leaveDate,
        shiftCode: 'O',
        lockSource: 'approved_leave',
        notes: lv.reason,
      };
    }
    return merged;
  }, [schedule.assignments, leaveRequests, division, weekDates]);

  const lastWeekStart = addDays(weekStart, -7);
  const lastWeekSchedule = schedules.find(
    (s) => s.division === division && s.weekStart === lastWeekStart,
  );
  const lastSundayAssignments = useMemo(() => {
    const map: Record<string, ShiftCodeId> = {};
    const sunDate = addDays(weekStart, -1);
    if (lastWeekSchedule) {
      for (const a of Object.values(lastWeekSchedule.assignments)) {
        if (a.workDate === sunDate) map[a.staffId] = a.shiftCode;
      }
    }
    return map;
  }, [lastWeekSchedule, weekStart]);

  const validation = useMemo(
    () =>
      validateWeeklySchedule({
        division,
        weekStart,
        staffList,
        assignments: effectiveAssignments,
        shiftCodes,
        rules: rules[division],
        lastSundayAssignments,
        approvedLeaves: leaveRequests,
      }),
    [division, weekStart, staffList, effectiveAssignments, shiftCodes, rules, lastSundayAssignments, leaveRequests],
  );

  const divTemplates = templates.filter((t) => t.division === division);
  const codeOptions = Object.values(shiftCodes).sort((a, b) => a.sortOrder - b.sortOrder);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const handleOpenAutoComplete = () => {
    const min4WeeksStart = addDays(weekStart, -28);
    const history4Weeks = schedules
      .filter(
        (s) =>
          s.division === division &&
          s.weekStart >= min4WeeksStart &&
          s.weekStart < weekStart,
      )
      .flatMap((s) => Object.values(s.assignments));

    const recs = generateWeeklyRecommendations({
      division,
      weekStart,
      staffList,
      shiftCodes,
      existingAssignments: effectiveAssignments,
      approvedLeaves: leaveRequests,
      history4Weeks,
      lastWeekAssignments: lastWeekSchedule?.assignments ?? {},
      lastWeekStart,
      rules: rules[division],
    });
    setRecommendations(recs);
    setActiveRecIdx(0);
  };

  const handleCellClick = (staffId: string, workDate: string) => {
    if (!canEdit) return;
    if (swapMode) {
      if (!swapFirst) {
        setSwapFirst({ staffId, workDate });
        return;
      }
      if (swapFirst.staffId === staffId && swapFirst.workDate === workDate) {
        setSwapFirst(null);
        return;
      }
      const impact = previewCellSwap({
        division,
        weekStart,
        staffList,
        assignments: effectiveAssignments,
        shiftCodes,
        rules: rules[division],
        lastSundayAssignments,
        approvedLeaves: leaveRequests,
        cellA: swapFirst,
        cellB: { staffId, workDate },
      });
      setSwapPreview(impact);
      return;
    }
    setEditingCell({ staffId, workDate });
  };

  const handleConfirmSwap = () => {
    if (!swapPreview) return;
    const res = executeSwap({
      division,
      weekStart,
      cellA: { staffId: swapPreview.cellA.staffId, workDate: swapPreview.cellA.workDate },
      cellB: { staffId: swapPreview.cellB.staffId, workDate: swapPreview.cellB.workDate },
    });
    setSwapPreview(null);
    setSwapFirst(null);
    if (res.ok) showToast('Swap shift berhasil disimpan.');
    else if (res.error) showToast(res.error);
  };

  const handleSaveTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim()) return;
    saveScheduleAsTemplate({
      division,
      weekStart,
      name: tplName.trim(),
      description: tplDesc.trim() || `Template dari jadwal ${weekStart}`,
    });
    setTplName('');
    setTplDesc('');
    setShowSaveTemplate(false);
    showToast('Jadwal minggu ini tersimpan sebagai template.');
  };

  const canViewSchedule = schedule.status === 'published' || canEdit;
  const hasUndoable = schedule.changeLogs.some((l) => l.actionType !== 'undo' && l.changes.length > 0);

  return (
    <div className="space-y-4">
      {/* Header & Week Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight">Jadwal Shift</h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase ${
                schedule.status === 'published'
                  ? 'bg-[var(--accent-sage)]/25 text-[#2B1A1F] dark:text-[#F3E9E4]'
                  : 'bg-[var(--accent-gold)]/30 text-[var(--text-primary)]'
              }`}
            >
              {schedule.status === 'published' ? 'Terbit' : 'Draf'}
            </span>
          </div>
          <p className="text-xs opacity-75 mt-0.5">
            Periode {formatWeekRangeId(weekStart)} · Zona waktu Asia/Jakarta
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Akses cepat Libur, Template, Staf & Kode, Ekspor Excel */}
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <Link
              href="/libur"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full solid-surface text-xs font-bold hover:opacity-90 transition"
            >
              <CalendarOff className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Libur
            </Link>
            <Link
              href="/template"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full solid-surface text-xs font-bold hover:opacity-90 transition"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Template
            </Link>
            <Link
              href="/staf"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full solid-surface text-xs font-bold hover:opacity-90 transition"
            >
              <Users className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Staf &amp; Kode
            </Link>
            <Link
              href="/impor-ekspor"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full solid-surface text-xs font-bold hover:opacity-90 transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Ekspor Excel
            </Link>
          </div>

          {/* Tab Bar & Kitchen */}
          <div className="solid-surface rounded-2xl p-1 flex gap-1">
            {(['bar', 'kitchen'] as Division[]).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setDivision(d);
                  setSwapFirst(null);
                }}
                className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  division === d
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {d === 'bar' ? 'Barista' : 'Kitchen'}
              </button>
            ))}
          </div>

          {/* Navigator Minggu */}
          <div className="solid-surface rounded-2xl p-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setWeekStart(addDays(weekStart, -7))}
              className="p-1.5 rounded-xl hover:bg-[var(--accent-highlight)]/60 cursor-pointer"
              aria-label="Minggu sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(currentMonday)}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                weekStart === currentMonday ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]' : ''
              }`}
            >
              Minggu Ini
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(addDays(currentMonday, 7))}
              className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer ${
                weekStart === addDays(currentMonday, 7) ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]' : ''
              }`}
            >
              Minggu Depan
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(addDays(weekStart, 7))}
              className="p-1.5 rounded-xl hover:bg-[var(--accent-highlight)]/60 cursor-pointer"
              aria-label="Minggu berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div className="solid-surface rounded-2xl px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] border-[var(--accent-primary)]">
          {toast}
        </div>
      )}

      {/* Planner Toolbar */}
      {canEdit && (
        <div className="solid-surface rounded-3xl p-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              copyLastWeek(division, weekStart);
              showToast('Jadwal minggu sebelumnya berhasil disalin.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl solid-muted text-xs font-bold hover:border-[var(--accent-primary)] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" /> Salin Minggu Lalu
          </button>

          <div className="flex items-center gap-1">
            <select
              value={selectedTemplateId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedTemplateId(id);
                if (id) {
                  applyTemplateToSchedule(division, weekStart, id);
                  showToast('Template diterapkan.');
                  setSelectedTemplateId('');
                }
              }}
              className="solid-muted rounded-xl px-3 py-2 text-xs font-bold max-w-[190px]"
            >
              <option value="">Pakai Template...</option>
              {divTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleOpenAutoComplete}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold shadow-xs hover:opacity-95 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Lengkapi Otomatis (3 Opsi)
          </button>

          <button
            type="button"
            onClick={() => {
              setSwapMode((v) => !v);
              setSwapFirst(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              swapMode ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'solid-muted hover:border-[var(--accent-primary)]'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            {swapMode ? (swapFirst ? 'Pilih Sel ke-2...' : 'Mode Swap Aktif') : 'Swap'}
          </button>

          <button
            type="button"
            disabled={!hasUndoable}
            onClick={() => {
              if (undoLastChange(division, weekStart)) showToast('Perubahan terakhir dibatalkan.');
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl solid-muted text-xs font-bold disabled:opacity-40 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" /> Undo
          </button>

          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
          >
            <History className="w-3.5 h-3.5" /> Riwayat ({schedule.changeLogs.length})
          </button>

          <button
            type="button"
            onClick={() => setShowSaveTemplate(true)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
          >
            <BookmarkPlus className="w-3.5 h-3.5" /> Simpan Template
          </button>

          <div className="ml-auto">
            {schedule.status === 'draft' ? (
              <button
                type="button"
                onClick={() => {
                  publishSchedule(division, weekStart);
                  showToast('Jadwal resmi diterbitkan ke semua staf!');
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-sage)] text-[#F4EFE5] text-xs font-extrabold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Terbitkan Jadwal
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  reopenScheduleAsDraft(division, weekStart);
                  showToast('Status jadwal dikembalikan ke Draf.');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
              >
                Ubah ke Draf
              </button>
            )}
          </div>
        </div>
      )}

      {!canViewSchedule ? (
        <div className="solid-surface rounded-3xl p-8 text-center space-y-2">
          <p className="font-bold text-base">Jadwal Minggu Ini Belum Diterbitkan</p>
          <p className="text-xs opacity-70">
            Jadwal divisi {division === 'bar' ? 'Bar' : 'Kitchen'} periode {formatWeekRangeId(weekStart)} masih disusun (Draf). Staf hanya dapat melihat jadwal yang sudah Terbit.
          </p>
        </div>
      ) : (
        <>
          {/* DESKTOP SOLID WEEKLY GRID */}
          <div className="hidden md:block solid-surface rounded-3xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="solid-muted border-b border-[var(--border-solid)]">
                    <th className="py-3 px-3 text-left w-10">NO</th>
                    <th className="py-3 px-3 text-left min-w-[170px]">NAMA & POSISI</th>
                    {weekDates.map((d) => (
                      <th key={d} className="py-2.5 px-2 text-center min-w-[92px]">
                        <div className="font-extrabold">{formatDayShortId(d)}</div>
                        <div className="text-[11px] opacity-65 tabular-nums">
                          {formatDateShortId(d)}
                        </div>
                      </th>
                    ))}
                    <th className="py-3 px-3 text-center min-w-[92px]">TOTAL JAM</th>
                  </tr>
                </thead>
                <tbody>
                  {divStaff.map((staf, idx) => {
                    const summary = validation.staffHours.find((h) => h.staffId === staf.id);
                    return (
                      <tr
                        key={staf.id}
                        className="border-b border-[var(--border-solid)] last:border-b-0"
                      >
                        <td className="py-2.5 px-3 font-bold opacity-60 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: staf.badgeColor }}
                            />
                            <div>
                              <p className="font-bold text-sm leading-tight">{staf.shortName}</p>
                              <p className="text-[11px] opacity-65">{staf.position}</p>
                            </div>
                          </div>
                        </td>
                        {weekDates.map((d) => {
                          const assign = effectiveAssignments[assignmentKey(staf.id, d)];
                          const def = assign ? shiftCodes[assign.shiftCode] : undefined;
                          const isSwapSelected =
                            swapFirst?.staffId === staf.id && swapFirst?.workDate === d;
                          const isLocked =
                            assign?.lockSource === 'manual' || assign?.lockSource === 'approved_leave';

                          return (
                            <td key={d} className="p-1.5 text-center">
                              <button
                                type="button"
                                disabled={!canEdit}
                                onClick={() => handleCellClick(staf.id, d)}
                                style={
                                  def
                                    ? {
                                        backgroundColor: def.colorHex,
                                        color: '#FFFFFF',
                                      }
                                    : undefined
                                }
                                className={`w-full rounded-xl py-2 px-1.5 font-extrabold text-xs transition relative ${
                                  !def ? 'solid-muted opacity-70 hover:opacity-100' : ''
                                } ${canEdit ? 'cursor-pointer hover:scale-[1.02]' : 'cursor-default'} ${
                                  isSwapSelected ? 'ring-3 ring-[var(--accent-primary)] ring-offset-2' : ''
                                }`}
                              >
                                <span>{assign?.shiftCode ?? '+'}</span>
                                {isLocked && (
                                  <Lock className="w-2.5 h-2.5 absolute top-1 right-1 opacity-90" />
                                )}
                              </button>
                            </td>
                          );
                        })}
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-extrabold text-sm tabular-nums">
                            {summary?.totalHours ?? 0}j
                          </span>
                          <span className="block text-[10px] opacity-65 tabular-nums">
                            {summary?.workDays ?? 0}K · {summary?.offDays ?? 0}O
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE SOLID PER-DAY VIEW */}
          <div className="md:hidden space-y-3">
            <div className="grid grid-cols-7 gap-1 solid-surface rounded-2xl p-1.5">
              {weekDates.map((d, idx) => {
                const dayIssues = validation.issues.filter((i) => i.workDate === d);
                const selected = selectedMobileDay === idx;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedMobileDay(idx)}
                    className={`py-2 rounded-xl text-center relative cursor-pointer ${
                      selected ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'hover:bg-[var(--accent-highlight)]/60'
                    }`}
                  >
                    <span className="block text-[10px] font-bold">{formatDayShortId(d)}</span>
                    <span className="block text-xs font-extrabold tabular-nums">
                      {d.slice(8, 10)}
                    </span>
                    {dayIssues.length > 0 && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full mx-auto mt-0.5 block ${
                          dayIssues.some((i) => i.severity === 'error')
                            ? 'bg-[#DC2626]'
                            : 'bg-[#E89B6C]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="solid-surface rounded-3xl p-4 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-[var(--border-solid)]">
                <p className="font-bold text-sm">
                  {formatDayFullId(weekDates[selectedMobileDay])},{' '}
                  {formatDateShortId(weekDates[selectedMobileDay])}
                </p>
                <span className="text-[11px] opacity-65">
                  {canEdit ? (swapMode ? 'Ketuk 2 staf untuk swap' : 'Ketuk kartu untuk ubah') : 'Terbit'}
                </span>
              </div>

              {divStaff.map((staf) => {
                const d = weekDates[selectedMobileDay];
                const assign = effectiveAssignments[assignmentKey(staf.id, d)];
                const def = assign ? shiftCodes[assign.shiftCode] : undefined;
                const isSwapSelected =
                  swapFirst?.staffId === staf.id && swapFirst?.workDate === d;
                const summary = validation.staffHours.find((h) => h.staffId === staf.id);

                return (
                  <button
                    key={staf.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleCellClick(staf.id, d)}
                    className={`w-full text-left solid-muted rounded-2xl p-3 flex items-center justify-between gap-3 ${
                      isSwapSelected ? 'ring-2 ring-[var(--accent-primary)]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: staf.badgeColor }}
                      />
                      <div>
                        <p className="text-sm font-bold leading-tight">{staf.shortName}</p>
                        <p className="text-[11px] opacity-70 tabular-nums">
                          {staf.position} · Total {summary?.totalHours ?? 0} jam/mgg
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {assign?.lockSource === 'approved_leave' && (
                        <Lock className="w-3.5 h-3.5 opacity-70" />
                      )}
                      <span
                        style={
                          def
                            ? { backgroundColor: def.colorHex, color: '#FFFFFF' }
                            : undefined
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                          !def ? 'solid-surface' : ''
                        }`}
                      >
                        {assign?.shiftCode ?? 'Kosong'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Panel Ringkasan Keadilan & Validasi Aturan */}
          <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {validation.issues.length === 0 ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--accent-sage)]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-[var(--text-primary)]" />
                )}
                <h3 className="font-bold text-sm">
                  {validation.issues.length === 0
                    ? 'Semua aturan divisi & keadilan jam terpenuhi'
                    : `${validation.issues.length} catatan/masalah aturan terdeteksi`}
                </h3>
              </div>
              <span className="text-xs font-bold tabular-nums px-3 py-1 rounded-full solid-muted">
                Selisih jam mingguan: {validation.hourSpread} jam (maks {rules[division].maxWeeklyHourDiff} jam)
              </span>
            </div>

            {validation.issues.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {validation.issues.map((iss) => (
                  <div
                    key={iss.id}
                    className={`rounded-2xl p-3 text-xs space-y-1.5 border ${
                      iss.severity === 'error'
                        ? 'bg-[#DC2626]/10 border-[#DC2626]/30'
                        : 'bg-[#E89B6C]/20 border-[#E89B6C]'
                    }`}
                  >
                    <p className="font-bold">{iss.message}</p>
                    <ul className="opacity-80 space-y-0.5 pl-3 list-disc">
                      {iss.solutions.map((sol, idx) => (
                        <li key={idx}>{sol}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* MODAL 1: Pilih Shift Sel Manual (Liquid Glass) */}
      {editingCell && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="glass-modal rounded-3xl w-full max-w-md p-5 space-y-4">
            <div>
              <h3 className="font-extrabold text-base">
                Pilih Shift —{' '}
                {staffList.find((s) => s.id === editingCell.staffId)?.shortName}
              </h3>
              <p className="text-xs opacity-75">
                {formatDayFullId(editingCell.workDate)}, {formatDateShortId(editingCell.workDate)} ·
                Isian manual akan terkunci saat Lengkapi Otomatis.
              </p>
            </div>

            {effectiveAssignments[assignmentKey(editingCell.staffId, editingCell.workDate)]
              ?.lockSource === 'approved_leave' ? (
              <div className="solid-surface rounded-2xl p-3 text-xs font-semibold text-[var(--text-primary)]">
                Sel ini berasal dari Pengajuan Libur yang sudah disetujui dan terkunci sebagai O.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {codeOptions.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => {
                      setAssignment({
                        division,
                        weekStart,
                        staffId: editingCell.staffId,
                        workDate: editingCell.workDate,
                        shiftCode: c.code,
                        lock: true,
                      });
                      setEditingCell(null);
                    }}
                    className="solid-surface rounded-2xl p-2.5 text-left hover:border-[var(--accent-primary)] cursor-pointer"
                  >
                    <span
                      style={{ backgroundColor: c.colorHex }}
                      className="inline-block px-2 py-0.5 rounded-md text-[11px] font-extrabold text-white mb-1"
                    >
                      {c.code}
                    </span>
                    <p className="text-[10px] font-semibold opacity-75 tabular-nums">
                      {c.isOff
                        ? 'Libur'
                        : c.sessions.map((s) => `${s.start}–${s.end}`).join(' & ')}
                    </p>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setAssignment({
                      division,
                      weekStart,
                      staffId: editingCell.staffId,
                      workDate: editingCell.workDate,
                      shiftCode: null,
                      lock: false,
                    });
                    setEditingCell(null);
                  }}
                  className="solid-muted rounded-2xl p-2.5 text-xs font-bold text-[#DC2626] cursor-pointer"
                >
                  Kosongkan Sel
                </button>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: 3 Rekomendasi Mingguan (Liquid Glass) */}
      {recommendations && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-6">
          <div className="glass-modal rounded-3xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[var(--text-primary)]" /> 3 Rekomendasi Jadwal Mingguan
                </h2>
                <p className="text-xs opacity-75">
                  Sel manual & libur disetujui tetap terkunci. Pilih opsi yang paling sesuai untuk{' '}
                  {division === 'bar' ? 'Barista' : 'Kitchen'}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecommendations(null)}
                className="px-3 py-1.5 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>

            {/* 3 Option Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {recommendations.map((rec, idx) => (
                <button
                  key={rec.mode}
                  type="button"
                  onClick={() => setActiveRecIdx(idx)}
                  className={`text-left rounded-2xl p-4 transition cursor-pointer border ${
                    activeRecIdx === idx
                      ? 'solid-surface border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]'
                      : 'solid-muted opacity-85 hover:opacity-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="font-extrabold text-sm">{rec.title}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        rec.isValid ? 'bg-[var(--accent-sage)]/25' : 'bg-[#DC2626]/20 text-[#DC2626]'
                      }`}
                    >
                      {rec.isValid ? 'Memenuhi Aturan' : `${rec.issues.length} Kendala`}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-75">{rec.subtitle}</p>
                  <div className="flex gap-3 mt-3 text-xs font-bold tabular-nums">
                    <span>Selisih: {rec.hourSpread}j</span>
                    <span>Split: {rec.totalSplits}x</span>
                  </div>
                </button>
              ))}
            </div>

            {/* Detail Pilihan Aktif */}
            {recommendations[activeRecIdx] && (
              <div className="solid-surface rounded-2xl p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider opacity-70 mb-2">
                      Alasan & Pertimbangan Aturan
                    </h4>
                    <ul className="space-y-1.5 text-xs">
                      {recommendations[activeRecIdx].reasons.map((rs, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-sage)] shrink-0 mt-0.5" />
                          <span>{rs}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-extrabold uppercase tracking-wider opacity-70 mb-2">
                      Total Jam per Staf
                    </h4>
                    <div className="grid grid-cols-2 gap-1.5">
                      {recommendations[activeRecIdx].staffHours.map((sh) => {
                        const staf = divStaff.find((s) => s.id === sh.staffId);
                        return (
                          <div
                            key={sh.staffId}
                            className="solid-muted rounded-xl px-2.5 py-1.5 flex items-center justify-between text-xs"
                          >
                            <span className="font-bold truncate">{staf?.shortName}</span>
                            <span className="font-extrabold tabular-nums">
                              {sh.totalHours}j ({sh.splitCount}S)
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {recommendations[activeRecIdx].issues.length > 0 && (
                  <div className="rounded-2xl p-3 bg-[#DC2626]/10 border border-[#DC2626]/30 space-y-2">
                    <p className="text-xs font-extrabold text-[#DC2626]">
                      Masalah & Pilihan Solusi:
                    </p>
                    {recommendations[activeRecIdx].issues.map((iss) => (
                      <div key={iss.id} className="text-xs">
                        <p className="font-bold">• {iss.message}</p>
                        <p className="opacity-80 pl-3">
                          Solusi: {iss.solutions.join(' / ')}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRecommendations(null)}
                    className="px-4 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = recommendations[activeRecIdx];
                      applyRecommendationToSchedule(division, weekStart, chosen);
                      setRecommendations(null);
                      showToast(`Rekomendasi "${chosen.title}" diterapkan ke draf.`);
                    }}
                    className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-extrabold cursor-pointer"
                  >
                    Terapkan Opsi &quot;{recommendations[activeRecIdx].title}&quot;
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 3: Dampak Swap sebelum disimpan (Liquid Glass) */}
      {swapPreview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="glass-modal rounded-3xl w-full max-w-lg p-5 space-y-4">
            <h3 className="text-lg font-extrabold flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4 text-[var(--text-primary)]" /> Pratinjau Dampak Swap
            </h3>

            {!swapPreview.isValid ? (
              <div className="solid-surface rounded-2xl p-4 text-xs font-bold text-[#DC2626]">
                {swapPreview.blockedReason}
              </div>
            ) : (
              <div className="solid-surface rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between font-bold">
                  <span>
                    {staffList.find((s) => s.id === swapPreview.cellA.staffId)?.shortName} (
                    {formatDayShortId(swapPreview.cellA.workDate)}):{' '}
                    {swapPreview.cellA.currentCode ?? '-'} → {swapPreview.cellA.nextCode ?? '-'}
                  </span>
                  <span>↔</span>
                  <span>
                    {staffList.find((s) => s.id === swapPreview.cellB.staffId)?.shortName} (
                    {formatDayShortId(swapPreview.cellB.workDate)}):{' '}
                    {swapPreview.cellB.currentCode ?? '-'} → {swapPreview.cellB.nextCode ?? '-'}
                  </span>
                </div>

                <div className="border-t border-[var(--border-solid)] pt-2 space-y-1">
                  <p className="font-bold opacity-75">Dampak Total Jam:</p>
                  {swapPreview.hoursDelta.map((d) => (
                    <p key={d.staffId} className="tabular-nums">
                      • {staffList.find((s) => s.id === d.staffId)?.shortName}: {d.before}j →{' '}
                      <strong>{d.after}j</strong>
                    </p>
                  ))}
                  <p className="tabular-nums pt-1">
                    Selisih jam divisi: {swapPreview.beforeSpread}j →{' '}
                    <strong>{swapPreview.afterSpread}j</strong>
                  </p>
                </div>

                {swapPreview.newIssues.length > 0 && (
                  <div className="rounded-xl p-2.5 bg-[#E89B6C]/25 border border-[#E89B6C] space-y-1">
                    <p className="font-bold text-[var(--text-primary)]">Peringatan Baru Setelah Swap:</p>
                    {swapPreview.newIssues.map((ni) => (
                      <p key={ni.id}>• {ni.message}</p>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSwapPreview(null);
                  setSwapFirst(null);
                }}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              {swapPreview.isValid && (
                <button
                  type="button"
                  onClick={handleConfirmSwap}
                  className="px-5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
                >
                  Simpan Swap
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Riwayat Perubahan (Liquid Glass) */}
      {showHistory && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="glass-modal rounded-3xl w-full max-w-lg max-h-[80vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base">Riwayat Perubahan Minggu Ini</h3>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="px-3 py-1 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Tutup
              </button>
            </div>

            <div className="space-y-2">
              {schedule.changeLogs.length === 0 && (
                <p className="text-xs opacity-70 py-4 text-center">Belum ada perubahan tercatat.</p>
              )}
              {schedule.changeLogs.map((log) => (
                <div key={log.id} className="solid-surface rounded-2xl p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-[var(--text-primary)] uppercase text-[10px]">{log.actionType}</span>
                    <span className="opacity-60 tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString('id-ID', {
                        timeZone: 'Asia/Jakarta',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      WIB · {log.actorName}
                    </span>
                  </div>
                  <p className="font-semibold">{log.summaryText}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Simpan Sebagai Template */}
      {showSaveTemplate && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveTemplateSubmit}
            className="glass-modal rounded-3xl w-full max-w-md p-5 space-y-4"
          >
            <h3 className="font-extrabold text-base">Simpan Jadwal sebagai Template</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold mb-1">Nama Template</label>
                <input
                  required
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Mis. Pola Minggu Pertama"
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Catatan</label>
                <input
                  value={tplDesc}
                  onChange={(e) => setTplDesc(e.target.value)}
                  placeholder="Opsional"
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveTemplate(false)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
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
