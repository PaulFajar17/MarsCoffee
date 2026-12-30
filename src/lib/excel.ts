import ExcelJS from 'exceljs';
import {
  Division,
  ImportCellIssue,
  LeaveRequest,
  ParsedImportPreview,
  ShiftCodeDef,
  StaffMember,
  WeeklySchedule,
} from '@/types/shift';
import { assignmentKey, normalizeShiftCode } from './shift-helpers';
import { addDays, formatDateFullId, formatDayShortEn, getJakartaNowParts, getWeekDates } from './timezone';

function argbFromHex(hex: string): string {
  const clean = hex.replace('#', '').toUpperCase();
  return `FF${clean.length === 6 ? clean : '7BA7A0'}`;
}

function getContrastFontArgb(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? 'FF2B1A1F' : 'FFFFFFFF';
}

export async function exportScheduleToExcelBuffer(params: {
  schedules: Array<{ division: Division; schedule: WeeklySchedule }>;
  staffList: StaffMember[];
  shiftCodes: Record<string, ShiftCodeDef>;
  leaveRequests: LeaveRequest[];
}): Promise<Uint8Array> {
  const { schedules, staffList, shiftCodes, leaveRequests } = params;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Mars Shift';
  workbook.created = new Date();

  for (const { division, schedule } of schedules) {
    const sheetTitle = division === 'bar' ? 'Shift Scedule Baristaa' : 'Shift Schedule Kitchen';
    const ws = workbook.addWorksheet(sheetTitle, {
      views: [{ state: 'frozen', xSplit: 3, ySplit: 6 }],
    });

    const weekDates = getWeekDates(schedule.weekStart);
    const activeStaff = staffList
      .filter((s) => s.division === division && s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    // Row 1 & 2: Header ala Shift Scedule Bulanan.xlsx
    ws.mergeCells('A1:J1');
    ws.getCell('A1').value = 'Mars Coffee Shift Schedule';
    ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B1A1F' } };
    ws.getCell('A1').font = { name: 'Plus Jakarta Sans', size: 13, bold: true, color: { argb: 'FFF3E9E4' } };
    ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(1).height = 24;

    ws.mergeCells('A2:J2');
    ws.getCell('A2').value = `Periode ${formatDateFullId(weekDates[0])} - ${formatDateFullId(weekDates[6])}`;
    ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2B1A1F' } };
    ws.getCell('A2').font = { name: 'Plus Jakarta Sans', size: 10, bold: true, color: { argb: 'FFE89B6C' } };
    ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'center' };
    ws.getRow(2).height = 20;

    // Row 4-6: Table header
    ws.mergeCells('A4:A6');
    ws.mergeCells('B4:B6');
    ws.mergeCells('C4:C6');
    ws.mergeCells('D4:J4');
    ws.mergeCells('L5:O5');

    ws.getCell('A4').value = 'NO';
    ws.getCell('B4').value = 'NAME';
    ws.getCell('C4').value = 'POSITION';
    ws.getCell('D4').value = 'DAYS/DATE';
    ws.getCell('L5').value = 'LIBUR STAFF';

    for (const addr of ['A4', 'B4', 'C4', 'D4', 'L5']) {
      const cell = ws.getCell(addr);
      cell.font = { name: 'Plus Jakarta Sans', size: 10, bold: true, color: { argb: 'FF2B1A1F' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E9E4' } };
    }

    weekDates.forEach((dateStr, idx) => {
      const col = 4 + idx;
      const dayCell = ws.getCell(5, col);
      dayCell.value = formatDayShortEn(dateStr);
      dayCell.font = { name: 'Plus Jakarta Sans', size: 9, bold: true, color: { argb: 'FF2B1A1F' } };
      dayCell.alignment = { horizontal: 'center', vertical: 'middle' };

      const numCell = ws.getCell(6, col);
      numCell.value = Number(dateStr.slice(8, 10));
      numCell.font = { name: 'Plus Jakarta Sans', size: 9, bold: true, color: { argb: 'FF2B1A1F' } };
      numCell.alignment = { horizontal: 'center', vertical: 'middle' };
    });

    // Staff rows starting at Row 7
    activeStaff.forEach((staf, idx) => {
      const rowNum = 7 + idx;
      ws.getCell(rowNum, 1).value = idx + 1;
      ws.getCell(rowNum, 2).value = staf.fullName;
      ws.getCell(rowNum, 3).value = staf.position;

      ws.getCell(rowNum, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      ws.getCell(rowNum, 2).alignment = { horizontal: 'left', vertical: 'middle' };
      ws.getCell(rowNum, 3).alignment = { horizontal: 'left', vertical: 'middle' };

      weekDates.forEach((dateStr, dIdx) => {
        const assign = schedule.assignments[assignmentKey(staf.id, dateStr)];
        const cell = ws.getCell(rowNum, 4 + dIdx);
        const code = assign?.shiftCode ?? '';
        cell.value = code;
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        const def = code ? shiftCodes[code] : undefined;
        if (def) {
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: argbFromHex(def.colorHex) },
          };
          cell.font = {
            name: 'Plus Jakarta Sans',
            size: 10,
            bold: true,
            color: { argb: getContrastFontArgb(def.colorHex) },
          };
        }
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFD6CCC6' } },
          bottom: { style: 'thin', color: { argb: 'FFD6CCC6' } },
          left: { style: 'thin', color: { argb: 'FFD6CCC6' } },
          right: { style: 'thin', color: { argb: 'FFD6CCC6' } },
        };
      });

      // LIBUR STAFF columns (L..O)
      const staffLeaves = leaveRequests
        .filter(
          (l) =>
            l.staffId === staf.id &&
            l.status === 'disetujui' &&
            l.leaveDate >= addDays(schedule.weekStart, -7) &&
            l.leaveDate <= addDays(schedule.weekStart, 6),
        )
        .map((l) => l.leaveDate);

      const offDates = weekDates.filter(
        (d) => schedule.assignments[assignmentKey(staf.id, d)]?.shiftCode === 'O',
      );
      const liburList = Array.from(new Set([...staffLeaves, ...offDates])).slice(0, 4);
      liburList.forEach((dStr, lIdx) => {
        const lCell = ws.getCell(rowNum, 12 + lIdx);
        const [y, m, d] = dStr.split('-').map(Number);
        lCell.value = `${m}/${d}/${y}`;
        lCell.alignment = { horizontal: 'center', vertical: 'middle' };
      });
    });

    // Keterangan legend below staff rows
    const legendStart = 7 + activeStaff.length + 2;
    ws.mergeCells(legendStart, 1, legendStart, 2);
    ws.getCell(legendStart, 1).value = 'Keterangan:';
    ws.getCell(legendStart, 1).font = { bold: true, size: 10 };

    const defs = Object.values(shiftCodes).sort((a, b) => a.sortOrder - b.sortOrder);
    defs.forEach((def, idx) => {
      const r = legendStart + 1 + idx;
      const codeCell = ws.getCell(r, 1);
      const descCell = ws.getCell(r, 2);
      codeCell.value = def.code;
      codeCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argbFromHex(def.colorHex) } };
      codeCell.font = { bold: true, color: { argb: getContrastFontArgb(def.colorHex) } };
      codeCell.alignment = { horizontal: 'center' };

      const sessionText = def.isOff
        ? 'Libur'
        : def.sessions.map((s) => `${s.start}-${s.end}`).join(' & ');
      descCell.value = `${def.displayLabel} (${sessionText})`;
    });

    ws.columns = [
      { width: 6 },
      { width: 24 },
      { width: 15 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 10 },
      { width: 4 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
      { width: 13 },
    ];
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

function matchStaffByName(rawName: string, staffList: StaffMember[]): StaffMember | null {
  const cleaned = rawName.trim().toLowerCase();
  if (!cleaned) return null;
  for (const s of staffList) {
    if (s.fullName.toLowerCase() === cleaned || s.shortName.toLowerCase() === cleaned) {
      return s;
    }
    if (s.aliases.some((a) => a.toLowerCase() === cleaned)) {
      return s;
    }
  }
  // Partial first-name match only if unambiguous
  const firstToken = cleaned.split(/\s+/)[0];
  const partials = staffList.filter(
    (s) =>
      s.shortName.toLowerCase() === firstToken ||
      s.fullName.toLowerCase().startsWith(firstToken + ' '),
  );
  if (partials.length === 1) return partials[0];
  return null;
}

function cellText(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  if (val instanceof Date) {
    return `${val.getUTCMonth() + 1}/${val.getUTCDate()}/${val.getUTCFullYear()}`;
  }
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) return String(val.result).trim();
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((t) => t.text).join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') return val.text.trim();
  }
  return String(val).trim();
}

export async function parseScheduleExcelForPreview(params: {
  arrayBuffer: ArrayBuffer;
  fileName: string;
  targetDivision: Division;
  targetWeekStart: string;
  staffList: StaffMember[];
  shiftCodes: Record<string, ShiftCodeDef>;
}): Promise<ParsedImportPreview> {
  const { arrayBuffer, fileName, targetDivision, targetWeekStart, staffList, shiftCodes } = params;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  // Pilih sheet yang paling sesuai dengan divisi target
  const preferredSheet =
    workbook.worksheets.find((ws) => {
      const n = ws.name.toLowerCase();
      return targetDivision === 'bar' ? n.includes('bar') : n.includes('kitchen');
    }) ?? workbook.worksheets[0];

  const weekDates = getWeekDates(targetWeekStart);
  const { dateStr: todayWib } = getJakartaNowParts();
  const divisionStaff = staffList.filter((s) => s.division === targetDivision);

  const issues: ImportCellIssue[] = [];
  const unknownCodesSet = new Set<string>();
  const rows: ParsedImportPreview['rows'] = [];

  // Cari baris header "NO" / "NAME"
  let headerRowIdx = 4;
  for (let r = 1; r <= Math.min(12, preferredSheet.rowCount); r++) {
    const c1 = cellText(preferredSheet.getCell(r, 1).value).toLowerCase();
    const c2 = cellText(preferredSheet.getCell(r, 2).value).toLowerCase();
    if (c1 === 'no' && c2 === 'name') {
      headerRowIdx = r;
      break;
    }
  }

  const dataStartRow = headerRowIdx + 3; // biasanya row 7 setelah NO/Day/Date
  for (let r = dataStartRow; r <= preferredSheet.rowCount; r++) {
    const noVal = cellText(preferredSheet.getCell(r, 1).value);
    const nameVal = cellText(preferredSheet.getCell(r, 2).value);
    const posVal = cellText(preferredSheet.getCell(r, 3).value);

    if (nameVal.toLowerCase().startsWith('keterangan')) break;
    if (!nameVal && !noVal) continue;
    if (!nameVal) continue;

    // Jika baris adalah angka NO 1..20 tanpa nama, skip
    const matchedStaff = matchStaffByName(nameVal, divisionStaff);
    if (!matchedStaff) {
      issues.push({
        rowIndex: r,
        staffNameRaw: nameVal,
        rawValue: nameVal,
        type: 'unknown_staff',
        message: `Nama "${nameVal}" (${posVal || '-'}) tidak cocok dengan daftar staf aktif ${targetDivision.toUpperCase()}.`,
      });
    }

    const cells: ParsedImportPreview['rows'][number]['cells'] = {};
    for (let d = 0; d < 7; d++) {
      const workDate = weekDates[d];
      const rawCode = cellText(preferredSheet.getCell(r, 4 + d).value);
      if (!rawCode) {
        cells[workDate] = { rawCode: '', resolvedCode: null, status: 'empty' };
        issues.push({
          rowIndex: r,
          staffNameRaw: nameVal,
          workDate,
          rawValue: '',
          type: 'empty_cell',
          message: `Sel kosong untuk ${nameVal} pada ${workDate}.`,
        });
        continue;
      }

      const resolved = normalizeShiftCode(rawCode, shiftCodes);
      if (!resolved) {
        unknownCodesSet.add(rawCode);
        cells[workDate] = { rawCode, resolvedCode: null, status: 'unknown_code' };
        issues.push({
          rowIndex: r,
          staffNameRaw: nameVal,
          workDate,
          rawValue: rawCode,
          type: 'unknown_code',
          message: `Kode "${rawCode}" tidak ada di daftar kode shift (${nameVal}, ${workDate}).`,
        });
      } else {
        cells[workDate] = { rawCode, resolvedCode: resolved, status: 'ok' };
      }
    }

    // Baca kolom LIBUR STAFF (L..Q / col 12..17)
    const leaveDatesRaw: string[] = [];
    for (let c = 12; c <= 17; c++) {
      const lv = cellText(preferredSheet.getCell(r, c).value);
      if (lv) {
        leaveDatesRaw.push(lv);
        // Cek apakah tanggal valid M/D/YYYY di masa depan jauh
        const m = lv.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) {
          const iso = `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
          if (iso > addDays(todayWib, 60)) {
            issues.push({
              rowIndex: r,
              staffNameRaw: nameVal,
              workDate: iso,
              rawValue: lv,
              type: 'future_date',
              message: `Tanggal libur "${lv}" berada lebih dari 60 hari ke depan.`,
            });
          }
        }
      }
    }

    rows.push({
      rowIndex: r,
      rawName: nameVal,
      rawPosition: posVal,
      matchedStaffId: matchedStaff?.id ?? null,
      cells,
      leaveDatesRaw,
    });
  }

  return {
    division: targetDivision,
    fileName,
    sheetName: preferredSheet.name,
    weekStart: targetWeekStart,
    dates: weekDates,
    rows,
    unknownCodes: Array.from(unknownCodesSet),
    issues,
  };
}
