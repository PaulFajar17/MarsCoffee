'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  History,
  Lock,
  PackagePlus,
  Plus,
  RefreshCw,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  Warehouse,
  X,
} from 'lucide-react';
import { Division } from '@/types/shift';
import { InventoryItem, ShoppingStatus } from '@/types/hub';
import { useMarsStore } from '@/lib/mars-store';
import { useHubStore } from '@/lib/hub-store';
import { exportShoppingListToExcelBuffer } from '@/lib/inventory-excel';

type GudangTab = 'stok' | 'belanja' | 'riwayat' | 'master';

export default function GudangDanBelanjaPage() {
  const { todayWib, currentUser, activeSpace } = useMarsStore();
  const {
    items,
    getWarehouseSummaryByDivision,
    unassignedWarehouseItems,
    assignWarehouseItemDivision,
    getShoppingListByDivision,
    warehouseTx,
    transfers,
    canAccessModule,
    upsertInventoryItem,
    recordWarehouseTransaction,
    syncAutoShoppingList,
    addOrUpdateShoppingItem,
    updateShoppingStatus,
  } = useHubStore();

  const spaceWarehouseSummary = useMemo(
    () => getWarehouseSummaryByDivision(activeSpace),
    [getWarehouseSummaryByDivision, activeSpace],
  );
  const spaceShoppingList = useMemo(
    () => getShoppingListByDivision(activeSpace),
    [getShoppingListByDivision, activeSpace],
  );
  const spaceTransfers = useMemo(
    () => transfers.filter((t) => t.targetDivision === activeSpace),
    [transfers, activeSpace],
  );
  const spaceWarehouseItemIds = useMemo(
    () => new Set(spaceWarehouseSummary.map((r) => r.item.id)),
    [spaceWarehouseSummary],
  );
  const spaceWarehouseTx = useMemo(
    () =>
      warehouseTx.filter(
        (tx) =>
          spaceWarehouseItemIds.has(tx.warehouseItemId) ||
          tx.targetDivision === activeSpace,
      ),
    [warehouseTx, spaceWarehouseItemIds, activeSpace],
  );

  const [tab, setTab] = useState<GudangTab>('stok');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Modal transaksi gudang (Masuk / Keluar ke Central / Koreksi)
  const [txItem, setTxItem] = useState<InventoryItem | null>(null);
  const [txType, setTxType] = useState<'in' | 'out' | 'correction'>('in');
  const [txQty, setTxQty] = useState('');
  const [targetDiv, setTargetDiv] = useState<Division>(activeSpace);
  const [targetItemId, setTargetItemId] = useState<string>('');
  const [txReason, setTxReason] = useState('');
  const [allowNeg, setAllowNeg] = useState(false);
  const [needsNegConfirm, setNeedsNegConfirm] = useState(false);
  const [txErr, setTxErr] = useState<string | null>(null);

  // Modal master barang
  const [editingMaster, setEditingMaster] = useState<(Omit<InventoryItem, 'id'> & { id?: string }) | null>(
    null,
  );

  // Modal tambah belanja manual
  const [showAddShop, setShowAddShop] = useState(false);
  const [shopWhId, setShopWhId] = useState('');
  const [shopQty, setShopQty] = useState('1');
  const [shopNotes, setShopNotes] = useState('');

  const allowed = canAccessModule('gudang_belanja');

  const itemsById = useMemo(() => {
    const rec: Record<string, InventoryItem> = {};
    for (const i of items) rec[i.id] = i;
    return rec;
  }, [items]);

  const centralTargetsByDiv = useMemo(
    () => ({
      bar: items.filter((i) => i.scope === 'bar' && i.stockLevel === 'central' && i.isActive),
      kitchen: items.filter(
        (i) => i.scope === 'kitchen' && i.stockLevel === 'central' && i.isActive,
      ),
    }),
    [items],
  );

  const filteredWarehouse = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return spaceWarehouseSummary.filter((row) => {
      if (catFilter !== 'all' && row.item.category.toLowerCase() !== catFilter.toLowerCase()) {
        return false;
      }
      if (onlyLow && !row.isLowStock) return false;
      if (
        q &&
        !row.item.name.toLowerCase().includes(q) &&
        !row.item.code.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [spaceWarehouseSummary, catFilter, onlyLow, searchQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of spaceWarehouseSummary) set.add(r.item.category);
    return Array.from(set);
  }, [spaceWarehouseSummary]);

  if (!allowed) {
    return (
      <div className="solid-surface rounded-3xl p-8 text-center space-y-2">
        <Lock className="w-8 h-8 text-[var(--text-primary)] mx-auto" />
        <h1 className="text-lg font-extrabold">Akses Gudang & Belanja Dibatasi</h1>
        <p className="text-sm opacity-75">
          Modul ini khusus untuk Captain Bar, Head Chef, dan Admin (atau peran yang diberi izin oleh Admin).
        </p>
      </div>
    );
  }

  const openWhTxModal = (item: InventoryItem, type: 'in' | 'out' | 'correction') => {
    setTxItem(item);
    setTxType(type);
    setTxQty('');
    setTxReason('');
    setAllowNeg(false);
    setNeedsNegConfirm(false);
    setTxErr(null);

    const linkedCentral = items.find(
      (c) => c.warehouseItemId === item.id && c.scope === activeSpace,
    );
    if (linkedCentral) {
      setTargetDiv(activeSpace);
      setTargetItemId(linkedCentral.id);
    } else {
      setTargetDiv(activeSpace);
      setTargetItemId(centralTargetsByDiv[activeSpace][0]?.id ?? '');
    }
  };

  const handleSubmitWhTx = (e: React.FormEvent) => {
    e.preventDefault();
    if (!txItem) return;
    const qty = Number(txQty);
    const res = recordWarehouseTransaction({
      warehouseItemId: txItem.id,
      txType,
      quantity: qty,
      targetDivision: txType === 'out' ? targetDiv : undefined,
      targetItemId: txType === 'out' && targetItemId ? targetItemId : undefined,
      reason: txReason,
      allowNegativeConfirmed: allowNeg,
    });
    if (!res.ok) {
      setTxErr(res.error ?? 'Gagal mencatat transaksi gudang.');
      if (res.requiresNegativeConfirm) setNeedsNegConfirm(true);
      return;
    }

    setToast(
      txType === 'out' && targetItemId
        ? `${txItem.name} (${qty} ${txItem.unit}) keluar gudang & masuk antrean "Menunggu Diterima" Central ${targetDiv === 'bar' ? 'Bar' : 'Kitchen'}.`
        : `Transaksi gudang "${txItem.name}" tersimpan.`,
    );
    setTxItem(null);
  };

  const handleExportShopping = async () => {
    const buf = await exportShoppingListToExcelBuffer({
      items: spaceShoppingList,
      exportedAtDate: todayWib,
    });
    const blob = new Blob([buf.buffer as ArrayBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Daftar_Belanja_${activeSpace === 'bar' ? 'Bar' : 'Kitchen'}_${todayWib}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Daftar belanja ${activeSpace === 'bar' ? 'Bar' : 'Kitchen'} berhasil diekspor ke Excel.`);
  };

  const handleSaveMaster = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaster || !editingMaster.name.trim()) return;
    upsertInventoryItem({
      ...editingMaster,
      ownerDivision: editingMaster.ownerDivision ?? activeSpace,
    });
    setToast(`Master barang "${editingMaster.name}" disimpan.`);
    setEditingMaster(null);
  };

  const handleAddManualShop = (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = shopWhId || spaceWarehouseSummary[0]?.item.id;
    if (!targetId) return;
    addOrUpdateShoppingItem({
      warehouseItemId: targetId,
      orderedQty: Number(shopQty) || 1,
      status: 'perlu_dibeli',
      notes: shopNotes,
    });
    setShowAddShop(false);
    setShopNotes('');
    setToast('Barang ditambahkan ke daftar belanja.');
  };

  const pendingTransfersCount = spaceTransfers.filter((t) => t.status === 'menunggu_diterima').length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">
            Gudang &amp; Belanja · {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}
          </h1>
          <p className="text-sm opacity-75">
            Purchase Store khusus ruang {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}. Barang keluar masuk antrean &quot;Menunggu Diterima&quot; Central {activeSpace === 'bar' ? 'Bar' : 'Kitchen'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportShopping}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl solid-surface text-xs font-bold hover:opacity-90 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Ekspor Excel
          </button>

          <div className="solid-surface rounded-2xl p-1 flex flex-wrap gap-1">
            {[
              { id: 'stok' as const, label: 'Stok Gudang', icon: Warehouse },
              { id: 'belanja' as const, label: `Daftar Belanja (${spaceShoppingList.filter((s) => s.status !== 'diterima').length})`, icon: ShoppingCart },
              { id: 'riwayat' as const, label: `Riwayat & Kiriman (${pendingTransfersCount})`, icon: History },
              { id: 'master' as const, label: 'Master & Batas Min', icon: SlidersHorizontal },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    tab === t.id
                      ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {t.label}
                </button>
              );
            })}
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

      {/* Panel Admin: Barang Gudang Tanpa Divisi (jangan ditebak) */}
      {currentUser.appRole === 'admin' && unassignedWarehouseItems.length > 0 && (
        <div className="glass-card p-4 sm:p-5 space-y-3 border-2 border-[var(--accent-gold)]">
          <div>
            <h2 className="text-sm font-extrabold text-[var(--text-primary)]">
              {unassignedWarehouseItems.length} Barang Gudang Belum Memiliki Divisi
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Barang tanpa penanda divisi ditampilkan khusus ke Admin untuk ditentukan masuk ke ruang Bar atau Kitchen.
            </p>
          </div>
          <div className="space-y-2">
            {unassignedWarehouseItems.map((it) => (
              <div
                key={it.id}
                className="solid-surface rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2"
              >
                <div>
                  <p className="text-xs font-bold">
                    <span className="font-mono opacity-75 mr-1.5">{it.code}</span>
                    {it.name}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Kategori: {it.category} · Satuan: {it.unit}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      assignWarehouseItemDivision(it.id, 'bar');
                      setToast(`"${it.name}" ditetapkan ke ruang Bar.`);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
                  >
                    Tetapkan Bar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      assignWarehouseItemDivision(it.id, 'kitchen');
                      setToast(`"${it.name}" ditetapkan ke ruang Kitchen.`);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[var(--accent-sage)] text-[#F4EFE5] text-xs font-bold cursor-pointer"
                  >
                    Tetapkan Kitchen
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 1: STOK GUDANG */}
      {tab === 'stok' && (
        <div className="space-y-4">
          <div className="solid-surface rounded-3xl p-4 flex flex-wrap items-center gap-2">
            <div className="flex gap-1 solid-muted rounded-xl p-1">
              <button
                type="button"
                onClick={() => setCatFilter('all')}
                className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  catFilter === 'all' ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                }`}
              >
                Semua
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    catFilter === cat ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kode atau nama barang..."
              className="flex-1 min-w-[180px] solid-muted rounded-xl px-3 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
            />

            <label className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl solid-muted cursor-pointer">
              <input
                type="checkbox"
                checked={onlyLow}
                onChange={(e) => setOnlyLow(e.target.checked)}
                className="accent-[var(--accent-primary)]"
              />
              Di Bawah Min
            </label>
          </div>

          {/* Daftar Ringkas Mobile */}
          <div className="md:hidden space-y-2.5">
            {filteredWarehouse.map((row) => {
              const it = row.item;
              return (
                <div key={it.id} className="solid-surface rounded-[18px] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--text-primary)] leading-snug">
                        {it.name}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {it.code} · {it.category}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        row.isLowStock
                          ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
                          : 'bg-[var(--accent-sage)]/20 text-[var(--text-primary)]'
                      }`}
                    >
                      {row.isLowStock ? 'Perlu Beli' : 'Aman'}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">
                      Sisa:{' '}
                      <strong className="text-[var(--text-primary)] tabular-nums">
                        {row.currentStock} {it.unit}
                      </strong>{' '}
                      (Min {it.minStock})
                    </span>
                    {row.pendingInboundToCentral > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--accent-gold)]/25 text-[11px] font-bold text-[var(--text-primary)]">
                        OTW {row.pendingInboundToCentral} {it.unit}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => openWhTxModal(it, 'in')}
                      className="flex-1 py-2 rounded-xl solid-muted text-xs font-bold cursor-pointer"
                    >
                      +Masuk
                    </button>
                    <button
                      type="button"
                      onClick={() => openWhTxModal(it, 'out')}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
                    >
                      Kirim Central <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden md:block solid-surface rounded-3xl p-4 sm:p-5 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse min-w-[760px]">
              <thead>
                <tr className="text-[11px] uppercase opacity-65 border-b border-[var(--border-solid)]">
                  <th className="text-left py-2.5 pr-2">Kode</th>
                  <th className="text-left py-2.5 px-2">Nama Barang</th>
                  <th className="text-left py-2.5 px-2">Kategori</th>
                  <th className="text-center py-2.5 px-2">Status</th>
                  <th className="text-right py-2.5 px-2">Masuk</th>
                  <th className="text-right py-2.5 px-2">Keluar</th>
                  <th className="text-right py-2.5 px-2">Sisa</th>
                  <th className="text-right py-2.5 px-2">Min</th>
                  <th className="text-center py-2.5 px-2">Otw Central</th>
                  <th className="text-right py-2.5 pl-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredWarehouse.map((row) => {
                  const it = row.item;
                  return (
                    <tr key={it.id} className="border-b border-[var(--border-solid)]">
                      <td className="py-3 pr-2 font-mono text-xs font-bold opacity-80">{it.code}</td>
                      <td className="py-3 px-2 font-bold">{it.name}</td>
                      <td className="py-3 px-2 text-xs">{it.category}</td>
                      <td className="py-3 px-2 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            row.isLowStock
                              ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
                              : 'bg-[var(--accent-sage)]/20 text-[var(--text-primary)]'
                          }`}
                        >
                          {row.isLowStock ? 'Perlu Beli' : 'Aman'}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums text-[var(--accent-sage)] font-semibold">
                        +{row.inQty}
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums">{row.outQty}</td>
                      <td className="py-3 px-2 text-right tabular-nums font-extrabold">
                        {row.currentStock} <span className="text-[10px] font-normal opacity-65">{it.unit}</span>
                      </td>
                      <td className="py-3 px-2 text-right tabular-nums opacity-75">{it.minStock}</td>
                      <td className="py-3 px-2 text-center tabular-nums">
                        {row.pendingInboundToCentral > 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--accent-gold)]/25 text-[11px] font-bold">
                            {row.pendingInboundToCentral} {it.unit}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="py-3 pl-2 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => openWhTxModal(it, 'in')}
                          className="px-2.5 py-1 rounded-lg solid-muted hover:border-[var(--accent-sage)] text-[11px] font-bold cursor-pointer"
                        >
                          +Masuk
                        </button>
                        <button
                          type="button"
                          onClick={() => openWhTxModal(it, 'out')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-[11px] font-bold cursor-pointer"
                        >
                          Kirim Central <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: DAFTAR BELANJA OTOMATIS & EKSPOR EXCEL */}
      {tab === 'belanja' && (
        <div className="space-y-4">
          <div className="glass-hero rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold">Daftar Belanja Otomatis</h2>
              <p className="text-xs opacity-75">
                Barang dengan stok di bawah batas minimum otomatis masuk daftar sebagai &quot;Perlu Dibeli&quot;.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const n = syncAutoShoppingList();
                  setToast(
                    n > 0
                      ? `${n} barang di bawah batas minimum ditambahkan ke Daftar Belanja.`
                      : 'Semua barang di bawah batas minimum sudah ada di Daftar Belanja.',
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-sage)]" /> Tarik Barang Menipis
              </button>
              <button
                type="button"
                onClick={() => {
                  setShopWhId(spaceWarehouseSummary[0]?.item.id ?? '');
                  setShowAddShop(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Manual
              </button>
              <button
                type="button"
                onClick={handleExportShopping}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Ekspor Excel
              </button>
            </div>
          </div>

          <div className="solid-surface rounded-3xl p-4 sm:p-5 overflow-x-auto">
            <table className="w-full text-xs sm:text-sm border-collapse min-w-[680px]">
              <thead>
                <tr className="text-[11px] uppercase opacity-65 border-b border-[var(--border-solid)]">
                  <th className="text-left py-2.5 pr-2">Kode</th>
                  <th className="text-left py-2.5 px-2">Barang</th>
                  <th className="text-left py-2.5 px-2">Kategori</th>
                  <th className="text-right py-2.5 px-2">Jumlah Beli</th>
                  <th className="text-left py-2.5 px-2">Catatan</th>
                  <th className="text-center py-2.5 pl-2">Status Belanja</th>
                </tr>
              </thead>
              <tbody>
                {spaceShoppingList.map((item) => (
                  <tr key={item.id} className="border-b border-[var(--border-solid)]">
                    <td className="py-3 pr-2 font-mono text-xs font-bold">{item.itemCode}</td>
                    <td className="py-3 px-2 font-bold">{item.itemName}</td>
                    <td className="py-3 px-2 text-xs">{item.category}</td>
                    <td className="py-3 px-2 text-right">
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={item.orderedQty}
                        onChange={(e) =>
                          updateShoppingStatus(
                            item.id,
                            item.status,
                            Number(e.target.value) || 1,
                          )
                        }
                        className="w-20 solid-muted rounded-lg px-2 py-1 text-right font-bold tabular-nums text-xs"
                      />{' '}
                      <span className="text-[11px] opacity-65">{item.unit}</span>
                    </td>
                    <td className="py-3 px-2 text-xs opacity-75">{item.notes ?? '-'}</td>
                    <td className="py-3 pl-2 text-center">
                      <select
                        value={item.status}
                        onChange={(e) =>
                          updateShoppingStatus(item.id, e.target.value as ShoppingStatus)
                        }
                        className={`rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
                          item.status === 'perlu_dibeli'
                            ? 'bg-[var(--accent-highlight)] text-[var(--text-primary)]'
                            : item.status === 'dipesan'
                              ? 'bg-[var(--accent-gold)]/25'
                              : 'bg-[var(--accent-sage)]/25'
                        }`}
                      >
                        <option value="perlu_dibeli">Perlu Dibeli</option>
                        <option value="dipesan">Dipesan</option>
                        <option value="diterima">Diterima</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: RIWAYAT GUDANG & PANTAU TRANSFER CENTRAL */}
      {tab === 'riwayat' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-extrabold flex items-center gap-2">
              <Truck className="w-4 h-4 text-[var(--text-primary)]" /> Status Kiriman ke Central Bar & Kitchen
            </h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {spaceTransfers.map((tr) => {
                const wh = itemsById[tr.warehouseItemId];
                const tgt = itemsById[tr.targetItemId];
                return (
                  <div key={tr.id} className="solid-muted rounded-2xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold">
                        {wh?.name ?? tr.warehouseItemId} → Central{' '}
                        {tr.targetDivision === 'bar' ? 'Bar' : 'Kitchen'} ({tgt?.name ?? '-'})
                      </p>
                      <p className="text-[11px] opacity-70">
                        {tr.quantity} {tr.unit} · Dikirim {tr.issuedBy} ({tr.issuedDate})
                        {tr.receivedBy ? ` · Diterima ${tr.receivedBy}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-[10px] font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                        tr.status === 'menunggu_diterima'
                          ? 'bg-[var(--accent-gold)]/25 text-[var(--text-primary)]'
                          : tr.status === 'diterima'
                            ? 'bg-[var(--accent-sage)]/25'
                            : 'bg-neutral-500/20'
                      }`}
                    >
                      {tr.status === 'menunggu_diterima'
                        ? 'Menunggu Diterima'
                        : tr.status === 'diterima'
                          ? 'Diterima Central'
                          : 'Ditolak'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-extrabold flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--accent-sage)]" /> Riwayat Masuk & Keluar Gudang
            </h2>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {spaceWarehouseTx.map((tx) => {
                const wh = itemsById[tx.warehouseItemId];
                return (
                  <div key={tx.id} className="solid-muted rounded-2xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold">{wh?.name ?? tx.warehouseItemId}</p>
                      <p className="text-[11px] opacity-70">
                        {tx.recordedDate} {tx.recordedTime} · {tx.recordedBy}
                        {tx.destinationLabel ? ` · Tujuan: ${tx.destinationLabel}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        tx.txType === 'in' ? 'text-[var(--accent-sage)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {tx.txType === 'in' ? `+${tx.quantity}` : `-${tx.quantity}`} {wh?.unit}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MASTER BARANG & BATAS MINIMUM GUDANG */}
      {tab === 'master' && (
        <div className="solid-surface rounded-3xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-extrabold">Master Barang Purchase Store</h2>
              <p className="text-xs opacity-70">
                Kelola kode, satuan, batas minimum stok belanja, serta pemetaan barang gudang ke Central Bar/Kitchen.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setEditingMaster({
                  code: `M-${String(spaceWarehouseSummary.length + 1).padStart(4, '0')}`,
                  name: '',
                  scope: 'warehouse',
                  stockLevel: null,
                  category: activeSpace === 'bar' ? 'Bar' : 'Kitchen',
                  ownerDivision: activeSpace,
                  unit: 'pack',
                  unitPrice: 0,
                  minStock: 2,
                  isActive: true,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
            >
              <PackagePlus className="w-4 h-4" /> Tambah Master Gudang
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {spaceWarehouseSummary.map(({ item }) => (
              <div key={item.id} className="solid-muted rounded-2xl p-3.5 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">
                    <span className="font-mono text-xs opacity-70 mr-1.5">{item.code}</span>
                    {item.name}
                  </p>
                  <p className="text-xs opacity-70">
                    {item.category} · {item.unit} · Batas Min:{' '}
                    <strong className="text-[var(--text-primary)]">{item.minStock}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMaster(item)}
                  className="px-3 py-1.5 rounded-xl solid-surface text-xs font-bold cursor-pointer"
                >
                  Ubah
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL TRANSAKSI GUDANG */}
      {txItem && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitWhTx}
            className="glass-modal animate-dropdown w-full max-w-md p-5 space-y-4"
          >
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-extrabold text-lg">
                  {txType === 'in'
                    ? 'Barang Masuk Gudang'
                    : txType === 'out'
                      ? 'Kirim Barang ke Central'
                      : 'Koreksi Stok Gudang'}
                </h3>
                <p className="text-xs opacity-75">
                  {txItem.code} · {txItem.name} ({txItem.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTxItem(null)}
                className="p-1.5 rounded-xl solid-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {txType === 'out' && (
              <div className="solid-surface rounded-2xl p-3 space-y-2.5">
                <div>
                  <label className="block text-xs font-bold mb-1">Kirim ke Divisi</label>
                  <div className="grid grid-cols-2 gap-1 solid-muted rounded-xl p-1">
                    {(['bar', 'kitchen'] as Division[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          setTargetDiv(d);
                          setTargetItemId(centralTargetsByDiv[d][0]?.id ?? '');
                        }}
                        className={`py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                          targetDiv === d ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]' : 'opacity-75'
                        }`}
                      >
                        Central {d === 'bar' ? 'Bar' : 'Kitchen'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">
                    Barang Tujuan di Central (otomatis &quot;Menunggu Diterima&quot;)
                  </label>
                  <select
                    value={targetItemId}
                    onChange={(e) => setTargetItemId(e.target.value)}
                    className="w-full solid-muted rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="">-- Tidak terhubung (keluar gudang biasa) --</option>
                    {centralTargetsByDiv[targetDiv].map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">Jumlah ({txItem.unit})</label>
              <input
                type="number"
                step="any"
                required
                value={txQty}
                onChange={(e) => setTxQty(e.target.value)}
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">
                Keterangan {needsNegConfirm ? '(Wajib diisi)' : '(Opsional)'}
              </label>
              <input
                value={txReason}
                onChange={(e) => setTxReason(e.target.value)}
                placeholder="Misal: PO supplier / kirim stok pagi"
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
              />
            </div>

            {needsNegConfirm && (
              <label className="flex items-start gap-2 text-xs font-bold text-[var(--text-primary)] solid-surface rounded-2xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowNeg}
                  onChange={(e) => setAllowNeg(e.target.checked)}
                  className="mt-0.5 accent-[var(--accent-primary)]"
                />
                <span>Konfirmasi stok gudang boleh minus dengan alasan di atas.</span>
              </label>
            )}

            {txErr && (
              <p className="text-xs font-bold text-[var(--text-primary)] bg-[var(--accent-highlight)]/60 rounded-xl p-2.5">
                {txErr}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTxItem(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL MASTER BARANG */}
      {editingMaster && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveMaster}
            className="glass-modal animate-dropdown w-full max-w-md p-5 space-y-3.5"
          >
            <h3 className="font-extrabold text-lg">
              {editingMaster.id ? 'Ubah Master Gudang' : 'Tambah Master Gudang'}
            </h3>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-bold mb-1">Kode</label>
                <input
                  required
                  value={editingMaster.code}
                  onChange={(e) => setEditingMaster({ ...editingMaster, code: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-bold mb-1">Nama Barang</label>
                <input
                  required
                  value={editingMaster.name}
                  onChange={(e) => setEditingMaster({ ...editingMaster, name: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-bold mb-1">Kategori</label>
                <input
                  required
                  value={editingMaster.category}
                  onChange={(e) =>
                    setEditingMaster({ ...editingMaster, category: e.target.value })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Satuan</label>
                <input
                  required
                  value={editingMaster.unit}
                  onChange={(e) => setEditingMaster({ ...editingMaster, unit: e.target.value })}
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Batas Min</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={editingMaster.minStock}
                  onChange={(e) =>
                    setEditingMaster({ ...editingMaster, minStock: Number(e.target.value) || 0 })
                  }
                  className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingMaster(null)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                Simpan Master
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TAMBAH BELANJA MANUAL */}
      {showAddShop && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleAddManualShop}
            className="glass-modal animate-dropdown w-full max-w-md p-5 space-y-3.5"
          >
            <h3 className="font-extrabold text-lg">Tambah ke Daftar Belanja</h3>
            <div>
              <label className="block text-xs font-bold mb-1">Barang Gudang</label>
              <select
                value={shopWhId}
                onChange={(e) => setShopWhId(e.target.value)}
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold"
              >
                {spaceWarehouseSummary.map((w) => (
                  <option key={w.item.id} value={w.item.id}>
                    {w.item.code} — {w.item.name} ({w.item.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Jumlah Beli</label>
              <input
                type="number"
                min={1}
                step="any"
                required
                value={shopQty}
                onChange={(e) => setShopQty(e.target.value)}
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">Catatan</label>
              <input
                value={shopNotes}
                onChange={(e) => setShopNotes(e.target.value)}
                placeholder="Misal: kebutuhan akhir pekan"
                className="w-full solid-surface rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddShop(false)}
                className="px-4 py-2 rounded-xl solid-surface text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-xs font-bold cursor-pointer"
              >
                Tambah
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
