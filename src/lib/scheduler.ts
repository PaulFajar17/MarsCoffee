import {
  Division,
  DivisionRules,
  LeaveRequest,
  RecommendationCandidate,
  RecommendationMode,
  ShiftAssignment,
  ShiftCodeDef,
  ShiftCodeId,
  StaffMember,
} from '@/types/shift';
import {
  assignmentKey,
  isClopening,
  isShiftClosing,
  isShiftOpening,
  summarizeStaffHours,
  validateWeeklySchedule,
} from './shift-helpers';
import { formatDayFullId, getIsoWeekday, getWeekDates } from './timezone';

export interface History4WeeksStats {
  splitCountByStaff: Record<string, number>;
  closingCountByStaff: Record<string, number>;
  morningCountByStaff: Record<string, number>;
  lastSundayShiftByStaff: Record<string, ShiftCodeId>;
}

export function computeHistory4WeeksStats(
  staffList: StaffMember[],
  historyAssignments: ShiftAssignment[],
  lastWeekStart: string,
  shiftCodes: Record<string, ShiftCodeDef>,
): History4WeeksStats {
  const splitCountByStaff: Record<string, number> = {};
  const closingCountByStaff: Record<string, number> = {};
  const morningCountByStaff: Record<string, number> = {};
  const lastSundayShiftByStaff: Record<string, ShiftCodeId> = {};

  for (const s of staffList) {
    splitCountByStaff[s.id] = 0;
    closingCountByStaff[s.id] = 0;
    morningCountByStaff[s.id] = 0;
  }

  const lastWeekDates = getWeekDates(lastWeekStart);
  const lastSundayDate = lastWeekDates[6];

  for (const a of historyAssignments) {
    const def = shiftCodes[a.shiftCode];
    if (!def || def.isOff) continue;
    if (def.isSplit) {
      splitCountByStaff[a.staffId] = (splitCountByStaff[a.staffId] ?? 0) + 1;
    }
    if (isShiftClosing(def)) {
      closingCountByStaff[a.staffId] = (closingCountByStaff[a.staffId] ?? 0) + 1;
    }
    if (def.countsAsMorning) {
      morningCountByStaff[a.staffId] = (morningCountByStaff[a.staffId] ?? 0) + 1;
    }
    if (a.workDate === lastSundayDate) {
      lastSundayShiftByStaff[a.staffId] = a.shiftCode;
    }
  }

  return { splitCountByStaff, closingCountByStaff, morningCountByStaff, lastSundayShiftByStaff };
}

interface BeamState {
  assignments: Record<string, ShiftAssignment>;
  hoursByStaff: Record<string, number>;
  splitsByStaff: Record<string, number>;
  closingsByStaff: Record<string, number>;
  morningsByStaff: Record<string, number>;
  prevShiftByStaff: Record<string, ShiftCodeId | undefined>;
  clopenings: number;
  shortages: number;
  similarityMatches: number;
  score: number;
}

function getOffDayPlans(params: {
  division: Division;
  activeStaff: StaffMember[];
  weekDates: string[];
  lockedAssignments: Record<string, ShiftAssignment>;
}): Array<Record<string, number>> {
  const { division, activeStaff, weekDates, lockedAssignments } = params;

  // Hitung staff yang sudah punya 'O' terkunci, dan daftar kandidat hari libur per staff
  const fixedOffDayByStaff: Record<string, number | null> = {};
  const candidateDaysByStaff: Record<string, number[]> = {};

  for (const s of activeStaff) {
    let lockedOffIdx: number | null = null;
    const candidates: number[] = [];
    for (let d = 0; d < 7; d++) {
      const a = lockedAssignments[assignmentKey(s.id, weekDates[d])];
      if (a?.shiftCode === 'O') {
        lockedOffIdx = d;
      } else if (!a) {
        candidates.push(d);
      }
    }
    fixedOffDayByStaff[s.id] = lockedOffIdx;
    candidateDaysByStaff[s.id] = candidates;
  }

  const flexStaff = activeStaff.filter((s) => fixedOffDayByStaff[s.id] === null);
  const plans: Array<{ offMap: Record<string, number>; score: number }> = [];

  function backtrack(idx: number, current: Record<string, number>, dayOffCounts: number[]) {
    if (idx === flexStaff.length) {
      // Evaluasi kualitas pola libur
      let score = 0;

      // Kitchen: cek leader coverage setiap hari
      if (division === 'kitchen') {
        const leaders = activeStaff.filter((s) => s.isLeader);
        for (let d = 0; d < 7; d++) {
          const leadersWorking = leaders.filter((l) => {
            const offDay = fixedOffDayByStaff[l.id] ?? current[l.id];
            return offDay !== d;
          }).length;
          if (leaders.length > 0 && leadersWorking === 0) {
            score -= 5000;
          }
        }
      }

      for (let d = 0; d < 7; d++) {
        const isoDay = getIsoWeekday(weekDates[d]);
        const c = dayOffCounts[d];
        if (division === 'bar') {
          // Bar: sebar libur di hari kerja (Senin-Jumat), hindari Sabtu-Minggu & hindari >1 libur di hari sama
          if (isoDay >= 6 && c > 0) score -= 500 * c;
          else if (isoDay === 5 && c === 1) score -= activeStaff.length >= 5 ? 10 : 120;
          else if (isoDay === 5 && c > 1) score -= 450 * c;
          else if (isoDay <= 4 && c === 1) score += 35;
          if (c > 1) score -= 450 * (c - 1);
        } else {
          // Kitchen: ideal 1 orang libur per hari
          if (c === 1) score += 25;
          if (c > 1) score -= 200 * (c - 1);
        }
      }

      const fullMap: Record<string, number> = { ...current };
      for (const s of activeStaff) {
        if (fixedOffDayByStaff[s.id] !== null) {
          fullMap[s.id] = fixedOffDayByStaff[s.id]!;
        }
      }
      plans.push({ offMap: fullMap, score });
      return;
    }

    const staf = flexStaff[idx];
    const candidates = candidateDaysByStaff[staf.id];
    if (candidates.length === 0) {
      // Semua sel staf ini sudah terkunci kerja secara manual -> tidak ada slot libur tersisa
      backtrack(idx + 1, { ...current, [staf.id]: -1 }, dayOffCounts);
      return;
    }

    // Urutkan kandidat hari dari yang paling sedikit staf liburnya & sesuai aturan divisi
    const ordered = [...candidates].sort((dA, dB) => {
      const isoA = getIsoWeekday(weekDates[dA]);
      const isoB = getIsoWeekday(weekDates[dB]);
      if (division === 'bar') {
        const penA = (isoA >= 6 ? 10 : isoA === 5 ? 3 : 0) + dayOffCounts[dA] * 4;
        const penB = (isoB >= 6 ? 10 : isoB === 5 ? 3 : 0) + dayOffCounts[dB] * 4;
        return penA - penB;
      }
      return dayOffCounts[dA] - dayOffCounts[dB];
    });

    const limit = Math.min(ordered.length, 4);
    for (let i = 0; i < limit; i++) {
      const d = ordered[i];
      dayOffCounts[d] += 1;
      current[staf.id] = d;
      backtrack(idx + 1, current, dayOffCounts);
      dayOffCounts[d] -= 1;
      if (plans.length >= 60) break;
    }
  }

  const initialDayCounts = Array(7).fill(0);
  for (const s of activeStaff) {
    const fixed = fixedOffDayByStaff[s.id];
    if (fixed !== null && fixed >= 0) initialDayCounts[fixed] += 1;
  }

  backtrack(0, {}, initialDayCounts);
  plans.sort((a, b) => b.score - a.score);

  // Ambil maksimal 4 variasi pola libur terbaik yang berbeda
  const unique: Array<Record<string, number>> = [];
  const seen = new Set<string>();
  for (const p of plans) {
    const sig = activeStaff.map((s) => `${s.id}:${p.offMap[s.id]}`).join('|');
    if (!seen.has(sig)) {
      seen.add(sig);
      unique.push(p.offMap);
      if (unique.length >= 4) break;
    }
  }
  return unique.length > 0 ? unique : [{}];
}

function getDailyNeeds(division: Division): {
  minMorning: number;
  minEvening: number;
  minOpen: number;
  minClose: number;
} {
  if (division === 'bar') {
    // Bar: minimal 2 orang per shift (2 pagi & 2 sore) setiap hari
    return { minMorning: 2, minEvening: 2, minOpen: 1, minClose: 1 };
  }
  return { minMorning: 2, minEvening: 2, minOpen: 0, minClose: 0 };
}

function generateDailyAssignmentOptions(params: {
  mode: RecommendationMode;
  division: Division;
  date: string;
  openStaff: StaffMember[];
  lockedWorking: Array<{ staff: StaffMember; code: ShiftCodeId }>;
  shiftCodes: Record<string, ShiftCodeDef>;
  state: BeamState;
  history: History4WeeksStats;
  lastWeekMap: Record<string, ShiftCodeId>;
  rules: DivisionRules;
  remainingWorkDaysAfterToday: Record<string, number>;
}): Array<{ map: Record<string, ShiftCodeId>; shortage: number }> {
  const {
    mode,
    division,
    date,
    openStaff,
    lockedWorking,
    shiftCodes,
    state,
    history,
    lastWeekMap,
    rules,
    remainingWorkDaysAfterToday,
  } = params;

  const needs = getDailyNeeds(division);

  const activeWorkCodes = Object.values(shiftCodes).filter((c) => !c.isOff);
  const morningCodes = activeWorkCodes
    .filter((c) => c.countsAsMorning && !c.isSplit)
    .map((c) => c.code);
  const eveningCodes = activeWorkCodes
    .filter((c) => c.countsAsEvening && !c.isSplit)
    .map((c) => c.code);
  const midCodes = activeWorkCodes.filter((c) => c.isMidExtra).map((c) => c.code);
  const splitCodes = activeWorkCodes.filter((c) => c.isSplit).map((c) => c.code);

  // Hitung kebutuhan yang sudah dipenuhi oleh sel terkunci hari ini
  let lockedMorning = 0;
  let lockedEvening = 0;
  let lockedOpen = 0;
  let lockedClose = 0;
  for (const lw of lockedWorking) {
    const def = shiftCodes[lw.code];
    if (!def) continue;
    if (def.countsAsMorning) lockedMorning += 1;
    if (def.countsAsEvening) lockedEvening += 1;
    if (isShiftOpening(def)) lockedOpen += 1;
    if (isShiftClosing(def)) lockedClose += 1;
  }

  const needMorn = Math.max(0, needs.minMorning - lockedMorning);
  const needEve = Math.max(0, needs.minEvening - lockedEvening);
  const needOpen = Math.max(0, needs.minOpen - lockedOpen);
  const needClose = Math.max(0, needs.minClose - lockedClose);

  // Urutkan openStaff sesuai prioritas untuk diberi shift berat (Split / Closing)
  const orderedForFairness = [...openStaff].sort((a, b) => {
    const hA = state.hoursByStaff[a.id] ?? 0;
    const hB = state.hoursByStaff[b.id] ?? 0;
    if (hA !== hB) return hA - hB;
    const splitA = (history.splitCountByStaff[a.id] ?? 0) + (state.splitsByStaff[a.id] ?? 0);
    const splitB = (history.splitCountByStaff[b.id] ?? 0) + (state.splitsByStaff[b.id] ?? 0);
    return splitA - splitB;
  });

  const canTakeCode = (staffId: string, code: ShiftCodeId): boolean => {
    const prevCode = state.prevShiftByStaff[staffId];
    return !isClopening(prevCode ? shiftCodes[prevCode] : undefined, shiftCodes[code]);
  };

  const candidates: Array<{ map: Record<string, ShiftCodeId>; localScore: number; shortage: number }> = [];
  const seen = new Set<string>();

  const pushCandidate = (map: Record<string, ShiftCodeId>) => {
    if (Object.keys(map).length !== openStaff.length) return;
    const sig = openStaff.map((s) => `${s.id}:${map[s.id]}`).join('|');
    if (seen.has(sig)) return;
    seen.add(sig);

    let mCount = lockedMorning;
    let eCount = lockedEvening;
    let oCount = lockedOpen;
    let cCount = lockedClose;
    let clopen = 0;
    let splitUsed = 0;
    let simMatch = 0;
    let fairnessScore = 0;

    for (const s of openStaff) {
      const code = map[s.id];
      const def = shiftCodes[code];
      if (!def) continue;
      if (def.countsAsMorning) mCount += 1;
      if (def.countsAsEvening) eCount += 1;
      if (isShiftOpening(def)) oCount += 1;
      if (isShiftClosing(def)) cCount += 1;
      if (def.isSplit) splitUsed += 1;

      const prev = state.prevShiftByStaff[s.id];
      if (isClopening(prev ? shiftCodes[prev] : undefined, def)) {
        clopen += 1;
      }

      if (lastWeekMap[assignmentKey(s.id, date)] === code) {
        simMatch += 1;
      }

      // Penalti jika staf yang riwayat Split/Tutup 4w-nya tinggi malah dikasih lagi
      const histSplits = (history.splitCountByStaff[s.id] ?? 0) + (state.splitsByStaff[s.id] ?? 0);
      const histClose = (history.closingCountByStaff[s.id] ?? 0) + (state.closingsByStaff[s.id] ?? 0);
      if (def.isSplit) fairnessScore -= histSplits * 25;
      if (isShiftClosing(def)) fairnessScore -= histClose * 10;
    }

    let shortage = 0;
    if (mCount < needs.minMorning) shortage += needs.minMorning - mCount;
    if (eCount < needs.minEvening) shortage += needs.minEvening - eCount;
    if (oCount < needs.minOpen) shortage += needs.minOpen - oCount;
    if (cCount < needs.minClose) shortage += needs.minClose - cCount;

    // Proyeksi jam akhir minggu (menggunakan sisa hari kerja * 8 jam)
    const projectedHours = Object.entries(state.hoursByStaff).map(([sid, hrs]) => {
      const code = map[sid];
      const todayHrs = code && shiftCodes[code] ? shiftCodes[code].totalHours : 0;
      const remHrs = (remainingWorkDaysAfterToday[sid] ?? 0) * 8;
      return hrs + todayHrs + remHrs;
    });
    const spread =
      projectedHours.length > 1
        ? Math.max(...projectedHours) - Math.min(...projectedHours)
        : 0;

    let localScore = -shortage * 2500 - clopen * 800;
    if (spread > rules.maxWeeklyHourDiff) {
      localScore -= (spread - rules.maxWeeklyHourDiff) * 900;
    } else {
      localScore -= spread * 40;
    }

    if (mode === 'fairest') {
      localScore += fairnessScore - splitUsed * 15 + simMatch * 4;
    } else if (mode === 'least_split') {
      localScore -= splitUsed * 350 - fairnessScore * 0.4;
    } else if (mode === 'similar_last_week') {
      localScore += simMatch * 120 + fairnessScore * 0.5 - splitUsed * 10;
    }

    candidates.push({ map, localScore, shortage });
  };

  // Builder helper: susun opsi berdasarkan pola jumlah Split (0, 1, 2)
  const buildFromMix = (
    splitSlotsCount: number,
    preferMorningCode: ShiftCodeId,
    preferEveningCode: ShiftCodeId,
    preferMidCode: ShiftCodeId,
    preferSplitCode: ShiftCodeId,
    rotateOffset: number,
  ) => {
    const map: Record<string, ShiftCodeId> = {};
    const pool = [
      ...orderedForFairness.slice(rotateOffset),
      ...orderedForFairness.slice(0, rotateOffset),
    ];

    let splitsLeft = splitSlotsCount;
    let mornLeft = Math.max(needMorn, needOpen);
    let eveLeft = Math.max(needEve, needClose);

    // 1. Tugaskan Split lebih dulu (untuk staf dengan riwayat split terendah)
    const splitSorted = [...pool].sort((a, b) => {
      const sA = (history.splitCountByStaff[a.id] ?? 0) + (state.splitsByStaff[a.id] ?? 0);
      const sB = (history.splitCountByStaff[b.id] ?? 0) + (state.splitsByStaff[b.id] ?? 0);
      return sA - sB;
    });

    const assignedIds = new Set<string>();
    for (const s of splitSorted) {
      if (splitsLeft <= 0) break;
      if (canTakeCode(s.id, preferSplitCode) || splitCodes.length > 0) {
        const chosenSplit =
          canTakeCode(s.id, preferSplitCode)
            ? preferSplitCode
            : splitCodes.find((sc) => canTakeCode(s.id, sc)) ?? preferSplitCode;
        map[s.id] = chosenSplit;
        assignedIds.add(s.id);
        splitsLeft -= 1;
        if (shiftCodes[chosenSplit]?.countsAsMorning) mornLeft = Math.max(0, mornLeft - 1);
        if (shiftCodes[chosenSplit]?.countsAsEvening) eveLeft = Math.max(0, eveLeft - 1);
      }
    }

    // 2. Tugaskan Pagi (utamakan tanpa clopening, jam rendah, & riwayat pagi terendah agar adil)
    const remainingForMorning = pool
      .filter((s) => !assignedIds.has(s.id))
      .sort((a, b) => {
        const okA = canTakeCode(a.id, preferMorningCode) ? 0 : 1;
        const okB = canTakeCode(b.id, preferMorningCode) ? 0 : 1;
        if (okA !== okB) return okA - okB;
        const hA = state.hoursByStaff[a.id] ?? 0;
        const hB = state.hoursByStaff[b.id] ?? 0;
        if (hA !== hB) return hA - hB;
        const mA = (history.morningCountByStaff[a.id] ?? 0) + (state.morningsByStaff[a.id] ?? 0);
        const mB = (history.morningCountByStaff[b.id] ?? 0) + (state.morningsByStaff[b.id] ?? 0);
        return mA - mB;
      });

    for (const s of remainingForMorning) {
      if (mornLeft <= 0) break;
      const validM = canTakeCode(s.id, preferMorningCode)
        ? preferMorningCode
        : morningCodes.find((mc) => canTakeCode(s.id, mc)) ?? preferMorningCode;
      map[s.id] = validM;
      assignedIds.add(s.id);
      mornLeft -= 1;
    }

    // 3. Tugaskan Sore (utamakan jam rendah & riwayat closing terendah agar adil)
    const remainingForEvening = pool
      .filter((s) => !assignedIds.has(s.id))
      .sort((a, b) => {
        const hA = state.hoursByStaff[a.id] ?? 0;
        const hB = state.hoursByStaff[b.id] ?? 0;
        if (hA !== hB) return hA - hB;
        const cA = (history.closingCountByStaff[a.id] ?? 0) + (state.closingsByStaff[a.id] ?? 0);
        const cB = (history.closingCountByStaff[b.id] ?? 0) + (state.closingsByStaff[b.id] ?? 0);
        return cA - cB;
      });

    for (const s of remainingForEvening) {
      if (eveLeft <= 0) break;
      const validE = canTakeCode(s.id, preferEveningCode)
        ? preferEveningCode
        : eveningCodes.find((ec) => canTakeCode(s.id, ec)) ?? preferEveningCode;
      map[s.id] = validE;
      assignedIds.add(s.id);
      eveLeft -= 1;
    }

    // 4. Sisa slot sebagai Mid / tambahan (atau penyeimbang jam)
    for (const s of pool) {
      if (assignedIds.has(s.id)) continue;
      const midFallback = canTakeCode(s.id, preferMidCode)
        ? preferMidCode
        : midCodes[0] ?? eveningCodes[0] ?? morningCodes[0] ?? 'M';
      map[s.id] = midFallback;
      assignedIds.add(s.id);
    }

    pushCandidate(map);
  };

  // Bangkitkan variasi kandidat untuk hari ini
  const mornOpts: ShiftCodeId[] = ['M', 'EM', 'M9'];
  const eveOpts: ShiftCodeId[] = ['A', 'EV'];
  const midOpts: ShiftCodeId[] = ['Mid11', 'Mid13', 'M9'];
  const splitOpts: ShiftCodeId[] = ['Split11', 'Split', 'Split9'];

  for (let rot = 0; rot < Math.max(1, openStaff.length); rot++) {
    buildFromMix(0, 'M', 'A', midOpts[rot % midOpts.length], 'Split', rot);
    buildFromMix(0, mornOpts[rot % mornOpts.length], 'A', 'Mid11', 'Split', rot);
    buildFromMix(0, mornOpts[rot % mornOpts.length], eveOpts[rot % eveOpts.length], midOpts[rot % midOpts.length], 'Split', rot);
    buildFromMix(1, 'M', 'A', 'Mid11', splitOpts[rot % splitOpts.length], rot);
    if (openStaff.length >= 2 && mode !== 'least_split') {
      buildFromMix(2, 'M', 'A', 'Mid13', 'Split11', rot);
    }
  }

  // Kandidat khusus untuk 'similar_last_week': tiru kode minggu lalu jika valid
  const lastWeekMapCandidate: Record<string, ShiftCodeId> = {};
  let allMatched = true;
  for (const s of openStaff) {
    const prevWeekCode = lastWeekMap[assignmentKey(s.id, date)];
    if (prevWeekCode && prevWeekCode !== 'O' && shiftCodes[prevWeekCode]) {
      lastWeekMapCandidate[s.id] = prevWeekCode;
    } else {
      allMatched = false;
      lastWeekMapCandidate[s.id] = canTakeCode(s.id, 'M') ? 'M' : 'A';
    }
  }
  if (allMatched || mode === 'similar_last_week') {
    pushCandidate(lastWeekMapCandidate);
  }

  const zeroShortage = candidates.filter((c) => c.shortage === 0);
  const poolToRank = zeroShortage.length > 0 ? zeroShortage : candidates;
  poolToRank.sort((a, b) => b.localScore - a.localScore);
  return poolToRank.slice(0, 10).map((c) => ({ map: c.map, shortage: c.shortage }));
}

function solveForMode(params: {
  mode: RecommendationMode;
  division: Division;
  weekStart: string;
  activeStaff: StaffMember[];
  shiftCodes: Record<string, ShiftCodeDef>;
  lockedAssignments: Record<string, ShiftAssignment>;
  history: History4WeeksStats;
  lastWeekMap: Record<string, ShiftCodeId>;
  rules: DivisionRules;
  approvedLeaves: LeaveRequest[];
}): RecommendationCandidate {
  const {
    mode,
    division,
    weekStart,
    activeStaff,
    shiftCodes,
    lockedAssignments,
    history,
    lastWeekMap,
    rules,
    approvedLeaves,
  } = params;

  const weekDates = getWeekDates(weekStart);
  const offPlans = getOffDayPlans({ division, activeStaff, weekDates, lockedAssignments });

  let bestOverall: RecommendationCandidate | null = null;

  for (const offMap of offPlans) {
    const initialHours: Record<string, number> = {};
    const initialSplits: Record<string, number> = {};
    const initialClosings: Record<string, number> = {};
    const initialMornings: Record<string, number> = {};
    for (const s of activeStaff) {
      initialHours[s.id] = 0;
      initialSplits[s.id] = 0;
      initialClosings[s.id] = 0;
      initialMornings[s.id] = 0;
    }

    let beam: BeamState[] = [
      {
        assignments: { ...lockedAssignments },
        hoursByStaff: initialHours,
        splitsByStaff: initialSplits,
        closingsByStaff: initialClosings,
        morningsByStaff: initialMornings,
        prevShiftByStaff: { ...history.lastSundayShiftByStaff },
        clopenings: 0,
        shortages: 0,
        similarityMatches: 0,
        score: 0,
      },
    ];

    for (let d = 0; d < 7; d++) {
      const date = weekDates[d];
      const nextBeam: BeamState[] = [];

      for (const state of beam) {
        const openStaff: StaffMember[] = [];
        const lockedWorking: Array<{ staff: StaffMember; code: ShiftCodeId }> = [];
        const dayAssignmentsBase: Record<string, ShiftAssignment> = { ...state.assignments };

        for (const s of activeStaff) {
          const key = assignmentKey(s.id, date);
          const locked = lockedAssignments[key];
          if (locked) {
            if (locked.shiftCode !== 'O') {
              lockedWorking.push({ staff: s, code: locked.shiftCode });
            }
          } else if (offMap[s.id] === d) {
            dayAssignmentsBase[key] = {
              staffId: s.id,
              workDate: date,
              shiftCode: 'O',
              lockSource: 'none',
            };
          } else {
            openStaff.push(s);
          }
        }

        const remainingWorkDaysAfterToday: Record<string, number> = {};
        for (const s of activeStaff) {
          let rem = 0;
          for (let fd = d + 1; fd < 7; fd++) {
            const fDate = weekDates[fd];
            const fLocked = lockedAssignments[assignmentKey(s.id, fDate)];
            const isWorkingFuture = fLocked ? fLocked.shiftCode !== 'O' : offMap[s.id] !== fd;
            if (isWorkingFuture) rem += 1;
          }
          remainingWorkDaysAfterToday[s.id] = rem;
        }

        const dailyOptions = generateDailyAssignmentOptions({
          mode,
          division,
          date,
          openStaff,
          lockedWorking,
          shiftCodes,
          state,
          history,
          lastWeekMap,
          rules,
          remainingWorkDaysAfterToday,
        });

        for (const optEntry of dailyOptions) {
          const opt = optEntry.map;
          const nextAssign = { ...dayAssignmentsBase };
          const nextHours = { ...state.hoursByStaff };
          const nextSplits = { ...state.splitsByStaff };
          const nextClosings = { ...state.closingsByStaff };
          const nextMornings = { ...state.morningsByStaff };
          const nextPrev = { ...state.prevShiftByStaff };
          let clopenings = state.clopenings;
          const shortages = state.shortages + optEntry.shortage;
          let simMatches = state.similarityMatches;

          for (const lw of lockedWorking) {
            const def = shiftCodes[lw.code];
            if (def && !def.isOff) {
              nextHours[lw.staff.id] += def.totalHours;
              if (def.isSplit) nextSplits[lw.staff.id] += 1;
              if (isShiftClosing(def)) nextClosings[lw.staff.id] += 1;
              if (def.countsAsMorning) nextMornings[lw.staff.id] += 1;
              if (
                isClopening(
                  state.prevShiftByStaff[lw.staff.id]
                    ? shiftCodes[state.prevShiftByStaff[lw.staff.id]!]
                    : undefined,
                  def,
                )
              ) {
                clopenings += 1;
              }
            }
            nextPrev[lw.staff.id] = lw.code;
          }

          for (const s of openStaff) {
            const code = opt[s.id];
            const def = shiftCodes[code];
            nextAssign[assignmentKey(s.id, date)] = {
              staffId: s.id,
              workDate: date,
              shiftCode: code,
              lockSource: 'none',
            };
            if (def && !def.isOff) {
              nextHours[s.id] += def.totalHours;
              if (def.isSplit) nextSplits[s.id] += 1;
              if (isShiftClosing(def)) nextClosings[s.id] += 1;
              if (def.countsAsMorning) nextMornings[s.id] += 1;
              if (
                isClopening(
                  state.prevShiftByStaff[s.id] ? shiftCodes[state.prevShiftByStaff[s.id]!] : undefined,
                  def,
                )
              ) {
                clopenings += 1;
              }
            }
            if (lastWeekMap[assignmentKey(s.id, date)] === code) {
              simMatches += 1;
            }
            nextPrev[s.id] = code;
          }

          for (const s of activeStaff) {
            if (offMap[s.id] === d && !lockedAssignments[assignmentKey(s.id, date)]) {
              nextPrev[s.id] = 'O';
              if (lastWeekMap[assignmentKey(s.id, date)] === 'O') {
                simMatches += 1;
              }
            }
          }

          // Skor beam kumulatif (pakai proyeksi akhir minggu agar hari libur mid-week tidak memicu Split/EV tak perlu)
          const hrsArr = activeStaff.map(
            (s) => nextHours[s.id] + (remainingWorkDaysAfterToday[s.id] ?? 0) * 8,
          );
          const spread = hrsArr.length > 1 ? Math.max(...hrsArr) - Math.min(...hrsArr) : 0;
          const totalSplits = Object.values(nextSplits).reduce((a, b) => a + b, 0);

          // Varians beban Split + Tutup + Pagi 4 minggu agar seadil mungkin
          const combined4w = activeStaff.map(
            (s) =>
              (history.splitCountByStaff[s.id] ?? 0) +
              nextSplits[s.id] * 2 +
              (history.closingCountByStaff[s.id] ?? 0) +
              nextClosings[s.id],
          );
          const loadVariance =
            combined4w.length > 1 ? Math.max(...combined4w) - Math.min(...combined4w) : 0;

          const mornArr = activeStaff.map(
            (s) => (history.morningCountByStaff[s.id] ?? 0) + nextMornings[s.id],
          );
          const morningSpread = mornArr.length > 1 ? Math.max(...mornArr) - Math.min(...mornArr) : 0;

          const closeArr = activeStaff.map(
            (s) => (history.closingCountByStaff[s.id] ?? 0) + nextClosings[s.id],
          );
          const closingSpread = closeArr.length > 1 ? Math.max(...closeArr) - Math.min(...closeArr) : 0;

          let score = -shortages * 10000 - clopenings * 1200;
          if (spread > rules.maxWeeklyHourDiff) {
            score -= (spread - rules.maxWeeklyHourDiff) * 1200;
          } else {
            score -= spread * 55;
          }

          if (mode === 'fairest') {
            score -= loadVariance * 60 + (morningSpread + closingSpread) * 45 + totalSplits * 25;
          } else if (mode === 'least_split') {
            score -= totalSplits * 400 + loadVariance * 25 + (morningSpread + closingSpread) * 20;
          } else {
            score += simMatches * 140 - totalSplits * 20 - loadVariance * 20;
          }

          nextBeam.push({
            assignments: nextAssign,
            hoursByStaff: nextHours,
            splitsByStaff: nextSplits,
            closingsByStaff: nextClosings,
            morningsByStaff: nextMornings,
            prevShiftByStaff: nextPrev,
            clopenings,
            shortages,
            similarityMatches: simMatches,
            score,
          });
        }
      }

      nextBeam.sort((a, b) => b.score - a.score);
      beam = nextBeam.slice(0, 18);
    }

    const winner = beam[0];
    if (!winner) continue;

    const validation = validateWeeklySchedule({
      division,
      weekStart,
      staffList: activeStaff,
      assignments: winner.assignments,
      shiftCodes,
      rules,
      lastSundayAssignments: history.lastSundayShiftByStaff,
      approvedLeaves,
    });

    const totalSplits = validation.staffHours.reduce((acc, h) => acc + h.splitCount, 0);
    const errorCount = validation.issues.filter((i) => i.severity === 'error').length;
    const warningCount = validation.issues.filter((i) => i.severity === 'warning').length;

    const meta: Record<RecommendationMode, { title: string; subtitle: string }> = {
      fairest: {
        title: 'Paling Adil',
        subtitle: 'Menyeimbangkan total jam & rotasi Split/tutup 4 minggu',
      },
      least_split: {
        title: 'Paling Sedikit Split',
        subtitle: 'Meminimalkan shift terpecah dengan tetap memenuhi kuota',
      },
      similar_last_week: {
        title: 'Paling Mirip Minggu Lalu',
        subtitle: 'Mempertahankan ritme minggu sebelumnya yang sudah cocok',
      },
    };

    const reasons: string[] = [];
    reasons.push(
      `Selisih jam mingguan: ${validation.hourSpread} jam (batas maks ${rules.maxWeeklyHourDiff} jam).`,
    );
    reasons.push(`Total shift Split dalam seminggu: ${totalSplits}x.`);

    const minSplitStaff = [...activeStaff].sort(
      (a, b) => (history.splitCountByStaff[a.id] ?? 0) - (history.splitCountByStaff[b.id] ?? 0),
    )[0];
    if (minSplitStaff) {
      reasons.push(
        `Rotasi Split/tutup memprioritaskan ${minSplitStaff.shortName} (riwayat 4 minggu terendah: ${history.splitCountByStaff[minSplitStaff.id] ?? 0}x Split).`,
      );
    }

    if (winner.clopenings === 0) {
      reasons.push('Bebas clopening: tidak ada staf tutup lalu masuk pagi esoknya.');
    }

    if (division === 'bar') {
      const weekendOffs = activeStaff.filter((s) => {
        const dIdx = offMap[s.id];
        return dIdx !== undefined && dIdx >= 4; // Fri-Sun
      });
      if (weekendOffs.length === 0) {
        reasons.push('Seluruh hari libur Bar ditempatkan pada Senin–Kamis.');
      }
    } else {
      reasons.push('Setiap hari ada Head Chef atau Capt serta minimal 2 pagi & 2 sore.');
    }

    if (mode === 'similar_last_week') {
      reasons.push(`Kecocokan dengan minggu lalu: ${winner.similarityMatches} dari ${activeStaff.length * 7} sel.`);
    }

    const candidate: RecommendationCandidate = {
      mode,
      title: meta[mode].title,
      subtitle: meta[mode].subtitle,
      assignments: winner.assignments,
      staffHours: validation.staffHours,
      hourSpread: validation.hourSpread,
      totalSplits,
      similarityScore: winner.similarityMatches,
      reasons,
      issues: validation.issues,
      isValid: errorCount === 0,
    };

    const bestScore =
      bestOverall == null
        ? -Infinity
        : (bestOverall.isValid ? 100000 : 0) -
          bestOverall.issues.length * 1000 -
          bestOverall.hourSpread * 50;
    const candScore =
      (candidate.isValid ? 100000 : 0) - (errorCount * 2000 + warningCount * 400) - candidate.hourSpread * 50;

    if (bestOverall === null || candScore > bestScore) {
      bestOverall = candidate;
    }
  }

  return (
    bestOverall ?? {
      mode,
      title: mode,
      subtitle: '',
      assignments: lockedAssignments,
      staffHours: summarizeStaffHours(activeStaff, weekDates, lockedAssignments, shiftCodes),
      hourSpread: 0,
      totalSplits: 0,
      similarityScore: 0,
      reasons: ['Tidak cukup staf aktif untuk menyusun jadwal.'],
      issues: [],
      isValid: false,
    }
  );
}

export function generateWeeklyRecommendations(params: {
  division: Division;
  weekStart: string;
  staffList: StaffMember[];
  shiftCodes: Record<string, ShiftCodeDef>;
  existingAssignments: Record<string, ShiftAssignment>;
  approvedLeaves: LeaveRequest[];
  history4Weeks: ShiftAssignment[];
  lastWeekAssignments: Record<string, ShiftAssignment>;
  lastWeekStart: string;
  rules: DivisionRules;
}): RecommendationCandidate[] {
  const {
    division,
    weekStart,
    staffList,
    shiftCodes,
    existingAssignments,
    approvedLeaves,
    history4Weeks,
    lastWeekAssignments,
    lastWeekStart,
    rules,
  } = params;

  const activeStaff = staffList
    .filter((s) => s.division === division && s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const weekDates = getWeekDates(weekStart);

  // Kunci semua isian manual dan libur yang disetujui
  const lockedAssignments: Record<string, ShiftAssignment> = {};
  for (const [k, a] of Object.entries(existingAssignments)) {
    if (a.lockSource === 'manual' || a.lockSource === 'approved_leave') {
      lockedAssignments[k] = a;
    }
  }
  for (const lv of approvedLeaves) {
    if (lv.division !== division || lv.status !== 'disetujui') continue;
    if (!weekDates.includes(lv.leaveDate)) continue;
    const key = assignmentKey(lv.staffId, lv.leaveDate);
    lockedAssignments[key] = {
      staffId: lv.staffId,
      workDate: lv.leaveDate,
      shiftCode: 'O',
      lockSource: 'approved_leave',
      notes: `Libur disetujui: ${lv.reason}`,
    };
  }

  const history = computeHistory4WeeksStats(activeStaff, history4Weeks, lastWeekStart, shiftCodes);
  const lastWeekMap: Record<string, ShiftCodeId> = {};
  for (const a of Object.values(lastWeekAssignments)) {
    // Petakan hari minggu lalu ke tanggal yang sama harinya di minggu ini (+7 hari)
    const idx = getWeekDates(lastWeekStart).indexOf(a.workDate);
    if (idx >= 0) {
      lastWeekMap[assignmentKey(a.staffId, weekDates[idx])] = a.shiftCode;
    }
  }

  const modes: RecommendationMode[] = ['fairest', 'least_split', 'similar_last_week'];
  const results = modes.map((mode) =>
    solveForMode({
      mode,
      division,
      weekStart,
      activeStaff,
      shiftCodes,
      lockedAssignments,
      history,
      lastWeekMap,
      rules,
      approvedLeaves,
    }),
  );

  // Tambah konteks jika ada hari libur bentrok yang membuat solusi mustahil
  for (const r of results) {
    if (!r.isValid) {
      for (const date of weekDates) {
        const offOnDay = activeStaff.filter(
          (s) => r.assignments[assignmentKey(s.id, date)]?.shiftCode === 'O',
        );
        if (division === 'bar' && offOnDay.length > 1) {
          r.issues.push({
            id: `off-overload-${date}`,
            severity: 'error',
            workDate: date,
            code: 'leave_conflict',
            message: `${offOnDay.length} staf Bar libur bersamaan pada ${formatDayFullId(date)} (${offOnDay.map((s) => s.shortName).join(', ')}).`,
            solutions: [
              'Tolak atau geser salah satu pengajuan libur yang bertabrakan',
              'Buka kunci manual pada hari tersebut jika memungkinkan',
            ],
          });
        }
      }
    }
  }

  return results;
}
