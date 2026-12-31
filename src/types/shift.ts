export type Division = 'bar' | 'kitchen';

export type AppRole = 'admin' | 'captain_bar' | 'head_chef' | 'staf';

export type ScheduleStatus = 'draft' | 'published';

export type LockSource = 'none' | 'manual' | 'approved_leave';

export type LeaveStatus = 'menunggu' | 'disetujui' | 'ditolak';

export type ShiftCodeId =
  | 'O'
  | 'EM'
  | 'M'
  | 'M9'
  | 'Mid11'
  | 'Mid13'
  | 'A'
  | 'EV'
  | 'Split'
  | 'Split11'
  | 'Split9'
  | (string & {});

export interface ShiftSession {
  start: string; // HH:mm
  end: string;   // HH:mm
}

export interface ShiftCodeDef {
  code: ShiftCodeId;
  displayLabel: string;
  isOff: boolean;
  isSplit: boolean;
  isMidExtra: boolean;
  countsAsMorning: boolean;
  countsAsEvening: boolean;
  isClosing: boolean;
  sessions: ShiftSession[];
  totalHours: number;
  colorHex: string;
  aliases: string[];
  sortOrder: number;
  isEstimatedEnd?: boolean;
}

export interface StaffMember {
  id: string;
  fullName: string;
  shortName: string;
  division: Division;
  position: string;
  appRole: AppRole;
  isLeader: boolean;
  badgeColor: string;
  sortOrder: number;
  isActive: boolean;
  aliases: string[];
}

export interface DivisionRules {
  division: Division;
  leaveDeadlineDaysBefore: number;
  maxWeeklyHourDiff: number;
  closingTime: string; // e.g. '23:00' for EV
}

export interface ShiftAssignment {
  staffId: string;
  workDate: string; // YYYY-MM-DD (WIB)
  shiftCode: ShiftCodeId;
  lockSource: LockSource;
  notes?: string;
}

export interface ScheduleChangeItem {
  staffId: string;
  workDate: string;
  oldShift: ShiftCodeId | null;
  newShift: ShiftCodeId | null;
  oldLock: LockSource;
  newLock: LockSource;
}

export interface ScheduleChangeLog {
  id: string;
  weeklyScheduleId: string;
  actionType:
    | 'manual_edit'
    | 'swap'
    | 'auto_complete'
    | 'apply_template'
    | 'copy_last_week'
    | 'publish'
    | 'undo'
    | 'excel_import';
  batchId: string;
  changes: ScheduleChangeItem[];
  summaryText: string;
  actorName: string;
  createdAt: string;
}

export interface WeeklySchedule {
  id: string;
  division: Division;
  weekStart: string; // YYYY-MM-DD (Monday)
  status: ScheduleStatus;
  publishedAt?: string;
  publishedBy?: string;
  generationMode?: RecommendationMode;
  assignments: Record<string, ShiftAssignment>; // key: `${staffId}::${workDate}`
  /** Salinan jadwal final terakhir yang diterbitkan agar Orbit dashboard tetap tampil walau jadwal sedang diedit sebagai draf */
  publishedAssignments?: Record<string, ShiftAssignment>;
  changeLogs: ScheduleChangeLog[];
}

export interface ScheduleTemplateItem {
  slotIndex: number;
  staffId?: string;
  dayOfWeek: number; // 1 (Mon) .. 7 (Sun)
  shiftCode: ShiftCodeId;
}

export interface ScheduleTemplate {
  id: string;
  division: Division;
  name: string;
  description: string;
  isDefault: boolean;
  items: ScheduleTemplateItem[];
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  staffId: string;
  division: Division;
  leaveDate: string; // YYYY-MM-DD
  reason: string;
  status: LeaveStatus;
  hasConflict: boolean;
  conflictNote?: string;
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export type RecommendationMode = 'fairest' | 'least_split' | 'similar_last_week';

export interface ScheduleIssue {
  id: string;
  severity: 'error' | 'warning';
  workDate?: string;
  staffId?: string;
  code:
    | 'bar_open_shortage'
    | 'bar_close_shortage'
    | 'bar_shift_shortage'
    | 'bar_weekend_shortage'
    | 'kitchen_morning_shortage'
    | 'kitchen_evening_shortage'
    | 'kitchen_no_leader'
    | 'clopening'
    | 'hour_gap'
    | 'off_count_mismatch'
    | 'leave_conflict';
  message: string;
  solutions: string[];
}

export interface StaffHoursSummary {
  staffId: string;
  totalHours: number;
  workDays: number;
  offDays: number;
  splitCount: number;
  closingCount: number;
}

export interface RecommendationCandidate {
  mode: RecommendationMode;
  title: string;
  subtitle: string;
  assignments: Record<string, ShiftAssignment>;
  staffHours: StaffHoursSummary[];
  hourSpread: number;
  totalSplits: number;
  similarityScore: number;
  reasons: string[];
  issues: ScheduleIssue[];
  isValid: boolean;
}

export interface SwapImpact {
  isValid: boolean;
  cellA: { staffId: string; workDate: string; currentCode: ShiftCodeId | null; nextCode: ShiftCodeId | null };
  cellB: { staffId: string; workDate: string; currentCode: ShiftCodeId | null; nextCode: ShiftCodeId | null };
  hoursDelta: Array<{ staffId: string; before: number; after: number }>;
  beforeSpread: number;
  afterSpread: number;
  issuesBefore: ScheduleIssue[];
  issuesAfter: ScheduleIssue[];
  newIssues: ScheduleIssue[];
  resolvedIssues: ScheduleIssue[];
  blockedReason?: string;
}

export interface ImportCellIssue {
  rowIndex: number;
  staffNameRaw: string;
  workDate?: string;
  rawValue: string;
  type: 'unknown_staff' | 'unknown_code' | 'empty_cell' | 'invalid_date' | 'future_date';
  message: string;
}

export interface ParsedImportPreview {
  division: Division;
  fileName: string;
  sheetName: string;
  weekStart: string;
  dates: string[];
  rows: Array<{
    rowIndex: number;
    rawName: string;
    rawPosition: string;
    matchedStaffId: string | null;
    cells: Record<string, { rawCode: string; resolvedCode: ShiftCodeId | null; status: 'ok' | 'unknown_code' | 'empty' }>;
    leaveDatesRaw: string[];
  }>;
  unknownCodes: string[];
  issues: ImportCellIssue[];
}
