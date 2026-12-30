import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildStockSummaryRows,
  buildWarehouseSummaryRows,
  computeSystemStock,
  computeUseNetWeight,
  computeVariance,
  roundQty,
} from '../inventory-math';
import {
  exportShoppingListToExcelBuffer,
  exportStockOpnamePeriodToExcelBuffer,
  parsePurchaseStoreExcelForPreview,
  parseStockOpnameExcelForPreview,
} from '../inventory-excel';
import {
  INITIAL_ITEMS,
  buildInitialInventoryTransactions,
  buildInitialShoppingList,
} from '../hub-seed-data';

describe('Mars Hub Stock Formulas & Real Excel 1-Period Comparison', () => {
  it('computes Use net weigh-in safely without fake negatives on blank scale', () => {
    // Berat kotor 171.8 - Wadah 24 = 147.8 (sesuai baris R7 Use Beans Blend Mahameru Bar 26 Nov)
    expect(computeUseNetWeight(171.8, 24)).toBe(147.8);
    // Berat kotor kosong tidak boleh mengurangi tare (-300 bug di Excel)
    expect(computeUseNetWeight(null, 300)).toBeNull();
    expect(computeUseNetWeight(undefined, 300)).toBeNull();
  });

  it('reproduces Stock Opname Bar 26 Nov period balances & flags anomalies', async () => {
    const barPath = path.resolve(
      __dirname,
      '../../../../Stocking Kitchen/Stock Opname Bar 26 Nov.xlsx',
    );
    expect(fs.existsSync(barPath)).toBe(true);
    const buf = fs.readFileSync(barPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

    const preview = await parseStockOpnameExcelForPreview({
      arrayBuffer: ab,
      fileName: 'Stock Opname Bar 26 Nov.xlsx',
      division: 'bar',
      referenceDate: '2026-11-26',
    });

    expect(preview.items.length).toBeGreaterThan(20);

    // Uji banding rumus aplikasi vs Sisa Daily Excel untuk item Bar
    for (const row of preview.items) {
      const fromTransactions = computeSystemStock({
        openingBalance: row.openingBalance,
        inQty: row.excelIn,
        outQty: row.excelOut,
        wasteQty: row.excelWaste,
      });
      expect(fromTransactions).toBe(row.excelEnding);
    }

    // Verifikasi angka konkret Use Beans Blend Mahameru 60/40: 843.9 + 6500 - 6912 - 0 = 431.9
    const mahameruUse = preview.items.find(
      (i) => i.name === 'Use Beans Blend Mahameru 60/40' && i.stockLevel === 'use',
    );
    expect(mahameruUse).toBeDefined();
    expect(roundQty(mahameruUse!.computedEnding)).toBe(431.9);
    expect(roundQty(mahameruUse!.excelEnding)).toBe(431.9);

    // Verifikasi pratinjau menandai anomali nyata dari Excel (mis. 'pakc', nilai negatif Use Dark Chocolate)
    expect(preview.issues.some((iss) => iss.type === 'unit_mismatch' && iss.rawValue === 'pakc')).toBe(
      true,
    );
    expect(preview.issues.some((iss) => iss.type === 'negative_stock')).toBe(true);
  });

  it('reproduces Stock Opname Kitchen 26 Nov (Central, Prep, Use) & detects duplicates/errors', async () => {
    const kitPath = path.resolve(
      __dirname,
      '../../../../Stocking Kitchen/Stock Opname Kitchen 26 Nov.xlsx',
    );
    expect(fs.existsSync(kitPath)).toBe(true);
    const buf = fs.readFileSync(kitPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

    const preview = await parseStockOpnameExcelForPreview({
      arrayBuffer: ab,
      fileName: 'Stock Opname Kitchen 26 Nov.xlsx',
      division: 'kitchen',
      referenceDate: '2026-11-26',
    });

    expect(preview.items.some((i) => i.stockLevel === 'central')).toBe(true);
    expect(preview.items.some((i) => i.stockLevel === 'prep')).toBe(true);
    expect(preview.items.some((i) => i.stockLevel === 'use')).toBe(true);

    // Prep Ayam /pack: 146 + 105 - 175 - 0 = 76
    const prepAyam = preview.items.find(
      (i) => i.name === 'Prep Ayam /pack' && i.stockLevel === 'prep',
    );
    expect(prepAyam).toBeDefined();
    expect(prepAyam!.computedEnding).toBe(76);
    expect(prepAyam!.excelEnding).toBe(76);

    // Pastikan deteksi barang ganda (Daun Parsley /gr) & error rumus/minus terdeteksi
    expect(preview.issues.some((iss) => iss.type === 'duplicate_item')).toBe(true);
    expect(preview.issues.some((iss) => iss.type === 'negative_stock')).toBe(true);
  });

  it('parses Purchase Store.xlsx, validates Masuk - Keluar = Sisa, and flags swapped header', async () => {
    const psPath = path.resolve(__dirname, '../../../../Purchase Store.xlsx');
    expect(fs.existsSync(psPath)).toBe(true);
    const buf = fs.readFileSync(psPath);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

    const preview = await parsePurchaseStoreExcelForPreview({
      arrayBuffer: ab,
      fileName: 'Purchase Store.xlsx',
      referenceDate: '2026-09-13',
    });

    expect(preview.items.length).toBeGreaterThan(30);
    for (const item of preview.items) {
      expect(item.computedBalance).toBe(item.excelBalance);
    }

    expect(preview.issues.some((i) => i.type === 'header_mismatch')).toBe(true);
    expect(preview.issues.some((i) => i.type === 'empty_slot')).toBe(true);
    expect(preview.issues.some((i) => i.type === 'duplicate_item')).toBe(true);
  });

  it('builds summaries, variance, and exports shopping list & period Excel buffers', async () => {
    const barItems = INITIAL_ITEMS.filter((i) => i.scope === 'bar');
    const summary = buildStockSummaryRows({
      items: barItems,
      periodId: 'per-bar-26nov',
      transactions: buildInitialInventoryTransactions('2026-12-31'),
      counts: [],
    });
    expect(summary.length).toBe(barItems.length);
    expect(computeVariance(10, 8.5)).toBe(-1.5);

    const whSummary = buildWarehouseSummaryRows({
      items: INITIAL_ITEMS,
      transactions: [],
      transfers: [],
    });
    expect(whSummary.length).toBeGreaterThan(0);

    const shopBuf = await exportShoppingListToExcelBuffer({
      items: buildInitialShoppingList('2026-12-31'),
      exportedAtDate: '2026-12-31',
    });
    expect(shopBuf.byteLength).toBeGreaterThan(1000);

    const periodBuf = await exportStockOpnamePeriodToExcelBuffer({
      division: 'bar',
      period: {
        id: 'per-bar-26nov',
        division: 'bar',
        name: 'Periode 26 Nov 2026',
        startDate: '2026-11-26',
        status: 'open',
      },
      summaryRows: summary,
      transactions: buildInitialInventoryTransactions('2026-12-31'),
      itemsById: Object.fromEntries(INITIAL_ITEMS.map((i) => [i.id, i])),
    });
    expect(periodBuf.byteLength).toBeGreaterThan(1000);
  });
});
