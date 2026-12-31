'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ClipboardList,
  Download,
  Filter,
  History,
  Lock,
  PackageCheck,
  Plus,
  Scale,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  X,
} from 'lucide-react';
import { Division } from '@/types/shift';
import { InventoryItem, InventoryTxType, StockLevel } from '@/types/hub';
import { useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { computeUseNetWeight, roundQty } from '@/lib/inventory-math';
import { exportStockOpnamePeriodToExcelBuffer } from '@/lib/inventory-excel';

type StokViewTab = 'ringkasan' | 'opname_cepat' | 'riwayat' | 'pengaturan';

export default function StokOpnamePage() {
  const { currentUser, todayWib } = useMarsStore();
  const {
    periods,
    items,
    inventoryTx,
    pendingTransfersByDivision,
    canAccessStockDivision,
    canApproveCorrection,
    getOpenPeriod,
    getDivisionSummary,
    recordInventoryTransaction,
    reviewCorrectionRequest,
    recordBatchOpnameCounts,
    closeInventoryPeriod,
    confirmWarehouseTransfer,
    upsertInventoryItem,
  } = useHubStore();

  const canBar = canAccessStockDivision('bar');
  const canKitchen = canAccessStockDivision('kitchen');

  const initialDiv: Division =
    currentUser.division === 'kitchen' && canKitchen
      ? 'kitchen'
      : canBar
        ? 'bar'
        : 'kitchen';

  const [division, setDivision] = useState<Division>(initialDiv);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('');
  const [levelFilter, setLevelFilter] = useState<StockLevel | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<StokViewTab>('ringkasan');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);

  // Riwayat filters
  const [histStartDate, setHistStartDate] = useState('2026-11-01');
  const [histEndDate, setHistEndDate] = useState('2027-12-31');
  const [histType, setHistType] = useState<InventoryTxType | 'all'>('all');

  // Transaction Modal
  const [txModalItem, setTxModalItem] = useState<InventoryItem | null>(null);
  const [txType, setTxType] = useState<InventoryTxType>('in');
  const [txQty, setTxQty] = useState('');
  const [txGrossWeight, setTxGrossWeight] = useState('');
  const [txReason, setTxReason] = useState('');
  const [txAllowNeg, setTxAllowNeg] = useState(false);
  const [txNeedsNegConfirm, setTxNeedsNegConfirm] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Opname Cepat state: map itemId -> raw string (gross weight for Use, net count for Central/Prep)
  const [quickInputs, setQuickInputs] = useState<Record<string, string>>({});

  // Tutup periode modal
  const [showClosePeriod, setShowClosePeriod] = useState(false);
  const [nextPeriodName, setNextPeriodName] = useState('');

  // Item / Min stock editor modal
  const [editingItem, setEditingItem] = useState<(Omit<InventoryItem, 'id'> & { id?: string }) | null>(
    null,
  );

  const [toast, setToast] = useState<string | null>(null);

  const divisionPeriods = useMemo(
    () => periods.filter((p) => p.division === division),
    [periods, division],
  );
  const openPeriod = getOpenPeriod(division);
  const activePeriod =
    divisionPeriods.find((p) => p.id === selectedPeriodId) ?? openPeriod;
  const isPeriodOpen = activePeriod.status === 'open';

  const canManageDiv = canApproveCorrection(division);

  const allowedLevels: StockLevel[] =
    division === 'bar' ? ['central', 'use'] : ['central', 'prep', 'use'];

  const summaryRows = useMemo(
    () => getDivisionSummary(division, activePeriod.id),
    [getDivisionSummary, division, activePeriod.id],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const row of summaryRows) {
      if (row.item.category) set.add(row.item.category);
    }
    return Array.from(set).sort();
  }, [summaryRows]);

  const filteredSummary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return summaryRows.filter((row) => {
      if (levelFilter !== 'all' && row.item.stockLevel !== levelFilter) return false;
      if (categoryFilter !== 'all' && row.item.category !== categoryFilter) return false;
      if (onlyLowStock && !row.isLowStock) return false;
      if (q && !row.item.name.toLowerCase().includes(q) && !row.item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [summaryRows, levelFilter, categoryFilter, onlyLowStock, searchQuery]);

  // Grouped for Opname Cepat (one-hand mobile mode)
  const quickGrouped = useMemo(() => {
    const map = new Map<string, typeof filteredSummary>();
    for (const row of filteredSummary) {
      const cat = `${row.item.stockLevel?.toUpperCase() ?? ''} · ${row.item.category}`;
      const arr = map.get(cat) ?? [];
      arr.push(row);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [filteredSummary]);

  const itemsById = useMemo(() => {
    const rec: Record<string, InventoryItem> = {};
    for (const it of items) rec[it.id] = it;
    return rec;
  }, [items]);

  const incomingTransfers = pendingTransfersByDivision[division];

  const pendingCorrections = useMemo(
    () =>
      inventoryTx.filter(
        (t) =>
          t.division === division &&
          t.periodId === activePeriod.id &&
          t.approvalStatus === 'pending',
      ),
    [inventoryTx, division, activePeriod.id],
  );

  const filteredHistory = useMemo(() => {
    return inventoryTx.filter((t) => {
      if (t.division !== division || t.periodId !== activePeriod.id) return false;
      if (histType !== 'all' && t.txType !== histType) return false;
      if (histStartDate && t.recordedDate < histStartDate) return false;
      if (histEndDate && t.recordedDate > histEndDate) return false;
      return true;
    });
  }, [inventoryTx, division, activePeriod.id, histType, histStartDate, histEndDate]);

  if (!canBar && !canKitchen) {
    return (
      <div className="solid-surface rounded-3xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-[var(--text-primary)] mx-auto" />
        <h1 className="text-lg font-extrabold">Akses Stok Opname Dibatasi</h1>
        <p className="text-sm opacity-75">
          Peran Anda saat ini tidak memiliki izin membuka modul Stok Opname. Hubungi Admin bila diperlukan.
        </p>
      </div>
    );
  }

  const openTxModal = (item: InventoryItem, presetType: InventoryTxType = 'in') => {
    setTxModalItem(item);
    setTxType(presetType);
    setTxQty('');
    setTxGrossWeight('');
    setTxReason('');
    setTxAllowNeg(false);
    setTxNeedsNegConfirm(false);
    setTxError(null);
  };

  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txModalItem) return;

    let finalQty = Number(txQty);
    let grossNum: number | undefined;
    if (txModalItem.stockLevel === 'use' && txType === 'out' && txGrossWeight !== '') {
      grossNum = Number(txGrossWeight);
      const net = computeUseNetWeight(grossNum, txModalItem.containerTareWeight);
      const currentSys = summaryRows.find((r) => r.item.id === txModalItem.id)?.systemStock ?? 0;
      if (net !== null && txQty === '') {
        // Jika staf menimbang sisa fisik untuk keluar harian, selisih pemakaian = sistem - sisa bersih
        finalQty = roundQty(Math.max(0, currentSys - net));
      }
    }

    const res = recordInventoryTransaction({
      division,
      periodId: activePeriod.id,
      itemId: txModalItem.id,
      txType,
      quantity: finalQty,
      grossWeight: grossNum,
      reason: txReason,
      allowNegativeConfirmed: txAllowNeg,
    });

    if (!res.ok) {
      setTxError(res.error ?? 'Gagal mencatat transaksi.');
      if (res.requiresNegativeConfirm) setTxNeedsNegConfirm(true);
      return;
    }

    setToast(
      txType === 'correction' && !canManageDiv
        ? `Koreksi "${txModalItem.name}" diajukan, menunggu persetujuan pimpinan.`
        : `Transaksi ${txType.toUpperCase()} "${txModalItem.name}" tersimpan.`,
    );
    setTxModalItem(null);
  };

  const handleSaveQuickOpname = () => {
    const entries: Array<{ itemId: string; physicalQty?: number; grossWeight?: number }> = [];
    for (const row of filteredSummary) {
      const raw = quickInputs[row.item.id];
      if (raw === undefined || raw.trim() === '') continue;
      const num = Number(raw);
      if (!Number.isFinite(num)) continue;
      if (row.item.stockLevel === 'use') {
        entries.push({ itemId: row.item.id, grossWeight: num });
      } else {
        entries.push({ itemId: row.item.id, physicalQty: num });
      }
    }
    if (entries.length === 0) {
      setToast('Isi minimal satu angka hasil hitung fisik terlebih dahulu.');
      return;
    }
    const saved = recordBatchOpnameCounts({
      division,
      periodId: activePeriod.id,
      entries,
    });
    setQuickInputs({});
    setToast(`${saved} hasil hitung fisik berhasil disimpan ke periode ${activePeriod.name}.`);
    setActiveTab('ringkasan');
  };

  const handleClosePeriod = (e: React.FormEvent) => {
    e.preventDefault();
    const res = closeInventoryPeriod(division, nextPeriodName || `Periode Baru ${todayWib}`);
    setShowClosePeriod(false);
    setNextPeriodName('');
    setSelectedPeriodId('');
    setToast(res.message);
  };

  const handleExportPeriod = async () => {
    const buf = await exportStockOpnamePeriodToExcelBuffer({
      division,
      period: activePeriod,
      summaryRows,
      transactions: inventoryTx,
      itemsById,
    });
    const blob = new Blob([buf.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Stok_Opname_${division}_${activePeriod.name.replace(/\s+/g, '_')}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editingItem.name.trim()) return;
    upsertInventoryItem(editingItem);
    setToast(`Master barang "${editingItem.name}" disimpan.`);
    setEditingItem(null);
  };

  return (
    <div className="space-y-5">
      {/* Header & Division Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Stok Opname {division === 'bar' ? 'Bar' : 'Kitchen'}
          </h1>
          <p className="text-sm opacity-75">
            {division === 'bar'
              ? 'Level Central (kemasan) & Use (timbangan - berat botol). Riwayat tidak bisa dihapus.'
              : 'Level Central, Prep, & Use (timbangan - berat wadah). Riwayat tidak bisa dihapus.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="solid-surface rounded-2xl p-1 flex gap-1">
            {canBar && (
              <button
                type="button"
                onClick={() => {
                  setDivision('bar');
                  setSelectedPeriodId('');
                  setLevelFilter('all');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  division === 'bar' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                }`}
              >
                Bar (Central & Use)
              </button>
            )}
            {canKitchen && (
              <button
                type="button"
                onClick={() => {
                  setDivision('kitchen');
                  setSelectedPeriodId('');
                  setLevelFilter('all');
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                  division === 'kitchen' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                }`}
              >
                Kitchen (Central, Prep, Use)
              </button>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div className="solid-surface rounded-2xl px-4 py-2.5 text-xs font-bold text-[var(--accent-sage)] flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="opacity-70 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Penerimaan dari Gudang ('menunggu_diterima') -> Konfirmasi masuk ke Central tanpa double entry */}
      {incomingTransfers.length > 0 && (
        <div className="glass-hero rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-sm font-extrabold text-[var(--text-primary)]">
              <PackageCheck className="w-4 h-4" />
              {incomingTransfers.length} Kiriman Gudang Menunggu Diterima di Central{' '}
              {division === 'bar' ? 'Bar' : 'Kitchen'}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {incomingTransfers.map((tr) => {
              const target = itemsById[tr.targetItemId];
              return (
                <div
                  key={tr.id}
                  className="solid-surface rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-sm font-bold">{target?.name ?? tr.targetItemId}</p>
                    <p className="text-xs opacity-75">
                      Jumlah: <strong className="text-[var(--text-primary)]">{tr.quantity} {tr.unit}</strong> ·
                      Dikirim {tr.issuedBy} ({tr.issuedDate})
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        confirmWarehouseTransfer(tr.id, true);
                        setToast(
                          `${target?.name ?? 'Barang'} (${tr.quantity} ${tr.unit}) dikonfirmasi masuk Central.`,
                        );
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--accent-sage)] text-[#F4EFE5] text-xs font-bold cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Terima ke Central
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmWarehouseTransfer(tr.id, false)}
                      className="px-2.5 py-1.5 rounded-xl solid-muted text-xs font-bold opacity-80 cursor-pointer"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Bar Kontrol Periode, Mode View & Pencarian */}
      <div className="solid-surface rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Pilih periode"
              value={activePeriod.id}
              onChange={(e) => setSelectedPeriodId(e.target.value)}
              className="solid-muted rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
            >
              {divisionPeriods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status === 'open' ? 'Aktif' : `Tutup ${p.endDate ?? ''}`})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleExportPeriod}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl solid-muted text-xs font-bold hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Ekspor Periode
            </button>

            {canManageDiv && isPeriodOpen && (
              <button
                type="button"
                onClick={() => {
                  setNextPeriodName(`Periode ${todayWib}`);
                  setShowClosePeriod(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" /> Tutup Periode
              </button>
            )}
          </div>

          {/* Tab Mode Tampilan */}
          <div className="flex flex-wrap gap-1 solid-muted rounded-2xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('ringkasan')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'ringkasan' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" /> Ringkasan
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('opname_cepat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'opname_cepat' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" /> Opname Cepat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('riwayat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'riwayat' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Riwayat
              {pendingCorrections.length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-white/25 text-[10px]">
                  {pendingCorrections.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pengaturan')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'pengaturan' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" /> Batas Min & Tare
            </button>
          </div>
        </div>

        {(activeTab === 'ringkasan' || activeTab === 'opname_cepat') && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--border-solid)]">
            <div className="flex gap-1 solid-muted rounded-xl p-1">
              <button
                type="button"
                onClick={() => setLevelFilter('all')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  levelFilter === 'all' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                }`}
              >
                Semua Level
              </button>
              {allowedLevels.map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevelFilter(lv)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold uppercase cursor-pointer ${
                    levelFilter === lv ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama barang / kategori..."
              className="flex-1 min-w-[180px] solid-muted rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
            />

            <label className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl solid-muted cursor-pointer">
              <input
                type="checkbox"
                checked={onlyLowStock}
                onChange={(e) => setOnlyLowStock(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              Stok Menipis Saja
            </label>
          </div>
        )}

        {/* Filter Pil Kategori */}
        {(activeTab === 'ringkasan' || activeTab === 'opname_cepat') && categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'all'
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                  : 'solid-muted text-[var(--text-secondary)]'
              }`}
            >
              Semua Kategori
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'solid-muted text-[var(--text-secondary)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: RINGKASAN & SELISIH */}
      {activeTab === 'ringkasan' && (
        <>
          {/* Mobile Cards: Filter pil kategori, pencarian, tombol -/+ besar, angka bisa diketik */}
          <div className="md:hidden space-y-3">
            {isPeriodOpen && Object.values(quickInputs).some((v) => v.trim() !== '') && (
              <button
                type="button"
                onClick={handleSaveQuickOpname}
                className="w-full py-3 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-extrabold shadow-md cursor-pointer"
              >
                Simpan Hitung Fisik
              </button>
            )}
            {filteredSummary.map((row) => {
              const it = row.item;
              const isUse = it.stockLevel === 'use';
              const valStr = quickInputs[it.id] ?? '';
              const step = isUse ? 50 : 1;
              return (
                <div key={it.id} className="solid-surface rounded-[18px] p-3.5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--text-primary)] leading-snug">
                        {it.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {it.category} · <span className="uppercase font-bold">{it.stockLevel}</span>{' '}
                        · Sistem: <strong className="tabular-nums">{row.systemStock} {it.unit}</strong>
                      </p>
                    </div>
                    {row.isLowStock && (
                      <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-highlight)] text-[var(--text-primary)] text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" /> Menipis
                      </span>
                    )}
                  </div>

                  {isPeriodOpen && (
                    <>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={`Kurangi ${it.name}`}
                          onClick={() => {
                            const cur = Number(valStr || row.systemStock) || 0;
                            setQuickInputs((prev) => ({
                              ...prev,
                              [it.id]: String(Math.max(0, roundQty(cur - step))),
                            }));
                          }}
                          className="w-12 h-12 rounded-2xl solid-muted text-xl font-extrabold cursor-pointer active:scale-95 shrink-0"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          value={valStr}
                          onChange={(e) =>
                            setQuickInputs((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          placeholder={String(row.latestPhysicalQty ?? row.systemStock)}
                          aria-label={`Hitung fisik ${it.name}`}
                          className="flex-1 min-w-0 h-12 solid-muted rounded-2xl px-3 text-center text-lg font-extrabold tabular-nums outline-none"
                        />
                        <button
                          type="button"
                          aria-label={`Tambah ${it.name}`}
                          onClick={() => {
                            const cur = Number(valStr || row.systemStock) || 0;
                            setQuickInputs((prev) => ({
                              ...prev,
                              [it.id]: String(roundQty(cur + step)),
                            }));
                          }}
                          className="w-12 h-12 rounded-2xl solid-muted text-xl font-extrabold cursor-pointer active:scale-95 shrink-0"
                        >
                          +
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'in')}
                          className="py-1.5 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                        >
                          +Masuk
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'out')}
                          className="py-1.5 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                        >
                          -Keluar
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'waste')}
                          className="py-1.5 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                        >
                          Waste
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden md:block solid-surface rounded-3xl p-4 sm:p-5 overflow-x-auto">
          <table className="w-full text-xs sm:text-sm border-collapse min-w-[780px]">
            <thead>
              <tr className="text-[11px] uppercase opacity-65 border-b border-[var(--border-solid)]">
                <th className="text-left py-2.5 pr-3">Barang</th>
                <th className="text-center py-2.5 px-2">Level</th>
                <th className="text-right py-2.5 px-2">Awal</th>
                <th className="text-right py-2.5 px-2">Masuk</th>
                <th className="text-right py-2.5 px-2">Keluar</th>
                <th className="text-right py-2.5 px-2">Waste</th>
                <th className="text-right py-2.5 px-2">Sisa Sistem</th>
                <th className="text-right py-2.5 px-2">Hitung Fisik</th>
                <th className="text-right py-2.5 px-2">Selisih</th>
                <th className="text-right py-2.5 px-2">Min</th>
                {isPeriodOpen && <th className="text-right py-2.5 pl-2">Catat</th>}
              </tr>
            </thead>
            <tbody>
              {filteredSummary.map((row) => {
                const it = row.item;
                return (
                  <tr key={it.id} className="border-b border-[var(--border-solid)] hover:bg-[var(--accent-highlight)]/30">
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-2">
                        <div>
                          <p className="font-bold leading-snug">{it.name}</p>
                          <p className="text-[11px] opacity-65">
                            {it.category} · {it.unit}
                            {it.stockLevel === 'use' && (it.containerTareWeight ?? 0) > 0
                              ? ` · Berat wadah ${it.containerTareWeight}${it.unit}`
                              : ''}
                          </p>
                        </div>
                        {row.isLowStock && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--accent-highlight)] text-[var(--text-primary)] text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" /> Menipis
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-2 text-center">
                      <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full solid-muted">
                        {it.stockLevel}
                      </span>
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">{row.openingBalance}</td>
                    <td className="py-3 px-2 text-right tabular-nums text-[var(--accent-sage)] font-semibold">
                      +{row.inQty}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums">{row.outQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums">{row.wasteQty}</td>
                    <td className="py-3 px-2 text-right tabular-nums font-extrabold">
                      {row.systemStock}{' '}
                      <span className="text-[10px] font-normal opacity-65">{it.unit}</span>
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums font-semibold">
                      {row.latestPhysicalQty !== null ? row.latestPhysicalQty : '-'}
                    </td>
                    <td
                      className={`py-3 px-2 text-right tabular-nums font-bold ${
                        row.varianceQty === null
                          ? 'opacity-50'
                          : row.varianceQty < 0
                            ? 'text-[var(--text-primary)]'
                            : row.varianceQty > 0
                              ? 'text-[var(--accent-sage)]'
                              : ''
                      }`}
                    >
                      {row.varianceQty === null
                        ? '-'
                        : row.varianceQty > 0
                          ? `+${row.varianceQty}`
                          : row.varianceQty}
                    </td>
                    <td className="py-3 px-2 text-right tabular-nums opacity-75">
                      {it.minStock > 0 ? it.minStock : '-'}
                    </td>
                    {isPeriodOpen && (
                      <td className="py-3 pl-2 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'in')}
                          className="px-2 py-1 rounded-lg solid-muted hover:border-[var(--accent-sage)] text-[11px] font-bold cursor-pointer"
                        >
                          +Masuk
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'out')}
                          className="px-2 py-1 rounded-lg solid-muted hover:border-[var(--accent-primary)] text-[11px] font-bold cursor-pointer"
                        >
                          -Keluar
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'waste')}
                          className="px-2 py-1 rounded-lg solid-muted hover:border-[var(--accent-gold)] text-[11px] font-bold cursor-pointer"
                        >
                          Waste
                        </button>
                        <button
                          type="button"
                          onClick={() => openTxModal(it, 'correction')}
                          className="px-2 py-1 rounded-lg bg-[var(--accent-highlight)]/60 text-[var(--text-primary)] text-[11px] font-bold cursor-pointer"
                        >
                          Koreksi
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* TAB 2: MODE OPNAME CEPAT (RAMAH SATU TANGAN DI HP) */}
      {activeTab === 'opname_cepat' && (
        <div className="space-y-4">
          <div className="glass-hero rounded-3xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <Scale className="w-4 h-4 text-[var(--text-primary)]" /> Mode Opname Cepat (Satu Tangan)
              </h2>
              <p className="text-xs opacity-75">
                Level <strong>USE</strong>: masukkan angka timbangan beserta wadah — sistem otomatis mengurangi Berat Botol/Wadah.
              </p>
            </div>
            {isPeriodOpen && (
              <button
                type="button"
                onClick={handleSaveQuickOpname}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-sm font-extrabold shadow-md hover:opacity-95 cursor-pointer"
              >
                Simpan Hitung Fisik
              </button>
            )}
          </div>

          {quickGrouped.map(([groupLabel, rows]) => (
            <div key={groupLabel} className="solid-surface rounded-3xl p-4 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                {groupLabel}
              </h3>
              <div className="space-y-2.5">
                {rows.map((row) => {
                  const it = row.item;
                  const valStr = quickInputs[it.id] ?? '';
                  const numVal = valStr === '' ? null : Number(valStr);
                  const isUse = it.stockLevel === 'use';
                  const netPreview = isUse
                    ? computeUseNetWeight(numVal, it.containerTareWeight)
                    : numVal;
                  const liveDiff =
                    netPreview !== null && !Number.isNaN(netPreview)
                      ? roundQty(netPreview - row.systemStock)
                      : null;

                  return (
                    <div
                      key={it.id}
                      className="solid-muted rounded-2xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-sm">{it.name}</p>
                          <p className="text-xs opacity-70 tabular-nums">
                            Sistem: <strong>{row.systemStock} {it.unit}</strong>
                            {isUse && (it.containerTareWeight ?? 0) > 0
                              ? ` · Berat Wadah: ${it.containerTareWeight} ${it.unit}`
                              : ''}
                          </p>
                        </div>
                        {liveDiff !== null && (
                          <span
                            className={`text-xs font-extrabold px-2.5 py-1 rounded-full tabular-nums ${
                              liveDiff < 0
                                ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
                                : 'bg-[var(--accent-sage)]/20 text-[#2B1A1F] dark:text-[#F3E9E4]'
                            }`}
                          >
                            Selisih: {liveDiff > 0 ? `+${liveDiff}` : liveDiff}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const cur = Number(valStr || row.systemStock) || 0;
                            const step = isUse ? 50 : 1;
                            setQuickInputs((prev) => ({
                              ...prev,
                              [it.id]: String(Math.max(0, roundQty(cur - step))),
                            }));
                          }}
                          className="w-12 h-12 rounded-2xl solid-surface text-lg font-extrabold cursor-pointer active:scale-95"
                        >
                          -
                        </button>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          disabled={!isPeriodOpen}
                          value={valStr}
                          onChange={(e) =>
                            setQuickInputs((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          placeholder={
                            isUse
                              ? `Timbangan + wadah (${it.unit})`
                              : `Hitung fisik (${it.unit})`
                          }
                          className="flex-1 h-12 solid-surface rounded-2xl px-4 text-center text-lg font-extrabold tabular-nums outline-none focus:border-[var(--accent-primary)]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const cur = Number(valStr || row.systemStock) || 0;
                            const step = isUse ? 50 : 1;
                            setQuickInputs((prev) => ({
                              ...prev,
                              [it.id]: String(roundQty(cur + step)),
                            }));
                          }}
                          className="w-12 h-12 rounded-2xl solid-surface text-lg font-extrabold cursor-pointer active:scale-95"
                        >
                          +
                        </button>
                      </div>

                      {isUse && netPreview !== null && (
                        <p className="text-xs font-semibold text-[var(--accent-sage)] tabular-nums">
                          Berat bersih: {valStr} - {it.containerTareWeight ?? 0} ={' '}
                          <strong>{netPreview} {it.unit}</strong>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: RIWAYAT APPEND-ONLY & APPROVAL KOREKSI */}
      {activeTab === 'riwayat' && (
        <div className="space-y-4">
          {/* Persetujuan Koreksi (Captain Bar / Head Chef / Admin) */}
          {pendingCorrections.length > 0 && (
            <div className="glass-hero rounded-3xl p-4 sm:p-5 space-y-3">
              <h2 className="text-sm font-extrabold text-[var(--text-primary)]">
                {pendingCorrections.length} Pengajuan Koreksi Menunggu Persetujuan
              </h2>
              <div className="space-y-2">
                {pendingCorrections.map((tx) => {
                  const it = itemsById[tx.itemId];
                  return (
                    <div
                      key={tx.id}
                      className="solid-surface rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <p className="text-sm font-bold">
                          {it?.name ?? tx.itemId} ({tx.quantity > 0 ? `+${tx.quantity}` : tx.quantity}{' '}
                          {it?.unit})
                        </p>
                        <p className="text-xs opacity-75">
                          Diajukan {tx.recordedBy} ({tx.recordedDate} {tx.recordedTime}) · Alasan:{' '}
                          <strong>{tx.reason}</strong>
                        </p>
                      </div>
                      {canManageDiv ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              reviewCorrectionRequest({ txId: tx.id, decision: 'approved' });
                              setToast(`Koreksi "${it?.name}" disetujui.`);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-[var(--accent-sage)] text-[#F4EFE5] text-xs font-bold cursor-pointer"
                          >
                            Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              reviewCorrectionRequest({
                                txId: tx.id,
                                decision: 'rejected',
                                rejectionReason: 'Ditolak pimpinan divisi',
                              });
                              setToast(`Koreksi "${it?.name}" ditolak.`);
                            }}
                            className="px-3 py-1.5 rounded-xl solid-muted text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                          >
                            Tolak
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-semibold opacity-70">
                          Menunggu persetujuan pimpinan
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter Tanggal & Daftar Riwayat */}
          <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold opacity-75">
                <Lock className="w-3.5 h-3.5 text-[var(--accent-sage)]" />
                Riwayat tidak dapat dihapus. Kesalahan dicatat sebagai entri koreksi baru.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Filter className="w-3.5 h-3.5 opacity-60" />
                <input
                  type="date"
                  value={histStartDate}
                  onChange={(e) => setHistStartDate(e.target.value)}
                  className="solid-muted rounded-xl px-2.5 py-1.5 text-xs font-bold"
                />
                <span className="text-xs">s/d</span>
                <input
                  type="date"
                  value={histEndDate}
                  onChange={(e) => setHistEndDate(e.target.value)}
                  className="solid-muted rounded-xl px-2.5 py-1.5 text-xs font-bold"
                />
                <select
                  value={histType}
                  onChange={(e) => setHistType(e.target.value as InventoryTxType | 'all')}
                  className="solid-muted rounded-xl px-2.5 py-1.5 text-xs font-bold"
                >
                  <option value="all">Semua Jenis</option>
                  <option value="opening">Saldo Awal</option>
                  <option value="in">Masuk</option>
                  <option value="out">Keluar</option>
                  <option value="waste">Waste</option>
                  <option value="correction">Koreksi</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm border-collapse min-w-[680px]">
                <thead>
                  <tr className="text-[11px] uppercase opacity-65 border-b border-[var(--border-solid)]">
                    <th className="text-left py-2 pr-2">Waktu</th>
                    <th className="text-left py-2 px-2">Petugas</th>
                    <th className="text-left py-2 px-2">Barang</th>
                    <th className="text-center py-2 px-2">Jenis</th>
                    <th className="text-right py-2 px-2">Jumlah</th>
                    <th className="text-left py-2 px-2">Keterangan</th>
                    <th className="text-center py-2 pl-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((tx) => {
                    const it = itemsById[tx.itemId];
                    return (
                      <tr key={tx.id} className="border-b border-[var(--border-solid)]">
                        <td className="py-2.5 pr-2 tabular-nums text-xs">
                          {tx.recordedDate} <span className="opacity-65">{tx.recordedTime}</span>
                        </td>
                        <td className="py-2.5 px-2 font-semibold">{tx.recordedBy}</td>
                        <td className="py-2.5 px-2 font-bold">{it?.name ?? tx.itemId}</td>
                        <td className="py-2.5 px-2 text-center">
                          <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full solid-muted">
                            {tx.txType}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums font-extrabold">
                          {tx.txType === 'out' || tx.txType === 'waste'
                            ? `-${tx.quantity}`
                            : tx.quantity > 0 && tx.txType === 'correction'
                              ? `+${tx.quantity}`
                              : tx.quantity}{' '}
                          <span className="text-[10px] font-normal opacity-65">{it?.unit}</span>
                        </td>
                        <td className="py-2.5 px-2 text-xs opacity-80">{tx.reason ?? '-'}</td>
                        <td className="py-2.5 pl-2 text-center">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              tx.approvalStatus === 'approved'
                                ? 'bg-[var(--accent-sage)]/20'
                                : tx.approvalStatus === 'pending'
                                  ? 'bg-[#E89B6C]/30'
                                  : 'bg-[#B4492D]/20 text-[var(--text-primary)]'
                            }`}
                          >
                            {tx.approvalStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PENGATURAN BATAS MINIMUM, BERAT BOTOL & MASTER BARANG */}
      {activeTab === 'pengaturan' && (
        <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[var(--text-primary)]" /> Batas Minimum & Berat Wadah
              </h2>
              <p className="text-xs opacity-70">
                Karena batas minimum tidak tersedia di file Excel asli, isi nilai minimum tiap barang di sini.
              </p>
            </div>
            {canManageDiv && (
              <button
                type="button"
                onClick={() =>
                  setEditingItem({
                    code: `${division === 'bar' ? 'BAR' : 'KIT'}-${items.length + 1}`,
                    name: '',
                    scope: division,
                    stockLevel: 'central',
                    category: division === 'bar' ? 'Bar' : 'Kitchen',
                    unit: 'pack',
                    unitPrice: 0,
                    containerTareWeight: 0,
                    minStock: 1,
                    isActive: true,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Tambah Barang {division === 'bar' ? 'Bar' : 'Kitchen'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {summaryRows.map(({ item }) => (
              <div
                key={item.id}
                className="solid-muted rounded-2xl p-3.5 flex items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-sm">{item.name}</p>
                  <p className="text-xs opacity-70">
                    {item.stockLevel?.toUpperCase()} · {item.unit} · Batas Min:{' '}
                    <strong className="text-[var(--text-primary)]">{item.minStock}</strong>
                    {item.stockLevel === 'use'
                      ? ` · Tare Wadah: ${item.containerTareWeight ?? 0} ${item.unit}`
                      : ''}
                  </p>
                </div>
                {canManageDiv && (
                  <button
                    type="button"
                    onClick={() => setEditingItem(item)}
                    className="px-3 py-1.5 rounded-xl solid-surface text-xs font-bold hover:border-[var(--accent-primary)] cursor-pointer"
                  >
                    Atur
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL TRANSAKSI STOK (MASUK, KELUAR, WASTE, KOREKSI) */}
      {txModalItem && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleTxSubmit}
            className="glass-modal rounded-3xl w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg">Catat Transaksi Stok</h3>
                <p className="text-xs opacity-75">
                  {txModalItem.name} ({txModalItem.stockLevel?.toUpperCase()} · {txModalItem.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxModalItem(null)}
                className="p-1.5 rounded-xl solid-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 solid-surface rounded-xl p-1">
              {(['in', 'out', 'waste', 'correction'] as InventoryTxType[]).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    setTxType(tp);
                    setTxError(null);
                    setTxNeedsNegConfirm(false);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer ${
                    txType === tp ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                  }`}
                >
                  {tp === 'in'
                    ? 'Masuk'
                    : tp === 'out'
                      ? 'Keluar'
                      : tp === 'waste'
                        ? 'Waste'
                        : 'Koreksi'}
                </button>
              ))}
            </div>

            {txModalItem.stockLevel === 'use' && txType === 'out' && (
              <div className="solid-surface rounded-2xl p-3 space-y-2">
                <label className="block text-xs font-bold">
                  Timbangan Sisa + Wadah (opsional, Tare {txModalItem.containerTareWeight ?? 0}{' '}
                  {txModalItem.unit})
                </label>
                <input
                  type="number"
                  step="any"
                  value={txGrossWeight}
                  onChange={(e) => setTxGrossWeight(e.target.value)}
                  placeholder="Contoh: 455.9"
                  className="w-full solid-muted rounded-xl px-3 py-2 text-sm tabular-nums"
                />
                {txGrossWeight !== '' && (
                  <p className="text-[11px] font-bold text-[var(--accent-sage)]">
                    Sisa Bersih ={' '}
                    {computeUseNetWeight(
                      Number(txGrossWeight),
                      txModalItem.containerTareWeight,
                    )}{' '}
                    {txModalItem.unit} (kosongkan Jumlah jika ingin hitung pemakaian otomatis)
                  </p>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">
                {txType === 'correction'
                  ? `Selisih Koreksi (+/- ${txModalItem.unit})`
                  : `Jumlah (${txModalItem.unit})`}
              </label>
              <input
                type="number"
                step="any"
                required={!(txModalItem.stockLevel === 'use' && txType === 'out' && txGrossWeight !== '')}
                value={txQty}
                onChange={(e) => setTxQty(e.target.value)}
                placeholder={txType === 'correction' ? 'Misal -2 atau +5' : 'Masukkan angka'}
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                Keterangan{' '}
                {txType === 'waste' || txType === 'correction' || txNeedsNegConfirm
                  ? '(Wajib diisi)'
                  : '(Opsional)'}
              </label>
              <input
                value={txReason}
                onChange={(e) => setTxReason(e.target.value)}
                placeholder={
                  txType === 'waste'
                    ? 'Misal: tumpah / basi / kedaluwarsa'
                    : txType === 'correction'
                      ? 'Jelaskan alasan koreksi'
                      : 'Catatan tambahan...'
                }
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
              />
            </div>

            {txNeedsNegConfirm && (
              <label className="flex items-start gap-2 text-xs font-bold text-[var(--text-primary)] solid-surface rounded-2xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={txAllowNeg}
                  onChange={(e) => setTxAllowNeg(e.target.checked)}
                  className="mt-0.5 accent-[#B4492D]"
                />
                <span>
                  Saya mengonfirmasi stok boleh menjadi minus dan telah menulis alasannya di atas.
                </span>
              </label>
            )}

            {txError && (
              <p className="text-xs font-bold text-[var(--text-primary)] bg-[var(--accent-highlight)]/60 rounded-xl p-2.5">
                {txError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setTxModalItem(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Simpan Transaksi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TUTUP PERIODE */}
      {showClosePeriod && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleClosePeriod}
            className="glass-modal rounded-3xl w-full max-w-md p-5 space-y-4"
          >
            <h3 className="font-extrabold text-lg">Tutup {activePeriod.name}</h3>
            <p className="text-xs opacity-80">
              Sisa sistem semua barang saat ini akan otomatis dibawa menjadi Saldo Awal di periode baru tanpa perlu menyalin file Excel.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">Nama Periode Baru</label>
              <input
                required
                value={nextPeriodName}
                onChange={(e) => setNextPeriodName(e.target.value)}
                placeholder="Misal: Periode Desember 2026"
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowClosePeriod(false)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                Tutup & Buka Periode Baru
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL EDIT BARANG / BATAS MIN / TARE */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveItem}
            className="glass-modal rounded-3xl w-full max-w-md p-5 space-y-3.5"
          >
            <h3 className="font-extrabold text-lg">
              {editingItem.id ? 'Atur Barang & Batas Minimum' : 'Tambah Barang Baru'}
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold mb-1">Nama Barang</label>
                <input
                  required
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Level</label>
                <select
                  value={editingItem.stockLevel ?? 'central'}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, stockLevel: e.target.value as StockLevel })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                >
                  {allowedLevels.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-bold mb-1">Satuan</label>
                <input
                  required
                  value={editingItem.unit}
                  onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Batas Min</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={editingItem.minStock}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, minStock: Number(e.target.value) || 0 })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Tare Wadah</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={editingItem.containerTareWeight ?? 0}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      containerTareWeight: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
