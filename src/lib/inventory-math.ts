import {
  InventoryItem,
  InventoryTransaction,
  ShoppingListItem,
  StockOpnameCount,
  StockSummaryRow,
  WarehouseSummaryRow,
  WarehouseTransaction,
  WarehouseTransfer,
} from '@/types/hub';

/** Round to 3 decimal places to prevent IEEE-754 floating-point drift (matching gram/ml accuracy) */
export function roundQty(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

/**
 * Rumus Excel Stock Keluar (Use Stock):
 * Sisa Daily Real = (Sisa Daily + Botol) - Berat Botol
 * Hanya dihitung bila berat kotor diisi; mencegah nilai negatif palsu (-300) pada timbangan kosong.
 */
export function computeUseNetWeight(
  grossWeight: number | null | undefined,
  tareWeight: number | null | undefined,
): number | null {
  if (grossWeight === null || grossWeight === undefined || Number.isNaN(grossWeight)) {
    return null;
  }
  const tare = tareWeight && !Number.isNaN(tareWeight) ? tareWeight : 0;
  return roundQty(grossWeight - tare);
}

/**
 * Rumus Excel Stocking (Central, Prep, & Use):
 * Sisa Daily = Sisa Overall + Masuk - Keluar - Wasted (+ Koreksi yang disetujui)
 */
export function computeSystemStock(params: {
  openingBalance: number;
  inQty: number;
  outQty: number;
  wasteQty: number;
  correctionQty?: number;
}): number {
  const { openingBalance, inQty, outQty, wasteQty, correctionQty = 0 } = params;
  return roundQty(openingBalance + inQty - outQty - wasteQty + correctionQty);
}

/**
 * Rumus Excel Stock Keluar (Use):
 * Keluar Copyan / Selisih = Fisik - Sistem (positif = lebih banyak dari catatan, negatif = kurang/susut)
 */
export function computeVariance(systemStock: number, physicalQty: number): number {
  return roundQty(physicalQty - systemStock);
}

/**
 * Rumus Excel Purchase Store:
 * Sisa = Masuk - Keluar (+ Koreksi)
 */
export function computeWarehouseBalance(params: {
  inQty: number;
  outQty: number;
  correctionQty?: number;
}): number {
  return roundQty(params.inQty - params.outQty + (params.correctionQty ?? 0));
}

export function buildStockSummaryRows(params: {
  items: InventoryItem[];
  periodId: string;
  transactions: InventoryTransaction[];
  counts: StockOpnameCount[];
}): StockSummaryRow[] {
  const { items, periodId, transactions, counts } = params;

  const periodTx = transactions.filter(
    (t) => t.periodId === periodId && t.approvalStatus === 'approved',
  );
  const periodCounts = counts.filter((c) => c.periodId === periodId);

  return items.map((item) => {
    let openingBalance = 0;
    let inQty = 0;
    let outQty = 0;
    let wasteQty = 0;
    let correctionQty = 0;

    for (const tx of periodTx) {
      if (tx.itemId !== item.id) continue;
      if (tx.txType === 'opening') openingBalance += tx.quantity;
      else if (tx.txType === 'in') inQty += tx.quantity;
      else if (tx.txType === 'out') outQty += tx.quantity;
      else if (tx.txType === 'waste') wasteQty += tx.quantity;
      else if (tx.txType === 'correction') correctionQty += tx.quantity;
    }

    openingBalance = roundQty(openingBalance);
    inQty = roundQty(inQty);
    outQty = roundQty(outQty);
    wasteQty = roundQty(wasteQty);
    correctionQty = roundQty(correctionQty);

    const systemStock = computeSystemStock({
      openingBalance,
      inQty,
      outQty,
      wasteQty,
      correctionQty,
    });

    const itemCounts = periodCounts
      .filter((c) => c.itemId === item.id)
      .sort((a, b) => b.countedAt.localeCompare(a.countedAt));

    const latest = itemCounts[0] ?? null;
    const latestPhysicalQty = latest ? latest.physicalQty : null;
    const varianceQty = latest ? computeVariance(systemStock, latest.physicalQty) : null;
    const effectiveStock = latestPhysicalQty !== null ? latestPhysicalQty : systemStock;
    const isLowStock = item.minStock > 0 && effectiveStock < item.minStock;
    const stockValue = Math.round(Math.max(0, systemStock) * item.unitPrice);

    return {
      item,
      openingBalance,
      inQty,
      outQty,
      wasteQty,
      correctionQty,
      systemStock,
      latestPhysicalQty,
      latestCountAt: latest?.countedAt ?? null,
      varianceQty,
      stockValue,
      isLowStock,
    };
  });
}

export function buildWarehouseSummaryRows(params: {
  items: InventoryItem[];
  transactions: WarehouseTransaction[];
  transfers: WarehouseTransfer[];
}): WarehouseSummaryRow[] {
  const { items, transactions, transfers } = params;

  return items
    .filter((i) => i.scope === 'warehouse' && i.isActive)
    .map((item) => {
      let inQty = 0;
      let outQty = 0;
      let correctionQty = 0;

      for (const tx of transactions) {
        if (tx.warehouseItemId !== item.id) continue;
        if (tx.txType === 'in') inQty += tx.quantity;
        else if (tx.txType === 'out') outQty += tx.quantity;
        else if (tx.txType === 'correction') correctionQty += tx.quantity;
      }

      inQty = roundQty(inQty);
      outQty = roundQty(outQty);
      correctionQty = roundQty(correctionQty);

      const currentStock = computeWarehouseBalance({ inQty, outQty, correctionQty });
      const pendingInboundToCentral = roundQty(
        transfers
          .filter(
            (tr) => tr.warehouseItemId === item.id && tr.status === 'menunggu_diterima',
          )
          .reduce((acc, tr) => acc + tr.quantity, 0),
      );

      return {
        item,
        inQty,
        outQty,
        correctionQty,
        currentStock,
        isLowStock: item.minStock > 0 && currentStock < item.minStock,
        pendingInboundToCentral,
      };
    });
}

export function computeSuggestedShoppingOrder(
  currentStock: number,
  minStock: number,
): number {
  if (minStock <= 0 || currentStock >= minStock) return 0;
  // Rekomendasi beli minimal menutup defisit hingga 1.5x batas minimum (dibulatkan ke atas)
  const target = Math.ceil(minStock * 1.5 - currentStock);
  return Math.max(1, target);
}

export function mergeAutoShoppingSuggestions(params: {
  existingList: ShoppingListItem[];
  warehouseRows: WarehouseSummaryRow[];
  actorName: string;
  nowIso: string;
}): ShoppingListItem[] {
  const { existingList, warehouseRows, actorName, nowIso } = params;
  const nextList = [...existingList];

  for (const row of warehouseRows) {
    if (!row.isLowStock) continue;
    const activeEntry = nextList.find(
      (s) =>
        s.warehouseItemId === row.item.id &&
        (s.status === 'perlu_dibeli' || s.status === 'dipesan'),
    );
    const suggestedQty = computeSuggestedShoppingOrder(row.currentStock, row.item.minStock);

    if (!activeEntry) {
      nextList.unshift({
        id: `shop-${row.item.id}-${Date.now().toString(36)}`,
        warehouseItemId: row.item.id,
        division: row.item.ownerDivision ?? null,
        itemName: row.item.name,
        itemCode: row.item.code,
        category: row.item.category,
        unit: row.item.unit,
        suggestedQty,
        orderedQty: suggestedQty,
        status: 'perlu_dibeli',
        requestedBy: 'Sistem (Batas Min)',
        updatedBy: actorName,
        updatedAt: nowIso,
        notes: `Sisa gudang ${row.currentStock} ${row.item.unit} < batas min ${row.item.minStock}`,
      });
    }
  }

  return nextList;
}
