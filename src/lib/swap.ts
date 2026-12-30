import {
  Division,
  DivisionRules,
  LeaveRequest,
  ShiftAssignment,
  ShiftCodeDef,
  StaffMember,
  SwapImpact,
} from '@/types/shift';
import { assignmentKey, summarizeStaffHours, validateWeeklySchedule } from './shift-helpers';
import { getWeekDates } from './timezone';

export function previewCellSwap(params: {
  division: Division;
  weekStart: string;
  staffList: StaffMember[];
  assignments: Record<string, ShiftAssignment>;
  shiftCodes: Record<string, ShiftCodeDef>;
  rules: DivisionRules;
  lastSundayAssignments?: Record<string, string>;
  approvedLeaves?: LeaveRequest[];
  cellA: { staffId: string; workDate: string };
  cellB: { staffId: string; workDate: string };
}): SwapImpact {
  const {
    division,
    weekStart,
    staffList,
    assignments,
    shiftCodes,
    rules,
    lastSundayAssignments,
    approvedLeaves,
    cellA,
    cellB,
  } = params;

  const keyA = assignmentKey(cellA.staffId, cellA.workDate);
  const keyB = assignmentKey(cellB.staffId, cellB.workDate);
  const assignA = assignments[keyA];
  const assignB = assignments[keyB];

  const activeStaff = staffList.filter((s) => s.division === division && s.isActive);
  const weekDates = getWeekDates(weekStart);

  const beforeValidation = validateWeeklySchedule({
    division,
    weekStart,
    staffList,
    assignments,
    shiftCodes,
    rules,
    lastSundayAssignments,
    approvedLeaves,
  });

  if (assignA?.lockSource === 'approved_leave' || assignB?.lockSource === 'approved_leave') {
    return {
      isValid: false,
      cellA: { ...cellA, currentCode: assignA?.shiftCode ?? null, nextCode: assignB?.shiftCode ?? null },
      cellB: { ...cellB, currentCode: assignB?.shiftCode ?? null, nextCode: assignA?.shiftCode ?? null },
      hoursDelta: [],
      beforeSpread: beforeValidation.hourSpread,
      afterSpread: beforeValidation.hourSpread,
      issuesBefore: beforeValidation.issues,
      issuesAfter: beforeValidation.issues,
      newIssues: [],
      resolvedIssues: [],
      blockedReason: 'Sel libur yang sudah disetujui terkunci dan tidak bisa ditukar.',
    };
  }

  const nextAssignments: Record<string, ShiftAssignment> = { ...assignments };

  if (assignB) {
    nextAssignments[keyA] = {
      staffId: cellA.staffId,
      workDate: cellA.workDate,
      shiftCode: assignB.shiftCode,
      lockSource: 'manual',
    };
  } else {
    delete nextAssignments[keyA];
  }

  if (assignA) {
    nextAssignments[keyB] = {
      staffId: cellB.staffId,
      workDate: cellB.workDate,
      shiftCode: assignA.shiftCode,
      lockSource: 'manual',
    };
  } else {
    delete nextAssignments[keyB];
  }

  const afterValidation = validateWeeklySchedule({
    division,
    weekStart,
    staffList,
    assignments: nextAssignments,
    shiftCodes,
    rules,
    lastSundayAssignments,
    approvedLeaves,
  });

  const beforeHoursMap = Object.fromEntries(beforeValidation.staffHours.map((h) => [h.staffId, h.totalHours]));
  const afterHours = summarizeStaffHours(activeStaff, weekDates, nextAssignments, shiftCodes);
  const hoursDelta = afterHours
    .map((h) => ({
      staffId: h.staffId,
      before: beforeHoursMap[h.staffId] ?? 0,
      after: h.totalHours,
    }))
    .filter((d) => d.before !== d.after || d.staffId === cellA.staffId || d.staffId === cellB.staffId);

  const beforeKeys = new Set(beforeValidation.issues.map((i) => `${i.code}:${i.workDate ?? ''}:${i.staffId ?? ''}`));
  const afterKeys = new Set(afterValidation.issues.map((i) => `${i.code}:${i.workDate ?? ''}:${i.staffId ?? ''}`));

  const newIssues = afterValidation.issues.filter(
    (i) => !beforeKeys.has(`${i.code}:${i.workDate ?? ''}:${i.staffId ?? ''}`),
  );
  const resolvedIssues = beforeValidation.issues.filter(
    (i) => !afterKeys.has(`${i.code}:${i.workDate ?? ''}:${i.staffId ?? ''}`),
  );

  return {
    isValid: true,
    cellA: { ...cellA, currentCode: assignA?.shiftCode ?? null, nextCode: assignB?.shiftCode ?? null },
    cellB: { ...cellB, currentCode: assignB?.shiftCode ?? null, nextCode: assignA?.shiftCode ?? null },
    hoursDelta,
    beforeSpread: beforeValidation.hourSpread,
    afterSpread: afterValidation.hourSpread,
    issuesBefore: beforeValidation.issues,
    issuesAfter: afterValidation.issues,
    newIssues,
    resolvedIssues,
  };
}
