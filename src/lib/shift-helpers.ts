import {
  Division,
  DivisionRules,
  LeaveRequest,
  ScheduleIssue,
  ShiftAssignment,
  ShiftCodeDef,
  ShiftCodeId,
  StaffHoursSummary,
  StaffMember,
} from '@/types/shift';
import { addDays, formatDayFullId, getIsoWeekday, getWeekDates, parseTimeToMinutes } from './timezone';

export function assignmentKey(staffId: string, workDate: string): string {
  return `${staffId}::${workDate}`;
}

export function computeSessionsHours(sessions: Array<{ start: string; end: string }>): number {
  let totalMinutes = 0;
  for (const s of sessions) {
    if (!s.start || !s.end) continue;
    const startMin = parseTimeToMinutes(s.start);
    let endMin = parseTimeToMinutes(s.end);
    if (endMin <= startMin) {
      endMin += 24 * 60; // lewat tengah malam
    }
    totalMinutes += endMin - startMin;
  }
  return Math.round((totalMinutes / 60) * 100) / 100;
}

export function normalizeShiftCode(
  raw: string,
  shiftCodes: Record<string, ShiftCodeDef>,
): ShiftCodeId | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (shiftCodes[cleaned]) return shiftCodes[cleaned].code;

  const lower = cleaned.toLowerCase().replace(/\s+/g, '');
  for (const def of Object.values(shiftCodes)) {
    if (def.code.toLowerCase().replace(/\s+/g, '') === lower) {
      return def.code;
    }
    for (const alias of def.aliases) {
      if (alias.toLowerCase().replace(/\s+/g, '') === lower) {
        return def.code;
      }
    }
  }
  return null;
}

export function isShiftOpening(def: ShiftCodeDef | undefined): boolean {
  if (!def || def.isOff) return false;
  return def.sessions.some((s) => parseTimeToMinutes(s.start) <= 9 * 60);
}

export function isShiftClosing(def: ShiftCodeDef | undefined): boolean {
  if (!def || def.isOff) return false;
  if (def.isClosing) return true;
  return def.sessions.some((s) => {
    let end = parseTimeToMinutes(s.end);
    const start = parseTimeToMinutes(s.start);
    if (end <= start) end += 24 * 60;
    return end >= 21 * 60;
  });
}

export function isClopening(
  prevDef: ShiftCodeDef | undefined,
  nextDef: ShiftCodeDef | undefined,
): boolean {
  if (!prevDef || !nextDef || prevDef.isOff || nextDef.isOff) return false;
  // Tutup (selesai >= 21:00) lalu pagi (mulai <= 09:00) keesokan harinya
  const prevEndsLate = prevDef.sessions.some((s) => {
    let end = parseTimeToMinutes(s.end);
    const start = parseTimeToMinutes(s.start);
    if (end <= start) end += 24 * 60;
    return end >= 21 * 60;
  });
  const nextStartsEarly = nextDef.sessions.some((s) => parseTimeToMinutes(s.start) <= 9 * 60);
  return prevEndsLate && nextStartsEarly;
}

export function isStaffWorkingAtMinute(
  def: ShiftCodeDef | undefined,
  minuteOfDay: number,
): boolean {
  if (!def || def.isOff) return false;
  return def.sessions.some((s) => {
    const start = parseTimeToMinutes(s.start);
    let end = parseTimeToMinutes(s.end);
    if (end <= start) end += 24 * 60;
    return minuteOfDay >= start && minuteOfDay < end;
  });
}

export function summarizeStaffHours(
  staffList: StaffMember[],
  weekDates: string[],
  assignments: Record<string, ShiftAssignment>,
  shiftCodes: Record<string, ShiftCodeDef>,
): StaffHoursSummary[] {
  return staffList.map((staf) => {
    let totalHours = 0;
    let workDays = 0;
    let offDays = 0;
    let splitCount = 0;
    let closingCount = 0;

    for (const date of weekDates) {
      const a = assignments[assignmentKey(staf.id, date)];
      if (!a) continue;
      const def = shiftCodes[a.shiftCode];
      if (!def || def.isOff) {
        offDays += 1;
        continue;
      }
      workDays += 1;
      totalHours += def.totalHours;
      if (def.isSplit) splitCount += 1;
      if (isShiftClosing(def)) closingCount += 1;
    }

    return {
      staffId: staf.id,
      totalHours: Math.round(totalHours * 100) / 100,
      workDays,
      offDays,
      splitCount,
      closingCount,
    };
  });
}

export function validateWeeklySchedule(params: {
  division: Division;
  weekStart: string;
  staffList: StaffMember[];
  assignments: Record<string, ShiftAssignment>;
  shiftCodes: Record<string, ShiftCodeDef>;
  rules: DivisionRules;
  lastSundayAssignments?: Record<string, ShiftCodeId>;
  approvedLeaves?: LeaveRequest[];
}): {
  issues: ScheduleIssue[];
  staffHours: StaffHoursSummary[];
  hourSpread: number;
} {
  const {
    division,
    weekStart,
    staffList,
    assignments,
    shiftCodes,
    rules,
    lastSundayAssignments = {},
    approvedLeaves = [],
  } = params;

  const activeStaff = staffList.filter((s) => s.division === division && s.isActive);
  const weekDates = getWeekDates(weekStart);
  const issues: ScheduleIssue[] = [];
  const staffHours = summarizeStaffHours(activeStaff, weekDates, assignments, shiftCodes);

  // 1. Cek harian per divisi
  for (let i = 0; i < weekDates.length; i++) {
    const date = weekDates[i];
    const dayName = formatDayFullId(date);
    const isoDay = getIsoWeekday(date); // 1=Mon..7=Sun
    const isWeekend = isoDay === 6 || isoDay === 7;

    let openCount = 0;
    let closeCount = 0;
    let morningCount = 0;
    let eveningCount = 0;
    let leaderWorking = 0;

    for (const s of activeStaff) {
      const a = assignments[assignmentKey(s.id, date)];
      if (!a) continue;
      const def = shiftCodes[a.shiftCode];
      if (!def || def.isOff) continue;

      if (s.isLeader) leaderWorking += 1;
      if (isShiftOpening(def)) openCount += 1;
      if (isShiftClosing(def)) closeCount += 1;
      if (def.countsAsMorning) morningCount += 1;
      if (def.countsAsEvening) eveningCount += 1;

      // Cek clopening terhadap hari sebelumnya
      const prevDate = addDays(date, -1);
      const prevCode =
        i === 0 ? lastSundayAssignments[s.id] : assignments[assignmentKey(s.id, prevDate)]?.shiftCode;
      const prevDef = prevCode ? shiftCodes[prevCode] : undefined;
      if (isClopening(prevDef, def)) {
        issues.push({
          id: `clopening-${s.id}-${date}`,
          severity: 'warning',
          workDate: date,
          staffId: s.id,
          code: 'clopening',
          message: `${s.shortName} dijadwalkan tutup (${prevCode}) lalu pagi (${a.shiftCode}) pada ${dayName}.`,
          solutions: [
            `Tukar shift ${s.shortName} pada ${dayName} ke Mid11/Mid13/A`,
            'Jalankan ulang "Lengkapi otomatis" untuk penyesuaian',
          ],
        });
      }
    }

    if (division === 'bar') {
      if (isWeekend) {
        if (morningCount < 2 || eveningCount < 2) {
          issues.push({
            id: `bar-wknd-${date}`,
            severity: 'error',
            workDate: date,
            code: 'bar_weekend_shortage',
            message: `${dayName} Bar butuh min. 2 pagi & 2 sore (saat ini ${morningCount} pagi, ${eveningCount} sore).`,
            solutions: [
              'Ubah libur akhir pekan ke Senin–Kamis',
              'Gunakan 1 shift Split agar masuk pagi dan sore sekaligus',
            ],
          });
        }
      } else {
        if (openCount < 1) {
          issues.push({
            id: `bar-open-${date}`,
            severity: 'error',
            workDate: date,
            code: 'bar_open_shortage',
            message: `${dayName} Bar belum ada staf buka (EM/M/M9/Split).`,
            solutions: ['Isi minimal 1 staf ke EM, M, atau Split'],
          });
        }
        if (closeCount < 1) {
          issues.push({
            id: `bar-close-${date}`,
            severity: 'error',
            workDate: date,
            code: 'bar_close_shortage',
            message: `${dayName} Bar belum ada staf tutup (A/EV/Split).`,
            solutions: ['Isi minimal 1 staf ke A, EV, atau Split'],
          });
        }
      }
    } else {
      // Kitchen rules
      if (morningCount < 2) {
        issues.push({
          id: `kit-morn-${date}`,
          severity: 'error',
          workDate: date,
          code: 'kitchen_morning_shortage',
          message: `${dayName} Kitchen butuh min. 2 pagi (saat ini ${morningCount}).`,
          solutions: [
            'Ubah salah satu Mid11/Mid13 menjadi M/EM/M9',
            'Gunakan Split untuk menghitung pagi sekaligus sore',
          ],
        });
      }
      if (eveningCount < 2) {
        issues.push({
          id: `kit-eve-${date}`,
          severity: 'error',
          workDate: date,
          code: 'kitchen_evening_shortage',
          message: `${dayName} Kitchen butuh min. 2 sore (saat ini ${eveningCount}).`,
          solutions: [
            'Ubah salah satu Mid11/Mid13 menjadi A/EV',
            'Gunakan Split untuk menghitung pagi sekaligus sore',
          ],
        });
      }
      if (leaderWorking < 1) {
        issues.push({
          id: `kit-leader-${date}`,
          severity: 'error',
          workDate: date,
          code: 'kitchen_no_leader',
          message: `${dayName} Kitchen belum ada Head Chef atau Capt yang masuk.`,
          solutions: ['Pindahkan jadwal libur Adit atau Steaven ke hari lain'],
        });
      }
    }
  }

  // 2. Cek 6 kerja + 1 libur & selisih jam <= maxWeeklyHourDiff
  for (const sh of staffHours) {
    const staf = activeStaff.find((s) => s.id === sh.staffId);
    if (!staf) continue;
    const assignedTotal = sh.workDays + sh.offDays;
    if (assignedTotal === 7 && sh.offDays !== 1) {
      issues.push({
        id: `off-${staf.id}`,
        severity: 'warning',
        staffId: staf.id,
        code: 'off_count_mismatch',
        message: `${staf.shortName} memiliki ${sh.offDays} hari libur (aturan: 6 hari kerja & 1 libur).`,
        solutions: [`Sesuaikan jumlah hari libur ${staf.shortName} menjadi 1 hari`],
      });
    }
  }

  // Cek konflik dengan approved leaves
  for (const lv of approvedLeaves) {
    if (lv.division !== division || lv.status !== 'disetujui') continue;
    if (!weekDates.includes(lv.leaveDate)) continue;
    const a = assignments[assignmentKey(lv.staffId, lv.leaveDate)];
    if (a && a.shiftCode !== 'O') {
      const staf = activeStaff.find((s) => s.id === lv.staffId);
      issues.push({
        id: `leave-conflict-${lv.id}`,
        severity: 'error',
        workDate: lv.leaveDate,
        staffId: lv.staffId,
        code: 'leave_conflict',
        message: `${staf?.shortName ?? 'Staf'} memiliki libur disetujui pada ${formatDayFullId(lv.leaveDate)} namun terjadwal ${a.shiftCode}.`,
        solutions: [`Ubah sel ke O (Libur) sesuai persetujuan`],
      });
    }
  }

  const assignedHours = staffHours.filter((h) => h.workDays + h.offDays > 0).map((h) => h.totalHours);
  const hourSpread =
    assignedHours.length > 1
      ? Math.round((Math.max(...assignedHours) - Math.min(...assignedHours)) * 100) / 100
      : 0;

  if (hourSpread > rules.maxWeeklyHourDiff && assignedHours.length === activeStaff.length) {
    issues.push({
      id: 'hour-gap',
      severity: 'warning',
      code: 'hour_gap',
      message: `Selisih total jam mingguan ${hourSpread} jam (melebihi batas ${rules.maxWeeklyHourDiff} jam).`,
      solutions: [
        'Tukar shift Split (10 jam) atau M9/Split9 ke staf dengan jam lebih sedikit',
        'Gunakan opsi rekomendasi "Paling Adil"',
      ],
    });
  }

  return { issues, staffHours, hourSpread };
}
