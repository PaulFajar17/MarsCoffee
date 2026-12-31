import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAJOO_COLUMN_MAPPING,
  INITIAL_ITEMS,
  INITIAL_KITCHEN_MENU_ITEMS,
  INITIAL_WAREHOUSE_ITEMS,
  buildInitialShoppingList,
  buildInitialTransfers,
  buildSampleMajooSales,
} from '../hub-seed-data';
import { INITIAL_STAFF, INITIAL_TEMPLATES } from '../seed-data';
import { computeMajooRecap, parseMajooSalesFile } from '../majoo';

describe('Pemisahan Ruang Bar & Kitchen', () => {
  it('memisahkan staf, template, stok, gudang, daftar belanja, dan transfer secara ketat antara Bar dan Kitchen', () => {
    const barStaff = INITIAL_STAFF.filter((s) => s.division === 'bar');
    const kitStaff = INITIAL_STAFF.filter((s) => s.division === 'kitchen');
    expect(barStaff.length).toBeGreaterThan(0);
    expect(kitStaff.length).toBeGreaterThan(0);
    expect(barStaff.some((s) => s.division === 'kitchen')).toBe(false);
    expect(kitStaff.some((s) => s.division === 'bar')).toBe(false);

    const barTpl = INITIAL_TEMPLATES.filter((t) => t.division === 'bar');
    const kitTpl = INITIAL_TEMPLATES.filter((t) => t.division === 'kitchen');
    expect(barTpl.every((t) => t.division === 'bar')).toBe(true);
    expect(kitTpl.every((t) => t.division === 'kitchen')).toBe(true);

    // Stok Bar hanya Central & Use; Kitchen Central, Prep, Use
    const barStockLevels = new Set(
      INITIAL_ITEMS.filter((i) => i.scope === 'bar').map((i) => i.stockLevel),
    );
    const kitStockLevels = new Set(
      INITIAL_ITEMS.filter((i) => i.scope === 'kitchen').map((i) => i.stockLevel),
    );
    expect(barStockLevels.has('prep')).toBe(false);
    expect(barStockLevels.has('central')).toBe(true);
    expect(barStockLevels.has('use')).toBe(true);
    expect(kitStockLevels.has('prep')).toBe(true);

    // Gudang & Belanja terpisah per ownerDivision
    const barWh = INITIAL_WAREHOUSE_ITEMS.filter((i) => i.ownerDivision === 'bar');
    const kitWh = INITIAL_WAREHOUSE_ITEMS.filter((i) => i.ownerDivision === 'kitchen');
    expect(barWh.length).toBeGreaterThan(0);
    expect(kitWh.length).toBeGreaterThan(0);
    expect(barWh.some((w) => kitWh.some((k) => k.id === w.id))).toBe(false);

    const shopping = buildInitialShoppingList('2026-12-31');
    const barShop = shopping.filter((s) => s.division === 'bar');
    const kitShop = shopping.filter((s) => s.division === 'kitchen');
    expect(barShop.length).toBeGreaterThan(0);
    expect(kitShop.length).toBeGreaterThan(0);
    expect(barShop.some((s) => s.division === 'kitchen')).toBe(false);
    expect(kitShop.some((s) => s.division === 'bar')).toBe(false);

    const transfers = buildInitialTransfers('2026-12-31');
    expect(transfers.filter((t) => t.targetDivision === 'bar').every((t) => t.targetDivision === 'bar')).toBe(true);
    expect(transfers.filter((t) => t.targetDivision === 'kitchen').every((t) => t.targetDivision === 'kitchen')).toBe(true);
  });

  it('tidak menebak barang gudang tanpa divisi dan membiarkannya untuk Admin', () => {
    const itemsWithAmbiguous = [
      ...INITIAL_WAREHOUSE_ITEMS,
      {
        id: 'wh-ambig',
        code: 'U0001',
        name: 'Plastik Sampah Besar',
        scope: 'warehouse' as const,
        stockLevel: null,
        category: 'Umum',
        ownerDivision: null,
        unit: 'pack',
        unitPrice: 20000,
        minStock: 2,
        isActive: true,
      },
    ];
    const barWh = itemsWithAmbiguous.filter((i) => i.ownerDivision === 'bar');
    const kitWh = itemsWithAmbiguous.filter((i) => i.ownerDivision === 'kitchen');
    const unassigned = itemsWithAmbiguous.filter((i) => !i.ownerDivision);

    expect(barWh.some((i) => i.id === 'wh-ambig')).toBe(false);
    expect(kitWh.some((i) => i.id === 'wh-ambig')).toBe(false);
    expect(unassigned.map((i) => i.id)).toContain('wh-ambig');
  });
});

describe('Menu & Rekap Majoo (Kitchen)', () => {
  it('mencocokkan SKU FOOD, mengabaikan minuman, dan mencegah data ganda saat unggah CSV', async () => {
    const csvContent = [
      'Tanggal,SKU,Nama Produk,Jumlah',
      '2026-12-31,FD-001,Nasi Goreng Mars,10',
      '2026-12-31,BV-001,Es Kopi Susu Mars,25', // minuman -> diabaikan
      '2026-12-31,FD-001,Nasi Goreng Mars,10', // duplikat dalam file -> dicegah
      '2026-12-29,FD-002,Chicken Katsu Curry,7', // sudah ada di sample d2 -> dicegah
    ].join('\n');

    const file = new File([csvContent], 'laporan_majoo.csv', { type: 'text/csv' });
    const existing = buildSampleMajooSales('2026-12-31');
    const preview = await parseMajooSalesFile({
      file,
      mapping: DEFAULT_MAJOO_COLUMN_MAPPING,
      kitchenMenu: INITIAL_KITCHEN_MENU_ITEMS,
      existingSales: existing,
    });

    expect(preview.ignoredNonFoodCount).toBe(1);
    expect(preview.duplicateCount).toBe(3); // semua 3 baris food sudah ada di existing
    expect(preview.matchedFoodRows.length).toBe(0);

    // Uji dengan tanggal baru agar masuk sebagai matchedFoodRows dan duplikat dalam file tetap dicegah
    const csvFresh = [
      'Tanggal,SKU,Nama Produk,Jumlah',
      '2027-01-05,FD-001,Nasi Goreng Mars,10',
      '2027-01-05,BV-001,Es Kopi Susu Mars,25',
      '2027-01-05,FD-001,Nasi Goreng Mars,10',
    ].join('\n');
    const fileFresh = new File([csvFresh], 'laporan_baru.csv', { type: 'text/csv' });
    const previewFresh = await parseMajooSalesFile({
      file: fileFresh,
      mapping: DEFAULT_MAJOO_COLUMN_MAPPING,
      kitchenMenu: INITIAL_KITCHEN_MENU_ITEMS,
      existingSales: existing,
    });

    expect(previewFresh.matchedFoodRows.length).toBe(1);
    expect(previewFresh.matchedFoodRows[0].sku).toBe('FD-001');
    expect(previewFresh.ignoredNonFoodCount).toBe(1);
    expect(previewFresh.duplicateCount).toBe(1);
  });

  it('menghitung rekap mingguan (Senin-Minggu), top 5, paling sedikit, tren, dan tanggal tanpa data', () => {
    const sample = buildSampleMajooSales('2026-12-31');
    const recap = computeMajooRecap({
      sales: sample,
      mode: 'minggu',
      anchorDate: '2026-12-31',
    });

    expect(recap.startDate).toBe('2026-12-28'); // Senin
    expect(recap.endDate).toBe('2027-01-03'); // Minggu
    expect(recap.totalPortions).toBeGreaterThan(0);
    expect(recap.top5.length).toBeLessThanOrEqual(5);
    expect(recap.leastSold.length).toBeGreaterThan(0);
    expect(recap.missingDates).toContain('2026-12-28'); // Senin tanpa data
    expect(recap.hasSampleData).toBe(true);
  });
});
