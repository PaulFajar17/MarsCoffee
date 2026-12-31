import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  INITIAL_RULES,
  INITIAL_SHIFT_CODES,
  INITIAL_STAFF,
  buildInitialSchedules,
} from '../seed-data';
import { generateWeeklyRecommendations } from '../scheduler';
import { assignmentKey, normalizeShiftCode } from '../shift-helpers';
import { previewCellSwap } from '../swap';
import { exportScheduleToExcelBuffer, parseScheduleExcelForPreview } from '../excel';
import { addDays, getMondayOfWeek } from '../timezone';

describe('Mars Shift Rules & Scheduler', () => {
  const weekStart = '2027-01-04'; // Senin
  const lastWeekStart = addDays(weekStart, -7);
  const sampleSchedules = buildInitialSchedules();

  it('normalizes shift code aliases from Excel', () => {
    expect(normalizeShiftCode('MID 11', INITIAL_SHIFT_CODES)).toBe('Mid11');
    expect(normalizeShiftCode('Split 9', INITIAL_SHIFT_CODES)).toBe('Split9');
    expect(normalizeShiftCode('SPLIT', INITIAL_SHIFT_CODES)).toBe('Split');
    expect(normalizeShiftCode('M 9', INITIAL_SHIFT_CODES)).toBe('M9');
    expect(normalizeShiftCode('IN', INITIAL_SHIFT_CODES)).toBeNull();
  });

  it('generates 3 valid recommendations for Bar with fairness, locks, and weekend coverage', () => {
    const barHistory = sampleSchedules
      .filter((s) => s.division === 'bar')
      .flatMap((s) => Object.values(s.assignments));

    const recs = generateWeeklyRecommendations({
      division: 'bar',
      weekStart,
      staffList: INITIAL_STAFF,
      shiftCodes: INITIAL_SHIFT_CODES,
      existingAssignments: {
        [assignmentKey('bar-andika', weekStart)]: {
          staffId: 'bar-andika',
          workDate: weekStart,
          shiftCode: 'M',
          lockSource: 'manual',
        },
      },
      approvedLeaves: [
        {
          id: 'lv-test',
          staffId: 'bar-trixa',
          division: 'bar',
          leaveDate: addDays(weekStart, 2),
          reason: 'Izin',
          status: 'disetujui',
          hasConflict: false,
          submittedAt: '2026-12-30T10:00:00+07:00',
        },
      ],
      history4Weeks: barHistory,
      lastWeekAssignments:
        sampleSchedules.find((s) => s.division === 'bar' && s.weekStart === getMondayOfWeek('2026-12-31'))
          ?.assignments ?? {},
      lastWeekStart: getMondayOfWeek('2026-12-31'),
      rules: INITIAL_RULES.bar,
    });

    expect(recs).toHaveLength(3);
    for (const r of recs) {
      expect(r.issues.filter((i) => i.severity === 'error')).toEqual([]);
      expect(r.isValid).toBe(true);
      expect(r.hourSpread).toBeLessThanOrEqual(2);
      expect(r.assignments[assignmentKey('bar-andika', weekStart)].shiftCode).toBe('M');
      expect(r.assignments[assignmentKey('bar-trixa', addDays(weekStart, 2))].shiftCode).toBe('O');
      for (const sh of r.staffHours) {
        expect(sh.offDays).toBe(1);
        expect(sh.workDays).toBe(6);
      }
    }
  });

  it('generates fair Bar schedules with >= 2 people per shift every day when new Bar staff is added (5 staff)', () => {
    const fiveBarStaff = [
      ...INITIAL_STAFF,
      {
        id: 'bar-baru',
        fullName: 'Raka Pratama',
        shortName: 'Raka',
        division: 'bar' as const,
        position: 'Barista',
        appRole: 'staf' as const,
        isLeader: false,
        badgeColor: '#6A918A',
        sortOrder: 5,
        isActive: true,
        aliases: ['Raka'],
      },
    ];
    const barHistory = sampleSchedules
      .filter((s) => s.division === 'bar')
      .flatMap((s) => Object.values(s.assignments));

    const recs = generateWeeklyRecommendations({
      division: 'bar',
      weekStart,
      staffList: fiveBarStaff,
      shiftCodes: INITIAL_SHIFT_CODES,
      existingAssignments: {},
      approvedLeaves: [],
      history4Weeks: barHistory,
      lastWeekAssignments: {},
      lastWeekStart,
      rules: INITIAL_RULES.bar,
    });

    const fairest = recs[0];
    expect(fairest.isValid).toBe(true);
    expect(fairest.hourSpread).toBeLessThanOrEqual(2);

    // Pastikan setiap hari (Senin-Minggu) minimal 2 pagi dan 2 sore
    for (let d = 0; d < 7; d++) {
      const date = addDays(weekStart, d);
      const dayAssignments = fiveBarStaff
        .filter((s) => s.division === 'bar')
        .map((s) => fairest.assignments[assignmentKey(s.id, date)])
        .filter(Boolean);
      const morningCount = dayAssignments.filter(
        (a) => INITIAL_SHIFT_CODES[a.shiftCode]?.countsAsMorning,
      ).length;
      const eveningCount = dayAssignments.filter(
        (a) => INITIAL_SHIFT_CODES[a.shiftCode]?.countsAsEvening,
      ).length;
      expect(morningCount).toBeGreaterThanOrEqual(2);
      expect(eveningCount).toBeGreaterThanOrEqual(2);
    }
  });

  it('generates 3 valid recommendations for Kitchen with 2 pagi, 2 sore, and leader coverage', () => {
    const kitHistory = sampleSchedules
      .filter((s) => s.division === 'kitchen')
      .flatMap((s) => Object.values(s.assignments));

    const recs = generateWeeklyRecommendations({
      division: 'kitchen',
      weekStart,
      staffList: INITIAL_STAFF,
      shiftCodes: INITIAL_SHIFT_CODES,
      existingAssignments: {},
      approvedLeaves: [
        {
          id: 'lv-k1',
          staffId: 'kit-adit',
          division: 'kitchen',
          leaveDate: weekStart,
          reason: 'Libur mingguan',
          status: 'disetujui',
          hasConflict: false,
          submittedAt: '2026-12-30T10:00:00+07:00',
        },
      ],
      history4Weeks: kitHistory,
      lastWeekAssignments: sampleSchedules.find((s) => s.division === 'kitchen')?.assignments ?? {},
      lastWeekStart: getMondayOfWeek('2026-12-31'),
      rules: INITIAL_RULES.kitchen,
    });

    expect(recs).toHaveLength(3);
    for (const r of recs) {
      expect(r.isValid).toBe(true);
      expect(r.hourSpread).toBeLessThanOrEqual(2);
      expect(r.assignments[assignmentKey('kit-adit', weekStart)].shiftCode).toBe('O');
      expect(r.assignments[assignmentKey('kit-steaven', weekStart)].shiftCode).not.toBe('O');
    }
  });

  it('reports concrete issues and solutions when 3 Bar staff have approved leaves on Sunday', () => {
    const sunday = addDays(weekStart, 6);
    const recs = generateWeeklyRecommendations({
      division: 'bar',
      weekStart,
      staffList: INITIAL_STAFF,
      shiftCodes: INITIAL_SHIFT_CODES,
      existingAssignments: {},
      approvedLeaves: [
        {
          id: 'lv-c1',
          staffId: 'bar-trixa',
          division: 'bar',
          leaveDate: sunday,
          reason: 'Acara',
          status: 'disetujui',
          hasConflict: true,
          submittedAt: '2026-12-30T10:00:00+07:00',
        },
        {
          id: 'lv-c2',
          staffId: 'bar-arinda',
          division: 'bar',
          leaveDate: sunday,
          reason: 'Acara',
          status: 'disetujui',
          hasConflict: true,
          submittedAt: '2026-12-30T10:00:00+07:00',
        },
        {
          id: 'lv-c3',
          staffId: 'bar-anggi',
          division: 'bar',
          leaveDate: sunday,
          reason: 'Acara',
          status: 'disetujui',
          hasConflict: true,
          submittedAt: '2026-12-30T10:00:00+07:00',
        },
      ],
      history4Weeks: [],
      lastWeekAssignments: {},
      lastWeekStart,
      rules: INITIAL_RULES.bar,
    });

    expect(recs[0].isValid).toBe(false);
    expect(recs[0].issues.length).toBeGreaterThan(0);
    expect(recs[0].issues.some((i) => i.solutions.length > 0)).toBe(true);
  });

  it('blocks swap on approved_leave cell and computes delta on normal cells', () => {
    const barWeek = sampleSchedules.find((s) => s.division === 'bar')!;
    const dates = Object.values(barWeek.assignments).map((a) => a.workDate);
    const d0 = dates[0];

    const blocked = previewCellSwap({
      division: 'bar',
      weekStart: barWeek.weekStart,
      staffList: INITIAL_STAFF,
      assignments: {
        ...barWeek.assignments,
        [assignmentKey('bar-anggi', d0)]: {
          staffId: 'bar-anggi',
          workDate: d0,
          shiftCode: 'O',
          lockSource: 'approved_leave',
        },
      },
      shiftCodes: INITIAL_SHIFT_CODES,
      rules: INITIAL_RULES.bar,
      cellA: { staffId: 'bar-anggi', workDate: d0 },
      cellB: { staffId: 'bar-andika', workDate: d0 },
    });
    expect(blocked.isValid).toBe(false);
    expect(blocked.blockedReason).toBeTruthy();

    const okSwap = previewCellSwap({
      division: 'bar',
      weekStart: barWeek.weekStart,
      staffList: INITIAL_STAFF,
      assignments: barWeek.assignments,
      shiftCodes: INITIAL_SHIFT_CODES,
      rules: INITIAL_RULES.bar,
      cellA: { staffId: 'bar-andika', workDate: d0 },
      cellB: { staffId: 'bar-trixa', workDate: d0 },
    });
    expect(okSwap.isValid).toBe(true);
    expect(okSwap.hoursDelta.length).toBeGreaterThan(0);
  });

  it('exports Excel matching Mars format and flags unknown code IN from original Kitchen Excel', async () => {
    const barWeek = sampleSchedules.find((s) => s.division === 'bar')!;
    const kitWeek = sampleSchedules.find((s) => s.division === 'kitchen')!;
    const buf = await exportScheduleToExcelBuffer({
      schedules: [
        { division: 'bar', schedule: barWeek },
        { division: 'kitchen', schedule: kitWeek },
      ],
      staffList: INITIAL_STAFF,
      shiftCodes: INITIAL_SHIFT_CODES,
      leaveRequests: [],
    });
    expect(buf.byteLength).toBeGreaterThan(1000);

    const previewExported = await parseScheduleExcelForPreview({
      arrayBuffer: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer,
      fileName: 'export-test.xlsx',
      targetDivision: 'bar',
      targetWeekStart: barWeek.weekStart,
      staffList: INITIAL_STAFF,
      shiftCodes: INITIAL_SHIFT_CODES,
    });
    expect(previewExported.rows).toHaveLength(4);
    expect(previewExported.unknownCodes).toHaveLength(0);

    // Uji file asli Shift Scedule Bulanan.xlsx (sheet Kitchen memiliki kode "IN")
    const origPath = path.resolve(__dirname, '../../../../Shift Scedule Bulanan.xlsx');
    if (fs.existsSync(origPath)) {
      const fileBuf = fs.readFileSync(origPath);
      const ab = fileBuf.buffer.slice(fileBuf.byteOffset, fileBuf.byteOffset + fileBuf.byteLength);
      const kitchenPreview = await parseScheduleExcelForPreview({
        arrayBuffer: ab,
        fileName: 'Shift Scedule Bulanan.xlsx',
        targetDivision: 'kitchen',
        targetWeekStart: '2026-11-30',
        staffList: INITIAL_STAFF,
        shiftCodes: INITIAL_SHIFT_CODES,
      });
      expect(kitchenPreview.rows.length).toBe(7);
      expect(kitchenPreview.unknownCodes).toContain('IN');
    }
  });
});
