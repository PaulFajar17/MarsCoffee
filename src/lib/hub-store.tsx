'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { AppRole, Division } from '@/types/shift';
import {
  InventoryItem,
  InventoryPeriod,
  InventoryTransaction,
  InventoryTxType,
  KitchenMenuItem,
  MajooColumnMapping,
  MajooSalesEntry,
  ModuleKey,
  ParsedPurchaseStorePreview,
  ParsedStockOpnamePreview,
  RolePermissionMatrix,
  ShoppingListItem,
  ShoppingStatus,
  StockOpnameCount,
  StockSummaryRow,
  WarehouseSummaryRow,
  WarehouseTransaction,
  WarehouseTransfer,
} from '@/types/hub';
import { useMarsStore } from './mars-store';
import {
  DEFAULT_MAJOO_COLUMN_MAPPING,
  DEFAULT_ROLE_PERMISSIONS,
  INITIAL_ITEMS,
  INITIAL_KITCHEN_MENU_ITEMS,
  INITIAL_PERIODS,
  buildInitialCounts,
  buildInitialInventoryTransactions,
  buildInitialShoppingList,
  buildInitialTransfers,
  buildInitialWarehouseTransactions,
  buildSampleMajooSales,
} from './hub-seed-data';
import {
  buildStockSummaryRows,
  buildWarehouseSummaryRows,
  computeUseNetWeight,
  computeVariance,
  mergeAutoShoppingSuggestions,
  roundQty,
} from './inventory-math';
import { getJakartaNowParts } from './timezone';

const HUB_STORAGE_KEY = 'mars-hub-state-v1';

interface PersistedHubState {
  rolePermissions: RolePermissionMatrix;
  periods: InventoryPeriod[];
  items: InventoryItem[];
  inventoryTx: InventoryTransaction[];
  opnameCounts: StockOpnameCount[];
  warehouseTx: WarehouseTransaction[];
  transfers: WarehouseTransfer[];
  shoppingList: ShoppingListItem[];
  kitchenMenuItems: KitchenMenuItem[];
  majooSales: MajooSalesEntry[];
  majooColumnMapping: MajooColumnMapping;
}

interface HubStoreContextValue extends PersistedHubState {
  canAccessModule: (moduleKey: ModuleKey) => boolean;
  canAccessStockDivision: (division: Division) => boolean;
  canApproveCorrection: (division: Division) => boolean;
  updateRolePermission: (role: AppRole, moduleKey: ModuleKey, allowed: boolean) => void;
  getOpenPeriod: (division: Division) => InventoryPeriod;
  getDivisionSummary: (division: Division, periodId?: string) => StockSummaryRow[];
  warehouseSummary: WarehouseSummaryRow[];
  getWarehouseSummaryByDivision: (division: Division) => WarehouseSummaryRow[];
  unassignedWarehouseItems: InventoryItem[];
  assignWarehouseItemDivision: (warehouseItemId: string, division: Division) => void;
  getShoppingListByDivision: (division: Division) => ShoppingListItem[];
  itemsToBuyCountByDivision: Record<Division, number>;
  pendingTransfersByDivision: Record<Division, WarehouseTransfer[]>;
  pendingCorrectionsCount: Record<Division, number>;
  lowStockCountByDivision: Record<Division, number>;
  itemsToBuyCount: number;
  upsertInventoryItem: (item: Omit<InventoryItem, 'id'> & { id?: string }) => InventoryItem;
  recordInventoryTransaction: (params: {
    division: Division;
    periodId?: string;
    itemId: string;
    txType: InventoryTxType;
    quantity: number;
    grossWeight?: number;
    reason?: string;
    allowNegativeConfirmed?: boolean;
  }) => { ok: boolean; error?: string; requiresNegativeConfirm?: boolean; projectedStock?: number };
  reviewCorrectionRequest: (params: {
    txId: string;
    decision: 'approved' | 'rejected';
    rejectionReason?: string;
  }) => void;
  recordBatchOpnameCounts: (params: {
    division: Division;
    periodId?: string;
    entries: Array<{
      itemId: string;
      physicalQty?: number;
      grossWeight?: number;
      notes?: string;
    }>;
  }) => number;
  closeInventoryPeriod: (division: Division, nextPeriodName: string) => { ok: boolean; message: string };
  recordWarehouseTransaction: (params: {
    warehouseItemId: string;
    txType: 'in' | 'out' | 'correction';
    quantity: number;
    targetDivision?: Division;
    targetItemId?: string;
    reason?: string;
    allowNegativeConfirmed?: boolean;
  }) => { ok: boolean; error?: string; requiresNegativeConfirm?: boolean; projectedStock?: number };
  confirmWarehouseTransfer: (transferId: string, accept: boolean, notes?: string) => void;
  syncAutoShoppingList: () => number;
  addOrUpdateShoppingItem: (params: {
    warehouseItemId: string;
    orderedQty: number;
    status?: ShoppingStatus;
    notes?: string;
  }) => void;
  updateShoppingStatus: (id: string, status: ShoppingStatus, orderedQty?: number) => void;
  commitStockOpnameImport: (preview: ParsedStockOpnamePreview) => { addedItems: number; addedTx: number };
  commitPurchaseStoreImport: (preview: ParsedPurchaseStorePreview) => { addedItems: number; addedTx: number };
  updateMajooColumnMapping: (mapping: MajooColumnMapping) => void;
  upsertKitchenMenuItems: (items: Array<{ sku: string; name: string }>) => number;
  importMajooSales: (params: {
    entries: Array<{ saleDate: string; sku: string; menuName: string; qtySold: number }>;
    sourceFile: string;
  }) => { added: number; skippedDuplicates: number };
  clearSampleMajooSales: () => number;
  resetHubDemoData: () => void;
}

const HubStoreContext = createContext<HubStoreContextValue | null>(null);

function makeHubId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeInitialHubState(anchorDate = '2026-12-31'): PersistedHubState {
  return {
    rolePermissions: DEFAULT_ROLE_PERMISSIONS,
    periods: INITIAL_PERIODS,
    items: INITIAL_ITEMS,
    inventoryTx: buildInitialInventoryTransactions(anchorDate),
    opnameCounts: buildInitialCounts(anchorDate),
    warehouseTx: buildInitialWarehouseTransactions(anchorDate),
    transfers: buildInitialTransfers(anchorDate),
    shoppingList: buildInitialShoppingList(anchorDate),
    kitchenMenuItems: INITIAL_KITCHEN_MENU_ITEMS,
    majooSales: buildSampleMajooSales(anchorDate),
    majooColumnMapping: DEFAULT_MAJOO_COLUMN_MAPPING,
  };
}

export function HubStoreProvider({ children }: { children: React.ReactNode }) {
  const { currentUser, todayWib } = useMarsStore();
  const [state, setState] = useState<PersistedHubState>(() => makeInitialHubState());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const nowDate = getJakartaNowParts().dateStr;
    try {
      const raw = localStorage.getItem(HUB_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedHubState;
        if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.periods)) {
          const initial = makeInitialHubState(nowDate);
          setState({
            ...initial,
            ...parsed,
            kitchenMenuItems: Array.isArray(parsed.kitchenMenuItems)
              ? parsed.kitchenMenuItems
              : initial.kitchenMenuItems,
            majooSales: Array.isArray(parsed.majooSales)
              ? parsed.majooSales
              : initial.majooSales,
            majooColumnMapping: parsed.majooColumnMapping ?? initial.majooColumnMapping,
            rolePermissions: {
              ...DEFAULT_ROLE_PERMISSIONS,
              ...(parsed.rolePermissions ?? {}),
            },
          });
        }
      } else {
        setState(makeInitialHubState(nowDate));
      }
    } catch {
      // ignore corrupted local storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(HUB_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota error
    }
  }, [state, hydrated]);

  const canAccessModule = (moduleKey: ModuleKey): boolean => {
    const role = currentUser?.appRole ?? 'staf';
    if (role === 'admin') return true;
    const matrix = state.rolePermissions[role] ?? DEFAULT_ROLE_PERMISSIONS[role];
    if (!matrix[moduleKey]) return false;
    if (role === 'staf') {
      if (moduleKey === 'stok_bar') return currentUser.division === 'bar';
      if (moduleKey === 'stok_kitchen') return currentUser.division === 'kitchen';
    }
    return true;
  };

  const canAccessStockDivision = (division: Division): boolean => {
    return division === 'bar'
      ? canAccessModule('stok_bar')
      : canAccessModule('stok_kitchen');
  };

  const canApproveCorrection = (division: Division): boolean => {
    if (currentUser?.appRole === 'admin') return true;
    if (!canAccessModule('koreksi_approval')) return false;
    return currentUser.division === division;
  };

  const updateRolePermission = (role: AppRole, moduleKey: ModuleKey, allowed: boolean) => {
    if (currentUser?.appRole !== 'admin') return;
    if (role === 'admin' && moduleKey === 'kelola_akses') return; // admin tidak bisa mengunci diri sendiri
    setState((prev) => ({
      ...prev,
      rolePermissions: {
        ...prev.rolePermissions,
        [role]: {
          ...prev.rolePermissions[role],
          [moduleKey]: allowed,
        },
      },
    }));
  };

  const getOpenPeriod = (division: Division): InventoryPeriod => {
    const open = state.periods.find((p) => p.division === division && p.status === 'open');
    if (open) return open;
    return (
      state.periods.find((p) => p.division === division) ?? {
        id: `per-${division}-fallback`,
        division,
        name: `Periode ${todayWib}`,
        startDate: todayWib,
        status: 'open',
      }
    );
  };

  const getDivisionSummary = (division: Division, periodId?: string): StockSummaryRow[] => {
    const targetPeriodId = periodId ?? getOpenPeriod(division).id;
    const divItems = state.items.filter((i) => i.scope === division && i.isActive);
    return buildStockSummaryRows({
      items: divItems,
      periodId: targetPeriodId,
      transactions: state.inventoryTx,
      counts: state.opnameCounts,
    });
  };

  const warehouseSummary = useMemo(
    () =>
      buildWarehouseSummaryRows({
        items: state.items,
        transactions: state.warehouseTx,
        transfers: state.transfers,
      }),
    [state.items, state.warehouseTx, state.transfers],
  );

  const getWarehouseSummaryByDivision = (division: Division): WarehouseSummaryRow[] =>
    warehouseSummary.filter((row) => row.item.ownerDivision === division);

  const unassignedWarehouseItems = useMemo(
    () =>
      state.items.filter(
        (i) => i.scope === 'warehouse' && i.isActive && !i.ownerDivision,
      ),
    [state.items],
  );

  const assignWarehouseItemDivision = (warehouseItemId: string, division: Division) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.id === warehouseItemId ? { ...it, ownerDivision: division } : it,
      ),
      shoppingList: prev.shoppingList.map((s) =>
        s.warehouseItemId === warehouseItemId ? { ...s, division } : s,
      ),
    }));
  };

  const getShoppingListByDivision = (division: Division): ShoppingListItem[] => {
    const itemMap = new Map(state.items.map((i) => [i.id, i]));
    return state.shoppingList.filter((s) => {
      const div = s.division ?? itemMap.get(s.warehouseItemId)?.ownerDivision ?? null;
      return div === division;
    });
  };

  const itemsToBuyCountByDivision = useMemo<Record<Division, number>>(() => {
    const itemMap = new Map(state.items.map((i) => [i.id, i]));
    let bar = 0;
    let kitchen = 0;
    for (const s of state.shoppingList) {
      if (s.status !== 'perlu_dibeli' && s.status !== 'dipesan') continue;
      const div = s.division ?? itemMap.get(s.warehouseItemId)?.ownerDivision ?? null;
      if (div === 'bar') bar++;
      else if (div === 'kitchen') kitchen++;
    }
    return { bar, kitchen };
  }, [state.shoppingList, state.items]);

  const pendingTransfersByDivision = useMemo<Record<Division, WarehouseTransfer[]>>(
    () => ({
      bar: state.transfers.filter(
        (t) => t.targetDivision === 'bar' && t.status === 'menunggu_diterima',
      ),
      kitchen: state.transfers.filter(
        (t) => t.targetDivision === 'kitchen' && t.status === 'menunggu_diterima',
      ),
    }),
    [state.transfers],
  );

  const pendingCorrectionsCount = useMemo<Record<Division, number>>(
    () => ({
      bar: state.inventoryTx.filter(
        (t) => t.division === 'bar' && t.approvalStatus === 'pending',
      ).length,
      kitchen: state.inventoryTx.filter(
        (t) => t.division === 'kitchen' && t.approvalStatus === 'pending',
      ).length,
    }),
    [state.inventoryTx],
  );

  const lowStockCountByDivision = useMemo<Record<Division, number>>(() => {
    const barOpen = state.periods.find((p) => p.division === 'bar' && p.status === 'open')?.id;
    const kitOpen = state.periods.find((p) => p.division === 'kitchen' && p.status === 'open')?.id;
    const barRows = barOpen
      ? buildStockSummaryRows({
          items: state.items.filter((i) => i.scope === 'bar' && i.isActive),
          periodId: barOpen,
          transactions: state.inventoryTx,
          counts: state.opnameCounts,
        })
      : [];
    const kitRows = kitOpen
      ? buildStockSummaryRows({
          items: state.items.filter((i) => i.scope === 'kitchen' && i.isActive),
          periodId: kitOpen,
          transactions: state.inventoryTx,
          counts: state.opnameCounts,
        })
      : [];
    return {
      bar: barRows.filter((r) => r.isLowStock).length,
      kitchen: kitRows.filter((r) => r.isLowStock).length,
    };
  }, [state.periods, state.items, state.inventoryTx, state.opnameCounts]);

  const itemsToBuyCount = useMemo(
    () =>
      state.shoppingList.filter(
        (s) => s.status === 'perlu_dibeli' || s.status === 'dipesan',
      ).length,
    [state.shoppingList],
  );

  const upsertInventoryItem: HubStoreContextValue['upsertInventoryItem'] = (input) => {
    const existing = input.id ? state.items.find((i) => i.id === input.id) : undefined;
    const nextItem: InventoryItem = {
      ...input,
      id: existing?.id ?? makeHubId(input.scope === 'warehouse' ? 'wh' : input.scope),
    };
    setState((prev) => ({
      ...prev,
      items: existing
        ? prev.items.map((i) => (i.id === existing.id ? nextItem : i))
        : [...prev.items, nextItem],
    }));
    return nextItem;
  };

  const recordInventoryTransaction: HubStoreContextValue['recordInventoryTransaction'] = ({
    division,
    periodId,
    itemId,
    txType,
    quantity,
    grossWeight,
    reason,
    allowNegativeConfirmed = false,
  }) => {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, error: 'Barang tidak ditemukan.' };

    const targetPeriod = periodId
      ? state.periods.find((p) => p.id === periodId)
      : getOpenPeriod(division);
    if (!targetPeriod || targetPeriod.status === 'closed') {
      return { ok: false, error: 'Periode sudah ditutup. Buat/buka periode aktif terlebih dahulu.' };
    }

    const trimmedReason = reason?.trim() ?? '';
    if (txType === 'waste' && !trimmedReason) {
      return { ok: false, error: 'Transaksi Waste wajib menyertakan keterangan.' };
    }
    if (txType === 'correction' && !trimmedReason) {
      return { ok: false, error: 'Entri koreksi wajib menyertakan alasan perbaikan.' };
    }
    if (txType !== 'correction' && quantity <= 0) {
      return { ok: false, error: 'Jumlah transaksi harus lebih besar dari 0.' };
    }

    const currentRows = getDivisionSummary(division, targetPeriod.id);
    const curRow = currentRows.find((r) => r.item.id === itemId);
    const currentStock = curRow?.systemStock ?? 0;

    let delta = quantity;
    if (txType === 'out' || txType === 'waste') delta = -Math.abs(quantity);
    else if (txType === 'in' || txType === 'opening') delta = Math.abs(quantity);

    const projectedStock = roundQty(currentStock + delta);
    if (projectedStock < 0 && (!allowNegativeConfirmed || !trimmedReason)) {
      return {
        ok: false,
        requiresNegativeConfirm: true,
        projectedStock,
        error: `Sisa stok akan menjadi minus (${projectedStock} ${item.unit}). Centang konfirmasi & isi alasan jika memang disengaja.`,
      };
    }

    const nowParts = getJakartaNowParts();
    const needsApproval = txType === 'correction' && !canApproveCorrection(division);
    const newTx: InventoryTransaction = {
      id: makeHubId('tx'),
      periodId: targetPeriod.id,
      division,
      itemId,
      txType,
      quantity: txType === 'correction' ? roundQty(quantity) : roundQty(Math.abs(quantity)),
      grossWeight,
      tareWeight: item.stockLevel === 'use' ? item.containerTareWeight ?? 0 : undefined,
      reason: trimmedReason || undefined,
      allowNegativeConfirmed: projectedStock < 0 ? allowNegativeConfirmed : undefined,
      recordedAt: new Date().toISOString(),
      recordedDate: nowParts.dateStr,
      recordedTime: nowParts.timeStr,
      recordedBy: currentUser.shortName,
      recordedById: currentUser.id,
      approvalStatus: needsApproval ? 'pending' : 'approved',
      approvedBy: needsApproval ? undefined : currentUser.shortName,
      approvedAt: needsApproval ? undefined : new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      inventoryTx: [newTx, ...prev.inventoryTx],
    }));

    return { ok: true };
  };

  const reviewCorrectionRequest: HubStoreContextValue['reviewCorrectionRequest'] = ({
    txId,
    decision,
    rejectionReason,
  }) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      inventoryTx: prev.inventoryTx.map((t) =>
        t.id === txId && t.approvalStatus === 'pending'
          ? {
              ...t,
              approvalStatus: decision,
              approvedBy: currentUser.shortName,
              approvedAt: nowIso,
              rejectionReason: decision === 'rejected' ? rejectionReason : undefined,
            }
          : t,
      ),
    }));
  };

  const recordBatchOpnameCounts: HubStoreContextValue['recordBatchOpnameCounts'] = ({
    division,
    periodId,
    entries,
  }) => {
    const targetPeriod = periodId
      ? state.periods.find((p) => p.id === periodId)
      : getOpenPeriod(division);
    if (!targetPeriod) return 0;

    const summary = getDivisionSummary(division, targetPeriod.id);
    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    const newCounts: StockOpnameCount[] = [];

    for (const entry of entries) {
      const row = summary.find((r) => r.item.id === entry.itemId);
      if (!row) continue;

      let physicalQty: number | null = null;
      let tareWeight: number | undefined;
      let grossWeight: number | undefined;

      if (row.item.stockLevel === 'use' && entry.grossWeight !== undefined) {
        tareWeight = row.item.containerTareWeight ?? 0;
        grossWeight = entry.grossWeight;
        physicalQty = computeUseNetWeight(grossWeight, tareWeight);
      } else if (entry.physicalQty !== undefined) {
        physicalQty = roundQty(entry.physicalQty);
      }

      if (physicalQty === null || Number.isNaN(physicalQty)) continue;

      newCounts.push({
        id: makeHubId('cnt'),
        periodId: targetPeriod.id,
        division,
        itemId: entry.itemId,
        grossWeight,
        tareWeight,
        physicalQty,
        systemQtySnapshot: row.systemStock,
        varianceQty: computeVariance(row.systemStock, physicalQty),
        countedBy: currentUser.shortName,
        countedById: currentUser.id,
        countedAt: nowIso,
        countedDate: nowParts.dateStr,
        notes: entry.notes,
      });
    }

    if (newCounts.length > 0) {
      setState((prev) => ({
        ...prev,
        opnameCounts: [...newCounts, ...prev.opnameCounts],
      }));
    }
    return newCounts.length;
  };

  const closeInventoryPeriod: HubStoreContextValue['closeInventoryPeriod'] = (
    division,
    nextPeriodName,
  ) => {
    const openPeriod = getOpenPeriod(division);
    const summary = getDivisionSummary(division, openPeriod.id);
    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    const newPeriodId = makeHubId(`per-${division}`);

    const openingTx: InventoryTransaction[] = summary
      .filter((r) => r.systemStock !== 0)
      .map((r) => ({
        id: makeHubId('tx-open'),
        periodId: newPeriodId,
        division,
        itemId: r.item.id,
        txType: 'opening',
        quantity: r.systemStock,
        reason: `Saldo tutup ${openPeriod.name}`,
        recordedAt: nowIso,
        recordedDate: nowParts.dateStr,
        recordedTime: nowParts.timeStr,
        recordedBy: currentUser.shortName,
        recordedById: currentUser.id,
        approvalStatus: 'approved',
        approvedBy: currentUser.shortName,
        approvedAt: nowIso,
      }));

    setState((prev) => ({
      ...prev,
      periods: [
        {
          id: newPeriodId,
          division,
          name: nextPeriodName.trim() || `Periode ${nowParts.dateStr}`,
          startDate: nowParts.dateStr,
          status: 'open',
        },
        ...prev.periods.map((p) =>
          p.id === openPeriod.id
            ? {
                ...p,
                status: 'closed' as const,
                endDate: nowParts.dateStr,
                closedBy: currentUser.shortName,
                closedAt: nowIso,
              }
            : p,
        ),
      ],
      inventoryTx: [...openingTx, ...prev.inventoryTx],
    }));

    return {
      ok: true,
      message: `${openPeriod.name} ditutup. ${openingTx.length} saldo dibawa ke "${nextPeriodName}".`,
    };
  };

  const recordWarehouseTransaction: HubStoreContextValue['recordWarehouseTransaction'] = ({
    warehouseItemId,
    txType,
    quantity,
    targetDivision,
    targetItemId,
    reason,
    allowNegativeConfirmed = false,
  }) => {
    const whItem = state.items.find(
      (i) => i.id === warehouseItemId && i.scope === 'warehouse',
    );
    if (!whItem) return { ok: false, error: 'Barang gudang tidak ditemukan.' };
    if (txType !== 'correction' && quantity <= 0) {
      return { ok: false, error: 'Jumlah harus lebih dari 0.' };
    }

    const row = warehouseSummary.find((r) => r.item.id === warehouseItemId);
    const currentStock = row?.currentStock ?? 0;
    const delta = txType === 'out' ? -Math.abs(quantity) : txType === 'in' ? Math.abs(quantity) : quantity;
    const projectedStock = roundQty(currentStock + delta);

    if (projectedStock < 0 && (!allowNegativeConfirmed || !reason?.trim())) {
      return {
        ok: false,
        requiresNegativeConfirm: true,
        projectedStock,
        error: `Sisa gudang akan minus (${projectedStock} ${whItem.unit}). Konfirmasi & isi alasan wajib.`,
      };
    }

    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    const whTxId = makeHubId('wtx');

    const newWhTx: WarehouseTransaction = {
      id: whTxId,
      warehouseItemId,
      txType,
      quantity: txType === 'correction' ? roundQty(quantity) : roundQty(Math.abs(quantity)),
      destinationLabel:
        txType === 'out' && targetDivision
          ? targetDivision === 'bar'
            ? 'Central Bar'
            : 'Central Kitchen'
          : undefined,
      targetDivision,
      targetItemId,
      reason: reason?.trim() || undefined,
      recordedAt: nowIso,
      recordedDate: nowParts.dateStr,
      recordedTime: nowParts.timeStr,
      recordedBy: currentUser.shortName,
      recordedById: currentUser.id,
    };

    let newTransfer: WarehouseTransfer | null = null;
    if (txType === 'out' && targetDivision && targetItemId) {
      newTransfer = {
        id: makeHubId('trf'),
        warehouseTxId: whTxId,
        warehouseItemId,
        targetItemId,
        targetDivision,
        quantity: roundQty(Math.abs(quantity)),
        unit: whItem.unit,
        issuedBy: currentUser.shortName,
        issuedAt: nowIso,
        issuedDate: nowParts.dateStr,
        status: 'menunggu_diterima',
        notes: reason?.trim() || `Kiriman dari Gudang (${whItem.code})`,
      };
    }

    setState((prev) => {
      const nextWhTx = [newWhTx, ...prev.warehouseTx];
      const nextTransfers = newTransfer ? [newTransfer, ...prev.transfers] : prev.transfers;
      const nextWhRows = buildWarehouseSummaryRows({
        items: prev.items,
        transactions: nextWhTx,
        transfers: nextTransfers,
      });
      // Sinkronkan daftar belanja otomatis jika turun di bawah batas minimum
      const nextShopping = mergeAutoShoppingSuggestions({
        existingList: prev.shoppingList,
        warehouseRows: nextWhRows,
        actorName: currentUser.shortName,
        nowIso,
      });
      return {
        ...prev,
        warehouseTx: nextWhTx,
        transfers: nextTransfers,
        shoppingList: nextShopping,
      };
    });

    return { ok: true };
  };

  const confirmWarehouseTransfer: HubStoreContextValue['confirmWarehouseTransfer'] = (
    transferId,
    accept,
    notes,
  ) => {
    const trf = state.transfers.find((t) => t.id === transferId);
    if (!trf || trf.status !== 'menunggu_diterima') return;

    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    const openPeriod = getOpenPeriod(trf.targetDivision);

    setState((prev) => {
      const updatedTransfers = prev.transfers.map((t) =>
        t.id === transferId
          ? {
              ...t,
              status: accept ? ('diterima' as const) : ('ditolak' as const),
              receivedBy: currentUser.shortName,
              receivedAt: nowIso,
              notes: notes ?? t.notes,
            }
          : t,
      );

      let nextInvTx = prev.inventoryTx;
      if (accept) {
        // Cegah input ganda via sourceTransferId check
        const alreadyBooked = prev.inventoryTx.some((tx) => tx.sourceTransferId === transferId);
        if (!alreadyBooked) {
          const autoInTx: InventoryTransaction = {
            id: makeHubId('tx-trf'),
            periodId: openPeriod.id,
            division: trf.targetDivision,
            itemId: trf.targetItemId,
            txType: 'in',
            quantity: trf.quantity,
            sourceTransferId: trf.id,
            reason: `Diterima dari Gudang (${trf.issuedBy})`,
            recordedAt: nowIso,
            recordedDate: nowParts.dateStr,
            recordedTime: nowParts.timeStr,
            recordedBy: currentUser.shortName,
            recordedById: currentUser.id,
            approvalStatus: 'approved',
            approvedBy: currentUser.shortName,
            approvedAt: nowIso,
          };
          nextInvTx = [autoInTx, ...nextInvTx];
        }
      }

      return {
        ...prev,
        transfers: updatedTransfers,
        inventoryTx: nextInvTx,
      };
    });
  };

  const syncAutoShoppingList = (): number => {
    const nowIso = new Date().toISOString();
    let added = 0;
    setState((prev) => {
      const next = mergeAutoShoppingSuggestions({
        existingList: prev.shoppingList,
        warehouseRows: warehouseSummary,
        actorName: currentUser.shortName,
        nowIso,
      });
      added = Math.max(0, next.length - prev.shoppingList.length);
      return { ...prev, shoppingList: next };
    });
    return added;
  };

  const addOrUpdateShoppingItem: HubStoreContextValue['addOrUpdateShoppingItem'] = ({
    warehouseItemId,
    orderedQty,
    status = 'perlu_dibeli',
    notes,
  }) => {
    const item = state.items.find((i) => i.id === warehouseItemId && i.scope === 'warehouse');
    if (!item) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      shoppingList: [
        {
          id: makeHubId('shop'),
          warehouseItemId,
          division: item.ownerDivision ?? null,
          itemName: item.name,
          itemCode: item.code,
          category: item.category,
          unit: item.unit,
          suggestedQty: orderedQty,
          orderedQty,
          status,
          requestedBy: currentUser.shortName,
          updatedBy: currentUser.shortName,
          updatedAt: nowIso,
          notes,
        },
        ...prev.shoppingList,
      ],
    }));
  };

  const updateShoppingStatus: HubStoreContextValue['updateShoppingStatus'] = (
    id,
    status,
    orderedQty,
  ) => {
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      shoppingList: prev.shoppingList.map((s) =>
        s.id === id
          ? {
              ...s,
              status,
              orderedQty: orderedQty !== undefined ? orderedQty : s.orderedQty,
              updatedBy: currentUser.shortName,
              updatedAt: nowIso,
            }
          : s,
      ),
    }));
  };

  const commitStockOpnameImport: HubStoreContextValue['commitStockOpnameImport'] = (preview) => {
    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    let addedItems = 0;
    let addedTx = 0;

    setState((prev) => {
      const nextItems = [...prev.items];
      const nameMap = new Map<string, InventoryItem>();
      for (const it of nextItems) {
        if (it.scope === preview.division) {
          nameMap.set(`${it.stockLevel}::${it.name.toLowerCase()}`, it);
        }
      }

      for (const pItem of preview.items) {
        const key = `${pItem.stockLevel}::${pItem.name.toLowerCase()}`;
        if (!nameMap.has(key)) {
          const created: InventoryItem = {
            id: makeHubId(preview.division),
            code: `${preview.division === 'bar' ? 'BAR' : 'KIT'}-${pItem.stockLevel.slice(0, 1).toUpperCase()}${String(nextItems.length + 1).padStart(3, '0')}`,
            name: pItem.name,
            scope: preview.division,
            stockLevel: pItem.stockLevel,
            category: pItem.category || 'Umum',
            unit: pItem.unit || 'pcs',
            unitPrice: pItem.unitPrice || 0,
            containerTareWeight: pItem.tareWeight || 0,
            minStock: 0,
            isActive: true,
          };
          nextItems.push(created);
          nameMap.set(key, created);
          addedItems++;
        }
      }

      const newPeriodId = makeHubId(`per-${preview.division}`);
      const newPeriod: InventoryPeriod = {
        id: newPeriodId,
        division: preview.division,
        name: preview.periodLabel || `Impor ${preview.fileName}`,
        startDate: nowParts.dateStr,
        status: 'open',
      };

      const nextPeriods = [
        newPeriod,
        ...prev.periods.map((p) =>
          p.division === preview.division && p.status === 'open'
            ? {
                ...p,
                status: 'closed' as const,
                endDate: nowParts.dateStr,
                closedBy: currentUser.shortName,
                closedAt: nowIso,
              }
            : p,
        ),
      ];

      const importedTx: InventoryTransaction[] = [];
      for (const t of preview.transactions) {
        const matched = nameMap.get(`${t.stockLevel}::${t.itemName.toLowerCase()}`);
        if (!matched) continue;
        importedTx.push({
          id: makeHubId('tx-imp'),
          periodId: newPeriodId,
          division: preview.division,
          itemId: matched.id,
          txType: t.txType,
          quantity: t.quantity,
          grossWeight: t.grossWeight,
          tareWeight: t.tareWeight,
          reason: t.reason ?? `Impor ${preview.fileName}`,
          recordedAt: nowIso,
          recordedDate: t.recordedDate || nowParts.dateStr,
          recordedTime: nowParts.timeStr,
          recordedBy: t.recordedBy || currentUser.shortName,
          recordedById: currentUser.id,
          approvalStatus: 'approved',
          approvedBy: currentUser.shortName,
          approvedAt: nowIso,
        });
        addedTx++;
      }

      return {
        ...prev,
        items: nextItems,
        periods: nextPeriods,
        inventoryTx: [...importedTx, ...prev.inventoryTx],
      };
    });

    return { addedItems, addedTx };
  };

  const commitPurchaseStoreImport: HubStoreContextValue['commitPurchaseStoreImport'] = (preview) => {
    const nowParts = getJakartaNowParts();
    const nowIso = new Date().toISOString();
    let addedItems = 0;
    let addedTx = 0;

    setState((prev) => {
      const nextItems = [...prev.items];
      const byCode = new Map<string, InventoryItem>();
      const byName = new Map<string, InventoryItem>();
      for (const it of nextItems) {
        if (it.scope === 'warehouse') {
          byCode.set(it.code.toLowerCase(), it);
          byName.set(it.name.toLowerCase(), it);
        }
      }

      for (const pItem of preview.items) {
        if (!byCode.has(pItem.code.toLowerCase()) && !byName.has(pItem.name.toLowerCase())) {
          const created: InventoryItem = {
            id: makeHubId('wh'),
            code: pItem.code,
            name: pItem.name,
            scope: 'warehouse',
            stockLevel: null,
            category: pItem.category || 'Umum',
            unit: pItem.unit || 'pcs',
            unitPrice: 0,
            minStock: 0,
            isActive: true,
          };
          nextItems.push(created);
          byCode.set(created.code.toLowerCase(), created);
          byName.set(created.name.toLowerCase(), created);
          addedItems++;
        }
      }

      const importedWhTx: WarehouseTransaction[] = [];
      for (const t of preview.transactions) {
        const matched =
          byCode.get(t.itemCode.toLowerCase()) ?? byName.get(t.itemName.toLowerCase());
        if (!matched) continue;
        importedWhTx.push({
          id: makeHubId('wtx-imp'),
          warehouseItemId: matched.id,
          txType: t.txType,
          quantity: t.quantity,
          reason: `Impor ${preview.fileName}`,
          recordedAt: nowIso,
          recordedDate: t.recordedDate || nowParts.dateStr,
          recordedTime: nowParts.timeStr,
          recordedBy: t.recordedBy || currentUser.shortName,
          recordedById: currentUser.id,
        });
        addedTx++;
      }

      return {
        ...prev,
        items: nextItems,
        warehouseTx: [...importedWhTx, ...prev.warehouseTx],
      };
    });

    return { addedItems, addedTx };
  };

  const updateMajooColumnMapping = (mapping: MajooColumnMapping) => {
    setState((prev) => ({ ...prev, majooColumnMapping: mapping }));
  };

  const upsertKitchenMenuItems = (entries: Array<{ sku: string; name: string }>): number => {
    let added = 0;
    setState((prev) => {
      const bySku = new Map(prev.kitchenMenuItems.map((m) => [m.sku.trim().toUpperCase(), m]));
      for (const entry of entries) {
        const sku = entry.sku.trim().toUpperCase();
        const name = entry.name.trim();
        if (!sku || !name) continue;
        const existing = bySku.get(sku);
        if (existing) {
          bySku.set(sku, { ...existing, name, isActive: true });
        } else {
          added++;
          bySku.set(sku, {
            id: makeHubId('km'),
            sku,
            name,
            category: 'FOOD',
            isActive: true,
          });
        }
      }
      return { ...prev, kitchenMenuItems: Array.from(bySku.values()) };
    });
    return added;
  };

  const importMajooSales: HubStoreContextValue['importMajooSales'] = ({
    entries,
    sourceFile,
  }) => {
    let added = 0;
    let skippedDuplicates = 0;
    const nowIso = new Date().toISOString();
    setState((prev) => {
      const existingKeys = new Set(
        prev.majooSales.map((s) => `${s.saleDate}|${s.sku.trim().toUpperCase()}`),
      );
      const newRows: MajooSalesEntry[] = [];
      for (const e of entries) {
        const sku = e.sku.trim().toUpperCase();
        const key = `${e.saleDate}|${sku}`;
        if (existingKeys.has(key)) {
          skippedDuplicates++;
          continue;
        }
        existingKeys.add(key);
        added++;
        newRows.push({
          id: makeHubId('majoo'),
          division: 'kitchen',
          saleDate: e.saleDate,
          sku,
          menuName: e.menuName.trim(),
          qtySold: e.qtySold,
          isSample: false,
          sourceFile,
          uploadedBy: currentUser.shortName,
          createdAt: nowIso,
        });
      }
      return {
        ...prev,
        majooSales: [...newRows, ...prev.majooSales],
      };
    });
    return { added, skippedDuplicates };
  };

  const clearSampleMajooSales = (): number => {
    let removed = 0;
    setState((prev) => {
      removed = prev.majooSales.filter((s) => s.isSample).length;
      return {
        ...prev,
        majooSales: prev.majooSales.filter((s) => !s.isSample),
      };
    });
    return removed;
  };

  const resetHubDemoData = () => {
    const nowDate = getJakartaNowParts().dateStr;
    setState(makeInitialHubState(nowDate));
    localStorage.removeItem(HUB_STORAGE_KEY);
  };

  const value: HubStoreContextValue = {
    ...state,
    canAccessModule,
    canAccessStockDivision,
    canApproveCorrection,
    updateRolePermission,
    getOpenPeriod,
    getDivisionSummary,
    warehouseSummary,
    getWarehouseSummaryByDivision,
    unassignedWarehouseItems,
    assignWarehouseItemDivision,
    getShoppingListByDivision,
    itemsToBuyCountByDivision,
    pendingTransfersByDivision,
    pendingCorrectionsCount,
    lowStockCountByDivision,
    itemsToBuyCount,
    upsertInventoryItem,
    recordInventoryTransaction,
    reviewCorrectionRequest,
    recordBatchOpnameCounts,
    closeInventoryPeriod,
    recordWarehouseTransaction,
    confirmWarehouseTransfer,
    syncAutoShoppingList,
    addOrUpdateShoppingItem,
    updateShoppingStatus,
    commitStockOpnameImport,
    commitPurchaseStoreImport,
    updateMajooColumnMapping,
    upsertKitchenMenuItems,
    importMajooSales,
    clearSampleMajooSales,
    resetHubDemoData,
  };

  return <HubStoreContext.Provider value={value}>{children}</HubStoreContext.Provider>;
}

export function useHubStore(): HubStoreContextValue {
  const ctx = useContext(HubStoreContext);
  if (!ctx) throw new Error('useHubStore must be used inside HubStoreProvider');
  return ctx;
}
