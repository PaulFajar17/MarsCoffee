'use client';

import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarX2,
  CheckCircle2,
  Download,
  Lock,
  Settings2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import {
  MajooUploadPreview,
  computeMajooRecap,
  exportMajooRecapToExcelBuffer,
  parseKitchenMenuExcel,
  parseMajooSalesFile,
} from '@/lib/majoo';

export default function MenuRekapKitchenPage() {
  const { activeSpace, setActiveSpace, todayWib } = useMarsStore();
  const {
    canAccessModule,
    kitchenMenuItems,
    majooSales,
    majooColumnMapping,
    updateMajooColumnMapping,
    upsertKitchenMenuItems,
    importMajooSales,
    clearSampleMajooSales,
  } = useHubStore();

  const [recapMode, setRecapMode] = useState<'hari' | 'minggu' | 'bulan'>('minggu');
  const [anchorDate, setAnchorDate] = useState<string>(todayWib);
  const [showMapping, setShowMapping] = useState(false);
  const [mappingDraft, setMappingDraft] = useState(majooColumnMapping);
  const [preview, setPreview] = useState<MajooUploadPreview | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [showMenuTable, setShowMenuTable] = useState(false);

  const allowed = canAccessModule('menu_rekap');
  const sampleCount = useMemo(
    () => majooSales.filter((s) => s.isSample).length,
    [majooSales],
  );

  const recap = useMemo(
    () =>
      computeMajooRecap({
        sales: majooSales,
        mode: recapMode,
        anchorDate,
      }),
    [majooSales, recapMode, anchorDate],
  );

  if (!allowed) {
    return (
      <div className="solid-surface rounded-3xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-[var(--text-primary)] mx-auto" />
        <h1 className="text-lg font-extrabold">Akses Menu &amp; Rekap Dibatasi</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Modul Menu &amp; Rekap khusus untuk ruang Kitchen dan peran yang diberi izin Admin.
        </p>
      </div>
    );
  }

  if (activeSpace !== 'kitchen') {
    return (
      <div className="glass-card p-8 text-center space-y-4">
        <UtensilsCrossed className="w-9 h-9 text-[var(--accent-sage)] mx-auto" />
        <div>
          <h1 className="section-title text-[var(--text-primary)]">
            Menu &amp; Rekap Khusus Ruang Kitchen
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Saat ini Anda berada di Ruang Bar. Pindah ke Ruang Kitchen untuk mengelola daftar menu
            makanan Majoo dan rekap penjualannya.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveSpace('kitchen')}
          className="px-5 py-2.5 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-bold cursor-pointer"
        >
          Pindah ke Ruang Kitchen
        </button>
      </div>
    );
  }

  const handleUploadMajoo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const parsed = await parseMajooSalesFile({
      file,
      mapping: majooColumnMapping,
      kitchenMenu: kitchenMenuItems,
      existingSales: majooSales,
    });
    setPreview(parsed);
  };

  const handleSaveMajooPreview = () => {
    if (!preview) return;
    const res = importMajooSales({
      entries: preview.matchedFoodRows,
      sourceFile: preview.fileName,
    });
    setPreview(null);
    setToast(
      `Laporan "${preview.fileName}" disimpan: ${res.added} baris food ditambahkan` +
        (res.skippedDuplicates > 0 ? `, ${res.skippedDuplicates} data ganda dilewati.` : '.'),
    );
  };

  const handleUploadMenuFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const parsed = await parseKitchenMenuExcel(file);
    if (parsed.length === 0) {
      setToast('Tidak ada kolom FOOD / SKU yang terbaca dari file tersebut.');
      return;
    }
    const added = upsertKitchenMenuItems(parsed);
    setToast(`Daftar menu FOOD diperbarui (${parsed.length} diproses, ${added} baru).`);
  };

  const handleExportRecap = async () => {
    const buf = await exportMajooRecapToExcelBuffer({
      recap,
      sales: majooSales,
    });
    const blob = new Blob([buf.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_Menu_Kitchen_${recapMode}_${anchorDate}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Rekap penjualan Kitchen berhasil diekspor ke Excel.');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
            Menu &amp; Rekap · Kitchen
          </h1>
          <p className="label-text text-[var(--text-secondary)]">
            Daftar menu FOOD Majoo, unggah laporan harian (otomatis abaikan minuman &amp; cegah
            ganda), dan rekap porsi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMappingDraft(majooColumnMapping);
              setShowMapping((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl solid-surface text-xs font-bold cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Pemetaan Kolom
          </button>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer hover:opacity-95">
            <Upload className="w-3.5 h-3.5" /> Unggah Laporan Majoo
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={handleUploadMajoo}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {toast && (
        <div className="solid-surface rounded-2xl px-4 py-2.5 text-xs font-bold text-[var(--accent-sage)] flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Banner Data Contoh (bisa dihapus sekali klik) */}
      {sampleCount > 0 && (
        <div className="glass-card p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-1 rounded-full bg-[var(--accent-highlight)] text-[var(--text-primary)] text-[11px] font-extrabold">
              Data contoh
            </span>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Terdapat {sampleCount} baris data contoh untuk simulasi rekap Majoo.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const removed = clearSampleMajooSales();
              setToast(`${removed} baris data contoh dihapus.`);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl solid-surface text-xs font-bold text-[var(--text-primary)] hover:opacity-90 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Hapus Data Contoh
          </button>
        </div>
      )}

      {/* Pemetaan Kolom Majoo */}
      {showMapping && (
        <div className="solid-surface rounded-[18px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold">Pemetaan Kolom Laporan Majoo (Excel / CSV)</h2>
            <button type="button" onClick={() => setShowMapping(false)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {(
              [
                ['dateCol', 'Kolom Tanggal'],
                ['skuCol', 'Kolom SKU'],
                ['nameCol', 'Kolom Nama'],
                ['qtyCol', 'Kolom Jumlah'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-[11px] font-bold text-[var(--text-secondary)] mb-1">
                  {label}
                </label>
                <input
                  value={mappingDraft[key]}
                  onChange={(e) =>
                    setMappingDraft((prev) => ({ ...prev, [key]: e.target.value }))
                  }
                  className="w-full solid-muted rounded-xl px-3 py-1.5 text-xs font-bold"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                updateMajooColumnMapping(mappingDraft);
                setShowMapping(false);
                setToast('Pemetaan kolom Majoo diperbarui.');
              }}
              className="px-4 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
            >
              Simpan Pemetaan
            </button>
          </div>
        </div>
      )}

      {/* Pratinjau Unggah Laporan Majoo */}
      {preview && (
        <div className="glass-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="section-title text-[var(--text-primary)]">
                Pratinjau: {preview.fileName}
              </h2>
              <p className="label-text text-[var(--text-secondary)]">
                Cocok dengan menu FOOD: <strong>{preview.matchedFoodRows.length}</strong> ·
                Minuman/non-food diabaikan: <strong>{preview.ignoredNonFoodCount}</strong> ·
                Ganda dicegah: <strong>{preview.duplicateCount}</strong>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="px-3.5 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={preview.matchedFoodRows.length === 0}
                onClick={handleSaveMajooPreview}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold disabled:opacity-45 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" /> Simpan ({preview.matchedFoodRows.length})
              </button>
            </div>
          </div>

          {preview.matchedFoodRows.length > 0 && (
            <div className="solid-surface rounded-2xl p-3 max-h-56 overflow-y-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[11px] text-[var(--text-secondary)] border-b border-[var(--border-solid)]">
                    <th className="text-left py-1.5">Tanggal</th>
                    <th className="text-left py-1.5">SKU</th>
                    <th className="text-left py-1.5">Menu Food</th>
                    <th className="text-right py-1.5">Porsi</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.matchedFoodRows.slice(0, 20).map((r, idx) => (
                    <tr key={`${r.saleDate}-${r.sku}-${idx}`} className="border-b border-[var(--border-solid)]">
                      <td className="py-1.5 tabular-nums">{r.saleDate}</td>
                      <td className="py-1.5 font-mono font-bold">{r.sku}</td>
                      <td className="py-1.5 font-semibold">{r.menuName}</td>
                      <td className="py-1.5 text-right font-bold tabular-nums">{r.qtySold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Filter Periode Rekap & Ekspor Excel */}
      <div className="solid-surface rounded-[18px] p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="solid-muted rounded-full p-1 flex gap-1">
            {(
              [
                ['hari', 'Harian'],
                ['minggu', 'Minggu (Sen–Min)'],
                ['bulan', 'Bulanan'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setRecapMode(id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                  recapMode === id
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={anchorDate}
            onChange={(e) => setAnchorDate(e.target.value)}
            aria-label="Tanggal acuan rekap"
            className="solid-muted rounded-xl px-3 py-1.5 text-xs font-bold tabular-nums"
          />
        </div>

        <button
          type="button"
          onClick={handleExportRecap}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" /> Ekspor Excel
        </button>
      </div>

      {/* Ringkasan KPI Rekap */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="glass-card p-5 space-y-2">
          <p className="label-text font-semibold text-[var(--text-secondary)]">
            Total Porsi · {recap.periodLabel}
          </p>
          <p className="kpi-value text-[var(--text-primary)]">{recap.totalPortions}</p>
          <div className="flex items-center gap-1.5 text-xs font-bold">
            {recap.deltaPortions >= 0 ? (
              <TrendingUp className="w-4 h-4 text-[var(--accent-sage)]" />
            ) : (
              <TrendingDown className="w-4 h-4 text-[var(--text-primary)]" />
            )}
            <span className="text-[var(--text-secondary)]">
              {recap.deltaPortions >= 0 ? '+' : ''}
              {recap.deltaPortions} porsi
              {recap.deltaPct !== null ? ` (${recap.deltaPct >= 0 ? '+' : ''}${recap.deltaPct}%)` : ''}{' '}
              vs periode sebelumnya ({recap.previousTotalPortions})
            </span>
          </div>
          {recap.hasSampleData && (
            <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--accent-highlight)] text-[10px] font-bold">
              Mengandung Data contoh
            </span>
          )}
        </div>

        {/* 5 Terlaris */}
        <div className="glass-card p-5 space-y-2.5">
          <h2 className="section-title text-[var(--text-primary)]">5 Menu Terlaris</h2>
          {recap.top5.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Belum ada data di periode ini.</p>
          ) : (
            <div className="space-y-1.5">
              {recap.top5.map((item, idx) => (
                <div
                  key={item.sku}
                  className="solid-muted rounded-xl px-3 py-1.5 flex items-center justify-between text-xs"
                >
                  <span className="font-bold truncate pr-2">
                    {idx + 1}. {item.menuName}
                  </span>
                  <span className="font-extrabold tabular-nums shrink-0">{item.totalQty}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Paling Sedikit */}
        <div className="glass-card p-5 space-y-2.5">
          <h2 className="section-title text-[var(--text-primary)]">Paling Sedikit Terjual</h2>
          {recap.leastSold.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">Belum ada data di periode ini.</p>
          ) : (
            <div className="space-y-1.5">
              {recap.leastSold.map((item, idx) => (
                <div
                  key={item.sku}
                  className="solid-muted rounded-xl px-3 py-1.5 flex items-center justify-between text-xs"
                >
                  <span className="font-bold truncate pr-2">
                    {idx + 1}. {item.menuName}
                  </span>
                  <span className="font-extrabold tabular-nums shrink-0">{item.totalQty}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Penanda Tanggal Tanpa Data */}
      <div className="solid-surface rounded-[18px] p-4 space-y-2">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
          <CalendarX2 className="w-4 h-4 text-[var(--accent-sage)]" />
          <span>Tanggal Tanpa Data ({recap.missingDates.length} hari)</span>
        </div>
        {recap.missingDates.length === 0 ? (
          <p className="text-xs text-[var(--text-secondary)]">
            Semua tanggal pada periode ini sudah memiliki data penjualan.
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {recap.missingDates.map((d) => (
              <span
                key={d}
                className="px-2.5 py-1 rounded-full solid-muted text-[11px] font-bold tabular-nums text-[var(--text-secondary)]"
              >
                {d}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Daftar Menu Food (dari kolom FOOD di Kode_Unik_Daftar_Menu_Majoo.xlsx) */}
      <div className="solid-surface rounded-[18px] p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="section-title text-[var(--text-primary)]">
              Daftar Menu FOOD ({kitchenMenuItems.length} item)
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Sumber: kolom FOOD di <code>Kode_Unik_Daftar_Menu_Majoo.xlsx</code>. Hanya SKU di
              daftar ini yang dihitung saat unggah laporan Majoo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl solid-muted text-xs font-bold cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Perbarui Daftar Menu (.xlsx)
              <input
                type="file"
                accept=".xlsx,.csv"
                onChange={handleUploadMenuFile}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={() => setShowMenuTable((v) => !v)}
              className="px-3 py-1.5 rounded-xl solid-muted text-xs font-bold cursor-pointer"
            >
              {showMenuTable ? 'Sembunyikan' : 'Lihat Daftar'}
            </button>
          </div>
        </div>

        {showMenuTable && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
            {kitchenMenuItems.map((m) => (
              <div
                key={m.id}
                className="solid-muted rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-bold truncate">{m.name}</span>
                <span className="font-mono text-[11px] text-[var(--text-secondary)] shrink-0">
                  {m.sku}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Info ringkas jika belum ada penjualan sama sekali */}
      {majooSales.length === 0 && (
        <div className="solid-surface rounded-2xl p-4 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>Belum ada data penjualan Kitchen. Silakan unggah laporan Majoo (Excel/CSV).</span>
        </div>
      )}
    </div>
  );
}
