import ExcelJS from 'exceljs';
import { Division } from '@/types/shift';
import {
  ExcelInventoryIssue,
  InventoryItem,
  InventoryPeriod,
  InventoryTransaction,
  ParsedPurchaseStorePreview,
  ParsedStockOpnamePreview,
  ShoppingListItem,
  StockLevel,
  StockSummaryRow,
} from '@/types/hub';
import { computeSystemStock, computeWarehouseBalance, roundQty } from './inventory-math';

const VALID_UNITS = new Set([
  'pack',
  'botol',
  'kaleng',
  'pcs',
  'gr',
  'ml',
  'karton',
  'pres',
  'sak',
  'pail',
  'liter',
  'kg',
  'box',
]);

function extractCellValue(cell: ExcelJS.Cell | undefined): unknown {
  if (!cell || cell.value === null || cell.value === undefined) return '';
  const v = cell.value;
  if (typeof v === 'object') {
    if (v instanceof Date) return v;
    if ('error' in v) return `#ERROR:${String((v as { error: unknown }).error)}`;
    if ('result' in v) {
      const res = (v as { result?: unknown }).result;
      if (res && typeof res === 'object' && 'error' in (res as object)) {
        return `#ERROR:${String((res as { error: unknown }).error)}`;
      }
      return res ?? '';
    }
    if ('richText' in v) {
      return (v as { richText: Array<{ text: string }> }).richText
        .map((t) => t.text)
        .join('');
    }
    if ('text' in v) return (v as { text: string }).text;
  }
  return v;
}

function asTrimmedStr(cell: ExcelJS.Cell | undefined): string {
  const raw = extractCellValue(cell);
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  return String(raw ?? '').trim();
}

function asNum(cell: ExcelJS.Cell | undefined): { value: number; hasFormulaError: boolean; rawStr: string } {
  const raw = extractCellValue(cell);
  const rawStr = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw ?? '').trim();
  if (rawStr.startsWith('#ERROR:') || /^#(REF!|VALUE!|N\/A|DIV\/0!|NAME\?)/.test(rawStr)) {
    return { value: 0, hasFormulaError: true, rawStr };
  }
  if (typeof raw === 'number' && !Number.isNaN(raw)) {
    return { value: raw, hasFormulaError: false, rawStr };
  }
  const parsed = Number(rawStr.replace(/,/g, '.'));
  return {
    value: Number.isFinite(parsed) ? parsed : 0,
    hasFormulaError: false,
    rawStr,
  };
}

function parseExcelDate(cell: ExcelJS.Cell | undefined, fallbackDate: string): {
  dateStr: string;
  isAnomaly: boolean;
  reason?: string;
} {
  const raw = extractCellValue(cell);
  if (!raw || raw === '') return { dateStr: fallbackDate, isAnomaly: false };

  let dateStr = '';
  if (raw instanceof Date) {
    dateStr = raw.toISOString().slice(0, 10);
  } else {
    const s = String(raw).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
      dateStr = s.slice(0, 10);
    }
  }

  if (!dateStr) {
    return { dateStr: fallbackDate, isAnomaly: true, reason: `Format tanggal tidak valid: "${String(raw)}"` };
  }
  if (dateStr.startsWith('1899-')) {
    return { dateStr: fallbackDate, isAnomaly: true, reason: `Sel waktu terbaca tanggal ${dateStr}` };
  }
  const year = Number(dateStr.slice(0, 4));
  if (year < 2024 || year > 2027) {
    return { dateStr, isAnomaly: true, reason: `Tahun janggal (${dateStr})` };
  }
  return { dateStr, isAnomaly: false };
}

function checkUnitIssue(unit: string): string | null {
  if (!unit) return 'Satuan kosong';
  const low = unit.toLowerCase();
  if (!VALID_UNITS.has(low)) return `Satuan tidak standar / typo: "${unit}"`;
  return null;
}

export async function parseStockOpnameExcelForPreview(params: {
  arrayBuffer: ArrayBuffer;
  fileName: string;
  division: Division;
  referenceDate?: string;
}): Promise<ParsedStockOpnamePreview> {
  const { arrayBuffer, fileName, division, referenceDate = '2026-11-26' } = params;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);

  const issues: ExcelInventoryIssue[] = [];
  let issueIdx = 1;
  const pushIssue = (
    sheetName: string,
    rowNumber: number,
    itemName: string,
    type: ExcelInventoryIssue['type'],
    rawValue: string,
    message: string,
  ) => {
    issues.push({
      id: `iss-${issueIdx++}`,
      sheetName,
      rowNumber,
      itemName,
      type,
      rawValue,
      message,
    });
  };

  // 1. Parse Master Data Stock (termasuk deteksi nama ganda, satuan typo/kosong, berat botol)
  const wsData = wb.getWorksheet('Data Stock');
  const tareMap = new Map<string, number>();
  const masterMetaMap = new Map<string, { category: string; unit: string; unitPrice: number }>();

  const scanMasterBlock = (
    level: StockLevel,
    nameCol: number,
    catCol: number,
    unitCol: number,
    extraCol: number, // price for central, tare for use
  ) => {
    if (!wsData) return;
    const seen = new Set<string>();
    for (let r = 4; r <= wsData.rowCount; r++) {
      const name = asTrimmedStr(wsData.getCell(r, nameCol));
      if (!name) continue;
      const key = `${level}::${name.toLowerCase()}`;
      const category = asTrimmedStr(wsData.getCell(r, catCol)) || (division === 'bar' ? 'Bar' : 'Kitchen');
      const unit = asTrimmedStr(wsData.getCell(r, unitCol));
      const extraNum = asNum(wsData.getCell(r, extraCol)).value;

      if (seen.has(key)) {
        pushIssue(
          'Data Stock',
          r,
          name,
          'duplicate_item',
          name,
          `Nama barang ganda di level ${level.toUpperCase()}: "${name}"`,
        );
      } else {
        seen.add(key);
      }

      const unitWarn = checkUnitIssue(unit);
      if (unitWarn) {
        pushIssue('Data Stock', r, name, 'unit_mismatch', unit, `${unitWarn} pada master ${level}`);
      }

      if (level === 'use') {
        tareMap.set(name.toLowerCase(), extraNum);
      }
      masterMetaMap.set(key, {
        category,
        unit,
        unitPrice: level === 'central' ? extraNum : 0,
      });
    }
  };

  if (division === 'bar') {
    scanMasterBlock('central', 2, 3, 4, 5);
    scanMasterBlock('use', 7, 8, 9, 10);
  } else {
    scanMasterBlock('central', 2, 3, 4, 5);
    scanMasterBlock('prep', 7, 8, 9, 9);
    scanMasterBlock('use', 11, 12, 13, 14);
  }

  // 2. Parse Stocking Summary (untuk pembandingan 1 periode penuh vs rumus aplikasi)
  const wsStocking = wb.getWorksheet('Stocking');
  const periodLabel = wsStocking ? asTrimmedStr(wsStocking.getCell(7, 1)) : `Impor ${fileName}`;
  const items: ParsedStockOpnamePreview['items'] = [];

  const scanSummaryBlock = (
    level: StockLevel,
    cols: {
      name: number;
      amount: number;
      opening: number;
      inQty: number;
      outQty: number;
      waste: number;
      ending: number;
      unit: number;
      price?: number;
    },
  ) => {
    if (!wsStocking) return;
    const seen = new Set<string>();
    for (let r = 9; r <= wsStocking.rowCount; r++) {
      const name = asTrimmedStr(wsStocking.getCell(r, cols.name));
      if (!name) continue;
      if (seen.has(name.toLowerCase())) {
        pushIssue('Stocking', r, name, 'duplicate_item', name, `Barang duplikat di ringkasan ${level}`);
      }
      seen.add(name.toLowerCase());

      const meta = masterMetaMap.get(`${level}::${name.toLowerCase()}`);
      const unitCell = asTrimmedStr(wsStocking.getCell(r, cols.unit)) || asTrimmedStr(wsStocking.getCell(r, cols.amount));
      const unit = meta?.unit || unitCell || 'pcs';
      const unitWarn = checkUnitIssue(unit);
      if (unitWarn) {
        pushIssue('Stocking', r, name, 'unit_mismatch', unit, `${unitWarn} (${level})`);
      }

      const openCell = asNum(wsStocking.getCell(r, cols.opening));
      const inCell = asNum(wsStocking.getCell(r, cols.inQty));
      const outCell = asNum(wsStocking.getCell(r, cols.outQty));
      const wasteCell = asNum(wsStocking.getCell(r, cols.waste));
      const endCell = asNum(wsStocking.getCell(r, cols.ending));
      const priceCell = cols.price ? asNum(wsStocking.getCell(r, cols.price)).value : 0;

      for (const [label, c] of [
        ['Sisa Overall', openCell],
        ['Masuk', inCell],
        ['Keluar', outCell],
        ['Wasted', wasteCell],
        ['Sisa Daily', endCell],
      ] as const) {
        if (c.hasFormulaError) {
          pushIssue('Stocking', r, name, 'cell_error', c.rawStr, `Error rumus pada kolom ${label}`);
        }
      }

      const openingBalance = roundQty(openCell.value);
      const excelIn = roundQty(inCell.value);
      const excelOut = roundQty(outCell.value);
      const excelWaste = roundQty(wasteCell.value);
      const excelEnding = roundQty(endCell.value);
      const computedEnding = computeSystemStock({
        openingBalance,
        inQty: excelIn,
        outQty: excelOut,
        wasteQty: excelWaste,
      });

      if (excelEnding < 0 || computedEnding < 0) {
        pushIssue(
          'Stocking',
          r,
          name,
          'negative_stock',
          String(excelEnding),
          `Saldo akhir minus (${excelEnding} ${unit}) di Excel`,
        );
      }
      if (excelOut < 0 || excelWaste < 0) {
        pushIssue(
          'Stocking',
          r,
          name,
          'negative_stock',
          `keluar=${excelOut}, waste=${excelWaste}`,
          `Nilai Keluar/Waste negatif pada ${name}`,
        );
      }

      items.push({
        name,
        stockLevel: level,
        category: meta?.category ?? (division === 'bar' ? 'Bar' : 'Kitchen'),
        unit,
        unitPrice: priceCell || meta?.unitPrice || 0,
        tareWeight: level === 'use' ? tareMap.get(name.toLowerCase()) ?? 0 : 0,
        openingBalance,
        excelIn,
        excelOut,
        excelWaste,
        excelEnding,
        computedEnding,
      });
    }
  };

  if (division === 'bar') {
    scanSummaryBlock('central', {
      name: 1,
      amount: 2,
      opening: 4,
      inQty: 5,
      outQty: 6,
      waste: 7,
      ending: 8,
      unit: 9,
      price: 10,
    });
    scanSummaryBlock('use', {
      name: 13,
      amount: 14,
      opening: 16,
      inQty: 17,
      outQty: 18,
      waste: 19,
      ending: 20,
      unit: 21,
    });
  } else {
    scanSummaryBlock('central', {
      name: 1,
      amount: 2,
      opening: 4,
      inQty: 5,
      outQty: 6,
      waste: 7,
      ending: 8,
      unit: 9,
    });
    scanSummaryBlock('prep', {
      name: 13,
      amount: 14,
      opening: 16,
      inQty: 17,
      outQty: 18,
      waste: 19,
      ending: 20,
      unit: 21,
    });
    scanSummaryBlock('use', {
      name: 25,
      amount: 26,
      opening: 28,
      inQty: 29,
      outQty: 30,
      waste: 31,
      ending: 32,
      unit: 33,
    });
  }

  // 3. Cek sel error / nilai minus pada Stock Keluar (Use tare minus) & Stock Waste
  const wsKeluar = wb.getWorksheet('Stock Keluar');
  if (wsKeluar) {
    const useDateCol = division === 'bar' ? 12 : 22;
    const useNameCol = division === 'bar' ? 13 : 23;
    const useRealCol = division === 'bar' ? 19 : 29;
    for (let r = 7; r <= wsKeluar.rowCount; r++) {
      const uName = asTrimmedStr(wsKeluar.getCell(r, useNameCol));
      if (!uName) continue;
      const dInfo = parseExcelDate(wsKeluar.getCell(r, useDateCol), referenceDate);
      if (dInfo.isAnomaly) {
        pushIssue('Stock Keluar', r, uName, 'anomalous_date', dInfo.dateStr, dInfo.reason ?? 'Tanggal janggal');
      }
      const realCell = asNum(wsKeluar.getCell(r, useRealCol));
      if (realCell.hasFormulaError) {
        pushIssue('Stock Keluar', r, uName, 'cell_error', realCell.rawStr, 'Error formula di Sisa Daily Real');
      } else if (realCell.value < 0) {
        pushIssue(
          'Stock Keluar',
          r,
          uName,
          'negative_stock',
          String(roundQty(realCell.value)),
          `Sisa Daily Real negatif (${roundQty(realCell.value)}) — kemungkinan wadah kosong terpotong Berat Botol`,
        );
      }
    }
  }

  const wsWaste = wb.getWorksheet('Stock Waste');
  if (wsWaste) {
    const scanWasteErr = (sheetLabel: string, dateCol: number, nameCol: number, qtyCol: number, noteCol: number) => {
      for (let r = 7; r <= wsWaste.rowCount; r++) {
        const wName = asTrimmedStr(wsWaste.getCell(r, nameCol));
        const note = asTrimmedStr(wsWaste.getCell(r, noteCol));
        if (!wName && !note) continue;
        const dInfo = parseExcelDate(wsWaste.getCell(r, dateCol), referenceDate);
        if (dInfo.isAnomaly) {
          pushIssue('Stock Waste', r, wName || note, 'anomalous_date', dInfo.dateStr, dInfo.reason ?? 'Tanggal janggal');
        }
        const qtyCell = asNum(wsWaste.getCell(r, qtyCol));
        if (qtyCell.hasFormulaError) {
          pushIssue('Stock Waste', r, wName || note, 'cell_error', qtyCell.rawStr, `Error rumus pada ${sheetLabel}`);
        } else if (qtyCell.value < 0) {
          pushIssue(
            'Stock Waste',
            r,
            wName || note,
            'negative_stock',
            String(qtyCell.value),
            `Nilai waste negatif (${qtyCell.value}) — di Excel dipakai sebagai penyesuaian fisik`,
          );
        }
        const unitCol = nameCol + 1;
        const unitVal = asTrimmedStr(wsWaste.getCell(r, unitCol));
        if (unitVal.startsWith('#ERROR:') || unitVal.includes('#REF!')) {
          pushIssue('Stock Waste', r, wName || note, 'cell_error', unitVal, `Referensi rusak (#REF!) pada ${sheetLabel}`);
        }
      }
    };
    if (division === 'bar') {
      scanWasteErr('Central Waste', 2, 4, 9, 8);
      scanWasteErr('Use Waste', 12, 14, 19, 18);
    } else {
      scanWasteErr('Central Waste', 2, 4, 9, 8);
      scanWasteErr('Prep Waste', 13, 15, 20, 19);
      scanWasteErr('Use Keluar', 23, 25, 30, 29);
    }
  }

  // Bangun transaksi ringkas per item untuk impor 1 periode yang identik dengan Stocking Excel
  const transactions: ParsedStockOpnamePreview['transactions'] = [];
  for (const it of items) {
    if (it.openingBalance !== 0) {
      transactions.push({
        itemName: it.name,
        stockLevel: it.stockLevel,
        txType: 'opening',
        quantity: it.openingBalance,
        recordedDate: referenceDate,
        recordedBy: 'Impor Excel',
        reason: `Sisa Overall (${periodLabel || fileName})`,
      });
    }
    if (it.excelIn !== 0) {
      transactions.push({
        itemName: it.name,
        stockLevel: it.stockLevel,
        txType: 'in',
        quantity: it.excelIn,
        recordedDate: referenceDate,
        recordedBy: 'Impor Excel',
        reason: 'Total Masuk periode Excel',
      });
    }
    if (it.excelOut !== 0) {
      transactions.push({
        itemName: it.name,
        stockLevel: it.stockLevel,
        txType: it.excelOut >= 0 ? 'out' : 'correction',
        quantity: it.excelOut >= 0 ? it.excelOut : Math.abs(it.excelOut),
        recordedDate: referenceDate,
        recordedBy: 'Impor Excel',
        reason: it.excelOut >= 0 ? 'Total Keluar periode Excel' : 'Penyesuaian Keluar negatif dari Excel',
      });
    }
    if (it.excelWaste !== 0) {
      transactions.push({
        itemName: it.name,
        stockLevel: it.stockLevel,
        txType: it.excelWaste >= 0 ? 'waste' : 'correction',
        quantity: Math.abs(it.excelWaste),
        recordedDate: referenceDate,
        recordedBy: 'Impor Excel',
        reason:
          it.excelWaste >= 0
            ? 'Total Waste periode Excel'
            : 'Penyesuaian Waste negatif dari Excel',
      });
    }
  }

  return {
    division,
    fileName,
    periodLabel: periodLabel || `Periode ${fileName}`,
    items,
    transactions,
    issues,
  };
}

export async function parsePurchaseStoreExcelForPreview(params: {
  arrayBuffer: ArrayBuffer;
  fileName: string;
  referenceDate?: string;
}): Promise<ParsedPurchaseStorePreview> {
  const { arrayBuffer, fileName, referenceDate = '2026-09-13' } = params;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(arrayBuffer);

  const issues: ExcelInventoryIssue[] = [];
  let issueIdx = 1;
  const pushIssue = (
    sheetName: string,
    rowNumber: number,
    itemName: string,
    type: ExcelInventoryIssue['type'],
    rawValue: string,
    message: string,
  ) => {
    issues.push({
      id: `wh-iss-${issueIdx++}`,
      sheetName,
      rowNumber,
      itemName,
      type,
      rawValue,
      message,
    });
  };

  // 1. Cek sheet Purchase Store (termasuk header col 3 "Satuan" yg isinya Kategori)
  const wsSummary = wb.getWorksheet('Purchase Store');
  const summaryMap = new Map<string, { inQty: number; outQty: number; balance: number }>();
  if (wsSummary) {
    const col3Header = asTrimmedStr(wsSummary.getCell(8, 3));
    const col3Sample = asTrimmedStr(wsSummary.getCell(9, 3));
    if (col3Header.toLowerCase() === 'satuan' && /^(bar|kitchen)$/i.test(col3Sample)) {
      pushIssue(
        'Purchase Store',
        8,
        'Header Kolom C',
        'header_mismatch',
        `${col3Header} -> ${col3Sample}`,
        'Kolom "Satuan" berisi Kategori (Kitchen/Bar); satuan asli berada di Data Barang Store.',
      );
    }

    const seenSummary = new Set<string>();
    for (let r = 9; r <= wsSummary.rowCount; r++) {
      const name = asTrimmedStr(wsSummary.getCell(r, 1));
      const code = asTrimmedStr(wsSummary.getCell(r, 2));
      if (!name) continue;
      if (seenSummary.has(name.toLowerCase())) {
        pushIssue('Purchase Store', r, name, 'duplicate_item', code, `Nama barang ganda di Purchase Store: "${name}"`);
      }
      seenSummary.add(name.toLowerCase());
      const inQty = asNum(wsSummary.getCell(r, 4)).value;
      const outQty = asNum(wsSummary.getCell(r, 5)).value;
      const balance = asNum(wsSummary.getCell(r, 6)).value;
      summaryMap.set(code.toLowerCase() || name.toLowerCase(), { inQty, outQty, balance });
    }
  }

  // 2. Parse Data Barang Store (deteksi kode kosong B0065.. & duplikat)
  const wsMaster = wb.getWorksheet('Data Barang Store');
  const items: ParsedPurchaseStorePreview['items'] = [];
  const masterByCode = new Map<string, ParsedPurchaseStorePreview['items'][number]>();
  if (wsMaster) {
    const seenNames = new Set<string>();
    let emptyCodeCount = 0;
    for (let r = 4; r <= wsMaster.rowCount; r++) {
      const name = asTrimmedStr(wsMaster.getCell(r, 2));
      const code = asTrimmedStr(wsMaster.getCell(r, 3));
      const category = asTrimmedStr(wsMaster.getCell(r, 4));
      const unit = asTrimmedStr(wsMaster.getCell(r, 5));

      if (!name && code) {
        emptyCodeCount++;
        continue;
      }
      if (!name) continue;

      if (seenNames.has(name.toLowerCase())) {
        pushIssue('Data Barang Store', r, name, 'duplicate_item', code, `Nama barang ganda: "${name}"`);
      }
      seenNames.add(name.toLowerCase());

      const sum = summaryMap.get(code.toLowerCase()) ?? summaryMap.get(name.toLowerCase());
      const excelIn = roundQty(sum?.inQty ?? 0);
      const excelOut = roundQty(sum?.outQty ?? 0);
      const excelBalance = roundQty(sum?.balance ?? 0);
      const entry = {
        code: code || `WH-${r}`,
        name,
        category: category || 'Umum',
        unit: unit || 'pcs',
        excelIn,
        excelOut,
        excelBalance,
        computedBalance: computeWarehouseBalance({ inQty: excelIn, outQty: excelOut }),
      };
      items.push(entry);
      masterByCode.set(entry.code.toLowerCase(), entry);
    }
    if (emptyCodeCount > 0) {
      pushIssue(
        'Data Barang Store',
        4,
        'Slot Kode Kosong',
        'empty_slot',
        `${emptyCodeCount} baris`,
        `Ditemukan ${emptyCodeCount} slot kode barang tanpa nama (mis. placeholder B0065..).`,
      );
    }
  }

  // 3. Parse Data Masuk & Data Keluar
  const transactions: ParsedPurchaseStorePreview['transactions'] = [];
  const parseWhSheet = (sheetName: 'Data Masuk' | 'Data Keluar', txType: 'in' | 'out') => {
    const ws = wb.getWorksheet(sheetName);
    if (!ws) return;
    let lastDate = referenceDate;
    let lastActor = 'Gudang';
    for (let r = 7; r <= ws.rowCount; r++) {
      const dCell = asTrimmedStr(ws.getCell(r, 2));
      if (dCell) {
        const dInfo = parseExcelDate(ws.getCell(r, 2), lastDate);
        if (dInfo.isAnomaly) {
          pushIssue(sheetName, r, asTrimmedStr(ws.getCell(r, 4)), 'anomalous_date', dInfo.dateStr, dInfo.reason ?? 'Tanggal janggal');
        } else {
          lastDate = dInfo.dateStr;
        }
      }
      const actor = asTrimmedStr(ws.getCell(r, 8));
      if (actor) lastActor = actor;

      const name = asTrimmedStr(ws.getCell(r, 4));
      if (!name) continue;
      const unit = asTrimmedStr(ws.getCell(r, 5));
      const code = asTrimmedStr(ws.getCell(r, 6));
      const category = asTrimmedStr(ws.getCell(r, 7)) || 'Umum';
      const qtyCell = asNum(ws.getCell(r, 9));

      const master = masterByCode.get(code.toLowerCase());
      if (master && unit && master.unit && master.unit.toLowerCase() !== unit.toLowerCase()) {
        pushIssue(
          sheetName,
          r,
          name,
          'unit_mismatch',
          `${unit} vs ${master.unit}`,
          `Satuan transaksi (${unit}) berbeda dengan master (${master.unit})`,
        );
      }

      if (qtyCell.value > 0) {
        transactions.push({
          itemCode: code || name,
          itemName: name,
          txType,
          quantity: roundQty(qtyCell.value),
          unit: unit || master?.unit || 'pcs',
          category,
          recordedDate: lastDate,
          recordedBy: lastActor,
        });
      }
    }
  };

  parseWhSheet('Data Masuk', 'in');
  parseWhSheet('Data Keluar', 'out');

  return { fileName, items, transactions, issues };
}

export async function exportShoppingListToExcelBuffer(params: {
  items: ShoppingListItem[];
  exportedAtDate: string;
}): Promise<Uint8Array> {
  const { items, exportedAtDate } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mars Hub';
  const ws = wb.addWorksheet('Daftar Belanja Mars Coffee');

  ws.mergeCells('A1:H1');
  ws.getCell('A1').value = `Daftar Belanja Gudang Mars Coffee (${exportedAtDate})`;
  ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B1A1F' } };
  ws.getCell('A1').font = { name: 'Plus Jakarta Sans', size: 13, bold: true, color: { argb: 'FFF3E9E4' } };
  ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };
  ws.getRow(1).height = 28;

  const headers = ['No', 'Kode', 'Nama Barang', 'Kategori', 'Jumlah Beli', 'Satuan', 'Status', 'Catatan'];
  headers.forEach((h, idx) => {
    const cell = ws.getCell(3, idx + 1);
    cell.value = h;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB4492D' } };
    cell.font = { name: 'Plus Jakarta Sans', size: 10, bold: true, color: { argb: 'FFF3E9E4' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  items.forEach((item, idx) => {
    const r = 4 + idx;
    const vals = [
      idx + 1,
      item.itemCode,
      item.itemName,
      item.category,
      item.orderedQty,
      item.unit,
      item.status === 'perlu_dibeli'
        ? 'Perlu Dibeli'
        : item.status === 'dipesan'
          ? 'Dipesan'
          : 'Diterima',
      item.notes ?? '',
    ];
    vals.forEach((v, cIdx) => {
      const cell = ws.getCell(r, cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Plus Jakarta Sans', size: 10, color: { argb: 'FF2B1A1F' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2D4CC' } },
        bottom: { style: 'thin', color: { argb: 'FFE2D4CC' } },
        left: { style: 'thin', color: { argb: 'FFE2D4CC' } },
        right: { style: 'thin', color: { argb: 'FFE2D4CC' } },
      };
    });
  });

  ws.columns = [
    { width: 6 },
    { width: 12 },
    { width: 38 },
    { width: 14 },
    { width: 14 },
    { width: 12 },
    { width: 16 },
    { width: 34 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

export async function exportStockOpnamePeriodToExcelBuffer(params: {
  division: Division;
  period: InventoryPeriod;
  summaryRows: StockSummaryRow[];
  transactions: InventoryTransaction[];
  itemsById: Record<string, InventoryItem>;
}): Promise<Uint8Array> {
  const { division, period, summaryRows, transactions, itemsById } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mars Hub';

  const wsSum = wb.addWorksheet(`Ringkasan ${division === 'bar' ? 'Bar' : 'Kitchen'}`);
  wsSum.mergeCells('A1:K1');
  wsSum.getCell('A1').value = `Stok Opname ${division === 'bar' ? 'Bar' : 'Kitchen'} — ${period.name}`;
  wsSum.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B1A1F' } };
  wsSum.getCell('A1').font = { name: 'Plus Jakarta Sans', size: 13, bold: true, color: { argb: 'FFF3E9E4' } };

  const headers = [
    'Level',
    'Nama Barang',
    'Kategori',
    'Satuan',
    'Sisa Awal',
    'Masuk',
    'Keluar',
    'Waste',
    'Koreksi',
    'Sisa Sistem',
    'Hitung Fisik',
    'Selisih',
    'Batas Min',
  ];
  headers.forEach((h, i) => {
    const c = wsSum.getCell(3, i + 1);
    c.value = h;
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB4492D' } };
    c.font = { name: 'Plus Jakarta Sans', size: 10, bold: true, color: { argb: 'FFF3E9E4' } };
  });

  summaryRows.forEach((row, idx) => {
    const r = 4 + idx;
    const vals = [
      row.item.stockLevel?.toUpperCase() ?? '-',
      row.item.name,
      row.item.category,
      row.item.unit,
      row.openingBalance,
      row.inQty,
      row.outQty,
      row.wasteQty,
      row.correctionQty,
      row.systemStock,
      row.latestPhysicalQty ?? '-',
      row.varianceQty ?? '-',
      row.item.minStock,
    ];
    vals.forEach((v, cIdx) => {
      wsSum.getCell(r, cIdx + 1).value = v;
    });
  });

  const wsHist = wb.addWorksheet('Riwayat Transaksi');
  ['Tanggal', 'Jam', 'Petugas', 'Barang', 'Jenis', 'Jumlah', 'Keterangan', 'Status'].forEach(
    (h, idx) => {
      wsHist.getCell(1, idx + 1).value = h;
    },
  );
  transactions
    .filter((t) => t.periodId === period.id)
    .forEach((tx, idx) => {
      const r = 2 + idx;
      const item = itemsById[tx.itemId];
      [
        tx.recordedDate,
        tx.recordedTime,
        tx.recordedBy,
        item?.name ?? tx.itemId,
        tx.txType,
        tx.quantity,
        tx.reason ?? '',
        tx.approvalStatus,
      ].forEach((v, cIdx) => {
        wsHist.getCell(r, cIdx + 1).value = v;
      });
    });

  const buffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
