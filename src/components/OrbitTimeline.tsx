'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Division, ShiftAssignment, ShiftCodeDef, StaffMember } from '@/types/shift';
import { assignmentKey, isStaffWorkingAtMinute } from '@/lib/shift-helpers';
import { parseTimeToMinutes } from '@/lib/timezone';

const START_HOUR = 6;
const END_HOUR = 24;
const TOTAL_SPAN_MIN = (END_HOUR - START_HOUR) * 60;

function toPct(hhmm: string): number {
  let min = parseTimeToMinutes(hhmm);
  if (min < START_HOUR * 60) min += 24 * 60;
  const clamped = Math.max(START_HOUR * 60, Math.min(END_HOUR * 60, min));
  return ((clamped - START_HOUR * 60) / TOTAL_SPAN_MIN) * 100;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function getSegmentStyle(startHHMM: string, def: ShiftCodeDef): {
  bg: string;
  fg: string;
  period: 'Pagi' | 'Mid' | 'Sore';
} {
  const startMin = parseTimeToMinutes(startHHMM);
  if (startMin < 11 * 60) {
    return {
      bg: 'var(--orbit-morning)',
      fg: '#F4EFE5',
      period: 'Pagi',
    };
  }
  if (startMin < 15 * 60 && !def.isClosing) {
    return {
      bg: 'var(--orbit-mid)',
      fg: '#F4EFE5',
      period: 'Mid',
    };
  }
  return {
    bg: 'var(--orbit-evening)',
    fg: 'var(--orbit-evening-text)',
    period: 'Sore',
  };
}

export function OrbitTimeline({
  division,
  onDivisionChange,
  onRefresh,
  lastRefreshedLabel,
  dateStr,
  nowMinutes,
  nowTimeStr,
  staffList,
  assignments,
  shiftCodes,
}: {
  division: Division;
  onDivisionChange?: (div: Division) => void;
  onRefresh?: () => void;
  lastRefreshedLabel?: string;
  dateStr: string;
  nowMinutes: number;
  nowTimeStr?: string;
  staffList: StaffMember[];
  assignments: Record<string, ShiftAssignment>;
  shiftCodes: Record<string, ShiftCodeDef>;
}) {
  const [spinning, setSpinning] = useState(false);

  const handleRefresh = () => {
    if (!onRefresh) return;
    setSpinning(true);
    onRefresh();
    setTimeout(() => setSpinning(false), 380);
  };
  const activeStaff = staffList
    .filter((s) => s.division === division && s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const nowPct = Math.max(
    0,
    Math.min(100, ((nowMinutes - START_HOUR * 60) / TOTAL_SPAN_MIN) * 100),
  );
  const hoursTicks = [6, 9, 12, 15, 18, 21, 24];

  // Titik pergantian shift unik hari ini
  const handoffs = new Set<string>();
  for (const s of activeStaff) {
    const a = assignments[assignmentKey(s.id, dateStr)];
    const def = a ? shiftCodes[a.shiftCode] : undefined;
    if (!def || def.isOff) continue;
    def.sessions.forEach((sess) => {
      handoffs.add(sess.start);
      handoffs.add(sess.end);
    });
  }

  return (
    <div className="glass-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="section-title text-[var(--text-primary)]">Orbit Hari Ini</h3>
          <p className="label-text text-[var(--text-secondary)] mt-0.5">
            Timeline 06.00–24.00 WIB · garis jam sekarang &amp; sesi shift
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Refresh Orbit Button */}
          {onRefresh && (
            <button
              type="button"
              onClick={handleRefresh}
              title="Muat ulang jadwal Orbit final yang sudah diterbitkan"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full solid-surface text-xs font-bold text-[var(--text-primary)] hover:opacity-90 transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[var(--accent-sage)] transition-transform duration-300 ${
                  spinning ? 'rotate-180' : ''
                }`}
              />
              <span>Refresh</span>
              {lastRefreshedLabel && (
                <span className="text-[10px] font-semibold text-[var(--text-secondary)] tabular-nums">
                  · {lastRefreshedLabel}
                </span>
              )}
            </button>
          )}

          {/* Toggle Bar / Kitchen */}
          {onDivisionChange && (
            <div className="inline-flex rounded-full p-1 solid-muted">
              <button
                type="button"
                onClick={() => onDivisionChange('bar')}
                className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  division === 'bar'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Bar
              </button>
              <button
                type="button"
                onClick={() => onDivisionChange('kitchen')}
                className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                  division === 'kitchen'
                    ? 'bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                Kitchen
              </button>
            </div>
          )}

          {/* Legend: Pagi Teal, Mid Sage, Sore Emas */}
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--orbit-morning)' }}
              />
              Pagi
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--orbit-mid)' }}
              />
              Mid
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: 'var(--orbit-evening)' }}
              />
              Sore
            </span>
          </div>
        </div>
      </div>

      {/* Hour Axis + Now Indicator Label */}
      <div className="relative pl-24 sm:pl-36 pr-2 mb-2">
        <div className="relative h-6 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
          {hoursTicks.map((h) => {
            const left = ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100;
            return (
              <span
                key={h}
                style={{ left: `${left}%` }}
                className="absolute bottom-0 -translate-x-1/2"
              >
                {String(h).padStart(2, '0')}.00
              </span>
            );
          })}
          {nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60 && nowTimeStr && (
            <span
              style={{ left: `${nowPct}%` }}
              className="absolute top-0 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] text-[10px] font-extrabold leading-none"
            >
              {nowTimeStr}
            </span>
          )}
        </div>
      </div>

      {/* Staff Tracks */}
      <div className="relative space-y-2">
        {activeStaff.map((staf) => {
          const assign = assignments[assignmentKey(staf.id, dateStr)];
          const def = assign ? shiftCodes[assign.shiftCode] : undefined;
          const onDuty = isStaffWorkingAtMinute(def, nowMinutes);

          return (
            <div key={staf.id} className="flex items-center gap-2">
              <div className="w-22 sm:w-34 shrink-0 flex items-center gap-2 pr-1">
                <span
                  className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[10px] font-extrabold text-[#F4EFE5]"
                  style={{ backgroundColor: staf.badgeColor || '#2F4948' }}
                >
                  {getInitials(staf.shortName)}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate text-[var(--text-primary)]">
                    {staf.shortName}
                    {onDuty && (
                      <span
                        className="inline-block w-1.5 h-1.5 rounded-full bg-[#6A918A] ml-1 align-middle"
                        title="Sedang bertugas"
                      />
                    )}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    {def ? def.code : 'Belum diisi'}
                  </p>
                </div>
              </div>

              <div className="relative flex-1 h-9 rounded-xl solid-muted overflow-hidden">
                {/* Gridlines */}
                {hoursTicks.slice(1, -1).map((h) => {
                  const left = ((h - START_HOUR) / (END_HOUR - START_HOUR)) * 100;
                  return (
                    <div
                      key={h}
                      style={{ left: `${left}%` }}
                      className="absolute inset-y-0 w-px bg-[var(--border-solid)] opacity-60"
                    />
                  );
                })}

                {/* Shift session bars */}
                {def && !def.isOff ? (
                  def.sessions.map((sess, idx) => {
                    const left = toPct(sess.start);
                    const right = toPct(sess.end);
                    const width = Math.max(6, right - left);
                    const seg = getSegmentStyle(sess.start, def);
                    return (
                      <div
                        key={idx}
                        style={{
                          left: `${left}%`,
                          width: `${width}%`,
                          backgroundColor: seg.bg,
                          color: seg.fg,
                        }}
                        title={`${staf.shortName}: ${def.code} (${sess.start}–${sess.end})`}
                        className={`absolute top-1 bottom-1 rounded-lg px-2 flex items-center justify-between text-[11px] font-bold shadow-xs overflow-hidden ${
                          onDuty ? 'ring-2 ring-[var(--text-primary)]/40' : ''
                        }`}
                      >
                        <span className="truncate">{def.code}</span>
                        <span className="tabular-nums ml-1 text-[10px] font-semibold opacity-95 truncate">
                          {sess.start.replace(':', '.')}–{sess.end.replace(':', '.')}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div className="h-full flex items-center px-3 text-xs font-medium text-[var(--text-secondary)]">
                    {def?.isOff ? 'Libur (O)' : 'Belum dijadwalkan'}
                  </div>
                )}

                {/* Current time needle */}
                {nowMinutes >= START_HOUR * 60 && nowMinutes <= END_HOUR * 60 && (
                  <div
                    style={{ left: `${nowPct}%` }}
                    className="absolute inset-y-0 w-0.5 bg-[var(--accent-primary)] z-10"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Handoff chips */}
      <div className="mt-4 pt-3 border-t border-[var(--border-solid)] flex flex-wrap items-center gap-1.5 text-xs">
        <span className="font-semibold text-[var(--text-secondary)] mr-1">Titik pergantian:</span>
        {Array.from(handoffs)
          .sort()
          .map((t) => (
            <span
              key={t}
              className="px-2.5 py-0.5 rounded-full solid-muted font-semibold tabular-nums text-[var(--text-primary)]"
            >
              {t.replace(':', '.')}
            </span>
          ))}
        {handoffs.size === 0 && (
          <span className="text-[var(--text-secondary)]">Belum ada shift aktif hari ini.</span>
        )}
      </div>
    </div>
  );
}
