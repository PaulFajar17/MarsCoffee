'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  Upload,
  Warehouse,
} from 'lucide-react';
import { Division, ParsedImportPreview, ShiftCodeId } from '@/types/shift';
import { ParsedPurchaseStorePreview, ParsedStockOpnamePreview } from '@/types/hub';
import { useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { exportScheduleToExcelBuffer, parseScheduleExcelForPreview } from '@/lib/excel';
import {
  exportShoppingListToExcelBuffer,
  parsePurchaseStoreExcelForPreview,
  parseStockOpnameExcelForPreview,
} from '@/lib/inventory-excel';
import { addDays, formatDateShortId, getMondayOfWeek } from '@/lib/timezone';

type ImportCategory = 'jadwal' | 'stok' | 'gudang';

export default function ImporEksporPage() {
  const router = useRouter();
  const {
    todayWib,
    currentUser,
    staffList,
    shiftCodes,
    leaveRequests,
    canEditDivision,
    getOrCreateSchedule,
    commitExcelImport,
    upsertShiftCode,
  } = useMarsStore();
  const {
    shoppingList,
    canAccessStockDivision,
    canAccessModule,
    commitStockOpnameImport,
    commitPurchaseStoreImport,
  } = useHubStore();

  const currentMonday = getMondayOfWeek(todayWib);

  const [categoryTab, setCategoryTab] = useState<ImportCategory>('jadwal');
  const [division, setDivision] = useState<Division>(currentUser.division);
  const [weekStart, setWeekStart] = useState(currentMonday);
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [unknownCodeMap, setUnknownCodeMap] = useState<Record<string, ShiftCodeId | 'SKIP'>>({});

  // Stok Opname & Purchase Store import previews
  const [stokDiv, setStokDiv] = useState<Division>(currentUser.division);
  const [stokPreview, setStokPreview] = useState<ParsedStockOpnamePreview | null>(null);
  const [whPreview, setWhPreview] = useState<ParsedPurchaseStorePreview | null>(null);

  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const canImportJadwal = canEditDivision(division);
  const canImportStok = canAccessStockDivision(stokDiv);
  const canImportGudang = canAccessModule('gudang_belanja');

  const handleExportJadwal = async (bothDivisions: boolean) => {
    setLoading(true);
    try {
      const targets: Division[] = bothDivisions ? ['bar', 'kitchen'] : [division];
      const buf = await exportScheduleToExcelBuffer({
        schedules: targets.map((div) => ({
          division: div,
          schedule: getOrCreateSchedule(div, weekStart),
        })),
        staffList,
        shiftCodes,
        leaveRequests,
      });
      const blob = new Blob([buf.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Mars_Shift_${bothDivisions ? 'Bar_Kitchen' : division}_${weekStart}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('File Excel jadwal berhasil diekspor dengan format Mars Coffee.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileUploadJadwal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setMessage(null);
    try {
      const ab = await file.arrayBuffer();
      const parsed = await parseScheduleExcelForPreview({
        arrayBuffer: ab,
        fileName: file.name,
        targetDivision: division,
        targetWeekStart: weekStart,
        staffList,
        shiftCodes,
      });
      setPreview(parsed);
      const initialMap: Record<string, ShiftCodeId | 'SKIP'> = {};
      parsed.unknownCodes.forEach((c) => {
        initialMap[c] = 'SKIP';
      });
      setUnknownCodeMap(initialMap);
    } catch (err) {
      setMessage(
        `Gagal membaca file Excel: ${err instanceof Error ? err.message : 'Format tidak valid'}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNewCodeFromUnknown = (rawCode: string) => {
    upsertShiftCode({
      code: rawCode,
      displayLabel: `Kode Impor (${rawCode})`,
      isOff: false,
      isSplit: false,
      isMidExtra: true,
      countsAsMorning: false,
      countsAsEvening: false,
      isClosing: false,
      sessions: [{ start: '09:00', end: '17:00' }],
      totalHours: 8,
      colorHex: '#685157',
      aliases: [],
      sortOrder: Object.keys(shiftCodes).length + 1,
    });
    setUnknownCodeMap((prev) => ({ ...prev, [rawCode]: rawCode }));
    setMessage(
      `Kode baru "${rawCode}" ditambahkan ke daftar kode shift (09:00–17:00, bisa diubah di Staf & Kode).`,
    );
  };

  const handleCommitJadwal = () => {
    if (!preview) return;
    commitExcelImport({ preview, unknownCodeMap });
    setMessage('Jadwal berhasil diimpor sebagai Draf.');
    setPreview(null);
    setTimeout(() => router.push('/jadwal'), 600);
  };

  const handleUploadStok = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setMessage(null);
    try {
      const ab = await file.arrayBuffer();
      const parsed = await parseStockOpnameExcelForPreview({
        arrayBuffer: ab,
        fileName: file.name,
        division: stokDiv,
        referenceDate: todayWib,
      });
      setStokPreview(parsed);
    } catch (err) {
      setMessage(
        `Gagal membaca Stock Opname Excel: ${err instanceof Error ? err.message : 'Format tidak dikenali'}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCommitStok = () => {
    if (!stokPreview) return;
    const res = commitStockOpnameImport(stokPreview);
    setStokPreview(null);
    setMessage(
      `Berhasil mengimpor "${stokPreview.periodLabel}": ${res.addedItems} barang baru & ${res.addedTx} entri transaksi.`,
    );
    setTimeout(() => router.push('/stok'), 600);
  };

  const handleUploadGudang = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setMessage(null);
    try {
      const ab = await file.arrayBuffer();
      const parsed = await parsePurchaseStoreExcelForPreview({
        arrayBuffer: ab,
        fileName: file.name,
        referenceDate: todayWib,
      });
      setWhPreview(parsed);
    } catch (err) {
      setMessage(
        `Gagal membaca Purchase Store Excel: ${err instanceof Error ? err.message : 'Format tidak dikenali'}`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCommitGudang = () => {
    if (!whPreview) return;
    const res = commitPurchaseStoreImport(whPreview);
    setWhPreview(null);
    setMessage(
      `Purchase Store "${whPreview.fileName}" diimpor: ${res.addedItems} barang & ${res.addedTx} riwayat transaksi gudang.`,
    );
    setTimeout(() => router.push('/gudang'), 600);
  };

  const handleExportShoppingList = async () => {
    const buf = await exportShoppingListToExcelBuffer({
      items: shoppingList,
      exportedAtDate: todayWib,
    });
    const blob = new Blob([buf.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Daftar_Belanja_Mars_Coffee_${todayWib}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    setMessage('Daftar belanja diekspor ke Excel.');
  };

  const codeOptions = Object.values(shiftCodes).sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Impor & Ekspor Excel</h1>
          <p className="text-sm opacity-75">
            Semua impor menampilkan pratinjau validasi terlebih dahulu — data janggal ditandai tanpa diubah diam-diam.
          </p>
        </div>

        <div className="solid-surface rounded-2xl p-1 flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => setCategoryTab('jadwal')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              categoryTab === 'jadwal' ? 'bg-[#B4492D] text-white' : 'opacity-75'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Jadwal Shift
          </button>
          <button
            type="button"
            onClick={() => setCategoryTab('stok')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              categoryTab === 'stok' ? 'bg-[#B4492D] text-white' : 'opacity-75'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5" /> Stok Opname
          </button>
          <button
            type="button"
            onClick={() => setCategoryTab('gudang')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
              categoryTab === 'gudang' ? 'bg-[#B4492D] text-white' : 'opacity-75'
            }`}
          >
            <Warehouse className="w-3.5 h-3.5" /> Gudang & Belanja
          </button>
        </div>
      </div>

      {message && (
        <div className="solid-surface rounded-2xl px-4 py-3 text-xs font-bold text-[#7BA7A0] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {message}
        </div>
      )}

      {/* TAB 1: JADWAL SHIFT */}
      {categoryTab === 'jadwal' && (
        <>
          <div className="solid-surface rounded-3xl p-5 flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs font-bold mb-1">Divisi Target</label>
              <div className="solid-muted rounded-xl p-1 flex gap-1">
                {(['bar', 'kitchen'] as Division[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setDivision(d);
                      setPreview(null);
                    }}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                      division === d ? 'bg-[#B4492D] text-white' : 'opacity-75'
                    }`}
                  >
                    {d === 'bar' ? 'Barista' : 'Kitchen'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Minggu Mulai (Senin)</label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={weekStart}
                  onChange={(e) => setWeekStart(getMondayOfWeek(e.target.value))}
                  className="solid-muted rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setWeekStart(addDays(currentMonday, 7))}
                  className="px-3 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                >
                  Minggu Depan
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 ml-auto">
              <button
                type="button"
                disabled={loading}
                onClick={() => handleExportJadwal(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl solid-muted text-xs font-bold hover:border-[#B4492D] cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#B4492D]" /> Ekspor{' '}
                {division === 'bar' ? 'Bar' : 'Kitchen'}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => handleExportJadwal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" /> Ekspor Bar + Kitchen (.xlsx)
              </button>
            </div>
          </div>

          <div className="solid-surface rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-base">Impor Jadwal dari Excel (.xlsx)</h2>
                <p className="text-xs opacity-70">
                  Kompatibel dengan <code className="text-xs">Shift_Scedule_Bulanan.xlsx</code>.
                  Kode tak dikenal seperti &quot;IN&quot; ditanyakan sebelum disimpan.
                </p>
              </div>
              {canImportJadwal ? (
                <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B4492D] text-white text-xs font-bold cursor-pointer">
                  <Upload className="w-4 h-4" /> Pilih File .xlsx
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handleFileUploadJadwal}
                    className="hidden"
                  />
                </label>
              ) : (
                <span className="text-xs font-semibold opacity-65">
                  Hanya Captain Bar / Head Chef / Admin yang dapat mengimpor jadwal divisi ini.
                </span>
              )}
            </div>

            {preview && (
              <div className="space-y-4 pt-2 border-t border-[var(--border-solid)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold">
                    File: <span className="text-[#B4492D]">{preview.fileName}</span> · Sheet:{' '}
                    <span>{preview.sheetName}</span> · {preview.rows.length} baris staf
                  </p>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#E89B6C]/25">
                    {preview.issues.length} temuan validasi
                  </span>
                </div>

                {preview.unknownCodes.length > 0 && (
                  <div className="rounded-2xl p-4 bg-[#E89B6C]/20 border border-[#E89B6C] space-y-3">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#B4492D]">
                      <AlertTriangle className="w-4 h-4" />
                      Ditemukan Kode di Luar Daftar ({preview.unknownCodes.join(', ')})
                    </div>
                    <div className="space-y-2">
                      {preview.unknownCodes.map((rawCode) => (
                        <div
                          key={rawCode}
                          className="solid-surface rounded-xl p-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-[#2B1A1F] text-white">
                            {rawCode}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={unknownCodeMap[rawCode] ?? 'SKIP'}
                              onChange={(e) =>
                                setUnknownCodeMap((prev) => ({
                                  ...prev,
                                  [rawCode]: e.target.value,
                                }))
                              }
                              className="solid-muted rounded-xl px-3 py-1.5 text-xs font-semibold"
                            >
                              <option value="SKIP">Abaikan / Kosongkan sel ini</option>
                              {codeOptions.map((c) => (
                                <option key={c.code} value={c.code}>
                                  Petakan ke {c.code} ({c.displayLabel})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleCreateNewCodeFromUnknown(rawCode)}
                              className="px-3 py-1.5 rounded-xl bg-[#7BA7A0] text-white text-xs font-bold cursor-pointer"
                            >
                              + Jadikan Kode Shift Baru
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto rounded-2xl border border-[var(--border-solid)]">
                  <table className="w-full text-xs border-collapse">
                    <thead className="solid-muted">
                      <tr>
                        <th className="text-left p-2.5">Nama Excel</th>
                        <th className="text-left p-2.5">Cocok dengan Staf</th>
                        {preview.dates.map((d) => (
                          <th key={d} className="text-center p-2.5">
                            {formatDateShortId(d)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.map((row) => {
                        const matched = staffList.find((s) => s.id === row.matchedStaffId);
                        return (
                          <tr key={row.rowIndex} className="border-t border-[var(--border-solid)]">
                            <td className="p-2.5 font-bold">
                              {row.rawName}
                              <span className="block text-[10px] opacity-65">{row.rawPosition}</span>
                            </td>
                            <td className="p-2.5">
                              {matched ? (
                                <span className="text-[#7BA7A0] font-bold">{matched.shortName}</span>
                              ) : (
                                <span className="text-[#DC2626] font-bold">Tidak cocok</span>
                              )}
                            </td>
                            {preview.dates.map((d) => {
                              const c = row.cells[d];
                              const resolved =
                                c.resolvedCode ??
                                (c.rawCode && unknownCodeMap[c.rawCode] !== 'SKIP'
                                  ? unknownCodeMap[c.rawCode]
                                  : null);
                              return (
                                <td key={d} className="p-1.5 text-center">
                                  <span
                                    className={`inline-block px-2 py-1 rounded-lg font-bold ${
                                      c.status === 'unknown_code' && !resolved
                                        ? 'bg-[#E89B6C]/35 text-[#B4492D] border border-[#B4492D]'
                                        : c.status === 'empty'
                                          ? 'bg-neutral-500/15 opacity-60'
                                          : 'solid-muted'
                                    }`}
                                  >
                                    {resolved ?? (c.rawCode || '—')}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {preview.issues.length > 0 && (
                  <div className="solid-muted rounded-2xl p-3 max-h-40 overflow-y-auto space-y-1">
                    {preview.issues.map((iss, idx) => (
                      <p key={idx} className="text-[11px] font-medium">
                        • Baris {iss.rowIndex}: {iss.message}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="px-4 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleCommitJadwal}
                    className="px-5 py-2 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
                  >
                    Simpan ke Draf Jadwal
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* TAB 2: IMPOR STOK OPNAME BAR / KITCHEN DENGAN PRATINJAU */}
      {categoryTab === 'stok' && (
        <div className="solid-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-base">
                Impor Stock Opname Bar / Kitchen (.xlsx) dengan Pratinjau & Pembanding
              </h2>
              <p className="text-xs opacity-70">
                Mendukung <code className="text-xs">Stock Opname Bar 26 Nov.xlsx</code> &{' '}
                <code className="text-xs">Stock Opname Kitchen 26 Nov.xlsx</code>. Menandai barang ganda, typo satuan (mis. &quot;pakc&quot;), sel error (#REF!), tanggal janggal, dan stok minus.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="solid-muted rounded-xl p-1 flex gap-1">
                {(['bar', 'kitchen'] as Division[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setStokDiv(d);
                      setStokPreview(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      stokDiv === d ? 'bg-[#B4492D] text-white' : 'opacity-75'
                    }`}
                  >
                    {d === 'bar' ? 'Bar' : 'Kitchen'}
                  </button>
                ))}
              </div>
              {canImportStok ? (
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B4492D] text-white text-xs font-bold cursor-pointer">
                  <Upload className="w-4 h-4" /> Pilih File Stock Opname
                  <input type="file" accept=".xlsx" onChange={handleUploadStok} className="hidden" />
                </label>
              ) : (
                <span className="text-xs font-semibold opacity-65">Tidak memiliki akses divisi ini.</span>
              )}
            </div>
          </div>

          {stokPreview && (
            <div className="space-y-4 pt-2 border-t border-[var(--border-solid)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold">
                  File: <span className="text-[#B4492D]">{stokPreview.fileName}</span> ·{' '}
                  {stokPreview.periodLabel} · {stokPreview.items.length} barang
                </p>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#E89B6C]/25">
                  {stokPreview.issues.length} peringatan data
                </span>
              </div>

              {stokPreview.issues.length > 0 && (
                <div className="rounded-2xl p-4 bg-[#E89B6C]/20 border border-[#E89B6C] space-y-2">
                  <p className="text-xs font-extrabold text-[#B4492D] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Temuan Validasi Excel (Tidak Diubah Diam-Diam)
                  </p>
                  <div className="max-h-44 overflow-y-auto space-y-1 text-xs">
                    {stokPreview.issues.map((iss) => (
                      <p key={iss.id}>
                        • [{iss.sheetName} #{iss.rowNumber}] <strong>{iss.itemName}</strong>:{' '}
                        {iss.message}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-2xl border border-[var(--border-solid)] max-h-96 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="solid-muted sticky top-0">
                    <tr>
                      <th className="text-left p-2.5">Level</th>
                      <th className="text-left p-2.5">Nama Barang</th>
                      <th className="text-right p-2.5">Awal</th>
                      <th className="text-right p-2.5">Masuk</th>
                      <th className="text-right p-2.5">Keluar</th>
                      <th className="text-right p-2.5">Waste</th>
                      <th className="text-right p-2.5">Excel Akhir</th>
                      <th className="text-right p-2.5">Rumus Sistem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stokPreview.items.map((it, idx) => {
                      const diff = Math.abs(it.excelEnding - it.computedEnding) > 0.01;
                      return (
                        <tr key={idx} className="border-t border-[var(--border-solid)]">
                          <td className="p-2 uppercase font-bold">{it.stockLevel}</td>
                          <td className="p-2 font-bold">
                            {it.name} <span className="opacity-65 font-normal">({it.unit})</span>
                          </td>
                          <td className="p-2 text-right tabular-nums">{it.openingBalance}</td>
                          <td className="p-2 text-right tabular-nums">{it.excelIn}</td>
                          <td className="p-2 text-right tabular-nums">{it.excelOut}</td>
                          <td className="p-2 text-right tabular-nums">{it.excelWaste}</td>
                          <td className="p-2 text-right tabular-nums font-bold">{it.excelEnding}</td>
                          <td
                            className={`p-2 text-right tabular-nums font-extrabold ${
                              diff ? 'text-[#B4492D]' : 'text-[#7BA7A0]'
                            }`}
                          >
                            {it.computedEnding}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setStokPreview(null)}
                  className="px-4 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCommitStok}
                  className="px-5 py-2 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
                >
                  Impor sebagai Periode Aktif
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: IMPOR PURCHASE STORE & EKSPOR BELANJA */}
      {categoryTab === 'gudang' && (
        <div className="solid-surface rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-bold text-base">
                Impor Purchase Store (.xlsx) & Ekspor Daftar Belanja
              </h2>
              <p className="text-xs opacity-70">
                Menandai nama ganda, kolom Satuan/Kategori tertukar, slot kode kosong (B0065..), dan ketidakcocokan satuan.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportShoppingList}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#B4492D]" /> Ekspor Daftar Belanja (.xlsx)
              </button>
              {canImportGudang && (
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B4492D] text-white text-xs font-bold cursor-pointer">
                  <Upload className="w-4 h-4" /> Pilih File Purchase Store
                  <input
                    type="file"
                    accept=".xlsx"
                    onChange={handleUploadGudang}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {whPreview && (
            <div className="space-y-4 pt-2 border-t border-[var(--border-solid)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold">
                  File: <span className="text-[#B4492D]">{whPreview.fileName}</span> ·{' '}
                  {whPreview.items.length} master barang · {whPreview.transactions.length} transaksi
                </p>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#E89B6C]/25">
                  {whPreview.issues.length} temuan validasi
                </span>
              </div>

              {whPreview.issues.length > 0 && (
                <div className="rounded-2xl p-4 bg-[#E89B6C]/20 border border-[#E89B6C] space-y-2">
                  <p className="text-xs font-extrabold text-[#B4492D] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> Catatan Anomali Purchase Store
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-1 text-xs">
                    {whPreview.issues.map((iss) => (
                      <p key={iss.id}>
                        • [{iss.sheetName} #{iss.rowNumber}] <strong>{iss.itemName}</strong>:{' '}
                        {iss.message}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              <div className="overflow-x-auto rounded-2xl border border-[var(--border-solid)] max-h-80 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead className="solid-muted sticky top-0">
                    <tr>
                      <th className="text-left p-2.5">Kode</th>
                      <th className="text-left p-2.5">Nama Barang</th>
                      <th className="text-left p-2.5">Kategori · Satuan</th>
                      <th className="text-right p-2.5">Masuk</th>
                      <th className="text-right p-2.5">Keluar</th>
                      <th className="text-right p-2.5">Sisa Excel</th>
                      <th className="text-right p-2.5">Sisa Sistem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {whPreview.items.map((it) => (
                      <tr key={it.code} className="border-t border-[var(--border-solid)]">
                        <td className="p-2 font-mono font-bold">{it.code}</td>
                        <td className="p-2 font-bold">{it.name}</td>
                        <td className="p-2">
                          {it.category} · {it.unit}
                        </td>
                        <td className="p-2 text-right tabular-nums">{it.excelIn}</td>
                        <td className="p-2 text-right tabular-nums">{it.excelOut}</td>
                        <td className="p-2 text-right tabular-nums">{it.excelBalance}</td>
                        <td className="p-2 text-right tabular-nums font-bold text-[#7BA7A0]">
                          {it.computedBalance}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWhPreview(null)}
                  className="px-4 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleCommitGudang}
                  className="px-5 py-2 rounded-xl bg-[#B4492D] text-[#F3E9E4] text-xs font-bold cursor-pointer"
                >
                  Simpan ke Gudang
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
