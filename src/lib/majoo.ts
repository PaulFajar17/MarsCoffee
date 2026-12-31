import ExcelJS from 'exceljs';
import {
  KitchenMenuItem,
  MajooColumnMapping,
  MajooSalesEntry,
} from '@/types/hub';
import { addDays, getMondayOfWeek } from './timezone';

export interface MajooUploadPreview {
  fileName: string;
  matchedFoodRows: Array<{
    saleDate: string;
    sku: string;
    menuName: string;
    qtySold: number;
  }>;
  ignoredNonFoodCount: number;
  duplicateCount: number;
  invalidRowCount: number;
}

export interface MajooRecapItem {
  sku: string;
  menuName: string;
  totalQty: number;
}

export interface MajooRecapSummary {
  periodLabel: string;
  startDate: string;
  endDate: string;
  totalPortions: number;
  previousTotalPortions: number;
  deltaPortions: number;
  deltaPct: number | null;
  top5: MajooRecapItem[];
  leastSold: MajooRecapItem[];
  missingDates: string[];
  hasSampleData: boolean;
}

function normalizeDateStr(raw: unknown): string | null {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

function parseCsvLines(text: string): string[][] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line) => {
    const sep = line.includes(';') && !line.includes(',') ? ';' : ',';
    const cells: string[] = [];
    let cur = '';
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuote = !inQuote;
      } else if (ch === sep && !inQuote) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  });
}

async function readSpreadsheetRows(file: File): Promise<unknown[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    return parseCsvLines(text);
  }
  const wb = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows: unknown[][] = [];
  ws.eachRow((row) => {
    const vals = (row.values as unknown[]).slice(1);
    rows.push(vals);
  });
  return rows;
}

export async function parseMajooSalesFile(params: {
  file: File;
  mapping: MajooColumnMapping;
  kitchenMenu: KitchenMenuItem[];
  existingSales: MajooSalesEntry[];
}): Promise<MajooUploadPreview> {
  const { file, mapping, kitchenMenu, existingSales } = params;
  const rows = await readSpreadsheetRows(file);
  if (rows.length < 2) {
    return {
      fileName: file.name,
      matchedFoodRows: [],
      ignoredNonFoodCount: 0,
      duplicateCount: 0,
      invalidRowCount: 0,
    };
  }

  const headers = rows[0].map((h) => String(h ?? '').trim().toLowerCase());
  const findCol = (target: string, fallbackIdx: number) => {
    const t = target.trim().toLowerCase();
    const exact = headers.findIndex((h) => h === t);
    if (exact >= 0) return exact;
    const partial = headers.findIndex((h) => h.includes(t));
    return partial >= 0 ? partial : fallbackIdx;
  };

  const dateIdx = findCol(mapping.dateCol, 0);
  const skuIdx = findCol(mapping.skuCol, 1);
  const nameIdx = findCol(mapping.nameCol, 2);
  const qtyIdx = findCol(mapping.qtyCol, 3);

  const menuBySku = new Map(
    kitchenMenu.filter((m) => m.isActive).map((m) => [m.sku.trim().toUpperCase(), m]),
  );
  const existingKeys = new Set(
    existingSales.map((s) => `${s.saleDate}|${s.sku.trim().toUpperCase()}`),
  );
  const seenInUpload = new Set<string>();

  const matchedFoodRows: MajooUploadPreview['matchedFoodRows'] = [];
  let ignoredNonFoodCount = 0;
  let duplicateCount = 0;
  let invalidRowCount = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue;

    const saleDate = normalizeDateStr(row[dateIdx]);
    const rawSku = String(row[skuIdx] ?? '').trim().toUpperCase();
    const rawQty = Number(String(row[qtyIdx] ?? '').replace(/,/g, '.'));

    if (!saleDate || !rawSku || Number.isNaN(rawQty) || rawQty <= 0) {
      invalidRowCount++;
      continue;
    }

    const menuMatch = menuBySku.get(rawSku);
    if (!menuMatch) {
      // Bukan item FOOD (misalnya minuman) -> diabaikan
      ignoredNonFoodCount++;
      continue;
    }

    const key = `${saleDate}|${rawSku}`;
    if (existingKeys.has(key) || seenInUpload.has(key)) {
      duplicateCount++;
      continue;
    }

    seenInUpload.add(key);
    matchedFoodRows.push({
      saleDate,
      sku: rawSku,
      menuName: menuMatch.name || String(row[nameIdx] ?? rawSku).trim(),
      qtySold: rawQty,
    });
  }

  return {
    fileName: file.name,
    matchedFoodRows,
    ignoredNonFoodCount,
    duplicateCount,
    invalidRowCount,
  };
}

export async function parseKitchenMenuExcel(
  file: File,
): Promise<Array<{ sku: string; name: string }>> {
  const rows = await readSpreadsheetRows(file);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => String(h ?? '').trim().toUpperCase());
  const skuIdx = headers.findIndex((h) => h.includes('SKU') || h.includes('KODE'));
  const foodIdx = headers.findIndex((h) => h === 'FOOD' || h.includes('FOOD'));
  const nameIdx = foodIdx >= 0 ? foodIdx : headers.findIndex((h) => h.includes('NAMA'));

  const result: Array<{ sku: string; name: string }> = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const name = String(row[nameIdx >= 0 ? nameIdx : 1] ?? '').trim();
    if (!name) continue;
    const sku = String(row[skuIdx >= 0 ? skuIdx : 0] ?? `FD-${String(r).padStart(3, '0')}`)
      .trim()
      .toUpperCase();
    result.push({ sku, name });
  }
  return result;
}

export function computeMajooRecap(params: {
  sales: MajooSalesEntry[];
  mode: 'hari' | 'minggu' | 'bulan';
  anchorDate: string; // YYYY-MM-DD
}): MajooRecapSummary {
  const { sales, mode, anchorDate } = params;

  let startDate = anchorDate;
  let endDate = anchorDate;
  let prevStart = addDays(anchorDate, -1);
  let prevEnd = prevStart;
  let periodLabel = `Harian · ${anchorDate}`;

  if (mode === 'minggu') {
    startDate = getMondayOfWeek(anchorDate);
    endDate = addDays(startDate, 6);
    prevStart = addDays(startDate, -7);
    prevEnd = addDays(startDate, -1);
    periodLabel = `Mingguan (Sen–Min) · ${startDate} s/d ${endDate}`;
  } else if (mode === 'bulan') {
    const [yStr, mStr] = anchorDate.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const lastDay = new Date(year, month, 0).getDate();
    startDate = `${yStr}-${mStr}-01`;
    endDate = `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`;

    const prevMonthDate = new Date(year, month - 2, 1);
    const py = prevMonthDate.getFullYear();
    const pm = String(prevMonthDate.getMonth() + 1).padStart(2, '0');
    const pLastDay = new Date(py, prevMonthDate.getMonth() + 1, 0).getDate();
    prevStart = `${py}-${pm}-01`;
    prevEnd = `${py}-${pm}-${String(pLastDay).padStart(2, '0')}`;
    periodLabel = `Bulanan · ${yStr}-${mStr}`;
  }

  const inRange = sales.filter((s) => s.saleDate >= startDate && s.saleDate <= endDate);
  const inPrevRange = sales.filter((s) => s.saleDate >= prevStart && s.saleDate <= prevEnd);

  const bySku = new Map<string, MajooRecapItem>();
  const datesWithData = new Set<string>();
  let totalPortions = 0;

  for (const s of inRange) {
    totalPortions += s.qtySold;
    datesWithData.add(s.saleDate);
    const cur = bySku.get(s.sku) ?? { sku: s.sku, menuName: s.menuName, totalQty: 0 };
    cur.totalQty += s.qtySold;
    bySku.set(s.sku, cur);
  }

  const previousTotalPortions = inPrevRange.reduce((sum, s) => sum + s.qtySold, 0);
  const deltaPortions = totalPortions - previousTotalPortions;
  const deltaPct =
    previousTotalPortions > 0
      ? Math.round((deltaPortions / previousTotalPortions) * 100)
      : null;

  const sortedDesc = Array.from(bySku.values()).sort((a, b) => b.totalQty - a.totalQty);
  const top5 = sortedDesc.slice(0, 5);
  const leastSold = [...sortedDesc].reverse().slice(0, 5);

  const missingDates: string[] = [];
  let cursor = startDate;
  while (cursor <= endDate) {
    if (!datesWithData.has(cursor)) missingDates.push(cursor);
    cursor = addDays(cursor, 1);
  }

  return {
    periodLabel,
    startDate,
    endDate,
    totalPortions,
    previousTotalPortions,
    deltaPortions,
    deltaPct,
    top5,
    leastSold,
    missingDates,
    hasSampleData: inRange.some((s) => s.isSample),
  };
}

export async function exportMajooRecapToExcelBuffer(params: {
  recap: MajooRecapSummary;
  sales: MajooSalesEntry[];
}): Promise<Uint8Array> {
  const { recap, sales } = params;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Rekap Menu Kitchen');

  ws.addRow(['Mars Coffee — Rekap Menu & Penjualan Kitchen (Majoo)']);
  ws.addRow(['Periode', recap.periodLabel]);
  ws.addRow(['Total Porsi', recap.totalPortions]);
  ws.addRow(['Periode Sebelumnya', recap.previousTotalPortions]);
  ws.addRow(['Selisih', recap.deltaPortions]);
  ws.addRow([]);
  ws.addRow(['Tanggal', 'SKU', 'Nama Menu', 'Jumlah Terjual', 'Status Data']);

  const filtered = sales
    .filter((s) => s.saleDate >= recap.startDate && s.saleDate <= recap.endDate)
    .sort((a, b) => b.saleDate.localeCompare(a.saleDate));

  for (const s of filtered) {
    ws.addRow([
      s.saleDate,
      s.sku,
      s.menuName,
      s.qtySold,
      s.isSample ? 'Data contoh' : 'Laporan Majoo',
    ]);
  }

  const out = await wb.xlsx.writeBuffer();
  return new Uint8Array(out);
}
