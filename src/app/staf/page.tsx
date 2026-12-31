'use client';

import { useEffect, useState } from 'react';
import { Lock, Pencil, Plus, Power, Save, Shield, Trash2, UserPlus } from 'lucide-react';
import { AppRole, Division, ShiftCodeDef, StaffMember } from '@/types/shift';
import { ModuleKey } from '@/types/hub';
import { useMarsStore, roleLabelId } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { computeSessionsHours } from '@/lib/shift-helpers';

const MODULE_LABELS: Array<{ key: ModuleKey; label: string; desc: string }> = [
  { key: 'jadwal', label: 'Jadwal Shift', desc: 'Akses modul penjadwalan & pengajuan libur' },
  { key: 'stok_bar', label: 'Stok Opname Bar', desc: 'Input & lihat stok Central / Use Bar' },
  { key: 'stok_kitchen', label: 'Stok Opname Kitchen', desc: 'Input & lihat stok Central / Prep / Use Kitchen' },
  { key: 'koreksi_approval', label: 'Setujui Koreksi Stok', desc: 'Approve atau tolak koreksi stok divisi' },
  { key: 'gudang_belanja', label: 'Gudang & Belanja', desc: 'Kelola Purchase Store, kirim ke Central & daftar belanja' },
  { key: 'menu_rekap', label: 'Menu & Rekap Kitchen', desc: 'Daftar menu makanan Majoo, unggah laporan, & rekap penjualan' },
  { key: 'kelola_akses', label: 'Kelola Hak Akses', desc: 'Ubah matriks hak akses tiap peran' },
];

export default function StafDanKodePage() {
  const {
    currentUser,
    activeSpace,
    staffList,
    shiftCodes,
    rules,
    canEditDivision,
    isPlanner,
    upsertStaff,
    toggleStaffActive,
    deleteStaff,
    upsertShiftCode,
    updateDivisionRules,
  } = useMarsStore();
  const { rolePermissions, updateRolePermission } = useHubStore();

  const [tab, setTab] = useState<'staf' | 'kode' | 'akses'>('staf');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('tab') === 'akses' && currentUser.appRole === 'admin') {
        setTab('akses');
      }
    }
  }, [currentUser.appRole]);
  const divFilter: Division = activeSpace;
  const [editingStaff, setEditingStaff] = useState<(Omit<StaffMember, 'id'> & { id?: string }) | null>(
    null,
  );
  const [deletingStaff, setDeletingStaff] = useState<StaffMember | null>(null);
  const [quickName, setQuickName] = useState('');
  const [quickPosition, setQuickPosition] = useState(
    divFilter === 'bar' ? 'Barista' : 'Cook Helper',
  );
  const [editingCode, setEditingCode] = useState<ShiftCodeDef | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const canEditSelectedDiv = canEditDivision(divFilter);

  const openNewStaff = () => {
    setEditingStaff({
      fullName: '',
      shortName: '',
      division: divFilter,
      position: divFilter === 'bar' ? 'Barista' : 'Cook Helper',
      appRole: 'staf',
      isLeader: false,
      badgeColor: '#7BA7A0',
      sortOrder: staffList.filter((s) => s.division === divFilter).length + 1,
      isActive: true,
      aliases: [],
    });
  };

  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff || !editingStaff.fullName.trim()) return;
    upsertStaff({
      ...editingStaff,
      shortName: editingStaff.shortName.trim() || editingStaff.fullName.trim().split(' ')[0],
    });
    setEditingStaff(null);
    setSavedNotice('Data staf berhasil disimpan (riwayat jadwal tetap terjaga).');
  };

  const handleQuickAddStaff = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    upsertStaff({
      fullName: trimmed,
      shortName: trimmed.split(' ')[0],
      division: divFilter,
      position: quickPosition.trim() || (divFilter === 'bar' ? 'Barista' : 'Cook Helper'),
      appRole: 'staf',
      isLeader: false,
      badgeColor: '#6A918A',
      sortOrder: staffList.filter((s) => s.division === divFilter).length + 1,
      isActive: true,
      aliases: [trimmed.split(' ')[0]],
    });
    setQuickName('');
    setSavedNotice(`Staf baru "${trimmed}" berhasil disimpan ke ruang ${divFilter === 'bar' ? 'Bar' : 'Kitchen'}.`);
  };

  const handleConfirmDeleteStaff = () => {
    if (!deletingStaff) return;
    const ok = deleteStaff(deletingStaff.id);
    if (ok) {
      setSavedNotice(`Staf "${deletingStaff.fullName}" berhasil dihapus.`);
    } else {
      setSavedNotice('Akun yang sedang aktif digunakan tidak dapat dihapus.');
    }
    setDeletingStaff(null);
  };

  const handleSaveCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCode) return;
    upsertShiftCode({
      ...editingCode,
      totalHours: editingCode.isOff ? 0 : computeSessionsHours(editingCode.sessions),
      isEstimatedEnd: false,
    });
    setEditingCode(null);
    setSavedNotice(`Kode shift "${editingCode.code}" diperbarui.`);
  };

  const filteredStaff = staffList
    .filter((s) => s.division === divFilter)
    .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder);

  const sortedCodes = Object.values(shiftCodes).sort((a, b) => a.sortOrder - b.sortOrder);
  const activeRule = rules[divFilter];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Staf, Jabatan & Kode Shift</h1>
          <p className="text-sm opacity-75">
            Kelola tim Barista & Kitchen tanpa menghapus riwayat jadwal, serta atur jam shift.
          </p>
        </div>

        <div className="solid-surface rounded-2xl p-1 flex gap-1">
          <button
            type="button"
            onClick={() => setTab('staf')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'staf' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
            }`}
          >
            Daftar Staf
          </button>
          <button
            type="button"
            onClick={() => setTab('kode')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              tab === 'kode' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
            }`}
          >
            Kode Shift & Aturan
          </button>
          {currentUser.appRole === 'admin' && (
            <button
              type="button"
              onClick={() => setTab('akses')}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                tab === 'akses' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
              }`}
            >
              Hak Akses Modul
            </button>
          )}
        </div>
      </div>

      {savedNotice && (
        <div className="solid-surface rounded-2xl px-4 py-2.5 text-xs font-bold text-[var(--accent-sage)]">
          {savedNotice}
        </div>
      )}

      {tab === 'staf' ? (
        <div className="solid-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="px-3.5 py-1.5 rounded-full solid-muted text-xs font-extrabold">
              Ruang {divFilter === 'bar' ? 'Bar' : 'Kitchen'} ({staffList.filter((s) => s.division === divFilter && s.isActive).length} aktif)
            </span>

            {canEditSelectedDiv && (
              <button
                type="button"
                onClick={openNewStaff}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <UserPlus className="w-4 h-4" /> Tambah Staf Lengkap
              </button>
            )}
          </div>

          {canEditSelectedDiv && (
            <form
              onSubmit={handleQuickAddStaff}
              className="solid-muted rounded-2xl p-3 flex flex-wrap items-end gap-2"
            >
              <div className="flex-1 min-w-[170px]">
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  Tambah Staf Cepat ({divFilter === 'bar' ? 'Bar' : 'Kitchen'})
                </label>
                <input
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Ketik nama lengkap staf baru..."
                  className="w-full solid-surface rounded-xl px-3 py-2 text-xs sm:text-sm outline-none"
                />
              </div>
              <div className="w-36">
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  Jabatan
                </label>
                <input
                  value={quickPosition}
                  onChange={(e) => setQuickPosition(e.target.value)}
                  placeholder={divFilter === 'bar' ? 'Barista' : 'Cook Helper'}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-xs sm:text-sm outline-none"
                />
              </div>
              {quickName.trim().length > 0 && (
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-extrabold cursor-pointer animate-dropdown"
                >
                  <Save className="w-3.5 h-3.5" /> Simpan
                </button>
              )}
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-xs uppercase opacity-65 border-b border-[var(--border-solid)]">
                  <th className="text-left py-2.5 pr-3">Nama</th>
                  <th className="text-left py-2.5 px-2">Jabatan</th>
                  <th className="text-left py-2.5 px-2">Peran App</th>
                  <th className="text-left py-2.5 px-2">Alias Excel</th>
                  <th className="text-center py-2.5 px-2">Status</th>
                  {canEditSelectedDiv && <th className="text-right py-2.5 pl-2">Aksi</th>}
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((s) => (
                  <tr
                    key={s.id}
                    className={`border-b border-[var(--border-solid)] ${!s.isActive ? 'opacity-50' : ''}`}
                  >
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full shrink-0"
                          style={{ backgroundColor: s.badgeColor }}
                        />
                        <div>
                          <p className="font-bold">{s.fullName}</p>
                          <p className="text-xs opacity-65">Panggilan: {s.shortName}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 font-semibold">
                      {s.position}{' '}
                      {s.isLeader && (
                        <span className="ml-1 inline-flex items-center gap-0.5 text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-highlight)] text-[var(--text-primary)]">
                          <Shield className="w-2.5 h-2.5" /> Leader
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-2 text-xs font-semibold">{roleLabelId(s.appRole)}</td>
                    <td className="py-3 px-2 text-xs opacity-75">
                      {s.aliases.length > 0 ? s.aliases.join(', ') : '-'}
                    </td>
                    <td className="py-3 px-2 text-center">
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                          s.isActive
                            ? 'bg-[var(--accent-sage)]/20 text-[var(--text-primary)]'
                            : 'bg-neutral-500/20'
                        }`}
                      >
                        {s.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    {canEditSelectedDiv && (
                      <td className="py-3 pl-2 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingStaff(s)}
                          className="p-2 rounded-xl solid-muted hover:border-[var(--accent-primary)] cursor-pointer"
                          title="Ubah staf"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStaffActive(s.id)}
                          className="p-2 rounded-xl solid-muted hover:border-[var(--accent-primary)] cursor-pointer"
                          title={s.isActive ? 'Nonaktifkan staf' : 'Aktifkan kembali'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={s.id === currentUser.id}
                          onClick={() => setDeletingStaff(s)}
                          className="p-2 rounded-xl solid-muted hover:border-red-500 text-red-600 dark:text-red-400 disabled:opacity-35 cursor-pointer"
                          title={
                            s.id === currentUser.id
                              ? 'Akun aktif tidak bisa dihapus'
                              : 'Hapus staf'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'akses' ? (
        <div className="solid-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-base flex items-center gap-2">
                <Lock className="w-4 h-4 text-[var(--text-primary)]" /> Matriks Hak Akses Mars Hub
              </h2>
              <p className="text-xs opacity-70">
                Ubah izin modul untuk Captain Bar, Head Chef, dan Staf secara langsung. Staf otomatis dibatasi pada divisinya masing-masing.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="text-xs uppercase opacity-65 border-b border-[var(--border-solid)]">
                  <th className="text-left py-2.5 pr-3">Modul / Fitur</th>
                  {(['admin', 'captain_bar', 'head_chef', 'staf'] as AppRole[]).map((role) => (
                    <th key={role} className="text-center py-2.5 px-3">
                      {roleLabelId(role)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MODULE_LABELS.map((mod) => (
                  <tr key={mod.key} className="border-b border-[var(--border-solid)]">
                    <td className="py-3 pr-3">
                      <p className="font-bold text-xs sm:text-sm">{mod.label}</p>
                      <p className="text-[11px] opacity-65">{mod.desc}</p>
                    </td>
                    {(['admin', 'captain_bar', 'head_chef', 'staf'] as AppRole[]).map((role) => {
                      const checked = rolePermissions[role]?.[mod.key] ?? false;
                      const locked = role === 'admin' && mod.key === 'kelola_akses';
                      return (
                        <td key={role} className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={currentUser.appRole !== 'admin' || locked}
                            checked={checked}
                            onChange={(e) => {
                              updateRolePermission(role, mod.key, e.target.checked);
                              setSavedNotice(
                                `Hak akses "${mod.label}" untuk ${roleLabelId(role)} diperbarui.`,
                              );
                            }}
                            className="w-4 h-4 accent-[var(--accent-primary)] cursor-pointer"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Aturan Divisi */}
          <div className="solid-surface rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base">Aturan Divisi & Batas Waktu Libur</h2>
                <p className="text-xs opacity-70">
                  Jam selesai EV default 23.00 dan dapat diubah kapan saja.
                </p>
              </div>
              <span className="px-3 py-1.5 rounded-xl solid-muted text-xs font-extrabold">
                Ruang {divFilter === 'bar' ? 'Bar' : 'Kitchen'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="solid-muted rounded-2xl p-3">
                <label className="block text-xs font-bold mb-1">
                  Batas Pengajuan Libur (H-Hari)
                </label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  disabled={!canEditSelectedDiv}
                  value={activeRule.leaveDeadlineDaysBefore}
                  onChange={(e) =>
                    updateDivisionRules(divFilter, {
                      leaveDeadlineDaysBefore: Number(e.target.value) || 1,
                    })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
              <div className="solid-muted rounded-2xl p-3">
                <label className="block text-xs font-bold mb-1">
                  Selisih Jam Mingguan Maks (Jam)
                </label>
                <input
                  type="number"
                  min={0}
                  max={12}
                  step={0.5}
                  disabled={!canEditSelectedDiv}
                  value={activeRule.maxWeeklyHourDiff}
                  onChange={(e) =>
                    updateDivisionRules(divFilter, {
                      maxWeeklyHourDiff: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
              <div className="solid-muted rounded-2xl p-3">
                <label className="block text-xs font-bold mb-1">Jam Tutup (Acuan EV)</label>
                <input
                  type="time"
                  disabled={!canEditSelectedDiv}
                  value={activeRule.closingTime}
                  onChange={(e) => {
                    const val = e.target.value;
                    updateDivisionRules(divFilter, { closingTime: val });
                    if (shiftCodes.EV) {
                      upsertShiftCode({
                        ...shiftCodes.EV,
                        sessions: [{ start: '17:00', end: val }],
                      });
                    }
                  }}
                  className="w-full solid-surface rounded-xl px-3 py-1.5 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Daftar Kode Shift */}
          <div className="solid-surface rounded-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-base">Daftar Kode Shift</h2>
              {isPlanner && (
                <button
                  type="button"
                  onClick={() =>
                    setEditingCode({
                      code: '',
                      displayLabel: '',
                      isOff: false,
                      isSplit: false,
                      isMidExtra: false,
                      countsAsMorning: false,
                      countsAsEvening: false,
                      isClosing: false,
                      sessions: [{ start: '08:00', end: '16:00' }],
                      totalHours: 8,
                      colorHex: '#7BA7A0',
                      aliases: [],
                      sortOrder: sortedCodes.length + 1,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah Kode
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="text-xs uppercase opacity-65 border-b border-[var(--border-solid)]">
                    <th className="text-left py-2 pr-2">Kode</th>
                    <th className="text-left py-2 px-2">Label</th>
                    <th className="text-left py-2 px-2">Jam Kerja</th>
                    <th className="text-center py-2 px-2">Durasi</th>
                    <th className="text-left py-2 px-2">Kategori</th>
                    {isPlanner && <th className="text-right py-2 pl-2">Ubah</th>}
                  </tr>
                </thead>
                <tbody>
                  {sortedCodes.map((c) => (
                    <tr key={c.code} className="border-b border-[var(--border-solid)]">
                      <td className="py-2.5 pr-2">
                        <span
                          style={{ backgroundColor: c.colorHex }}
                          className="inline-block px-2.5 py-1 rounded-lg text-xs font-extrabold text-white"
                        >
                          {c.code}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-semibold">{c.displayLabel}</td>
                      <td className="py-2.5 px-2 text-xs tabular-nums">
                        {c.isOff
                          ? 'Libur'
                          : c.sessions.map((s) => `${s.start}–${s.end}`).join(' + ')}
                        {c.isEstimatedEnd && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[#E89B6C]/25">
                            asumsi
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-center font-bold tabular-nums">
                        {c.totalHours} jam
                      </td>
                      <td className="py-2.5 px-2 text-xs opacity-80">
                        {[
                          c.countsAsMorning && 'Pagi',
                          c.countsAsEvening && 'Sore',
                          c.isMidExtra && 'Mid Tambahan',
                          c.isSplit && 'Split',
                        ]
                          .filter(Boolean)
                          .join(' · ') || '-'}
                      </td>
                      {isPlanner && (
                        <td className="py-2.5 pl-2 text-right">
                          <button
                            type="button"
                            onClick={() => setEditingCode({ ...c, sessions: [...c.sessions] })}
                            className="p-2 rounded-xl solid-muted hover:border-[var(--accent-primary)] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit / Tambah Staf */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStaff}
            className="glass-modal animate-dropdown w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden p-5 gap-3"
          >
            <h3 className="font-extrabold text-lg shrink-0">
              {editingStaff.id ? 'Ubah Data Staf' : 'Tambah Staf Baru'}
            </h3>
            <div className="space-y-3 overflow-y-auto flex-1 pr-1">
              <div>
                <label className="block text-xs font-bold mb-1">Nama Lengkap</label>
                <input
                  required
                  value={editingStaff.fullName}
                  onChange={(e) => setEditingStaff({ ...editingStaff, fullName: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold mb-1">Nama Panggilan</label>
                  <input
                    value={editingStaff.shortName}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, shortName: e.target.value })
                    }
                    className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Warna Badge</label>
                  <input
                    type="color"
                    value={editingStaff.badgeColor}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, badgeColor: e.target.value })
                    }
                    className="w-full h-9 solid-surface rounded-xl p-1"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold mb-1">Divisi</label>
                  <select
                    value={editingStaff.division}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, division: e.target.value as Division })
                    }
                    className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="bar">Bar</option>
                    <option value="kitchen">Kitchen</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Jabatan</label>
                  <input
                    required
                    value={editingStaff.position}
                    onChange={(e) => setEditingStaff({ ...editingStaff, position: e.target.value })}
                    className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 items-center">
                <div>
                  <label className="block text-xs font-bold mb-1">Peran Aplikasi</label>
                  <select
                    value={editingStaff.appRole}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, appRole: e.target.value as AppRole })
                    }
                    className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                  >
                    <option value="staf">Staf</option>
                    <option value="captain_bar">Captain Bar</option>
                    <option value="head_chef">Head Chef</option>
                    {currentUser.appRole === 'admin' && <option value="admin">Admin</option>}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs font-bold pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingStaff.isLeader}
                    onChange={(e) =>
                      setEditingStaff({ ...editingStaff, isLeader: e.target.checked })
                    }
                  />
                  Pimpinan Shift (Head Chef / Capt)
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Alias Impor Excel (pisah koma)</label>
                <input
                  value={editingStaff.aliases.join(', ')}
                  onChange={(e) =>
                    setEditingStaff({
                      ...editingStaff,
                      aliases: e.target.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-solid)] shrink-0">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!editingStaff.fullName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" /> Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Staf */}
      {deletingStaff && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="glass-modal animate-dropdown w-full max-w-sm p-5 space-y-4">
            <h3 className="font-extrabold text-lg text-[var(--text-primary)]">Hapus Staf?</h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Anda yakin ingin menghapus <strong>{deletingStaff.fullName}</strong> (
              {deletingStaff.position}) dari daftar staf? Riwayat jadwal yang sudah terbit tetap
              tersimpan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingStaff(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStaff}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer hover:opacity-95"
              >
                <Trash2 className="w-3.5 h-3.5" /> Hapus Staf
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Edit Kode Shift */}
      {editingCode && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCode}
            className="glass-modal animate-dropdown w-full max-w-md p-5 space-y-4"
          >
            <h3 className="font-extrabold text-lg">Atur Kode Shift {editingCode.code}</h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold mb-1">Kode</label>
                <input
                  required
                  value={editingCode.code}
                  onChange={(e) => setEditingCode({ ...editingCode, code: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Warna</label>
                <input
                  type="color"
                  value={editingCode.colorHex}
                  onChange={(e) => setEditingCode({ ...editingCode, colorHex: e.target.value })}
                  className="w-full h-9 solid-surface rounded-xl p-1"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Label</label>
              <input
                required
                value={editingCode.displayLabel}
                onChange={(e) => setEditingCode({ ...editingCode, displayLabel: e.target.value })}
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
              />
            </div>

            {!editingCode.isOff && (
              <div className="space-y-2">
                <label className="block text-xs font-bold">Sesi Jam Kerja</label>
                {editingCode.sessions.map((sess, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="time"
                      value={sess.start}
                      onChange={(e) => {
                        const next = [...editingCode.sessions];
                        next[idx] = { ...next[idx], start: e.target.value };
                        setEditingCode({ ...editingCode, sessions: next });
                      }}
                      className="flex-1 solid-surface rounded-xl px-2.5 py-1.5 text-sm tabular-nums"
                    />
                    <span className="text-xs font-bold">s/d</span>
                    <input
                      type="time"
                      value={sess.end}
                      onChange={(e) => {
                        const next = [...editingCode.sessions];
                        next[idx] = { ...next[idx], end: e.target.value };
                        setEditingCode({ ...editingCode, sessions: next });
                      }}
                      className="flex-1 solid-surface rounded-xl px-2.5 py-1.5 text-sm tabular-nums"
                    />
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    setEditingCode({
                      ...editingCode,
                      isSplit: true,
                      sessions: [...editingCode.sessions, { start: '19:00', end: '23:00' }],
                    })
                  }
                  className="text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                >
                  + Tambah Sesi ke-2 (Split)
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs font-semibold">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingCode.countsAsMorning}
                  onChange={(e) =>
                    setEditingCode({ ...editingCode, countsAsMorning: e.target.checked })
                  }
                />
                Hitung Pagi
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingCode.countsAsEvening}
                  onChange={(e) =>
                    setEditingCode({ ...editingCode, countsAsEvening: e.target.checked })
                  }
                />
                Hitung Sore
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingCode.isClosing}
                  onChange={(e) => setEditingCode({ ...editingCode, isClosing: e.target.checked })}
                />
                Shift Tutup
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={editingCode.isMidExtra}
                  onChange={(e) => setEditingCode({ ...editingCode, isMidExtra: e.target.checked })}
                />
                Mid (Tambahan)
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCode(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                Simpan Kode
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
