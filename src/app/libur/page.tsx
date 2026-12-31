'use client';

import { useState } from 'react';
import { AlertTriangle, CalendarOff, Check, Clock, X } from 'lucide-react';
import { Division } from '@/types/shift';
import { useMarsStore } from '@/lib/mars-store';
import { addDays, diffDays, formatDateFullId, formatDayFullId } from '@/lib/timezone';

export default function LiburPage() {
  const {
    todayWib,
    currentUser,
    activeSpace,
    staffList,
    leaveRequests,
    rules,
    canEditDivision,
    submitLeaveRequest,
    reviewLeaveRequest,
  } = useMarsStore();

  const myRule = rules[activeSpace];
  const minAllowedDate = addDays(todayWib, myRule.leaveDeadlineDaysBefore);

  const spaceStaff = staffList.filter((s) => s.division === activeSpace && s.isActive);
  const [selectedStaffId, setSelectedStaffId] = useState(
    currentUser.division === activeSpace ? currentUser.id : (spaceStaff[0]?.id ?? currentUser.id),
  );
  const [leaveDate, setLeaveDate] = useState(addDays(todayWib, myRule.leaveDeadlineDaysBefore + 2));
  const [reason, setReason] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Deteksi bentrok live saat user memilih tanggal
  const targetStaff = staffList.find((s) => s.id === selectedStaffId) ?? currentUser;
  const targetRule = rules[targetStaff.division];
  const daysDiff = diffDays(todayWib, leaveDate);
  const isPastDeadline = daysDiff < targetRule.leaveDeadlineDaysBefore;

  const liveCollisions = leaveRequests.filter(
    (l) =>
      l.division === targetStaff.division &&
      l.leaveDate === leaveDate &&
      l.status !== 'ditolak' &&
      l.staffId !== targetStaff.id,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setFeedback({ ok: false, msg: 'Alasan libur wajib diisi.' });
      return;
    }
    const res = submitLeaveRequest({
      staffId: selectedStaffId,
      leaveDate,
      reason,
    });
    setFeedback({ ok: res.ok, msg: res.message });
    if (res.ok) setReason('');
  };

  const visibleRequests = leaveRequests.filter((l) => {
    if (l.division !== activeSpace) return false;
    if (canEditDivision(l.division)) return true;
    return l.staffId === currentUser.id;
  });

  const canChooseOtherStaff = canEditDivision(currentUser.division);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">Pengajuan Libur</h1>
        <p className="text-sm opacity-75">
          Batas pengajuan divisi {targetStaff.division === 'bar' ? 'Bar' : 'Kitchen'}: minimal{' '}
          <strong>H-{targetRule.leaveDeadlineDaysBefore}</strong> sebelum tanggal libur.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Form Pengajuan */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 solid-surface rounded-3xl p-5 space-y-4 h-fit"
        >
          <div className="flex items-center gap-2 font-bold text-base">
            <CalendarOff className="w-4 h-4 text-[var(--text-primary)]" />
            Ajukan Tanggal Libur
          </div>

          {canChooseOtherStaff && (
            <div>
              <label className="block text-xs font-bold mb-1">Nama Staf</label>
              <select
                value={selectedStaffId}
                onChange={(e) => setSelectedStaffId(e.target.value)}
                className="w-full solid-muted rounded-xl px-3 py-2 text-sm font-semibold"
              >
                {staffList
                  .filter((s) => s.isActive && s.division === currentUser.division)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.position})
                    </option>
                  ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1">Tanggal Libur</label>
            <input
              type="date"
              value={leaveDate}
              onChange={(e) => setLeaveDate(e.target.value)}
              className="w-full solid-muted rounded-xl px-3 py-2 text-sm font-semibold tabular-nums"
            />
            <p className="text-[11px] opacity-70 mt-1">
              {formatDayFullId(leaveDate)}, {formatDateFullId(leaveDate)} ·{' '}
              {daysDiff >= 0 ? `${daysDiff} hari lagi` : 'Sudah lewat'} (min. tanggal {minAllowedDate})
            </p>
          </div>

          {isPastDeadline && (
            <div className="rounded-2xl p-3 bg-[#DC2626]/10 border border-[#DC2626]/30 text-xs font-semibold text-[#DC2626] flex items-start gap-2">
              <Clock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Melewati batas waktu pengajuan (H-{targetRule.leaveDeadlineDaysBefore}). Pengajuan pada tanggal ini akan ditolak sistem.
              </span>
            </div>
          )}

          {liveCollisions.length > 0 && (
            <div className="rounded-2xl p-3 bg-[#E89B6C]/20 border border-[#E89B6C] text-xs font-semibold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--text-primary)] mt-0.5" />
              <span>
                Peringatan tabrakan: sudah ada pengajuan dari{' '}
                <strong>
                  {liveCollisions
                    .map((c) => staffList.find((s) => s.id === c.staffId)?.shortName ?? 'Staf')
                    .join(', ')}
                </strong>{' '}
                di tanggal yang sama.
              </span>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold mb-1">Alasan</label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Contoh: Acara keluarga, kontrol kesehatan, keperluan kuliah..."
              className="w-full solid-muted rounded-xl px-3 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          {feedback && (
            <div
              className={`rounded-xl p-3 text-xs font-semibold ${
                feedback.ok
                  ? 'bg-[var(--accent-sage)]/20 text-[var(--text-primary)]'
                  : 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold hover:opacity-95 cursor-pointer"
          >
            Kirim Pengajuan Libur
          </button>
        </form>

        {/* Daftar Pengajuan */}
        <div className="lg:col-span-7 solid-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold text-base">Daftar Pengajuan &amp; Persetujuan</h2>
            <span className="px-3 py-1 rounded-full solid-muted text-xs font-bold">
              Ruang {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
            </span>
          </div>

          <div className="space-y-3">
            {visibleRequests.length === 0 && (
              <p className="text-sm opacity-65 py-6 text-center">
                Belum ada pengajuan libur untuk filter ini.
              </p>
            )}

            {visibleRequests.map((lv) => {
              const staf = staffList.find((s) => s.id === lv.staffId);
              const canApprove = canEditDivision(lv.division);
              const sameDayPeers = leaveRequests.filter(
                (o) =>
                  o.id !== lv.id &&
                  o.division === lv.division &&
                  o.leaveDate === lv.leaveDate &&
                  o.status !== 'ditolak',
              );

              return (
                <div key={lv.id} className="solid-muted rounded-2xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: staf?.badgeColor ?? '#B4492D' }}
                      />
                      <div>
                        <p className="text-sm font-bold">
                          {staf?.fullName ?? 'Staf'}{' '}
                          <span className="text-xs font-medium opacity-70">
                            ({lv.division === 'bar' ? 'Bar' : 'Kitchen'})
                          </span>
                        </p>
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          {formatDayFullId(lv.leaveDate)}, {formatDateFullId(lv.leaveDate)}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                        lv.status === 'disetujui'
                          ? 'bg-[var(--accent-sage)]/25 text-[var(--text-primary)]'
                          : lv.status === 'ditolak'
                            ? 'bg-[#DC2626]/15 text-[#DC2626]'
                            : 'bg-[var(--accent-gold)]/25 text-[var(--text-primary)]'
                      }`}
                    >
                      {lv.status}
                    </span>
                  </div>

                  <p className="text-xs opacity-85">Alasan: {lv.reason}</p>

                  {(lv.hasConflict || sameDayPeers.length > 0) && (
                    <div className="rounded-xl p-2.5 bg-[#E89B6C]/20 border border-[#E89B6C] text-xs font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-[var(--text-primary)] shrink-0" />
                      <span>
                        {sameDayPeers.length > 0
                          ? `Tabrakan tanggal dengan ${sameDayPeers
                              .map((p) => staffList.find((s) => s.id === p.staffId)?.shortName)
                              .join(', ')}.`
                          : lv.conflictNote}
                      </span>
                    </div>
                  )}

                  {canApprove && lv.status === 'menunggu' && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          reviewLeaveRequest({ leaveId: lv.id, decision: 'disetujui' })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[var(--accent-sage)] text-[#FFFDF8] text-xs font-bold hover:opacity-90 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" /> Setujui & Kunci Libur
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          reviewLeaveRequest({ leaveId: lv.id, decision: 'ditolak' })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#DC2626]/15 text-[#DC2626] text-xs font-bold hover:bg-[#DC2626]/25 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Tolak
                      </button>
                    </div>
                  )}

                  {lv.reviewedBy && (
                    <p className="text-[11px] opacity-65">
                      Ditinjau oleh {lv.reviewedBy}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
