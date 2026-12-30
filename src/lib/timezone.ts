const JAKARTA_TZ = 'Asia/Jakarta';

const ID_DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const ID_DAYS_FULL = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;
const ID_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

const EN_DAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function getJakartaNowParts(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  hours: number;
  minutes: number;
  decimalHour: number;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const rawHour = Number(get('hour')) % 24;
  const minutes = Number(get('minute'));
  const hh = String(rawHour).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  return {
    dateStr,
    timeStr: `${hh}:${mm}`,
    hours: rawHour,
    minutes,
    decimalHour: rawHour + minutes / 60,
  };
}

export function getMondayOfWeek(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function getWeekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

export function getDayOfWeekIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Sun..6=Sat
}

export function getIsoWeekday(dateStr: string): number {
  const dow = getDayOfWeekIndex(dateStr);
  return dow === 0 ? 7 : dow; // 1=Mon..7=Sun
}

export function formatDayShortId(dateStr: string): string {
  return ID_DAYS_SHORT[getDayOfWeekIndex(dateStr)];
}

export function formatDayFullId(dateStr: string): string {
  return ID_DAYS_FULL[getDayOfWeekIndex(dateStr)];
}

export function formatDayShortEn(dateStr: string): string {
  return EN_DAYS_SHORT[getDayOfWeekIndex(dateStr)];
}

export function formatDateShortId(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${d} ${ID_MONTHS[m - 1].slice(0, 3)}`;
}

export function formatDateFullId(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${ID_MONTHS[m - 1]} ${y}`;
}

export function formatWeekRangeId(weekStart: string): string {
  const weekEnd = addDays(weekStart, 6);
  const [y1, m1, d1] = weekStart.split('-').map(Number);
  const [y2, m2, d2] = weekEnd.split('-').map(Number);
  if (y1 === y2 && m1 === m2) {
    return `${d1} – ${d2} ${ID_MONTHS[m1 - 1]} ${y1}`;
  }
  if (y1 === y2) {
    return `${d1} ${ID_MONTHS[m1 - 1]} – ${d2} ${ID_MONTHS[m2 - 1]} ${y1}`;
  }
  return `${d1} ${ID_MONTHS[m1 - 1]} ${y1} – ${d2} ${ID_MONTHS[m2 - 1]} ${y2}`;
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function diffDays(fromDate: string, toDate: string): number {
  const [y1, m1, d1] = fromDate.split('-').map(Number);
  const [y2, m2, d2] = toDate.split('-').map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000);
}
