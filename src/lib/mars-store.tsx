'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AppRole,
  Division,
  DivisionRules,
  LeaveRequest,
  ParsedImportPreview,
  RecommendationCandidate,
  ScheduleChangeItem,
  ScheduleChangeLog,
  ScheduleTemplate,
  ShiftCodeDef,
  ShiftCodeId,
  StaffMember,
  WeeklySchedule,
} from '@/types/shift';
import {
  INITIAL_RULES,
  INITIAL_SHIFT_CODES,
  INITIAL_STAFF,
  INITIAL_TEMPLATES,
  buildInitialLeaveRequests,
  buildInitialSchedules,
} from './seed-data';
import { ADMIN_ACCOUNT } from './hub-seed-data';
import { assignmentKey, computeSessionsHours } from './shift-helpers';
import { previewCellSwap } from './swap';
import { addDays, diffDays, getJakartaNowParts, getWeekDates } from './timezone';

const STORAGE_KEY = 'mars-shift-state-v1';

interface PersistedState {
  currentUserId: string;
  activeSpace: Division;
  theme: 'light' | 'dark';
  staffList: StaffMember[];
  shiftCodes: Record<string, ShiftCodeDef>;
  rules: Record<Division, DivisionRules>;
  schedules: WeeklySchedule[];
  templates: ScheduleTemplate[];
  leaveRequests: LeaveRequest[];
}

interface MarsStoreContextValue extends PersistedState {
  hydrated: boolean;
  todayWib: string;
  currentUser: StaffMember;
  allAccounts: StaffMember[];
  canEditDivision: (division: Division) => boolean;
  isPlanner: boolean;
  setActiveSpace: (space: Division) => void;
  setCurrentUserId: (id: string) => void;
  refreshSchedules: () => void;
  toggleTheme: () => void;
  getOrCreateSchedule: (division: Division, weekStart: string) => WeeklySchedule;
  setAssignment: (params: {
    division: Division;
    weekStart: string;
    staffId: string;
    workDate: string;
    shiftCode: ShiftCodeId | null;
    lock?: boolean;
  }) => void;
  executeSwap: (params: {
    division: Division;
    weekStart: string;
    cellA: { staffId: string; workDate: string };
    cellB: { staffId: string; workDate: string };
  }) => { ok: boolean; error?: string };
  undoLastChange: (division: Division, weekStart: string) => boolean;
  copyLastWeek: (division: Division, weekStart: string) => void;
  applyTemplateToSchedule: (division: Division, weekStart: string, templateId: string) => void;
  applyRecommendationToSchedule: (
    division: Division,
    weekStart: string,
    candidate: RecommendationCandidate,
  ) => void;
  publishSchedule: (division: Division, weekStart: string) => void;
  reopenScheduleAsDraft: (division: Division, weekStart: string) => void;
  submitLeaveRequest: (params: {
    staffId: string;
    leaveDate: string;
    reason: string;
  }) => { ok: boolean; message: string };
  reviewLeaveRequest: (params: {
    leaveId: string;
    decision: 'disetujui' | 'ditolak';
    reviewNote?: string;
  }) => void;
  saveTemplate: (params: {
    id?: string;
    division: Division;
    name: string;
    description: string;
    items: ScheduleTemplate['items'];
  }) => void;
  deleteTemplate: (id: string) => void;
  saveScheduleAsTemplate: (params: {
    division: Division;
    weekStart: string;
    name: string;
    description: string;
  }) => void;
  upsertStaff: (staff: Omit<StaffMember, 'id'> & { id?: string }) => void;
  toggleStaffActive: (staffId: string) => void;
  deleteStaff: (staffId: string) => boolean;
  upsertShiftCode: (def: ShiftCodeDef) => void;
  updateDivisionRules: (division: Division, patch: Partial<DivisionRules>) => void;
  commitExcelImport: (params: {
    preview: ParsedImportPreview;
    unknownCodeMap: Record<string, ShiftCodeId | 'SKIP'>;
  }) => void;
  resetDemoData: () => void;
}

const MarsStoreContext = createContext<MarsStoreContextValue | null>(null);

function makeInitialState(anchorDateStr = '2026-12-31'): PersistedState {
  return {
    currentUserId: 'bar-andika',
    activeSpace: 'bar',
    theme: 'light',
    staffList: INITIAL_STAFF,
    shiftCodes: INITIAL_SHIFT_CODES,
    rules: INITIAL_RULES,
    schedules: buildInitialSchedules(anchorDateStr),
    templates: INITIAL_TEMPLATES,
    leaveRequests: buildInitialLeaveRequests(anchorDateStr),
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function MarsStoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(() => makeInitialState());
  const [todayWib, setTodayWib] = useState<string>('2026-12-31');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const nowDate = getJakartaNowParts().dateStr;
    setTodayWib(nowDate);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && Array.isArray(parsed.staffList) && Array.isArray(parsed.schedules)) {
          setState({
            ...parsed,
            activeSpace: parsed.activeSpace === 'kitchen' ? 'kitchen' : 'bar',
          });
        }
      } else {
        setState(makeInitialState(nowDate));
      }
    } catch {
      // ignore corrupted storage
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.setAttribute('data-theme', state.theme);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state, hydrated]);

  useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const parsed = JSON.parse(e.newValue) as PersistedState;
        if (parsed && Array.isArray(parsed.staffList) && Array.isArray(parsed.schedules)) {
          setState({
            ...parsed,
            activeSpace: parsed.activeSpace === 'kitchen' ? 'kitchen' : 'bar',
          });
        }
      } catch {
        // ignore invalid storage payload
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  const refreshSchedules = () => {
    const nowDate = getJakartaNowParts().dateStr;
    setTodayWib(nowDate);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && Array.isArray(parsed.schedules)) {
          setState((prev) => ({
            ...prev,
            schedules: parsed.schedules,
            leaveRequests: Array.isArray(parsed.leaveRequests)
              ? parsed.leaveRequests
              : prev.leaveRequests,
            staffList: Array.isArray(parsed.staffList) ? parsed.staffList : prev.staffList,
          }));
        }
      }
    } catch {
      // ignore
    }
  };

  const allAccounts = useMemo(
    () => [ADMIN_ACCOUNT, ...state.staffList],
    [state.staffList],
  );

  const currentUser = useMemo(() => {
    if (state.currentUserId === ADMIN_ACCOUNT.id) return ADMIN_ACCOUNT;
    return (
      state.staffList.find((s) => s.id === state.currentUserId) ??
      state.staffList[0]
    );
  }, [state.staffList, state.currentUserId]);

  const canEditDivision = (division: Division): boolean => {
    if (!currentUser) return false;
    if (currentUser.appRole === 'admin') return true;
    if (division === 'bar') return currentUser.appRole === 'captain_bar';
    if (division === 'kitchen') return currentUser.appRole === 'head_chef';
    return false;
  };

  const isPlanner =
    currentUser?.appRole === 'admin' ||
    currentUser?.appRole === 'captain_bar' ||
    currentUser?.appRole === 'head_chef';

  const getOrCreateSchedule = (division: Division, weekStart: string): WeeklySchedule => {
    const existing = state.schedules.find(
      (s) => s.division === division && s.weekStart === weekStart,
    );
    if (existing) return existing;
    return {
      id: `sch-${division}-${weekStart}`,
      division,
      weekStart,
      status: 'draft',
      assignments: {},
      changeLogs: [],
    };
  };

  const mutateSchedule = (
    division: Division,
    weekStart: string,
    updater: (prev: WeeklySchedule, fullState: PersistedState) => WeeklySchedule,
  ) => {
    setState((prev) => {
      const idx = prev.schedules.findIndex(
        (s) => s.division === division && s.weekStart === weekStart,
      );
      const base: WeeklySchedule =
        idx >= 0
          ? prev.schedules[idx]
          : {
              id: `sch-${division}-${weekStart}`,
              division,
              weekStart,
              status: 'draft',
              assignments: {},
              changeLogs: [],
            };
      const updated = updater(base, prev);
      const syncedUpdated: WeeklySchedule =
        updated.status === 'published'
          ? { ...updated, publishedAssignments: { ...updated.assignments } }
          : base.status === 'published' && updated.status === 'draft'
            ? {
                ...updated,
                publishedAssignments: base.publishedAssignments ?? { ...base.assignments },
              }
            : updated;
      const nextSchedules =
        idx >= 0
          ? prev.schedules.map((s, i) => (i === idx ? syncedUpdated : s))
          : [...prev.schedules, syncedUpdated];
      return { ...prev, schedules: nextSchedules };
    });
  };

  const setAssignment: MarsStoreContextValue['setAssignment'] = ({
    division,
    weekStart,
    staffId,
    workDate,
    shiftCode,
    lock = true,
  }) => {
    mutateSchedule(division, weekStart, (sch) => {
      const key = assignmentKey(staffId, workDate);
      const prevAssign = sch.assignments[key];
      const nextAssignments = { ...sch.assignments };
      if (!shiftCode) {
        delete nextAssignments[key];
      } else {
        nextAssignments[key] = {
          staffId,
          workDate,
          shiftCode,
          lockSource: lock ? 'manual' : 'none',
        };
      }
      const staf = state.staffList.find((s) => s.id === staffId);
      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: sch.id,
        actionType: 'manual_edit',
        batchId: makeId('batch'),
        changes: [
          {
            staffId,
            workDate,
            oldShift: prevAssign?.shiftCode ?? null,
            newShift: shiftCode,
            oldLock: prevAssign?.lockSource ?? 'none',
            newLock: shiftCode && lock ? 'manual' : 'none',
          },
        ],
        summaryText: `${staf?.shortName ?? 'Staf'} (${workDate}): ${prevAssign?.shiftCode ?? 'Kosong'} → ${shiftCode ?? 'Kosong'}`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };
      return {
        ...sch,
        assignments: nextAssignments,
        changeLogs: [log, ...sch.changeLogs].slice(0, 50),
      };
    });
  };

  const executeSwap: MarsStoreContextValue['executeSwap'] = ({
    division,
    weekStart,
    cellA,
    cellB,
  }) => {
    const sch = getOrCreateSchedule(division, weekStart);
    const prevSunday = addDays(weekStart, -1);
    const lastWeekSch = state.schedules.find(
      (s) => s.division === division && s.weekStart === addDays(weekStart, -7),
    );
    const lastSundayMap: Record<string, string> = {};
    if (lastWeekSch) {
      for (const a of Object.values(lastWeekSch.assignments)) {
        if (a.workDate === prevSunday) lastSundayMap[a.staffId] = a.shiftCode;
      }
    }

    const impact = previewCellSwap({
      division,
      weekStart,
      staffList: state.staffList,
      assignments: sch.assignments,
      shiftCodes: state.shiftCodes,
      rules: state.rules[division],
      lastSundayAssignments: lastSundayMap,
      approvedLeaves: state.leaveRequests,
      cellA,
      cellB,
    });

    if (!impact.isValid) {
      return { ok: false, error: impact.blockedReason };
    }

    mutateSchedule(division, weekStart, (cur) => {
      const keyA = assignmentKey(cellA.staffId, cellA.workDate);
      const keyB = assignmentKey(cellB.staffId, cellB.workDate);
      const oldA = cur.assignments[keyA];
      const oldB = cur.assignments[keyB];
      const nextAssignments = { ...cur.assignments };

      if (oldB) {
        nextAssignments[keyA] = {
          staffId: cellA.staffId,
          workDate: cellA.workDate,
          shiftCode: oldB.shiftCode,
          lockSource: 'manual',
        };
      } else {
        delete nextAssignments[keyA];
      }

      if (oldA) {
        nextAssignments[keyB] = {
          staffId: cellB.staffId,
          workDate: cellB.workDate,
          shiftCode: oldA.shiftCode,
          lockSource: 'manual',
        };
      } else {
        delete nextAssignments[keyB];
      }

      const stafA = state.staffList.find((s) => s.id === cellA.staffId)?.shortName ?? 'Staf';
      const stafB = state.staffList.find((s) => s.id === cellB.staffId)?.shortName ?? 'Staf';

      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'swap',
        batchId: makeId('batch'),
        changes: [
          {
            staffId: cellA.staffId,
            workDate: cellA.workDate,
            oldShift: oldA?.shiftCode ?? null,
            newShift: oldB?.shiftCode ?? null,
            oldLock: oldA?.lockSource ?? 'none',
            newLock: oldB ? 'manual' : 'none',
          },
          {
            staffId: cellB.staffId,
            workDate: cellB.workDate,
            oldShift: oldB?.shiftCode ?? null,
            newShift: oldA?.shiftCode ?? null,
            oldLock: oldB?.lockSource ?? 'none',
            newLock: oldA ? 'manual' : 'none',
          },
        ],
        summaryText: `Swap ${stafA} (${cellA.workDate.slice(8)}: ${oldA?.shiftCode ?? '-'}) ↔ ${stafB} (${cellB.workDate.slice(8)}: ${oldB?.shiftCode ?? '-'})`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };

      return {
        ...cur,
        assignments: nextAssignments,
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });

    return { ok: true };
  };

  const undoLastChange = (division: Division, weekStart: string): boolean => {
    const sch = getOrCreateSchedule(division, weekStart);
    const targetLog = sch.changeLogs.find((l) => l.actionType !== 'undo' && l.changes.length > 0);
    if (!targetLog) return false;

    mutateSchedule(division, weekStart, (cur) => {
      const nextAssignments = { ...cur.assignments };
      for (const ch of targetLog.changes) {
        const key = assignmentKey(ch.staffId, ch.workDate);
        if (!ch.oldShift) {
          delete nextAssignments[key];
        } else {
          nextAssignments[key] = {
            staffId: ch.staffId,
            workDate: ch.workDate,
            shiftCode: ch.oldShift,
            lockSource: ch.oldLock,
          };
        }
      }
      const undoLog: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'undo',
        batchId: makeId('batch'),
        changes: [],
        summaryText: `Undo: ${targetLog.summaryText}`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };
      return {
        ...cur,
        assignments: nextAssignments,
        changeLogs: [undoLog, ...cur.changeLogs.filter((l) => l.id !== targetLog.id)].slice(0, 50),
      };
    });
    return true;
  };

  const copyLastWeek = (division: Division, weekStart: string) => {
    const lastWeekStart = addDays(weekStart, -7);
    const lastSch = state.schedules.find(
      (s) => s.division === division && s.weekStart === lastWeekStart,
    );
    if (!lastSch) return;

    const prevDates = getWeekDates(lastWeekStart);
    const targetDates = getWeekDates(weekStart);

    mutateSchedule(division, weekStart, (cur, fullState) => {
      const nextAssignments = { ...cur.assignments };
      const changes: ScheduleChangeItem[] = [];
      const activeStaff = fullState.staffList.filter((s) => s.division === division && s.isActive);

      for (const staf of activeStaff) {
        prevDates.forEach((pDate, dIdx) => {
          const tDate = targetDates[dIdx];
          const tKey = assignmentKey(staf.id, tDate);
          const curCell = nextAssignments[tKey];
          if (curCell?.lockSource === 'approved_leave') return;
          const prevCell = lastSch.assignments[assignmentKey(staf.id, pDate)];
          if (!prevCell) return;

          changes.push({
            staffId: staf.id,
            workDate: tDate,
            oldShift: curCell?.shiftCode ?? null,
            newShift: prevCell.shiftCode,
            oldLock: curCell?.lockSource ?? 'none',
            newLock: 'none',
          });

          nextAssignments[tKey] = {
            staffId: staf.id,
            workDate: tDate,
            shiftCode: prevCell.shiftCode,
            lockSource: 'none',
          };
        });
      }

      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'copy_last_week',
        batchId: makeId('batch'),
        changes,
        summaryText: `Salin jadwal minggu lalu (${lastWeekStart})`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };

      return {
        ...cur,
        assignments: nextAssignments,
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });
  };

  const applyTemplateToSchedule = (division: Division, weekStart: string, templateId: string) => {
    const tpl = state.templates.find((t) => t.id === templateId);
    if (!tpl) return;
    const dates = getWeekDates(weekStart);

    mutateSchedule(division, weekStart, (cur, fullState) => {
      const nextAssignments = { ...cur.assignments };
      const changes: ScheduleChangeItem[] = [];
      const activeStaff = fullState.staffList
        .filter((s) => s.division === division && s.isActive)
        .sort((a, b) => a.sortOrder - b.sortOrder);

      for (const item of tpl.items) {
        const staf =
          (item.staffId ? activeStaff.find((s) => s.id === item.staffId) : undefined) ??
          activeStaff[item.slotIndex];
        if (!staf) continue;
        const workDate = dates[item.dayOfWeek - 1];
        if (!workDate) continue;
        const key = assignmentKey(staf.id, workDate);
        const curCell = nextAssignments[key];
        if (curCell?.lockSource === 'approved_leave') continue;

        changes.push({
          staffId: staf.id,
          workDate,
          oldShift: curCell?.shiftCode ?? null,
          newShift: item.shiftCode,
          oldLock: curCell?.lockSource ?? 'none',
          newLock: 'none',
        });

        nextAssignments[key] = {
          staffId: staf.id,
          workDate,
          shiftCode: item.shiftCode,
          lockSource: 'none',
        };
      }

      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'apply_template',
        batchId: makeId('batch'),
        changes,
        summaryText: `Terapkan template "${tpl.name}"`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };

      return {
        ...cur,
        assignments: nextAssignments,
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });
  };

  const applyRecommendationToSchedule = (
    division: Division,
    weekStart: string,
    candidate: RecommendationCandidate,
  ) => {
    mutateSchedule(division, weekStart, (cur) => {
      const changes: ScheduleChangeItem[] = [];
      for (const [k, nextCell] of Object.entries(candidate.assignments)) {
        const prevCell = cur.assignments[k];
        if (prevCell?.shiftCode !== nextCell.shiftCode) {
          changes.push({
            staffId: nextCell.staffId,
            workDate: nextCell.workDate,
            oldShift: prevCell?.shiftCode ?? null,
            newShift: nextCell.shiftCode,
            oldLock: prevCell?.lockSource ?? 'none',
            newLock: nextCell.lockSource,
          });
        }
      }

      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'auto_complete',
        batchId: makeId('batch'),
        changes,
        summaryText: `Lengkapi otomatis (${candidate.title})`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };

      return {
        ...cur,
        generationMode: candidate.mode,
        assignments: candidate.assignments,
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });
  };

  const publishSchedule = (division: Division, weekStart: string) => {
    mutateSchedule(division, weekStart, (cur) => {
      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'publish',
        batchId: makeId('batch'),
        changes: [],
        summaryText: `Menerbitkan jadwal minggu ${weekStart}`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };
      return {
        ...cur,
        status: 'published',
        publishedAt: new Date().toISOString(),
        publishedBy: currentUser.shortName,
        publishedAssignments: { ...cur.assignments },
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });
  };

  const reopenScheduleAsDraft = (division: Division, weekStart: string) => {
    mutateSchedule(division, weekStart, (cur) => ({
      ...cur,
      status: 'draft',
      publishedAssignments: cur.publishedAssignments ?? { ...cur.assignments },
    }));
  };

  const submitLeaveRequest: MarsStoreContextValue['submitLeaveRequest'] = ({
    staffId,
    leaveDate,
    reason,
  }) => {
    const staf = state.staffList.find((s) => s.id === staffId);
    if (!staf) return { ok: false, message: 'Staf tidak ditemukan.' };

    const { dateStr: todayWib } = getJakartaNowParts();
    const rule = state.rules[staf.division];
    const daysAhead = diffDays(todayWib, leaveDate);
    if (daysAhead < rule.leaveDeadlineDaysBefore) {
      return {
        ok: false,
        message: `Pengajuan libur harus diajukan minimal ${rule.leaveDeadlineDaysBefore} hari sebelum tanggal libur (H-${rule.leaveDeadlineDaysBefore}).`,
      };
    }

    const sameDayOthers = state.leaveRequests.filter(
      (l) =>
        l.division === staf.division &&
        l.leaveDate === leaveDate &&
        l.status !== 'ditolak' &&
        l.staffId !== staffId,
    );

    const sameStaffSameDay = state.leaveRequests.find(
      (l) => l.staffId === staffId && l.leaveDate === leaveDate && l.status !== 'ditolak',
    );
    if (sameStaffSameDay) {
      return { ok: false, message: 'Kamu sudah mengajukan libur pada tanggal ini.' };
    }

    let conflictNote: string | undefined;
    if (sameDayOthers.length > 0) {
      const names = sameDayOthers
        .map((o) => state.staffList.find((s) => s.id === o.staffId)?.shortName ?? 'Staf')
        .join(', ');
      conflictNote = `Bertabrakan dengan pengajuan ${names} pada tanggal yang sama.`;
    }

    const req: LeaveRequest = {
      id: makeId('lv'),
      staffId,
      division: staf.division,
      leaveDate,
      reason: reason.trim(),
      status: 'menunggu',
      hasConflict: Boolean(conflictNote),
      conflictNote,
      submittedAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      leaveRequests: [req, ...prev.leaveRequests],
    }));

    return {
      ok: true,
      message: conflictNote
        ? `Pengajuan terkirim dengan catatan bentrok: ${conflictNote}`
        : 'Pengajuan libur berhasil dikirim ke Captain / Head Chef.',
    };
  };

  const reviewLeaveRequest: MarsStoreContextValue['reviewLeaveRequest'] = ({
    leaveId,
    decision,
    reviewNote,
  }) => {
    const target = state.leaveRequests.find((l) => l.id === leaveId);
    if (!target) return;

    setState((prev) => {
      const nextLeaves = prev.leaveRequests.map((l) =>
        l.id === leaveId
          ? {
              ...l,
              status: decision,
              reviewedBy: currentUser.shortName,
              reviewedAt: new Date().toISOString(),
              reviewNote,
            }
          : l,
      );

      let nextSchedules = prev.schedules;
      if (decision === 'disetujui') {
        // Kunci otomatis sebagai 'O' pada jadwal minggu terkait jika ada
        nextSchedules = prev.schedules.map((sch) => {
          if (sch.division !== target.division) return sch;
          const dates = getWeekDates(sch.weekStart);
          if (!dates.includes(target.leaveDate)) return sch;
          const key = assignmentKey(target.staffId, target.leaveDate);
          return {
            ...sch,
            assignments: {
              ...sch.assignments,
              [key]: {
                staffId: target.staffId,
                workDate: target.leaveDate,
                shiftCode: 'O',
                lockSource: 'approved_leave',
                notes: target.reason,
              },
            },
          };
        });
      }

      return { ...prev, leaveRequests: nextLeaves, schedules: nextSchedules };
    });
  };

  const saveTemplate: MarsStoreContextValue['saveTemplate'] = ({
    id,
    division,
    name,
    description,
    items,
  }) => {
    setState((prev) => {
      if (id) {
        return {
          ...prev,
          templates: prev.templates.map((t) =>
            t.id === id
              ? { ...t, name, description, items, updatedAt: new Date().toISOString() }
              : t,
          ),
        };
      }
      const next: ScheduleTemplate = {
        id: makeId('tpl'),
        division,
        name,
        description,
        isDefault: false,
        items,
        updatedAt: new Date().toISOString(),
      };
      return { ...prev, templates: [next, ...prev.templates] };
    });
  };

  const deleteTemplate = (id: string) => {
    setState((prev) => ({
      ...prev,
      templates: prev.templates.filter((t) => t.id !== id),
    }));
  };

  const saveScheduleAsTemplate: MarsStoreContextValue['saveScheduleAsTemplate'] = ({
    division,
    weekStart,
    name,
    description,
  }) => {
    const sch = getOrCreateSchedule(division, weekStart);
    const dates = getWeekDates(weekStart);
    const activeStaff = state.staffList
      .filter((s) => s.division === division && s.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const items: ScheduleTemplate['items'] = [];
    activeStaff.forEach((staf, slotIndex) => {
      dates.forEach((date, dIdx) => {
        const a = sch.assignments[assignmentKey(staf.id, date)];
        if (a) {
          items.push({
            slotIndex,
            staffId: staf.id,
            dayOfWeek: dIdx + 1,
            shiftCode: a.shiftCode,
          });
        }
      });
    });

    saveTemplate({ division, name, description, items });
  };

  const upsertStaff: MarsStoreContextValue['upsertStaff'] = (staffInput) => {
    setState((prev) => {
      if (staffInput.id) {
        return {
          ...prev,
          staffList: prev.staffList.map((s) =>
            s.id === staffInput.id ? { ...s, ...staffInput, id: s.id } : s,
          ),
        };
      }
      const newStaff: StaffMember = {
        ...staffInput,
        id: makeId(staffInput.division),
      };
      return { ...prev, staffList: [...prev.staffList, newStaff] };
    });
  };

  const toggleStaffActive = (staffId: string) => {
    setState((prev) => ({
      ...prev,
      staffList: prev.staffList.map((s) =>
        s.id === staffId ? { ...s, isActive: !s.isActive } : s,
      ),
    }));
  };

  const deleteStaff = (staffId: string): boolean => {
    if (staffId === state.currentUserId || staffId === ADMIN_ACCOUNT.id) {
      return false;
    }
    setState((prev) => ({
      ...prev,
      staffList: prev.staffList.filter((s) => s.id !== staffId),
      leaveRequests: prev.leaveRequests.filter((l) => l.staffId !== staffId),
      schedules: prev.schedules.map((sch) => {
        if (sch.status !== 'draft') return sch;
        const nextAssignments = { ...sch.assignments };
        for (const [k, a] of Object.entries(nextAssignments)) {
          if (a.staffId === staffId) delete nextAssignments[k];
        }
        return { ...sch, assignments: nextAssignments };
      }),
    }));
    return true;
  };

  const upsertShiftCode = (def: ShiftCodeDef) => {
    const recalculated = {
      ...def,
      totalHours: def.isOff ? 0 : computeSessionsHours(def.sessions),
    };
    setState((prev) => ({
      ...prev,
      shiftCodes: {
        ...prev.shiftCodes,
        [recalculated.code]: recalculated,
      },
    }));
  };

  const updateDivisionRules = (division: Division, patch: Partial<DivisionRules>) => {
    setState((prev) => ({
      ...prev,
      rules: {
        ...prev.rules,
        [division]: {
          ...prev.rules[division],
          ...patch,
        },
      },
    }));
  };

  const commitExcelImport: MarsStoreContextValue['commitExcelImport'] = ({
    preview,
    unknownCodeMap,
  }) => {
    mutateSchedule(preview.division, preview.weekStart, (cur) => {
      const nextAssignments = { ...cur.assignments };
      const changes: ScheduleChangeItem[] = [];

      for (const row of preview.rows) {
        if (!row.matchedStaffId) continue;
        for (const workDate of preview.dates) {
          const cell = row.cells[workDate];
          if (!cell) continue;
          let finalCode: ShiftCodeId | null = cell.resolvedCode;
          if (!finalCode && cell.rawCode) {
            const mapped = unknownCodeMap[cell.rawCode];
            if (mapped && mapped !== 'SKIP') {
              finalCode = mapped;
            }
          }
          if (!finalCode) continue;

          const key = assignmentKey(row.matchedStaffId, workDate);
          const prevCell = nextAssignments[key];
          changes.push({
            staffId: row.matchedStaffId,
            workDate,
            oldShift: prevCell?.shiftCode ?? null,
            newShift: finalCode,
            oldLock: prevCell?.lockSource ?? 'none',
            newLock: 'manual',
          });
          nextAssignments[key] = {
            staffId: row.matchedStaffId,
            workDate,
            shiftCode: finalCode,
            lockSource: 'manual',
          };
        }
      }

      const log: ScheduleChangeLog = {
        id: makeId('log'),
        weeklyScheduleId: cur.id,
        actionType: 'excel_import',
        batchId: makeId('batch'),
        changes,
        summaryText: `Impor Excel "${preview.fileName}" (${changes.length} sel)`,
        actorName: currentUser.shortName,
        createdAt: new Date().toISOString(),
      };

      return {
        ...cur,
        status: 'draft',
        assignments: nextAssignments,
        changeLogs: [log, ...cur.changeLogs].slice(0, 50),
      };
    });
  };

  const resetDemoData = () => {
    const nowDate = getJakartaNowParts().dateStr;
    const fresh = makeInitialState(nowDate);
    setState(fresh);
    localStorage.removeItem(STORAGE_KEY);
  };

  const value: MarsStoreContextValue = {
    ...state,
    hydrated,
    todayWib,
    currentUser,
    allAccounts,
    canEditDivision,
    isPlanner,
    setActiveSpace: (space) => setState((prev) => ({ ...prev, activeSpace: space })),
    setCurrentUserId: (id) =>
      setState((prev) => {
        const target =
          id === ADMIN_ACCOUNT.id
            ? ADMIN_ACCOUNT
            : prev.staffList.find((s) => s.id === id);
        return {
          ...prev,
          currentUserId: id,
          activeSpace:
            target && target.appRole !== 'admin' ? target.division : prev.activeSpace,
        };
      }),
    refreshSchedules,
    toggleTheme: () =>
      setState((prev) => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' })),
    getOrCreateSchedule,
    setAssignment,
    executeSwap,
    undoLastChange,
    copyLastWeek,
    applyTemplateToSchedule,
    applyRecommendationToSchedule,
    publishSchedule,
    reopenScheduleAsDraft,
    submitLeaveRequest,
    reviewLeaveRequest,
    saveTemplate,
    deleteTemplate,
    saveScheduleAsTemplate,
    upsertStaff,
    toggleStaffActive,
    deleteStaff,
    upsertShiftCode,
    updateDivisionRules,
    commitExcelImport,
    resetDemoData,
  };

  return <MarsStoreContext.Provider value={value}>{children}</MarsStoreContext.Provider>;
}

export function useMarsStore(): MarsStoreContextValue {
  const ctx = useContext(MarsStoreContext);
  if (!ctx) throw new Error('useMarsStore must be used inside MarsStoreProvider');
  return ctx;
}

export function roleLabelId(role: AppRole): string {
  if (role === 'admin') return 'Admin';
  if (role === 'captain_bar') return 'Captain Bar';
  if (role === 'head_chef') return 'Head Chef';
  return 'Staf';
}
