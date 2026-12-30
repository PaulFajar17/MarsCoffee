import {
  Division,
  DivisionRules,
  LeaveRequest,
  ScheduleTemplate,
  ShiftAssignment,
  ShiftCodeDef,
  ShiftCodeId,
  StaffMember,
  WeeklySchedule,
} from '@/types/shift';
import { assignmentKey } from './shift-helpers';
import { addDays, getMondayOfWeek, getWeekDates } from './timezone';

export const INITIAL_SHIFT_CODES: Record<string, ShiftCodeDef> = {
  O: {
    code: 'O',
    displayLabel: 'Libur',
    isOff: true,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: false,
    countsAsEvening: false,
    isClosing: false,
    sessions: [],
    totalHours: 0,
    colorHex: '#DC2626',
    aliases: ['OFF', 'LIBUR'],
    sortOrder: 1,
  },
  EM: {
    code: 'EM',
    displayLabel: 'Early Morning',
    isOff: false,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: false,
    isClosing: false,
    sessions: [{ start: '06:00', end: '14:00' }],
    totalHours: 8,
    colorHex: '#93C5FD',
    aliases: ['6.00', '06.00'],
    sortOrder: 2,
    isEstimatedEnd: true,
  },
  M: {
    code: 'M',
    displayLabel: 'Morning',
    isOff: false,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: false,
    isClosing: false,
    sessions: [{ start: '07:00', end: '15:00' }],
    totalHours: 8,
    colorHex: '#0EA5E9',
    aliases: ['7.00', '07.00'],
    sortOrder: 3,
    isEstimatedEnd: true,
  },
  M9: {
    code: 'M9',
    displayLabel: 'Morning 9',
    isOff: false,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: false,
    isClosing: false,
    sessions: [{ start: '09:00', end: '17:00' }],
    totalHours: 8,
    colorHex: '#FDE047',
    aliases: ['M 9', '9.00', '09.00'],
    sortOrder: 4,
  },
  Mid11: {
    code: 'Mid11',
    displayLabel: 'Middle 11',
    isOff: false,
    isSplit: false,
    isMidExtra: true,
    countsAsMorning: false,
    countsAsEvening: false,
    isClosing: false,
    sessions: [{ start: '11:00', end: '19:00' }],
    totalHours: 8,
    colorHex: '#EAB308',
    aliases: ['Mid 11', 'MID 11', 'MID11'],
    sortOrder: 5,
    isEstimatedEnd: true,
  },
  Mid13: {
    code: 'Mid13',
    displayLabel: 'Middle 13',
    isOff: false,
    isSplit: false,
    isMidExtra: true,
    countsAsMorning: false,
    countsAsEvening: false,
    isClosing: false,
    sessions: [{ start: '13:00', end: '21:00' }],
    totalHours: 8,
    colorHex: '#F97316',
    aliases: ['Mid 13', 'MID 13', 'MID13', '13.00'],
    sortOrder: 6,
    isEstimatedEnd: true,
  },
  A: {
    code: 'A',
    displayLabel: 'Afternoon',
    isOff: false,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: false,
    countsAsEvening: true,
    isClosing: true,
    sessions: [{ start: '15:00', end: '23:00' }],
    totalHours: 8,
    colorHex: '#D97706',
    aliases: ['15.00'],
    sortOrder: 7,
    isEstimatedEnd: true,
  },
  EV: {
    code: 'EV',
    displayLabel: 'Evening',
    isOff: false,
    isSplit: false,
    isMidExtra: false,
    countsAsMorning: false,
    countsAsEvening: true,
    isClosing: true,
    sessions: [{ start: '17:00', end: '23:00' }],
    totalHours: 6,
    colorHex: '#7BA7A0',
    aliases: ['17.00'],
    sortOrder: 8,
    isEstimatedEnd: true,
  },
  Split: {
    code: 'Split',
    displayLabel: 'Split 07 & 19',
    isOff: false,
    isSplit: true,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: true,
    isClosing: true,
    sessions: [
      { start: '07:00', end: '13:00' },
      { start: '19:00', end: '23:00' },
    ],
    totalHours: 10,
    colorHex: '#15803D',
    aliases: ['SPLIT'],
    sortOrder: 9,
  },
  Split11: {
    code: 'Split11',
    displayLabel: 'Split 11 & 19',
    isOff: false,
    isSplit: true,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: true,
    isClosing: true,
    sessions: [
      { start: '11:00', end: '15:00' },
      { start: '19:00', end: '23:00' },
    ],
    totalHours: 8,
    colorHex: '#1E3A8A',
    aliases: ['Split 11', 'SPLIT 11', 'SPLIT11'],
    sortOrder: 10,
  },
  Split9: {
    code: 'Split9',
    displayLabel: 'Split 09 & 18',
    isOff: false,
    isSplit: true,
    isMidExtra: false,
    countsAsMorning: true,
    countsAsEvening: true,
    isClosing: true,
    sessions: [
      { start: '09:00', end: '13:00' },
      { start: '18:00', end: '23:00' },
    ],
    totalHours: 9,
    colorHex: '#312E81',
    aliases: ['Split 9', 'SPLIT 9', 'SPLIT9'],
    sortOrder: 11,
  },
};

export const INITIAL_STAFF: StaffMember[] = [
  {
    id: 'bar-andika',
    fullName: 'Andika Sukarno',
    shortName: 'Andika',
    division: 'bar',
    position: 'Captain',
    appRole: 'captain_bar',
    isLeader: true,
    badgeColor: '#B4492D',
    sortOrder: 1,
    isActive: true,
    aliases: ['Andika', 'Andika S', 'ANDIKA'],
  },
  {
    id: 'bar-anggi',
    fullName: 'Anggi Wahyu',
    shortName: 'Anggi',
    division: 'bar',
    position: 'Barista',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#7BA7A0',
    sortOrder: 2,
    isActive: true,
    aliases: ['Anggi'],
  },
  {
    id: 'bar-trixa',
    fullName: 'Trixa Aulya',
    shortName: 'Trixa',
    division: 'bar',
    position: 'Barista',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#E89B6C',
    sortOrder: 3,
    isActive: true,
    aliases: ['Trixa', 'Trixa A', 'Trixa Aulya S', 'TRIXA'],
  },
  {
    id: 'bar-arinda',
    fullName: 'Arinda Shinta',
    shortName: 'Arinda',
    division: 'bar',
    position: 'Barista',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#5C6F68',
    sortOrder: 4,
    isActive: true,
    aliases: ['Arinda', 'Arinda S', 'ARIN'],
  },
  {
    id: 'kit-adit',
    fullName: 'Adit Alfian',
    shortName: 'Adit',
    division: 'kitchen',
    position: 'Head Chef',
    appRole: 'head_chef',
    isLeader: true,
    badgeColor: '#B4492D',
    sortOrder: 1,
    isActive: true,
    aliases: ['Adit', 'ADIT'],
  },
  {
    id: 'kit-steaven',
    fullName: 'Steaven Arneleo',
    shortName: 'Steaven',
    division: 'kitchen',
    position: 'Capt',
    appRole: 'staf',
    isLeader: true,
    badgeColor: '#8C3B2B',
    sortOrder: 2,
    isActive: true,
    aliases: ['Steaven', 'STEAVEN'],
  },
  {
    id: 'kit-zaki',
    fullName: 'Muhammad Zaki Ramadan',
    shortName: 'Zaki',
    division: 'kitchen',
    position: 'Cook Helper',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#7BA7A0',
    sortOrder: 3,
    isActive: true,
    aliases: ['Zaki', 'M. Zaky', 'ZAKI'],
  },
  {
    id: 'kit-mega',
    fullName: 'Mega Silvi F',
    shortName: 'Mega',
    division: 'kitchen',
    position: 'Pastry Cook',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#E89B6C',
    sortOrder: 4,
    isActive: true,
    aliases: ['Mega', 'Mega S', 'MEGA'],
  },
  {
    id: 'kit-yutisa',
    fullName: 'Yutisa Elok P',
    shortName: 'Yutisa',
    division: 'kitchen',
    position: 'Pastry Cook',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#A67B5B',
    sortOrder: 5,
    isActive: true,
    aliases: ['Yutisa', 'Yutisa Elok', 'YUTISA'],
  },
  {
    id: 'kit-haidar',
    fullName: 'Haidar Dewa',
    shortName: 'Haidar',
    division: 'kitchen',
    position: 'Cook Helper',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#4F7770',
    sortOrder: 6,
    isActive: true,
    aliases: ['Haidar', 'HAIDAR'],
  },
  {
    id: 'kit-lusi',
    fullName: 'Lusi Safiatul F',
    shortName: 'Lusi',
    division: 'kitchen',
    position: 'Cook Helper',
    appRole: 'staf',
    isLeader: false,
    badgeColor: '#9D5C63',
    sortOrder: 7,
    isActive: true,
    aliases: ['Lusi', 'Lusi S', 'LUSI'],
  },
];

export const INITIAL_RULES: Record<Division, DivisionRules> = {
  bar: {
    division: 'bar',
    leaveDeadlineDaysBefore: 3,
    maxWeeklyHourDiff: 2,
    closingTime: '23:00',
  },
  kitchen: {
    division: 'kitchen',
    leaveDeadlineDaysBefore: 3,
    maxWeeklyHourDiff: 2,
    closingTime: '23:00',
  },
};

export const INITIAL_TEMPLATES: ScheduleTemplate[] = [
  {
    id: 'tpl-bar-seimbang',
    division: 'bar',
    name: 'Pola Bar Seimbang (1 Libur Sen–Kam)',
    description: '4 staf libur bergantian Senin–Kamis, Jumat–Minggu penuh 2 pagi + 2 sore tanpa bentrok.',
    isDefault: true,
    updatedAt: '2026-12-28T10:00:00+07:00',
    items: [
      // Slot 0: Captain
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 1, shiftCode: 'M' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 2, shiftCode: 'O' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 3, shiftCode: 'M' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 4, shiftCode: 'M' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 5, shiftCode: 'M' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 6, shiftCode: 'EM' },
      { slotIndex: 0, staffId: 'bar-andika', dayOfWeek: 7, shiftCode: 'EM' },
      // Slot 1: Barista 1
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 1, shiftCode: 'O' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 2, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 3, shiftCode: 'M9' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 4, shiftCode: 'Mid11' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 5, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 6, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'bar-anggi', dayOfWeek: 7, shiftCode: 'M' },
      // Slot 2: Barista 2
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 1, shiftCode: 'Mid13' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 2, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 3, shiftCode: 'O' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 4, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 5, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 6, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'bar-trixa', dayOfWeek: 7, shiftCode: 'A' },
      // Slot 3: Barista 3
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 1, shiftCode: 'A' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 2, shiftCode: 'Mid13' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 3, shiftCode: 'A' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 4, shiftCode: 'O' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 5, shiftCode: 'A' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 6, shiftCode: 'A' },
      { slotIndex: 3, staffId: 'bar-arinda', dayOfWeek: 7, shiftCode: 'A' },
    ],
  },
  {
    id: 'tpl-kitchen-seimbang',
    division: 'kitchen',
    name: 'Pola Kitchen Standar (2 Pagi + 2 Sore + Leader)',
    description: '7 staf Kitchen: 1 libur/hari, Adit & Steaven bergantian libur, minimal 2 pagi + 2 sore tiap hari.',
    isDefault: true,
    updatedAt: '2026-12-28T10:00:00+07:00',
    items: [
      // Adit
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 1, shiftCode: 'O' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 2, shiftCode: 'M9' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 3, shiftCode: 'M9' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 4, shiftCode: 'M9' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 5, shiftCode: 'M9' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 6, shiftCode: 'M9' },
      { slotIndex: 0, staffId: 'kit-adit', dayOfWeek: 7, shiftCode: 'M9' },
      // Steaven
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 1, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 2, shiftCode: 'O' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 3, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 4, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 5, shiftCode: 'Mid11' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 6, shiftCode: 'M' },
      { slotIndex: 1, staffId: 'kit-steaven', dayOfWeek: 7, shiftCode: 'M' },
      // Zaki
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 1, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 2, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 3, shiftCode: 'O' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 4, shiftCode: 'Mid13' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 5, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 6, shiftCode: 'A' },
      { slotIndex: 2, staffId: 'kit-zaki', dayOfWeek: 7, shiftCode: 'A' },
      // Mega
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 1, shiftCode: 'M' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 2, shiftCode: 'M' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 3, shiftCode: 'M' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 4, shiftCode: 'O' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 5, shiftCode: 'M' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 6, shiftCode: 'EM' },
      { slotIndex: 3, staffId: 'kit-mega', dayOfWeek: 7, shiftCode: 'EM' },
      // Yutisa
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 1, shiftCode: 'EM' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 2, shiftCode: 'EM' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 3, shiftCode: 'A' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 4, shiftCode: 'A' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 5, shiftCode: 'O' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 6, shiftCode: 'Mid11' },
      { slotIndex: 4, staffId: 'kit-yutisa', dayOfWeek: 7, shiftCode: 'Mid11' },
      // Haidar
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 1, shiftCode: 'A' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 2, shiftCode: 'A' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 3, shiftCode: 'A' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 4, shiftCode: 'A' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 5, shiftCode: 'A' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 6, shiftCode: 'O' },
      { slotIndex: 5, staffId: 'kit-haidar', dayOfWeek: 7, shiftCode: 'A' },
      // Lusi
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 1, shiftCode: 'Mid11' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 2, shiftCode: 'Mid11' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 3, shiftCode: 'Mid13' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 4, shiftCode: 'M' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 5, shiftCode: 'M' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 6, shiftCode: 'A' },
      { slotIndex: 6, staffId: 'kit-lusi', dayOfWeek: 7, shiftCode: 'O' },
    ],
  },
];

function buildAssignmentsFromMatrix(
  weekStart: string,
  matrix: Record<string, ShiftCodeId[]>,
): Record<string, ShiftAssignment> {
  const dates = getWeekDates(weekStart);
  const res: Record<string, ShiftAssignment> = {};
  for (const [staffId, codes] of Object.entries(matrix)) {
    dates.forEach((date, i) => {
      res[assignmentKey(staffId, date)] = {
        staffId,
        workDate: date,
        shiftCode: codes[i],
        lockSource: 'none',
      };
    });
  }
  return res;
}

export function buildInitialSchedules(anchorDateStr = '2026-12-31'): WeeklySchedule[] {
  const currentMonday = getMondayOfWeek(anchorDateStr);
  const nextMonday = addDays(currentMonday, 7);

  const barMatrices: Array<Record<string, ShiftCodeId[]>> = [
    // 4 weeks ago
    {
      'bar-andika': ['Split', 'O', 'M', 'M', 'M', 'EM', 'EM'],
      'bar-anggi': ['M', 'M', 'Split', 'O', 'M', 'EM', 'EM'],
      'bar-trixa': ['Mid13', 'A', 'O', 'A', 'A', 'A', 'A'],
      'bar-arinda': ['O', 'Mid13', 'A', 'A', 'A', 'A', 'A'],
    },
    // 3 weeks ago
    {
      'bar-andika': ['O', 'M', 'M', 'M', 'M', 'EM', 'EM'],
      'bar-anggi': ['M', 'O', 'M', 'M9', 'M', 'M', 'M'],
      'bar-trixa': ['A', 'A', 'O', 'Split11', 'A', 'A', 'A'],
      'bar-arinda': ['Mid13', 'A', 'A', 'O', 'A', 'A', 'A'],
    },
    // 2 weeks ago
    {
      'bar-andika': ['M', 'O', 'M', 'M', 'M', 'EM', 'EM'],
      'bar-anggi': ['O', 'M', 'M9', 'M', 'M', 'M', 'M'],
      'bar-trixa': ['A', 'A', 'O', 'A', 'A', 'A', 'A'],
      'bar-arinda': ['Mid13', 'Split11', 'A', 'O', 'A', 'A', 'A'],
    },
    // 1 week ago (last week)
    {
      'bar-andika': ['M', 'O', 'M', 'M', 'M', 'EM', 'EM'],
      'bar-anggi': ['O', 'M', 'M9', 'Mid11', 'M', 'M', 'M'],
      'bar-trixa': ['Mid13', 'A', 'O', 'A', 'A', 'A', 'A'],
      'bar-arinda': ['A', 'Mid13', 'A', 'O', 'A', 'A', 'A'],
    },
  ];

  const kitchenMatrices: Array<Record<string, ShiftCodeId[]>> = [
    {
      'kit-adit': ['O', 'M9', 'M9', 'M9', 'M9', 'M9', 'M9'],
      'kit-steaven': ['M', 'O', 'M', 'Split', 'M', 'Split', 'M'],
      'kit-zaki': ['A', 'A', 'O', 'A', 'A', 'A', 'A'],
      'kit-mega': ['M', 'M', 'M', 'O', 'M', 'EM', 'EM'],
      'kit-yutisa': ['EM', 'EM', 'A', 'A', 'O', 'Mid11', 'Mid11'],
      'kit-haidar': ['A', 'A', 'A', 'Mid13', 'A', 'O', 'A'],
      'kit-lusi': ['Mid11', 'Mid11', 'Mid13', 'M', 'M', 'A', 'O'],
    },
    {
      'kit-adit': ['M9', 'O', 'M9', 'M9', 'M9', 'M9', 'M9'],
      'kit-steaven': ['O', 'M', 'M', 'M', 'M', 'M', 'M'],
      'kit-zaki': ['A', 'A', 'O', 'Split11', 'A', 'A', 'A'],
      'kit-mega': ['M', 'M', 'M', 'O', 'M', 'EM', 'EM'],
      'kit-yutisa': ['EM', 'EM', 'A', 'A', 'O', 'Mid11', 'Mid11'],
      'kit-haidar': ['A', 'A', 'A', 'A', 'A', 'O', 'A'],
      'kit-lusi': ['Mid11', 'Mid13', 'Mid11', 'M', 'M', 'A', 'O'],
    },
    {
      'kit-adit': ['O', 'M9', 'M9', 'M9', 'M9', 'M9', 'M9'],
      'kit-steaven': ['M', 'O', 'M', 'M', 'Mid11', 'M', 'M'],
      'kit-zaki': ['A', 'A', 'O', 'Mid13', 'A', 'A', 'A'],
      'kit-mega': ['M', 'M', 'M', 'O', 'M', 'EM', 'EM'],
      'kit-yutisa': ['EM', 'EM', 'A', 'A', 'O', 'Mid11', 'Mid11'],
      'kit-haidar': ['A', 'A', 'Split', 'A', 'A', 'O', 'A'],
      'kit-lusi': ['Mid11', 'Mid11', 'Mid13', 'M', 'M', 'A', 'O'],
    },
    {
      'kit-adit': ['O', 'M9', 'M9', 'M9', 'M9', 'M9', 'M9'],
      'kit-steaven': ['M', 'O', 'M', 'M', 'Mid11', 'M', 'M'],
      'kit-zaki': ['A', 'A', 'O', 'Mid13', 'A', 'A', 'A'],
      'kit-mega': ['M', 'M', 'M', 'O', 'M', 'EM', 'EM'],
      'kit-yutisa': ['EM', 'EM', 'A', 'A', 'O', 'Mid11', 'Mid11'],
      'kit-haidar': ['A', 'A', 'A', 'A', 'A', 'O', 'A'],
      'kit-lusi': ['Mid11', 'Mid11', 'Mid13', 'M', 'M', 'A', 'O'],
    },
  ];

  const schedules: WeeklySchedule[] = [];

  for (let w = 4; w >= 1; w--) {
    const ws = addDays(currentMonday, -7 * w);
    const idx = 4 - w;
    schedules.push({
      id: `sch-bar-${ws}`,
      division: 'bar',
      weekStart: ws,
      status: 'published',
      publishedAt: `${ws}T08:00:00+07:00`,
      publishedBy: 'Andika',
      assignments: buildAssignmentsFromMatrix(ws, barMatrices[idx]),
      changeLogs: [],
    });
    schedules.push({
      id: `sch-kitchen-${ws}`,
      division: 'kitchen',
      weekStart: ws,
      status: 'published',
      publishedAt: `${ws}T08:00:00+07:00`,
      publishedBy: 'Adit',
      assignments: buildAssignmentsFromMatrix(ws, kitchenMatrices[idx]),
      changeLogs: [],
    });
  }

  // Minggu berjalan (Terbit supaya Beranda "Orbit Hari Ini" langsung hidup!)
  schedules.push({
    id: `sch-bar-${currentMonday}`,
    division: 'bar',
    weekStart: currentMonday,
    status: 'published',
    publishedAt: `${addDays(currentMonday, -2)}T18:00:00+07:00`,
    publishedBy: 'Andika',
    assignments: buildAssignmentsFromMatrix(currentMonday, {
      'bar-andika': ['M', 'O', 'M', 'M', 'M', 'EM', 'EM'],
      'bar-anggi': ['O', 'M', 'M9', 'Mid11', 'M', 'M', 'M'],
      'bar-trixa': ['Mid13', 'A', 'O', 'A', 'A', 'A', 'A'],
      'bar-arinda': ['A', 'Mid13', 'A', 'O', 'A', 'A', 'A'],
    }),
    changeLogs: [],
  });

  schedules.push({
    id: `sch-kitchen-${currentMonday}`,
    division: 'kitchen',
    weekStart: currentMonday,
    status: 'published',
    publishedAt: `${addDays(currentMonday, -2)}T18:30:00+07:00`,
    publishedBy: 'Adit',
    assignments: buildAssignmentsFromMatrix(currentMonday, {
      'kit-adit': ['O', 'M9', 'M9', 'M9', 'M9', 'M9', 'M9'],
      'kit-steaven': ['M', 'O', 'M', 'M', 'Mid11', 'M', 'M'],
      'kit-zaki': ['A', 'A', 'O', 'Mid13', 'A', 'A', 'A'],
      'kit-mega': ['M', 'M', 'M', 'O', 'M', 'EM', 'EM'],
      'kit-yutisa': ['EM', 'EM', 'A', 'A', 'O', 'Mid11', 'Mid11'],
      'kit-haidar': ['A', 'A', 'A', 'A', 'A', 'O', 'A'],
      'kit-lusi': ['Mid11', 'Mid11', 'Mid13', 'M', 'M', 'A', 'O'],
    }),
    changeLogs: [],
  });

  // Minggu depan: Draf awal (contoh alur kerja: ada beberapa isian manual + libur menunggu persetujuan)
  schedules.push({
    id: `sch-bar-${nextMonday}`,
    division: 'bar',
    weekStart: nextMonday,
    status: 'draft',
    assignments: {
      [assignmentKey('bar-andika', nextMonday)]: {
        staffId: 'bar-andika',
        workDate: nextMonday,
        shiftCode: 'M',
        lockSource: 'manual',
      },
    },
    changeLogs: [],
  });

  schedules.push({
    id: `sch-kitchen-${nextMonday}`,
    division: 'kitchen',
    weekStart: nextMonday,
    status: 'draft',
    assignments: {
      [assignmentKey('kit-adit', addDays(nextMonday, 1))]: {
        staffId: 'kit-adit',
        workDate: addDays(nextMonday, 1),
        shiftCode: 'M9',
        lockSource: 'manual',
      },
    },
    changeLogs: [],
  });

  return schedules;
}

export function buildInitialLeaveRequests(anchorDateStr = '2026-12-31'): LeaveRequest[] {
  const currentMonday = getMondayOfWeek(anchorDateStr);
  const nextMonday = addDays(currentMonday, 7);

  return [
    {
      id: 'lv-1',
      staffId: 'bar-trixa',
      division: 'bar',
      leaveDate: addDays(nextMonday, 2), // Rabu minggu depan
      reason: 'Kontrol gigi rutin pagi',
      status: 'menunggu',
      hasConflict: true,
      conflictNote: 'Anggi juga mengajukan libur pada minggu yang sama; tanggal berdekatan.',
      submittedAt: `${anchorDateStr}T10:15:00+07:00`,
    },
    {
      id: 'lv-2',
      staffId: 'bar-arinda',
      division: 'bar',
      leaveDate: addDays(nextMonday, 2), // Rabu minggu depan (tabrakan!)
      reason: 'Acara keluarga di luar kota',
      status: 'menunggu',
      hasConflict: true,
      conflictNote: 'Bertabrakan dengan pengajuan Trixa pada hari yang sama.',
      submittedAt: `${anchorDateStr}T11:20:00+07:00`,
    },
    {
      id: 'lv-3',
      staffId: 'kit-zaki',
      division: 'kitchen',
      leaveDate: addDays(nextMonday, 1), // Selasa minggu depan
      reason: 'Mengurus perpanjangan SIM',
      status: 'disetujui',
      hasConflict: false,
      submittedAt: `${addDays(anchorDateStr, -1)}T14:00:00+07:00`,
      reviewedBy: 'Adit',
      reviewedAt: `${addDays(anchorDateStr, -1)}T19:00:00+07:00`,
    },
  ];
}
